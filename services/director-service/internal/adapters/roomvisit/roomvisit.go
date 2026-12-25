// Package roomvisit lets a simulated guest into a room through the same
// WebSocket that browsers use, with the same limits.
package roomvisit

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	largestMessage = 1 << 20
	scopeArea      = "area"
)

var errUnreadable = errors.New("the room said something unreadable")

// Door knows the addresses of all realtime instances.
type Door struct{ Addresses []string }

// Enter spreads the guests over the instances, and tries the next one after a
// failure.
func (door Door) Enter(ctx context.Context, guest, attempt int, admissionToken string) (application.RoomVisit, error) {
	address := door.Addresses[(guest+attempt)%len(door.Addresses)]
	socket, response, err := websocket.Dial(ctx, address, nil)
	if response != nil && response.Body != nil {
		defer response.Body.Close()
	}
	if err != nil {
		return nil, fmt.Errorf("the room does not answer: %w", err)
	}
	socket.SetReadLimit(largestMessage)
	visit := &visit{socket: socket}
	if err := visit.send(ctx, messageAuthenticate, authentication{admissionToken}); err != nil {
		visit.Leave()
		return nil, err
	}
	if visit.welcome, err = visit.Listen(ctx); err != nil {
		visit.Leave()
		return nil, fmt.Errorf("the room let nobody in: %w", err)
	}
	return visit, nil
}

type visit struct {
	socket *websocket.Conn
	// welcome is what was heard on entering. It is told first.
	welcome application.RoomNews
}

func (visit *visit) Listen(ctx context.Context) (application.RoomNews, error) {
	if news := visit.welcome; news != (application.RoomNews{}) {
		visit.welcome = application.RoomNews{}
		return news, nil
	}
	for {
		_, body, err := visit.socket.Read(ctx)
		if err != nil {
			return application.RoomNews{}, err
		}
		news, err := decode(body)
		if err != nil {
			return application.RoomNews{}, err
		}
		if news != (application.RoomNews{}) {
			return news, nil
		}
	}
}

func (visit *visit) Gesture(ctx context.Context, gesture company.Gesture) error {
	return visit.send(ctx, messageGesture, performedGesture{Key: string(gesture), IsActive: gesture.Lasts()})
}

func (visit *visit) Say(ctx context.Context, text string) error {
	return visit.send(ctx, messageChat, sentChat{ClientMessageID: uuid.NewString(), Scope: scopeArea, Text: text})
}

func (visit *visit) Leave() { _ = visit.socket.CloseNow() }

func (visit *visit) send(ctx context.Context, kind string, data any) error {
	body, err := json.Marshal(clientMessage{kind, data})
	if err != nil {
		return err
	}
	return visit.socket.Write(ctx, websocket.MessageText, body)
}

const (
	messageAuthenticate = "authenticate"
	messageGesture      = "gesture"
	messageChat         = "chat_message"
	messageWelcome      = "welcome"
	messageCue          = "stage_cue"
	messagePulse        = "room_pulse"
)

type clientMessage struct {
	Type string `json:"type"`
	Data any    `json:"data"`
}

type authentication struct {
	AdmissionToken string `json:"admissionToken"`
}

type performedGesture struct {
	Key      string `json:"key"`
	IsActive bool   `json:"isActive,omitempty"`
}

type sentChat struct {
	ClientMessageID string `json:"clientMessageId"`
	Scope           string `json:"scope"`
	Text            string `json:"text"`
}

type serverMessage struct {
	Type string          `json:"type"`
	Data json.RawMessage `json:"data"`
}

type welcome struct {
	Cue   contracts.StageCue  `json:"cue"`
	Pulse contracts.RoomPulse `json:"pulse"`
}

// decode returns nothing for messages that simulated guests do not care about.
func decode(body []byte) (application.RoomNews, error) {
	var message serverMessage
	if err := json.Unmarshal(body, &message); err != nil {
		return application.RoomNews{}, errUnreadable
	}
	switch message.Type {
	case messageWelcome:
		welcome, err := read[welcome](message)
		return application.RoomNews{Playing: playing(welcome.Cue), Audience: audience(welcome.Pulse)}, err
	case messageCue:
		cue, err := read[contracts.StageCue](message)
		return application.RoomNews{Playing: playing(cue)}, err
	case messagePulse:
		pulse, err := read[contracts.RoomPulse](message)
		return application.RoomNews{Audience: audience(pulse)}, err
	case messageChat:
		entry, err := read[contracts.ChatEntry](message)
		if entry.IsCompanion {
			return application.RoomNews{}, err // they do not talk with each other for ever
		}
		return application.RoomNews{Said: entry.Text}, err
	}
	return application.RoomNews{}, nil
}

func read[Data any](message serverMessage) (data Data, err error) {
	if json.Unmarshal(message.Data, &data) != nil {
		err = fmt.Errorf("%w: %s", errUnreadable, message.Type)
	}
	return data, err
}

func playing(cue contracts.StageCue) *application.PlayingNow {
	return &application.PlayingNow{SegmentID: cue.Current.SegmentID, Kind: show.SegmentKind(cue.Current.Kind), PerformanceID: cue.Current.PerformanceID}
}

// audience is nil while the realtime service cannot count.
func audience(pulse contracts.RoomPulse) *application.Audience {
	if pulse.AudienceCount == nil {
		return nil
	}
	return &application.Audience{Total: int(*pulse.AudienceCount), Companions: int(pulse.CompanionCount)}
}
