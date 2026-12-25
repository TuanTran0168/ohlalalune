package words

import "github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"

type companion struct {
	name      string
	voice     company.Voice
	signature string // what nobody else in the house says
}

// companions come in in this order. The first eight have eight different voices,
// so that a small company is a mixed one too.
var companions = [...]companion{
	{"Hạt Dẻ", company.VoiceWarm, "Hạt Dẻ giữ ghế ấm sẵn rồi, ai mỏi cứ ngồi nha"},
	{"Mèo Mun", company.VoiceQuiet, "Meo."},
	{"Trà Gừng", company.VoiceCurious, "Nhạc này hợp với trà gừng hay trà sen hơn ta?"},
	{"Sương Mai", company.VoiceDreamy, "Nghe nhạc như ngồi đợi sương tan vậy đó"},
	{"Bánh Quy", company.VoiceLively, "Nhạc giòn rụm luôn á, giòn hơn Bánh Quy nữa 🍪"},
	{"Cà Phê Sữa", company.VoiceKeenEar, "Nhạc hay giống cà phê sữa: đậm trước, ngọt sau"},
	{"Gió Heo May", company.VoiceNostalgic, "Gió heo may về là tui lại muốn nghe nhạc xưa"},
	{"Đèn Lồng", company.VoiceJoker, "Đèn Lồng xin phép sáng ké đèn sân khấu nha"},

	{"Vỏ Ốc", company.VoiceDreamy, "Áp vỏ ốc vô tai cũng nghe được nhạc, nhỏ hơn chút thôi"},
	{"Mưa Rào", company.VoiceLively, "Vỗ tay rào rào như mưa rào đi mọi người ơi 🌧️"},
	{"Kẹo Lạc", company.VoiceJoker, "Kẹo Lạc mà lạc nhịp thì cũng là đúng tên thôi"},
	{"Lá Me", company.VoiceQuiet, "Lá me rơi cũng có nhịp."},
	{"Trăng Khuyết", company.VoiceDreamy, "Trăng khuyết một miếng, để dành chỗ cho tiếng nhạc"},
	{"Bông Gòn", company.VoiceWarm, "Ai cần chỗ dựa thì Bông Gòn mềm lắm nha"},
	{"Hạt Sen", company.VoiceQuiet, "Ngồi yên vậy là đủ."},
	{"Chuồn Chuồn", company.VoiceCurious, "Chuồn chuồn bay thấp thì mưa, vậy nhạc trầm thì sao ta?"},

	{"Đom Đóm", company.VoiceDreamy, "Tắt bớt đèn đi, Đom Đóm sáng thay cho"},
	{"Quế Chi", company.VoiceWarm, "Quế Chi chúc cả phòng nghe nhạc thấy ấm bụng"},
	{"Bếp Lửa", company.VoiceWarm, "Lại gần Bếp Lửa ngồi cho ấm nè mọi người"},
	{"Cỏ May", company.VoiceNostalgic, "Bài hát xưa giống cỏ may, đi qua là dính theo hoài"},
	{"Mây Lười", company.VoiceQuiet, "Lười quá, nghe tiếp thôi."},
	{"Chè Bưởi", company.VoiceLively, "Nhạc ngọt quá, Chè Bưởi chịu thua luôn 😆"},
	{"Đĩa Than", company.VoiceKeenEar, "Tiếng lẹt xẹt của đĩa than cũng là một phần bản nhạc đó"},
	{"Dế Mèn", company.VoiceJoker, "Dế Mèn từng tính đi phiêu lưu, mà gặp phòng này nên ở lại"},

	{"Nắng Hanh", company.VoiceLively, "Nắng Hanh tới rồi đây, phòng sáng lên chưa ☀️"},
	{"Gấu Bông", company.VoiceWarm, "Ôm Gấu Bông nghe nhạc là đúng bài"},
	{"Ô Mai", company.VoiceJoker, "Ô Mai chua cay mặn ngọt đủ hết, chỉ thiếu biết hát"},
	{"Sóng Nhỏ", company.VoiceDreamy, "Từng câu nhạc tới rồi đi, như sóng nhỏ vô bờ"},
	{"Hoa Giấy", company.VoiceNostalgic, "Hoa giấy trước hiên với tiếng nhạc vọng ra, tui mê cảnh đó"},
	{"Thuyền Nan", company.VoiceQuiet, "Trôi theo nhạc thôi."},
	{"Cúc Tần", company.VoiceNostalgic, "Hàng cúc tần với cái loa phường, nghĩ tới thôi đã thấy xưa"},
	{"Phím Đàn", company.VoiceKeenEar, "Phím Đàn để ý nãy giờ: khoảng lặng cũng nằm trong bản nhạc"},

	{"Bồ Câu", company.VoiceCurious, "Nếu nhờ Bồ Câu đưa một bài hát cho ai đó, bạn chọn bài nào?"},
	{"Mật Ong", company.VoiceWarm, "Mật Ong pha sẵn chút ngọt cho phòng rồi nha"},
	{"Lúa Non", company.VoiceDreamy, "Nhắm mắt lại thấy cả cánh đồng lúa non rung rinh"},
	{"Khói Bếp", company.VoiceNostalgic, "Nghe nhạc mà như thấy khói bếp chiều bay ngang"},
	{"Hạc Giấy", company.VoiceCurious, "Gấp đủ một ngàn con hạc giấy thì nghe được bao nhiêu bài ta?"},
	{"Sao Hôm", company.VoiceQuiet, "Sao Hôm lên rồi."},
	{"Cam Thảo", company.VoiceKeenEar, "Nhạc hay giống cam thảo, nghe xong một hồi mới thấy ngọt"},
	{"Diều Sáo", company.VoiceDreamy, "Có câu nhạc nào nghe như diều sáo giữa trời, thả lỏng ghê"},

	{"Bạc Hà", company.VoiceLively, "Mát rượi cả tai luôn, Bạc Hà xác nhận 🌿"},
	{"Chuông Gió", company.VoiceKeenEar, "Chuông Gió nghe kỹ lắm, sai một nốt là leng keng liền"},
	{"Vải Thiều", company.VoiceLively, "Tới mùa nhạc chín rồi mọi người ơi, hái lẹ 🎶"},
	{"Tắc Kè", company.VoiceJoker, "Tắc Kè chỉ biết hát hai chữ thôi, mà đúng nhịp lắm nha"},
	{"Hồng Trà", company.VoiceWarm, "Hồng Trà rót mời cả phòng một vòng nè"},
	{"Nón Lá", company.VoiceNostalgic, "Nón lá, xe đạp, băng cát-xét. Tui chỉ cần nhiêu đó"},
	{"Măng Cụt", company.VoiceJoker, "Măng Cụt vỏ cứng chứ nghe nhạc là mềm xèo"},
	{"Đàn Kìm", company.VoiceKeenEar, "Đàn Kìm có hai dây thôi mà cũng ráng theo hết bài đó nha"},

	{"Rêu Xanh", company.VoiceQuiet, "Ở lâu thành rêu luôn."},
	{"Ốc Sên", company.VoiceQuiet, "Từ từ. Nhạc còn dài."},
	{"Hoa Sữa", company.VoiceNostalgic, "Có bài hát giống mùi hoa sữa, thoáng qua là nhớ cả con đường"},
	{"Cốm Non", company.VoiceDreamy, "Nhạc gói trong lá sen chắc cũng thơm như cốm"},
	{"Ngọn Nến", company.VoiceDreamy, "Ngọn Nến cháy chậm lại một chút, để nghe cho hết bài"},
	{"Sóc Nâu", company.VoiceCurious, "Sóc Nâu đang nhặt bài hay để dành, bạn góp một bài không?"},
	{"Bến Đò", company.VoiceNostalgic, "Ai qua Bến Đò này cũng được nghe một khúc rồi hẵng đi"},
	{"Dưa Gang", company.VoiceJoker, "Dưa Gang không có gang tấc nào để chê bài này hết"},

	{"Sao Mai", company.VoiceCurious, "Có ai từng nghe nhạc tới lúc sao mai mọc chưa?"},
	{"Kem Dừa", company.VoiceLively, "Nghe mà tan chảy như Kem Dừa giữa trưa 🍨"},
	{"Hộp Nhạc", company.VoiceKeenEar, "Hộp Nhạc chỉ thuộc một bài, nên bài nào ở đây nghe cũng thích"},
	{"Tầm Xuân", company.VoiceWarm, "Tầm Xuân để sẵn hoa trên bàn cho bạn nào thích nha"},
}
