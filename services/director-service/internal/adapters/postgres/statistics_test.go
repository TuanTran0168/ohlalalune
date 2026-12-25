package postgres

import (
	"sync"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// felt is a moment in which part of the room claps.
func felt(timeline show.Timeline, performanceID string, at time.Time, audience int64, rate float64) application.Moment {
	moment := application.Moment{ShowID: timeline.ShowID, At: at, PerformanceID: performanceID, AudienceCount: &audience, Gestures: map[string]application.GestureLevel{}}
	if rate > 0 {
		moment.Gestures["clap"] = application.GestureLevel{Rate: &rate}
	}
	return moment
}

func report(t *testing.T, showID string, now time.Time) application.ShowReport {
	t.Helper()
	found, err := application.Statistics{Reader: Statistics{Pool: pool}, Shows: work().Direct().Shows, Clock: stubClock{now}}.Show(t.Context(), showID)
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func TestAMomentIsCountedOnceHoweverOftenItArrives(t *testing.T) {
	startsAt := time.Now().UTC().Truncate(time.Hour).Add(-2 * time.Hour)
	timeline := eveningWithEncore(t, startsAt)
	song := timeline.Segments[0].PerformanceID
	batch := []application.Moment{
		felt(timeline, song, startsAt, 4, 0), felt(timeline, song, startsAt.Add(2*time.Second), 6, 0.5),
		felt(timeline, song, startsAt.Add(10*time.Second), 5, 1), felt(timeline, "", startsAt.Add(time.Minute), 3, 0),
	}
	// Two instances say it, Kafka repeats it, and two Directors hear it together.
	batch = append(batch, batch...)
	var waitGroup sync.WaitGroup
	for range 8 {
		waitGroup.Go(func() {
			if err := work().Direct().Moments.Record(t.Context(), batch); err != nil {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()

	found := report(t, timeline.ShowID, startsAt.Add(time.Hour))
	if totals := found.Totals; totals.Listened != 120*time.Second || totals.LargestAudience != 6 || totals.Applause != 3*time.Second {
		t.Errorf("%+v", totals)
	}
	if len(found.Songs) != 1 || found.Songs[0].Title != "song" || found.Songs[0].Listened != 90*time.Second || !found.Songs[0].StartsAt.Equal(startsAt) {
		t.Errorf("%+v", found.Songs)
	}
	if found.Step != 10*time.Second || len(found.Curve) != int(timeline.TotalDuration()/found.Step) || found.Curve[0].Audience != 5 || found.Curve[0].Applause != 0.1 || found.Curve[2].Audience != 0 {
		t.Errorf("%v %+v", found.Step, found.Curve)
	}
	if len(found.Highlights) != 2 || found.Highlights[0].Value != 6 || found.Highlights[1].Kind != application.HighlightLoudest || !found.Highlights[1].At.Equal(startsAt.Add(2*time.Second)) || found.Highlights[1].Title != "song" {
		t.Errorf("%+v", found.Highlights)
	}
	var hours application.Gathering
	if err := pool.QueryRow(t.Context(), `SELECT sum(audience_seconds) * 1000000000, max(largest_audience), sum(applause_seconds)::bigint * 1000000000 FROM show_hours WHERE show_id = $1`, timeline.ShowID).
		Scan(&hours.Listened, &hours.LargestAudience, &hours.Applause); err != nil || hours.Listened != 120*time.Second || hours.LargestAudience != 6 || hours.Applause != 3*time.Second {
		t.Errorf("the hours say %+v, %v", hours, err)
	}
}

func TestMessagesAreCountedOnceWithoutKeepingThem(t *testing.T) {
	startsAt := time.Now().UTC().Truncate(time.Hour).Add(-2 * time.Hour)
	timeline, topic := eveningWithEncore(t, startsAt), "test-"+identifiers.NewID()
	said := func(offset int64, after time.Duration) application.SentMessage {
		return application.SentMessage{Offset: offset, ShowID: timeline.ShowID, At: startsAt.Add(after)}
	}
	count := func(messages ...application.SentMessage) {
		t.Helper()
		if err := (Messages{Pool: pool}).Record(t.Context(), topic, 3, messages); err != nil {
			t.Fatal(err)
		}
	}
	var waitGroup sync.WaitGroup
	for range 8 { // the partition moves from one Director to the other
		waitGroup.Go(func() { count(said(7, time.Second), said(8, 2*time.Second), said(9, 40*time.Second)) })
	}
	waitGroup.Wait()
	count(said(9, 40*time.Second), said(10, 41*time.Second))
	count(application.SentMessage{Offset: 11, ShowID: identifiers.NewID(), At: startsAt})
	if found := report(t, timeline.ShowID, startsAt.Add(time.Hour)); found.Totals.Messages != 4 || found.Curve[0].Messages != 2 || found.Highlights[0].Kind != application.HighlightChattiest || found.Highlights[0].Value != 4 {
		t.Errorf("%+v %+v", found.Totals, found.Highlights)
	}
	count(said(0, time.Minute)) // somebody made the topic anew
	if found := report(t, timeline.ShowID, startsAt.Add(time.Hour)); found.Totals.Messages != 5 {
		t.Errorf("%d messages after the topic began again", found.Totals.Messages)
	}
}

func TestAPeriodIsComparedWithTheOneBefore(t *testing.T) {
	// Far from every other test, and just after midnight in Vietnam.
	now := time.Date(2031, 5, 20, 17, 30, 0, 0, time.UTC)
	today, yesterday, lastWeek := eveningWithEncore(t, now.Add(-10*time.Minute)), eveningWithEncore(t, now.Add(-time.Hour)), eveningWithEncore(t, now.AddDate(0, 0, -7).Add(-time.Hour))
	visitor, other := newGuest(t, "twice"), newGuest(t, "once")
	var heard []application.Attendance
	for _, evening := range []show.Timeline{today, yesterday, lastWeek} {
		song := evening.Segments[0]
		at := evening.StartsAt.Truncate(10 * time.Second)
		if err := work().Direct().Moments.Record(t.Context(), []application.Moment{felt(evening, song.PerformanceID, at, 6, 1)}); err != nil {
			t.Fatal(err)
		}
		heard = append(heard, application.Attendance{ShowID: evening.ShowID, GuestID: visitor.ID, SegmentID: song.ID, PerformanceID: song.PerformanceID})
		if _, err := pool.Exec(t.Context(), `UPDATE shows SET status = 'finished' WHERE id = $1`, evening.ShowID); err != nil {
			t.Fatal(err)
		}
	}
	heard = append(heard, application.Attendance{ShowID: today.ShowID, GuestID: other.ID, SegmentID: today.Segments[0].ID, PerformanceID: today.Segments[0].PerformanceID})
	if err := (History{Pool: pool}).Record(t.Context(), heard); err != nil {
		t.Fatal(err)
	}
	statistics := application.Statistics{Reader: Statistics{Pool: pool}, Clock: stubClock{now}}
	found, err := statistics.House(t.Context(), 7)
	if err != nil {
		t.Fatal(err)
	}
	if found.Now.Evenings != 2 || found.Now.Guests != 2 || found.Now.ReturningGuests != 1 || found.Now.Listened != 2*time.Minute || found.Before.Evenings != 1 || found.Before.Listened != time.Minute {
		t.Errorf("now %+v, before %+v", found.Now, found.Before)
	}
	if last := len(found.Days) - 1; last != 6 || found.Days[last].Listened != time.Minute || found.Days[last-1].Listened != time.Minute || found.Days[0].Listened != 0 {
		t.Errorf("%+v", found.Days)
	}
	if len(found.Songs) != 1 || found.Songs[0].Shows != 2 || found.Songs[0].Artist != "The house band" {
		t.Errorf("%+v", found.Songs)
	}
	if len(found.Shows) != 2 || found.Shows[0].ShowID != today.ShowID || found.Shows[0].Guests != 2 {
		t.Errorf("%+v", found.Shows)
	}
	for _, hour := range found.Hours {
		if hour.AverageAudience > 0 && hour.Hour != 0 && hour.Hour != 23 {
			t.Errorf("somebody at %d o'clock: %+v", hour.Hour, hour)
		}
	}
	if _, err := statistics.House(t.Context(), 8); err == nil {
		t.Error("eight days are not offered")
	}
}

func TestOnlyTheDetailsOfRoomsAreForgotten(t *testing.T) {
	now := time.Now().UTC().Truncate(time.Hour)
	room, _ := newShow(t, show.ModeLoop)
	evening := eveningWithEncore(t, now.Add(-72*time.Hour))
	moments := work().Direct().Moments
	if err := moments.Record(t.Context(), []application.Moment{
		felt(room, room.Segments[0].PerformanceID, now.Add(-72*time.Hour), 2, 0), felt(room, room.Segments[0].PerformanceID, now, 2, 0),
		felt(evening, evening.Segments[0].PerformanceID, evening.StartsAt, 2, 0),
	}); err != nil {
		t.Fatal(err)
	}
	if err := moments.ForgetRooms(t.Context(), now.Add(-48*time.Hour)); err != nil {
		t.Fatal(err)
	}
	ofRoom, _ := moments.List(t.Context(), room.ShowID)
	ofEvening, _ := moments.List(t.Context(), evening.ShowID)
	var hours int
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM show_hours WHERE show_id = $1`, room.ShowID).Scan(&hours); err != nil || len(ofRoom) != 1 || len(ofEvening) != 1 || hours != 2 {
		t.Errorf("%d of the room, %d of the evening, %d hours, %v", len(ofRoom), len(ofEvening), hours, err)
	}
	if found := report(t, room.ShowID, now.Add(time.Minute)); len(found.Songs) != 1 || found.Songs[0].Listened != 20*time.Second || len(found.Curve) != 144 {
		t.Errorf("%d points, %+v", len(found.Curve), found.Songs)
	}
}

// A year of ten rooms that never close, four songs an hour, and a day of
// moments in one of them:
//
//	go test -run '^$' -bench Statistics ./internal/adapters/postgres
func BenchmarkStatistics(b *testing.B) {
	now := time.Now().UTC().Truncate(time.Hour)
	if _, err := pool.Exec(b.Context(), `
		INSERT INTO shows (id, title, mode, status, starts_at, revision, timeline)
		SELECT gen_random_uuid(), 'Benchmark', 'loop', 'scheduled', $1::timestamptz - interval '1 year', 1, '{"sceneryKeys": ["velvet_room"], "segments": [], "performances": {}}' FROM generate_series(1, 10)`, now); err != nil {
		b.Fatal(err)
	}
	for _, statement := range []string{
		`INSERT INTO performed_songs SELECT id, gen_random_uuid(), 'song:' || number, 'Song', 'Band' FROM shows, generate_series(1, 4) AS number WHERE title = 'Benchmark'`,
		`INSERT INTO show_hours SELECT show_id, hour, performance_id, 9000, 12, 60, 3, 0 FROM performed_songs JOIN shows ON id = show_id,
		 generate_series(date_trunc('hour', now()) - interval '1 year', now(), interval '1 hour') AS hour WHERE shows.title = 'Benchmark'`,
		`INSERT INTO show_moments (show_id, at, pulse, performance_id) SELECT show_id, at, '{"audienceCount": 12, "gestures": {"clap": {"rate": 0.4}}}', performance_id
		 FROM (SELECT DISTINCT ON (show_id) show_id, performance_id FROM performed_songs JOIN shows ON id = show_id WHERE shows.title = 'Benchmark' LIMIT 1) AS song,
		 generate_series(to_timestamp(extract(epoch FROM now())::bigint / 10 * 10) - interval '1 day', now(), interval '2 seconds') AS at`,
		`ANALYZE`,
	} {
		if _, err := pool.Exec(b.Context(), statement); err != nil {
			b.Fatal(err)
		}
	}
	var showID string
	if err := pool.QueryRow(b.Context(), `SELECT show_id::text FROM show_moments JOIN shows ON id = show_id WHERE title = 'Benchmark' LIMIT 1`).Scan(&showID); err != nil {
		b.Fatal(err)
	}
	period := application.Period{Since: now.AddDate(0, 0, -90), Until: now}
	b.Run("house, 90 days", func(b *testing.B) {
		for b.Loop() {
			if _, err := (Statistics{pool}).ReadHouse(b.Context(), period, period); err != nil {
				b.Fatal(err)
			}
		}
	})
	b.Run("room, 24 hours", func(b *testing.B) {
		day := application.Period{Since: now.Add(-24 * time.Hour), Until: now}
		for b.Loop() {
			if _, err := (Statistics{pool}).ReadShow(b.Context(), show.Timeline{ShowID: showID}, day, 10*time.Minute); err != nil {
				b.Fatal(err)
			}
		}
	})
}
