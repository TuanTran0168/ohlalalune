# Nhiều phòng diễn cùng lúc: đo và nâng cấp

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** ROM-7, ROM-8, ROM-9 trong [PRD](../product/product-requirements.md)
> **Nền chung:** [System Design, mục 8](system-design.md). Tài liệu này chỉ nói phần thêm vào.

## 1. Câu hỏi

Mười đêm diễn cùng lúc có chạy tốt không? Khách có vé của nhiều đêm đi từ phòng này sang phòng kia thì sao?

## 2. Đo trước khi sửa

Cùng 5.000 khách, thêm 500 người có vé của mọi phòng và cứ khoảng 4 giây lại đổi phòng. Hai bản Realtime, tất cả trên một máy. Mỗi số là của **phòng chậm nhất**.

| | 1 phòng | 10 phòng | 100 phòng |
|---|---|---|---|
| Nâng ly tới lúc người khác thấy, p95 | 478 ms | 309 ms | 494 ms |
| Đổi bài tới lúc khách nhận, p99 | 106 ms | 164 ms | 202 ms |
| Từ gõ cửa tới lúc ở trong phòng, p99 | | 81 ms | 93 ms |
| Tin lạc sang phòng khác | | 0 | 0 |
| CPU cao nhất của một bản Realtime | 96% | 66% | 77% |

**Kết luận: phần phát nhạc và tương tác không cần sửa.** Mỗi phòng đã là một task riêng, không phòng nào chờ phòng nào. Chia cùng số khách ra nhiều phòng còn nhẹ hơn, vì mỗi tiếng vỗ tay chỉ phải gửi cho ít người hơn.

Thứ hỏng nằm ở chỗ khác:

| # | Vấn đề | Tìm ra bằng cách nào |
|---|---|---|
| 1 | Lịch diễn chỉ liệt kê 100 đêm sớm nhất. Đêm thứ 101 vẫn diễn nhưng không ai thấy | Bài đo 100 phòng không tìm được phòng cuối |
| 2 | Muốn sang phòng khác phải: về trang đầu, tìm phòng, bấm vào, xé vé lần nữa | Đi thử |
| 3 | Khách không có chỗ nào xem mình đang giữ vé của những đêm nào | Đi thử |
| 4 | Director hỏi quyền cầm nhịp bằng một câu SQL cho **mỗi phòng**, mỗi 3 giây, ở **mỗi bản** | Đọc code, đo ở mục 5 |

## 3. Đổi phòng từ trong phòng

Trong phòng có thêm bảng **Phòng khác**: đêm mình có vé, rồi phòng nhạc 24/7 kèm bài đang hát. Bấm một cái là sang, không xé vé lại.

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant D as Director
  participant R as Realtime
  B->>D: Vé của tôi, và lịch diễn
  B->>R: Rời phòng A
  B->>D: Xin vào phòng B
  Note over D: Kiểm vé, như mọi lần vào
  D-->>B: Thẻ vào phòng B
  B->>R: Vào phòng B
  R-->>B: Bài đang hát, đúng giây đang hát
```

- **Không có đường tắt nào ở backend.** Đổi phòng là rời một phòng và vào phòng khác, với đủ kiểm tra vé. Một "lệnh đổi phòng" riêng sẽ là đường thứ hai phải giữ đúng luật như đường thứ nhất.
- **Bàn được giữ.** Quay lại phòng cũ thì vẫn ngồi chỗ cũ, theo luật giữ bàn sẵn có.
- **Tính đã nghe bài.** Thời gian ở phòng nào chỉ tính cho phòng đó. Mỗi bài cần có mặt ít nhất nửa bài, như trước.
- **Một khách, nhiều tab** vẫn được, mỗi tab một phòng. Thẻ vào cửa là của từng phòng.

## 4. Lịch không có trần

`GET /api/v1/shows` trả 100 đêm và `nextPage` nếu còn. Trang sau hỏi bằng `?after=<showId>`: Director tìm tiếp từ sau đêm đó theo giờ diễn, nên thêm hay bớt đêm giữa hai lần hỏi không làm lặp hay sót. Mỗi trang được giữ trong bộ nhớ một giây như trước.

`GET /api/v1/tickets` trả các đêm chưa xong mà khách đang có vé. Trang đầu cũng dùng nó.

## 5. Cầm nhịp theo lô

Trước đây mỗi bản Director có một goroutine cho mỗi phòng, và goroutine nào cũng tự xin quyền mỗi 3 giây. Hai bản, 1.000 phòng: gần 700 câu ghi mỗi giây chỉ để nói "vẫn là tôi".

| | Trước | Sau |
|---|---|---|
| Xin và giữ quyền | Mỗi phòng một câu | Một câu cho mọi phòng, mỗi 3 giây |
| Đọc lại chương trình | Mọi phòng, mỗi 3 giây | Chỉ phòng tới giờ quyết định, hoặc vừa có người đổi |
| Chia việc giữa các bản | Bản nào hỏi trước lấy hết | Mỗi bản giữ tối đa phần của mình |

