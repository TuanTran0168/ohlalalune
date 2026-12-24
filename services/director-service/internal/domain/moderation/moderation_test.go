package moderation

import (
	"testing"
	"time"
)

func TestMuteAfterReport(t *testing.T) {
	now := time.Unix(1_000_000, 0)
	if _, muted := (State{}).MuteAfterReport(ReportersToMute-1, now); muted {
		t.Error("too few reporters must not mute anybody")
	}
	muted, changed := (State{}).MuteAfterReport(ReportersToMute, now)
	if !changed || !muted.IsMuted(now.Add(AutomaticMute-time.Second)) || muted.IsMuted(now.Add(AutomaticMute)) {
		t.Errorf("unexpected mute until %v", muted.MutedUntil)
	}
	operator := State{MutedUntil: now.Add(24 * time.Hour)}
	if after, changed := operator.MuteAfterReport(10, now); changed || after.MutedUntil != operator.MutedUntil {
		t.Error("reports must not shorten a mute set by an operator")
	}
}
