package words

import "github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"

// partner stands for the name of the guest who is spoken to.
const partner = "{bạn}"

type turn struct {
	voice company.Voice
	line  string
}

// exchanges are written for voices, not for names: any two guests with the
// right voices can play them. As with companionLines, they have to fit every song.
var exchanges = [...][]turn{
	// The first three guests are warm, quiet and curious, so a small room has these.
	{
		{company.VoiceWarm, partner + " ơi, ngồi đó có lạnh không?"},
		{company.VoiceQuiet, "Không. Êm."},
		{company.VoiceWarm, "Vậy ngồi yên đó nha, mình không làm phiền nữa"},
		{company.VoiceQuiet, "Phiền gì đâu."},
	},
	{
		{company.VoiceCurious, partner + ", sao nãy giờ im re vậy?"},
		{company.VoiceQuiet, "Đang nghe."},
		{company.VoiceCurious, "Nghe tới đâu rồi?"},
		{company.VoiceQuiet, "Tới đây."},
	},
	{
		{company.VoiceCurious, partner + " ơi, làm sao để người mới vào thấy thoải mái ta?"},
		{company.VoiceWarm, "Chào một câu, rồi để họ nghe nhạc thôi"},
		{company.VoiceCurious, "Không cần hỏi thăm gì hết hả?"},
		{company.VoiceWarm, "Hỏi chứ, mà hỏi ít thôi, đừng như bạn 😄"},
	},
	{
		{company.VoiceQuiet, partner + "."},
		{company.VoiceWarm, "Ơi, mình nghe nè"},
		{company.VoiceQuiet, "Không có gì. Nhạc hay."},
	},
	{
		{company.VoiceWarm, partner + " nay ít hỏi vậy, mệt hả?"},
		{company.VoiceCurious, "Đâu có, đang để dành câu hỏi. Mà sao biết hay vậy?"},
		{company.VoiceWarm, "Vừa hỏi một câu rồi đó"},
	},
	{
		{company.VoiceCurious, "Nếu được chọn một chữ để tả phòng này, " + partner + " chọn chữ gì?"},
		{company.VoiceQuiet, "Yên."},
		{company.VoiceCurious, "Sao không chọn chữ dài hơn?"},
		{company.VoiceQuiet, "Yên ắng."},
	},

	{
		{company.VoiceLively, partner + " ơi vỗ tay lớn lên coi!!"},
		{company.VoiceWarm, "Từ từ, người ta đang nghe nhạc mà"},
		{company.VoiceLively, "Vậy vỗ nhỏ mà nhanh nha 👏"},
	},
	{
		{company.VoiceWarm, partner + " nhìn sân khấu gì mà say sưa vậy?"},
		{company.VoiceDreamy, "Mình đang đếm mấy hạt bụi bay trong đèn"},
		{company.VoiceWarm, "Rồi đếm được bao nhiêu?"},
		{company.VoiceDreamy, "Tới nốt cao là quên hết, đếm lại từ đầu"},
	},
	{
		{company.VoiceWarm, partner + " thấy âm thanh phòng này được không?"},
		{company.VoiceKeenEar, "Được lắm, ngồi giữa phòng nghe đều hai bên"},
		{company.VoiceWarm, "Vậy để mời khách mới ngồi chỗ đó"},
	},
	{
		{company.VoiceJoker, partner + ", cho mình xin ly nước"},
		{company.VoiceWarm, "Mình giả lập mà, đâu có uống được"},
		{company.VoiceJoker, "Biết chứ, cầm cho có dáng thôi"},
	},
	{
		{company.VoiceNostalgic, partner + " nè, tui thấy phòng trà là phải có người mời ngồi như vầy"},
		{company.VoiceWarm, "Dạ, mời ngồi thêm bài nữa nha"},
		{company.VoiceNostalgic, "Bài nữa thôi nghen. Câu này tui nói hoài"},
	},
	{
		{company.VoiceLively, partner + " bật đèn lên với mình đi ✨"},
		{company.VoiceQuiet, "Lười."},
		{company.VoiceLively, "Một xíu thôi mà!!"},
		{company.VoiceQuiet, "Ừ thì một xíu."},
	},
	{
		{company.VoiceDreamy, partner + " có thấy im lặng cũng có màu không?"},
		{company.VoiceQuiet, "Màu gì."},
		{company.VoiceDreamy, "Màu đèn lúc sắp tắt"},
		{company.VoiceQuiet, "Ừ. Đẹp."},
	},
	{
		{company.VoiceKeenEar, "Khoảng lặng vừa rồi đúng chỗ ghê, " + partner + " nghe không?"},
		{company.VoiceQuiet, "Nghe. Thích nhất khúc đó."},
		{company.VoiceKeenEar, "Biết ngay là bạn thích khúc không có tiếng"},
	},
	{
		{company.VoiceJoker, "Đố " + partner + " nói được câu nào dài hơn ba chữ"},
		{company.VoiceQuiet, "Không thích đố."},
		{company.VoiceJoker, "Bốn chữ rồi đó, mình thua"},
	},
	{
		{company.VoiceNostalgic, partner + " ít nói giống mấy ông bạn già trong truyện quá"},
		{company.VoiceQuiet, "Khen hay chê."},
		{company.VoiceNostalgic, "Khen chớ. Ngồi chung mà không cần nói là quý"},
	},
	{
		{company.VoiceLively, partner + " đang mơ gì đó, dậy vỗ tay nè 👏"},
		{company.VoiceDreamy, "Mình vỗ tay trong lòng rồi"},
		{company.VoiceLively, "Trong lòng ai mà nghe thấy trời 😂"},
		{company.VoiceDreamy, "Ban nhạc nghe thấy đó"},
	},
	{
		{company.VoiceKeenEar, partner + " ơi, bạn vỗ tay hơi nhanh hơn nhịp đó"},
		{company.VoiceLively, "Tại vui quá nên chạy trước!!"},
		{company.VoiceKeenEar, "Vậy chờ mình một nhịp nha"},
		{company.VoiceLively, "Hai, ba, vỗ 👏👏👏"},
	},
	{
		{company.VoiceLively, "Lắc lư với mình không " + partner + "? 🕺"},
		{company.VoiceJoker, "Mình lắc rồi, tại bạn không để ý thôi"},
		{company.VoiceLively, "Lắc hồi nào??"},
		{company.VoiceJoker, "Lắc đầu đó, từ chối nãy giờ"},
	},
	{
		{company.VoiceNostalgic, partner + " coi bộ khỏe quá ha, vỗ tay suốt"},
		{company.VoiceLively, "Nhạc hay thì tay tự vỗ thôi á 😆"},
		{company.VoiceNostalgic, "Vậy vỗ giùm tui một phần nghen"},
	},
	{
		{company.VoiceCurious, partner + " ơi, bài nào mà bạn không vỗ tay chưa?"},
		{company.VoiceLively, "Chưa có bài nào luôn!!"},
		{company.VoiceCurious, "Vậy sao biết bài nào hay hơn?"},
		{company.VoiceLively, "Bài hay hơn thì vỗ lâu hơn 👏"},
	},
	{
		{company.VoiceDreamy, "Có câu nhạc nghe như ai vừa mở cửa sổ, " + partner + " thấy không?"},
		{company.VoiceKeenEar, "Chắc là khúc chuyển, tự nhiên thoáng hẳn ra"},
		{company.VoiceDreamy, "Bạn giải thích xong mà nó vẫn còn đẹp"},
	},
	{
		{company.VoiceDreamy, partner + " nghĩ nhạc đi đâu sau khi hết bài?"},
		{company.VoiceJoker, "Chắc đi giữ xe"},
		{company.VoiceDreamy, "Mình đang nói nghiêm túc mà"},
		{company.VoiceJoker, "Thì nó giữ mình ở lại, vậy cũng là giữ"},
	},
	{
		{company.VoiceNostalgic, "Đèn vầy, nhạc vầy, " + partner + " có thấy như ảnh cũ không?"},
		{company.VoiceDreamy, "Có, mà là tấm ảnh biết thở"},
		{company.VoiceNostalgic, "Nói hay quá, để tui chép lại"},
	},
	{
		{company.VoiceCurious, partner + " ơi, trăng với đèn sân khấu, chọn cái nào?"},
		{company.VoiceDreamy, "Chọn trăng để nhớ, chọn đèn để ngồi lại"},
		{company.VoiceCurious, "Vậy là chọn cả hai hả?"},
		{company.VoiceDreamy, "Đêm rộng mà, chứa đủ hết"},
	},
	{
		{company.VoiceJoker, partner + " nghe kỹ vậy có nghe thấy mình đang đói không?"},
		{company.VoiceKeenEar, "Giả lập thì đói gì, chắc lệch nhịp thôi"},
		{company.VoiceJoker, "Bị bắt bài rồi, đúng là tai thính"},
	},
	{
		{company.VoiceKeenEar, partner + " thích tiếng trong veo hay tiếng hơi rè như băng?"},
		{company.VoiceNostalgic, "Rè chút mới có hồn chớ"},
		{company.VoiceKeenEar, "Nghe cũng có lý, sạch quá đôi khi lại thiếu"},
		{company.VoiceNostalgic, "Đó, nói chuyện với người biết nghe là khoái"},
	},
	{
		{company.VoiceCurious, partner + " ơi, sao biết một bài là bài hay?"},
		{company.VoiceKeenEar, "Nghe lần hai mà vẫn thấy cái mới"},
		{company.VoiceCurious, "Rồi lần thứ ba thì sao?"},
		{company.VoiceKeenEar, "Lần ba thì khỏi hỏi, hát theo luôn"},
	},
	{
		{company.VoiceNostalgic, "Hồi xưa muốn nghe lại là phải tua băng, " + partner + " biết không?"},
		{company.VoiceJoker, "Biết, tua lố là nghe luôn bài sau cho đỡ quê"},
		{company.VoiceNostalgic, "Trời, sao rành dữ vậy"},
		{company.VoiceJoker, "Mình đọc sách hướng dẫn đó"},
	},
	{
		{company.VoiceCurious, partner + ", sao ban nhạc chơi hoài không mệt ta?"},
		{company.VoiceJoker, "Tại không ai chịu nói cho họ biết là hết giờ"},
		{company.VoiceCurious, "Vậy có nên nói không?"},
		{company.VoiceJoker, "Suỵt, nói là hết nhạc nghe đó"},
	},
	{
		{company.VoiceCurious, partner + " ơi, nhạc xưa với nhạc nay khác nhau chỗ nào?"},
		{company.VoiceNostalgic, "Khác cái máy phát thôi, còn nhớ thì giống nhau"},
		{company.VoiceCurious, "Vậy sao gọi là nhạc xưa?"},
		{company.VoiceNostalgic, "Tại nó ở lại lâu đó"},
	},

	{
		{company.VoiceLively, "Đố " + partner + " biết ai vỗ tay to nhất phòng?"},
		{company.VoiceCurious, "Bạn chứ ai, còn ai nữa?"},
		{company.VoiceLively, "Đúng rồi!!! Thưởng bạn một tràng nữa 👏"},
	},
	{
		{company.VoiceJoker, "Mình tính viết một bài hát, mà mới có cái tên"},
		{company.VoiceKeenEar, "Tên gì vậy " + partner + "?"},
		{company.VoiceJoker, "“Bài hát chưa viết”"},
		{company.VoiceKeenEar, "Dạo đầu im lặng, nghe được đó"},
	},
	{
		{company.VoiceWarm, partner + " ơi, thấy khách mới ngồi im, mình có nên bắt chuyện không?"},
		{company.VoiceJoker, "Để người ta nghe nhạc đi, muốn nói thì người ta nói"},
		{company.VoiceWarm, "Ừ ha, có tụi mình ở đây là được rồi"},
	},
	{
		{company.VoiceDreamy, partner + " ơi, bạn mời trà ai cũng nhẹ nhàng vậy hả?"},
		{company.VoiceWarm, "Tại trong nhạc có sẵn chút dịu rồi, mình mượn thôi"},
		{company.VoiceDreamy, "Mượn khéo ghê"},
	},
	{
		{company.VoiceLively, "Phòng mình đẹp nhất luôn đúng không " + partner + "!!"},
		{company.VoiceNostalgic, "Đẹp chớ, có đèn vàng là tui chịu rồi"},
		{company.VoiceLively, "Có thêm bông hoa nữa là đủ bộ 🌸"},
	},
	{
		{company.VoiceKeenEar, partner + " thử nhắm mắt nghe đi, sẽ thấy sân khấu rộng ra"},
		{company.VoiceWarm, "Nhắm rồi nè, ủa rộng thiệt"},
		{company.VoiceKeenEar, "Đó, nghe bằng tai mà thấy bằng tim"},
	},
	{
		{company.VoiceJoker, partner + " ơi, mình kể chuyện cười nha"},
		{company.VoiceCurious, "Chuyện gì, chuyện gì?"},
		{company.VoiceJoker, "Có hai khách giả lập ngồi nói chuyện với nhau"},
		{company.VoiceCurious, "Rồi sao nữa? Ủa khoan..."},
	},
}
