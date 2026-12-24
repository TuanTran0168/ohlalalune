package application

import (
	"context"
	"time"
)

// Backstage is what the public operations page shows. It holds totals only:
// no names and no guest identifiers.
type Backstage struct {
	MeasuredAt       time.Time
	Shows            []BackstageShow
	RealtimeServers  []RealtimeServer
	OutboxBacklog    int64
	OldestUnsentAge  time.Duration
	DatabaseLatency  time.Duration
	IsRealtimeKnown  bool
	DirectorInstance string
}

type BackstageShow struct {
	ShowID      string
	Title       string
	Revision    int64
	ConductedBy string
}

type RealtimeServer struct {
	InstanceID       string
	Connections      int64
	MessagesPerSec   float64
	DriftP95         time.Duration
	LoadSheddingStep int
	ReportedAt       time.Time
}

type BackstageReader interface {
	Read(ctx context.Context) (Backstage, error)
}
