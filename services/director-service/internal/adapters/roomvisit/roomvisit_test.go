package roomvisit

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/coder/websocket"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func fixture(t *testing.T, name string) (messages []json.RawMessage) {
	t.Helper()
	body, err := os.ReadFile(filepath.Join("../../../../../contracts/fixtures/websocket", name+".json"))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(body, &messages); err != nil {
		t.Fatal(err)
	}
	return messages
}

// room answers like the realtime service, with the messages of the contract.
func room(t *testing.T, heard chan<- map[string]any, says []json.RawMessage) string {
	server := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		socket, err := websocket.Accept(response, request, nil)
		if err != nil {
			return
		}
		defer socket.CloseNow() //nolint:errcheck // it is over either way
		listen := func() bool {
			_, body, err := socket.Read(request.Context())
			var message map[string]any
			if err != nil || json.Unmarshal(body, &message) != nil {
				return false
			}
			heard <- message
			return true
		}
		if !listen() {
			return
		}
		for _, message := range says {
			if socket.Write(request.Context(), websocket.MessageText, message) != nil {
				return
			}
		}
		for listen() {
		}
	}))
	t.Cleanup(server.Close)
	return "ws" + strings.TrimPrefix(server.URL, "http")
}

func TestASimulatedGuestHearsWhatTheContractSays(t *testing.T) {
	heard := make(chan map[string]any, 10)
	says := slices.Concat(fixture(t, "server-messages.v1"), fixture(t, "server-messages-companions.v1"))
	// The first address is of an instance that is gone.
	door := Door{Addresses: []string{"ws://127.0.0.1:1", room(t, heard, says)}}
	if _, err := door.Enter(t.Context(), 0, 0, "a.b.c"); err == nil {
		t.Fatal("somebody opened a door that is not there")
	}
	inside, err := door.Enter(t.Context(), 0, 1, "a.b.c")
	if err != nil {
		t.Fatal(err)
	}
	defer inside.Leave()
	song := &application.PlayingNow{SegmentID: "s3", Kind: show.SegmentSong, PerformanceID: "p1"}
	first, err := inside.Listen(t.Context())
	if err != nil || !reflect.DeepEqual(first.Playing, song) {
		t.Fatalf("%+v, %v", first, err)
	}
	for _, expected := range []application.RoomNews{
		{Playing: song},
		{Audience: &application.Audience{Total: 54}},
		{Said: "Bài này hay quá"},
		{Audience: &application.Audience{Total: 54, Companions: 20}},
	} {
		if news, err := inside.Listen(t.Context()); err != nil || !reflect.DeepEqual(news, expected) {
			t.Fatalf("%+v instead of %+v, %v", news, expected, err)
		}
	}
	if people := (application.Audience{Total: 54, Companions: 20}).People(); people != 34 {
		t.Errorf("%d people", people)
	}
}

func TestWhatASimulatedGuestDoesFollowsTheContract(t *testing.T) {
	heard := make(chan map[string]any, 10)
	inside, err := Door{Addresses: []string{room(t, heard, fixture(t, "server-messages.v1")[:1])}}.Enter(t.Context(), 7, 0, "header.payload.signature")
	if err != nil {
		t.Fatal(err)
	}
	defer inside.Leave()
	for _, err := range []error{
		inside.Gesture(t.Context(), company.Clap), inside.Gesture(t.Context(), company.PhoneLight), inside.Say(t.Context(), "Cụng ly nào"),
	} {
		if err != nil {
			t.Fatal(err)
		}
	}
	for index, body := range fixture(t, "client-messages.v1") {
		var expected map[string]any
		if err := json.Unmarshal(body, &expected); err != nil {
			t.Fatal(err)
		}
		if expected["type"] == "clock_ping" || expected["type"] == "playback_report" {
			continue // simulated guests keep no clock and play no sound
		}
		got := <-heard
		if expected["type"] == "chat_message" {
			data, wanted := got["data"].(map[string]any), expected["data"].(map[string]any)
			wanted["scope"], wanted["clientMessageId"] = "area", data["clientMessageId"]
		}
		if !reflect.DeepEqual(got, expected) {
			t.Errorf("message %d: %v instead of %v", index, got, expected)
		}
	}
}
