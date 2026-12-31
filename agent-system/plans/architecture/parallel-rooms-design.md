# Nhiều phòng diễn cùng lúc: đo và nâng cấp

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** ROM-7, ROM-8, ROM-9 trong [PRD](../product/product-requirements.md)
> **Nền chung:** [System Design, mục 8](system-design.md). Tài liệu này chỉ nói phần thêm vào.

## 1. Câu hỏi

Mười đêm diễn cùng lúc có chạy tốt không? Khách có vé của nhiều đêm đi từ phòng này sang phòng kia thì sao?

## 2. Đo trước khi sửa

Cùng 5.000 khách, thêm 500 người có vé của mọi phòng và cứ khoảng 4 giây lại đổi phòng. Hai bản Realtime, tất cả trên một máy. Mỗi số là của **phòng chậm nhất**. Cột 10 phòng đo lại sau khi sửa ([báo cáo](../../../tools/load-test/parallel-rooms-report.md)); hai cột kia đo trước.

| | 1 phòng | 10 phòng | 100 phòng |
|---|---|---|---|
| Nâng ly tới lúc người khác thấy, p95 | 478 ms | 285 ms | 494 ms |
| Đổi bài tới lúc khách nhận, p99 | 106 ms | 99 ms | 202 ms |
| Từ gõ cửa tới lúc ở trong phòng, p99 | | 47 ms | 93 ms |
| Tin lạc sang phòng khác | | 0 | 0 |
| CPU cao nhất của một bản Realtime | 96% | 69% | 77% |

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

## 5. Cầm nhịp: một câu cho mọi phòng

Trước đây mỗi bản Director có một goroutine cho mỗi phòng, và goroutine nào cũng tự xin quyền mỗi 3 giây. Đêm diễn xong rồi vẫn bị hỏi thêm 48 giờ, chỉ để chờ tới lúc dọn.

| | Trước | Sau |
|---|---|---|
| Xin và giữ quyền | Mỗi phòng một câu, mỗi 3 giây | Một câu cho mọi phòng, mỗi 2 giây |
| Đọc lại chương trình | Mọi phòng, mỗi 3 giây | Chỉ phòng tới giờ quyết định, hoặc có số bản mới |
| Đêm đã xong | Hỏi tiếp 48 giờ | Không hỏi, tới lúc dọn mới gọi tên |

Đo trên cùng một máy, 1.000 phòng đang mở cùng lúc:

| | Trước | Sau |
|---|---|---|
| Giao dịch mỗi giây trong database của Director | 1.416 | 95 tới 119 |
| CPU của bản Director giữ nhiều phòng nhất | 34% | 3% |
| Lúc không có đêm nào đang diễn | 392 giao dịch mỗi giây | 88 |

- **Bản nào hỏi trước thì giữ gần hết.** Lúc đo là 996 và 4. Ý định đầu tiên là chia đều, nhưng 1.000 phòng chỉ tốn 3% một nhân CPU nên chia thêm là code thừa. Sẽ làm khi có số đo đòi hỏi.
- **Tính đúng không đổi.** Hai bản cùng tưởng mình cầm nhịp thì `revision` vẫn chỉ cho một bản ghi được.
- **Bỏ qua bài** vẫn được nhận ra trong vòng 2 giây ở phía cầm nhịp. Khách thì nhận cue mới ngay, vì đường đó đi qua Kafka chứ không qua người cầm nhịp.

## 6. Kiểm thử

| Cách | Kiểm điều gì |
|---|---|
| Postgres thật | Bốn bản tranh 30 phòng cùng lúc: mỗi phòng đúng một người giữ, không ai kẹt. Lịch hơn 100 đêm không lặp, không sót |
| Trình duyệt giả lập, máy tính và điện thoại | Bảng Phòng khác, sang phòng không xé vé, tải lại trang thì vẫn đứng ở cửa |
| Stack thật | Một khách mua hai vé, đi qua đi lại hai phòng |
| Thử tải | `node tools/load-test/measure.mjs --rooms 10` |

## 7. Chưa biết

- **iPhone thật:** Safari có thể đòi bấm thêm một lần để có tiếng ở phòng mới. Khi đó nút "Bấm để nghe" hiện ra, nhưng chưa thử trên máy thật.
- **Hơn 1.000 phòng cùng diễn.** Bản Realtime nào cũng đọc trạng thái của mọi phòng, xem mức 4 trong [System Design, mục 8.5](system-design.md#85-scale-không-đặt-trần-trong-thiết-kế).
