package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type roomStore struct{ connection database.Queryer }

func (store roomStore) Insert(ctx context.Context, room application.StoredRoom) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO rooms (show_id, seed, draft) VALUES ($1, $2, $3)`, room.ShowID, room.Seed, draftdocument.OfRoom(room.Draft))
	return err
}

func (store roomStore) Save(ctx context.Context, room application.StoredRoom) error {
	_, err := store.connection.Exec(ctx, `UPDATE rooms SET draft = $2 WHERE show_id = $1`, room.ShowID, draftdocument.OfRoom(room.Draft))
	return err
}

const selectOpenRoom = `SELECT show_id::text, seed, draft, timeline FROM rooms JOIN shows ON shows.id = show_id WHERE status = 'scheduled' `

func scanRoom(row pgx.CollectableRow) (room application.OpenRoom, err error) {
	var (
		document draftdocument.Room
		stored   contracts.Timeline
	)
	err = row.Scan(&room.ShowID, &room.Seed, &document, &stored)
	room.Draft, room.Timeline = draftdocument.ToRoom(document), contractmapping.ToTimeline(stored)
	return room, err
}

func (store roomStore) Find(ctx context.Context, showID string) (application.OpenRoom, error) {
	rows, err := store.connection.Query(ctx, selectOpenRoom+`AND show_id = $1`, showID)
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
