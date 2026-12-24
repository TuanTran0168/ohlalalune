// Command load-test fills one show with guests and measures what they notice.
// It runs inside the network of the stack and writes its findings as JSON
// lines; measure.mjs starts it and turns them into a report.
//
// It signs admission tokens with the key of the local stack, because the API
// rightly limits how many newcomers one address may send. That also means it
// can never be pointed at a production system.
package main

import (
	"context"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

const (
	areaSize        = 200
	tokenLifetime   = 2 * time.Hour
	toastEvery      = 2500 * time.Millisecond
	settleFor       = 3 * time.Second
	lookEvery       = 50 * time.Millisecond
	arrivalPatience = 60 * time.Second
)

type options struct {
	address, showID, keyFile, keyID string
	guests                          int
	arriveWithin, holdFor           time.Duration
}

func main() {
	var options options
	flag.StringVar(&options.address, "address", "ws://proxy/live", "the WebSocket to connect to")
	flag.StringVar(&options.showID, "show", "", "the show to attend")
	flag.StringVar(&options.keyFile, "key", "/keys/admission-private.pem", "the local signing key")
	flag.StringVar(&options.keyID, "key-id", "local-1", "the name of the signing key")
	flag.IntVar(&options.guests, "guests", 5_000, "how many guests")
	flag.DurationVar(&options.arriveWithin, "arrive-within", 15*time.Second, "how long the doors are busy")
	flag.DurationVar(&options.holdFor, "hold-for", 30*time.Second, "how long to measure")
	flag.Parse()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := run(ctx, options); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, options options) error {
	key, err := readKey(options.keyFile)
	if err != nil {
		return err
	}
	guests := make([]*guest, options.guests)
	crowd := newCrowd(options.address, options.guests)
	for number := range guests {
		token, err := admit(key, options, number)
		if err != nil {
			return err
		}
		guests[number] = &guest{number: number, token: token, crowd: crowd}
	}

	visit, goHome := context.WithCancel(ctx)
	var waitGroup sync.WaitGroup
	defer waitGroup.Wait()
	defer goHome()

	startedAt := time.Now()
	pause := options.arriveWithin / time.Duration(options.guests)
	for number, guest := range guests {
		time.Sleep(time.Until(startedAt.Add(time.Duration(number) * pause)))
		waitGroup.Go(func() { guest.attend(visit) })
	}
	arrived, everybodyArrived := crowd.waitUntilFull(ctx, startedAt, options.guests)
	report("arrived", map[string]any{
		"guests": crowd.inside.Load(), "isComplete": everybodyArrived, "tookMilliseconds": arrived.Milliseconds(),
		"refusals": crowd.refusals.Load(), "reasons": crowd.reasons,
	})
	if !everybodyArrived {
		return errors.New("not everybody could come in")
	}

	time.Sleep(settleFor)
	messagesBefore, holdStartedAt := crowd.messages.Load(), time.Now()
	for time.Since(holdStartedAt) < options.holdFor && ctx.Err() == nil {
		if err := crowd.toast(ctx, guests[len(guests)/2]); err != nil {
			return fmt.Errorf("the guest who raises a glass is gone: %w", err)
		}
		time.Sleep(toastEvery)
	}
	perSecond := float64(crowd.messages.Load()-messagesBefore) / time.Since(holdStartedAt).Seconds()
	crowd.mutex.Lock()
	report("held", map[string]any{
		"lost": crowd.lost.Load(), "messagesPerSecond": int64(perSecond),
		"gesture": spreadOf(crowd.gestures), "chat": spreadOf(crowd.chats), "cueLateness": spreadOf(crowd.cues), "revisions": receivedAt(crowd.revisions),
	})
	crowd.mutex.Unlock()

	refusalsBefore := crowd.refusals.Load()
	droppedAt := time.Now()
	crowd.dropEverybody()
	for crowd.inside.Load() > int64(options.guests)/2 && time.Since(droppedAt) < time.Second {
		time.Sleep(time.Millisecond)
	}
	returned, everybodyReturned := crowd.waitUntilFull(ctx, droppedAt, options.guests)
	report("returned", map[string]any{
		"guests": crowd.inside.Load(), "isComplete": everybodyReturned, "tookMilliseconds": returned.Milliseconds(),
		"refusals": crowd.refusals.Load() - refusalsBefore, "reasons": crowd.reasons,
	})
	return nil
}

func (crowd *crowd) waitUntilFull(ctx context.Context, since time.Time, size int) (took time.Duration, isFull bool) {
	for ctx.Err() == nil && time.Since(since) < arrivalPatience {
		if crowd.inside.Load() >= int64(size) {
			return time.Since(since), true
		}
		time.Sleep(lookEvery)
	}
	return time.Since(since), false
}

// receivedAt tells when each change of the programme reached the guests, as
// absolute times: the moment of the change is only known to the database.
func receivedAt(revisions map[int64][]int64) map[int64]spread {
	times := map[int64]spread{}
	for revision, received := range revisions {
		times[revision] = spreadOf(received)
	}
	return times
}

func report(phase string, findings map[string]any) {
	findings["phase"] = phase
	_ = json.NewEncoder(os.Stdout).Encode(findings)
}

func readKey(path string) (ed25519.PrivateKey, error) {
	body, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	block, _ := pem.Decode(body)
	if block == nil {
		return nil, errors.New("the key is not PEM")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	key, isEd25519 := parsed.(ed25519.PrivateKey)
	if !isEd25519 {
		return nil, errors.New("the key is not an Ed25519 key")
	}
	return key, nil
}

func admit(key ed25519.PrivateKey, options options, number int) (string, error) {
	now := time.Now()
	body, err := json.Marshal(contracts.AdmissionClaims{
		Audience: contracts.AdmissionAudience, GuestID: uuid.NewString(), IssuedAt: now.Unix(), ExpiresAt: now.Add(tokenLifetime).Unix(),
		ShowID: options.showID, DisplayName: fmt.Sprintf("Khách %d", number), AreaID: fmt.Sprintf("area-%d", number/areaSize+1), CanChat: true,
	})
	if err != nil {
		return "", err
	}
	claims := jwt.MapClaims{}
	if err := json.Unmarshal(body, &claims); err != nil {
		return "", err
	}
	token := jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims)
	token.Header["kid"] = options.keyID
	return token.SignedString(key)
}
