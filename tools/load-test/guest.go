package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

const (
	largestMessage   = 1 << 20
	answerWithin     = 10 * time.Second
	firstWait        = 500 * time.Millisecond
	longestWait      = 15 * time.Second
	reportEvery      = 5 * time.Second
	clapEvery        = 250 * time.Millisecond
	chatEvery        = 5 * time.Second
	oneInClaps       = 10
	oneInChats       = 200 // about one guest in every area
	markedGesture    = "raise_glass"
	markedChatPrefix = "phòng "
)

// guest behaves like one browser: it reads everything, reports its position,
// and comes back with growing, uneven waits when the connection is lost.
type guest struct {
	number int
	// seat counts within a room, so every room gets its share of loud guests.
	seat    int
	tickets []ticket
	// changesRoomEvery is zero for those who stay where they are.
	changesRoomEvery time.Duration
	playing          atomic.Pointer[segment]
}

// ticket lets a guest into one room.
type ticket struct {
	token string
	crowd *crowd
}

type segment struct {
	ID       string `json:"segmentId"`
	StartsAt int64  `json:"startsAtMilliseconds"`
}

type serverMessage struct {
	Type string `json:"type"`
	Data struct {
		Order   [3]int64 `json:"order"`
		Current segment  `json:"current"`
		Cue     struct {
			Current segment `json:"current"`
		} `json:"cue"`
		Gestures map[string]struct {
			Burst float64 `json:"burst"`
		} `json:"gestures"`
		Text string `json:"text"`
	} `json:"data"`
}

// attend stays in the room until the context ends.
func (guest *guest) attend(ctx context.Context) {
	for failures, room := 0, 0; ctx.Err() == nil; failures++ {
		wasInside, isMovingOn := guest.visit(ctx, guest.tickets[room%len(guest.tickets)])
		if isMovingOn {
			room, failures = room+1, 0
			continue
		}
		if wasInside {
			failures = 0
		}
		longest := min(firstWait<<min(failures, 10), longestWait)
		select {
		case <-ctx.Done():
		case <-time.After(longest/2 + rand.N(longest/2)):
		}
	}
}

func (guest *guest) visit(parent context.Context, ticket ticket) (wasInside, isMovingOn bool) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	crowd, knockedAt := ticket.crowd, time.Now()
	dialContext, stopDialing := context.WithTimeout(ctx, answerWithin)
	defer stopDialing()
	socket, response, err := websocket.Dial(dialContext, crowd.address, &websocket.DialOptions{HTTPClient: crowd.client})
	if response != nil && response.Body != nil {
		defer response.Body.Close()
	}
	if err != nil {
		crowd.refused(err)
		return false, false
	}
	defer socket.CloseNow() //nolint:errcheck // it is over either way
	socket.SetReadLimit(largestMessage)
	crowd.follow(guest.number, socket)
	if err := guest.say(ctx, socket, "authenticate", map[string]any{"admissionToken": ticket.token}); err != nil {
		return false, false
	}
	var hasLeft atomic.Bool
	for {
		_, body, err := socket.Read(ctx)
		if err != nil {
			isMovingOn = hasLeft.Load()
			if wasInside {
				crowd.left(parent.Err() == nil && !isMovingOn)
			}
			return wasInside, isMovingOn
		}
		var message serverMessage
		if err := json.Unmarshal(body, &message); err != nil {
			crowd.refused(fmt.Errorf("unreadable message: %w", err))
			return wasInside, false
		}
		if message.Type == "welcome" {
			wasInside = true
			guest.playing.Store(&message.Data.Cue.Current)
			crowd.arrived(time.Since(knockedAt))
			go guest.behave(ctx, socket, crowd.room)
			if guest.changesRoomEvery > 0 {
				time.AfterFunc(guest.changesRoomEvery/2+rand.N(guest.changesRoomEvery), func() {
					hasLeft.Store(true)
					_ = socket.CloseNow()
				})
			}
		}
		if message.Type == "stage_cue" {
			guest.playing.Store(&message.Data.Current)
		}
		crowd.heard(guest.number, message)
	}
}

func (guest *guest) behave(ctx context.Context, socket *websocket.Conn, room int) {
	reports := time.NewTicker(reportEvery)
	defer reports.Stop()
	var claps, chats <-chan time.Time
	if guest.seat%oneInClaps == 0 {
		ticker := time.NewTicker(clapEvery)
		defer ticker.Stop()
		claps = ticker.C
	}
	if guest.seat%oneInChats == 1 {
		ticker := time.NewTicker(chatEvery)
		defer ticker.Stop()
		chats = ticker.C
	}
	for {
		var err error
		select {
		case <-ctx.Done():
			return
		case <-reports.C:
			playing, now := guest.playing.Load(), time.Now().UnixMilli()
			err = guest.say(ctx, socket, "playback_report", map[string]any{
				"segmentId": playing.ID, "positionMilliseconds": max(0, now-playing.StartsAt), "measuredAtMilliseconds": now,
				"playerState": "playing", "isFollowingShow": true,
			})
		case <-claps:
			err = guest.say(ctx, socket, "gesture", map[string]any{"key": "clap"})
		case <-chats:
			text := writeChat(room, time.Now())
			err = guest.say(ctx, socket, "chat_message", map[string]any{"clientMessageId": text, "scope": "area", "text": text})
		}
		if err != nil {
			return
		}
	}
}

func (guest *guest) say(ctx context.Context, socket *websocket.Conn, kind string, data any) error {
	body, err := json.Marshal(map[string]any{"type": kind, "data": data})
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, answerWithin)
	defer cancel()
	return socket.Write(ctx, websocket.MessageText, body)
}
