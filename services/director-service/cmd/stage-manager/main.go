// Command stage-manager is how the people behind the curtain run a show. It
// talks to the database directly and is never reachable from the internet.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/programmefile"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/security"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/bootstrap"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const (
	usage = `usage: stage-manager <command>

  import-programme [--starts-in 2m] [--only-if-empty] <file.yaml>...
  seed-rooms <file.yaml>...
  check-programme <file.yaml>...
  list-shows
  skip-segment --show <id>
  cancel-show --show <id>
  list-reports --show <id>
  mute-guest --guest <id> --minutes <n>
  create-staff --username <name> --role <manager|usher>
  seed-local-staff
  create-admission-key --directory <path>`
	toolName        = "stage-manager"
	toolConnections = 4
)

var errUsage = errors.New(usage)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if len(os.Args) < 2 {
		fail(errUsage)
	}
	if err := run(ctx, os.Args[1], os.Args[2:]); err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}

// command prepares its flags and returns what to do once they are read.
type command func(flags *flag.FlagSet) action

type action func(ctx context.Context, arguments []string) error

var commands = map[string]command{
	"check-programme":      checkProgramme,
	"create-admission-key": createKey,
	"create-staff":         createStaff,
	"import-programme":     importProgramme,
	"list-shows":           listShows,
	"seed-local-staff":     seedLocalStaff,
	"seed-rooms":           seedRooms,
	"skip-segment":         skipSegment,
	"cancel-show":          cancelShow,
	"list-reports":         listReports,
	"mute-guest":           muteGuest,
}

func run(ctx context.Context, name string, arguments []string) error {
	prepare, exists := commands[name]
	if !exists {
		return errUsage
	}
	flags := flag.NewFlagSet(name, flag.ContinueOnError)
	execute := prepare(flags)
	if err := flags.Parse(arguments); err != nil {
		return err
	}
	return execute(ctx, flags.Args())
}

// backstage is what the commands that change something work with.
type backstage struct{ work *postgres.UnitOfWork }

func withBackstage(ctx context.Context, action func(backstage) error) error {
	configuration, err := bootstrap.ReadStorageConfiguration()
	if err != nil {
		return err
	}
	pool, err := database.Connect(ctx, configuration.DatabaseURL, toolName, toolConnections)
	if err != nil {
		return err
	}
	defer pool.Close()
	return action(backstage{postgres.NewUnitOfWork(pool, system.Identifiers{}, system.Clock{}, outbox.NewBell())})
}

func (stage backstage) changeShow() application.ChangeShow {
	return application.ChangeShow{Work: stage.work, Clock: system.Clock{}}
}

func (stage backstage) staffSessions() application.StaffSessions {
	return application.StaffSessions{Work: stage.work, Identifiers: system.Identifiers{}, Passwords: security.Passwords{}, Clock: system.Clock{}}
}

func showFlag(flags *flag.FlagSet) *string { return flags.String("show", "", "the show") }

func checkProgramme(*flag.FlagSet) action {
	return func(_ context.Context, paths []string) error {
		_, err := readProgrammes(paths, 0)
		return err
	}
}

func createStaff(flags *flag.FlagSet) action {
	username := flags.String("username", "", "the name to sign in with")
	role := flags.String("role", "", "manager or usher")
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			password, err := stage.staffSessions().CreateAccount(ctx, *username, staff.Role(*role))
			if err != nil {
				return err
			}
			fmt.Printf("user name  %s\npassword   %s\nThe password is shown only now.\n", *username, password)
			return nil
		})
	}
}

// seedLocalStaff gives a developer a manager's account without looking for a password.
func seedLocalStaff(*flag.FlagSet) action {
	return func(ctx context.Context, _ []string) error {
		account, err := bootstrap.ReadLocalStaff(os.Getenv)
		if err != nil || account.Username == "" {
			return err
		}
		return withBackstage(ctx, func(stage backstage) error {
			isNew, err := stage.staffSessions().EnsureAccount(ctx, account.Username, account.Password, staff.RoleManager)
			if isNew {
				fmt.Printf("%s can sign in at /admin\n", account.Username)
			}
			return err
		})
	}
}

func importProgramme(flags *flag.FlagSet) action {
	startsIn := flags.Duration("starts-in", 0, "start this long from now instead of at the planned time")
	isOnlyIfEmpty := flags.Bool("only-if-empty", false, "do nothing when there already is a show")
	return func(ctx context.Context, paths []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			if count, err := stage.work.Direct().Shows.Count(ctx); err != nil || (*isOnlyIfEmpty && count > 0) {
				return err
			}
			plans, err := readProgrammes(paths, *startsIn)
			if err != nil {
				return err
			}
			importer := application.ImportProgramme{Work: stage.work, Identifiers: system.Identifiers{}}
			for _, plan := range plans {
				if err := printResult(importer.Execute(ctx, plan)); err != nil {
					return err
				}
			}
			return nil
		})
	}
}

// seedRooms may run as often as anybody likes: it opens what is missing, and
// changes only rooms whose file has changed.
func seedRooms(*flag.FlagSet) action {
	return func(ctx context.Context, paths []string) error {
		plans, err := readProgrammes(paths, 0)
		if err != nil {
			return err
		}
		return withBackstage(ctx, func(stage backstage) error {
			rooms := application.Rooms{
				Work: stage.work, Importer: application.ImportProgramme{Work: stage.work, Identifiers: system.Identifiers{}},
				Identifiers: system.Identifiers{}, Clock: system.Clock{},
			}
			for _, plan := range plans {
				timeline, outcome, err := rooms.Seed(ctx, plan)
				if err != nil {
					return err
				}
				fmt.Printf("%-8s %s  %s\n", outcome, timeline.ShowID, timeline.Title)
			}
			return nil
		})
	}
}

func listShows(*flag.FlagSet) action {
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			page := application.ShowPage{HasMore: true}
			for last := ""; page.HasMore; {
				var err error
				if page, err = stage.work.Direct().Shows.ListScheduled(ctx, last); err != nil {
					return err
				}
				for _, timeline := range page.Shows {
					printShow(timeline)
					last = timeline.ShowID
				}
			}
			return nil
		})
	}
}

func skipSegment(flags *flag.FlagSet) action {
	showID := showFlag(flags)
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			return printResult(stage.changeShow().SkipSegment(ctx, *showID))
		})
	}
}

func cancelShow(flags *flag.FlagSet) action {
	showID := showFlag(flags)
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			return printResult(stage.changeShow().Cancel(ctx, *showID))
		})
	}
}

func listReports(flags *flag.FlagSet) action {
	showID := showFlag(flags)
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			reports, err := stage.work.Direct().Moderation.ListReports(ctx, *showID)
			for _, report := range reports {
				fmt.Printf("%s  guest %s  %s: %q\n", report.CreatedAt.Format(time.RFC3339), report.Message.AuthorID, report.Reason, report.Message.Text)
			}
			return err
		})
	}
}

func muteGuest(flags *flag.FlagSet) action {
	guestID := flags.String("guest", "", "the guest")
	minutes := flags.Int("minutes", 0, "how long to mute")
	return func(ctx context.Context, _ []string) error {
		return withBackstage(ctx, func(stage backstage) error {
			return application.Moderation{Work: stage.work, Clock: system.Clock{}}.Mute(ctx, *guestID, time.Duration(*minutes)*time.Minute)
		})
	}
}

func readProgrammes(paths []string, startsIn time.Duration) ([]programme.Programme, error) {
	if len(paths) == 0 {
		return nil, errUsage
	}
	plans := make([]programme.Programme, 0, len(paths))
	for _, path := range paths {
		file, err := os.Open(path)
		if err != nil {
			return nil, err
		}
		plan, err := programmefile.Read(file)
		_ = file.Close()
		if err == nil {
			_, err = programme.Compile(plan, system.Identifiers{}.NewID)
		}
		if err != nil {
			return nil, fmt.Errorf("%s:\n%w", path, err)
		}
		if startsIn > 0 && plan.Mode == show.ModeOnce {
			plan.StartsAt = time.Now().Add(startsIn)
		}
		plans = append(plans, plan)
	}
	return plans, nil
}

func printShow(timeline show.Timeline) {
	fmt.Printf("%s  %s  revision %d  %s\n", timeline.ShowID, timeline.StartsAt.Local().Format(time.RFC3339), timeline.Revision, timeline.Title)
}

func printResult(timeline show.Timeline, err error) error {
	if err == nil {
		printShow(timeline)
	}
	return err
}
