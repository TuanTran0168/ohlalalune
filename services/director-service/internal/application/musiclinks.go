package application

import (
	"context"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

var limitStaffLinks = RateLimit{Action: "staff-link", Count: 60, Per: time.Minute, RefusesWhenUnsure: true}

// MusicLinks tells the staff what a link leads to, before they put the song into
// an evening or a room.
type MusicLinks struct {
	Links   LinkReader
	Limiter RateLimiter
}

func (links MusicLinks) LookUp(ctx context.Context, member staff.Member, link string) (LinkedTrack, error) {
	if !links.Limiter.Allow(ctx, limitStaffLinks, member.ID) {
		return LinkedTrack{}, ErrRateLimited
	}
	return links.Links.Read(ctx, link)
}
