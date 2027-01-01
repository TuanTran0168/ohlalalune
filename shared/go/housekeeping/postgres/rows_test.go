package postgres

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
)

func read(t *testing.T, pool *pgxpool.Pool, rules string) (housekeeping.Plan, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "housekeeping.yaml")
	if err := os.WriteFile(path, []byte(rules), 0o600); err != nil {
		t.Fatal(err)
	}
	return housekeeping.Read(path, Kinds(pool))
}

func TestARuleThatWouldRemoveTooMuchIsRefused(t *testing.T) {
	_, err := read(t, nil, `
rules:
  - { name: No age, uses: postgres.delete_rows, with: { table: letters, by: written_at } }
  - { name: No column, uses: postgres.delete_rows, older_than: 1d, with: { table: letters } }
  - { name: No table, uses: postgres.delete_rows, older_than: 1d, with: { by: written_at } }
  - { name: Misspelled, uses: postgres.delete_rows, older_than: 1d, with: { table: letters, by: written_at, were: is_read } }
  - { name: No columns, uses: postgres.clear_columns, older_than: 1d, with: { table: letters, by: written_at } }
`)
	if err == nil {
		t.Fatal("it was accepted")
	}
	for _, expected := range []string{"`older_than`", "`by`", "`table`", "were", "`columns`"} {
		if !strings.Contains(err.Error(), expected) {
			t.Errorf("%q is not in: %v", expected, err)
		}
	}
}

// This test needs a server it may create a schema on: TEST_DATABASE_URL.
func TestTablesAreCleanedInPieces(t *testing.T) {
	address := os.Getenv("TEST_DATABASE_URL")
	if address == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	pool, err := pgxpool.New(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	// A test's own context has ended when its cleanups run.
	t.Cleanup(func() {
		_, _ = pool.Exec(context.WithoutCancel(t.Context()), `DROP SCHEMA IF EXISTS "House keeping" CASCADE`)
	})
	const old = 2*rowsAtOnce + 10
	if _, err := pool.Exec(t.Context(), `DROP SCHEMA IF EXISTS "House keeping" CASCADE; CREATE SCHEMA "House keeping";
		CREATE TABLE "House keeping".letters (id int, body text, drawing text, is_kept boolean, written_at timestamptz);
		CREATE TABLE "House keeping".parted (written_at timestamptz) PARTITION BY RANGE (written_at);`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(t.Context(), `INSERT INTO "House keeping".letters
		SELECT id, 'body', 'drawing', id <= 3, now() - interval '10 days' FROM generate_series(1, $1) AS id
		UNION ALL SELECT 0, 'body', 'drawing', false, now()`, old); err != nil {
		t.Fatal(err)
	}
	do := func(rule string) (int64, error) {
		t.Helper()
		plan, err := read(t, pool, "rules:\n  - "+rule)
		if err != nil {
			t.Fatal(err)
		}
		return plan.Chores[0].Do(t.Context(), time.Now())
	}

	clear := `{ name: Copies, uses: postgres.clear_columns, older_than: 7d, with: { table: House keeping.letters, by: written_at, columns: [body, drawing] } }`
	if changed, err := do(clear); err != nil || changed != old {
		t.Fatalf("emptied %d, %v", changed, err)
	}
	if changed, err := do(clear); err != nil || changed != 0 {
		t.Errorf("nothing is emptied twice: %d, %v", changed, err)
	}
	if removed, err := do(`{ name: Letters, uses: postgres.delete_rows, older_than: 7d, with: { table: House keeping.letters, by: written_at, where: NOT is_kept AND written_at < $1 } }`); err != nil || removed != old-3 {
		t.Errorf("removed %d, %v", removed, err)
	}
	var left, filled int
	if err := pool.QueryRow(t.Context(), `SELECT count(*), count(body) FROM "House keeping".letters`).Scan(&left, &filled); err != nil || left != 4 || filled != 1 {
		t.Errorf("%d are left, %d with a body, %v", left, filled, err)
	}
	if _, err := do(`{ name: Parted, uses: postgres.delete_rows, older_than: 7d, with: { table: House keeping.parted, by: written_at } }`); err == nil {
		t.Error("a table of partitions was accepted")
	}
}
