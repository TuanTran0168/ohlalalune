// Package guest holds the rules for the anonymous people in the room.
package guest

import (
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const LongestDisplayName = 24

var ErrInvalidDisplayName = errors.New("a display name needs 1 to 24 visible characters")

type Guest struct {
	ID          string
	DisplayName string
	IsInvited   bool
}

// CleanDisplayName removes characters that are invisible or reorder text, which
// could otherwise be used to imitate somebody else at the table.
func CleanDisplayName(raw string) (string, error) {
	if !utf8.ValidString(raw) {
		return "", ErrInvalidDisplayName
	}
	visible := strings.Map(func(character rune) rune {
		switch {
		case unicode.IsSpace(character):
			return ' '
		case !unicode.IsPrint(character):
			return -1
		default:
			return character
		}
	}, raw)
	name := strings.Join(strings.Fields(visible), " ")
	if length := utf8.RuneCountInString(name); length == 0 || length > LongestDisplayName {
		return "", ErrInvalidDisplayName
	}
	return name, nil
}

// ForgetAfter is how long a guest who never returns is remembered.
const ForgetAfter = 365 * 24 * time.Hour

// ChatEligibility decides who may talk. Watching a show never depends on it.
type ChatEligibility interface{ MayTalk(guest Guest) bool }

type (
	NobodyTalks  struct{}
	InvitedTalk  struct{}
	EveryoneTalk struct{}
)

func (NobodyTalks) MayTalk(Guest) bool       { return false }
func (InvitedTalk) MayTalk(guest Guest) bool { return guest.IsInvited }
func (EveryoneTalk) MayTalk(Guest) bool      { return true }
