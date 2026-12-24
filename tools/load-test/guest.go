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
	markedChatPrefix = "tin số "
)

// guest behaves like one browser: it reads everything, reports its position,
// and comes back with growing, uneven waits when the connection is lost.
type guest struct {
	number  int
	token   string
	crowd   *crowd
	playing atomic.Pointer[segment]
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
	for failures := 0; ctx.Err() == nil; failures++ {
		wasInside := guest.visit(ctx)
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

func (guest *guest) visit(parent context.Context) (wasInside bool) {
	ctx, cancel := context.WithCancel(parent)
	defer cancel()
	dialContext, stopDialing := context.WithTimeout(ctx, answerWithin)
	defer stopDialing()
	socket, response, err := websocket.Dial(dialContext, guest.crowd.address, &websocket.DialOptions{HTTPClient: guest.crowd.client})
	if response != nil && response.Body != nil {
		defer response.Body.Close()
	}
	if err != nil {
		guest.crowd.refused(err)
		return false
	}
	defer socket.CloseNow() //nolint:errcheck // it is over either way
	socket.SetReadLimit(largestMessage)
	guest.crowd.follow(guest.number, socket)
	if err := guest.say(ctx, socket, "authenticate", map[string]any{"admissionToken": guest.token}); err != nil {
		return false
	}
	for {
		_, body, err := socket.Read(ctx)
		if err != nil {
			if wasInside {
				guest.crowd.left(parent.Err() == nil)
			}
			return wasInside
		}
		var message serverMessage
		if err := json.Unmarshal(body, &message); err != nil {
			guest.crowd.refused(fmt.Errorf("unreadable message: %w", err))
			return wasInside
		}
		if message.Type == "welcome" {
			wasInside = true
			guest.playing.Store(&message.Data.Cue.Current)
			guest.crowd.arrived()
			go guest.behave(ctx, socket)
		}
		if message.Type == "stage_cue" {
			guest.playing.Store(&message.Data.Current)
		}
		guest.crowd.heard(guest.number, message)
	}
}

func (guest *guest) behave(ctx context.Context, socket *websocket.Conn) {
	reports := time.NewTicker(reportEvery)
	defer reports.Stop()
	var claps, chats <-chan time.Time
	if guest.number%oneInClaps == 0 {
		ticker := time.NewTicker(clapEvery)
		defer ticker.Stop()
		claps = ticker.C
	}
	if guest.number%oneInChats == 1 {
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
			// The text carries the time, so whoever reads it knows how old it is.
			text := fmt.Sprintf("%s%d", markedChatPrefix, time.Now().UnixMilli())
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
