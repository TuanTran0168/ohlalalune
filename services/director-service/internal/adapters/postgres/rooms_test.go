package postgres

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

func rooms(now time.Time) application.Rooms {
	return application.Rooms{
		Work: work(), Importer: application.ImportProgramme{Work: work(), Identifiers: identifiers}, Identifiers: identifiers, Clock: stubClock{now},
	}
}

func roomDraft(recordingIDs ...string) programme.RoomDraft {
	draft := programme.RoomDraft{Title: "Late jazz", SceneryKeys: []string{"jazz_cellar"}}
	for _, recordingID := range recordingIDs {
		draft.Songs = append(draft.Songs, programme.DraftSong{RecordingID: recordingID, Mood: scene.MoodWarm})
	}
	return draft
}

func findRoom(t *testing.T, showID string) (application.OpenRoom, bool) {
	t.Helper()
	open, err := rooms(moment()).List(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	index := slices.IndexFunc(open, func(room application.OpenRoom) bool { return room.ShowID == showID })
	if index < 0 {
		return application.OpenRoom{}, false
	}
	return open[index], true
}

func TestTheSongsOfARoomChangeWhileItPlays(t *testing.T) {
	shelf, member := newShelf(), newManager(t)
	stays, goes, comes := newReadyRecording(t, shelf), newReadyRecording(t, shelf), newReadyRecording(t, shelf)
	now := moment()
	opened, err := rooms(now).Open(t.Context(), member, roomDraft(stays.ID, goes.ID))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { closeRoom(t, opened.ShowID) })

	// The moment at which the song that stays is on stage.
	for opened.Performances[opened.Resolve(now).Current.PerformanceID].Source.URL != programme.PublishedURL(stays.Published.PlayableKey) {
		now = now.Add(time.Second)
	}
	now = now.Add(time.Second)
	if _, err := rooms(now).Change(t.Context(), member, opened.ShowID, opened.Revision, roomDraft(comes.ID, stays.ID)); err != nil {
		t.Fatal(err)
	}
	room, isOpen := findRoom(t, opened.ShowID)
	if !isOpen || len(room.Draft.Songs) != 2 || room.Draft.Songs[0].RecordingID != comes.ID {
		t.Fatalf("%+v", room.Draft)
	}
	if before, after := opened.Resolve(now).Current, room.Timeline.Resolve(now).Current; before != after {
		t.Errorf("the song was interrupted: %+v became %+v", before, after)
	}
	if err := archive(shelf, now).Remove(t.Context(), member, comes.ID); !errors.Is(err, recording.ErrInUse) {
		t.Errorf("a song of the room: %v", err)
	}
	if err := archive(shelf, now).Remove(t.Context(), member, goes.ID); err != nil {
		t.Errorf("a song that left the room: %v", err)
	}

	if _, err := rooms(now).Change(t.Context(), member, opened.ShowID, opened.Revision, roomDraft(stays.ID)); !errors.Is(err, application.ErrRevisionConflict) {
		t.Errorf("a change made from an old list: %v", err)
	}
}

func TestARoomFromAFileIsListedButItsSongsStay(t *testing.T) {
	now, member := moment(), newManager(t)
	house := rooms(now)
	house.OffersCompany = true
	song := newReadyRecording(t, newShelf())
	draft := roomDraft(song.ID)
	plan, err := draft.Plan(1, map[string]recording.Recording{song.ID: song}, programme.Opening{})
	if err != nil {
		t.Fatal(err)
	}
	plan.StartsAt = now
	opened, err := house.Importer.Execute(t.Context(), plan)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { closeRoom(t, opened.ShowID) })
	if room, isOpen := findRoom(t, opened.ShowID); !isOpen || !room.IsFromFile || room.Timeline.Title != "Late jazz" {
		t.Errorf("open %t, %+v", isOpen, room.StoredRoom)
	}
	if _, err := house.Change(t.Context(), member, opened.ShowID, opened.Revision, draft); !errors.Is(err, application.ErrRoomFromFile) {
		t.Errorf("changed: %v", err)
	}
	if err := house.InviteCompany(t.Context(), member, opened.ShowID, 10); err != nil {
		t.Error(err)
	}
}

func TestSeedingARoomTwiceOpensItOnce(t *testing.T) {
	now := moment()
	house := rooms(now)
	title := "Seeded " + identifiers.NewID()
	planOf := func(artist string, videoIDs ...string) programme.Programme {
		plan := programme.Programme{Title: title, Mode: show.ModeLoop, SceneryKeys: []string{"velvet_room", "jazz_cellar"}, Seed: 5, StartsAt: now.Add(-time.Hour)}
		for _, videoID := range videoIDs {
			plan.Performances = append(plan.Performances, programme.PlannedPerformance{Key: videoID, Mood: scene.MoodWarm, Performance: show.Performance{
				Title: videoID, Artist: artist, Genre: show.GenreBallad, Duration: 3 * time.Minute, Source: show.Source{Kind: show.SourceYouTube, VideoID: videoID},
			}})
			plan.RunningOrder = append(plan.RunningOrder, programme.PlannedSegment{Kind: show.SegmentSong, SongKey: videoID, StagingMode: show.StagingBigScreen})
		}
		return plan
	}
	var showID string
	for _, step := range []struct {
		plan    programme.Programme
		outcome application.SeedOutcome
		songs   int
	}{
		{planOf("Somebody", "aaaaaaaaaaa", "bbbbbbbbbbb"), application.SeedOpened, 2},
		{planOf("Somebody", "aaaaaaaaaaa", "bbbbbbbbbbb"), application.SeedKept, 2},
		{planOf("Somebody else", "aaaaaaaaaaa", "bbbbbbbbbbb"), application.SeedChanged, 2},
		{planOf("Somebody else", "aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"), application.SeedChanged, 3},
		{planOf("Somebody else", "aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"), application.SeedKept, 3},
	} {
		timeline, outcome, err := house.Seed(t.Context(), step.plan)
		if err != nil || outcome != step.outcome || len(timeline.Performances) != step.songs {
			t.Fatalf("%q with %d songs, expected %q: %v", outcome, len(timeline.Performances), step.outcome, err)
		}
		if showID == "" {
			showID = timeline.ShowID
			t.Cleanup(func() { closeRoom(t, showID) })
		}
		if timeline.ShowID != showID {
			t.Error("another room was opened")
		}
		if room, _ := findRoom(t, showID); room.Timeline.Revision != timeline.Revision {
			t.Errorf("revision %d is stored, not %d", room.Timeline.Revision, timeline.Revision)
		}
	}
	if _, _, err := house.Seed(t.Context(), programme.Programme{Title: title, Mode: show.ModeOnce}); !errors.Is(err, show.ErrNotARoom) {
		t.Errorf("an evening was seeded: %v", err)
	}
}

func TestSimulatedGuestsAreInvitedPerRoom(t *testing.T) {
	member, now := newManager(t), moment()
	house := rooms(now)
	house.OffersCompany = true
	opened, err := house.Open(t.Context(), member, roomDraft(newReadyRecording(t, newShelf()).ID))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { closeRoom(t, opened.ShowID) })
	wants := func(seats int) bool {
		t.Helper()
		wanted, err := work().Direct().Rooms.ListWithCompany(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		return slices.Contains(wanted, application.ConductedShow{ShowID: opened.ShowID, Revision: int64(seats)})
	}
	if room, _ := findRoom(t, opened.ShowID); room.CompanySeats != 0 || wants(0) {
		t.Errorf("a new room has %d seats for them", room.CompanySeats)
	}
	if err := house.InviteCompany(t.Context(), member, opened.ShowID, 20); err != nil {
		t.Fatal(err)
	}
	room, _ := findRoom(t, opened.ShowID)
	if room.CompanySeats != 20 || !wants(20) || room.Timeline.Revision != opened.Revision {
		t.Errorf("%d seats, revision %d", room.CompanySeats, room.Timeline.Revision)
	}
	closeRoom(t, opened.ShowID)
	if wants(20) {
		t.Error("they are wanted in a closed room")
	}
	if err := house.InviteCompany(t.Context(), member, opened.ShowID, 5); !errors.Is(err, application.ErrRoomNotFound) {
		t.Errorf("a closed room: %v", err)
	}
}

func closeRoom(t *testing.T, showID string) {
	t.Helper()
	if _, err := (application.ChangeShow{Work: work(), Clock: system.Clock{}}).Cancel(context.WithoutCancel(t.Context()), showID); err != nil && !errors.Is(err, show.ErrAlreadyOver) {
		t.Error(err)
	}
}

func TestOnlyOneOfTwoChangesOfARoomIsKept(t *testing.T) {
	member, song := newManager(t), newReadyRecording(t, newShelf())
	opened, err := rooms(moment()).Open(t.Context(), member, roomDraft(song.ID))
	if err != nil {
		t.Fatal(err)
	}
	var waitGroup sync.WaitGroup
	answers := make([]error, 8)
	for index := range answers {
		waitGroup.Go(func() {
			_, answers[index] = rooms(moment()).Change(t.Context(), member, opened.ShowID, opened.Revision, roomDraft(song.ID))
		})
	}
	waitGroup.Wait()
	kept := 0
	for _, err := range answers {
		if err == nil {
			kept++
		} else if !errors.Is(err, application.ErrRevisionConflict) {
			t.Error(err)
		}
	}
	if kept != 1 {
		t.Errorf("%d changes were kept", kept)
	}

	closeRoom(t, opened.ShowID)
	if _, isOpen := findRoom(t, opened.ShowID); isOpen {
		t.Error("a closed room is not listed")
	}
	if _, err := rooms(moment()).Change(t.Context(), member, opened.ShowID, opened.Revision+2, roomDraft(song.ID)); !errors.Is(err, application.ErrRoomNotFound) {
		t.Errorf("a closed room: %v", err)
	}
}

// A room that never closes must not remember every table it ever had.
func TestEmptyTablesOfARoomAreForgotten(t *testing.T) {
	timeline, _ := newShow(t, show.ModeLoop)
	evening, _ := newShow(t, show.ModeOnce)
	open := func(showID, name string) (seating.Table, string) {
		visitor := newGuest(t, name)
		table, err := tables().Open(t.Context(), visitor, showID, "middle")
		if err != nil {
			t.Fatal(err)
		}
		return table, visitor.ID
	}
	leave := func(table seating.Table, guestID string) {
		if err := work().Run(t.Context(), func(ctx context.Context, stores application.Stores) error {
			return stores.Tables.RemoveSeat(ctx, table.ID, guestID)
		}); err != nil {
			t.Fatal(err)
		}
	}
	taken, _ := open(timeline.ShowID, "stays")
	left, leaver := open(timeline.ShowID, "leaves")
	leave(left, leaver)
	stub, stubGuest := open(evening.ShowID, "evening")
	leave(stub, stubGuest)

	tidy := func() {
		t.Helper()
		maintenance := application.Maintenance{Work: work(), Tables: tables(), Outbox: outbox.Cleaner{Pool: pool}, Songs: guestSongs(time.Now()), Clock: system.Clock{}}
		if err := maintenance.Tidy(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	exists := func(table seating.Table) bool {
		_, err := work().Direct().Tables.Find(t.Context(), table.ID)
		return err == nil
	}
	tidy()
	if !exists(left) {
		t.Fatal("a table that was just left is kept for a while")
	}
	if _, err := pool.Exec(t.Context(), `UPDATE show_tables SET changed_at = now() - interval '2 days' WHERE show_id = ANY($1::uuid[])`, []string{timeline.ShowID, evening.ShowID}); err != nil {
		t.Fatal(err)
	}
	tidy()
	if exists(left) || !exists(taken) || !exists(stub) {
		t.Errorf("empty %v, taken %v, of an evening %v", exists(left), exists(taken), exists(stub))
	}
	var tombstones int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages WHERE message_key = $1 AND payload IS NULL`, tableKey(timeline.ShowID, left.ID)).Scan(&tombstones); err != nil || tombstones != 1 {
		t.Errorf("%d tombstones, %v", tombstones, err)
	}
	if isDeleted, err := (tableStore{pool}).DeleteEmpty(t.Context(), taken.ID); isDeleted || err != nil {
		t.Errorf("a table with a guest: %v, %v", isDeleted, err)
	}
}
