// Package words is everything a guest reads outside the lounge, in letters and
// on the screen of a phone. Like the words of the lounge it is in Vietnamese,
// and like there it stays in one place.
package words

import (
	"fmt"
	"time"
	_ "time/tzdata" // the image of the service has no list of time zones

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

const (
	SiteName      = "Ohlalalune"
	GreetingTitle = "Đã bật thông báo"
	GreetingText  = "Sắp tới giờ diễn, có chỗ trống, có bài bạn thích hay đêm diễn bị hủy, máy này sẽ báo bạn."
)

// News is one notice in words.
type News struct {
	Title  string
	Text   string
	Action string
	// Path is where the guest can do something about it.
	Path string
}

type pattern struct {
	title  string
	text   string
	action string
}

// In each: the show, the hour and the song.
var patterns = map[notice.Kind]pattern{
	notice.TicketIssued:     {"Vé của bạn: %[1]s", "Bạn đã có vé “%[1]s”, mở màn %[2]s. Cửa mở sớm hơn một chút để bạn kịp chọn bàn.", "Xem vé"},
	notice.EveningReminder:  {"Sắp mở màn: %[1]s", "“%[1]s” mở màn %[2]s. Tìm sẵn tai nghe nhé.", "Vào phòng"},
	notice.EveningCancelled: {"Đêm diễn bị hủy: %[1]s", "Rất tiếc, “%[1]s” (%[2]s) không diễn được. Nếu bạn đã mua vé thì điểm hoặc tiền đang được trả lại, bạn không phải làm gì.", "Xem các đêm khác"},
	notice.PlaceFree:        {"Có chỗ trống lại: %[1]s", "“%[1]s” (%[2]s) vừa có chỗ trống. Ai mua trước thì được, chỗ chưa được giữ cho bạn.", "Mua vé"},
	notice.FavouriteSong:    {"Có bài bạn thích: %[3]s", "“%[1]s” mở màn %[2]s, và có bài “%[3]s”.", "Xem đêm diễn"},
}

// About returns false for a kind nobody wrote words for. The hour comes from
// Hour, because letters and phones name it differently.
func About(kind notice.Kind, showID, showTitle, hour, song string) (News, bool) {
	chosen, isKnown := patterns[kind]
	if !isKnown {
		return News{}, false
	}
	path := "/shows/" + showID
	if kind == notice.EveningCancelled {
		path = "/"
	}
	return News{Title: fmt.Sprintf(chosen.title, showTitle, hour, song), Text: fmt.Sprintf(chosen.text, showTitle, hour, song), Action: chosen.action, Path: path}, true
}

var weekdays = [...]string{"Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"}

// Hour names the hour where the guest is, which may be far from the stage.
func Hour(at time.Time, timeZone string) string {
	local := at.In(placeOf(timeZone))
	return fmt.Sprintf("lúc %s %s, %s", local.Format("15:04"), weekdays[local.Weekday()], local.Format("2/1/2006"))
}

// HourWithPlace is for what may be read on another device in another country.
func HourWithPlace(at time.Time, timeZone string) string {
	return fmt.Sprintf("%s (giờ %s)", Hour(at, timeZone), placeOf(timeZone))
}

func placeOf(timeZone string) *time.Location {
	place, err := time.LoadLocation(timeZone)
	if err != nil {
		return time.UTC
	}
	return place
}
