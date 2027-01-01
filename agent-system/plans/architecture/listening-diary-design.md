# Nhật ký nghe

> **Ngày viết:** 02/01/2027
> **Yêu cầu:** DIA-1 tới DIA-6 trong [PRD](../product/product-requirements.md)

Khách nghe một bài hay trong phòng nhạc, hôm sau không nhớ tên. Thả tim thì phải bấm đúng lúc bài
đang hát. Nhật ký tự ghi lại: **bài nào, nghe lần cuối lúc nào, ở phòng nào**. Từ đó khách thả tim
muộn cũng được, và vào đúng phòng sắp hát lại bài đó.

## 1. Thế nào là đã nghe

Có mặt ít nhất **nửa bài**, giống luật của cuống vé. Ghé qua vài giây thì không tính. Realtime đã đo
việc này cho đêm diễn và gửi một tin mỗi khi hết bài; giờ nó gửi cho cả phòng nhạc 24/7.

- Phòng nhạc phát vòng tròn nên một bài có thể quay lại với cùng mã. Hết bài là khi **mã hoặc giờ
  bắt đầu** đổi, không chỉ mã.
- Khách giả lập không được ghi.

## 2. Một dòng cho mỗi bài, không phải mỗi lần nghe

Người mở nhạc cả ngày nghe khoảng 300 lượt. Ghi từng lượt thì một khách là hơn 100.000 dòng một năm,
mà trang nhật ký chỉ cần biết lần cuối. Nên mỗi khách và mỗi bài có **một dòng**, nghe lại thì sửa
dòng đó: lần cuối, phòng nào, bao nhiêu lần. Số dòng không vượt quá số bài khách biết.

`attendances` giữ nguyên cho cuống vé của đêm diễn. Phòng nhạc không ghi vào đó.

Kafka có thể đưa một tin hai lần. Mỗi tin có giờ hết bài, và chỉ tin **mới hơn lần cuối đã ghi** mới
được cộng, nên số lần nghe không bị đếm đôi.

## 3. Khách quyết định

| Khách muốn | Làm gì |
|---|---|
| Không ghi nữa | Một công tắc trên trang. Tắt là những bài nghe sau đó không được ghi; bài đã ghi vẫn còn |
| Bỏ một bài | Bấm **Bỏ** ở bài đó |
| Xóa hết | Một nút, hỏi lại một lần |

Công tắc nằm ở Director chứ không ở trình duyệt, vì nơi ghi là Director. Nó được đọc trong chính câu
lệnh ghi, nên không có khoảng hở giữa lúc tắt và lúc hết ghi.

Cuống vé vẫn liệt kê bài của đêm diễn khi công tắc tắt: đó là tờ vé, không phải nhật ký.

Chủ nhà tắt cả cơ chế bằng `LISTENING_DIARY=false`: không ghi gì, trang nói rõ là đang tắt.

## 4. Trang nhật ký

Nằm cạnh **Bài yêu thích**, chuyển qua lại bằng hai thẻ trên đầu trang. Thanh điều hướng đã có năm
chỗ, thêm chỗ thứ sáu thì nút trên điện thoại quá nhỏ.

Bài được gom theo ngày: hôm nay, hôm qua, rồi ngày tháng theo giờ của khách. Mỗi bài có tên, người
hát, phòng đã nghe, nút thả tim, và nơi nghe lại được sớm nhất. Câu hỏi "nghe lại ở đâu" dùng chung
một chỗ với Bài yêu thích, nên hai trang không bao giờ trả lời khác nhau.

Thả tim ở đây không cần đêm diễn hay phòng nhạc nào còn mở: dòng nhật ký đã biết bài đó là bài gì.

## 5. Dữ liệu

| Chỗ | Giữ gì |
|---|---|
| `heard_songs` | Khách, bài, tên bài, ca sĩ, tên phòng, lần cuối nghe, số lần. Duy nhất `(guest_id, song_key)` |
| `guests.keeps_diary` | Công tắc của khách, mặc định bật |

Trang hiện 200 bài gần nhất. Bài **90 ngày** không nghe lại thì được
[dọn](housekeeping-design.md), và khách bị quên thì nhật ký mất theo.

## 6. Đã cân nhắc

| Ý | Vì sao không |
|---|---|
| Giữ nhật ký trong trình duyệt | Không biết bài ở phòng khác có phải cùng bài không, và trình duyệt phải tự đo nửa bài |
| Một topic Kafka riêng | Tin "ai đã nghe bài nào" đã có đủ thông tin |
| Mặc định tắt, khách tự bật | Người cần nhật ký là người vừa quên tên bài hôm qua, lúc đó bật thì đã muộn. Trang Riêng tư nói rõ và tắt bằng một lần bấm |
| Thống kê cuối năm "bạn nghe nhiều nhất" | Cần giữ lâu hơn 90 ngày. Để khi có người hỏi |
| Nghe tiếp khi ra sảnh | Đã thiết kế rồi bỏ: iPhone không cho trang web vặn nhỏ video, nên nhạc "vọng qua cửa" chỉ đúng trên một số máy |
