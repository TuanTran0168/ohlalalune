package kafka

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

func TestDecodeAttendance(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/attendance-recorded.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	attendances, err := decodeAttendance(body)
	if err != nil || len(attendances) != 2 || attendances[1].SegmentID != "s3" || attendances[1].HeardAt.UnixMilli() != 1_800_106_200_000 {
		t.Errorf("%+v, %v", attendances, err)
	}
	for _, broken := range []string{`{`, `{"messageId":"m","schemaVersion":1,"data":{"showId":"no","performanceId":"no","guestIds":[]}}`} {
		if _, err := decodeAttendance([]byte(broken)); err == nil {
			t.Errorf("%s was accepted", broken)
		}
	}
}

type recordingStore struct {
	mutex sync.Mutex
	// refused fails this many times. Older messages in the topic must not use
	// the failures up.
	refused  string
	failures int
	seen     []string
}

func (store *recordingStore) Record(_ context.Context, attendances []application.Attendance) error {
	store.mutex.Lock()
	defer store.mutex.Unlock()
	isRefused := slices.ContainsFunc(attendances, func(attendance application.Attendance) bool { return attendance.GuestID == store.refused })
	if isRefused && store.failures > 0 {
		store.failures--
		return context.DeadlineExceeded
	}
	for _, attendance := range attendances {
		store.seen = append(store.seen, attendance.GuestID)
	}
	return nil
}

func (store *recordingStore) has(guestID string) bool {
	store.mutex.Lock()
	defer store.mutex.Unlock()
	return slices.Contains(store.seen, guestID)
}

// A broker answers that a topic was created before it is ready to hold it. The
// outbox tries again until it is, so a test that publishes once would be
// stricter than the service.
func publishAsTheOutboxDoes(t *testing.T, publisher broker.Publisher, messages []outbox.Message) {
	t.Helper()
	const patience = 30 * time.Second
	ctx, cancel := context.WithTimeout(t.Context(), patience)
	defer cancel()
	for {
		err := publisher.Publish(ctx, messages)
		if err == nil {
			return
		}
		if ctx.Err() != nil {
			t.Fatal(err)
		}
		time.Sleep(200 * time.Millisecond)
	}
}

// Needs a broker: TEST_KAFKA_BROKERS=localhost:29092
func TestAttendanceSurvivesABrokenMessageAndABrokenDatabase(t *testing.T) {
	address := os.Getenv("TEST_KAFKA_BROKERS")
	if address == "" {
		t.Skip("TEST_KAFKA_BROKERS is not set")
	}
	client, err := NewClient([]string{address})
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	if err := EnsureTopics(t.Context(), client, 1); err != nil {
		t.Fatal(err)
	}
	if err := EnsureTopics(t.Context(), client, 1); err != nil {
		t.Fatalf("creating the topics again must be harmless: %v", err)
	}
	identifiers := system.Identifiers{}
	guestID, showID := identifiers.NewID(), identifiers.NewID()
	good, _ := json.Marshal(contracts.Message[contracts.AttendanceRecorded]{
		MessageID: "m", SchemaVersion: contracts.SchemaVersion, OccurredAtMilliseconds: 1,
		Data: contracts.AttendanceRecorded{ShowID: showID, SegmentID: "s1", PerformanceID: showID, GuestIDs: []string{guestID}},
	})
	publishAsTheOutboxDoes(t, broker.Publisher{Client: client}, []outbox.Message{
		{Topic: contracts.TopicAttendanceRecorded, Key: showID, Payload: []byte("broken " + guestID)},
		{Topic: contracts.TopicAttendanceRecorded, Key: showID, Payload: good},
	})
	// Every failure makes the consumer go back to where the batch began.
	store := &recordingStore{refused: guestID, failures: 3}
	consumer, err := NewAttendanceConsumer([]string{address}, "test-"+guestID, store, slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	finished := make(chan struct{})
	go func() { defer close(finished); _ = consumer.Run(ctx) }()
	for !store.has(guestID) && ctx.Err() == nil {
		time.Sleep(50 * time.Millisecond)
	}
	cancel()
	<-finished
	if !store.has(guestID) {
		t.Fatal("the good message behind the broken one was never saved")
	}
	if store.failures != 0 {
		t.Fatalf("%d failures were never met", store.failures)
	}
	letters, err := NewClient([]string{address}, kgo.ConsumeTopics(contracts.TopicAttendanceDeadLetter), kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()))
	if err != nil {
		t.Fatal(err)
	}
	defer letters.Close()
	deadline, stop := context.WithTimeout(t.Context(), 10*time.Second)
	defer stop()
	for deadline.Err() == nil {
		for _, record := range letters.PollFetches(deadline).Records() {
			if string(record.Value) == "broken "+guestID {
				return
			}
		}
	}
	t.Error("the broken message was not set aside")
}

func TestDecodeAMessage(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/chat-message.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	message, err := decodeSentMessage(&kgo.Record{Value: body, Offset: 12})
	expected := application.SentMessage{
		Offset: 12, ID: "0194a1f0-0000-7000-8000-0000000000c1", ShowID: "0194a1f0-0000-7000-8000-000000000001", ChannelID: "area-1",
		AuthorID: "0194a1f0-0000-7000-8000-0000000000a1", Text: "Bài này hay quá", At: time.UnixMilli(1_800_106_220_000).UTC(),
	}
	if err != nil || message.SentMessage != expected || message.isCompanion {
		t.Errorf("%+v, %v", message, err)
	}
}

type countedMessages struct{ messages []application.SentMessage }

func (counted *countedMessages) Record(_ context.Context, _ string, _ int32, messages []application.SentMessage) error {
	counted.messages = append(counted.messages, messages...)
	return nil
}

func TestWhatSimulatedGuestsSayIsNotRecorded(t *testing.T) {
	records := make([]*kgo.Record, 0, 2)
	for offset, name := range []string{"chat-message", "chat-message-companion"} {
		body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/" + name + ".v1.json")
		if err != nil {
			t.Fatal(err)
		}
		records = append(records, &kgo.Record{Value: body, Offset: int64(offset)})
	}
	counted := &countedMessages{}
	if err := (messageHandler{counted, slog.New(slog.DiscardHandler)}).Handle(t.Context(), records); err != nil || len(counted.messages) != 1 || counted.messages[0].Offset != 0 {
		t.Errorf("%+v, %v", counted.messages, err)
	}
}

func TestDecodeAQuietMoment(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/room-moment-quiet.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	moment, err := decodeMoment(body)
	if err != nil || moment.PerformanceID != "0194a1f0-0000-7000-8000-0000000000b1" || len(moment.Gestures) != 0 {
		t.Errorf("%+v, %v", moment, err)
	}
	if _, err := decodeMoment([]byte(strings.ReplaceAll(string(body), moment.PerformanceID, "a song"))); err == nil {
		t.Error("a song without an identifier was accepted")
	}
}

func TestDecodeMoment(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/room-moment.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	moment, err := decodeMoment(body)
	if err != nil || moment.At.UnixMilli() != 1_800_106_700_000 || *moment.AudienceCount != 48 || *moment.Gestures[application.GestureEncore].Share != 0.5 || moment.Gestures["clap"].Share != nil {
		t.Errorf("%+v, %v", moment, err)
	}
	if _, err := decodeMoment([]byte(strings.ReplaceAll(string(body), "0194a1f0-0000-7000-8000-000000000001", "nowhere"))); err == nil {
		t.Error("a moment of no show was accepted")
	}
}
