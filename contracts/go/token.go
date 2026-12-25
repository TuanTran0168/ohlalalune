package contracts

const AdmissionAudience = "ohlalalune-realtime"

// AdmissionClaims is the payload of the EdDSA token that opens a WebSocket.
type AdmissionClaims struct {
	Audience    string `json:"aud"`
	GuestID     string `json:"sub"`
	IssuedAt    int64  `json:"iat"`
	ExpiresAt   int64  `json:"exp"`
	ShowID      string `json:"showId"`
	DisplayName string `json:"displayName"`
	AreaID      string `json:"areaId"`
	CanChat     bool   `json:"canChat"`
	// IsCompanion marks a simulated guest.
	IsCompanion bool `json:"isCompanion,omitempty"`
}

// VoiceTrack is how loud a licensed recording is over time, from 0 to 100.
type VoiceTrack struct {
	FrameMilliseconds int   `json:"frameMilliseconds"`
	Levels            []int `json:"levels"`
}
