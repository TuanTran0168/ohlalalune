package housekeeping

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

var now = time.Date(2027, time.January, 1, 12, 0, 0, 0, time.UTC)

func write(t *testing.T, text string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "housekeeping.yaml")
	if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

// recorder is a plugin from outside: this package knows nothing about it.
type recorder struct{ before map[string]time.Time }

func (recorder *recorder) kinds() Kinds {
	recorder.before = map[string]time.Time{}
	return Kinds{"test.note": func(rule Rule) (Work, error) {
		var options struct {
			Label string `yaml:"label"`
		}
		return func(_ context.Context, before time.Time) (int64, error) {
			recorder.before[options.Label] = before
			return 1, nil
		}, rule.Options(&options)
	}}
}

func TestAFileDecidesWhatIsCleanedAndWhen(t *testing.T) {
	var notes recorder
	plan, err := Read(write(t, `
every: 15m
rules:
  - { name: Letters, uses: test.note, older_than: 30d, with: { label: letters } }
  - { name: Seats, uses: test.note, older_than: 12h, with: { label: seats } }
  - { name: Off, uses: test.note, is_on: false, older_than: 1h, with: { label: off } }
`), notes.kinds())
	if err != nil || plan.Every != 15*time.Minute || plan.TimeLimit != 10*time.Minute || len(plan.Chores) != 2 {
		t.Fatalf("%+v, %v", plan, err)
	}
	for _, chore := range plan.Chores {
		if _, err := chore.Do(t.Context(), now); err != nil {
			t.Fatal(err)
		}
	}
	if !notes.before["letters"].Equal(now.AddDate(0, 0, -30)) || !notes.before["seats"].Equal(now.Add(-12*time.Hour)) {
		t.Errorf("%v", notes.before)
	}
}

func TestOneSwitchTurnsEverythingOff(t *testing.T) {
	plan, err := Read(write(t, "is_on: false\nrules:\n  - { name: Letters, uses: test.note, older_than: 1d }\n"), new(recorder).kinds())
	if err != nil || len(plan.Chores) != 0 {
		t.Errorf("%+v, %v", plan, err)
	}
}

func TestEveryMistakeIsReportedTogether(t *testing.T) {
	nothing := func(context.Context, time.Time) (int64, error) { return 0, nil }
	kinds := Join(new(recorder).kinds(), Kinds{"test.plain": Plain(nothing), "test.aged": Aged(nothing)})
	_, err := Read(write(t, `
rules:
  - { name: Unknown, uses: test.burn }
  - { name: Misspelled, uses: test.note, is_on: false, with: { lable: letters } }
  - { name: Plain, uses: test.plain, with: { label: letters } }
  - { name: Plain, uses: test.plain }
  - { uses: test.plain }
  - { name: Ageless, uses: test.aged }
  - { name: Needless, uses: test.plain, older_than: 1d }
`), kinds)
	if err == nil {
		t.Fatal("it was accepted")
	}
	for _, expected := range []string{"test.burn", "test.aged, test.note, test.plain", "lable", "rule 3", "another rule has this name", "it has no name", "`older_than` is missing", "means nothing here"} {
		if !strings.Contains(err.Error(), expected) {
			t.Errorf("%q is not in: %v", expected, err)
		}
	}
	for _, text := range []string{"every: soon", "every: -1h", "rules: [{ name: A, older_than: 3 }]", "ruels: []"} {
		if _, err := Read(write(t, text), kinds); err == nil {
			t.Errorf("%q was accepted", text)
		}
	}
}

// notebook is a log that may be read while the worker writes.
type notebook struct {
	mutex sync.Mutex
	text  bytes.Buffer
}

func (notebook *notebook) Write(line []byte) (int, error) {
	notebook.mutex.Lock()
	defer notebook.mutex.Unlock()
	return notebook.text.Write(line)
}

func (notebook *notebook) String() string {
	notebook.mutex.Lock()
	defer notebook.mutex.Unlock()
	return notebook.text.String()
}

func TestTheWorkerFollowsTheFile(t *testing.T) {
	path := write(t, "every: 1h\nrules:\n  - { name: Count, uses: test.count }\n")
	synctest.Test(t, func(t *testing.T) {
		var (
			rounds atomic.Int64
			log    notebook
		)
		worker := Worker{Path: path, Logger: slog.New(slog.NewTextHandler(&log, nil)), Kinds: Kinds{
			"test.count": Plain(func(context.Context, time.Time) (int64, error) { return rounds.Add(1), nil }),
			"test.fail":  Plain(func(context.Context, time.Time) (int64, error) { return 0, errors.New("no luck") }),
		}}
		ctx, cancel := context.WithCancel(t.Context())
		ended := make(chan error, 1)
		go func() { ended <- worker.Run(ctx) }()
		wait := func(duration time.Duration, expected int64) {
			t.Helper()
			time.Sleep(duration)
			synctest.Wait()
			if rounds.Load() != expected {
				t.Fatalf("%d rounds instead of %d", rounds.Load(), expected)
			}
		}
		change := func(text string, at time.Time) {
			t.Helper()
			if err := errors.Join(os.WriteFile(path, []byte(text), 0o600), os.Chtimes(path, at, at)); err != nil {
				t.Fatal(err)
			}
		}
		wait(time.Second, 1)
		wait(30*time.Minute, 1)
		wait(31*time.Minute, 2)

		change("rules: [{ name: Broken, uses: test.nothing }]", now)
		wait(2*time.Minute, 2)
		if !strings.Contains(log.String(), "until the rules are corrected") {
			t.Errorf("nobody was told: %s", log.String())
		}
		change("rules: [{ name: Fails, uses: test.fail }, { name: Count, uses: test.count }]", now.Add(time.Hour))
		wait(2*time.Minute, 3)
		if !strings.Contains(log.String(), "no luck") {
			t.Errorf("the failure is not in the log: %s", log.String())
		}
		cancel()
		if err := <-ended; err != nil {
			t.Error(err)
		}
	})
}
