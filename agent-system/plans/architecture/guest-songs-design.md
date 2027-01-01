# Xin bài trong phòng nhạc 24/7

> **Ngày viết:** 01/01/2027. Yêu cầu: mục ASK trong [PRD](../product/product-requirements.md). Phòng nhạc nói chung: [phòng nhạc 24/7](music-rooms-design.md) và [nhạc theo giờ](music-by-hour-design.md).

## 1. Cần gì

Khách đang ngồi nghe muốn cả phòng nghe một bài nào đó. Họ có hai cách:

- **Chọn một bài của phòng.** Bài lên ngay sau bài đang hát, không phải chờ tới lượt.
- **Dán một đường link**, từ YouTube hay nơi khác.

Ba điều không được hỏng: mọi người vẫn nghe cùng một chỗ, tắt hết Director nhạc vẫn chạy, và phòng hát theo giờ vẫn đổi buổi đúng giờ. Không ai xin thì nhạc chạy như trước.

## 2. Chèn vào dòng thời gian

Trước đây tính năng này bị gác lại vì tưởng phải có một tiến trình quyết định theo từng bài. Hóa ra không cần: mọi quyết định xảy ra **đúng lúc khách bấm xin**.

| Cách | Được | Mất | Chọn |
|---|---|---|---|
| "DJ" canh mỗi khi hết bài, lấy bài từ hàng chờ | Dễ hình dung | Mỗi phòng cần một tiến trình sống suốt; nó chết thì bài xin không bao giờ tới | |
| **Chèn bài vào dòng thời gian ngay khi khách xin** | Lưu xong là xong. Director tắt sau đó, bài vẫn lên đúng giờ. Realtime và cách đồng bộ không đổi | Phải giữ bản gốc của vòng để trả lại | ✔ |
| Một hàng chờ nằm ngoài dòng thời gian, trình duyệt tự ghép | Không đổi timeline | Mỗi người ghép một kiểu | |

Hàm `ServeGuests` (domain `show`) dựng lại vòng từ ba thứ: **đoạn đang diễn**, **hàng chờ**, và **vòng gốc của nhà**. Xin thêm, rút lại, nhân viên bỏ bài hay nhà đổi chương trình đều gọi đúng hàm này với hàng chờ khác nhau, nên không có bốn cách sửa timeline khác nhau.

```txt
vòng gốc:   A · B · C · D · …
đang hát A, khách xin X rồi Y:
            A · X · Y · B · C · D · …
```

- Đoạn đang diễn giữ nguyên mã và giờ bắt đầu, nên trình duyệt không nghe thấy gì.
- Đang nghỉ giữa hai bài thì bài vừa được giới thiệu vẫn hát, khách xin đứng sau bài đó.
- Vòng gốc nằm ở cột `shows.house_timeline`. Hát xong hết bài xin, việc dọn dẹp mỗi giờ đặt vòng gốc trở lại. Cột trống nghĩa là phòng đang chạy như thường.

### Phòng hát theo giờ

Một vòng ở đây dài đúng 24 giờ. Chèn thêm 4 phút mà không bù thì từ mai buổi nào cũng trễ 4 phút. Vì vậy bài xin **lấy chỗ** của bài khác trong cùng buổi:

1. Bỏ bài vừa khít nhất cho tới khi đủ chỗ.
2. Phần dư chia đều vào các quãng nghỉ của buổi, mỗi quãng dài thêm nhiều nhất 30 giây.
3. Buổi sắp hết, không xếp nổi, thì bài sang đầu buổi sau. Khách thấy ngay giờ bài sẽ lên.

Các buổi khác giữ nguyên từng giây. Test kiểm trên nhiều ngày ngẫu nhiên: tổng luôn là 24 giờ và buổi nào cũng bắt đầu đúng giờ.

## 3. Nguồn nhạc là một chiến lược

Mỗi nơi có nhạc là **một plug-in hai nửa**. Thêm một nguồn không đụng tới hàng chờ, timeline, Realtime hay giao diện.

```txt
contracts/music-providers.json     danh mục: khóa, tên, có phát được trong phòng không
        │
        ├── Director   adapters/musicproviders/<nguồn>.go
        │              nhận ra địa chỉ → mã bài → hỏi tên bài, tác giả, độ dài
        │
        └── Lounge     playback/providers/<nguồn>.ts
                       mở trình phát, phát, tua, chỉnh tiếng
```

| Nguồn | Nhận ra link | Phát trong phòng | Vì sao |
|---|---|---|---|
| YouTube | ✔ | ✔ | Có trình phát nhúng điều khiển được |
| SoundCloud | ✔ | ✔ | [Trình phát nhúng](https://developers.soundcloud.com/docs/api/html5-widget) cho tua và chỉnh tiếng |
| Vimeo | ✔ | ✔ | [Trình phát nhúng](https://github.com/vimeo/player.js) cho tua và chỉnh tiếng, và cho biết độ dài |
| Spotify | ✔ | | [Chính sách](https://developer.spotify.com/policy) cấm phát một nguồn cho nhiều người nghe cùng lúc |
| Zing MP3, NhacCuaTui, Apple Music | ✔ | | Không tìm thấy trình phát nhúng công khai điều khiển được |
| File nhạc ở một trang bất kỳ | | | Không biết ai giữ quyền, và trang đó thấy địa chỉ mạng của mọi khách |

Nguồn **nhận ra nhưng không phát được** vẫn có ích: máy chủ đọc tên bài từ link, gợi ý bài giống tên trong phòng, và mở sẵn trang tìm bài đó trên YouTube. Khách được nói rõ vì sao, thay vì một câu "link không hợp lệ".

Không tìm cách lấy nhạc từ nơi không cho phép. Nếu sau này nơi đó mở trình phát, thêm nửa bên Lounge và đổi một dòng trong danh mục.

**YouTube giữ kiểu nguồn riêng** (`youtube`) vì đã có luật riêng: không đè lên khung, không tách tiếng. Các nguồn khác dùng chung kiểu `embedded` gồm `provider` và `trackId`, với cùng những luật đó.

### Nhân viên dán link cho chương trình của nhà

Người quản lý chọn nhạc cho cả phòng, nên cần đúng những nguồn mà khách có. Hai bên dùng chung plug-in và trình phát ở trên: thêm một nguồn là cả hai cùng có.

| | Khách xin bài | Nhân viên soạn chương trình |
|---|---|---|
| Hỏi link ở | `POST /shows/{showId}/guest-songs/links` | `POST /staff/links` |
| Tên bài | Lấy từ nguồn, khách không sửa được | Lấy từ nguồn, nhân viên sửa được: tên kênh thường không phải tên người hát |
| Độ dài | 1 tới 10 phút | 10 giây tới 20 phút |
| Số lần hỏi | 20 mỗi phút | 60 mỗi phút, ở hàng đợi riêng của nhân viên |
| Lưu bằng | Mã bài trong timeline | `videoId` cho YouTube, `provider` và `trackId` cho nơi khác |

Đêm có bài từ bất kỳ nguồn nào ở đây đều **không bán vé được**: trình phát là của người khác, nhà không thu tiền ở cửa vào đó.

#### Dán cả loạt

Lập phòng 24/7 cần vài chục bài. Dán từng link thì mỗi bài phải chờ, sửa tên, bấm thêm, nên ô dán nhận nhiều dòng.

| Việc | Cách làm | Vì sao |
|---|---|---|
| Đọc chữ dán vào | Lấy ra các địa chỉ, bỏ chữ xen giữa và link trùng | Danh sách thường chép từ tin nhắn, có số thứ tự và tên bài |
| Hỏi máy chủ | Lần lượt từng link, qua `POST /staff/links` sẵn có | Không cần API mới, và giới hạn 60 lần mỗi phút vẫn đúng cho từng link |
| Thử phát | Một trình phát, lần lượt từng bài, luôn nhìn thấy được | YouTube không cho trình phát ẩn; mở 50 trình phát một lúc thì máy đứng |
| Bài chưa chịu báo độ dài | Chờ 12 giây rồi xem bài sau, cuối cùng mới quay lại | Một bài chậm không giữ cả loạt |
| Thêm | Một nút cho mọi bài dùng được. Bài hỏng ở lại kèm lý do | Người quản lý biết cần tìm link khác cho bài nào |

Chỉ nhận tới số chỗ còn trống: phòng 50 bài, đêm diễn 20 bài. Link danh sách phát (playlist) vẫn chưa nhận.

### An toàn khi nhận một địa chỉ lạ

- Máy chủ **không bao giờ mở địa chỉ khách dán**. Nó chỉ tách mã bài rồi hỏi địa chỉ oEmbed cố định của nguồn đó. Nhờ vậy không ai dùng được máy chủ để dò mạng bên trong.
- Mỗi lần hỏi có hạn 3 giây, đọc nhiều nhất 64 KB, không đi theo chuyển hướng sang nơi khác.
- Các lời gọi này có ngăn riêng (bulkhead): YouTube chậm thì chỉ việc dán link chậm.
- Tên bài lấy từ nguồn, không lấy từ trình duyệt. Khách không tự gõ được chữ lên màn hình cả phòng.
- **Độ dài:** Vimeo nói cho máy chủ. YouTube và SoundCloud chỉ nói cho trình phát, nên trình duyệt báo lại. Khai gian thì phòng chỉ mất tối đa 10 phút, và nhân viên bỏ được bài.

## 4. Giới hạn

| Giới hạn | Giá trị | Để làm gì |
|---|---|---|
| Bài chờ của một khách ở một phòng | 1 | Không ai giữ cả hàng |
| Hàng chờ của phòng | 10 bài | Người xin cuối không phải chờ quá lâu |
| Độ dài | 1 tới 10 phút | Không ai bắt phòng nghe một bản mix hai tiếng |
| Trùng bài trong hàng | Không | |
| Số lần xin | 10 mỗi phút | |
| Số lần hỏi link | 20 mỗi phút | Không biến máy chủ thành công cụ dò của YouTube |

Khách rút được bài của mình trước khi bài lên. Nhân viên bỏ được bài bất kỳ, kể cả bài đang phát: đèn hạ trong 3 giây rồi sang bài sau.

**Công tắc cho từng phòng:** nhận xin bài, và nhận link. Tắt link thì khách vẫn chọn được bài của phòng.

Tên người xin không hiện với cả phòng và không ghi vào log. Khách chỉ thấy bài nào là của mình.

## 5. Dữ liệu và API

- `shows.house_timeline`: vòng gốc, chỉ có khi trong vòng đang có bài xin.
- `shows.takes_guest_songs`, `shows.takes_links`: hai công tắc.
- `guest_songs`: ai xin bài nào, để biết bài nào của ai. Xóa sau 48 giờ.
- Đoạn của khách trong timeline mang `requestId`. Trường này không bắt buộc, nên hợp đồng không lên phiên bản.
- `show_events` không ghi các lần xin bài: mỗi dòng ở đó giữ nguyên một timeline, mà phòng thì mở nhiều tháng.

| API | Việc |
|---|---|
| `GET /api/v1/shows/{showId}/guest-songs` | Bài của phòng, hàng chờ kèm giờ lên, và phòng có nhận bài, nhận link không |
| `POST /api/v1/shows/{showId}/guest-songs/links` | Link này là bài gì, phát được không, gợi ý gì nếu không |
| `POST /api/v1/staff/links` | Như trên, cho nhân viên soạn chương trình |
| `POST /api/v1/shows/{showId}/guest-songs` | Xin một bài của phòng hoặc một link |
| `DELETE /api/v1/shows/{showId}/guest-songs/{requestId}` | Rút lại bài của mình |
| `PUT /api/v1/staff/rooms/{showId}/guest-song-switches` | Hai công tắc |
| `DELETE /api/v1/staff/rooms/{showId}/guest-songs/{requestId}` | Nhân viên bỏ một bài |

Hai người xin cùng lúc thì người sau chờ khóa của phòng vài mili giây, rồi đứng sau trong hàng. Không ai nhận lỗi.

## 6. Khi có sự cố

| Chuyện gì | Khách thấy gì |
|---|---|
| Director tắt sau khi khách đã xin | Bài vẫn lên đúng giờ |
| Director tắt lâu, không ai dọn | Một ngày sau (phòng theo giờ) hoặc vòng sau, bài xin hát lại một lần |
| Nguồn không trả lời | "Chưa hỏi được nơi này", chọn bài của phòng vẫn được |
| Video bị gỡ giữa chừng | Ban nhạc chơi thay, như mọi bài khác |
| Nhà đổi chương trình lúc đang có hàng chờ | Bài của khách đang phát và đang chờ vẫn giữ nguyên |

## 7. Chưa làm

- **Bầu chọn để đẩy bài lên trước.** Ai xin trước hát trước dễ hiểu hơn, và phòng thường ít người.
- **Danh sách phát** (cả playlist trong một link). Một người sẽ chiếm phòng cả tối.
