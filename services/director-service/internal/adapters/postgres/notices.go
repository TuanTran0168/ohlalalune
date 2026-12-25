package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type noticeStore struct{ connection database.Queryer }

const maximumListedNotices = 30

func (store noticeStore) Tell(ctx context.Context, news application.News, guestIDs []string, now time.Time) error {
	// Letters and pushes are only for somebody who can get them. Who adds an
	// address or a device later is not sent what is past.
	_, err := store.connection.Exec(ctx,
		`WITH told AS (
		 INSERT INTO notices (guest_id, show_id, kind, reference, is_on_site, created_at, mail_state, next_attempt_at, useful_until, subject)
		 SELECT guests.id, $2, $3, $4, $5, $6, CASE WHEN $7 AND mailboxes.is_confirmed THEN 'waiting' ELSE 'none' END, $6, $8, $10
		 FROM guests LEFT JOIN mailboxes ON mailboxes.guest_id = guests.id
		 WHERE guests.id = ANY ($1::uuid[]) ORDER BY guests.id
		 ON CONFLICT (show_id, kind, guest_id, reference) DO NOTHING
		 RETURNING id, guest_id)
		 INSERT INTO pushes (notice_id, device_id, next_attempt_at, useful_until)
		 SELECT told.id, devices.id, $6, $8 FROM told JOIN devices USING (guest_id) WHERE $9`,
		guestIDs, news.ShowID, string(news.Kind), news.Reference, news.Routes.OnSite, now, news.Routes.ByMail, news.UsefulUntil, news.Routes.ByPush, news.Subject)
	return err
}

func (store noticeStore) ListFor(ctx context.Context, guestID string) ([]application.ListedNotice, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT notices.id::text, kind, show_id::text, title, subject, starts_at, notices.created_at, seen_at IS NOT NULL
		 FROM notices JOIN shows ON shows.id = show_id
		 WHERE guest_id = $1 AND is_on_site ORDER BY notices.created_at DESC, notices.id LIMIT $2`, guestID, maximumListedNotices)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.ListedNotice])
}

func (store noticeStore) MarkSeen(ctx context.Context, guestID string, now time.Time) error {
	_, err := store.connection.Exec(ctx, `UPDATE notices SET seen_at = $2 WHERE guest_id = $1 AND seen_at IS NULL`, guestID, now)
	return err
}

func (store noticeStore) Forget(ctx context.Context, createdBefore time.Time) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM notices WHERE created_at < $1`, createdBefore)
	return err
}

func (store noticeStore) ListUnreminded(ctx context.Context, startsAfter, startsBefore time.Time, remindBefore time.Duration, limit int) ([]application.Reader, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT guest_id::text, show_id::text, starts_at, '' FROM (
		     SELECT guest_id, show_id, changed_at AS known_at FROM ticket_orders WHERE status = 'issued'
		     UNION ALL
		     SELECT guest_id, show_id, asked_at FROM show_wishes WHERE wish = 'reminder'
		 ) AS readers JOIN shows ON shows.id = show_id
		 WHERE status = 'scheduled' AND mode = 'once' AND starts_at > $1 AND starts_at <= $2 AND known_at < starts_at - $3::interval
		   AND NOT EXISTS (SELECT FROM notices WHERE notices.show_id = readers.show_id AND notices.guest_id = readers.guest_id AND kind = $4)
		 ORDER BY show_id, guest_id LIMIT $5`,
		startsAfter, startsBefore, remindBefore, string(notice.EveningReminder), limit)
	return collectReaders(rows, err)
}

func (store noticeStore) ListUntoldOfCancellation(ctx context.Context, limit int) ([]application.Reader, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT guest_id::text, show_id::text, starts_at, '' FROM show_wishes JOIN shows ON shows.id = show_id
		 WHERE status = 'cancelled' AND wish = 'reminder'
		   AND NOT EXISTS (SELECT FROM notices WHERE notices.show_id = show_wishes.show_id AND notices.guest_id = show_wishes.guest_id AND kind = $1)
		 ORDER BY show_id, guest_id LIMIT $2`, string(notice.EveningCancelled), limit)
	return collectReaders(rows, err)
}

func (store noticeStore) ListUntoldOfFavourites(ctx context.Context, now, startsBefore, quietSince time.Time, limit int) ([]application.Reader, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT DISTINCT ON (liked.guest_id) liked.guest_id::text, shows.id::text, starts_at, liked.title
		 FROM shows JOIN show_songs ON show_songs.show_id = shows.id JOIN favourite_songs AS liked USING (song_key)
		 WHERE status = 'scheduled' AND mode = 'once' AND starts_at > $1 AND starts_at <= $2
		   AND NOT EXISTS (SELECT FROM notices WHERE notices.guest_id = liked.guest_id AND kind = $4 AND (notices.show_id = shows.id OR notices.created_at > $3))
		   AND NOT EXISTS (SELECT FROM show_wishes WHERE show_wishes.show_id = shows.id AND show_wishes.guest_id = liked.guest_id)
		   AND NOT EXISTS (SELECT FROM ticket_orders WHERE ticket_orders.show_id = shows.id AND ticket_orders.guest_id = liked.guest_id AND ticket_orders.status IN ('awaiting_payment', 'issued'))
		   AND NOT EXISTS (SELECT FROM ticket_sales WHERE ticket_sales.show_id = shows.id AND (NOT is_open OR held >= capacity))
		 ORDER BY liked.guest_id, starts_at, shows.id, liked.liked_at DESC, liked.id LIMIT $5`,
		now, startsBefore, quietSince, string(notice.FavouriteSong), limit)
	return collectReaders(rows, err)
}

func collectReaders(rows pgx.Rows, err error) ([]application.Reader, error) {
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.Reader])
}

func (store noticeStore) PutWish(ctx context.Context, guestID string, wish application.ShowWish, now time.Time) error {
	// Asking again keeps the place in the queue, unless the guest was told already.
	result, err := store.connection.Exec(ctx,
		`INSERT INTO show_wishes (show_id, guest_id, wish, asked_at)
		 SELECT id, $2, $3, $4 FROM shows
		 WHERE id = $1 AND status = 'scheduled' AND mode = 'once' AND starts_at > $4
		   AND ($3 = 'place') = EXISTS (SELECT FROM ticket_sales WHERE show_id = shows.id)
		 ON CONFLICT (show_id, guest_id) DO UPDATE SET
		     asked_at = CASE WHEN show_wishes.wish = EXCLUDED.wish AND show_wishes.told_at IS NULL THEN show_wishes.asked_at ELSE EXCLUDED.asked_at END,
		     wish = EXCLUDED.wish, told_at = NULL`, wish.ShowID, guestID, string(wish.Wish), now)
	if err == nil && result.RowsAffected() == 0 {
		return application.ErrShowNotFound
	}
	return orNotFound(err, application.ErrShowNotFound)
}

func (store noticeStore) RemoveWish(ctx context.Context, guestID, showID string) error {
	_, err := store.connection.Exec(ctx, `DELETE FROM show_wishes WHERE show_id = $1 AND guest_id = $2`, showID, guestID)
	return orNotFound(err, application.ErrShowNotFound)
}

func (store noticeStore) ListWishes(ctx context.Context, guestID string, now time.Time) ([]application.ShowWish, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT show_id::text, wish FROM show_wishes JOIN shows ON shows.id = show_id
		 WHERE guest_id = $1 AND told_at IS NULL AND status = 'scheduled' AND starts_at > $2 ORDER BY starts_at, show_id`, guestID, now)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.ShowWish])
}

func (store noticeStore) ListFreePlaces(ctx context.Context, now, toldBefore time.Time) ([]application.FreePlaces, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT shows.id::text, starts_at, capacity - held FROM shows JOIN ticket_sales ON show_id = shows.id
		 WHERE status = 'scheduled' AND starts_at > $1 AND is_open AND held < capacity
		   AND EXISTS (SELECT FROM show_wishes WHERE show_id = shows.id AND wish = 'place' AND told_at IS NULL)
		   AND NOT EXISTS (SELECT FROM show_wishes WHERE show_id = shows.id AND told_at > $2)`, now, toldBefore)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[application.FreePlaces])
}

func (store noticeStore) TakeWaiting(ctx context.Context, showID string, count int, now time.Time) ([]string, error) {
	rows, err := store.connection.Query(ctx,
		`UPDATE show_wishes SET told_at = $3 WHERE show_id = $1 AND guest_id IN (
		     SELECT guest_id FROM show_wishes WHERE show_id = $1 AND wish = 'place' AND told_at IS NULL
		       AND NOT EXISTS (SELECT FROM ticket_orders WHERE ticket_orders.show_id = $1 AND ticket_orders.guest_id = show_wishes.guest_id AND status IN ('awaiting_payment', 'issued'))
		     ORDER BY asked_at, guest_id LIMIT $2)
		 RETURNING guest_id::text`, showID, count, now)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// heraldLock is any number that nothing else in this database locks.
const heraldLock = 7_404_001

func (store noticeStore) LockRound(ctx context.Context) (isOurs bool, err error) {
	err = store.connection.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock($1)`, heraldLock).Scan(&isOurs)
	return isOurs, err
}

func (store noticeStore) ReadSwitches(ctx context.Context) (notice.Switches, error) {
	rows, err := store.connection.Query(ctx, `SELECT kind, channel, is_on FROM notice_switches`)
	if err != nil {
		return nil, err
	}
	switches, changed, isOn := notice.Switches{}, notice.Switch{}, false
	_, err = pgx.ForEachRow(rows, []any{&changed.Kind, &changed.Channel, &isOn}, func() error {
		switches[changed] = isOn
		return nil
	})
	return switches, err
}

func (store noticeStore) PutSwitch(ctx context.Context, changed notice.Switch, isOn bool, now time.Time) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO notice_switches (kind, channel, is_on, changed_at) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (kind, channel) DO UPDATE SET is_on = EXCLUDED.is_on, changed_at = EXCLUDED.changed_at`,
		string(changed.Kind), string(changed.Channel), isOn, now)
	return err
}
