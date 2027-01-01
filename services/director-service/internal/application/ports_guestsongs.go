package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var (
	ErrUnknownLink      = errors.New("this is not a link to a song that the house knows")
	ErrTrackNotFound    = errors.New("there is no such song, or it is not public")
	ErrProviderSilent   = errors.New("the place this link leads to does not answer")
	ErrNotPlayable      = errors.New("this place does not let a whole room listen together")
	ErrGuestSongsClosed = errors.New("this room takes no requests")
	ErrLinksClosed      = errors.New("this room takes no links")
	ErrGuestHasSong     = errors.New("this guest has a song in the queue already")
	ErrNotYourSong      = errors.New("this song was asked for by somebody else")
	ErrSongNotInTheRoom = errors.New("the room does not know this song")
)

// LinkedTrack is what a provider tells about one of its songs.
type LinkedTrack struct {
	Provider string
	// Source is empty when the provider does not let a room listen together.
	Source show.Source
	Title  string
	Artist string
	// Duration is zero when only the player of the provider knows it.
	Duration time.Duration
}

func (track LinkedTrack) IsPlayable() bool { return track.Source.Kind != "" }

// LinkReader knows the places with music that guests copy links from.
type LinkReader interface {
	// Read must not open the address itself: a stranger wrote it. It returns
	// ErrUnknownLink, ErrTrackNotFound or ErrProviderSilent.
	Read(ctx context.Context, link string) (LinkedTrack, error)
}

// GuestSongOwner says who asked for which song.
type GuestSongOwner struct {
	RequestID string
	ShowID    string
	GuestID   string
}

type GuestSongStore interface {
	Insert(ctx context.Context, owner GuestSongOwner, now time.Time) error
	// ListOwn returns the request identifiers of one guest.
	ListOwn(ctx context.Context, showID, guestID string) ([]string, error)
	Forget(ctx context.Context, before time.Time) error
}

// GuestSongSwitches are turned for each room.
type GuestSongSwitches struct {
	TakesGuestSongs bool
	TakesLinks      bool
}
