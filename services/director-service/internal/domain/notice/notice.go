// Package notice holds the rules for telling a guest something while they are
// not in the room: what there is to tell, on which ways, and to which address.
package notice

import (
	"slices"
	"time"
)

type Kind string

const (
	TicketIssued     Kind = "ticket_issued"
	EveningReminder  Kind = "evening_reminder"
	EveningCancelled Kind = "evening_cancelled"
	PlaceFree        Kind = "place_free"
	FavouriteSong    Kind = "favourite_song"
)

// Channel is a way to reach a guest.
type Channel string

const (
	OnSite Channel = "site"
	ByMail Channel = "mail"
	ByPush Channel = "push"
)

var (
	EveryKind    = []Kind{TicketIssued, EveningReminder, EveningCancelled, PlaceFree, FavouriteSong}
	EveryChannel = []Channel{OnSite, ByMail, ByPush}
)

// Switch turns one kind on one channel on or off.
type Switch struct {
	Kind    Kind
	Channel Channel
}

func (wanted Switch) IsKnown() bool {
	return slices.Contains(EveryKind, wanted.Kind) && slices.Contains(EveryChannel, wanted.Channel)
}

// isOnAtFirst is what holds until the staff changes a switch.
func (wanted Switch) isOnAtFirst() bool {
	switch wanted.Kind {
	case TicketIssued:
		// Whoever buys a ticket sees it on the screen already.
		return wanted.Channel == OnSite
	case FavouriteSong:
		// An address was left for reminders, not for suggestions.
		return wanted.Channel != ByMail
	default:
		return true
	}
}

// Switches are those the staff has changed.
type Switches map[Switch]bool

func (switches Switches) IsOn(wanted Switch) bool {
	if isOn, isChanged := switches[wanted]; isChanged {
		return isOn
	}
	return wanted.isOnAtFirst()
}

// Routes are the ways one notice takes.
type Routes struct{ OnSite, ByMail, ByPush bool }

func (switches Switches) RoutesOf(kind Kind) Routes {
	return Routes{OnSite: switches.IsOn(Switch{kind, OnSite}), ByMail: switches.IsOn(Switch{kind, ByMail}), ByPush: switches.IsOn(Switch{kind, ByPush})}
}

func (routes Routes) IsSilent() bool { return routes == Routes{} }

const (
	// RemindBefore leaves time to eat, and to find the headphones.
	RemindBefore = 2 * time.Hour
	// FavouritesAhead is how early a guest hears of an evening with a song they like.
	FavouritesAhead = 7 * 24 * time.Hour
	// FavouritesPause is how long it stays quiet after such news.
	FavouritesPause = 24 * time.Hour
	// lifetime is for news that does not depend on when the show begins.
	lifetime = 24 * time.Hour
)

// UsefulUntil is when news that could not be sent is not worth sending any more.
func UsefulUntil(kind Kind, startsAt, now time.Time) time.Time {
	if kind == EveningReminder || kind == PlaceFree || kind == FavouriteSong {
		return startsAt
	}
	return now.Add(lifetime)
}

// Wish is what a guest asked to be told about one show.
type Wish string

const (
	WishReminder Wish = "reminder"
	WishPlace    Wish = "place"
)

const (
	// toldPerPlace is more than one, because not everybody who asked still wants to come.
	toldPerPlace = 3
	// PlaceAnswerTime is how long they have before the next ones are told.
	PlaceAnswerTime = 10 * time.Minute
)

// TellAbout returns how many people hear of places that are free again.
func TellAbout(places int) int { return max(places, 0) * toldPerPlace }

const (
	firstRetry   = time.Minute
	longestRetry = time.Hour
)

// RetryAfter grows with every attempt, so that a server that comes back is
// not buried at once.
func RetryAfter(attempts int) time.Duration {
	wait := firstRetry
	for range attempts - 1 {
		if wait *= 2; wait >= longestRetry {
			return longestRetry
		}
	}
	return wait
}
