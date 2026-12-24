package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

const (
	actionOpenRoom   = "room_opened"
	actionChangeRoom = "room_changed"

	maximumRooms = 20
)

var (
	ErrTooManyRooms = errors.New("there are too many music rooms, close one first")
	ErrRoomNotFound = errors.New("there is no such music room")
)

// StoredRoom is what the staff chose. The timeline is made from it.
type StoredRoom struct {
	ShowID string
	Seed   int64
	Draft  programme.RoomDraft
}

type OpenRoom struct {
	StoredRoom
	Timeline show.Timeline
}

type RoomStore interface {
	Insert(ctx context.Context, room StoredRoom) error
	Save(ctx context.Context, room StoredRoom) error
	// Find returns ErrRoomNotFound also for a room that was closed.
	Find(ctx context.Context, showID string) (OpenRoom, error)
	List(ctx context.Context) ([]OpenRoom, error)
}

// Rooms are open around the clock. Once a room is open it needs nobody: what it
// plays follows from the clock.
type Rooms struct {
	Work        UnitOfWork
	Importer    ImportProgramme
	Identifiers IdentifierGenerator
	Clock       Clock
}

func (rooms Rooms) List(ctx context.Context) ([]OpenRoom, error) {
	return rooms.Work.Direct().Rooms.List(ctx)
}

func (rooms Rooms) Open(ctx context.Context, member staff.Member, draft programme.RoomDraft) (show.Timeline, error) {
	now := rooms.Clock.Now()
	room := StoredRoom{Seed: now.UnixMilli(), Draft: draft}
	plan, err := rooms.plan(ctx, rooms.Work.Direct(), room, now)
	if err != nil {
		return show.Timeline{}, err
	}
	timeline, err := rooms.Importer.Execute(ctx, plan, func(ctx context.Context, stores Stores, timeline show.Timeline) error {
		if open, err := stores.Rooms.List(ctx); err != nil {
			return err
		} else if len(open) >= maximumRooms {
			return ErrTooManyRooms
		}
		room.ShowID = timeline.ShowID
		if err := stores.Rooms.Insert(ctx, room); err != nil {
			return err
		}
		return writeDown(ctx, stores, now, member, actionOpenRoom, room.ShowID, roomDetails(draft))
	})
	return timeline, err
}

// Change needs the revision that the member of staff was looking at, so that
// two of them cannot undo each other's work without noticing.
func (rooms Rooms) Change(ctx context.Context, member staff.Member, showID string, seenRevision int64, draft programme.RoomDraft) (show.Timeline, error) {
	var changed show.Timeline
	err := rooms.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		room, err := stores.Rooms.Find(ctx, showID)
		if err != nil {
			return err
		}
		if room.Timeline.Revision != seenRevision {
			return ErrRevisionConflict
		}
		if err := stores.Recordings.Hold(ctx, draft.RecordingIDs()); err != nil {
			return err
		}
		now := rooms.Clock.Now()
		room.Draft = draft
		plan, err := rooms.plan(ctx, stores, room.StoredRoom, now)
		if err != nil {
			return err
		}
		round, err := programme.Compile(plan, rooms.Identifiers.NewID)
		if err != nil {
			return err
		}
		if changed, err = room.Timeline.PlayOn(round.Timeline, now); err != nil {
			return err
		}
		// Refuses when somebody else changed the room since it was read.
		if err := stores.Shows.Save(ctx, changed, EventRoomChanged); err != nil {
			return err
		}
		if err := stores.Rooms.Save(ctx, room.StoredRoom); err != nil {
			return err
		}
		if err := stores.Recordings.KeepForShow(ctx, showID, draft.RecordingIDs()); err != nil {
			return err
		}
		if err := stores.Announcer.ShowChanged(ctx, changed); err != nil {
			return err
		}
		return writeDown(ctx, stores, now, member, actionChangeRoom, showID, roomDetails(draft))
	})
	return changed, err
}

func (rooms Rooms) plan(ctx context.Context, stores Stores, room StoredRoom, now time.Time) (programme.Programme, error) {
	archive, err := archiveOf(ctx, stores, room.Draft.RecordingIDs())
	if err != nil {
		return programme.Programme{}, err
	}
	plan, err := room.Draft.Plan(room.Seed, archive)
	plan.StartsAt = now
	return plan, err
}

func roomDetails(draft programme.RoomDraft) map[string]any {
	return map[string]any{"title": draft.Title, "songs": len(draft.Songs)}
}
