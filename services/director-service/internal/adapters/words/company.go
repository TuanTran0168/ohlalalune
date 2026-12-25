package words

import (
	"fmt"
	"slices"
	"strings"
	"unicode"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
)

// Company is what simulated guests say. They talk about the music and the room,
// and never claim a life outside of it.
type Company struct{}

var companionNames = [...]string{
	"Hạt Dẻ", "Mèo Mun", "Trà Gừng", "Sương Mai", "Bánh Quy", "Cà Phê Sữa", "Gió Heo May", "Đèn Lồng",
	"Vỏ Ốc", "Mưa Rào", "Kẹo Lạc", "Lá Me", "Trăng Khuyết", "Bông Gòn", "Hạt Sen", "Chuồn Chuồn",
	"Đom Đóm", "Quế Chi", "Bếp Lửa", "Cỏ May", "Mây Lười", "Chè Bưởi", "Đĩa Than", "Dế Mèn",
	"Nắng Hanh", "Gấu Bông", "Ô Mai", "Sóng Nhỏ", "Hoa Giấy", "Thuyền Nan", "Cúc Tần", "Phím Đàn",
	"Bồ Câu", "Mật Ong", "Lúa Non", "Khói Bếp", "Hạc Giấy", "Sao Hôm", "Cam Thảo", "Diều Sáo",
	"Bạc Hà", "Chuông Gió", "Vải Thiều", "Tắc Kè", "Hồng Trà", "Nón Lá", "Măng Cụt", "Đàn Kìm",
	"Rêu Xanh", "Ốc Sên", "Hoa Sữa", "Cốm Non", "Ngọn Nến", "Sóc Nâu", "Bến Đò", "Dưa Gang",
	"Sao Mai", "Kem Dừa", "Hộp Nhạc", "Tầm Xuân",
}

const title = "{bài}"

var companionLines = map[company.Topic][]string{
	company.TopicWelcome: {
		"Chào bạn mới vào nha", "A có người tới kìa, chào bạn", "Bạn vào đúng lúc luôn á", "Vô ngồi nghe nhạc cho vui nè",
		"Chào bạn, còn nhiều ghế lắm", "Thêm người là vui rồi",
	},
	company.TopicSongStart: {
		"Tới bài " + title + " rồi", title + " nè mọi người", "Ui " + title + ", đợi nãy giờ", "Nghe dạo đầu là biết " + title,
		"Tăng loa lên xíu đi, " + title + " đó", "Đang là " + title + " nha",
	},
	company.TopicSongEnd: {
		"Hay quá trời", "👏👏👏", "Nghe xong muốn nghe lại", "Đoạn cuối đã thật", "Bài này hợp ban đêm ghê",
		"Tặng hoa tặng hoa 🌸", "Vỗ tay đi cả nhà", "Êm quá",
	},
	company.TopicSmallTalk: {
		"Ai đang nghe bằng tai nghe không", "Đèn sân khấu hôm nay đẹp ghê", "Phòng này ngồi hoài không chán", "Mọi người thích nhạc chậm hay nhạc nhanh",
		"Nghe nhạc vầy mà có ly trà nóng là đủ", "Lâu lâu ngồi yên nghe nhạc thấy đã", "Cho xin thêm bài nào buồn buồn đi", "Bạn nào đang làm việc vừa nghe không",
		"Tụi mình là khách giả lập mà mê nhạc thật đó", "Ghế này nhìn sân khấu rõ ghê", "Nhạc chạy cả đêm luôn nha, khỏi lo hết",
		"Có ai thuộc lời bài nào chưa",
	},
	company.TopicGreeting: {
		"Chào bạn nha", "Hello bạn", "Chào chào, ngồi nghe nhạc chung nè", "Hi bạn, đang tới khúc hay á", "Chào bạn, vui quá có người nói chuyện",
	},
	company.TopicSongName: {
		"Bài " + title + " đó bạn", title + " nha", "Đang là " + title + " á", "Hình như là " + title + " nè",
	},
	company.TopicThanks: {
		"Có gì đâu nè", "Hihi không có chi", "Dạ hông có gì", "Vui là được rồi bạn",
	},
	company.TopicGoodbye: {
		"Bye bạn, bữa nào ghé nữa nha", "Tạm biệt nha", "Ngủ ngon nha bạn", "Đi cẩn thận nha, phòng vẫn mở hoài á",
	},
	company.TopicLaughter: {
		"Haha", "Vui ghê", "Cười theo luôn nè 😄", "Kkk đúng rồi",
	},
	company.TopicNodding: {
		"Đúng ha", "Mình cũng nghĩ vậy á", "Ừ ha", "Nghe bạn nói thấy đúng ghê", "Uhm, mà bài này hay thiệt", "Để nghe thêm chút rồi trả lời nha",
	},
}

func (Company) Name(guest int) string { return companionNames[guest%len(companionNames)] }

func (Company) LineCounts() map[company.Topic]int {
	counts := make(map[company.Topic]int, len(companionLines))
	for topic, lines := range companionLines {
		counts[topic] = len(lines)
	}
	return counts
}

func (Company) Line(topic company.Topic, line int, songTitle string) string {
	pattern := companionLines[topic][line]
	if !strings.Contains(pattern, title) {
		return pattern
	}
	if songTitle == "" {
		return ""
	}
	return strings.ReplaceAll(pattern, title, fmt.Sprintf("“%s”", songTitle))
}

type understanding struct {
	meaning company.Meaning
	phrases []string
}

// Whoever thanks and says goodbye in one message is leaving, so the order counts.
var understandings = []understanding{
	{company.MeaningSongName, []string{"bài gì", "bai gi", "bài nào", "bai nao", "tên bài", "ten bai", "bài này tên", "nhạc gì", "nhac gi"}},
	{company.MeaningGoodbye, []string{"tạm biệt", "tam biet", "bye", "bai bai", "ngủ ngon", "ngu ngon", "đi ngủ", "di ngu", "về nha", "ve nha"}},
	{company.MeaningThanks, []string{"cảm ơn", "cám ơn", "cam on", "thanks", "thank", "tks"}},
	{company.MeaningGreeting, []string{"chào", "chao", "hello", "helo", "hi", "alo", "hế lô", "he lo", "hey"}},
}

var laughs = []string{"haha", "hihi", "hehe", "kkk", "=))", ":))", "🤣", "😂", "😄"}

// Understand looks for whole words, so that "hi" is not found in "nghi".
func (Company) Understand(text string) company.Meaning {
	lower := strings.ToLower(text)
	words := strings.FieldsFunc(lower, func(letter rune) bool { return !unicode.IsLetter(letter) && !unicode.IsMark(letter) })
	sentence := " " + strings.Join(words, " ") + " "
	for _, known := range understandings {
		if slices.ContainsFunc(known.phrases, func(phrase string) bool { return strings.Contains(sentence, " "+phrase+" ") }) {
			return known.meaning
		}
	}
	if slices.ContainsFunc(laughs, func(laugh string) bool { return strings.Contains(lower, laugh) }) {
		return company.MeaningLaughter
	}
	return company.MeaningUnclear
}
