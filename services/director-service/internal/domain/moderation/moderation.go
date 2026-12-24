// Package moderation holds the rules for reports, blocks and mutes.
package moderation

import (
	"errors"
	"slices"
	"time"
)

const (
	ReportersToMute = 3
	ReportWindow    = 10 * time.Minute
	AutomaticMute   = 15 * time.Minute
	LongestMute     = 7 * 24 * time.Hour
	MaximumBlocks   = 200
)

var (
	ErrUnknownReason  = errors.New("unknown reason for a report")
	ErrOwnMessage     = errors.New("a guest cannot report or block themself")
	ErrTooManyBlocks  = errors.New("too many blocked guests")
	ErrInvalidMinutes = errors.New("a mute lasts between one minute and seven days")
)

var reasons = []string{"insult", "harassment", "spam", "sexual", "other"}

func CheckReason(reason string) error {
	if !slices.Contains(reasons, reason) {
		return ErrUnknownReason
	}
	return nil
}

// State is everything the realtime service must know about one guest.
type State struct {
	GuestID         string
	Revision        int64
	MutedUntil      time.Time
	BlockedGuestIDs []string
}

func (state State) IsMuted(now time.Time) bool { return now.Before(state.MutedUntil) }

// SetBlocked blocks or unblocks somebody, and tells whether that changed anything.
func (state State) SetBlocked(otherID string, isBlocked bool) (changed State, isChanged bool, err error) {
	if otherID == state.GuestID {
		return state, false, ErrOwnMessage
	}
	if slices.Contains(state.BlockedGuestIDs, otherID) == isBlocked {
		return state, false, nil
	}
	if !isBlocked {
		state.BlockedGuestIDs = slices.DeleteFunc(slices.Clone(state.BlockedGuestIDs), func(id string) bool { return id == otherID })
		return state, true, nil
	}
	if len(state.BlockedGuestIDs) >= MaximumBlocks {
		return state, false, ErrTooManyBlocks
	}
	state.BlockedGuestIDs = append(slices.Clone(state.BlockedGuestIDs), otherID)
	return state, true, nil
}

// MuteAfterReport extends a mute, and never shortens one an operator set.
func (state State) MuteAfterReport(recentReporters int, now time.Time) (State, bool) {
	until := now.Add(AutomaticMute)
	if recentReporters < ReportersToMute || !until.After(state.MutedUntil) {
		return state, false
	}
	state.MutedUntil = until
	return state, true
}

func CheckMute(duration time.Duration) error {
	if duration < time.Minute || duration > LongestMute {
		return ErrInvalidMinutes
	}
	return nil
}
