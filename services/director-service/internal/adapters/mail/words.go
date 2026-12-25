package mail

import (
	"fmt"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/words"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// What only a letter says. News is in the package words.
const (
	siteName    = words.SiteName
	codeSubject = "Mã xác nhận hộp thư: %s"
	codeText    = "Gõ mã này vào trang Thông báo để nhận thư nhắc lịch nghe nhạc. Mã dùng được trong %d phút."
	codeFoot    = "Nếu bạn không yêu cầu mã này thì cứ bỏ qua thư. Sẽ không có thư nào nữa."
	offText     = "Không muốn nhận thư nữa"
)

func (post Post) contentOf(letter application.Letter) (content, bool) {
	news, isKnown := words.About(letter.Kind, letter.ShowID, letter.ShowTitle, words.HourWithPlace(letter.StartsAt, letter.TimeZone), letter.Subject)
	if !isKnown {
		return content{}, false
	}
	return content{
		Subject: news.Title, Text: news.Text, Action: news.Action, Link: post.Origin + news.Path,
		OffText: offText, OffLink: post.Origin + "/notices/off#" + letter.OffCode,
	}, true
}

func contentOfCode(code string) content {
	return content{
		Subject: fmt.Sprintf(codeSubject, code), Code: code,
		Text: fmt.Sprintf(codeText, int(notice.CodeLifetime.Minutes())), Foot: codeFoot,
	}
}
