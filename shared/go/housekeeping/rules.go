// Package housekeeping removes what a service no longer needs, as a file tells it
// to. What is removed, when and how is written there; this package only knows how
// to read the file, when to act, and whom to ask. A way of cleaning is a Kind, and
// a program brings as many of them as it likes.
package housekeeping

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"maps"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Work cleans once. It gets the moment before which things are old, and says how
// many things it changed. Several instances may do the same work at the same time.
type Work func(ctx context.Context, before time.Time) (changed int64, err error)

// Kind makes work from a rule. It refuses a rule that it cannot follow.
type Kind func(rule Rule) (Work, error)

// Kinds are found by the word after `uses`.
type Kinds map[string]Kind

// Join puts the kinds of several packages together.
func Join(groups ...Kinds) Kinds {
	all := Kinds{}
	for _, group := range groups {
		maps.Copy(all, group)
	}
	return all
}

// Aged is a kind without options of its own, for work that needs an age.
func Aged(work Work) Kind {
	return func(rule Rule) (Work, error) { return work, errors.Join(rule.NeedsAge(), rule.Options(&struct{}{})) }
}

// Plain is a kind without options of its own, for work that finds out by itself
// what there is to do.
func Plain(work Work) Kind {
	return func(rule Rule) (Work, error) {
		if rule.OlderThan != 0 {
			return nil, errors.New("`older_than` means nothing here")
		}
		return work, rule.Options(&struct{}{})
	}
}

// Rule is one entry of the file.
type Rule struct {
	Name      string    `yaml:"name"`
	Uses      string    `yaml:"uses"`
	IsOn      *bool     `yaml:"is_on"`
	OlderThan Age       `yaml:"older_than"`
	With      yaml.Node `yaml:"with"`
}

// NeedsAge refuses a rule without an age: everything would be too old.
func (rule Rule) NeedsAge() error {
	if rule.OlderThan <= 0 {
		return errors.New("`older_than` is missing")
	}
	return nil
}

// Options reads what stands under `with`. A word the kind does not know is an
// error: a misspelled condition would remove more than anybody wanted.
func (rule Rule) Options(target any) error {
	if rule.With.IsZero() {
		return nil
	}
	text, err := yaml.Marshal(&rule.With)
	if err != nil {
		return err
	}
	return decode(text, target)
}

// Age is a duration that may be counted in days: `30d`, `12h`.
type Age time.Duration

const day = 24 * time.Hour

func (age *Age) UnmarshalYAML(node *yaml.Node) error {
	if days, isInDays := strings.CutSuffix(node.Value, "d"); isInDays {
		number, err := strconv.ParseUint(days, 10, 16)
		*age = Age(time.Duration(number) * day)
		return wrongAge(node, err)
	}
	duration, err := time.ParseDuration(node.Value)
	if err == nil && duration <= 0 {
		err = errors.New("it has to be positive")
	}
	*age = Age(duration)
	return wrongAge(node, err)
}

func wrongAge(node *yaml.Node, err error) error {
	if err == nil {
		return nil
	}
	return fmt.Errorf("line %d: %q is not an age like 30d or 12h: %w", node.Line, node.Value, err)
}

type file struct {
	IsOn      *bool  `yaml:"is_on"`
	Every     Age    `yaml:"every"`
	TimeLimit Age    `yaml:"time_limit"`
	Rules     []Rule `yaml:"rules"`
}

const (
	defaultEvery     = Age(time.Hour)
	defaultTimeLimit = Age(10 * time.Minute)
)

// Plan is a file that was understood.
type Plan struct {
	Every     time.Duration
	TimeLimit time.Duration
	// Chores are those that are switched on.
	Chores []Chore
}

type Chore struct {
	Name      string
	olderThan time.Duration
	work      Work
}

// Do cleans as if it were the given moment.
func (chore Chore) Do(ctx context.Context, now time.Time) (int64, error) {
	return chore.work(ctx, now.Add(-chore.olderThan))
}

// Read reports every mistake in the file at once, those in rules that are switched
// off included.
func Read(path string, kinds Kinds) (Plan, error) {
	text, err := os.ReadFile(path)
	if err != nil {
		return Plan{}, err
	}
	written := file{Every: defaultEvery, TimeLimit: defaultTimeLimit}
	if err := decode(text, &written); err != nil {
		return Plan{}, fmt.Errorf("%s: %w", path, err)
	}
	plan := Plan{Every: time.Duration(written.Every), TimeLimit: time.Duration(written.TimeLimit)}
	var problems []error
	names := map[string]bool{}
	for index, rule := range written.Rules {
		work, err := understand(rule, kinds)
		if names[rule.Name] {
			err = errors.Join(err, errors.New("another rule has this name"))
		}
		names[rule.Name] = true
		if err != nil {
			problems = append(problems, fmt.Errorf("%s: rule %d, %q: %w", path, index+1, rule.Name, err))
			continue
		}
		if isOn(written.IsOn) && isOn(rule.IsOn) {
			plan.Chores = append(plan.Chores, Chore{Name: rule.Name, olderThan: time.Duration(rule.OlderThan), work: work})
		}
	}
	return plan, errors.Join(problems...)
}

func understand(rule Rule, kinds Kinds) (Work, error) {
	if rule.Name == "" {
		return nil, errors.New("it has no name")
	}
	kind, isKnown := kinds[rule.Uses]
	if !isKnown {
		return nil, fmt.Errorf("nothing here is called %q, only %s", rule.Uses, strings.Join(slices.Sorted(maps.Keys(kinds)), ", "))
	}
	return kind(rule)
}

// isOn treats a switch that was left out as one that is on.
func isOn(value *bool) bool { return value == nil || *value }

func decode(text []byte, target any) error {
	decoder := yaml.NewDecoder(bytes.NewReader(text))
	decoder.KnownFields(true)
	return decoder.Decode(target)
}
