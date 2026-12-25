package mail

import (
	"fmt"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// Everything a guest reads in a letter. Like the words of the lounge it is in
// Vietnamese, and like there it stays in one file.
const (
	siteName    = "Ohlalalune"
	codeSubject = "Mã xác nhận hộp thư: %s"
	codeText    = "Gõ mã này vào trang Thông báo để nhận thư nhắc lịch nghe nhạc. Mã dùng được trong %d phút."
	codeFoot    = "Nếu bạn không yêu cầu mã này thì cứ bỏ qua thư. Sẽ không có thư nào nữa."
	offText     = "Không muốn nhận thư nữa"
)

type words struct {
	subject string
	text    string
	action  string
}

var wordsOf = map[notice.Kind]words{
	notice.TicketIssued:     {"Vé của bạn: %s", "Bạn đã có vé đêm “%s”, mở màn %s. Cửa mở sớm hơn một chút để bạn kịp chọn bàn.", "Xem vé"},
	notice.EveningReminder:  {"Sắp mở màn: %s", "Đêm “%s” mở màn %s. Tìm sẵn tai nghe nhé.", "Vào phòng"},
	notice.EveningCancelled: {"Đêm diễn bị hủy: %s", "Rất tiếc, đêm “%s” (%s) không diễn được. Nếu bạn đã mua vé thì điểm hoặc tiền đang được trả lại, bạn không phải làm gì.", "Xem các đêm khác"},
	notice.PlaceFree:        {"Có chỗ trống lại: %s", "Đêm “%s” (%s) vừa có chỗ trống. Ai mua trước thì được, chỗ chưa được giữ cho bạn.", "Mua vé"},
}

var weekdays = [...]string{"Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"}

// localTime names the hour where the guest is, which may be far from the stage.
func localTime(at time.Time, timeZone string) string {
	place, err := time.LoadLocation(timeZone)
	if err != nil {
		place = time.UTC
	}
	local := at.In(place)
	return fmt.Sprintf("lúc %s %s, %s (giờ %s)", local.Format("15:04"), weekdays[local.Weekday()], local.Format("2/1/2006"), place)
}

func (post Post) contentOf(letter application.Letter) (content, bool) {
	chosen, isKnown := wordsOf[letter.Kind]
	if !isKnown {
		return content{}, false
	}
	path := "/shows/" + letter.ShowID
	if letter.Kind == notice.EveningCancelled {
		path = "/"
	}
	return content{
		Subject: fmt.Sprintf(chosen.subject, letter.ShowTitle),
		Text:    fmt.Sprintf(chosen.text, letter.ShowTitle, localTime(letter.StartsAt, letter.TimeZone)),
		Action:  chosen.action, Link: post.Origin + path,
		OffText: offText, OffLink: post.Origin + "/notices/off#" + letter.OffCode,
	}, true
}

func contentOfCode(code string) content {
	return content{
		Subject: fmt.Sprintf(codeSubject, code), Code: code,
		Text: fmt.Sprintf(codeText, int(notice.CodeLifetime.Minutes())), Foot: codeFoot,
	}
}
