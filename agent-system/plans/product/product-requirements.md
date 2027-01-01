# ohlalalune: Product Requirements (PRD)

> **Trạng thái:** Các yêu cầu P0 và P1 đã có code. Chưa có đêm diễn thử nào, nên mục 12 chưa có số.
> **Ngày viết:** 24/12/2026
> **Tài liệu đi kèm:** [System Design](../architecture/system-design.md)
>
> Mục đánh dấu **(đề xuất)** là con số hoặc lựa chọn tạm đặt, chưa được xác nhận.

## 1. Tóm tắt

ohlalalune là trang web cho bạn đi nghe nhạc phòng trà từ xa. Bạn bước vào từ ngoài phố, ngồi vào bàn, chờ đèn tắt, rồi nghe ca sĩ hát trên sân khấu. Mọi người trong phòng nghe cùng một đoạn nhạc cùng lúc. Mỗi show diễn ở một khung cảnh khác nhau.

**Câu hỏi để quyết định mọi tính năng:** nó có làm người dùng thấy mình đang ngồi trong phòng không?

## 2. Vấn đề và cơ hội

- Đi phòng trà cần đúng thành phố, đúng tối và có người đi cùng. Người ở xa hoặc bận thì bỏ lỡ.
- Video live trên mạng rất nhiều, nhưng xem một mình trên trang video thì mất phần chờ đợi, bóng tối, tiếng vỗ tay và người ngồi cạnh.
- Các trang xem chung hiện có thường giải quyết việc *xem cùng lúc*, không tạo cảm giác *đi đến một nơi*.

## 3. Người dùng

| Nhóm | Họ cần gì | Dấu hiệu thành công |
|---|---|---|
| **Người hay đi phòng trà** | Không khí thật, bài hay, đúng giờ | Quay lại đêm sau |
| **Nhóm bạn ở xa nhau** | Ngồi cùng bàn, nghe cùng lúc | Rủ thêm người bằng link bàn |
| **Người ghé ngang** | Vào là có nhạc, không phải đăng ký | Ở lại hết ít nhất một bài |
| **Người vận hành phòng trà** | Lên lịch, đổi bài, biết hệ thống có khỏe không | Lo trọn một đêm diễn mà không cần gõ lệnh |

## 4. Mục tiêu và phạm vi

### Mục tiêu

1. Tái hiện trọn một đêm đi nghe nhạc, từ ngoài phố đến lúc cầm cuống vé ra về.
2. Mỗi show là một nơi khác; mỗi bài có thể có cách dàn dựng khác.
3. Nhiều người ở xa nghe cùng nhịp và cảm nhận được nhau.
4. Backend xử lý song song, chịu tải cao và scale được bằng cách chạy thêm bản, chứng minh bằng số đo.

### Không làm ở bản đầu

- Thu tiền thật. Vé trả bằng **điểm**; điểm không mua được bằng tiền và không đổi ra tiền.
- 3D, gọi video, ứng dụng điện thoại.
- Voice mở tự do cho cả phòng, vì sẽ át tiếng ca sĩ.
- Người dùng tự tổ chức show công khai.
- Đăng ký tài khoản bằng email hoặc mạng xã hội.

## 5. Nguyên tắc sản phẩm

1. **Căn phòng trước, giao diện sau.** Ưu tiên cử chỉ trong phòng hơn nút bấm và bảng số.
2. **Bóng tối là một tính năng.** Khoảnh khắc đèn tắt không bị chèn thông báo hay hộp thoại.
3. **Luôn vào được.** Hết bàn, đến trễ hay rớt mạng đều vẫn được nghe. Đêm có bán vé là ngoại lệ được báo trước; phòng mở suốt không bao giờ bán vé.
4. **Không giả làm người thật.** Bóng khán giả là trang trí. Mọi con số về số người phải là số thật.
5. **Im lặng thì ẩn danh.** Người lạ chỉ thấy nghệ danh của bạn khi bạn chủ động nhắn tin. Cùng bàn thì luôn thấy tên nhau.
6. **Nói chuyện không lấn át âm nhạc.** Chat tự thu lại lúc đèn tắt; tiếng nói nhỏ đi khi có bài.
7. **Hỏng nhẹ nhàng.** Một video lỗi không được làm hỏng cả đêm.

## 6. Hai loại phòng

| | Đêm diễn hẹn giờ | Phòng nhạc 24/7 |
|---|---|---|
| **Khi nào** | Theo lịch, có giờ mở cửa và giờ diễn | Lúc nào cũng mở |
| **Nội dung** | 4–5 bài, có mở màn, lời dẫn và kết **(đề xuất)** | Tới 50 bài, máy chủ xếp thứ tự; mở được nhiều phòng |
| **Khung cảnh** | Một cảnh cho cả đêm | Đổi cảnh sau mỗi vòng, khoảng 6 giờ |
| **Xin bài** | Có, vào chỗ dành sẵn | Có, lên ngay sau bài đang hát |
| **Cuống vé** | Có | Không ở bản đầu |
| **Đồng bộ giờ** | Có | Có |

## 7. Hành trình một đêm

| Bước | Khách thấy và nghe | Khách làm được |
|---|---|---|
| 1. Ngoài phố | Cảnh bên ngoài theo khung cảnh đêm đó, tấm vé | Xé vé, hoặc bấm **Vào thẳng** |
| 2. Vào bàn | Tiếng bên ngoài nhỏ dần, tiếng trong phòng rõ lên | Chọn vị trí, mời bạn bằng link bàn |
| 3. Chờ diễn | Ánh sáng ấm, đồ uống trên bàn | Nhấp môi, viết giấy xin bài |
| 4. Đèn tắt | Phòng im và tối vài giây | Chờ |
| 5. Mở màn | Vỗ tay, đèn rọi, ca sĩ hoặc màn hình hiện ra | Vỗ tay |
| 6. Trong bài | Đèn đổi theo bài, khán giả lắc lư | Vỗ tay, bật đèn điện thoại, lắc lư, cụng ly |
| 7. Giữa các bài | Vỗ tay, vài câu dẫn | Viết giấy xin bài |
| 8. Ra về | Đèn sáng lại | Giữ cuống vé |

Người đến trễ vào thẳng đúng đoạn đang diễn, sau một lượt chuyển cảnh ngắn. Không phát lại từ đầu.

## 8. Yêu cầu chức năng

Mức ưu tiên: **P0** cần cho đêm diễn thử, **P1** cần để mở công khai, **P2** làm sau.

### Vào phòng

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| ENT-1 | Vào phòng không cần tài khoản | P0 | Từ trang đầu đến chỗ ngồi tối đa hai lần bấm |
| ENT-2 | Luôn có lối **Vào thẳng** cạnh tấm vé | P0 | Không hành động nào khác là bắt buộc để xem |
| ENT-3 | Vào trễ thì đúng đoạn đang diễn | P0 | Lệch không quá 2 giây sau khi ổn định, không tính lúc có quảng cáo |
| ENT-4 | Trang đầu cho biết đêm diễn gần nhất và giờ diễn theo múi giờ của khách | P0 | Đúng ở ít nhất hai múi giờ |
| ENT-6 | Trang đầu nhìn thẳng vào sân khấu của phòng đang mở | P1 | Đúng bài, đúng đoạn, đúng khung cảnh đang diễn; người nhìn từ ngoài không bị đếm là khách và không tải player nào |
| ENT-5 | Thêm đêm diễn vào lịch cá nhân bằng file `.ics` | P1 | Mở được bằng Google Calendar và Apple Calendar |

### Sân khấu và phát nhạc

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| STG-1 | Kiểu **Màn chiếu lớn** với khung YouTube | P0 | Không có gì đè lên khung phát, kể cả lớp tối và chữ |
| STG-2 | Kiểu **Ca sĩ 2D và màn hình** | P0 | Khung YouTube và ca sĩ cùng thấy rõ trên máy tính và điện thoại |
| STG-3 | Kiểu **Ca sĩ 2D hát** bằng nhạc được phép dùng | P0 | Miệng và đèn chạy theo tiếng hát |
| STG-4 | Kiểu **Video hòa vào phòng** bằng video được phép dùng | P2 | Viền mờ, đèn đổi theo màu video |
| STG-5 | Bài sau tự phát tiếp sau lần bấm đầu tiên | P0 | Trọn đêm không cần bấm thêm khi trình duyệt cho phép |
| STG-6 | Trình duyệt chặn tự phát thì hiện nút phát trên sân khấu | P0 | Bấm xong vào đúng đoạn đang diễn |
| STG-7 | Khách tự dừng hoặc tua thì hệ thống không ép tua lại | P0 | Hiện nút **Quay lại đêm diễn** |
| STG-8 | Video không phát được thì ban nhạc 2D lấp chỗ tới bài sau | P0 | Khách không gặp màn hình lỗi, các bài sau vẫn đúng giờ |
| STG-10 | Chín ca sĩ hư cấu, mỗi người một dáng, một cách mặc và một giọng; chọn theo từng bài | P1 | Không chọn thì nhà tìm giọng hợp dòng nhạc, và một bài luôn có cùng một người hát. Người hát bài sau đã đứng trên sân khấu từ lúc giao lưu; giọng ngân nga của ban nhạc đổi theo người hát |
| STG-11 | Bài phát từ YouTube, SoundCloud hoặc Vimeo thì **mặc định khung nhỏ ở góc**, ca sĩ và ban nhạc là chính. Khách bấm nút **Video** để xem khung lớn, nút đó thành **Ca sĩ** để quay về | P1 | Khung vẫn phát, đủ lớn và không bị che ở mọi cỡ màn hình; chỉ đổi trên máy của khách đó, trong lần ngồi đó. Lần vào phòng nào cũng bắt đầu bằng ca sĩ |
| STG-12 | Người soạn chọn ban nhạc, trang phục, thời tiết và hoa cho đêm diễn hoặc phòng | P1 | Mục không chọn thì nhà tự chọn như trước; mưa chỉ rơi ở nơi có bầu trời |
| STG-13 | Xem trước sân khấu ngay khi chọn | P1 | Hình do chính mã vẽ phòng thật vẽ ra |
| STG-14 | Chọn độ dài và nhịp cho bài của ban nhạc nhà | P2 | Từ 1 tới 10 phút; nhanh hoặc chậm hơn bản gốc |
| STG-15 | Ca sĩ đổi cử chỉ theo từng câu nhạc, ban nhạc đung đưa theo nhịp | P2 | Cả phòng thấy cùng một cử chỉ ở cùng một lúc; đổi bài không giật; người chọn giảm chuyển động thì đứng yên |
| STG-16 | Bài của ban nhạc nhà có tiếng của đúng những người đang đứng trên sân khấu; người solo của ban (kèn, violin, cello, sáo trúc, đàn tranh, guitar điện) đáp lời ca sĩ và dạo nửa bài ở lượt sau | P1 | Đổi ban thì đổi tiếng; cả phòng nghe giống nhau dù màn hình rộng hay hẹp; không ai chen lúc ca sĩ vào nốt |
| STG-17 | Rê chuột vào video đang chạy thì không hiện nút, dù video đến từ đâu. Khách muốn đổi độ nét thì bật nút lại trong bảng Âm thanh | P2 | Không có gì nằm trước khung; khung nhận chuột lại khi video dừng, đứng (có thể là quảng cáo), lệch khỏi phòng hoặc chờ khách bấm phát; bàn phím vẫn vào được khung |
| STG-18 | Video không hiện phụ đề. Khách muốn đọc lời thì bật trong bảng Âm thanh, lần sau vẫn nhớ | P2 | Ưu tiên phụ đề tiếng Việt, không có thì lấy bản đầu tiên. Chữ nằm sẵn trong hình (như MV karaoke) không tắt được |
| STG-19 | Ca sĩ thay trang phục theo dòng nhạc của từng bài, và vào cánh gà mà thay | P2 | Cả phòng thấy cùng một bộ; không ai đổi áo trước mắt khách; bài không rõ dòng nhạc thì mặc đồ của đêm; quản lý chọn sẵn một bộ thì giữ bộ đó cả đêm |
| STG-9 | Khách mở file trên máy mình, xem một mình | P2 | File không rời khỏi máy khách |

### Nghe thoải mái

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| LIS-1 | Chỉnh riêng tiếng nhạc và tiếng phòng (mưa gió, tiếng khách, tiếng ly, vỗ tay) | P1 | Kéo về 0 thì phần đó im hẳn, phần kia không đổi; lần sau vào vẫn như cũ. iPhone không cho trang web chỉnh âm lượng của YouTube |
| LIS-2 | Màn hình không tự tắt khi đang nghe | P1 | Có nút tắt tính năng này; đêm diễn kết thúc thì trả lại cho máy |
| LIS-3 | Tên bài và nút của tai nghe, màn hình khóa, với nhạc của nhà | P1 | Bấm dừng thì phòng im, bấm phát thì nghe lại đúng lúc cả phòng đang nghe |
| LIS-4 | Cuộc gọi hay ứng dụng khác chen vào thì không bị ép phát lại | P1 | Hiện nút **Quay lại đêm diễn** |
| LIS-6 | Vào giữa bài vẫn biết đang nghe bài gì, tới đâu | P1 | Tên bài nằm ở góc suốt bài, không đè lên player |
| LIS-5 | Hẹn giờ tắt nhạc: 15, 30 hoặc 60 phút | P1 | Nhạc nhỏ dần trong 30 giây cuối rồi tắt, màn hình được phép tắt theo; sang phòng khác vẫn giữ giờ hẹn; bấm **Bật tiếng** thì nghe tiếp. Chỉ máy của khách đó im, đêm diễn không đổi |

### Khung cảnh

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| SCN-1 | Mỗi show khai báo một khung cảnh | P0 | Đổi cảnh bằng dữ liệu show, không sửa code |
| SCN-2 | Hai khung cảnh cho đêm diễn thử, bốn cho lúc mở công khai | P0/P1 | Mỗi cảnh chạy được với mọi kiểu sân khấu đang có |
| SCN-3 | Biến tấu theo show: thời tiết, hoa, màu rèm, trang phục | P1 | Mọi khách trong cùng show thấy giống nhau |
| SCN-4 | Bên ngoài, tấm vé và cách tắt đèn đổi theo khung cảnh | P1 | Có đủ ở mọi khung cảnh |
| SCN-6 | Chuyển cảnh không giật | P1 | Ca sĩ đi tới chỗ mới, màn hình hạ từ trên xuống, bảng trượt ra; không lần nào hình đứng quá 50 ms (`make measure-room`), trừ lúc trình duyệt mở loa lần đầu |
| SCN-7 | Mỗi khung cảnh có ban nhạc hợp với nó | P1 | Trống, guitar điện và kèn ở phần lớn các nơi; đàn tranh và sáo trúc ở hiên phố, accordion ở vườn mây, cello ở nhà hát xưa, bộ mộc ở bãi biển, đàn dây ở bến trăng, violin trên đồi; nhạc công mặc theo dịp diễn; sân khấu hẹp thì bớt người chứ không chồng lên nhau |
| SCN-8 | Đổi phòng là bước ra khỏi nơi này rồi bước vào nơi khác | P1 | Mỗi khung cảnh có cổng, cách mở và tiếng cửa của riêng nó; ai giảm chuyển động thì không có đoạn đi bộ |
| SCN-9 | Chỗ ngồi hợp với nơi diễn | P2 | Ghế và cách xếp hàng khác nhau giữa phòng trà, hầm nhạc, đồi và bãi biển |
| SCN-5 | Khung cảnh theo mùa | P2 | Giáng sinh, Tết, Trung thu, Valentine, 8/3, mùa sen và phượng, Halloween, mùa cúc họa mi; tự vào mùa theo giờ Việt Nam, một lúc chỉ một mùa, mỗi mùa có công tắc và xem trước được ở `/admin` |
| SCN-10 | Theme của nhà, do quản lý chọn ([thiết kế](../architecture/theme-design.md)) | P2 | Bốn vẻ: đêm phòng trà, sơn mài, in xưa, khắc gỗ; cho cả nhà hoặc từng phòng; cả phòng đổi cùng lúc, vào đầu một bài; mỗi theme có công tắc và xem trước được |
| SCN-11 | Nút và thanh bấm theo màu đèn của phòng | P2 | Đổi khi đổi khung cảnh, không đổi theo nhịp đèn; chữ luôn đạt tương phản 4,5:1; theme có màu riêng thì giữ màu của nó |

### Cùng nhau

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| TOG-1 | Thao tác cho cả phòng: vỗ tay, hò reo, bật đèn, lắc lư, tung hoa, nâng ly | P1 | Khách thấy ngay thao tác của mình; cả phòng nhận được trong khoảng nửa giây |
| TOG-10 | Khách nhận ra nhân vật của mình | P1 | Nhân vật có nhãn "Bạn"; chỉ nhân vật đó làm theo nút khách bấm; đám đông chỉ làm theo người khác; đổi ghế hay đổi khu thì thấy mình đổi chỗ |
| TOG-11 | Uống nước ở bàn mình | P2 | Nghe tiếng uống, nước cạn dần theo từng ngụm, cạn thì được rót thêm |
| TOG-2 | Thêm thao tác mới bằng khai báo | P1 | Thêm một thao tác dùng cách gộp có sẵn mà không sửa logic backend |
| TOG-8 | Thao tác riêng trong bàn: cụng ly | P1 | Chỉ người cùng bàn thấy, có tên người làm |
| TOG-9 | Xin hát thêm lúc kết đêm | P2 | Nửa phòng cùng xin thì thêm một bài đã chuẩn bị; ai cũng thấy đang có bao nhiêu người xin |
| TOG-3 | Bàn tối đa bốn người, mời bằng link | P1 | Hai người chọn cùng ghế thì chỉ một người được, người kia được báo ngay |
| TOG-4 | Người cùng bàn thấy tên và cử chỉ của nhau | P1 | Người ngoài bàn không thấy tên, trừ khi người đó nhắn tin trong khu |
| TOG-5 | Không giới hạn số bàn | P1 | Không ai bị từ chối vì hết chỗ |
| TOG-6 | Xin bài từ danh sách có sẵn, mỗi người một bài mỗi đêm | P1 | Bài được xin nhiều nhất vào đúng chỗ dành sẵn |
| TOG-7 | Lời đề tặng chọn từ mẫu câu | P1 | Không có chữ tự do hiện cho người lạ |

### Trò chuyện

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| TLK-1 | Chat trong bàn | P1 | Bốn người thấy tin theo cùng thứ tự |
| TLK-2 | Chat với những người ngồi quanh, theo khu khoảng 200 người | P1 | Phòng ít người thì cả phòng chung một khu |
| TLK-3 | Voice trong bàn, mic tắt sẵn, giữ nút để nói | P1 | Bốn người ở bốn mạng khác nhau nghe được nhau; nhà không có voice thì không hiện nút |
| TLK-4 | Chặn, báo cáo, lọc nội dung, giới hạn tần suất | P1, bắt buộc có cùng lúc với TLK-2 | Người bị chặn không gửi được tin hay tiếng tới người chặn |
| TLK-5 | Tắt chat và voice cho riêng mình | P1 | Một lần bấm, nhớ cho lần sau |
| TLK-6 | Chat thu lại lúc đèn tắt, mờ đi trong bài | P1 | Không đè lên khung YouTube ở mọi cỡ màn hình |
| TLK-8 | Chat đang đóng mà có người nói thì khách biết | P1 | Có số tin chưa đọc; câu mới nhất hiện một dòng, không quá một câu mỗi 4 giây, không hiện lúc tắt đèn, không đè lên player ở mọi cỡ màn hình |
| TLK-9 | Tắt được dòng báo tin mới mà vẫn dùng chat | P1 | Nhớ cho lần sau |
| TLK-10 | Có câu chào sẵn cho người chưa nói gì | P2 | Bấm một lần là gửi; nói rồi thì các câu này biến mất |
| TLK-7 | Giơ tay xin nói với cả phòng, giữa các bài | P2 | Người vận hành duyệt trước khi mở mic |

Chat được giữ lại, người vào sau đọc được; voice không ghi âm.

### Thống kê và xem lại, cho chủ phòng trà

[Thiết kế](../architecture/statistics-design.md). Đếm cả phòng, không theo dõi từng khách.

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| STA-1 | Thấy phòng trà dạo này ra sao: 7, 30 hoặc 90 ngày, so với kỳ trước đó | P2 | Giờ nghe, khách, khách quay lại, vé, tin nhắn, vỗ tay; hôm nay chỉ so với cùng giờ của kỳ trước |
| STA-2 | Biết giờ nào trong tuần đông khách và bài nào được nghe lâu nhất | P2 | Ngày và giờ theo giờ Việt Nam |
| STA-3 | Xem diễn biến một đêm, hoặc 24 giờ qua của một phòng nhạc | P2 | Đường khách, vỗ tay và chat đọc cùng một lúc; các lúc đáng nhớ; từng bài |
| STA-4 | Nghe lại một đêm đã diễn mà không cần cuống vé | P2 | Chỉ tài khoản quản lý hoặc soát vé |
| STA-5 | Không trang nào cho biết một khách đã làm gì | P2 | Thống kê chỉ đếm số tin, không hiện nội dung chat |
| STA-6 | Đọc được trên điện thoại và không cần nhìn biểu đồ | P2 | Chạm vào đâu cũng đọc được số; có bảng số và phím mũi tên |

### Ra về

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| STB-1 | Cuống vé ghi ngày, bàn, khung cảnh và các bài đã nghe | P1 | Chỉ ghi bài khách có mặt ít nhất nửa bài |
| STB-2 | Bộ sưu tập cuống vé trên cùng trình duyệt | P1 | Còn sau khi đóng và mở lại trình duyệt |
| STB-4 | Nghe lại đêm cũ từ cuống vé, có tiếng vỗ tay của đêm đó | P2 | Chỉ khách đã có mặt; nhảy tới được một lúc bất kỳ; không phát lại chat và voice |
| STB-3 | Lưu cuống vé thành ảnh | P2 | Tải được ảnh PNG |

### Vận hành

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| OPS-1 | Nạp chương trình diễn từ file, có kiểm tra lỗi | P0 | File sai bị từ chối và báo đúng dòng sai |
| OPS-2 | Bỏ qua một bài hoặc hủy show khi đang diễn | P0 | Mọi khách nhận thay đổi trong 2 giây |
| OPS-3 | Trang **Hậu trường** công khai: số kết nối, bản đang cầm nhịp, độ lệch giờ | P1 | Số thật, cập nhật mỗi vài giây, không lộ dữ liệu cá nhân |
| OPS-4 | Chạy cả hệ thống trên máy cá nhân bằng một lệnh | P0 | Máy chỉ có Docker và Git vẫn chạy được; lệnh xong là trang đã mở được; có lệnh riêng chỉ chạy phần cần để nghe nhạc |
| OPS-5 | Dữ liệu cũ tự được dọn, [theo luật trong một file](../architecture/housekeeping-design.md) | P1 | Đổi thời hạn, thêm bảng hoặc tắt một luật không phải sửa code hay khởi động lại; luật viết sai thì không xóa gì |
| OPS-6 | Log không làm đầy ổ | P1 | Mỗi container giữ tối đa 60 MB |

## 9. Khung cảnh và kiểu sân khấu

### Mười một khung cảnh

| Khung cảnh | Không khí | Khung video nằm ở | Đợt |
|---|---|---|---|
| **Phòng nhung đỏ** | Rèm đỏ, nến, đèn vàng (đã có trong demo) | Khung viền vàng giữa rèm | Diễn thử |
| **Bến trăng** | Sân khấu nổi trên sông, trăng theo ngày thật | Cánh buồm căng trên thuyền | Diễn thử **(đề xuất)** |
| **Đồi thông đêm sương** | Ngoài trời, dây đèn, sương trôi | Vải trắng giữa hai thân thông | Mở công khai |
| **Sân thượng mưa** | Mái hiên, đèn thành phố nhòe xa | Biển quảng cáo cũ | Mở công khai |
| **Hiên phố đèn lồng** | Tường vàng, đèn lồng, giàn hoa | Khung cửa gỗ mở | Sau đó |
| **Hầm jazz** | Tường gạch, khói mỏng, đèn xanh | Tivi cổ cỡ lớn | Sau đó |
| **Đồi hoàng hôn** | Ngoài trời: sàn gỗ trên đồi, thung lũng đầy đèn, trời cam tím | Vải trắng trong khung gỗ thô | Đã có |
| **Vườn mây** | Ngoài trời, ban ngày: biển mây, dù trắng, bụi cẩm tú cầu | Vải trắng trên khung tre | Đã có |
| **Sân thượng vầng trăng** | Ngoài trời: vòng sáng lớn, cây quấn đèn, thành phố đêm | Màn treo cáp giữa vòng sáng | Đã có |
| **Phòng đèn màu** | Tường LED xanh tím, giàn đèn, sàn bóng | Màn LED viền sáng | Đã có |
| **Nhà hát xưa** | Phông tia nắng, vòm vàng, đèn chùm, màn đỏ | Khung chạm như tranh | Đã có |

Năm cảnh sau cùng, ban nhạc theo từng cảnh và lý do nằm ở [thiết kế khung cảnh](../architecture/venues-design.md).

Tất cả vẽ 2D bằng code như demo, không phụ thuộc asset bên ngoài.

### Kiểu sân khấu và nguồn nhạc được phép ghép

| Kiểu | YouTube, SoundCloud, Vimeo | Âm thanh được phép dùng | Video được phép dùng |
|---|---|---|---|
| Màn chiếu lớn | Có | Không | Có |
| Ca sĩ 2D và màn hình | Có | Không | Có |
| Ca sĩ 2D hát | **Không** | Có | Không |
| Video hòa vào phòng | **Không** | Không | Có |

YouTube không cho tách tiếng khỏi hình hay đè hiệu ứng lên khung phát, nên hai ô **Không** ở cột đầu là bắt buộc. SoundCloud và Vimeo theo cùng luật đó. Backend từ chối chương trình ghép sai.

### Phòng nhạc 24/7

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| ROM-1 | Mở nhiều phòng từ các bản thu và nhạc nhà, ngay trong `/admin` | P1 | Mở xong là có nhạc, không cần khởi động lại gì |
| ROM-2 | Bài không quay lại quá sớm | P1 | Giữa hai lần hát một bài có ít nhất nửa số bài còn lại, kể cả lúc hết vòng |
| ROM-3 | Đổi danh sách bài khi phòng đang có khách | P1 | Bài đang hát còn trong danh sách thì không bị ngắt |
| ROM-4 | Tắt mọi bản Director, phòng vẫn hát tiếp | P1 | Khách đang ngồi không nhận ra |
| ROM-5 | Phòng mở nhiều tháng không phình bộ nhớ | P1 | Bàn trống quá 24 giờ được dọn khỏi mọi nơi |
| ROM-6 | Trang đầu cho biết phòng nào đang hát bài gì | P1 | Tên bài đúng với bài đang phát |
| ROM-10 | Chia ngày thành các buổi, mỗi buổi có chủ đề, dòng nhạc và khung cảnh | P1 | Tới giờ thì nhạc và cảnh cùng đổi cho mọi người, ngày nào cũng đúng giờ, kể cả khi tắt hết Director |
| ROM-11 | Mỗi bài có dòng nhạc | P2 | Bài của ban nhạc nhà biết sẵn; khách thấy dòng nhạc cạnh tên người hát |
| ROM-12 | Bật tắt nhạc theo giờ cho từng phòng | P1 | Tắt thì hát mọi bài như trước, các buổi đã soạn còn nguyên |
| ROM-13 | Khách biết buổi nào đang diễn ra và buổi nào sắp tới | P2 | Hiện theo giờ trên máy của khách, ở trang chủ và trong phòng |

Thiết kế của ROM-10 tới ROM-13: [nhạc theo giờ](../architecture/music-by-hour-design.md).

### Xin bài trong phòng nhạc

[Thiết kế](../architecture/guest-songs-design.md). Người đang nghe được góp một bài cho cả phòng.

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| ASK-1 | Xin một bài của phòng | P1 | Bài lên ngay sau bài đang hát và các bài xin trước, mọi người nghe cùng lúc |
| ASK-2 | Dán link từ YouTube, SoundCloud, Vimeo | P1 | Khách nghe thử và thấy tên bài trước khi xin; bài phát bằng trình phát của chính nơi đó |
| ASK-3 | Dán link từ nơi không cho phát chung | P1 | Nói rõ vì sao, gợi ý bài giống tên và cách tìm trên YouTube |
| ASK-4 | Thêm một nguồn nhạc mới là thêm một plug-in | P1 | Không sửa hàng chờ, timeline, Realtime hay giao diện |
| ASK-5 | Không ai chiếm phòng | P1 | Mỗi khách một bài chờ, hàng chờ 10 bài, mỗi bài 1 tới 10 phút |
| ASK-6 | Phòng theo giờ vẫn đổi buổi đúng giờ | P1 | Bài xin lấy chỗ của bài khác trong buổi |
| ASK-7 | Rút lại và gỡ bỏ | P1 | Khách rút bài của mình trước khi bài lên; nhân viên bỏ được bài bất kỳ, kể cả đang phát |
| ASK-8 | Bật tắt cho từng phòng | P1 | Một công tắc cho xin bài, một cho link |
| ASK-9 | Tắt mọi bản Director, bài đã xin vẫn lên | P1 | Khách đang ngồi không nhận ra |

### Khách giả lập trong phòng nhạc

[Thiết kế](../architecture/company-design.md). Để ai ngồi nghe một mình không thấy vắng, không phải để giả vờ đông khách.

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| COM-1 | Quản lý mời khách giả lập vào từng phòng 24/7, tắt lúc nào cũng được | P2 | Mặc định tắt; đêm diễn bán vé không có |
| COM-2 | Luôn phân biệt được với người thật | P1 | Có chữ "giả lập" ở mỗi tin chat, số khách tách làm hai |
| COM-3 | Nhường chỗ cho người thật | P2 | Thêm một người vào thì bớt một khách giả lập |
| COM-4 | Vỗ tay, đung đưa, tặng hoa, trò chuyện và trả lời khi được bắt chuyện | P2 | Trả lời trong 2 tới 5 giây; không nói khi phòng không có người thật |
| COM-5 | Không làm sai thống kê | P1 | Lượt khách, tiếng vỗ tay và số tin nhắn chỉ tính người thật |
| COM-6 | Không tốn thêm tiền | P1 | Không gọi dịch vụ ngoài, không thêm tiến trình |
| COM-7 | Mỗi khách giả lập có tính cách và câu cửa miệng riêng | P2 | Tám tính cách; không câu nào trùng nhau |
| COM-8 | Hỏi có phải người thật không thì trả lời thật | P1 | Mọi câu trả lời đều nói rõ là giả lập |
| COM-9 | Hai khách giả lập thỉnh thoảng đối đáp với nhau | P2 | Chỉ khi phòng im lâu; dừng ngay khi người thật lên tiếng |

### Nhiều phòng cùng lúc

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| ROM-7 | Nhiều đêm diễn chạy cùng lúc mà không phòng nào làm chậm phòng nào | P1 | 5.000 khách trong 10 phòng: mọi mục tiêu tải giữ nguyên ở phòng chậm nhất, không tin nào lạc phòng |
| ROM-8 | Đang ở trong phòng thì sang được phòng khác | P1 | Một lần bấm, không xé vé lại; bàn ở phòng cũ vẫn được giữ |
| ROM-9 | Khách thấy mọi vé mình đang giữ, và mọi đêm trong lịch | P1 | Vé nằm đầu trang chủ; lịch dài mấy cũng xem được hết |

### Thông báo

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| NOT-1 | Nhắc trước giờ mở màn cho người có vé và người bấm "Nhắc tôi" | P1 | Mỗi người đúng một lời nhắc, khoảng 2 giờ trước |
| NOT-2 | Báo khi đêm diễn bị hủy | P1 | Người có vé biết điểm đang về |
| NOT-3 | Báo khi đêm hết vé có chỗ trống lại | P1 | Ai xin trước được báo trước, từng đợt nhỏ |
| NOT-4 | Báo khi mua vé xong | P1 | Hiện trên trang; thư có sẵn nhưng **tắt** cho tới khi chủ phòng trà bật |
| NOT-5 | Mỗi loại tin, mỗi đường báo có công tắc riêng | P1 | Đổi trong `/admin`, có hiệu lực ngay, không khởi động lại |
| NOT-6 | Nhận qua thư là tùy khách | P1 | Phải gõ mã gửi tới hộp thư mới nhận; tắt được từ chính lá thư; tắt là xóa địa chỉ |
| NOT-7 | Máy chủ thư hỏng không ảnh hưởng tới phòng nhạc | P1 | Thư chờ và đi sau; phòng, vé, chat vẫn như thường |
| NOT-8 | Báo lên điện thoại hay máy tính kể cả khi đã đóng trang | P1 | Bấm một lần, có tin chào ngay; tắt được ở cùng chỗ; công tắc riêng cho từng loại tin |
| NOT-9 | Thêm được trang lên màn hình chính | P1 | Có biểu tượng và mở như một ứng dụng; iPhone chưa thêm thì trang chỉ cách làm |
| NOT-10 | Không ai ngoài khách đọc được tin đẩy | P1 | Nội dung mã hóa cho đúng máy; địa chỉ đẩy không vào log hay URL |

### Bài yêu thích

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| FAV-1 | Thả tim bài đang hát, bấm lần nữa để bỏ | P1 | Cùng bài đó ở phòng khác cũng hiện là đã thích |
| FAV-2 | Xem lại các bài đã thích và nơi nghe được sớm nhất | P1 | Phòng nhạc thì cho biết lúc bài tới lượt, đêm diễn thì cho biết giờ mở màn |
| FAV-3 | Báo khi đêm diễn trong 7 ngày tới có bài khách thích | P1 | Mỗi khách nhiều nhất một tin trong 24 giờ; có vé rồi thì không báo |
| FAV-4 | Bài hát thêm không bị lộ | P1 | Trước khi cả phòng xin được, không tin nào và không trang nào nhắc tới bài đó |
| FAV-5 | Tim là chuyện riêng | P1 | Không ai khác thấy; khách bị quên thì tim bị xóa theo |

### Nhật ký nghe

Nghe được bài hay mà quên tên thì vẫn tìm lại được ([thiết kế](../architecture/listening-diary-design.md)).

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| DIA-1 | Xem lại các bài đã nghe, ở cả phòng nhạc và đêm diễn | P1 | Có mặt ít nhất nửa bài thì có trong nhật ký, gom theo ngày, kèm phòng đã nghe |
| DIA-2 | Từ nhật ký vào được nơi sắp hát bài đó | P1 | Cùng câu trả lời với Bài yêu thích |
| DIA-3 | Thả tim muộn | P1 | Thả được cả khi phòng đã đóng hay đổi bài |
| DIA-4 | Khách tắt, bỏ từng bài, xóa hết | P1 | Tắt là bài sau không được ghi; xóa là mất hẳn |
| DIA-5 | Nhật ký là chuyện riêng và không giữ mãi | P1 | Không ai khác thấy; bài 90 ngày không nghe lại thì bị xóa |
| DIA-6 | Chủ nhà tắt được cả cơ chế | P2 | Tắt là không ghi gì nữa, trang nói rõ là đang tắt |

### Danh sách bài trong phòng

| Mã | Yêu cầu | Ưu tiên | Xong khi |
|---|---|---|---|
| SNG-1 | Xem bài đã hát, đang hát và sắp hát, kèm giờ | P1 | Mở ra là đứng ở bài đang hát; phòng đổi bài thì danh sách đổi cùng lúc |
| SNG-2 | Thả tim được cả bài đã qua và bài sắp tới | P1 | Bài đó có trong trang Bài yêu thích |
| SNG-3 | Danh sách không tiết lộ điều chưa tới lúc | P1 | Bài hát thêm và bài khách còn đang xin không hiện tên; đêm có bán vé thì chỉ người có vé xem được |
| SNG-4 | Lúc nghỉ, phòng nhạc báo tên bài sắp hát | P2 | Đúng tên bài sẽ hát |

Thiết kế: [Trải nghiệm của khách](../architecture/guest-experience-design.md).

### Tìm phòng ở trang chủ

| Mã | Yêu cầu | Ưu tiên | Xong khi |
|---|---|---|---|
| FND-1 | Biết phòng chơi dòng nhạc gì trước khi vào | P1 | Thẻ phòng ghi tối đa 3 dòng nhạc, dòng hát nhiều nhất đứng đầu; phòng đổi nhạc theo giờ thì ghi dòng nhạc của giờ này |
| FND-2 | Lọc phòng và đêm diễn theo dòng nhạc | P1 | Có từ 4 phòng và đêm diễn trở lên thì mới hiện bộ lọc |
| FND-3 | Thẻ phòng gọn trên điện thoại | P1 | Ba thẻ không cao hơn một màn hình 360 x 720; bấm chỗ nào trên thẻ cũng vào phòng, các nút khác vẫn bấm được |
| FND-4 | Ví, cuống vé, bài yêu thích và thông báo cách một lần bấm | P1 | Có ở mọi trang ngoài phòng nhạc, có số tin mới; trong phòng không có thanh này |
| FND-5 | Tìm bài theo tên hoặc ca sĩ, thấy phòng nào có và vào nghe | P1 | Gõ không dấu cũng ra; mỗi bài ghi đang hát ở đâu hoặc mấy giờ tới lượt; không lộ bài của đêm có bán vé |

Thiết kế: [Trải nghiệm của khách](../architecture/guest-experience-design.md).

### Quầy vé

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| TIX-1 | Đêm diễn có thể bán vé bằng điểm, có giá và số vé | P1 | Trang đầu cho biết giá và số vé còn |
| TIX-2 | Mua vé không bao giờ bán quá và không bao giờ trừ điểm hai lần | P1 | 200 người giành 20 vé thì đúng 20 người có vé |
| TIX-3 | Mua hỏng thì điểm và chỗ tự trở về | P1 | Tắt Ví giữa lúc mua: không mất điểm, không kẹt chỗ |
| TIX-4 | Không có vé thì không vào được đêm có bán vé | P1 | Kể cả khi gọi thẳng API |
| TIX-5 | Trả vé trước giờ diễn nếu chưa vào phòng | P1 | Điểm trở về ví trong vài giây |
| TIX-6 | Đêm có bán vé bị hủy thì mọi vé được hoàn | P1 | Không cần ai làm bằng tay |
| TIX-7 | Quà chào mừng và phiếu điểm | P1 | Mỗi khách nhận mỗi nguồn một lần |
| TIX-8 | Không bán vé cho đêm có bài từ YouTube, SoundCloud hoặc Vimeo | P1, bắt buộc | Hệ thống từ chối mở bán |

### Quản trị

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| ADM-1 | Đăng nhập riêng cho người vận hành ở `/admin` | P1 | Không có trang đăng ký; tài khoản tạo trên máy chủ |
| ADM-2 | Lên lịch đêm diễn từ chương trình có sẵn, mở bán, đổi giá và số vé, đóng bán | P1 | Khách thấy thay đổi trong vài giây |
| ADM-3 | Hủy đêm diễn, có hỏi lại | P1 | Hoàn điểm theo TIX-6 |
| ADM-4 | Tạo phiếu điểm | P1 | Có số lượt và hạn dùng |
| ADM-5 | Hai vai trò: quản lý và người soát vé | P1 | Người soát vé chỉ xem được |
| ADM-6 | Nhật ký mọi thao tác quản trị | P1 | Không thao tác nào thiếu dòng nhật ký |
| ADM-7 | Phòng quản lý nhìn là biết việc ở đâu, dùng được trên điện thoại | P1 | Mỗi đêm và mỗi phòng có hình nơi diễn, bật tắt là công tắc, không màn hình nào phải cuộn ngang |

### Bản thu và chương trình

| Mã | Yêu cầu | Ưu tiên | Đạt khi |
|---|---|---|---|
| REC-1 | Tải video hoặc file âm thanh lên từ `/admin` | P1 | File 500 MB tải được; đứt mạng thì tiếp tục, không gửi lại từ đầu |
| REC-2 | File được kiểm tra và nén thành bản mọi trình duyệt phát được | P1 | Tua tới giữa bài trong 2 giây mà không tải cả file |
| REC-3 | Mọi bài cùng âm lượng | P1 | Lệch không quá 1 LUFS |
| REC-4 | File không phải nhạc hay video, quá dài, không có tiếng bị từ chối kèm lý do | P1 | Người quản lý biết phải làm gì tiếp |
| REC-5 | Xử lý file không ảnh hưởng đêm đang diễn | P1, bắt buộc | Tắt service xử lý giữa đêm: khách không nhận ra |
| REC-6 | Ghép bản thu và nhạc nhà thành chương trình ngay trong `/admin` | P1 | Lên lịch và bán vé được như chương trình có sẵn |
| REC-9 | Dán link từ YouTube, SoundCloud, Vimeo vào chương trình hoặc phòng nhạc | P1 | Tên bài tự hiện, độ dài hiện khi trình phát mở; bài bị chặn nhúng được báo ngay lúc dán; link từ nơi không cho phát chung được nói rõ vì sao; đêm có bài từ link không bán vé được |
| REC-10 | Dán nhiều link cùng lúc | P1 | Chép cả danh sách, kể cả lẫn chữ, thì mỗi link thành một dòng; bài phát được thêm hết bằng một nút; bài không dùng được ở lại kèm lý do, không chặn bài khác |
| REC-7 | Người tải lên xác nhận quyền dùng bản thu | P1, bắt buộc | Có dòng nhật ký; không xác nhận thì không tải được |
| REC-8 | Kho file không vượt trần đã đặt | P1 | Vượt trần thì từ chối trước khi tải |

## 10. Yêu cầu phi chức năng

| Nhóm | Yêu cầu |
|---|---|
| **Độ mượt** | 60 hình/giây trên máy tính có card đồ họa rời. Máy quá tải thì hình nhường cho nhạc: [vẽ ít lại để bản thu không đứng](../architecture/stage-look-design.md). Trên điện thoại tầm trung: đo ở đợt 2 rồi mới đặt mức |
| **Đồng bộ** | Độ lệch so với giờ chuẩn: trung vị ≤ 1 giây, p95 ≤ 2 giây, không tính lúc có quảng cáo **(đề xuất)** |
| **Bền** | Tắt bất kỳ một bản service nào giữa bài thì nhạc của khách không ngắt |
| **Backend lo phần khó** | Trình duyệt chỉ vẽ, phát và gửi thao tác. Bài đang diễn, khung cảnh, ánh sáng và việc sửa lệch nhịp do backend tính |
| **Quy mô** | 5.000 khách cùng một show với hai bản Realtime **(mục tiêu cần đo, chưa phải cam kết)**. Thiết kế không đặt trần: thêm máy thì chịu thêm khách. Thử tăng tới khi gãy để biết giới hạn thật |
| **Quá tải** | Giảm tương tác trước; bài đang diễn luôn đúng và khách mới vẫn xem được |
| **Thiết bị** | Chrome, Edge, Safari, Firefox bản hiện hành; điện thoại từ 360 px |
| **Trợ năng** | Tôn trọng cài đặt giảm chuyển động; không nháy quá ba lần mỗi giây; dùng được bằng bàn phím |
| **Riêng tư** | Không thu email, số điện thoại hay vị trí để xem show. Ai muốn được nhắc qua thư thì tự nhập địa chỉ, tắt là xóa. Riêng chat có thể phải xác thực số điện thoại nếu luật yêu cầu. Xóa khách không quay lại sau 12 tháng **(đề xuất)** |
| **Ngôn ngữ** | Tiếng Việt ở bản đầu; chữ giao diện tách riêng để thêm tiếng Anh |

## 11. Ràng buộc pháp lý

### YouTube

Nguồn, đọc ngày 24/12/2026: [chức năng tối thiểu](https://developers.google.com/youtube/terms/required-minimum-functionality), [chính sách nhà phát triển](https://developers.google.com/youtube/terms/developer-policies), [hướng dẫn tuân thủ](https://developers.google.com/youtube/terms/developer-policies-guide).

| Quy định | Hệ quả cho sản phẩm |
|---|---|
| Không đặt gì trước khung phát | Lớp tối, chữ, khói, đầu khán giả nằm ngoài khung |
| Khung tối thiểu 200×200 px, 16:9 nên từ 480×270 px | Điện thoại hẹp: khung tràn hết chiều ngang |
| Chỉ tự phát khi hơn nửa khung đang hiện, mỗi trang một khung tự phát | Khung chỉ xuất hiện khi tới bài, không nạp sẵn khung thứ hai để tự phát |
| Không bắt làm gì ngoài bấm phát | Có lối Vào thẳng; ghế không quyết định quyền xem |
| Không cản chức năng chuẩn của trình phát | Tôn trọng khi khách dừng hoặc tua. Khung bỏ qua chuột lúc đang chạy ([STG-17](#sân-khấu-và-phát-nhạc)) là **vùng chưa rõ**: quy định cấm vật che, không nói tới chuột, nhưng cũng cấm đổi trình phát ngoài tài liệu API. Vì vậy khách luôn bật lại được; hỏi YouTube trước khi mở công khai |
| Không chặn quảng cáo | Chấp nhận quảng cáo, đồng bộ lại sau đó |
| Có link điều khoản YouTube và chính sách riêng tư | Hai trang này phải có trước khi mở cho người ngoài |

Các trang trên không nói gì về việc nhiều người xem đồng bộ. Đây là vùng chưa rõ, không phải điều đã được cho phép.

### Tại Việt Nam

- **Chưa rõ:** nhúng YouTube trên trang miễn phí có cần xin phép tác quyền không. Chưa tìm được nguồn trả lời trực tiếp. Cần hỏi VCPMC trước khi mở công khai.
- **Chat và voice:** [Nghị định 147/2024](https://vov.vn/xa-hoi/tu-hom-nay-nguoi-dung-mxh-phai-xac-thuc-moi-duoc-dang-bai-binh-luan-post1144421.vov) yêu cầu mạng xã hội xác thực số điện thoại thì người dùng mới được đăng bài, bình luận. Chưa rõ ohlalalune có thuộc diện này không; cần hỏi luật sư trước khi mở chat cho công chúng. Đêm thử chỉ mở cho khách mời.
- Không dùng tên, hình ảnh hay nét nhận diện của ca sĩ, phòng trà thật khi chưa được phép. Ca sĩ 2D là nhân vật hư cấu, không vẽ theo ai có thật.
- **Ngoại lệ, từ 25/12/2026:** video chính thức trên YouTube được ghi đúng tên bài và tên người hát, như chính YouTube ghi. Tên đó chỉ là lời ghi nguồn: phòng luôn miễn phí, không tự nhận có quan hệ với ca sĩ, ca sĩ 2D không đóng vai họ và không hát bài của họ. Không tải video hay tiếng về máy chủ.
- Nhạc cho kiểu Ca sĩ 2D hát phải có quyền với **cả bài hát lẫn bản thu**. Bản diễn thử có thể dùng nhạc tự tạo trong demo. Từng bài đang có và lý do được dùng: [Quyền với nhạc trong nhà](music-rights.md).

## 12. Đo thành công

| Câu hỏi | Chỉ số | Ngưỡng đi tiếp (đề xuất) |
|---|---|---|
| Có giống đi phòng trà không? | Hỏi trực tiếp sau đêm thử | Đa số khách thử nói có, hoặc nêu được điều còn thiếu |
| Có ở lại không? | Tỉ lệ khách có mặt tới bài cuối | ≥ 50% |
| Có quay lại không? | Tỉ lệ khách đêm một có mặt đêm hai | ≥ 30% |
| Có rủ bạn không? | Tỉ lệ bàn có từ hai người | Chỉ theo dõi |
| Kỹ thuật có ổn không? | Tỉ lệ bài phát được, độ lệch giờ | ≥ 95% lượt phát thành công |

Với 5–10 khách ở đêm thử, các tỉ lệ chỉ để gợi ý. Lời khách nói quan trọng hơn con số.

## 13. Các đợt làm

| Đợt | Kết quả | Điều kiện qua đợt |
|---|---|---|
| **1. Nền backend** | Một show giả đi trọn từ Director tới hai trình duyệt | Hai trình duyệt ở hai bản Realtime cùng nhịp; tắt Director giữa bài, show vẫn chạy |
| **2. Thử sân khấu** | Ba kiểu sân khấu P0 và hai khung cảnh, video YouTube thật | Người xem thử thấy ra không khí, đã thử trên iPhone và Android thật |
| **3. Căn phòng** | Trọn hành trình P0 bằng Next.js, có phòng mở suốt | Xem trọn một đêm trên máy tính và điện thoại |
| **4. Đêm diễn thử** | Hai đêm, 5–10 khách mời, hai khung cảnh khác nhau | Trả lời được các câu ở mục 12 |
| **5a. Cùng nhau** | Các yêu cầu TOG, STB và trang Hậu trường | Có báo cáo thử tải |
| **5b. Trò chuyện** | Các yêu cầu TLK mức P1 | Voice chạy tốt trên iPhone và Android thật; đã thử báo cáo và chặn |
| **5c. Quầy vé** | Các yêu cầu TIX và ADM | Đếm lại sau thử tải: không bán quá, không lệch điểm |
| **5d. Bản thu** | Các yêu cầu REC | Tải một video thật lên, ghép chương trình, hai trình duyệt xem cùng nhịp |
| **6. Mở công khai** | Bốn khung cảnh, trang pháp lý, máy chủ luôn bật | Đã rõ tác quyền, nhãn hiệu, quy định YouTube và quy định về chat |

**Điểm dừng:** nếu đợt 2 hoặc 4 không ra không khí, sửa trải nghiệm hoặc đổi nguồn nhạc trước khi làm đợt 5a.

## 14. Rủi ro

| Rủi ro | Mức | Cách xử lý |
|---|---|---|
| Quảng cáo YouTube phá khoảnh khắc mở màn | Cao | Đo ở đợt 2. Nếu quá tệ: mở màn bằng kiểu Ca sĩ 2D hát, để YouTube cho các bài sau |
| iPhone chặn tự phát có tiếng | Cao | Thử máy thật ở đợt 2; đã có STG-6 dự phòng |
| Tác quyền chưa rõ | Cao | Hỏi VCPMC sớm; song song tìm một ca sĩ hoặc phòng trà nhỏ hợp tác |
| Video bị gỡ hoặc tắt nhúng trước giờ diễn | Trung bình | Kiểm tra lại chương trình trong ngày diễn; STG-8 khi đang diễn |
| Người lạ quấy rối qua chat hoặc voice | Cao | TLK-4 phải có từ ngày đầu; voice chỉ trong bàn mời nhau |
| Chat và voice làm mất không khí nghe nhạc | Trung bình | TLK-5, TLK-6; hỏi riêng về việc này sau đêm thử |
| Phòng vắng, mất không khí | Trung bình | Dồn khách vào ít đêm hẹn giờ; phòng mở suốt cho người ghé ngang |
| Làm backend quá lâu trước khi biết sản phẩm có hay không | Trung bình | Đợt 1 chỉ làm một luồng xuyên suốt, tương tác để đợt 5a, chat và voice để đợt 5b |

## 15. Câu hỏi còn mở

| Câu hỏi | Đang tạm chọn | Cần trả lời trước |
|---|---|---|
| Mở chat cho công chúng ngay, hay chờ hỏi xong về Nghị định 147? | Chờ; đêm thử vẫn dùng được | Đợt 6 |
| Thuê máy chủ luôn bật khi mở công khai? | Có, xem [nơi chạy miễn phí](../architecture/free-deployment.md) | Đợt 6 |
