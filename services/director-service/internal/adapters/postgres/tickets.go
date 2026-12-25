package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/points"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
)

type ticketStore struct{ connection database.Queryer }

const selectSale = `SELECT show_id::text, price_points, coalesce(ticket_sales.price_vnd, 0), capacity, held, is_open FROM ticket_sales `

func (store ticketStore) FindSale(ctx context.Context, showID string) (sale ticketing.Sale, err error) {
	err = store.connection.QueryRow(ctx, selectSale+`WHERE show_id = $1`, showID).
		Scan(&sale.ShowID, &sale.Points, &sale.VND, &sale.Capacity, &sale.Held, &sale.IsOpen)
	return sale, orNotFound(err, ticketing.ErrNoSale)
}

func (store ticketStore) ListSales(ctx context.Context) (map[string]ticketing.Sale, error) {
	rows, err := store.connection.Query(ctx, selectSale+`JOIN shows ON shows.id = show_id WHERE status = 'scheduled'`)
	if err != nil {
		return nil, err
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[ticketing.Sale])
	sales := make(map[string]ticketing.Sale, len(found))
	for _, sale := range found {
		sales[sale.ShowID] = sale
	}
	return sales, err
}

func (store ticketStore) PutSale(ctx context.Context, sale ticketing.Sale) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO ticket_sales (show_id, price_points, price_vnd, capacity, is_open) VALUES ($1, $2, nullif($3::bigint, 0), $4, $5)
		 ON CONFLICT (show_id) DO UPDATE SET price_points = EXCLUDED.price_points, price_vnd = EXCLUDED.price_vnd, capacity = EXCLUDED.capacity, is_open = EXCLUDED.is_open`,
		sale.ShowID, sale.Points, sale.VND, sale.Capacity, sale.IsOpen)
	if database.HasCode(err, database.CodeCheckViolation) {
		return ticketing.ErrCapacityTooSmall
	}
	return err
}

func (store ticketStore) HoldPlace(ctx context.Context, showID string, agreed ticketing.Price) error {
	result, err := store.connection.Exec(ctx,
		`UPDATE ticket_sales SET held = held + 1
		 WHERE show_id = $1 AND CASE $2 WHEN 'card' THEN price_vnd ELSE price_points END = $3 AND is_open AND held < capacity`,
		showID, string(agreed.Method), agreed.Amount)
	if err != nil || result.RowsAffected() > 0 {
		return err
	}
	// The caller knew an older sale. This one says why it refused.
	current, err := store.FindSale(ctx, showID)
	if err != nil {
		return err
	}
	if err := current.Offer(agreed); err != nil {
		return err
	}
	return ticketing.ErrSoldOut // a place came back between the two questions
}

func (store ticketStore) FreePlace(ctx context.Context, showID string) error {
	_, err := store.connection.Exec(ctx, `UPDATE ticket_sales SET held = held - 1 WHERE show_id = $1`, showID)
	return err
}

func (store ticketStore) InsertOrder(ctx context.Context, order ticketing.Order) error {
	result, err := store.connection.Exec(ctx,
		`INSERT INTO ticket_orders (id, show_id, guest_id, method, price_points, price_vnd, status, created_at, changed_at)
		 VALUES ($1, $2, $3, $4, $5, nullif($6::bigint, 0), $7, $8, $8) ON CONFLICT DO NOTHING`,
		order.ID, order.ShowID, order.GuestID, order.Method, order.Points, order.VND, order.Status, order.ChangedAt)
	if err != nil {
		return orNotFound(err, ticketing.ErrOrderNotFound)
	}
	if result.RowsAffected() == 0 {
		return ticketing.ErrAlreadyOrdered
	}
	return nil
}

const (
	orderColumns = `ticket_orders.id::text, show_id::text, guest_id::text, method, price_points, coalesce(ticket_orders.price_vnd, 0), pay_url, ticket_orders.status, admitted_at, changed_at`
	selectOrder  = `SELECT ` + orderColumns + ` FROM ticket_orders `
)

func (store ticketStore) FindOrder(ctx context.Context, orderID string) (ticketing.Order, error) {
	return store.findOrder(ctx, selectOrder+`WHERE id = $1`, orderID)
}

func (store ticketStore) LockOrder(ctx context.Context, orderID string) (ticketing.Order, error) {
	return store.findOrder(ctx, selectOrder+`WHERE id = $1 FOR UPDATE`, orderID)
}

func (store ticketStore) FindCurrentOrder(ctx context.Context, showID, guestID string) (ticketing.Order, bool, error) {
	order, err := store.findOrder(ctx, selectOrder+`WHERE show_id = $1 AND guest_id = $2 ORDER BY created_at DESC LIMIT 1`, showID, guestID)
	if errors.Is(err, ticketing.ErrOrderNotFound) {
		return order, false, nil
	}
	return order, err == nil, err
}

const maximumListedTickets = 50

func (store ticketStore) ListTickets(ctx context.Context, guestID string) ([]string, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT show_id::text FROM ticket_orders JOIN shows ON shows.id = show_id
		 WHERE guest_id = $1 AND ticket_orders.status = 'issued' AND shows.status = 'scheduled' ORDER BY starts_at, show_id LIMIT $2`, guestID, maximumListedTickets)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

func (store ticketStore) findOrder(ctx context.Context, query string, arguments ...any) (ticketing.Order, error) {
	order, err := scanOrder(store.connection.QueryRow(ctx, query, arguments...))
	return order, orNotFound(err, ticketing.ErrOrderNotFound)
}

// scanOrder reads orderColumns, and whatever the query selects after them.
func scanOrder(row pgx.Row, more ...any) (order ticketing.Order, err error) {
	var admittedAt *time.Time
	err = row.Scan(append([]any{
		&order.ID, &order.ShowID, &order.GuestID, &order.Method, &order.Points, &order.VND, &order.PayURL, &order.Status, &admittedAt, &order.ChangedAt,
	}, more...)...)
	if admittedAt != nil {
		order.AdmittedAt = *admittedAt
	}
	return order, err
}

func (store ticketStore) SaveOrder(ctx context.Context, order ticketing.Order) error {
	_, err := store.connection.Exec(ctx, `UPDATE ticket_orders SET status = $2, changed_at = $3, pay_url = $4 WHERE id = $1`, order.ID, order.Status, order.ChangedAt, order.PayURL)
	return err
}

// TearTicket is one statement: it and a return at the same moment both need the
// row, so only one of them finds an issued, untorn ticket.
func (store ticketStore) TearTicket(ctx context.Context, showID, guestID string, now time.Time) (bool, error) {
	result, err := store.connection.Exec(ctx,
		`UPDATE ticket_orders SET admitted_at = coalesce(admitted_at, $3) WHERE show_id = $1 AND guest_id = $2 AND status = 'issued'`, showID, guestID, now)
	return result.RowsAffected() > 0, err
}

func (store ticketStore) ListUnpaid(ctx context.Context, method ticketing.Method, since time.Time, limit int) ([]string, error) {
	return store.listOrders(ctx, `SELECT id::text FROM ticket_orders WHERE status = 'awaiting_payment' AND method = $1 AND changed_at <= $2 ORDER BY changed_at LIMIT $3`, method, since, limit)
}

func (store ticketStore) ListOfCancelledShows(ctx context.Context, limit int) ([]string, error) {
	return store.listOrders(ctx,
		`SELECT ticket_orders.id::text FROM ticket_sales JOIN shows ON shows.id = show_id AND shows.status = 'cancelled'
		 JOIN ticket_orders USING (show_id)
		 WHERE held > 0 AND ticket_orders.status IN ('awaiting_payment', 'issued') LIMIT $1`, limit)
}

func (store ticketStore) ListUnansweredRefunds(ctx context.Context, method ticketing.Method, since time.Time, limit int) ([]string, error) {
	return store.listOrders(ctx, `SELECT id::text FROM ticket_orders WHERE status = 'refunding' AND method = $1 AND changed_at <= $2 ORDER BY changed_at LIMIT $3`, method, since, limit)
}

const maximumListedRefunds = 100

func (store ticketStore) ListFailedRefunds(ctx context.Context) ([]application.FailedRefund, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT `+orderColumns+`, timeline->>'title' FROM ticket_orders JOIN shows ON shows.id = show_id
		 WHERE ticket_orders.status = 'refund_failed' ORDER BY changed_at LIMIT $1`, maximumListedRefunds)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (failed application.FailedRefund, err error) {
		failed.Order, err = scanOrder(row, &failed.ShowTitle)
		return failed, err
	})
}

func (store ticketStore) listOrders(ctx context.Context, query string, arguments ...any) ([]string, error) {
	rows, err := store.connection.Query(ctx, query, arguments...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

type pointStore struct{ connection database.Queryer }

func (store pointStore) FindBalance(ctx context.Context, guestID string) (balance application.Balance, err error) {
	err = store.connection.QueryRow(ctx,
		`SELECT coalesce((SELECT points FROM wallet_balances WHERE guest_id = $1), 0), EXISTS (SELECT FROM point_gifts WHERE guest_id = $1 AND source = 'welcome')`, guestID).
		Scan(&balance.Points, &balance.HasWelcomeGift)
	return balance, err
}

func (store pointStore) SaveBalance(ctx context.Context, guestID string, balance, revision int64) error {
	_, err := store.connection.Exec(ctx,
		`INSERT INTO wallet_balances (guest_id, points, revision) SELECT id, $2, $3 FROM guests WHERE id = $1
		 ON CONFLICT (guest_id) DO UPDATE SET points = EXCLUDED.points, revision = EXCLUDED.revision WHERE wallet_balances.revision < EXCLUDED.revision`,
		guestID, balance, revision)
	return err
}

func (store pointStore) RecordGift(ctx context.Context, guestID, source string, now time.Time) (bool, error) {
	result, err := store.connection.Exec(ctx, `INSERT INTO point_gifts (guest_id, source, given_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, guestID, source, now)
	return result.RowsAffected() > 0, err
}

func (store pointStore) InsertVoucher(ctx context.Context, voucher points.Voucher) error {
	_, err := store.connection.Exec(ctx, `INSERT INTO point_vouchers (code, points, maximum_uses, expires_at) VALUES ($1, $2, $3, $4)`,
		voucher.Code, voucher.Points, voucher.MaximumUses, voucher.ExpiresAt)
	return err
}

func (store pointStore) UseVoucher(ctx context.Context, code string, now time.Time) (given int64, err error) {
	err = store.connection.QueryRow(ctx,
		`UPDATE point_vouchers SET used = used + 1 WHERE code = $1 AND used < maximum_uses AND expires_at > $2 RETURNING points`, code, now).Scan(&given)
	return given, orNotFound(err, application.ErrVoucherInvalid)
}

const maximumListedVouchers = 100

func (store pointStore) ListVouchers(ctx context.Context) ([]points.Voucher, error) {
	rows, err := store.connection.Query(ctx,
		`SELECT code, points, maximum_uses, used, expires_at FROM point_vouchers ORDER BY created_at DESC LIMIT $1`, maximumListedVouchers)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[points.Voucher])
}
