// Command payment-audit compares the payments of the last two days with the
// books of the gateway. It ends with an error when they say something else.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/bootstrap"
)

const timeout = 5 * time.Minute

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
	result, err := bootstrap.AuditPayments(ctx, configuration, slog.Default())
	if err != nil {
		return err
	}
	fmt.Printf("%d payments compared, %d heard of just now, %d different\n", result.Compared, result.Late, len(result.Differences))
	for _, difference := range result.Differences {
		fmt.Printf("%s: %s\n", difference.PaymentID, difference.Reason)
	}
	if len(result.Differences) > 0 {
		return errors.New("the books do not agree")
	}
	return nil
}
