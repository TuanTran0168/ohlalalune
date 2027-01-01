package postgres

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/wallet"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
	rows "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/postgres"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const testConnections = 20

var pool *pgxpool.Pool

// These tests need a server they may create a database on, see TEST_DATABASE_URL
// in the CI configuration.
func TestMain(m *testing.M) {
	address := os.Getenv("TEST_DATABASE_URL")
	if address == "" {
		fmt.Println("skipped: TEST_DATABASE_URL is not set")
		return
	}
	os.Exit(runWithDatabase(m, address))
}

func runWithDatabase(m *testing.M, address string) int {
	ctx := context.Background()
	name := "test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	administrator, err := pgx.Connect(ctx, address)
	if err != nil {
		panic(err)
	}
	defer func() { _ = administrator.Close(ctx) }()
	if _, err := administrator.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		panic(err)
	}
	defer func() { _, _ = administrator.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)") }()
	parsed, _ := url.Parse(address)
	parsed.Path = "/" + name
	if pool, err = database.Connect(ctx, parsed.String(), "wallet-test", testConnections); err != nil {
		panic(err)
	}
	defer pool.Close()
	if err := Migrate(ctx, pool); err != nil {
		panic(err)
	}
	return m.Run()
}

func execute(t *testing.T, command wallet.Command) (wallet.Outcome, bool) {
	t.Helper()
	outcome, isRepeated, err := application.ExecuteCommand{Work: UnitOfWork{pool, outbox.NewBell()}, Now: time.Now}.Execute(t.Context(), command)
	if err != nil {
		t.Fatal(err)
	}
	return outcome, isRepeated
}

func gift(t *testing.T, guestID string, points int64) {
	t.Helper()
	execute(t, wallet.Command{ID: "gift:" + uuid.NewString(), GuestID: guestID, Kind: wallet.Gift, Points: points, ReferenceID: "test"})
}

func TestACommandThatArrivesOftenIsCarriedOutOnce(t *testing.T) {
	guestID := uuid.NewString()
	gift(t, guestID, 100)
	command := wallet.Command{ID: "charge:" + uuid.NewString(), GuestID: guestID, Kind: wallet.Charge, Points: 30, ReferenceID: "order"}
	var waitGroup sync.WaitGroup
	var repeated atomic.Int32
	for range 10 {
		waitGroup.Go(func() {
			outcome, isRepeated := execute(t, command)
			if outcome.Balance != 70 || !outcome.IsApplied() {
				t.Errorf("answered with %d points, %q", outcome.Balance, outcome.Declined)
			}
			if isRepeated {
				repeated.Add(1)
			}
		})
	}
	waitGroup.Wait()
	if repeated.Load() != 9 {
		t.Errorf("%d of 10 were recognised as repeated", repeated.Load())
	}
	var answers int
	_ = pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages WHERE payload->'data'->>'commandId' = $1`, command.ID).Scan(&answers)
	if answers != 10 {
		t.Errorf("every copy needs an answer, got %d", answers)
	}
}

func TestChargesAtTheSameMomentNeverOverdrawAWallet(t *testing.T) {
	guestID := uuid.NewString()
	gift(t, guestID, 100)
	var waitGroup sync.WaitGroup
	var paid atomic.Int32
	for range 40 {
		waitGroup.Go(func() {
			reference := uuid.NewString()
			outcome, _ := execute(t, wallet.Command{ID: "charge:" + reference, GuestID: guestID, Kind: wallet.Charge, Points: 7, ReferenceID: reference})
			if outcome.IsApplied() {
				paid.Add(1)
			}
		})
	}
	waitGroup.Wait()
	if paid.Load() != 14 { // 14 x 7 = 98
		t.Errorf("%d charges were paid from 100 points", paid.Load())
	}
}

func TestAChargeIsReturnedOnce(t *testing.T) {
	guestID := uuid.NewString()
	gift(t, guestID, 50)
	charge := wallet.Command{ID: "charge:" + guestID, GuestID: guestID, Kind: wallet.Charge, Points: 50, ReferenceID: guestID}
	refund := wallet.Command{ID: "refund:" + guestID, GuestID: guestID, Kind: wallet.Refund, Points: 50, ReferenceID: guestID}
	if outcome, _ := execute(t, wallet.Command{ID: "early:" + guestID, GuestID: guestID, Kind: wallet.Refund, Points: 50, ReferenceID: guestID}); outcome.IsApplied() {
		t.Error("points that were never paid were returned")
	}
	execute(t, charge)
	if outcome, _ := execute(t, refund); outcome.Balance != 50 {
		t.Errorf("%d points after the refund, %q", outcome.Balance, outcome.Declined)
	}
	refund.ID = "again:" + guestID
	if outcome, _ := execute(t, refund); outcome.Declined != wallet.DeclinedNoSuchCharge {
		t.Error("the same charge was returned twice")
	}
}

func TestTheLedgerIsFinalAndAudited(t *testing.T) {
	guestID := uuid.NewString()
	gift(t, guestID, 10)
	for _, statement := range []string{`UPDATE ledger_entries SET movement = 1`, `DELETE FROM ledger_entries`, `TRUNCATE ledger_entries`} {
		if _, err := pool.Exec(t.Context(), statement); err == nil || !strings.Contains(err.Error(), "never changed") {
			t.Errorf("%s: %v", statement, err)
		}
	}
	if audit, err := ReadAudit(t.Context(), pool); err != nil || len(audit.Differences) != 0 {
		t.Fatalf("%+v, %v", audit, err)
	}
	if _, err := pool.Exec(t.Context(), `UPDATE wallets SET balance = balance + 5 WHERE guest_id = $1`, guestID); err != nil {
		t.Fatal(err)
	}
	if audit, err := ReadAudit(t.Context(), pool); err != nil || len(audit.Differences) != 1 || audit.Differences[0] != guestID {
		t.Errorf("a wallet that was tampered with was not found: %+v, %v", audit, err)
	}
}

func TestTheRulesOfTheWalletRemoveOnlySentMessages(t *testing.T) {
	guestID := uuid.NewString()
	gift(t, guestID, 100)
	if _, err := pool.Exec(t.Context(), `UPDATE outbox_messages SET published_at = now() - interval '2 days'`); err != nil {
		t.Fatal(err)
	}
	gift(t, guestID, 50)
	plan, err := housekeeping.Read("../../../housekeeping.yaml", rows.Kinds(pool))
	if err != nil {
		t.Fatal(err)
	}
	for _, chore := range plan.Chores {
		if _, err := chore.Do(t.Context(), time.Now()); err != nil {
			t.Errorf("%s: %v", chore.Name, err)
		}
	}
	var messages, entries int
	if err := pool.QueryRow(t.Context(), `SELECT (SELECT count(*) FROM outbox_messages), (SELECT count(*) FROM ledger_entries WHERE guest_id = $1)`, guestID).Scan(&messages, &entries); err != nil || messages != 1 || entries != 2 {
		t.Errorf("%d messages and %d entries are left, %v", messages, entries, err)
	}
}
