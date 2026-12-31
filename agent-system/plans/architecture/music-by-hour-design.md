# Nhạc theo giờ, theo chủ đề và theo dòng nhạc

> **Ngày viết:** 31/12/2026. Yêu cầu: ROM-10 tới ROM-13 trong [PRD](../product/product-requirements.md).

## 1. Cần gì

Phòng 24/7 hát suốt ngày đêm nhưng lúc nào cũng như lúc nào: bảy giờ sáng và nửa đêm nghe cùng một kiểu nhạc. Quán nhạc thật thì sáng acoustic, chiều bossa, tối ballad, khuya jazz.

Người quản lý chia ngày thành các **buổi**. Mỗi buổi có tên (chủ đề), vài dòng nhạc và một khung cảnh. Máy chủ lo phần còn lại: tới giờ thì phòng đổi nhạc và đổi cảnh cho mọi người cùng lúc.

Bật tắt được cho từng phòng. Tắt thì phòng hát mọi bài như trước, các buổi đã soạn vẫn còn đó.

## 2. Các cách đã cân nhắc

| Cách | Được | Mất | Chọn |
|---|---|---|---|
| Mỗi buổi là một phòng riêng, tới giờ thì đóng mở | Không phải viết gì mới | Khách bị đuổi khỏi bàn mỗi lần đổi buổi | |
| Tới giờ, Director soạn danh sách mới cho phòng | Vòng nhạc ngắn | Director tắt đúng lúc đó thì buổi sáng vẫn hát nhạc khuya. Trái với ROM-4 | |
| **Một vòng dài đúng 24 giờ, xếp sẵn cả ngày** | Tới giờ là đổi, không cần ai làm gì. Vẫn là `mode: loop` đang có | Dòng thời gian dài hơn, xem mục 5 | ✔ |

Vòng dài đúng 24 giờ thì ngày nào cũng rơi vào cùng giờ. Giờ của phòng trà là giờ Việt Nam: không có giờ mùa hè, nên 24 giờ luôn đúng là một ngày.

## 3. Xếp một ngày

```txt
mở phòng lúc 14:20
│
├ 14:20  Chiều bossa      phần còn lại của buổi đang diễn ra
├ 18:00  Tối ballad
├ 23:00  Khuya jazz
├ 06:00  Sáng acoustic
├ 11:00  Chiều bossa      phần đầu của buổi, tới 14:20 ngày mai
└ quay lại từ đầu
```

Trong mỗi buổi, các bài thuộc dòng nhạc của buổi được xếp như [phòng 24/7](music-rooms-design.md#3-xếp-bài): hai nửa không trộn vào nhau, nên bài không quay lại quá sớm.

- **Buổi sau bắt đầu đúng giờ.** Xếp tới khi không bài nào còn vừa, rồi chia đều số giây thừa cho các quãng nghỉ của buổi đó. Không bài nào bị cắt giữa chừng.
- **Khúc quá ngắn không vừa bài nào** (mở phòng lúc 17:58) thì nhường thời gian cho buổi kế tiếp.
- **Đổi bài khi phòng đang có khách:** bài đang hát được đặt lên đầu ngày mới, tại đúng lúc nó bắt đầu. Bài đó lỡ kéo qua giờ đổi buổi thì buổi sau bắt đầu ngay khi nó hết.
- **Buổi không có bài nào** thuộc dòng nhạc của mình thì bị từ chối ngay khi lưu.

## 4. Dòng nhạc

Danh mục nằm ở [`contracts/genres.json`](../../../contracts/genres.json), như khung cảnh và cử chỉ. Bài của ban nhạc nhà biết sẵn dòng nhạc của mình; bản thu và video thì người quản lý chọn. Khách thấy dòng nhạc cạnh tên người hát.

## 5. Hợp đồng

Ba trường **không bắt buộc**, nên phiên bản của tin nhắn giữ nguyên:

| Nơi | Trường | Để làm gì |
|---|---|---|
| Dòng thời gian | `dayParts`: `offsetMilliseconds`, `theme`, `sceneryKey` | Buổi bắt đầu sau cùng quyết định chủ đề và khung cảnh |
| Lệnh sân khấu | `theme` | Trình duyệt chỉ việc hiện ra |
| Bài hát | `genreKey` | Như trên |

Các buổi nằm một chỗ, không lặp lại ở từng đoạn: một ngày có tới hai nghìn đoạn. Go và Rust cùng tính ra một buổi từ cùng dữ liệu, giữ bằng ca mẫu `fixtures/timeline/day-parts.json`.

**Kích thước.** Một ngày dài gấp bốn lần một vòng cũ, còn Kafka chỉ nhận tin dưới 1 MB. Vì vậy một ngày có tối đa 1.000 lượt hát; bài ngắn hơn mức đó thì bị từ chối. Trường hợp xấu nhất được một bài test đo. Trình duyệt không nhận dòng thời gian, chỉ nhận lệnh sân khấu, nên không nặng thêm.

## 6. Khách thấy gì

- Trong phòng: chủ đề của buổi trên thanh đầu, cạnh tên bài.
- Bảng **Phòng khác** và trang chủ: chủ đề đang diễn ra, và các buổi còn lại trong ngày theo giờ trên máy của khách.
