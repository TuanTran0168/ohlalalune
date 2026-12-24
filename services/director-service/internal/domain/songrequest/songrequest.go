// Package songrequest decides which requested song is performed.
package songrequest

import (
	"cmp"
	"errors"
	"slices"
	"time"
)

var (
	ErrNotRequestable    = errors.New("this song cannot be requested tonight")
	ErrRequestsClosed    = errors.New("requests are closed for tonight")
	ErrUnknownDedication = errors.New("unknown dedication")
)

// Dedications are chosen from a list instead of typed, so a request slip can
// never carry an insult across the whole room.
var dedications = []string{"", "for_my_love", "for_my_friends", "for_my_parents", "for_someone_far_away", "for_myself"}

func CheckDedication(key string) error {
	if !slices.Contains(dedications, key) {
		return ErrUnknownDedication
	}
	return nil
}

// Tally is how often one song was asked for, and when it was first asked for.
type Tally struct {
	PerformanceID    string
	Count            int
	FirstRequestedAt time.Time
}

// Choose picks the most wanted song; on a tie the one that was asked for first.
func Choose(tallies []Tally, isExcluded func(performanceID string) bool) (performanceID string, chosen bool) {
	candidates := slices.DeleteFunc(slices.Clone(tallies), func(tally Tally) bool {
		return tally.Count <= 0 || isExcluded(tally.PerformanceID)
	})
	if len(candidates) == 0 {
		return "", false
	}
	return slices.MinFunc(candidates, func(left, right Tally) int {
		return cmp.Or(
			cmp.Compare(right.Count, left.Count),
			left.FirstRequestedAt.Compare(right.FirstRequestedAt),
			cmp.Compare(left.PerformanceID, right.PerformanceID),
		)
	}).PerformanceID, true
}
