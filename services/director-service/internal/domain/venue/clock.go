// Package venue knows where the lounge is.
package venue

import "time"

// Clock is the time zone of the lounge. Vietnam has no summer time.
var Clock = time.FixedZone("Asia/Ho_Chi_Minh", int((7 * time.Hour).Seconds()))
