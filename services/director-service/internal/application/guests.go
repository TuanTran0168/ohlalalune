package application

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var (
	// Mobile carriers put many people behind one address, and before a show they
	// all arrive together.
	limitNewGuests  = RateLimit{Action: "new-guest", Count: 120, Per: time.Minute}
	limitRenames    = RateLimit{Action: "rename", Count: 10, Per: time.Minute}
	limitAdmissions = RateLimit{Action: "admission", Count: 20, Per: time.Minute}
)

type GuestSessions struct {
	Work           UnitOfWork
	Identifiers    IdentifierGenerator
	Clock          Clock
	Limiter        RateLimiter
	InvitationCode string
}

// Open gives a newcomer an identity, or updates the one a returning guest has.
// The secret is returned once and only its hash is stored.
func (sessions GuestSessions) Open(ctx context.Context, currentSecret, rawName, invitationCode, networkAddress string) (guest.Guest, string, error) {
	name, err := guest.CleanDisplayName(rawName)
	if err != nil {
		return guest.Guest{}, "", err
	}
	isInvited := sessions.InvitationCode != "" &&
		subtle.ConstantTimeCompare([]byte(invitationCode), []byte(sessions.InvitationCode)) == 1
	existing, err := sessions.Authenticate(ctx, currentSecret)
	if err == nil {
		existing.IsInvited = existing.IsInvited || isInvited
		return existing, currentSecret, sessions.rename(ctx, &existing, name)
	}
	// Only a guest nobody knows is a newcomer. When the database is late, a new
	// identity would cost this one their seat and their ticket stubs.
	if !errors.Is(err, ErrGuestUnknown) {
		return guest.Guest{}, "", err
	}
	if !sessions.Limiter.Allow(ctx, limitNewGuests, networkAddress) {
		return guest.Guest{}, "", ErrRateLimited
	}
	newcomer := guest.Guest{ID: sessions.Identifiers.NewID(), DisplayName: name, IsInvited: isInvited}
	secret := sessions.Identifiers.NewSecret()
	return newcomer, secret, sessions.Work.Direct().Guests.Insert(ctx, newcomer, hashSecret(secret), sessions.Clock.Now())
}

func (sessions GuestSessions) Authenticate(ctx context.Context, secret string) (guest.Guest, error) {
	if secret == "" {
		return guest.Guest{}, ErrGuestUnknown
	}
	return sessions.Work.Direct().Guests.FindByTokenHash(ctx, hashSecret(secret))
}

// rename also refreshes the tables where other people can see the name.
func (sessions GuestSessions) rename(ctx context.Context, existing *guest.Guest, name string) error {
	isRenamed := existing.DisplayName != name
	if isRenamed && !sessions.Limiter.Allow(ctx, limitRenames, existing.ID) {
		return ErrRateLimited
	}
	existing.DisplayName = name
	return sessions.Work.Run(ctx, func(ctx context.Context, stores Stores) error {
		if err := stores.Guests.Update(ctx, *existing, sessions.Clock.Now()); err != nil || !isRenamed {
			return err
		}
		tableIDs, err := stores.Tables.ListSeatedTables(ctx, existing.ID)
		if err != nil {
			return err
		}
		if err := stores.Tables.Lock(ctx, tableIDs...); err != nil {
			return err
		}
		return announceTables(ctx, stores, tableIDs...)
	})
}

func hashSecret(secret string) []byte {
	digest := sha256.Sum256([]byte(secret))
	return digest[:]
}

const (
	admissionAfterShow = time.Hour
	admissionToLoop    = 12 * time.Hour
)

type AdmitGuest struct {
	Work        UnitOfWork
	Shows       ShowReader
	Areas       AreaAllocator
	Door        Door
	Signer      AdmissionSigner
	Eligibility guest.ChatEligibility
	Limiter     RateLimiter
	Clock       Clock
}

func (useCase AdmitGuest) Execute(ctx context.Context, visitor guest.Guest, showID string) (Admission, string, error) {
	if !useCase.Limiter.Allow(ctx, limitAdmissions, visitor.ID) {
		return Admission{}, "", ErrRateLimited
	}
	timeline, err := useCase.Shows.Find(ctx, showID)
	if err != nil {
		return Admission{}, "", err
	}
	now := useCase.Clock.Now()
	// An admission cannot be taken back, so none is given for a show that may
	// still begin to sell tickets.
	if now.Before(timeline.DoorsOpenAt) {
		return Admission{}, "", ErrDoorsClosed
	}
	expiresAt := timeline.EndsAt().Add(admissionAfterShow)
	if timeline.Mode == show.ModeLoop {
		if timeline.IsOver(now) {
			return Admission{}, "", ErrShowOver
		}
		expiresAt = now.Add(admissionToLoop)
	}
	if !now.Before(expiresAt) {
		return Admission{}, "", ErrShowOver
	}
	if err := useCase.Door.Enter(ctx, showID, visitor.ID); err != nil {
		return Admission{}, "", err
	}
	stores := useCase.Work.Direct()
	areaID, err := areaOf(ctx, stores, useCase.Areas, showID, visitor.ID)
	if err != nil {
		return Admission{}, "", err
	}
	if err := stores.Guests.MarkSeen(ctx, visitor.ID, now); err != nil {
		return Admission{}, "", err
	}
	admission := Admission{
		ShowID: showID, GuestID: visitor.ID, DisplayName: visitor.DisplayName, AreaID: areaID,
		CanChat: useCase.Eligibility.MayTalk(visitor), IssuedAt: now, ExpiresAt: expiresAt,
	}
	token, err := useCase.Signer.Sign(admission)
	return admission, token, err
}

// areaOf keeps people who share a table in the same part of the room.
func areaOf(ctx context.Context, stores Stores, areas AreaAllocator, showID, guestID string) (string, error) {
	tableID, err := stores.Tables.SeatedAt(ctx, showID, guestID)
	if err != nil {
		return "", err
	}
	if tableID == "" {
		return areas.Assign(ctx, showID, guestID), nil
	}
	table, err := stores.Tables.Find(ctx, tableID)
	return table.AreaID, err
}
