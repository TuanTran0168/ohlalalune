// Package redis implements the ports whose data may be lost at any moment.
// When Redis is away every one of them still gives a usable answer.
package redis

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"slices"
	"strings"
	"sync"
	"time"

	client "github.com/redis/go-redis/v9"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

const (
	callTimeout = 300 * time.Millisecond
	// A small pool that is always reused beats opening a connection per caller
	// when a crowd arrives.
	poolSize        = 32
	idleConnections = 8
)

func Connect(address string) (*client.Client, error) {
	options, err := client.ParseURL(address)
	if err != nil {
		return nil, fmt.Errorf("address of Redis: %w", err)
	}
	options.DialTimeout, options.ReadTimeout, options.WriteTimeout = callTimeout, callTimeout, callTimeout
	options.PoolSize, options.MinIdleConns = poolSize, idleConnections
	options.MaxRetries, options.DialerRetries = 1, 1 // every caller has its own answer without Redis
	return client.NewClient(options), nil
}

const (
	AreaCapacity = 200
	// reservationTime covers the moment between being admitted and appearing in
	// presence, so a crowd at the door is spread over the areas at once.
	reservationTime = 30 * time.Second
	// fallbackAreas spreads people without Redis; 25 areas hold 5,000 guests.
	fallbackAreas = 25
)

// assignArea returns the area a guest already is in, else the first one with
// space, else a new one.
var assignArea = client.NewScript(`
local now, expires, guest, capacity, prefix = tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3], tonumber(ARGV[4]), ARGV[5]
local count = tonumber(redis.call('GET', KEYS[1]) or '0')
local chosen
for number = 1, count do
  local key = prefix .. 'area-' .. number
  local seen = redis.call('ZSCORE', key, guest)
  if seen and tonumber(seen) > now then chosen = number break end
  if not chosen and redis.call('ZCOUNT', key, now, '+inf') < capacity then chosen = -number end
end
if not chosen then
  chosen = count + 1
  redis.call('SET', KEYS[1], chosen, 'EX', 172800)
end
local area = 'area-' .. math.abs(chosen)
redis.call('ZADD', prefix .. area, 'GT', expires, guest)
redis.call('EXPIRE', prefix .. area, 172800)
return area
`)

type Areas struct {
	Client *client.Client
	Clock  application.Clock
}

func (areas Areas) Assign(ctx context.Context, showID, guestID string) string {
	ctx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	now := areas.Clock.Now()
	// Both keys carry the same hash tag, so this also works on Redis Cluster.
	area, err := assignArea.Run(ctx, areas.Client, []string{contracts.AreaCountKey(showID)},
		now.UnixMilli(), now.Add(reservationTime).UnixMilli(), guestID, AreaCapacity, contracts.PresenceKey(showID, "")).Text()
	if err != nil {
		hasher := fnv.New32a()
		_, _ = hasher.Write([]byte(guestID))
		return fmt.Sprintf("area-%d", hasher.Sum32()%fallbackAreas+1)
	}
	return area
}

var countAttempt = client.NewScript(`
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return count
`)

// RateLimiter counts in Redis, which all instances share, and falls back to
// counting in memory.
type RateLimiter struct {
	client *client.Client
	mutex  sync.Mutex
	local  map[string]*window
}

type window struct {
	count  int
	endsAt time.Time
}

func NewRateLimiter(connection *client.Client) *RateLimiter {
	return &RateLimiter{client: connection, local: map[string]*window{}}
}

func (limiter *RateLimiter) Allow(ctx context.Context, limit application.RateLimit, subject string) bool {
	key := "rate:" + limit.Action + ":" + subject
	ctx, cancel := context.WithTimeout(ctx, callTimeout)
	defer cancel()
	count, err := countAttempt.Run(ctx, limiter.client, []string{key}, limit.Per.Milliseconds()).Int()
	if err != nil {
		if limit.RefusesWhenUnsure {
			return false
		}
		count = limiter.countLocally(key, limit.Per, time.Now())
	}
	return count <= limit.Count
}

const maximumLocalWindows = 100_000

func (limiter *RateLimiter) countLocally(key string, per time.Duration, now time.Time) int {
	limiter.mutex.Lock()
	defer limiter.mutex.Unlock()
	if len(limiter.local) >= maximumLocalWindows {
		for name, current := range limiter.local {
			if now.After(current.endsAt) {
				delete(limiter.local, name)
			}
		}
		if len(limiter.local) >= maximumLocalWindows {
			clear(limiter.local)
		}
	}
	current := limiter.local[key]
	if current == nil || now.After(current.endsAt) {
		current = &window{endsAt: now.Add(per)}
		limiter.local[key] = current
	}
	current.count++
	return current.count
}

type ChatArchive struct{ Client *client.Client }

func (archive ChatArchive) Find(ctx context.Context, messageID string) (application.ReportedMessage, error) {
	body, err := archive.Client.Get(ctx, contracts.ArchivedChatKey(messageID)).Bytes()
	if errors.Is(err, client.Nil) {
		return application.ReportedMessage{}, application.ErrMessageNotFound
	}
	if err != nil {
		return application.ReportedMessage{}, err
	}
	var archived contracts.ArchivedChat
	if err := json.Unmarshal(body, &archived); err != nil {
		return application.ReportedMessage{}, fmt.Errorf("archived chat: %w", err)
	}
	return application.ReportedMessage{MessageID: archived.Entry.ChatMessageID, ShowID: archived.ShowID, AuthorID: archived.Entry.GuestID, Text: archived.Entry.Text}, nil
}

// instanceGoneAfter is three reports of an instance where nothing happens.
const instanceGoneAfter = 90 * time.Second

// ListInstances leaves out the instances that stopped reporting.
func ListInstances(ctx context.Context, connection *client.Client, now time.Time) ([]application.RealtimeServer, error) {
	values, err := connection.HGetAll(ctx, contracts.InstancesKey).Result()
	if err != nil {
		return nil, err
	}
	servers := []application.RealtimeServer{}
	for _, value := range values {
		var status contracts.InstanceStatus
		if json.Unmarshal([]byte(value), &status) != nil {
			continue
		}
		reportedAt := time.UnixMilli(status.ReportedAtMilliseconds).UTC()
		if now.Sub(reportedAt) > instanceGoneAfter {
			continue
		}
		servers = append(servers, application.RealtimeServer{
			InstanceID: status.InstanceID, Connections: status.Connections, MessagesPerSec: status.MessagesPerSecond,
			DriftP95: time.Duration(status.DriftP95Milliseconds) * time.Millisecond, LoadSheddingStep: status.LoadLevel, ReportedAt: reportedAt,
		})
	}
	slices.SortFunc(servers, func(left, right application.RealtimeServer) int {
		return strings.Compare(left.InstanceID, right.InstanceID)
	})
	return servers, nil
}
