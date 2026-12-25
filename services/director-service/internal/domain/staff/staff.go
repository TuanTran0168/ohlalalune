// Package staff says who behind the scenes may do what.
package staff

import (
	"errors"
	"regexp"
	"slices"
	"time"
)

type Role string

const (
	RoleManager Role = "manager"
	RoleUsher   Role = "usher"
)

type Permission string

const (
	ViewHouse        Permission = "view_house"
	ScheduleShows    Permission = "schedule_shows"
	SellTickets      Permission = "sell_tickets"
	CancelShows      Permission = "cancel_shows"
	CreateVouchers   Permission = "create_vouchers"
	ManageRecordings Permission = "manage_recordings"
	RepayTickets     Permission = "repay_tickets"
	SwitchNotices    Permission = "switch_notices"
	DecorateHouse    Permission = "decorate_house"
)

var permissions = map[Role][]Permission{
	RoleManager: {ViewHouse, ScheduleShows, SellTickets, CancelShows, CreateVouchers, ManageRecordings, RepayTickets, SwitchNotices, DecorateHouse},
	RoleUsher:   {ViewHouse},
}

// SessionLifetime is one working day.
const SessionLifetime = 12 * time.Hour

var (
	ErrInvalidUsername = errors.New("a user name has 3 to 32 small letters, digits, dots or dashes")
	ErrUnknownRole     = errors.New("the role is not one of manager, usher")
)

type Member struct {
	ID       string
	Username string
	Role     Role
}

func (member Member) May(permission Permission) bool {
	return slices.Contains(permissions[member.Role], permission)
}

func (member Member) Permissions() []Permission { return slices.Clone(permissions[member.Role]) }

var usernamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{2,31}$`)

func (member Member) Check() error {
	if !usernamePattern.MatchString(member.Username) {
		return ErrInvalidUsername
	}
	if _, exists := permissions[member.Role]; !exists {
		return ErrUnknownRole
	}
	return nil
}
