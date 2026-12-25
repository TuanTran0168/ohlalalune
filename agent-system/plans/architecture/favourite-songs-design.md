# Bài yêu thích

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** FAV-1 tới FAV-5 trong [PRD](../product/product-requirements.md)

Khách thả tim bài đang hát. Trang **Bài yêu thích** cho biết bây giờ nghe lại bài đó ở đâu, và khi có đêm diễn sắp tới hát bài đó thì khách được báo.

## 1. Thế nào là cùng một bài

Mỗi lần diễn có mã riêng, nên không dùng mã đó được. Hai lần diễn là cùng một bài khi **cùng nguồn phát**: cùng bản thu, cùng video YouTube từ cùng một giây, hay cùng bản phối của ban nhạc nhà. Đây cũng là cách phòng nhạc 24/7 nhận ra bài đang phát khi quản lý đổi danh sách.

Tên bài không dùng để so, vì hai bản thu khác nhau có thể trùng tên. Tên và ca sĩ chỉ được chép lại lúc thả tim để hiện trên trang.

Luật nằm ở một chỗ trong Director (`show.Source.SongKey`). Trình duyệt không biết luật này: nó hỏi "trong đêm này tôi thích bài nào" và nhận về mã lần diễn.

## 2. Tìm bài trong mọi phòng

Danh sách bài của một đêm nằm trong cột `timeline` dạng JSON, không tìm ngược được. Bảng `show_songs` là **mục lục**: bài nào có ở đêm nào. Nó được ghi trong cùng giao dịch với đêm diễn, nên không bao giờ lệch. Đêm diễn xong hay bị hủy thì mục lục của đêm đó được xóa.

**Bài hát thêm không lộ.** Mục lục chỉ lấy từ những gì mọi khách đều đọc được. Bài hát thêm vào đó khi cả phòng đã xin được nó.

**Bài vừa vào phòng cũng thả tim được.** Director giữ câu trả lời một giây để chịu tải, nên trình duyệt có thể biết phòng đổi bài trước Director. Trình duyệt gửi kèm số phiên bản nó đang thấy. Bản Director giữ mà cũ hơn thì đọc lại, một lần cho mọi khách cùng hỏi.

## 3. Báo cho khách

`Herald` đã đi hỏi "ai cần được báo gì" mỗi 30 giây. Bài yêu thích là câu hỏi thứ năm, loại tin `favourite_song`, có công tắc như các loại khác.

Dễ sai nhất ở đây là **làm phiền**, nên:

- Chỉ báo về đêm diễn có giờ, không báo về phòng nhạc 24/7. Phòng nhạc phát lại một bài nhiều lần mỗi ngày.
- Chỉ báo đêm diễn trong 7 ngày tới.
- **Mỗi khách nhiều nhất một tin loại này trong 24 giờ**, về đêm gần nhất.
- Không báo cho người đã có vé hay đã bấm "Nhắc tôi" ở đêm đó, vì họ biết rồi. Không báo về đêm đã hết chỗ.
- Qua thư thì tắt sẵn. Khách để lại địa chỉ để được nhắc lịch, không phải để nhận gợi ý.

## 4. Nghe lại ở đâu

Với mỗi bài, Director chọn nơi nghe được sớm nhất. Phòng nhạc thì tính từ `timeline` ra lúc bài đó tới lượt. Đêm diễn chưa mở màn thì trả về giờ mở màn, vì không ai chỉ vào nghe một bài. Đang hát thì vào là nghe được ngay.

## 5. Dữ liệu

| Bảng | Giữ gì |
|---|---|
| `favourite_songs` | Khách, bài, tên bài và ca sĩ lúc thả tim. Tối đa 100 bài một khách, mất cùng khách |
| `show_songs` | Mục lục bài của những đêm chưa xong |
| `notices.subject` | Tên bài mà tin nói tới, trống với các loại tin khác |

## 6. Đã cân nhắc

| Ý | Vì sao không |
|---|---|
| Hiện bao nhiêu người thích một bài | Biến phòng trà thành bảng xếp hạng. Tim là chuyện riêng của khách |
| Báo ngay lúc bài sắp hát | Khách vào giữa đêm, và phòng nhạc sẽ báo cả ngày |
| Thêm trường vào nội dung sân khấu | Hai dịch vụ và mọi trình duyệt phải đổi theo, chỉ để so một mã |
