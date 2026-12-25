# Phòng nhạc 24/7

> **Ngày viết:** 25/12/2026. Yêu cầu: mục ROM trong [PRD](../product/product-requirements.md).

## 1. Cần gì

Mở được **nhiều** phòng nhạc chạy suốt ngày đêm. Người quản lý chọn các bản thu, máy chủ lo phần còn lại: xếp thứ tự, giữ cho mọi người nghe cùng một chỗ, và đổi danh sách bài mà không phải đóng phòng.

Hệ thống đã có `mode: loop`: một dòng thời gian lặp lại, không cần ai điều khiển. Thiết kế này dùng lại đúng thứ đó, nên **Realtime và hợp đồng Kafka không đổi**.

## 2. Các cách đã cân nhắc

| Cách | Được | Mất | Chọn |
|---|---|---|---|
| Một "DJ" chọn bài kế tiếp mỗi khi hết bài | Thứ tự không bao giờ lặp | Cần một tiến trình sống suốt cho mỗi phòng; nó chết thì phòng im. Mỗi bài là một lần ghi DB và phát tin | |
| **Xếp sẵn một vòng dài rồi cho lặp** | Tắt hết Director nhạc vẫn chạy. Bài đang hát tính ra từ đồng hồ, không cần lưu | Sau vài giờ thứ tự lặp lại | ✔ |
| Trình duyệt tự xáo bài | Không tốn máy chủ | Mỗi người nghe một bài, mất ý nghĩa của căn phòng | |

## 3. Xếp bài

Một vòng gồm nhiều **lượt**; mỗi lượt có đủ mọi bài. Số lượt đủ để vòng dài khoảng 6 giờ, tối đa 240 lần hát.

Yêu cầu: một bài không quay lại quá sớm, **kể cả ở chỗ vòng cuối nối vào vòng đầu**. Xáo ngẫu nhiên từng lượt không bảo đảm được điều đó: bài cuối lượt này có thể là bài đầu lượt sau.

Cách làm: chia các bài thành hai nửa cố định. Mỗi lượt xáo riêng từng nửa, rồi hát nửa đầu trước, nửa sau sau.

```txt
lượt 1:  [ C A B ] [ F D E ]
lượt 2:  [ B C A ] [ E F D ]     giữa hai lần hát một bài luôn có ít nhất nửa số bài kia
```

Trong mỗi nửa, hai bài liền nhau tránh cùng một người trình bày khi có thể. Hạt giống ngẫu nhiên được lưu theo phòng, nên thứ tự tính lại được.

## 4. Đổi bài mà không đóng phòng

Người quản lý thêm, bớt bài lúc phòng đang có khách.

- **Bài đang hát vẫn còn trong danh sách:** cả vòng mới được *xoay* để bắt đầu bằng chính bài đó, và mốc giờ của vòng mới là lúc bài đó bắt đầu. Vì vòng là một đường tròn, xoay không làm hỏng khoảng cách giữa các bài. Khách không nghe thấy gì khác.
- **Bài đang hát bị bỏ:** bài dừng, phòng nghỉ vài giây rồi vào vòng mới.
- Khung cảnh đang có cũng được xoay lên đầu, để phòng không đổi cảnh giữa bài.

Trình duyệt nhận ra một bài bằng mã của đoạn và mã của bài. Vì vậy bài đang hát giữ mã cũ, còn mọi đoạn khác có mã mới theo số phiên bản: mã trùng sẽ khiến trình duyệt tưởng bài cũ vẫn đang hát.

Hai người cùng sửa một phòng: người lưu sau nhận lỗi `changed_elsewhere` thay vì ghi đè. Yêu cầu mang theo số phiên bản mà họ đang nhìn thấy.

## 5. Phòng mở nhiều tháng

Đêm diễn kết thúc thì mọi thứ của nó được dọn. Phòng 24/7 không kết thúc, nên thứ gì chỉ tăng sẽ thành sự cố:

| Thứ tăng mãi | Hậu quả | Cách xử lý |
|---|---|---|
| Bàn không còn ai ngồi | Nằm mãi trong PostgreSQL, trong topic nén và trong bộ nhớ của **mọi** bản Realtime | Bàn trống quá 24 giờ bị xóa và rút khỏi Kafka |
| Ghế của khách bỏ đi | Bàn không bao giờ trống | Đã có: ghế được trả sau 12 giờ không thấy khách |
| Khoảnh khắc, cuống vé | Ghi vô hạn | Đã có: phòng mở suốt không ghi |

Xóa bàn và ngồi vào bàn có thể xảy ra cùng lúc. Cả hai đều khóa dòng của bàn trước, nên hoặc khách ngồi được và bàn ở lại, hoặc khách nhận "không tìm thấy bàn".

## 6. Dữ liệu và API

Bảng `rooms`: phòng (`show_id`), hạt giống, và danh sách đã chọn (`jsonb`, cùng dạng với chương trình tự soạn). Bản thu mà phòng dùng nằm trong `show_recordings` như mọi show, nên không xóa được khi phòng còn mở.

| API | Việc |
|---|---|
| `GET /api/v1/staff/rooms` | Các phòng đang mở, kèm danh sách bài và số phiên bản; phòng mở từ tệp thì không có danh sách |
| `POST /api/v1/staff/rooms` | Mở phòng mới; nhạc chạy ngay |
| `PUT /api/v1/staff/rooms/{showId}` | Đổi tên, khung cảnh, bài |
| `PUT /api/v1/staff/rooms/{showId}/company` | Mời [khách giả lập](company-design.md) cho phòng đỡ vắng |
| `POST /api/v1/staff/shows/{showId}/cancellation` | Đóng phòng (đã có) |

Giới hạn: 50 bài mỗi phòng, 20 phòng. Mỗi khách tải danh sách bài và ánh sáng của cả phòng khi vào; 50 bài khoảng 40 KB.

## 7. Chưa làm

- **Xin bài trong phòng 24/7.** Cần một tiến trình quyết định theo từng bài, tức là bỏ ưu điểm "không cần ai điều khiển". Làm khi có người hỏi.
- **Lịch theo giờ trong ngày** (sáng nhạc nhẹ, khuya ballad). Mở hai phòng khác nhau đã đủ gần.
