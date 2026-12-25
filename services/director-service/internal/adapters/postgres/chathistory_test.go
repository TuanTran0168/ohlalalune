package postgres

import (
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

type conversation struct {
	t       *testing.T
	showID  string
	topic   string
	offset  int64
	started time.Time
}

func (talk *conversation) say(author guest.Guest, channelID, text string) string {
	talk.t.Helper()
	message := application.SentMessage{
		Offset: talk.offset, ID: identifiers.NewID(), ShowID: talk.showID, ChannelID: channelID, AuthorID: author.ID, Text: text,
		At: talk.started.Add(time.Duration(talk.offset) * time.Second),
	}
	talk.offset++
	for range 2 { // Kafka may repeat itself
		if err := (Messages{Pool: pool, KeepsText: true}).Record(talk.t.Context(), talk.topic, 0, []application.SentMessage{message}); err != nil {
			talk.t.Fatal(err)
		}
	}
	return message.ID
}

func startConversation(t *testing.T) *conversation {
	t.Helper()
	timeline, _ := newShow(t, show.ModeOnce)
	return &conversation{t: t, showID: timeline.ShowID, topic: "test-" + identifiers.NewID(), started: time.Now().Add(-time.Hour)}
}

func chatHistory() application.ChatHistory {
	return application.ChatHistory{
		Work: work(), Shows: work().Direct().Shows, Reader: ChatHistory{Pool: pool}, Areas: oneArea{},
		Door: application.Door{Work: work(), Sales: work().Sales()}, Limiter: allowAll{},
	}
}

func textsOf(messages []application.KeptMessage) (texts []string) {
	for _, message := range messages {
		texts = append(texts, message.Text)
	}
	return texts
}

func TestTheChatIsReadBackwardsPageByPage(t *testing.T) {
	talk, author := startConversation(t), newGuest(t, "An")
	const said = 95
	for index := range said {
		talk.say(author, "area-1", fmt.Sprint(index))
	}
	talk.say(author, "area-2", "elsewhere")
	var pages int
	var all []string
	before, hasEarlier := "", true
	for hasEarlier {
		messages, more, err := chatHistory().Read(t.Context(), author, talk.showID, "area", before)
		if err != nil || len(messages) == 0 || messages[0].AuthorName != "An" || messages[0].AuthorID != author.ID {
			t.Fatalf("%+v, %v", messages, err)
		}
		all = append(textsOf(messages), all...)
		before, hasEarlier = messages[0].ID, more
		pages++
	}
	if pages != 3 || len(all) != said || all[0] != "0" || all[said-1] != fmt.Sprint(said-1) {
		t.Errorf("%d pages: %v", pages, all)
	}
}

func TestEverybodyReadsOnlyWhatConcernsThem(t *testing.T) {
	talk := startConversation(t)
	reader, friend, rude, blocked := newGuest(t, "reader"), newGuest(t, "friend"), newGuest(t, "rude"), newGuest(t, "blocked")
	table, err := tables().Open(t.Context(), friend, talk.showID, "middle")
	if err != nil {
		t.Fatal(err)
	}
	talk.say(friend, table.ID, "secret")
	kept := talk.say(friend, "area-1", "hello")
	talk.say(rude, "area-1", "bad")
	talk.say(blocked, "area-1", "again me")
	stores := work().Direct()
	if err := errors.Join(
		stores.Moderation.SetBlocked(t.Context(), reader.ID, blocked.ID, true),
		stores.Moderation.SaveMute(t.Context(), rude.ID, time.Now().Add(time.Minute), "test"),
	); err != nil {
		t.Fatal(err)
	}
	read := func(visitor guest.Guest, scope string) []application.KeptMessage {
		t.Helper()
		messages, _, err := chatHistory().Read(t.Context(), visitor, talk.showID, scope, "")
		if err != nil {
			t.Fatal(err)
		}
		return messages
	}
	if found := textsOf(read(reader, "area")); len(found) != 1 || found[0] != "hello" {
		t.Errorf("the reader sees %v", found)
	}
	if found := read(reader, "table"); len(found) != 0 {
		t.Errorf("somebody without a table reads %v", found)
	}
	if found := textsOf(read(friend, "table")); len(found) != 1 || found[0] != "secret" {
		t.Errorf("the table reads %v", found)
	}

	archived, err := ChatHistory{Pool: pool}.Find(t.Context(), kept)
	if err != nil || archived.AuthorID != friend.ID || archived.Text != "hello" || archived.ShowID != talk.showID {
		t.Errorf("%+v, %v", archived, err)
	}
	if _, err := (ChatHistory{Pool: pool}).Find(t.Context(), "nonsense"); !errors.Is(err, application.ErrMessageNotFound) {
		t.Errorf("found nonsense: %v", err)
	}

	// Who is forgotten takes their name along. What they said stays.
	if _, err := pool.Exec(t.Context(), `DELETE FROM guests WHERE id = $1`, friend.ID); err != nil {
		t.Fatal(err)
	}
	if found := read(reader, "area"); len(found) != 1 || found[0].Text != "hello" || found[0].AuthorID != "" || found[0].AuthorName != "" {
		t.Errorf("%+v", found)
	}
}

func TestNobodyReadsWithoutATicketOrNonsense(t *testing.T) {
	talk, stranger := startConversation(t), newGuest(t, "stranger")
	talk.say(stranger, "area-1", "hello")
	history := chatHistory()
	if _, _, err := history.Read(t.Context(), stranger, talk.showID, "backstage", ""); !errors.Is(err, application.ErrUnknownScope) {
		t.Errorf("%v", err)
	}
	if _, _, err := history.Read(t.Context(), stranger, talk.showID, "area", "'; DROP"); !errors.Is(err, application.ErrMessageNotFound) {
		t.Errorf("%v", err)
	}
	if _, _, err := history.Read(t.Context(), stranger, "nowhere", "area", ""); !errors.Is(err, application.ErrShowNotFound) {
		t.Errorf("%v", err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO ticket_sales (show_id, price_points, capacity, is_open) VALUES ($1, 100, 10, true)`, talk.showID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := history.Read(t.Context(), stranger, talk.showID, "area", ""); !errors.Is(err, ticketing.ErrTicketRequired) {
		t.Errorf("%v", err)
	}
}
