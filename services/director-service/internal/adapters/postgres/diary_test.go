package postgres

import (
	"errors"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/cache"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func diary(now time.Time) application.ListeningDiary {
	return application.ListeningDiary{Work: work(), Shows: cache.NewShows(work().Direct().Shows), Limiter: allowAll{}, Clock: stubClock{now}, IsOffered: true}
}

func readDiary(t *testing.T, visitor guest.Guest, now time.Time) application.Diary {
	t.Helper()
	read, err := diary(now).Read(t.Context(), visitor)
	if err != nil {
		t.Fatal(err)
	}
	return read
}

// hear is what Realtime tells at the end of a song.
func hear(t *testing.T, visitor guest.Guest, timeline show.Timeline, address string, at time.Time) application.Attendance {
	t.Helper()
	for _, segment := range timeline.Segments {
		if timeline.Performances[segment.PerformanceID].Source.URL == address {
			return application.Attendance{ShowID: timeline.ShowID, GuestID: visitor.ID, SegmentID: segment.ID, PerformanceID: segment.PerformanceID, HeardAt: at}
		}
	}
	t.Fatal("the show has no such song")
	return application.Attendance{}
}

func record(t *testing.T, history History, heard ...application.Attendance) {
	t.Helper()
	if err := history.Record(t.Context(), heard); err != nil {
		t.Fatal(err)
	}
}

func TestADiaryHasOneLineForEachSong(t *testing.T) {
	now, one, other := moment(), newSong(), newSong()
	room := showWith(t, show.ModeLoop, now.Add(-time.Hour), one, other)
	evening := showWith(t, show.ModeOnce, now.Add(time.Hour), one)
	visitor, stranger, history := newGuest(t, "an"), newGuest(t, "binh"), History{Pool: pool, KeepsDiaries: true}

	first := hear(t, visitor, room, one, now.Add(-30*time.Minute))
	record(t, history, first, hear(t, visitor, room, other, now.Add(-27*time.Minute)))
	// Kafka delivers the first message again, together with two new ones.
	record(t, history, first, hear(t, visitor, room, one, now.Add(-24*time.Minute)), hear(t, visitor, evening, one, now.Add(-time.Minute)))
	record(t, history, first)

	songs := readDiary(t, visitor, now).Songs
	if len(songs) != 2 {
		t.Fatalf("%+v", songs)
	}
	if latest := songs[0]; latest.Title != "Title of "+one || latest.Times != 3 || latest.ShowTitle != evening.Title || !latest.HeardAt.Equal(now.Add(-time.Minute)) {
		t.Errorf("%+v", latest)
	}
	if earlier := songs[1]; earlier.Times != 1 || earlier.Next == nil || earlier.Next.ShowID != room.ShowID {
		t.Errorf("%+v", earlier)
	}
	if songs := readDiary(t, stranger, now).Songs; len(songs) != 0 {
		t.Errorf("a diary is private: %+v", songs)
	}

	// A room that never closes gives no ticket stubs, and fills no table with them.
	var stubs int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM attendances WHERE guest_id = $1`, visitor.ID).Scan(&stubs); err != nil || stubs != 1 {
		t.Errorf("%d, %v", stubs, err)
	}
}

func TestAGuestDecidesAboutTheDiary(t *testing.T) {
	now, one, other := moment(), newSong(), newSong()
	room := showWith(t, show.ModeLoop, now.Add(-time.Hour), one, other)
	visitor, stranger, history := newGuest(t, "an"), newGuest(t, "binh"), History{Pool: pool, KeepsDiaries: true}
	useCase := diary(now)
	if !readDiary(t, visitor, now).IsKept {
		t.Error("it is on until the guest says no")
	}

	record(t, History{Pool: pool}, hear(t, visitor, room, one, now))
	if songs := readDiary(t, visitor, now).Songs; len(songs) != 0 {
		t.Errorf("the house keeps no diaries: %+v", songs)
	}
	record(t, history, hear(t, visitor, room, one, now))
	if err := useCase.Keep(t.Context(), visitor, false); err != nil {
		t.Fatal(err)
	}
	record(t, history, hear(t, visitor, room, other, now.Add(time.Minute)), hear(t, visitor, room, one, now.Add(time.Minute)))
	read := readDiary(t, visitor, now)
	if read.IsKept || len(read.Songs) != 1 || read.Songs[0].Times != 1 {
		t.Fatalf("what was written stays, and nothing is added: %+v", read)
	}

	if err := useCase.Remove(t.Context(), stranger, read.Songs[0].ID); err != nil {
		t.Fatal(err)
	}
	if songs := readDiary(t, visitor, now).Songs; len(songs) != 1 {
		t.Error("somebody else removed it")
	}
	if err := useCase.Remove(t.Context(), visitor, "not-an-identifier"); !errors.Is(err, application.ErrNotInDiary) {
		t.Errorf("%v", err)
	}
	if err := errors.Join(useCase.Keep(t.Context(), visitor, true), useCase.Remove(t.Context(), visitor, read.Songs[0].ID)); err != nil {
		t.Fatal(err)
	}
	record(t, history, hear(t, visitor, room, one, now), hear(t, visitor, room, other, now), hear(t, stranger, room, one, now))
	if songs := readDiary(t, visitor, now).Songs; len(songs) != 2 {
		t.Fatalf("%+v", songs)
	}
	if err := useCase.Clear(t.Context(), visitor); err != nil {
		t.Fatal(err)
	}
	if mine, theirs := readDiary(t, visitor, now).Songs, readDiary(t, stranger, now).Songs; len(mine) != 0 || len(theirs) != 1 {
		t.Errorf("%+v, %+v", mine, theirs)
	}
}

func TestASongOfAClosedRoomCanStillBeLiked(t *testing.T) {
	now, song := moment(), newSong()
	room, visitor := showWith(t, show.ModeLoop, now.Add(-time.Hour), song), newGuest(t, "an")
	record(t, History{Pool: pool, KeepsDiaries: true}, hear(t, visitor, room, song, now))
	closeRoom(t, room.ShowID)
	heard := readDiary(t, visitor, now).Songs[0]
	if heard.Next != nil || heard.FavouriteID != "" {
		t.Errorf("%+v", heard)
	}
	favouriteID, err := diary(now).Like(t.Context(), visitor, heard.ID)
	if err != nil || readDiary(t, visitor, now).Songs[0].FavouriteID != favouriteID {
		t.Errorf("%q, %v", favouriteID, err)
	}
	// It is the same song when another room plays it.
	if again := like(t, visitor, showWith(t, show.ModeLoop, now, song), song); again != favouriteID {
		t.Error("the same song is kept twice")
	}
	if _, err := diary(now).Like(t.Context(), newGuest(t, "binh"), heard.ID); !errors.Is(err, application.ErrNotInDiary) {
		t.Errorf("%v", err)
	}
}

func TestSongsNotHeardForLongLeaveTheDiary(t *testing.T) {
	now, old, recent := time.Now().Truncate(time.Millisecond), newSong(), newSong()
	room, visitor := showWith(t, show.ModeLoop, now, old, recent), newGuest(t, "an")
	record(t, History{Pool: pool, KeepsDiaries: true},
		hear(t, visitor, room, old, now.AddDate(0, 0, -91)), hear(t, visitor, room, recent, now.AddDate(0, 0, -89)))
	tidy(t, now)
	if songs := readDiary(t, visitor, now).Songs; len(songs) != 1 || songs[0].Title != "Title of "+recent {
		t.Errorf("%+v", songs)
	}
}
