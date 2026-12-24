// Command ledger-audit checks that every balance is the sum of its ledger. It
// only reads, and ends with an error when a wallet does not add up.
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/bootstrap"
)

const timeout = time.Minute

func main() {
	if err := audit(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func audit() error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	configuration, err := bootstrap.ReadConfiguration()
	if err != nil {
		return err
	}
	return bootstrap.WithDatabase(ctx, configuration, func(pool *pgxpool.Pool) error {
		result, err := postgres.ReadAudit(ctx, pool)
		if err != nil {
			return err
		}
		fmt.Printf("%d wallets hold %d points\n", result.Wallets, result.Points)
		if len(result.Differences) > 0 {
			return fmt.Errorf("these wallets do not add up: %v", result.Differences)
		}
		return nil
	})
}
