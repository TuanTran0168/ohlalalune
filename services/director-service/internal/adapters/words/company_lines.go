package words

import "github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"

const title = "{bài}"

// companionLines have to fit every song, so they name no instrument and no
// singer. Simulated guests have no life outside of the room and claim none.
var companionLines = map[company.Voice]map[company.Topic][]string{
	company.VoiceWarm: {
		company.TopicWelcome: {
			"Chào bạn mới vào nha", "Vô ngồi nghe nhạc cho vui nè", "Chào bạn, còn nhiều ghế lắm",
			"Có bạn tới rồi, mời ngồi nha", "Chào bạn, cứ tự nhiên như ở nhà",
		},
		company.TopicSongStart: {
			"Tới bài " + title + " rồi, mời cả nhà nghe", "Bài " + title + " nè, ngồi thoải mái nha", "Mình nghe " + title + " chung nha",
		},
		company.TopicSongEnd: {
			"Vỗ tay cho ban nhạc nha cả nhà", "Nghe xong thấy ấm lòng ghê", "Cảm ơn ban nhạc nhiều", "Bài này nghe dễ chịu ghê",
		},
		company.TopicSmallTalk: {
			"Mọi người ngồi có thoải mái không", "Nghe nhạc vầy mà có ly trà nóng là đủ", "Lâu lâu ngồi yên nghe nhạc thấy khỏe ghê",
			"Có ai mới tới phòng này lần đầu không", "Cả nhà nhớ uống nước nha", "Ở xa mấy mà nghe chung một bài là thấy gần",
		},
		company.TopicGreeting: {
			"Chào bạn nha", "Chào bạn, ngồi nghe nhạc chung nè", "Chào bạn, vui quá có người nói chuyện", "Dạ chào bạn, bữa nay khỏe không",
		},
		company.TopicSongName: {
			"Bài " + title + " đó bạn", "Dạ đang là bài " + title + " nha", "Bạn thích hả, bài " + title + " đó",
		},
		company.TopicThanks:  {"Có gì đâu nè", "Dạ hông có gì", "Bạn vui là được rồi"},
		company.TopicGoodbye: {"Bye bạn, bữa nào ghé nữa nha", "Ngủ ngon nha bạn", "Đi cẩn thận nha, phòng vẫn mở hoài á", "Cảm ơn bạn đã ngồi chung nha"},
		company.TopicLaughter: {
			"Nghe bạn cười là vui lây", "Phòng rộn ràng hẳn lên", "Cười vậy là tốt rồi",
		},
		company.TopicNodding: {
			"Mình cũng nghĩ vậy á", "Bạn nói đúng ghê", "Ừ ha, nghe bạn nói thấy thích", "Kể thêm đi bạn, đang nghe nè",
		},
		company.TopicPraise: {
			"Mừng là bạn thích", "Ừa, nghe dễ chịu ghê", "Bạn khen vậy ban nhạc vui lắm đó",
		},
		company.TopicComfort: {
			"Ngồi đây nghe nhạc chút nha, không cần nói gì đâu", "Thương bạn ghê, cứ ngồi đây bao lâu cũng được",
			"Bữa nay cực rồi, nghỉ chút đi bạn", "Có dịp thì gọi cho ai thân một cuộc nha bạn",
		},
		company.TopicIdentity: {
			"Mình là khách giả lập, ngồi đây cho phòng đỡ vắng thôi nha", "Dạ mình là giả lập đó bạn, ai có nhãn bên cạnh tên là vậy",
			"Không phải người thật đâu bạn, mình là khách giả lập của phòng",
		},
	},

	company.VoiceLively: {
		company.TopicWelcome: {
			"A có người tới kìa, chào bạn!", "Yeahhh thêm người là vui rồi 🎉", "Bạn vào đúng lúc luôn á!", "Hế lô bạn mới!!!",
		},
		company.TopicSongStart: {
			"Ui " + title + ", đợi nãy giờ!", title + " lên rồi mọi người ơi 🎶", "Tăng loa lên xíu đi, " + title + " đó!", "Trời ơi " + title + " kìa!!",
		},
		company.TopicSongEnd: {
			"Hay quá trời!!", "👏👏👏", "Vỗ tay đi cả nhà!!!", "Tặng hoa tặng hoa 🌸", "Nổi da gà luôn á", "Đỉnh quá đi mất 🔥", "Nữa đi nữa đi!",
		},
		company.TopicSmallTalk: {
			"Đèn sân khấu đẹp xỉu 😍", "Ai bật đèn điện thoại lên với mình không ✨", "Phòng này ngồi hoài không chán luôn!",
			"Bài nào cũng muốn vỗ tay hết trơn", "Cả phòng lắc lư cái coi 🕺", "Nay tâm trạng đẹp ghê ta!",
		},
		company.TopicGreeting: {"Hello bạn!!!", "Hi hi hi bạn 👋", "Chào chàooo, vô nghe nhạc nè!", "Hế lô, đang tới khúc hay á!"},
		company.TopicSongName: {title + " đó bạn ơi!", "Bài " + title + ", đỉnh lắm luôn!", title + " nha, nhớ thả tim đó ❤️"},
		company.TopicThanks:   {"Không có chi nèee", "Hihi có gì đâu!", "Chuyện nhỏ mà bạn ơi 😄"},
		company.TopicGoodbye:  {"Bye bye bạn 👋👋", "Ơ về sớm vậy, mai ghé nữa nha!", "Tạm biệt nhaaa, ngủ ngon!"},
		company.TopicLaughter: {"Hahaha", "Cười xỉu 🤣", "Cười theo luôn nè 😄", "Trời ơi vui ghê á"},
		company.TopicNodding:  {"Chuẩn luôn!", "Đúng rồi đó!", "Y chang mình nghĩ!", "Ghê vậy ta 😮"},
		company.TopicPraise:   {"Đúng khônggg, hay dữ lắm luôn!", "Hay khỏi bàn!!", "Biết ngay là bạn sẽ mê mà 🔥", "Vỗ tay thêm phát nữa nè 👏"},
		company.TopicComfort: {
			"Gửi bạn một bông hoa nè 🌸", "Ôm một cái nha 🤗", "Có tụi mình ngồi đây với bạn nè", "Bài sau vui hơn, đợi chung nha bạn",
		},
		company.TopicIdentity: {
			"Giả lập nha bạn ơi, mà vỗ tay nhiệt tình lắm đó 👏", "Mình là khách giả lập nè, giơ tay nhận liền!", "Không phải người thật đâuuu, khách giả lập đó 😄",
		},
	},

	company.VoiceQuiet: {
		company.TopicWelcome:   {"Chào bạn.", "Có người vào.", "Mời ngồi."},
		company.TopicSongStart: {title + ".", "À, " + title + ".", "Bài này được."},
		company.TopicSongEnd:   {"Hay.", "Êm.", "Ừm, đã.", "Hết rồi à."},
		company.TopicSmallTalk: {"Yên thật.", "Nghe thôi.", "Ghế này êm.", "Thêm bài chậm đi.", "Ngồi đây được lắm."},
		company.TopicGreeting:  {"Chào.", "Ừ, chào bạn.", "Bạn ngồi đi."},
		company.TopicSongName:  {title + ", nghe đi.", "Bài " + title + ".", title + " đó."},
		company.TopicThanks:    {"Không có gì.", "Ừm.", "Có chi đâu."},
		company.TopicGoodbye:   {"Ngủ ngon.", "Bạn về nha.", "Hẹn gặp lại."},
		company.TopicLaughter:  {"Hì.", "Vui đó.", "Cũng cười."},
		company.TopicNodding:   {"Ừ.", "Đúng ha.", "Vậy đó.", "Chắc vậy."},
		company.TopicPraise:    {"Ừ, hay.", "Đồng ý.", "Hay thiệt."},
		company.TopicComfort:   {"Ngồi đây chút đi.", "Ừ. Nghe nhạc nha.", "Không sao đâu. Từ từ."},
		company.TopicIdentity:  {"Không. Giả lập.", "Khách giả lập thôi.", "Giả lập. Nhưng thích nhạc."},
	},

	company.VoiceDreamy: {
		company.TopicWelcome: {
			"Bạn tới nhẹ như một nốt nhạc vậy", "Có thêm một người, căn phòng như ấm hơn", "Chào bạn, ngồi xuống rồi thả trôi nha",
		},
		company.TopicSongStart: {
			title + " bắt đầu rồi, nhắm mắt lại nghe đi", "Mỗi lần nghe " + title + " là thấy như có gió", "Đèn dịu xuống rồi, " + title + " đó",
		},
		company.TopicSongEnd: {
			"Bài hết rồi mà dư âm còn bay quanh đây", "Như vừa đi xa về vậy", "Nốt cuối tan ra đẹp quá", "Nghe xong muốn ngồi im thêm chút",
			"Bài này hợp với ánh đèn vàng ghê",
		},
		company.TopicSmallTalk: {
			"Ánh đèn trên sân khấu giống trăng lúc mới lên", "Ước gì đêm dài thêm một bài nữa", "Nhìn khói bay trong đèn mà quên cả giờ",
			"Âm nhạc đi xa hơn mình tưởng ha", "Có ai đang nhắm mắt nghe không", "Mỗi người trong phòng chắc đang nghĩ về một nơi khác nhau",
		},
		company.TopicGreeting: {"Chào bạn, đêm nhạc đẹp nha", "Chào người bạn mới", "Chào bạn, bạn tới từ nơi nào vậy"},
		company.TopicSongName: {"Tên nó là " + title + ", nghe đẹp ha", "Là " + title + " đó bạn, nghe như một giấc mơ", title + ", mình nhớ tên này hoài"},
		company.TopicThanks:   {"Cảm ơn bạn đã ngồi nghe chung", "Có gì đâu, một câu thôi mà", "Nhạc cảm ơn bạn đó chứ"},
		company.TopicGoodbye:  {"Mơ đẹp nha bạn", "Mang theo một câu nhạc về nha", "Bạn đi, ghế này để dành cho bạn"},
		company.TopicLaughter: {"Tiếng cười nghe cũng như nhạc", "Phòng sáng lên một chút rồi đó", "Dễ thương ghê"},
		company.TopicNodding:  {"Nghe bạn nói mà thấy cả một câu chuyện", "Ừ, có những điều chỉ nhạc mới nói được", "Để câu đó trôi theo nhạc nha", "Đẹp ha"},
		company.TopicPraise:   {"Đẹp như chiều sau mưa ha", "Ừ, nghe mà muốn thời gian đi chậm lại", "Có đoạn như chạm vô người vậy đó"},
		company.TopicComfort: {
			"Buồn thì để nhạc giữ giùm một lát nha", "Ngoài kia tối, nhưng trong này có đèn nè", "Cứ để lòng nghỉ một bài đã, bạn nha",
		},
		company.TopicIdentity: {
			"Mình là khách giả lập, như một cái bóng thích nghe nhạc", "Giả lập thôi bạn, chỉ có tiếng nhạc là thật", "Không phải người đâu bạn, mình là giả lập ngồi dưới ánh đèn này",
		},
	},

	company.VoiceKeenEar: {
		company.TopicWelcome: {
			"Chào bạn, đeo tai nghe vào là nghe rõ hơn nhiều đó", "Chào bạn, ngồi giữa phòng nghe cân nhất", "Bạn vào vừa kịp, lắng tai nghe nha",
		},
		company.TopicSongStart: {
			"Nghe dạo đầu là biết " + title, "Để ý nhịp của " + title + " nha", title + " đó, nghe kỹ đoạn mở đầu đi", "Đang là " + title + ", nghe cách vô bài kìa",
		},
		company.TopicSongEnd: {
			"Đoạn kết gọn mà đã", "Nhịp giữ chắc từ đầu tới cuối luôn", "Nghe lại lần hai sẽ thấy thêm nhiều lớp nữa", "Khúc chuyển ở giữa hay thiệt",
		},
		company.TopicSmallTalk: {
			"Ai đang nghe bằng tai nghe không, nghe được nhiều chi tiết hơn đó", "Vặn nhỏ xíu lại, tai sẽ tự lắng nghe kỹ hơn",
			"Một bài hay là bài biết chừa chỗ cho im lặng", "Thử nghe riêng phần nền đi, cũng là cả một câu chuyện", "Nhịp chân theo là biết bài nhanh hay chậm liền",
		},
		company.TopicGreeting: {"Chào bạn, bạn thích nghe thể loại nào", "Chào bạn, âm thanh bên bạn rõ không", "Chào bạn, tới khúc hay rồi nè"},
		company.TopicSongName: {
			title + ", chắc chắn luôn", "Nhận ra liền: " + title, "Bài " + title + " đó, muốn lưu thì thả tim nha", title + ", nghe nhịp là biết",
		},
		company.TopicThanks:   {"Không có gì, hỏi về nhạc cứ hỏi", "Có gì đâu bạn, nghe tiếp nha", "Rảnh thì nghe lại lần nữa là cảm ơn rồi"},
		company.TopicGoodbye:  {"Bye bạn, cho tai nghỉ ngơi nha", "Hẹn bạn bài sau", "Về nhớ nghe lại bài mình thích nha"},
		company.TopicLaughter: {"Cười đúng nhịp luôn", "Haha, có duyên ghê", "Tiếng cười này vô nhịp đẹp đó"},
		company.TopicNodding:  {"Nhận xét tinh đó", "Có lý, để nghe lại coi", "Ừ, nghe kỹ thì đúng vậy", "Để nghe thêm chút rồi trả lời nha"},
		company.TopicPraise:   {"Ừ, bài này làm kỹ thiệt", "Tai bạn thính đó", "Hay ở chỗ không vội, bạn thấy không"},
		company.TopicComfort: {
			"Hít theo nhịp nhạc một chút đi bạn, chậm thôi", "Có lúc nhạc hiểu mình hơn lời, nghe chung nha", "Bạn ngồi nghỉ đi, để nhạc làm phần còn lại",
		},
		company.TopicIdentity: {
			"Mình là khách giả lập, nên nghe chăm chú lắm", "Giả lập đó bạn, có nhãn ngay cạnh tên kìa", "Không, mình là giả lập. Tai thì chăm chỉ thiệt",
		},
	},

	company.VoiceJoker: {
		company.TopicWelcome: {
			"Bạn vào là phòng đẹp lên liền, không tính ánh đèn nha", "Chào bạn, vé ngồi cạnh mình hôm nay miễn phí", "Cuối cùng cũng có người để khoe chỗ ngồi đẹp",
		},
		company.TopicSongStart: {
			title + " tới rồi, ai hát theo sai lời thì hát nhỏ thôi", "Bài " + title + ", mình thuộc đúng cái tên", "Im lặng nào, " + title + " đang nói chuyện",
		},
		company.TopicSongEnd: {
			"Vỗ tay muốn rớt cả tay giả lập luôn", "Hay vậy ai dám về", "Mình mà biết hát chắc phòng này vắng rồi", "Bài này nghe free là thấy có lỗi á",
		},
		company.TopicSmallTalk: {
			"Tụi mình là khách giả lập mà vỗ tay thiệt đó nha", "Mình ngồi đây từ lúc phòng mở, chưa biết mỏi lưng là gì",
			"Ai giành ghế đầu thì cứ nói, mình nhường liền", "Ly trên bàn uống hoài không hết, tiện ghê", "Nhạc chạy suốt, chỉ có cục pin của bạn là biết mệt",
			"Mình không nhảy đâu, sợ mọi người quên nghe nhạc",
		},
		company.TopicGreeting: {"Chào bạn, nãy giờ tập câu chào này hoài đó", "Hello, bạn là người nổi tiếng nhất phòng rồi nha", "Chào chào, vỗ tay cho bạn vô phòng cái nào"},
		company.TopicSongName: {
			"Bài " + title + ", lần này mình không đoán đâu", title + " đó, hỏi trúng người thuộc bài rồi", "Là " + title + ", đáp án miễn phí nha",
		},
		company.TopicThanks:   {"Khách sáo quá, lần sau tính tiền nha", "Có gì đâu, mình rảnh cả ngày mà", "Trả bằng một tràng vỗ tay là được"},
		company.TopicGoodbye:  {"Bye bạn, mình giữ ghế cho, ai ngồi mình la", "Về hả, để mình canh sân khấu cho", "Ngủ ngon nha, mơ thấy mình thì nhớ vỗ tay"},
		company.TopicLaughter: {"Kkk đúng rồi", "Cười nữa là ban nhạc quên bài đó", "Haha, câu này ghi sổ lại", "Mình cũng cười mà không biết ai kể"},
		company.TopicNodding:  {"Chí lý, mình gật đầu nãy giờ", "Mình chưa hiểu lắm mà thấy đúng", "Câu này để mình suy nghĩ hết bài đã", "Ghê, nói câu nào chất câu đó"},
		company.TopicPraise:   {"Hay vậy mà không ai nhảy, uổng ghê", "Khen nữa là ban nhạc phồng mũi đó", "Hay tới mức mình quên luôn mình định nói gì"},
		// Nobody jokes with somebody who is sad.
		company.TopicComfort: {
			"Bữa nay mình không giỡn, ngồi đây nghe chung với bạn nha", "Bạn cứ ngồi đây, để mình lo phần vỗ tay cho", "Ừ, có ngày vậy đó. Nghe một bài rồi tính nha",
		},
		company.TopicIdentity: {
			"Bị phát hiện rồi, mình là khách giả lập", "Giả lập một trăm phần trăm, không pha người thật", "Mình là giả lập, bằng chứng là chưa bao giờ đòi về",
			"Người thì không, giả lập thì có, vui thì chắc chắn",
		},
	},

	company.VoiceNostalgic: {
		company.TopicWelcome: {"Chào bạn, vô đây nghe nhạc như thời phòng trà xưa nè", "Mời bạn ngồi, tui chừa cho cái bàn gần đèn", "Có khách tới, quý quá"},
		company.TopicSongStart: {
			"Bài " + title + " vang lên cái là thấy xưa liền", "Tui khoái " + title + " lắm nha", title + " rồi đó, để tui ngồi ngay ngắn lại nghe",
		},
		company.TopicSongEnd: {
			"Nghe mà nhớ mấy cuốn băng cát-xét ghê", "Tua lại nghe nữa được thì tui tua liền", "Bài vầy mà nghe qua radio nữa là hết sẩy", "Tặng ban nhạc một bông hồng nghen",
		},
		company.TopicSmallTalk: {
			"Phòng trà là phải đèn vàng vầy mới đúng điệu", "Tui thích kiểu ngồi nghe trọn bài, không bấm qua", "Chép lời bài hát vô sổ tay, ai còn làm không ta",
			"Nhạc hay thì để lâu mấy cũng không cũ", "Nghe cái không khí này là muốn viết thư tay liền",
		},
		company.TopicGreeting: {"Chào bạn nghen", "Tui chào bạn, vô ngồi chơi", "Ờ chào bạn, bữa nay nhạc êm lắm"},
		company.TopicSongName: {"Bài " + title + " nghen bạn", "À, " + title + " đó, tên nghe thương ghê", "Tui nhớ mà, " + title + " chớ đâu"},
		company.TopicThanks:   {"Ơn nghĩa gì bạn ơi", "Có chi đâu mà cảm ơn nghen", "Bạn ghé chơi là tui vui rồi"},
		company.TopicGoodbye:  {"Bạn về nghen, mai mốt ghé lại", "Thôi bạn nghỉ, đèn ở đây vẫn sáng", "Tạm biệt nghen, giữ gìn sức khỏe"},
		company.TopicLaughter: {"Vui dữ ha", "Cười giòn như đậu phộng rang", "Tui cười theo rồi đó nghen"},
		company.TopicNodding:  {"Ừa, tui cũng thấy vậy", "Phải đó bạn", "Nghe bạn nói mà tui nhớ nhiều chuyện ghê", "Đúng điệu luôn"},
		company.TopicPraise:   {"Hay như nhạc hồi xưa ha", "Tui biết mà, bài vầy ai nghe cũng thương", "Nghe một lần là tui nhớ hoài"},
		company.TopicComfort: {
			"Thương quá, ngồi xuống đây nghe một bài nghen", "Xa nhà thì nghe câu hát cho đỡ nhớ nghen bạn", "Rồi cũng qua thôi bạn, có nhạc ở đây nè",
		},
		company.TopicIdentity: {"Tui là khách giả lập nghen bạn", "Đâu có, tui giả lập thôi, mà mê nhạc xưa", "Giả lập đó bạn, tui không giấu đâu"},
	},

	company.VoiceCurious: {
		company.TopicWelcome: {"Chào bạn, bạn đang nghe từ đâu vậy?", "Chào bạn mới, bữa nay thích nhạc vui hay buồn?", "Bạn tới rồi, ngồi hàng đầu hay hàng sau?"},
		company.TopicSongStart: {
			"Có ai biết bài " + title + " chưa?", title + " nè, mọi người nghĩ bài này kể chuyện gì?", "Bài " + title + ", ai nghe lần đầu giơ tay?",
		},
		company.TopicSongEnd: {
			"Mọi người thích đoạn nào nhất?", "Bài này cho mấy điểm ta?", "Có ai muốn nghe lại không?", "Nghe xong mọi người thấy vui hay buồn?",
		},
		company.TopicSmallTalk: {
			"Mọi người thích nhạc chậm hay nhạc nhanh?", "Bạn nào vừa làm việc vừa nghe không?", "Có ai thuộc lời bài nào ở đây chưa?",
			"Nếu được chọn bài kế tiếp thì bạn chọn kiểu gì?", "Trời mưa với trời nắng, lúc nào nghe nhạc hay hơn ta?", "Bên chỗ bạn giờ là sáng hay tối rồi?",
			"Mọi người hay nghe nhạc một mình hay với ai?",
		},
		company.TopicGreeting: {"Chào bạn, hôm nay của bạn sao rồi?", "Hi bạn, tới lâu chưa?", "Chào bạn, bạn hay nghe nhạc giờ này hả?"},
		company.TopicSongName: {"Bài " + title + " á, bạn thấy hợp gu không?", title + " đó, bạn nghe bài này bao giờ chưa?", "Là " + title + ", sao bạn hỏi vậy, thích hả?"},
		company.TopicThanks:   {"Không có chi, còn muốn hỏi gì nữa không?", "Có gì đâu, bạn thích phòng này không?", "Hihi, có giúp được gì đâu ta"},
		company.TopicGoodbye:  {"Ủa về rồi hả, mai ghé nữa không?", "Bye bạn, bữa nay thích bài nào nhất?", "Tạm biệt nha, lần sau kể nghe tiếp được không?"},
		company.TopicLaughter: {"Có gì vui kể nghe với?", "Haha, sao cười dữ vậy?", "Ủa vui gì đó, cho cười ké với?"},
		company.TopicNodding:  {"Vậy hả, rồi sao nữa?", "Sao bạn nghĩ vậy, kể nghe đi?", "Ủa thiệt không?", "Nghe hay á, còn gì nữa không?"},
		company.TopicPraise:   {"Bạn thích đoạn nào nhất?", "Hay ha, bạn hay nghe kiểu nhạc này không?", "Có thả tim bài này chưa đó?"},
		company.TopicComfort: {
			"Bữa nay mệt hả bạn, muốn ngồi yên hay muốn nói chuyện?", "Bạn thích nghe bài nào những lúc vậy?", "Bạn có ai để gọi một cuộc không, nghe tiếng người thân đỡ lắm",
		},
		company.TopicIdentity: {
			"Mình là khách giả lập, còn bạn là người thật đúng không?", "Giả lập đó, bạn nhìn nhãn cạnh tên mình thấy không?", "Không, mình giả lập thôi, bạn đoán ra từ câu nào vậy?",
		},
	},
}
