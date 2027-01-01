package application

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// Whereabouts is a show that has not ended and plays the song.
type Whereabouts struct {
	SongKey string
	ShowID  string
}

// Hearing is a chance to hear a song.
type Hearing struct {
	ShowID    string
	ShowTitle string
	Mode      show.Mode
	At        time.Time // is over while the song is on stage
}

// nextHearings finds, for each song that is still played, where it is heard first.
func nextHearings(ctx context.Context, index SongIndex, shows RevisionReader, songKeys []string, now time.Time) (map[string]*Hearing, error) {
	whereabouts, err := index.ListWhereabouts(ctx, songKeys)
	if err != nil {
		return nil, err
	}
	timelines, next := map[string]show.Timeline{}, map[string]*Hearing{}
	for _, place := range whereabouts {
		timeline, isRead := timelines[place.ShowID]
		if !isRead {
			if timeline, err = shows.Find(ctx, place.ShowID); err != nil {
				return nil, err
			}
			timelines[place.ShowID] = timeline
		}
		at, isPlayed := timeline.NextHearing(place.SongKey, now)
		if best := next[place.SongKey]; isPlayed && (best == nil || at.Before(best.At)) {
			next[place.SongKey] = &Hearing{timeline.ShowID, timeline.Title, timeline.Mode, at}
		}
	}
	return next, nil
}
