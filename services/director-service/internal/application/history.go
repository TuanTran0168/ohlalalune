package application

import (
	"context"
	"time"
)

type Attendance struct {
	ShowID    string
	GuestID   string
	SegmentID string
	// PerformanceID is kept because a request can change what a segment holds.
	PerformanceID string
}

type AttendanceStore interface {
	// Record ignores attendances it already has, so a message may arrive twice.
	Record(ctx context.Context, attendances []Attendance) error
}

type TicketStub struct {
	ShowID      string
	ShowTitle   string
	StartsAt    time.Time
	SceneryKey  string
	AccentColor string
	TableNumber int // 0 when the guest was standing
	ChairNumber int
	// IsRemembered means that the evening can be lived through again.
	IsRemembered bool
	Songs        []HeardSong
}

type HeardSong struct {
	Title  string
	Artist string
}

type TicketStubReader interface {
	ListFor(ctx context.Context, guestID string) ([]TicketStub, error)
}
