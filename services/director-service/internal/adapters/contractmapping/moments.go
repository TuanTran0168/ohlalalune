package contractmapping

import (
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

func Pulse(moment application.Moment) contracts.RoomPulse {
	return contracts.RoomPulse{
		AudienceCount: moment.AudienceCount,
		Gestures:      mapValues(moment.Gestures, func(level application.GestureLevel) contracts.GestureLevel { return contracts.GestureLevel(level) }),
	}
}

func ToMoment(showID string, at time.Time, pulse contracts.RoomPulse) application.Moment {
	return application.Moment{
		ShowID: showID, At: at.UTC(), AudienceCount: pulse.AudienceCount,
		Gestures: mapValues(pulse.Gestures, func(level contracts.GestureLevel) application.GestureLevel { return application.GestureLevel(level) }),
	}
}
