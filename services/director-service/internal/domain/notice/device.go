package notice

import "errors"

var (
	ErrInvalidDevice = errors.New("this browser cannot be told anything")
	ErrNoDevice      = errors.New("the push service does not know this browser any more")
)

const (
	// DevicesPerGuest is more than anybody carries, and keeps one guest from
	// filling the queue of all others.
	DevicesPerGuest = 10
	longestEndpoint = 1024
)

// Device is a browser that wants to be told. The endpoint is given by the
// browser: whoever knows it can disturb the guest, and it may point anywhere.
type Device struct {
	ID        string
	GuestID   string
	Endpoint  string
	PublicKey string // of the browser, so that only it can read what is sent
	Secret    string
	TimeZone  string
}

// Check looks at what can be known without any push service.
func (device Device) Check() error {
	if device.Endpoint == "" || len(device.Endpoint) > longestEndpoint {
		return ErrInvalidDevice
	}
	if !timeZonePattern.MatchString(device.TimeZone) {
		return ErrUnknownTimeZone
	}
	return nil
}
