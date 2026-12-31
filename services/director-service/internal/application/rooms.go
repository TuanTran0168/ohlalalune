package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

const (
	actionOpenRoom   = "room_opened"
	actionChangeRoom = "room_changed"
	actionHostRoom   = "room_company_changed"

	maximumRooms = 20
)

var (
	ErrTooManyRooms = errors.New("there are too many music rooms, close one first")
	ErrRoomNotFound = errors.New("there is no such music room")
	ErrRoomFromFile = errors.New("the songs of this room come from a file")
	ErrNoCompany    = errors.New("simulated guests are switched off for this house")
)

// StoredRoom is what the staff chose. The timeline is made from it.
type StoredRoom struct {
	ShowID string
	Seed   int64
	Draft  programme.RoomDraft
}

type OpenRoom struct {
	StoredRoom
	// IsFromFile marks a room without a draft: its songs cannot be changed here.
	IsFromFile bool
	Timeline   show.Timeline
	// CompanySeats is up to how many guests simulated ones fill the room.
	CompanySeats int
}

type RoomStore interface {
	Insert(ctx context.Context, room StoredRoom) error
	Save(ctx context.Context, room StoredRoom) error
	// Find returns ErrRoomNotFound also for a room that was closed.
	Find(ctx context.Context, showID string) (OpenRoom, error)
	List(ctx context.Context) ([]OpenRoom, error)
	SaveCompany(ctx context.Context, showID string, seats int) error
	// ListWithCompany returns the rooms to fill, with the seats as their version.
	ListWithCompany(ctx context.Context) ([]ConductedShow, error)
}

// Rooms are open around the clock. Once a room is open it needs nobody: what it
// plays follows from the clock.
type Rooms struct {
	Work        UnitOfWork
	Importer    ImportProgramme
	Identifiers IdentifierGenerator
	Clock       Clock
	// OffersCompany is false where nobody can host simulated guests.
	OffersCompany bool
}

func (rooms Rooms) List(ctx context.Context) ([]OpenRoom, error) {
	return rooms.Work.Direct().Rooms.List(ctx)
}

func (rooms Rooms) Open(ctx context.Context, member staff.Member, draft programme.RoomDraft) (show.Timeline, error) {
	now := rooms.Clock.Now()
	room := StoredRoom{Seed: now.UnixMilli(), Draft: draft}
	plan, err := rooms.plan(ctx, rooms.Work.Direct(), room, programme.Opening{Now: now})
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
		if room.IsFromFile {
			return ErrRoomFromFile
		}
		if room.Timeline.Revision != seenRevision {
			return ErrRevisionConflict
		}
		if err := stores.Recordings.Hold(ctx, draft.RecordingIDs()); err != nil {
			return err
		}
		now := rooms.Clock.Now()
		room.Draft = draft
		plan, err := rooms.plan(ctx, stores, room.StoredRoom, openingOf(room.Timeline, now))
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

// InviteCompany fills a room up with simulated guests. It does not touch the
// timeline, so the music and the browsers never notice.
func (rooms Rooms) InviteCompany(ctx context.Context, member staff.Member, showID string, seats int) error {
	if err := company.CheckSeats(seats); err != nil {
		return err
	}
	if seats > 0 && !rooms.OffersCompany {
		return ErrNoCompany
	}
	return rooms.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		room, err := stores.Rooms.Find(ctx, showID)
		if err != nil {
			return err
		}
		if err := stores.Rooms.SaveCompany(ctx, showID, seats); err != nil {
			return err
		}
		return writeDown(ctx, stores, rooms.Clock.Now(), member, actionHostRoom, showID, map[string]any{"title": room.Timeline.Title, "seats": seats})
	})
}

func (rooms Rooms) plan(ctx context.Context, stores Stores, room StoredRoom, opening programme.Opening) (programme.Programme, error) {
	archive, err := archiveOf(ctx, stores, room.Draft.RecordingIDs())
	if err != nil {
		return programme.Programme{}, err
	}
	return room.Draft.Plan(room.Seed, archive, opening)
}

// openingOf lets the song of this moment go on, if there is one.
func openingOf(timeline show.Timeline, now time.Time) programme.Opening {
	current := timeline.Resolve(now).Current
	playing, isPlaying := timeline.Performances[current.PerformanceID]
	if !isPlaying {
		return programme.Opening{Now: now}
	}
	return programme.Opening{Now: now, Song: &playing.Source, SongStartedAt: current.StartsAt}
}

func roomDetails(draft programme.RoomDraft) map[string]any {
	return map[string]any{"title": draft.Title, "songs": len(draft.Songs)}
}
