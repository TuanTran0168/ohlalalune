package application

import (
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func TestTodayIsComparedWithAPartOfADay(t *testing.T) {
	// Half past midnight in Vietnam is still yesterday in UTC.
	now := time.Date(2026, 12, 25, 17, 30, 0, 0, time.UTC)
	period := lastDays(now, 7)
	if since := time.Date(2026, 12, 19, 17, 0, 0, 0, time.UTC); !period.Since.Equal(since) || !period.Until.Equal(now) {
		t.Errorf("%+v", period)
	}
	if before := period.earlier(7); before.Until.Sub(before.Since) != period.Until.Sub(period.Since) || !before.Since.Equal(period.Since.AddDate(0, 0, -7)) {
		t.Errorf("%+v", before)
	}
}

func TestThePeriodOfAShow(t *testing.T) {
	startsAt := time.Date(2026, 12, 25, 13, 0, 0, 0, time.UTC)
	evening := show.Timeline{Mode: show.ModeOnce, StartsAt: startsAt, Segments: []show.Segment{{Duration: time.Hour}}}
	for name, testCase := range map[string]struct{ now, until time.Time }{
		"before it begins": {startsAt.Add(-time.Hour), startsAt},
		"while it runs":    {startsAt.Add(20 * time.Minute), startsAt.Add(20 * time.Minute)},
		"afterwards":       {startsAt.Add(5 * time.Hour), startsAt.Add(time.Hour)},
	} {
		if period := periodOf(evening, testCase.now); !period.Since.Equal(startsAt) || !period.Until.Equal(testCase.until) {
			t.Errorf("%s: %+v", name, period)
		}
	}
	evening.Mode = show.ModeLoop
	now := startsAt.Add(7 * time.Minute)
	if period := periodOf(evening, now); !period.Until.Equal(now) || !period.Since.Equal(startsAt.Add(10*time.Minute-RoomWindow)) {
		t.Errorf("a room: %+v", period)
	}
}

func TestACurveNeverHasTooManyPoints(t *testing.T) {
	for length, step := range map[time.Duration]time.Duration{time.Minute: 10 * time.Second, time.Hour: 30 * time.Second, RoomWindow: 10 * time.Minute} {
		if chosen := stepOf(Period{Until: time.Time{}.Add(length)}); chosen != step {
			t.Errorf("%v is drawn in steps of %v", length, chosen)
		}
	}
}
