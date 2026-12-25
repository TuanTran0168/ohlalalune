# Thống kê và xem lại buổi nhạc

> **Trạng thái:** Đã xây.
> **Ngày viết:** 25/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (STA-1 tới STA-6), [Nghe lại đêm cũ](room-memory-design.md)

Chủ phòng trà hỏi hai câu:

1. **Đêm đó diễn ra thế nào?** Đông nhất lúc nào, phòng vỡ òa ở bài nào, khách về ở bài nào.
2. **Phòng trà dạo này ra sao?** Tuần này so với tuần trước, giờ nào đông, bài nào được nghe nhiều.

Cả hai đều trả lời bằng dữ liệu đã đi qua hệ thống. Không thêm mã theo dõi nào vào trình duyệt.

## 1. Ý chính

1. **Đếm cả phòng, không theo dõi từng khách.** Không trang nào cho biết một khách đã làm gì. Nội dung chat không được lưu, chỉ đếm số tin.
2. **Gộp lúc ghi, không gộp lúc xem.** Số theo giờ được cộng dồn trong chính lệnh ghi khoảnh khắc. Trang tổng quan đọc vài chục nghìn dòng thay vì hàng triệu.
3. **Tin tới hai lần thì vẫn đếm một lần.** Kafka có thể gửi lại, và các bản Realtime cố ý gửi trùng.
4. **Một trang là một ảnh chụp.** Mọi con số trên một trang được đọc trong cùng một transaction `REPEATABLE READ`, nên tổng luôn khớp với các phần.

## 2. Đường đi

```mermaid
flowchart LR
  realtime["Realtime × N"] -->|"nhịp phòng<br/>mỗi 2 giây"| moments[["Kafka<br/>room.moment"]]
  realtime -->|"tin chat"| chat[["Kafka<br/>chat.message"]]
  moments --> director["Director × N"]
  chat -->|"chỉ đếm"| director
  director --> raw[("show_moments<br/>show_messages<br/>từng vài giây")]
  director -->|"cùng một lệnh ghi"| hours[("show_hours<br/>từng giờ, từng bài")]
  raw -->|"một buổi nhạc"| report["Trang của một buổi"]
  hours -->|"7, 30, 90 ngày"| overview["Trang tổng quan"]
```

| Bảng | Mỗi dòng là | Giữ bao lâu |
|---|---|---|
| `show_moments` | 2 giây của một phòng | Đêm diễn: mãi, vì còn nghe lại. Phòng nhạc 24/7: 2 ngày |
| `show_messages` | Số tin chat trong 10 giây | Như trên |
| `show_hours` | Một giờ, một phòng, một bài | Mãi |
| `performed_songs` | Một bài từng nằm trong chương trình | Mãi. Phòng nhạc đổi bài thì bài cũ vẫn còn tên |
| `count_progress` | Đã đếm tới đâu trong mỗi partition chat | Một dòng mỗi partition |

## 3. Khoảnh khắc, thêm hai điều

[Khoảnh khắc](room-memory-design.md) có sẵn chỉ được gửi khi có người vỗ tay hay bật đèn. Phòng ngồi yên lắng nghe thì không có gì. Vì vậy:

- **Có người trong phòng thì cứ tròn 10 giây có một khoảnh khắc**, dù không ai làm gì. Số khách ở các mốc này nhân 10 giây chính là thời gian nghe.
- **Khoảnh khắc mang theo `performanceId`**, bài đang trên sân khấu. Realtime biết chắc điều này; Director tính lại sau thì có thể sai khi phòng vừa đổi bài.
- **Phòng nhạc 24/7 cũng được ghi.** Phòng không có ai thì không gửi gì.

Hai trường mới đều không bắt buộc, nên bản Realtime cũ và Director mới chạy cùng nhau được. Khoảnh khắc từ trước thay đổi này không vào thống kê theo giờ.

## 4. Đếm đúng một lần

**Khoảnh khắc** có khóa `(show_id, at)`. Lệnh ghi có hai bước trong một câu SQL:

```sql
WITH fresh AS (INSERT INTO show_moments … ON CONFLICT DO NOTHING RETURNING …)
INSERT INTO show_hours … SELECT … FROM fresh GROUP BY …
ON CONFLICT … DO UPDATE SET audience_seconds = show_hours.audience_seconds + EXCLUDED.audience_seconds …
```

Chỉ những dòng thật sự mới đi vào tổng. Tin trùng, trong cùng lô hay ở lô khác, không cộng thêm gì.

**Tin chat** không có dòng nào được lưu để so trùng, và cũng không nên lưu. Director ghi **vị trí đã đếm tới** của partition vào Postgres, trong cùng transaction với số đếm. Kafka gửi lại một lô thì những tin trước vị trí đó bị bỏ qua. Nếu topic bị tạo lại từ đầu, vị trí nhỏ hơn nhưng giờ gửi mới hơn mọi tin đã đếm, nên vẫn được đếm.

**Đã cân nhắc và không dùng:**

| Phương án | Vì sao không |
|---|---|
| Kho phân tích riêng (ClickHouse) | Thêm một database để chạy và trả tiền. `show_hours` của 10 phòng trong một năm khoảng 350 nghìn dòng, Postgres dư sức |
| `MATERIALIZED VIEW` làm mới mỗi vài phút | Mỗi lần làm mới là tính lại từ đầu, và dữ liệu thô của phòng nhạc phải giữ mãi |
| Realtime tự cộng số theo giờ | Bản nào sập là mất số. Kafka giữ lại được, Realtime thì không |

## 5. API

| Phương thức | Đường dẫn | Trả về |
|---|---|---|
| `GET` | `/api/v1/staff/statistics?days=7` | 7, 30 hoặc 90 ngày: tổng và kỳ trước đó, từng ngày, giờ trong tuần, bài nghe nhiều, các buổi nhạc |
| `GET` | `/api/v1/staff/shows/{showId}/statistics` | Một buổi: đường khách, vỗ tay và chat, các lúc đáng nhớ, từng bài, bài được xin, chương trình đã đổi gì |
| `GET` | `/api/v1/staff/shows/{showId}/memory` | Nghe lại một đêm đã diễn, không cần cuống vé |

- Cần quyền `view_house`. Ngày và giờ theo giờ Việt Nam.
- Với phòng nhạc 24/7, "một buổi" là 24 giờ gần nhất.
- Đường cong tự chọn bước thời gian (10 giây tới 10 phút) để luôn có dưới 180 điểm. Khoảng trống được điền số 0 bằng `generate_series`, không để trình duyệt đoán.

## 6. Ý nghĩa của từng con số

| Con số | Cách tính | Cần biết |
|---|---|---|
| Giờ nghe | Số khách × thời gian họ có mặt | Khách mở mà không nghe vẫn được tính |
| Đông nhất | Số khách cùng lúc cao nhất | |
| Giây vỗ tay | Độ rộn ràng (0 tới 1) × thời gian | Phòng 10 người vỗ hết mình bằng phòng 1.000 người vỗ hết mình, nên so được với nhau |
| Khách, khách quay lại | Người nghe ít nhất nửa bài của một đêm diễn; quay lại là từ hai đêm trở lên | Phòng nhạc 24/7 không ghi ai đã tới |
| Khách ở lại nghe từng bài | Số người nghe ít nhất nửa bài đó | |

## 7. Kiểm thử

- Domain Rust: khoảnh khắc yên lặng ở mốc 10 giây, và không có gì khi phòng trống.
- PostgreSQL: tin trùng trong một lô và giữa hai lô, hai Director ghi cùng lúc, chat gửi lại, topic tạo lại, đêm trống, kỳ trước, đổi ngày lúc nửa đêm Việt Nam.
- Tốc độ, `go test -bench Statistics ./internal/adapters/postgres`: 10 phòng trong một năm (khoảng 350 nghìn dòng `show_hours`) và 43 nghìn khoảnh khắc trong 24 giờ của một phòng. Trên máy phát triển, trang 90 ngày mất khoảng 0,11 giây, trang một phòng khoảng 0,11 giây. Gộp `show_hours` trước rồi mới nối bảng khác đã giảm trang 90 ngày từ 0,35 giây.
- Trình duyệt: cỡ máy tính và điện thoại, đọc được bằng bảng khi không xem được biểu đồ.
- Cả hệ thống: vỗ tay và chat trong một phòng, rồi thấy đúng ở trang thống kê.
