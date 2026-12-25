package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var (
	ErrNotRemembered = errors.New("there is no memory of this show")
	ErrNotAttended   = errors.New("only guests who were there can relive the evening")
)

// GestureEncore asks for one more song.
const GestureEncore = "encore"

// Moment is what the whole room did during a few seconds. It names nobody.
type Moment struct {
	ShowID        string
	At            time.Time
	PerformanceID string // empty between the songs
	AudienceCount *int64 // nil when it was not known
	Gestures      map[string]GestureLevel
}

// GestureLevel has only the numbers that the gesture uses.
type GestureLevel struct {
	Rate, Share *float64
	Burst       *int64
}

type MomentStore interface {
	// Record keeps the first message about each moment. Every instance in the
	// room sends the same.
	Record(ctx context.Context, moments []Moment) error
	List(ctx context.Context, showID string) ([]Moment, error)
	// LargestShare is 0 when nobody has made the gesture.
	LargestShare(ctx context.Context, showID, gesture string, since time.Time) (float64, error)
	// ForgetRooms drops the details of rooms that never close. What was added up
	// for each hour stays.
	ForgetRooms(ctx context.Context, before time.Time) error
}

type AttendanceReader interface {
	HasAttended(ctx context.Context, showID, guestID string) (bool, error)
}

// Memory is everything needed to live through an evening again.
type Memory struct {
	Timeline show.Timeline
	Cues     []show.Cue
	Moments  []Moment
}

type Memories struct {
	Shows      ShowReader
	Moments    MomentStore
	Attendance AttendanceReader
}

func (memories Memories) Relive(ctx context.Context, showID, guestID string) (Memory, error) {
	if _, err := memories.Shows.Find(ctx, showID); err != nil {
		return Memory{}, err
	}
	hasAttended, err := memories.Attendance.HasAttended(ctx, showID, guestID)
	if err != nil {
		return Memory{}, err
	}
	if !hasAttended {
		return Memory{}, ErrNotAttended
	}
	return memories.Review(ctx, showID)
}

// Review is for the staff, who need not have been there.
func (memories Memories) Review(ctx context.Context, showID string) (Memory, error) {
	timeline, err := memories.Shows.Find(ctx, showID)
	if err != nil {
		return Memory{}, err
	}
	if timeline.Mode != show.ModeOnce || timeline.Status != show.StatusFinished {
		return Memory{}, ErrNotRemembered
	}
	moments, err := memories.Moments.List(ctx, showID)
	return Memory{Timeline: timeline, Cues: timeline.Cues(), Moments: moments}, err
}
