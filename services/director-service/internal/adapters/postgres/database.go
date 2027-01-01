// Package postgres implements the ports that need PostgreSQL. Only the Director
// connects to this database.
package postgres

import (
	"context"
	"embed"
	"errors"
	"io/fs"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// Migrate brings the schema up to date. Several instances may call it at once.
func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	migrations, err := fs.Sub(migrationFiles, "migrations")
	if err != nil {
		return err
	}
	return database.Migrate(ctx, pool, migrations)
}

type UnitOfWork struct {
	pool        *pgxpool.Pool
	identifiers application.IdentifierGenerator
	clock       application.Clock
	bell        *outbox.Bell
}

func NewUnitOfWork(pool *pgxpool.Pool, identifiers application.IdentifierGenerator, clock application.Clock, bell *outbox.Bell) *UnitOfWork {
	return &UnitOfWork{pool: pool, identifiers: identifiers, clock: clock, bell: bell}
}

func (unit *UnitOfWork) Run(ctx context.Context, work func(ctx context.Context, stores application.Stores) error) error {
	return unit.bell.Transact(ctx, unit.pool, func(transaction pgx.Tx) error {
		return work(ctx, unit.stores(transaction))
	})
}

func (unit *UnitOfWork) Direct() application.Stores { return unit.stores(unit.pool) }

// Sales reads outside any transaction, for the cache.
func (unit *UnitOfWork) Sales() application.SaleReader { return ticketStore{unit.pool} }

func (unit *UnitOfWork) stores(connection database.Queryer) application.Stores {
	return application.Stores{
		Shows: showStore{connection}, Tables: tableStore{connection}, Guests: guestStore{connection},
		SongRequests: songRequestStore{connection}, Moderation: moderationStore{connection},
		Announcer: outboxWriter{connection, unit.identifiers, unit.clock}, Wallet: outboxWriter{connection, unit.identifiers, unit.clock},
		Tickets: ticketStore{connection}, Points: pointStore{connection}, Staff: staffStore{connection},
		Recordings: recordingStore{connection}, Drafts: draftStore{connection}, Moments: momentStore{connection}, Rooms: roomStore{connection},
		Notices: noticeStore{connection}, Mailboxes: mailboxStore{connection}, Devices: deviceStore{connection}, Favourites: favouriteStore{connection}, Diary: diaryStore{connection}, Songs: songIndex{connection}, Seasons: seasonStore{connection}, Themes: themeStore{connection}, GuestSongs: guestSongStore{connection},
		Preparations: outboxWriter{connection, unit.identifiers, unit.clock},
	}
}

// orNotFound turns "no such row" and "this is not an identifier" into one
// answer: neither can ever name something that exists.
func orNotFound(err, notFound error) error {
	if errors.Is(err, pgx.ErrNoRows) || database.HasCode(err, database.CodeInvalidText) {
		return notFound
	}
	return err
}
