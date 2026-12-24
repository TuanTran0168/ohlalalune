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
	"strings"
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
	address, keyFile, keyID string
	shows                   []string
	guests, wanderers       int
	arriveWithin, holdFor   time.Duration
	changeRoomEvery         time.Duration
}

func main() {
	var options options
	var shows string
	flag.StringVar(&options.address, "address", "ws://proxy/live", "the WebSocket to connect to")
	flag.StringVar(&shows, "shows", "", "the shows to attend, separated by commas")
	flag.StringVar(&options.keyFile, "key", "/keys/admission-private.pem", "the local signing key")
	flag.StringVar(&options.keyID, "key-id", "local-1", "the name of the signing key")
	flag.IntVar(&options.guests, "guests", 5_000, "how many guests, shared among the shows")
	flag.IntVar(&options.wanderers, "wanderers", 0, "how many more have a ticket for every show and change rooms all the time")
	flag.DurationVar(&options.changeRoomEvery, "change-room-every", 4*time.Second, "how long a wanderer stays, on average")
	flag.DurationVar(&options.arriveWithin, "arrive-within", 15*time.Second, "how long the doors are busy")
	flag.DurationVar(&options.holdFor, "hold-for", 30*time.Second, "how long to measure")
	flag.Parse()
	options.shows = strings.Split(shows, ",")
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
	house, guests, err := invite(key, options)
	if err != nil {
		return err
	}
	visit, goHome := context.WithCancel(ctx)
	var waitGroup sync.WaitGroup
	defer waitGroup.Wait()
	defer goHome()

	startedAt := time.Now()
	pause := options.arriveWithin / time.Duration(len(guests))
	for number, guest := range guests {
		time.Sleep(time.Until(startedAt.Add(time.Duration(number) * pause)))
		waitGroup.Go(func() { guest.attend(visit) })
	}
	arrived, everybodyArrived := house.waitUntilFull(ctx, startedAt, options.guests)
	report("arrived", map[string]any{
		"guests": house.inside(), "isComplete": everybodyArrived, "tookMilliseconds": arrived.Milliseconds(),
		"refusals": house.refusals(), "reasons": house.reasons(),
	})
	if !everybodyArrived {
		return errors.New("not everybody could come in")
	}

	time.Sleep(settleFor)
	messagesBefore, holdStartedAt := house.messages(), time.Now()
	for time.Since(holdStartedAt) < options.holdFor && ctx.Err() == nil {
		for room, crowd := range house {
			if err := crowd.toast(ctx, guests[hostOf(room, options)]); err != nil {
				return fmt.Errorf("the guest who raises a glass is gone: %w", err)
			}
		}
		time.Sleep(toastEvery)
	}
	perSecond := float64(house.messages()-messagesBefore) / time.Since(holdStartedAt).Seconds()
	rooms := make([]map[string]any, len(house))
	for room, crowd := range house {
		rooms[room] = crowd.findings(options.shows[room])
	}
	report("held", map[string]any{"messagesPerSecond": int64(perSecond), "rooms": rooms})

	refusalsBefore, droppedAt := house.refusals(), time.Now()
	house.dropEverybody()
	for house.inside() > int64(options.guests)/2 && time.Since(droppedAt) < time.Second {
		time.Sleep(time.Millisecond)
	}
	returned, everybodyReturned := house.waitUntilFull(ctx, droppedAt, options.guests)
	report("returned", map[string]any{
		"guests": house.inside(), "isComplete": everybodyReturned, "tookMilliseconds": returned.Milliseconds(),
		"refusals": house.refusals() - refusalsBefore, "reasons": house.reasons(),
	})
	return nil
}

// invite spreads the guests over the rooms. Wanderers come after them, start in
// different rooms and have a ticket for each.
func invite(key ed25519.PrivateKey, options options) (house, []*guest, error) {
	everybody := options.guests + options.wanderers
	house, guests := make(house, len(options.shows)), make([]*guest, everybody)
	for room := range house {
		house[room] = newCrowd(options.address, room, everybody)
	}
	for number := range guests {
		guests[number] = &guest{number: number, seat: number / len(house)}
		rooms := 1
		if number >= options.guests {
			rooms, guests[number].changesRoomEvery = len(house), options.changeRoomEvery
		}
		guestID := uuid.NewString()
		for step := range rooms {
			room := (number + step) % len(house)
			token, err := admit(key, options, guestID, number, room)
			if err != nil {
				return nil, nil, err
			}
			guests[number].tickets = append(guests[number].tickets, ticket{token, house[room]})
		}
	}
	return house, guests, nil
}

// hostOf is somebody of that room who stays there.
func hostOf(room int, options options) int {
	middle := options.guests / 2
	return middle - middle%len(options.shows) + room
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

func admit(key ed25519.PrivateKey, options options, guestID string, number, room int) (string, error) {
	now := time.Now()
	body, err := json.Marshal(contracts.AdmissionClaims{
		Audience: contracts.AdmissionAudience, GuestID: guestID, IssuedAt: now.Unix(), ExpiresAt: now.Add(tokenLifetime).Unix(),
		ShowID: options.shows[room], DisplayName: fmt.Sprintf("Khách %d", number), AreaID: fmt.Sprintf("area-%d", number/len(options.shows)/areaSize+1), CanChat: true,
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
