package seating

import (
	"errors"
	"testing"
)

func TestChooseChair(t *testing.T) {
	table := Table{Seats: []Seat{{ChairNumber: 1, GuestID: "a"}, {ChairNumber: 3, GuestID: "b"}}}
	full := Table{Seats: []Seat{{ChairNumber: 1, GuestID: "a"}, {ChairNumber: 2, GuestID: "b"}, {ChairNumber: 3, GuestID: "c"}, {ChairNumber: 4, GuestID: "d"}}}
	for name, testCase := range map[string]struct {
		table    Table
		wanted   int
		guest    string
		expected int
		err      error
	}{
		"first free chair":       {table, 0, "x", 2, nil},
		"keeps the own chair":    {table, 0, "b", 3, nil},
		"a free chair":           {table, 4, "x", 4, nil},
		"somebody else's chair":  {table, 1, "x", 0, ErrChairTaken},
		"the own chair again":    {table, 1, "a", 1, nil},
		"a chair that is absent": {table, 5, "x", 0, ErrNoSuchChair},
		"a full table":           {full, 0, "x", 0, ErrTableFull},
	} {
		if chair, err := testCase.table.ChooseChair(testCase.wanted, testCase.guest); chair != testCase.expected || !errors.Is(err, testCase.err) {
			t.Errorf("%s: %d, %v", name, chair, err)
		}
	}
}
