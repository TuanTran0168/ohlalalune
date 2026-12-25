package application

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/venue"
)

var ErrUnknownPeriod = errors.New("statistics are kept for 7, 30 or 90 days")

const (
	// MomentLength is how long one moment lasts.
	MomentLength = 2 * time.Second
	// AudienceCountedEvery is how far apart the moments are that the realtime
	// service sends even from a quiet room. Only these count the audience.
	AudienceCountedEvery = 10 * time.Second
	// RoomWindow is what is shown of a room that never closes.
	RoomWindow = 24 * time.Hour
	// maximumCurvePoints is about as many as a screen can show.
	maximumCurvePoints = 180
)

// StatisticsDays are the periods the staff can choose from.
var StatisticsDays = []int{7, 30, 90}

// curveSteps are the distances between two points that are easy to read.
var curveSteps = []time.Duration{AudienceCountedEvery, 30 * time.Second, time.Minute, 2 * time.Minute, 5 * time.Minute, 10 * time.Minute}

// Period goes from Since until just before Until.
type Period struct{ Since, Until time.Time }

// Gathering is what every page counts, for a room, a song or the whole house.
type Gathering struct {
	Listened        time.Duration // of all guests together
	LargestAudience int
	Applause        time.Duration // as if the whole room had clapped all the time
	Flowers         int
	Messages        int
}

type HouseTotals struct {
	Gathering
	Evenings        int
	Guests          int // who heard at least one song of an evening
	ReturningGuests int // who heard two evenings or more
	TicketsSold     int
	Points          int64
	VND             int64
}

type DayStatistics struct {
	Day time.Time
	Gathering
}

// HourStatistics is one hour of the week, on average.
type HourStatistics struct {
	Weekday         time.Weekday
	Hour            int
	AverageAudience float64
}

type SongStatistics struct {
	SongKey, Title, Artist string
	Gathering
	Shows   int // in how many it was heard
	LikedBy int // how many guests keep it among their favourites
}

type ShowStatistics struct {
	ShowID     string
	Title      string
	Mode       show.Mode
	Status     show.Status
	StartsAt   time.Time
	SceneryKey string
	Gathering
	Guests      int
	TicketsSold int
}

type HouseStatistics struct {
	Period      Period
	Now, Before HouseTotals
	Days        []DayStatistics
	Hours       []HourStatistics
	Songs       []SongStatistics
	Shows       []ShowStatistics
}

// CurvePoint sums up one step of a show.
type CurvePoint struct {
	At       time.Time
	Audience float64 // on average
	Applause float64 // from 0 to 1, on average
	Messages int
}

type PlayedSong struct {
	PerformanceID, Title, Artist string
	StartsAt                     time.Time // zero in a room that never closes
	Guests                       int       // who heard at least half of it
	Gathering
}

type HighlightKind string

const (
	HighlightFullest    HighlightKind = "fullest"
	HighlightLoudest    HighlightKind = "loudest"
	HighlightChattiest  HighlightKind = "chattiest"
	HighlightMostFlower HighlightKind = "most_flowers"
)

type Highlight struct {
	Kind  HighlightKind
	At    time.Time
	Value float64
	Title string // of the song on stage, if any
}

type RequestedSong struct {
	Title  string
	Guests int
}

type ShowChange struct {
	Kind ShowEventKind
	At   time.Time
}

type ShowReport struct {
	Timeline   show.Timeline
	Period     Period
	Step       time.Duration
	Totals     ShowStatistics
	Curve      []CurvePoint
	Songs      []PlayedSong
	Highlights []Highlight
	Requests   []RequestedSong
	Changes    []ShowChange
}

type StatisticsReader interface {
	// ReadHouse sums up a period that ends now, and one to compare it with.
	ReadHouse(ctx context.Context, period, before Period) (HouseStatistics, error)
	ReadShow(ctx context.Context, timeline show.Timeline, period Period, step time.Duration) (ShowReport, error)
}

// SentMessage is a message in the chat without what it says.
type SentMessage struct {
	Offset int64 // where it is in its partition
	ShowID string
	At     time.Time
}

type Statistics struct {
	Reader StatisticsReader
	Shows  ShowReader
	Clock  Clock
}

func (statistics Statistics) House(ctx context.Context, days int) (HouseStatistics, error) {
	if !slices.Contains(StatisticsDays, days) {
		return HouseStatistics{}, ErrUnknownPeriod
	}
	period := lastDays(statistics.Clock.Now(), days)
	return statistics.Reader.ReadHouse(ctx, period, period.earlier(days))
}

func (statistics Statistics) Show(ctx context.Context, showID string) (ShowReport, error) {
	timeline, err := statistics.Shows.Find(ctx, showID)
	if err != nil {
		return ShowReport{}, err
	}
	period := periodOf(timeline, statistics.Clock.Now())
	return statistics.Reader.ReadShow(ctx, timeline, period, stepOf(period))
}

// lastDays begins at midnight and has today as its last day.
func lastDays(now time.Time, days int) Period {
	year, month, day := now.In(venue.Clock).Date()
	return Period{Since: time.Date(year, month, day-days+1, 0, 0, 0, 0, venue.Clock), Until: now}
}

// earlier ends at the same hour of the day, because today is not over yet: a
// part of a day is not compared with a whole one.
func (period Period) earlier(days int) Period {
	return Period{Since: period.Since.AddDate(0, 0, -days), Until: period.Until.AddDate(0, 0, -days)}
}

// periodOf ends now while the show still runs. It is empty before it begins.
func periodOf(timeline show.Timeline, now time.Time) Period {
	if timeline.Mode == show.ModeLoop {
		longestStep := curveSteps[len(curveSteps)-1]
		return Period{Since: now.Truncate(longestStep).Add(longestStep - RoomWindow), Until: now}
	}
	period := Period{Since: timeline.StartsAt, Until: timeline.EndsAt()}
	if now.Before(period.Until) {
		period.Until = now
	}
	if period.Until.Before(period.Since) {
		period.Until = period.Since
	}
	return period
}

func stepOf(period Period) time.Duration {
	for _, step := range curveSteps {
		if period.Until.Sub(period.Since) <= maximumCurvePoints*step {
			return step
		}
	}
	return curveSteps[len(curveSteps)-1]
}
