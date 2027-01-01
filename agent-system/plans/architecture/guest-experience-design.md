# Trải nghiệm của khách: tìm bài, thấy nhau, tìm phòng

> **Ngày viết:** 01/01/2027
> **Yêu cầu:** SNG-1 tới SNG-4, TLK-8 tới TLK-10, FND-1 tới FND-5 trong [PRD](../product/product-requirements.md)

## 1. Khách cần gì mà chưa có

Soi lại từng trang trên máy tính và điện thoại, đối chiếu với những gì người khác đã nghiên cứu:

| Lúc nào | Khách muốn | Trước đây |
|---|---|---|
| Vừa nghe xong một bài hay | Biết bài đó tên gì, giữ lại | Tên biến mất cùng bài hát. Chỉ thả tim được lúc bài đang hát |
| Đang nghe | Biết sắp tới là bài gì để ở lại | Không có chỗ nào xem |
| Khung chat đang đóng | Biết có người vừa nói | Không có dấu hiệu nào. Phòng có người mà như trống |
| Muốn góp lời | Có câu để mở đầu | Một ô trống |
| Ở trang chủ, trên điện thoại | Thấy có những phòng nào, hợp gu mình không | Mỗi phòng cao hơn nửa màn hình, bốn phòng là ba lần cuộn. Không lọc được |
| Tìm ví, vé, bài yêu thích | Bấm một lần | Nằm ở chân trang |

Điều rút ra từ nghiên cứu:

- **Hàng chờ và bài đang phát nên ở cùng một chỗ.** Ubuntu ghép bài đang phát với danh sách trước và sau nó, vì bắt người dùng đổi qua lại giữa hai màn hình làm ứng dụng nhạc khó dùng ([Canonical](https://canonical.com/blog/music-app-focus-on-the-content)).
- **Chuyển động và âm thanh của đám đông làm người xem thấy mình ở cùng người khác** hơn hẳn chỉ đọc chat (thử với 48 người, [Lee và cộng sự, 2025](https://arxiv.org/abs/2503.13121)). Phòng đã có phần này: vỗ tay, đèn, nâng ly. Phần còn thiếu là *biết có người đang nói*.
- **Cảm giác có mặt cùng nhau đi kèm cảm giác gắn bó với khán giả** ([ba buổi hòa nhạc trực tuyến, 2021](https://www.doi.org/10.3389/FPSYG.2021.647929)).
- **Phòng nên tìm được theo dòng nhạc hay tâm trạng**: góp ý lặp lại với các ứng dụng nghe chung như turntable.fm.
- **Vùng bấm nhỏ nhất 24 px, và thứ đang được chọn bằng bàn phím không bị che** ([WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/)). Dự án giữ mức cao hơn: 44 px cho nút chính.

Các nghiên cứu này có cỡ mẫu nhỏ, và không nguồn nào có số liệu về việc khách quay lại. Đúng hay không phải đo bằng [thống kê](statistics-design.md) của chính phòng trà.

## 2. Bài hát trong phòng

Bảng **Bài hát** là một dòng thời gian: bài đã hát, bài đang hát, bài sắp hát, kèm giờ. Mở ra là đứng ngay ở bài đang hát. Bài nào cũng thả tim được, kể cả bài đã qua.

**Tính ở Director.** Danh sách suy ra từ `timeline` bằng một hàm thuần (`Timeline.SetList`), không thêm bảng và không ghi lại gì. Vòng của phòng nhạc 24/7 được nối liền: trước bài đầu của vòng này là bài cuối của vòng trước. Danh sách nhìn trước không quá một vòng, để một bài không hiện hai lần.

**Hai điều không được lộ:**

- Bài hát thêm chỉ có trong danh sách khi đã được hát (FAV-4).
- Chỗ dành cho bài khách xin chỉ hiện "Bài do cả phòng chọn", cho tới 10 giây trước khi hát, là lúc không đổi được nữa. Hiện bài mặc định thì khách tưởng không còn xin được.

Đêm có bán vé thì chỉ người có vé đọc được, cùng luật với sân khấu.

**Không hỏi lại sau mỗi bài.** Cả phòng đổi bài cùng một lúc, nên hỏi lại theo bài sẽ dồn mọi khách vào cùng một giây. Trình duyệt chỉ hỏi khi mở bảng, khi đêm diễn có phiên bản mới, và khi phòng nhạc còn dưới hai bài phía trước. Giữa hai lần hỏi, danh sách tự dời theo đoạn đang diễn mà trình duyệt đã biết, nên đổi đúng lúc sân khấu đổi.

Lúc nghỉ giữa hai bài, phòng nhạc 24/7 báo tên bài sắp hát. Đêm diễn thì không, vì bài sắp tới có thể còn đổi.

API: `GET /api/v1/shows/{showId}/set-list?revision=`.

## 3. Biết có người đang nói

- Nút **Trò chuyện** có số tin chưa đọc khi bảng đang đóng.
- Tin mới nhất hiện một dòng phía trên thanh nút, bấm vào là mở chat.

Luật để không làm phiền người đang nghe:

- Nhiều nhất một dòng mỗi vài giây. Khu đông thì chỉ thấy câu mới nhất, không phải mọi câu.
- Không hiện lúc tắt đèn. Không bao giờ đè lên player: ở màn hình quá thấp thì chỉ còn con số.
- Tắt được riêng ngay trong bảng chat. Tắt chat thì dòng này cũng tắt.
- Tin của người đã chặn và tin của chính mình không được tính.

Ô chat trống có vài câu bấm là gửi. Các câu nằm trong `src/text`, thêm câu là thêm một dòng.

## 4. Tìm phòng ở trang chủ

- Thẻ phòng gọn lại; trên điện thoại hình nằm bên trái, chữ bên phải, bấm chỗ nào trên thẻ cũng vào phòng.
- Thay danh sách tên bài bằng **dòng nhạc**, và lọc được theo dòng nhạc. Dòng nhạc do Director cho biết trong tóm tắt của phòng (`genreKeys`), trình duyệt không đoán. Phòng chơi dòng nhạc đó nhiều nhất đứng đầu, nên chọn Ballad là gặp phòng toàn ballad trước phòng chỉ có một bài.
- Ví, vé, bài yêu thích và thông báo nằm trên một thanh điều hướng, có ở mọi trang ngoài phòng nhạc. Trên điện thoại thanh nằm ở đáy, trong tầm ngón cái.

Trong phòng không có thanh này: ở đó chỉ có sân khấu và những gì làm được với đêm nhạc.

### Tìm bài hát

**Cần gì.** Khách nhớ một bài, không nhớ phòng. Mở từng phòng ra xem danh sách thì chưa nghe đã bỏ về.

Gõ tên bài hoặc ca sĩ, mỗi bài hiện kèm nơi nghe: "Đang hát ở…" hoặc giờ tới lượt, bấm là vào phòng. Không có thì chỉ cách nghe được nó: vào phòng nhận xin bài và dán link.

| Quyết định | Vì sao |
|---|---|
| Tìm ở Director, trên mục lục `show_songs` có sẵn | Trình duyệt không có danh sách bài của mọi phòng, và tải hết về chỉ để tìm thì nặng |
| Bỏ dấu và chữ hoa ở cả hai phía bằng **một hàm trong PostgreSQL** (`plain_words`) | Gõ vội trên điện thoại hay thiếu dấu. Một hàm cho cả chữ lưu và chữ gõ thì hai bên không lệch nhau |
| Mỗi chữ khách gõ phải là **đầu** một chữ trong tên bài hoặc ca sĩ | "an" ra "An" chứ không ra "Lan", mà đang gõ dở vẫn có kết quả |
| Đọc hết mục lục, không thêm chỉ mục và không thêm máy tìm kiếm | Mục lục chỉ giữ bài của phòng đang mở và đêm chưa xong, vài nghìn dòng, đọc hết chừng vài mili giây. Lên hàng trăm nghìn dòng thì thêm chỉ mục `pg_trgm` |
| Không tìm trong đêm có bán vé | Cùng luật với danh sách bài: chỉ người có vé biết đêm đó hát gì |
| Tên bắt đầu bằng chữ đã gõ đứng trước, rồi tới bài nghe được sớm nhất | Khách muốn nghe ngay, không muốn xem bảng xếp theo vần |

Trình duyệt chờ khách ngừng gõ một nhịp ngắn rồi mới hỏi, và bỏ câu trả lời tới muộn của chữ gõ trước.

API: `GET /api/v1/songs?words=`.

## 5. Đã cân nhắc

| Ý | Vì sao không |
|---|---|
| Gộp "Xin bài" vào bảng Bài hát | Hai việc khác nhau: xem và gửi giấy. Từ dòng "Bài do cả phòng chọn" bấm một lần là sang xin bài |
| Ghi lại từng bài đã hát vào bảng riêng | `timeline` đã đủ để tính ra. Chỉ đêm có người đổi giữa chừng mới lệch, và khi đó `timeline` cũng đổi theo |
| Đẩy danh sách qua WebSocket cho cả phòng | Đa số khách không mở bảng này. Gửi cho tất cả là tốn băng thông cho vài người |
| Phím tắt một chữ cái | Dễ bấm nhầm khi đang gõ chat, và WCAG 2.1.4 đòi phải tắt hoặc đổi được. Để sau, khi có người xin |
| Bong bóng thoại trên đầu nhân vật | Khu có tới 200 người, bong bóng sẽ che sân khấu. Một dòng ở một chỗ cố định dễ đọc hơn |
| Lời bài hát chạy theo nhạc | Lời có bản quyền riêng, và chưa có nguồn nào được phép |
