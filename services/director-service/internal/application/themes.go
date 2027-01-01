package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
)

// themesReach is how far back old evenings find the look they had.
const themesReach = 365 * 24 * time.Hour

const (
	actionTheme       = "theme_chosen"
	actionThemeSwitch = "theme_switched"
)

var (
	ErrUnknownTheme = errors.New("this theme does not exist")
	ErrThemeIsOff   = errors.New("this theme is turned off")
	// ErrUsualTheme protects the look that everything falls back to.
	ErrUsualTheme = errors.New("the usual theme cannot be turned off")
)

type ThemeReader interface {
	// ReadChanges also gives the last change before that moment, for the house
	// and for every room: it still holds.
	ReadChanges(ctx context.Context, since time.Time) (theme.Changes, error)
}

type ThemeStore interface {
	ThemeReader
	ReadSwitches(ctx context.Context) (theme.Switches, error)
	PutSwitch(ctx context.Context, key theme.Key, isOn bool, now time.Time) error
	// InsertChange answers ErrShowNotFound for a show that does not exist.
	InsertChange(ctx context.Context, change theme.Change, staffID string) error
}

// Themes is asked by everybody who opens a page.
type Themes struct {
	Reader ThemeReader
	Clock  Clock
}

func (themes Themes) List(ctx context.Context) (theme.Changes, error) {
	return themes.Reader.ReadChanges(ctx, themes.Clock.Now().Add(-themesReach))
}

// Wardrobe is what the staff choose from, and what is worn.
type Wardrobe struct {
	Switches theme.Switches
	Changes  theme.Changes
}

func (house House) Wardrobe(ctx context.Context) (Wardrobe, error) {
	stores := house.Work.Direct()
	switches, err := stores.Themes.ReadSwitches(ctx)
	if err != nil {
		return Wardrobe{}, err
	}
	changes, err := stores.Themes.ReadChanges(ctx, house.Clock.Now())
	return Wardrobe{switches, changes}, err
}

// ChooseTheme is for the whole house when showID is empty. A room without a key
// follows the house. It returns when the change happens.
func (house House) ChooseTheme(ctx context.Context, member staff.Member, showID string, key theme.Key) (time.Time, error) {
	followsHouse := key == "" && showID != ""
	if !followsHouse && !key.IsKnown() {
		return time.Time{}, ErrUnknownTheme
	}
	now := house.Clock.Now()
	change := theme.Change{ShowID: showID, Key: key, StartsAt: now.Add(theme.Notice)}
	err := house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		switches, err := stores.Themes.ReadSwitches(ctx)
		if err != nil {
			return err
		}
		if !switches.IsOn(key) {
			return ErrThemeIsOff
		}
		if err := stores.Themes.InsertChange(ctx, change, member.ID); err != nil {
			return err
		}
		return writeDown(ctx, stores, now, member, actionTheme, showID, map[string]any{"themeKey": key})
	})
	return change.StartsAt, err
}

// SwitchTheme takes a theme that is turned off down wherever it is worn.
func (house House) SwitchTheme(ctx context.Context, member staff.Member, key theme.Key, isOn bool) error {
	if !key.IsKnown() {
		return ErrUnknownTheme
	}
	if key == theme.LoungeNight && !isOn {
		return ErrUsualTheme
	}
	now := house.Clock.Now()
	return house.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Themes.PutSwitch(ctx, key, isOn, now); err != nil {
			return err
		}
		if !isOn {
			changes, err := stores.Themes.ReadChanges(ctx, now)
			if err != nil {
				return err
			}
			for _, change := range changes.WithoutTheme(key, now.Add(theme.Notice)) {
				if err := stores.Themes.InsertChange(ctx, change, member.ID); err != nil {
					return err
				}
			}
		}
		return writeDown(ctx, stores, now, member, actionThemeSwitch, string(key), map[string]any{"isOn": isOn})
	})
}
