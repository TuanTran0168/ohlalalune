// Command stage-manager is how the people behind the curtain run a show. It
// talks to the database directly and is never reachable from the internet.
package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"flag"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/programmefile"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/voiceanalysis"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/bootstrap"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	usage = `usage: stage-manager <command>

  import-programme [--starts-in 2m] [--only-if-empty] <file.yaml>...
  check-programme <file.yaml>...
  list-shows
  skip-segment --show <id>
  cancel-show --show <id>
  list-reports --show <id>
  mute-guest --guest <id> --minutes <n>
  create-admission-key --directory <path>`
	toolConnections  = 4
	voicePublicPath  = "/media/voice"
	voiceDirectory   = "voice"
	privateKeyFile   = "admission-private.pem"
	publicKeyFile    = "admission-public.pem"
	privateFileMode  = 0o600
	publicFileMode   = 0o644
	keyDirectoryMode = 0o755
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

func run(ctx context.Context, command string, arguments []string) error {
	flags := flag.NewFlagSet(command, flag.ContinueOnError)
	showID := flags.String("show", "", "the show")
	guestID := flags.String("guest", "", "the guest")
	minutes := flags.Int("minutes", 0, "how long to mute")
	startsIn := flags.Duration("starts-in", 0, "start this long from now instead of at the planned time")
	isOnlyIfEmpty := flags.Bool("only-if-empty", false, "do nothing when there already is a show")
	directory := flags.String("directory", "", "where the keys are written")
	if err := flags.Parse(arguments); err != nil {
		return err
	}
	switch command {
	case "check-programme":
		_, err := readProgrammes(flags.Args(), 0)
		return err
	case "create-admission-key":
		return createAdmissionKey(*directory)
	}

	configuration, err := bootstrap.ReadStorageConfiguration()
	if err != nil {
		return err
	}
	pool, err := postgres.Connect(ctx, configuration.DatabaseURL, toolConnections)
	if err != nil {
		return err
	}
	defer pool.Close()
	clock, identifiers := system.Clock{}, system.Identifiers{}
	work := postgres.NewUnitOfWork(pool, identifiers, clock)
	change := application.ChangeShow{Work: work, Clock: clock}

	switch command {
	case "import-programme":
		if count, err := work.Read().Shows.Count(ctx); err != nil || (*isOnlyIfEmpty && count > 0) {
			return err
		}
		plans, err := readProgrammes(flags.Args(), *startsIn)
		if err != nil {
			return err
		}
		importer := application.ImportProgramme{Work: work, Identifiers: identifiers, Analyzer: voiceanalysis.Analyzer{
			OutputDirectory: filepath.Join(configuration.MediaDirectory, voiceDirectory), PublicPath: voicePublicPath,
		}}
		for _, plan := range plans {
			timeline, err := importer.Execute(ctx, plan)
			if err != nil {
				return err
			}
			printShow(timeline)
		}
		return nil
	case "list-shows":
		timelines, err := work.Read().Shows.ListScheduled(ctx)
		for _, timeline := range timelines {
			printShow(timeline)
		}
		return err
	case "skip-segment":
		return printResult(change.SkipSegment(ctx, *showID))
	case "cancel-show":
		return printResult(change.Cancel(ctx, *showID))
	case "list-reports":
		reports, err := work.Read().Moderation.ListReports(ctx, *showID)
		for _, report := range reports {
			fmt.Printf("%s  guest %s  %s: %q\n", report.CreatedAt.Format(time.RFC3339), report.Message.AuthorID, report.Reason, report.Message.Text)
		}
		return err
	case "mute-guest":
		return application.Moderation{Work: work, Clock: clock}.Mute(ctx, *guestID, time.Duration(*minutes)*time.Minute)
	default:
		return errUsage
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
		plan, err := programmefile.Read(file, filepath.Dir(path))
		_ = file.Close()
		if err == nil {
			_, _, err = programme.Compile(plan, system.Identifiers{}.NewID)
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

// createAdmissionKey never replaces a key that is already there, because that
// would lock out everybody who holds a token signed with it.
func createAdmissionKey(directory string) error {
	if directory == "" {
		return errUsage
	}
	if err := os.MkdirAll(directory, keyDirectoryMode); err != nil {
		return err
	}
	publicKey, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	encodedPrivate, err := x509.MarshalPKCS8PrivateKey(privateKey)
	if err != nil {
		return err
	}
	encodedPublic, err := x509.MarshalPKIXPublicKey(publicKey)
	if err != nil {
		return err
	}
	file, err := os.OpenFile(filepath.Join(directory, privateKeyFile), os.O_WRONLY|os.O_CREATE|os.O_EXCL, privateFileMode)
	if errors.Is(err, os.ErrExist) {
		fmt.Println("the admission key already exists")
		return nil
	}
	if err != nil {
		return err
	}
	if err := errors.Join(pem.Encode(file, &pem.Block{Type: "PRIVATE KEY", Bytes: encodedPrivate}), file.Close()); err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(directory, publicKeyFile), pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: encodedPublic}), publicFileMode)
}
