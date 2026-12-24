// Package seating holds the rules for tables and chairs.
package seating

import (
	"errors"
	"slices"
)

const ChairsPerTable = 4

type Position string

const (
	PositionNearStage  Position = "near_stage"
	PositionMiddle     Position = "middle"
	PositionBarCounter Position = "bar_counter"
)

var (
	ErrUnknownPosition = errors.New("unknown table position")
	ErrNoSuchChair     = errors.New("there is no such chair")
	ErrChairTaken      = errors.New("the chair is taken")
	ErrTableFull       = errors.New("the table is full")
)

type Table struct {
	ID         string
	ShowID     string
	Revision   int64
	Number     int
	Position   Position
	AreaID     string
	InviteCode string
	Seats      []Seat
}

type Seat struct {
	ChairNumber int
	GuestID     string
	DisplayName string
}

func ParsePosition(text string) (Position, error) {
	position := Position(text)
	if !slices.Contains([]Position{PositionNearStage, PositionMiddle, PositionBarCounter}, position) {
		return "", ErrUnknownPosition
	}
	return position, nil
}

// ChooseChair checks a wanted chair, or finds the first free one for 0. Being
// free here is only a first look: the database has the final say.
func (table Table) ChooseChair(wanted int, guestID string) (int, error) {
	if wanted < 0 || wanted > ChairsPerTable {
		return 0, ErrNoSuchChair
	}
	if wanted > 0 {
		if holder := table.holderOf(wanted); holder != "" && holder != guestID {
			return 0, ErrChairTaken
		}
		return wanted, nil
	}
	if own := table.ChairOf(guestID); own > 0 {
		return own, nil
	}
	for chair := 1; chair <= ChairsPerTable; chair++ {
		if table.holderOf(chair) == "" {
			return chair, nil
		}
	}
	return 0, ErrTableFull
}

func (table Table) ChairOf(guestID string) int {
	for _, seat := range table.Seats {
		if seat.GuestID == guestID {
			return seat.ChairNumber
		}
	}
	return 0
}

func (table Table) holderOf(chair int) string {
	for _, seat := range table.Seats {
		if seat.ChairNumber == chair {
			return seat.GuestID
		}
	}
	return ""
}
