package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type roomStore struct{ connection database.Queryer }

func (store roomStore) Insert(ctx context.Context, room application.StoredRoom) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO rooms (show_id, seed, draft) VALUES ($1, $2, $3)`, room.ShowID, room.Seed, draftdocument.OfRoom(room.Draft))
	return err
}

func (store roomStore) Save(ctx context.Context, room application.StoredRoom) error {
	result, err := store.connection.Exec(ctx, `UPDATE rooms SET draft = $3, revision = revision + 1 WHERE show_id = $1 AND revision = $2`,
		room.ShowID, room.Revision, draftdocument.OfRoom(room.Draft))
	if err == nil && result.RowsAffected() == 0 {
		return application.ErrRevisionConflict
	}
	return err
}

// A room that was opened from a file has nothing in rooms.
const selectOpenRoom = `SELECT shows.id::text, seed, rooms.revision, draft, timeline, company_seats, takes_guest_songs, takes_links, house_timeline FROM shows LEFT JOIN rooms ON show_id = shows.id
	WHERE mode = 'loop' AND status = 'scheduled' `

func scanRoom(row pgx.CollectableRow) (room application.OpenRoom, err error) {
	var (
		seed     *int64
		revision *int64
		document *draftdocument.Room
		stored   contracts.Timeline
		house    *contracts.Timeline
	)
	err = row.Scan(&room.ShowID, &seed, &revision, &document, &stored, &room.CompanySeats, &room.Switches.TakesGuestSongs, &room.Switches.TakesLinks, &house)
	room.Timeline = contractmapping.ToTimeline(stored)
	if house != nil {
		round := contractmapping.ToTimeline(*house)
		room.House = &round
	}
	if seed == nil || document == nil || revision == nil {
		room.IsFromFile = true
	} else {
		room.Seed, room.Revision, room.Draft = *seed, *revision, draftdocument.ToRoom(*document)
	}
	return room, err
}

func (store roomStore) Lock(ctx context.Context, showID string) error {
	_, err := store.connection.Exec(ctx, `SELECT FROM shows WHERE id = $1 FOR UPDATE`, showID)
	return orNotFound(err, application.ErrRoomNotFound)
}

func (store roomStore) Find(ctx context.Context, showID string) (application.OpenRoom, error) {
	rows, err := store.connection.Query(ctx, selectOpenRoom+`AND shows.id = $1`, showID)
	if err != nil {
		return application.OpenRoom{}, orNotFound(err, application.ErrRoomNotFound)
	}
	room, err := pgx.CollectExactlyOneRow(rows, scanRoom)
	return room, orNotFound(err, application.ErrRoomNotFound)
}

func (store roomStore) List(ctx context.Context) ([]application.OpenRoom, error) {
	rows, err := store.connection.Query(ctx, selectOpenRoom+`ORDER BY shows.created_at`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanRoom)
}

func (store roomStore) SaveCompany(ctx context.Context, showID string, seats int) error {
	_, err := store.connection.Exec(ctx, `UPDATE shows SET company_seats = $2 WHERE id = $1`, showID, seats)
	return err
}

func (store roomStore) SaveGuestSongSwitches(ctx context.Context, showID string, switches application.GuestSongSwitches) error {
	_, err := store.connection.Exec(ctx, `UPDATE shows SET takes_guest_songs = $2, takes_links = $3 WHERE id = $1`, showID, switches.TakesGuestSongs, switches.TakesLinks)
	return err
}

func (store roomStore) SaveHouse(ctx context.Context, showID string, house *show.Timeline) error {
	var document *contracts.Timeline
	if house != nil {
		round := contractmapping.Timeline(*house)
		document = &round
	}
	_, err := store.connection.Exec(ctx, `UPDATE shows SET house_timeline = $2 WHERE id = $1`, showID, document)
	return err
}

func (store roomStore) ListWithCompany(ctx context.Context) ([]application.ConductedShow, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT id::text, company_seats FROM shows WHERE company_seats > 0 AND status = 'scheduled'`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.ConductedShow])
}
