package housekeeping

import (
	"context"
	"log/slog"
	"os"
	"time"
)

// lookEvery is how soon a change of the file is noticed.
const lookEvery = time.Minute

// Worker cleans at once when it starts, again after the time the file names, and
// whenever somebody changes the file.
type Worker struct {
	Path   string
	Kinds  Kinds
	Logger *slog.Logger
}

// Run never fails: a mistake in the file must not stop the service that has to be
// cleaned. It is written to the log until somebody corrects it.
func (worker Worker) Run(ctx context.Context) error {
	ticker := time.NewTicker(lookEvery)
	defer ticker.Stop()
	var (
		seen time.Time
		next time.Time
	)
	for {
		changed := changedAt(worker.Path)
		if now := time.Now(); !now.Before(next) || !changed.Equal(seen) {
			seen, next = changed, now.Add(worker.round(ctx, now))
		}
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
		}
	}
}

func changedAt(path string) time.Time {
	information, err := os.Stat(path)
	if err != nil {
		return time.Time{}
	}
	return information.ModTime()
}

func (worker Worker) round(ctx context.Context, now time.Time) (nextIn time.Duration) {
	plan, err := Read(worker.Path, worker.Kinds)
	if err != nil {
		worker.Logger.Error("nothing is tidied until the rules are corrected", "error", err)
		return time.Duration(defaultEvery)
	}
	ctx, cancel := context.WithTimeout(ctx, plan.TimeLimit)
	defer cancel()
	for _, chore := range plan.Chores {
		changed, err := chore.Do(ctx, now)
		if err != nil && ctx.Err() == nil {
			worker.Logger.Warn("a chore was not completed", "chore", chore.Name, "error", err)
		}
		if changed > 0 {
			worker.Logger.Info("tidied", "chore", chore.Name, "changed", changed)
		}
	}
	if ctx.Err() == context.DeadlineExceeded {
		worker.Logger.Warn("there was no time for every chore", "time_limit", plan.TimeLimit.String())
	}
	return plan.Every
}
