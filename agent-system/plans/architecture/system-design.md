# ohlalalune: System Design

> **Trạng thái:** Đã xây xong các yêu cầu P0 và P1. Phần thiết kế chưa làm nằm ở mục 22.
> **Ngày viết:** 24/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md)
>
> Con số ghi **(mục tiêu)** hoặc **(ước tính)** chưa được đo; số đã đo nằm ở [báo cáo thử tải](../../../tools/load-test/latest-report.md). Các hằng số thời gian là giá trị khởi đầu, sẽ chỉnh sau khi thử.

## 1. Ý chính

1. **Server làm đạo diễn, không phát nhạc.** Hình và tiếng đi thẳng từ YouTube hoặc kho file tới trình duyệt.
2. **Backend tính, trình duyệt vẽ.** Backend quyết định đang ở bài nào, đèn màu gì, thời tiết ra sao, khi nào phải tua lại. Trình duyệt nhận *cue* (lệnh sân khấu) đã tính xong rồi vẽ và phát.
3. **Trạng thái show được tính ra từ timeline và giờ hiện tại.** Mỗi thay đổi là một bản timeline đầy đủ, có số thứ tự; bản số lớn hơn thắng. Mất, trùng hay đến muộn đều không gây sai.
4. **Tách service khi có lý do thật.** Director (Go) giữ sự thật và quyết định. Realtime (Rust) giữ rất nhiều kết nối và gộp tín hiệu. Ví điểm (Go) là một cuốn sổ cái riêng, có database riêng, xem [Quầy vé](box-office-design.md). Media (Go và ffmpeg) nén và đo các bản thu tải lên, để việc nặng CPU không đụng tới đêm diễn, xem [Bản thu](recordings-design.md).

## 2. Tổng quan

```mermaid
flowchart TB
  browser["Trình duyệt<br/>Next.js, canvas 2D"]
  media["YouTube"]
  proxy["Reverse proxy<br/>TLS, định tuyến"]
  director["Director × N<br/>Go"]
  realtime["Realtime × N<br/>Rust"]
  wallet["Ví × N<br/>Go"]
  workshop["Media × N<br/>Go, ffmpeg"]
  store[("Kho file S3<br/>bản thu")]
  postgres[("PostgreSQL<br/>nguồn sự thật")]
  ledger[("Database của Ví<br/>sổ cái điểm")]
  kafka["Kafka<br/>trạng thái và sự kiện"]
  redis[("Redis<br/>dữ liệu tạm")]
  livekit["LiveKit<br/>voice, WebRTC"]

  browser -->|"hình và tiếng"| media
  browser -->|"HTTPS /api"| proxy
  browser <-->|"WebSocket /live"| proxy
  proxy --> director
  proxy <--> realtime
  director <--> postgres
  director -->|"timeline, bàn"| kafka
  kafka -->|"timeline, bàn"| realtime
  realtime -->|"ai đã nghe bài nào"| kafka
  kafka -->|"ai đã nghe bài nào"| director
  kafka <-->|"lệnh trừ, hoàn điểm<br/>và câu trả lời"| wallet
  wallet <--> ledger
  kafka <-->|"bản thu cần xử lý<br/>và kết quả"| workshop
  workshop <--> store
  proxy <-->|"tải lên, phát bản thu"| store
  realtime <-->|"thao tác trong phòng, ai đang online"| redis
  director <-->|"giới hạn tần suất"| redis
  browser <-->|"tiếng nói"| livekit
  director -->|"mở và đóng quyền nói"| livekit
```

| Thành phần | Trách nhiệm | Mất nó thì sao |
|---|---|---|
| **Director** (Go) | API, lịch diễn, dựng khung cảnh và ánh sáng, bàn, xin bài, cầm nhịp, cuống vé, bán vé, trang quản lý | Show đang diễn vẫn chạy; tạm không đổi bài hay chọn ghế được |
| **Realtime** (Rust) | Kết nối WebSocket, tính và phát cue, sửa lệch nhịp cho từng khách, gộp thao tác của cả phòng, ghi nhận ai đang nghe | Nhạc không ngắt; trình duyệt nối sang bản khác |
| **Ví điểm** (Go) | Giữ điểm của khách, làm mỗi lệnh đúng một lần | Đơn mua vé phải chờ; không ai mất điểm hay mất chỗ. Mọi thứ khác vẫn chạy |
| **Media** (Go, ffmpeg) | Kiểm tra, nén, cân âm lượng và đo tiếng hát của bản thu tải lên | Bản thu mới phải chờ; đêm diễn không bị ảnh hưởng |
| **Kho file** (SeaweedFS, giao thức S3) | Giữ bản thu gốc cho tới khi nén xong, và bản để phát | Bài lấy từ kho được thay bằng ban nhạc nhà |
| **PostgreSQL** | Nguồn sự thật duy nhất. Director và Ví mỗi bên một database và một tài khoản riêng | Như mất Director |
| **Kafka** | Mang trạng thái mới nhất tới mọi Realtime; mang sự kiện nghe nhạc về Director | Thay đổi bị hoãn và nằm lại trong outbox; Realtime dùng bản đang có |
| **Redis** | Gộp thao tác giữa các bản Realtime, ai đang online, giới hạn tần suất | Thao tác chỉ còn thấy trong cùng một bản; số khách tạm ẩn |
| **LiveKit** (có sẵn, tự chạy) | Truyền tiếng nói giữa người cùng bàn | Mất voice; nhạc, chat và thao tác vẫn chạy |

**Không có API gateway riêng.** Chỉ có hai service công khai (Ví và Media không mở cổng nào cho bên ngoài), nên reverse proxy chia theo đường dẫn là đủ. LiveKit có địa chỉ và cổng riêng.

### Việc nào ở đâu

| Việc | Backend | Trình duyệt |
|---|---|---|
| Đang ở đoạn nào, đoạn sau là gì | Realtime tính | Nhận `current` và `next` |
| Thời tiết, hoa, trang phục, pha trăng | Director dựng một lần cho mỗi show | Vẽ theo số liệu nhận được |
| Màu đèn, nhịp đèn theo bài | Director dựng khi nạp chương trình | Chuyển màu cho mượt giữa hai mốc |
| Miệng ca sĩ 2D theo tiếng hát | Media đo file nhạc trước | Đọc giá trị tại vị trí đang phát |
| Lệch nhịp: có cần tua không, tua tới đâu | Realtime quyết định | Báo vị trí, làm theo lệnh |
| Video lỗi thì thay bằng gì | Có sẵn trong cue | Chuyển sang cảnh thay thế |
| Vỗ tay, đèn, tung hoa và mọi thao tác khác; số khách | Realtime gộp | Phát tiếng và vẽ |
| Chọn bài khách xin, ghế, cuống vé | Director | Hiện kết quả |

**Phần buộc phải ở trình duyệt:** vẽ 60 hình/giây, bố cục theo cỡ màn hình, điều khiển trình phát, đo độ lệch đồng hồ, và nhận biết khách tự bấm dừng. Đẩy các việc này về server sẽ gây giật vì độ trễ mạng.

## 3. Timeline: trái tim của hệ thống

### 3.1. Hình dạng

```json
{
  "showId": "01JHSHOW",
  "revision": 7,
  "status": "scheduled",
  "mode": "once",
  "sceneryKeys": ["moonlit_wharf"],
  "doorsOpenAt": "2027-01-16T13:10:00Z",
  "startsAt": "2027-01-16T13:30:00Z",
  "totalDurationMilliseconds": 517000,
  "segments": [
    { "id": "s1", "kind": "blackout", "offsetMilliseconds": 0, "durationMilliseconds": 4000 },
    { "id": "s2", "kind": "walk_on", "offsetMilliseconds": 4000, "durationMilliseconds": 6000 },
    {
      "id": "s3", "kind": "song", "offsetMilliseconds": 10000, "durationMilliseconds": 245000,
      "performanceId": "p1", "stagingMode": "big_screen"
    },
    { "id": "s4", "kind": "interlude", "offsetMilliseconds": 255000, "durationMilliseconds": 12000 },
    {
      "id": "s5", "kind": "song", "offsetMilliseconds": 267000, "durationMilliseconds": 230000,
      "performanceId": "p2", "stagingMode": "singer_beside_screen", "isRequestSlot": true
    },
    { "id": "s6", "kind": "finale", "offsetMilliseconds": 497000, "durationMilliseconds": 20000 }
  ],
  "scenes": {
    "moonlit_wharf": {
      "weather": { "kind": "mist", "intensity": 0.35 },
      "moon": { "phase": 0.27, "altitude": 0.62 },
      "costumeKey": "ivory_ao_dai",
      "flowerKey": "white_lotus",
      "ambienceKey": "river_night"
    }
  },
  "performances": {
    "p1": {
      "title": "Bài thứ nhất",
      "source": { "kind": "youtube", "videoId": "VIDEO_ID_1", "startMilliseconds": 0 },
      "fallbackStagingMode": "band_interlude",
      "lighting": [
        { "atMilliseconds": 0, "colors": ["#ff9a5c", "#b3202e"], "intensity": 0.6, "pulseMilliseconds": 833 },
        { "atMilliseconds": 92000, "colors": ["#ffd9a0", "#b3202e"], "intensity": 0.9, "pulseMilliseconds": 833 }
      ]
    },
    "p2": {
      "title": "Bài thứ hai",
      "source": { "kind": "youtube", "videoId": "VIDEO_ID_2", "startMilliseconds": 12000 },
      "fallbackStagingMode": "band_interlude",
      "lighting": [
        { "atMilliseconds": 0, "colors": ["#7fa6ff", "#2b3f8f"], "intensity": 0.5, "pulseMilliseconds": 667 }
      ]
    }
  }
}
```

Timeline chỉ đi giữa Director và Realtime. Trình duyệt không nhận timeline, chỉ nhận cue ở mục 3.4.

### 3.2. Hàm tính trạng thái

`resolveTimeline(timeline, now)` là hàm thuần, không đọc đồng hồ hay mạng:

1. `now < doorsOpenAt` thì chưa mở cửa; `now < startsAt` thì đang chờ diễn.
2. `position = now - startsAt`.
3. `mode = "loop"` ([phòng nhạc 24/7](music-rooms-design.md)): `loopIndex = position / total`, `position = position % total`, khung cảnh là `sceneryKeys[loopIndex % số cảnh]`. Phòng [theo giờ](music-by-hour-design.md) thì khung cảnh và chủ đề là của buổi bắt đầu sau cùng trong `dayParts`.
4. `mode = "once"` và `position ≥ total` thì đã kết thúc.
5. Tìm segment chứa `position`; phần dư là vị trí trong bài.

Hàm này có hai bản: **Rust** để tạo cue, **Go** để cầm nhịp và trả lời qua HTTP khi WebSocket hỏng. Cả hai phải qua cùng một bộ ca mẫu trong `contracts/fixtures/timeline/`. Trình duyệt không có bản nào.

### 3.3. Quy tắc khi đổi timeline

- Bản mới không được sửa các đoạn đã diễn xong.
- Bỏ qua bài đang diễn: rút ngắn đoạn đó tới `now + 3 giây` để kịp tắt đèn, các đoạn sau dồn lên.
- Chèn bài khách xin: thay `performanceId` ở đoạn `isRequestSlot`, tính lại các đoạn sau.
- Hát thêm: rút ngắn đoạn kết tới `now + 3 giây`, rồi nối thêm bước ra, bài hát thêm và lời kết mới. Chỉ một lần mỗi đêm, xem [Đòi hát thêm](room-memory-design.md#4-đòi-hát-thêm).

### 3.4. Cue: thứ trình duyệt nhận

```json
{
  "type": "stage_cue",
  "serverTime": "2027-01-16T13:30:10.000Z",
  "data": {
    "order": [7, 0, 2],
    "sceneryKey": "moonlit_wharf",
    "current": {
      "segmentId": "s3",
      "kind": "song",
      "startsAt": "2027-01-16T13:30:10.000Z",
      "endsAt": "2027-01-16T13:34:15.000Z",
      "stagingMode": "big_screen",
      "performanceId": "p1"
    },
    "next": {
      "segmentId": "s4",
      "kind": "interlude",
      "startsAt": "2027-01-16T13:34:15.000Z",
      "endsAt": "2027-01-16T13:34:27.000Z"
    }
  }
}
```

- `order` gồm `revision`, `loopIndex` và số thứ tự đoạn. Trình duyệt chỉ nhận cue có `order` lớn hơn hoặc bằng cue đang giữ.
- **Luôn gửi trước `next`.** Đúng giờ, trình duyệt tự chuyển mà không chờ tin mới, nên khoảnh khắc đèn tắt không phụ thuộc độ trễ mạng. Mất kết nối trong lúc này cũng không làm hỏng show.
- Dữ liệu của bài và khung cảnh gửi trong `welcome`, và gửi lại khi có thay đổi. Cue chỉ tham chiếu tới, nên rất nhỏ.

### 3.5. Dựng khung cảnh và ánh sáng

Director dựng sẵn `scenes` và `lighting` lúc nạp chương trình, rồi lưu cùng show:

- **Khung cảnh:** từ `seed` của show, trong các giới hạn an toàn của từng cảnh. Pha trăng tính theo ngày diễn. Cùng `seed` luôn cho cùng kết quả, nên mọi khách thấy giống nhau. Kết quả được khóa bằng golden fixture.
- **Ánh sáng:** từ nhịp, bảng màu và các mốc trong bài do người soạn khai báo.
- **Ai đứng trên sân khấu:** mỗi bài có thể chọn một ca sĩ trong `contracts/singers.json`; không chọn thì Director tìm người hợp dòng nhạc của bài. Director xếp người cho từng đoạn, kể cả lúc giao lưu và khi bài khách xin thay bài mặc định; cue mang theo `singerKey` nên mọi khách thấy cùng một người.
- **Cử động miệng và độ lớn tiếng hát** (chỉ với file nhạc được phép dùng): phân tích một lần lúc nạp, lưu thành file trên CDN. Không làm được với YouTube, vì không được tải hay tách tiếng của họ; ca sĩ 2D khi đó đung đưa theo nhịp khai báo.

## 4. Đồng bộ thời gian

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant R as Realtime
  participant Y as Trình phát
  B->>R: clock_ping (t0)
  R-->>B: clock_pong (t0, t1, t2)
  Note over B: Nhận lúc t3. Lặp 6 lần,<br/>giữ mẫu có độ trễ nhỏ nhất
  R-->>B: stage_cue (current, next)
  B->>Y: phát từ vị trí đúng
  loop mỗi 5 giây
    B->>R: playback_report (vị trí, trạng thái, giờ đo)
    R->>R: so với vị trí đúng
    opt cần sửa
      R-->>B: playback_instruction (seek)
      B->>Y: tua
    end
  end
```

**Trình duyệt** chỉ tính độ lệch đồng hồ: `((t1 - t0) + (t2 - t3)) / 2`, đo lại mỗi 60 giây. Nó cần con số này để vẽ đúng thời điểm, nên không chuyển về server được.

**Realtime** giữ một bộ sửa nhịp cho từng khách:

- Lệch quá 1,5 giây thì ra lệnh tua. Lệnh mang vị trí **tại một mốc giờ server**, nên độ trễ mạng không làm sai.
- Sau mỗi lệnh, chờ 10 giây mới xét tiếp; tối đa ba lần mỗi bài. YouTube tua tới khung hình gần nhất nên có thể không trúng tuyệt đối.
- Đang tải đệm thì không tính là lệch.
- **Khách tự dừng:** trình phát YouTube không hiện thanh điều khiển (`controls: 0`, tham số chính thức), nhưng bấm vào hình vẫn dừng được. Khi đó trình duyệt báo `followingShow: false`; Realtime ngừng ra lệnh và giao diện hiện nút *Quay lại đêm diễn*.
- **Quảng cáo:** tài liệu YouTube không nói `getCurrentTime()` trả về gì khi đang có quảng cáo. Phải đo ở đợt 2.
- Ngưỡng nằm trong cấu hình của Realtime, chỉnh được mà không phải phát hành lại giao diện.

- Các máy chủ dùng NTP. Trang Hậu trường hiện độ lệch giữa các bản; cảnh báo khi quá 100 ms.

Khi WebSocket không nối được, trình duyệt hỏi cue qua HTTP mỗi 10 giây. Đêm diễn vẫn xem được, chỉ thiếu tương tác và việc tự sửa nhịp.

## 5. Director (Go)

### 5.1. API công khai

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| `POST` | `/api/v1/guest-sessions` | Tạo khách ẩn danh, đặt cookie |
| `GET` | `/api/v1/shows` | Đêm sắp diễn và phòng mở suốt, từng trang một |
| `GET` | `/api/v1/tickets` | Các đêm chưa xong mà khách đang có vé |
| `GET` | `/api/v1/shows/{showId}` | Một đêm diễn như trên lịch |
| `GET` | `/api/v1/shows/{showId}/set-list` | Bài đã hát, đang hát và sắp hát, [thiết kế](guest-experience-design.md#2-bài-hát-trong-phòng) |
| `GET` | `/api/v1/seasons` | Các mùa đang bật, [thiết kế](seasons-design.md) |
| `GET` | `/api/v1/shows/{showId}/stage` | Cue hiện tại, khung cảnh và giờ server, dùng cho ô cửa ở trang đầu và khi WebSocket hỏng |
| `GET` | `/api/v1/shows/{showId}/calendar.ics` | File lịch để thêm vào lịch cá nhân |
| `POST` | `/api/v1/shows/{showId}/admissions` | Thẻ vào cửa để mở WebSocket |
| `POST` | `/api/v1/shows/{showId}/tables` | Mở bàn mới, nhận mã mời |
| `GET` | `/api/v1/table-invitations/{inviteCode}` | Xem bàn trước khi ngồi; không cần phiên khách vì người được mời bấm link trước khi có phiên |
| `PUT` | `/api/v1/tables/{tableId}/seat` | Ngồi hoặc đổi ghế |
| `DELETE` | `/api/v1/tables/{tableId}/seat` | Rời bàn |
| `GET` | `/api/v1/shows/{showId}/song-request` | Các bài được xin và số người đã xin |
| `PUT` | `/api/v1/shows/{showId}/song-request` | Gửi hoặc đổi giấy xin bài |
| `GET`, `POST` | `/api/v1/shows/{showId}/guest-songs` | Phòng 24/7: hàng chờ, và xin một bài. `POST …/links` hỏi một link là bài gì, `DELETE …/{requestId}` rút lại, [thiết kế](guest-songs-design.md) |
| `POST` | `/api/v1/tables/{tableId}/voice-access` | Thẻ vào voice của bàn đang ngồi |
| `PUT`, `DELETE` | `/api/v1/blocked-guests/{guestId}` | Chặn, bỏ chặn một người |
| `POST` | `/api/v1/chat-reports` | Báo cáo một tin nhắn |
| `GET` | `/api/v1/shows/{showId}/chat-messages` | Tin cũ của khu hoặc bàn mình ngồi |
| `GET` | `/api/v1/ticket-stubs` | Cuống vé của khách |
| `GET` | `/api/v1/shows/{showId}/memory` | Mọi cue và nhịp phòng của một đêm đã diễn xong, cho khách đã có mặt |
| `GET` | `/api/v1/notices` | Tin đã báo cho khách; `POST …/seen` khi đã xem |
| `PUT`, `DELETE` | `/api/v1/shows/{showId}/wish` | Xin nhắc giờ, hoặc xin báo khi có chỗ; `GET /api/v1/show-wishes` để xem lại |
| `GET`, `PUT`, `DELETE` | `/api/v1/mailbox` | Địa chỉ nhận thư, cùng `…/confirmation` và `…/cancellation` |
| `GET` | `/api/v1/favourite-songs` | Bài khách đã thích và nơi nghe được sớm nhất; `DELETE …/{favouriteSongId}` để bỏ |
| `PUT` | `/api/v1/shows/{showId}/favourite-songs/{performanceId}` | Thả tim; `GET /api/v1/shows/{showId}/favourite-songs` cho biết đêm này khách thích bài nào |
| `GET`, `PUT`, `DELETE` | `/api/v1/listening-diary` | Các bài đã nghe, công tắc ghi, xóa hết. `DELETE …/songs/{heardSongId}` bỏ một bài, `PUT …/songs/{heardSongId}/favourite` thả tim |
| `GET` | `/api/v1/push` | Khóa công khai để trình duyệt nhận tin đẩy; `PUT …/device`, `POST …/device/removal` để bật, tắt một máy |
| `GET` | `/api/v1/backstage` | Số liệu cho trang Hậu trường |

API cho người quản lý nằm ở các thiết kế riêng, trong đó có [thống kê](statistics-design.md#5-api). [Khách giả lập](company-design.md) vào phòng bằng WebSocket như trình duyệt, nên không có API riêng ngoài công tắc `PUT /api/v1/staff/rooms/{showId}/company`.

Lỗi trả về một dạng thống nhất: `code`, `message`. Mô tả đầy đủ nằm ở `contracts/openapi.yaml`.

### 5.2. Công cụ dòng lệnh

Việc vận hành không có cửa vào công khai. `cmd/stage-manager` chạy cạnh database:

```txt
stage-manager check-programme  programmes/moonlit-wharf.yaml
stage-manager import-programme [--starts-in 2m] programmes/moonlit-wharf.yaml
stage-manager seed-rooms       programmes/ballad-room.yaml programmes/cellar-room.yaml
stage-manager list-shows
stage-manager skip-segment     --show <showId>
stage-manager cancel-show      --show <showId>
stage-manager list-reports     --show <showId>
stage-manager mute-guest       --guest <guestId> --minutes 60
```

`import-programme` làm cả phần nặng: kiểm tra cách ghép nguồn nhạc với kiểu sân khấu, dựng khung cảnh và ánh sáng. Bản thu thì Media đã đo và nén từ lúc tải lên. Làm trước giờ diễn nên lúc diễn không phải tính lại.

`seed-rooms` giữ cho các phòng nhạc giống như file của chúng. Phòng được tìm **theo tên**:

| Phòng đang thế nào | Lệnh làm gì |
|---|---|
| Chưa có | Mở phòng |
| Có, file đã đổi | Đổi phòng đang mở. Bài đang hát và bài khách đã xin vẫn giữ nguyên |
| Có, file không đổi | Không làm gì, nên chạy lại bao nhiêu lần cũng được |
| Nhân viên đã tự mở phòng cùng tên | Không đụng vào |

Đổi tên trong file là mở một phòng mới; phòng cũ phải tự đóng bằng `cancel-show`.

### 5.3. Cầm nhịp

Với mỗi show, một bản Director làm *conductor*. Nó chỉ thức dậy khi có quyết định cần đưa ra:

| Thời điểm | Quyết định |
|---|---|
| 30 giây trước chỗ dành cho bài khách xin | Chọn bài được xin nhiều nhất; bằng phiếu thì bài được xin trước. Không ai xin thì giữ bài mặc định |
| 10 giây trước chỗ đó | Khóa, không đổi nữa để trình duyệt kịp chuẩn bị |
| Mỗi giây trong đoạn kết, nếu có bài để dành | Nửa phòng cùng xin thì thêm bài hát thêm; tới 3 giây cuối thì thôi |
| Hết show | Đổi trạng thái sang `finished` |
| 48 giờ sau khi hết, hoặc sau khi phòng mở suốt bị đóng | Dọn trạng thái của show khỏi Kafka |

**Chọn ai cầm nhịp** bằng một dòng thuê có hạn 10 giây. Cứ 2 giây, mỗi bản hỏi một câu cho **mọi** show cùng lúc, bất kể có bao nhiêu show ([số đo](parallel-rooms-design.md#5-cầm-nhịp-một-câu-cho-mọi-phòng)). Rút gọn:

```sql
INSERT INTO show_leases (show_id, holder_id, expires_at)
SELECT show_id, $2, now() + interval '10 seconds' FROM unnest($1) AS wanted (show_id)
ON CONFLICT (show_id) DO UPDATE
  SET holder_id = EXCLUDED.holder_id, expires_at = EXCLUDED.expires_at
  WHERE show_leases.holder_id = EXCLUDED.holder_id
     OR show_leases.expires_at < now()
RETURNING show_id;
```

**Tính đúng không dựa vào dòng thuê này.** Mọi thay đổi phải nêu số bản mà nó dựa trên:

```sql
UPDATE shows SET revision = revision + 1, timeline = $3
WHERE id = $1 AND revision = $2
RETURNING revision;
```

Không có dòng nào trả về nghĩa là đã có người đổi trước: đọc lại rồi quyết định lại. Nếu hai bản cùng tưởng mình cầm nhịp, chỉ một bản ghi được. Dòng thuê chỉ giúp tránh làm việc thừa.

Không dùng advisory lock của Postgres mà dùng dòng thuê, vì khóa theo phiên không dùng được qua connection pooler kiểu transaction, còn dòng thuê thì đọc được để hiện lên trang Hậu trường.

### 5.4. Outbox

Đổi trạng thái và gửi tin phải cùng thành công hoặc cùng thất bại. Trong một giao dịch, Director:

1. Cập nhật `shows` (hoặc `show_tables`), nhờ đó khóa dòng này lại.
2. Thêm một dòng vào `show_events`.
3. Thêm một dòng vào `outbox_messages`.

Outbox chia thành 8 phần theo hash của khóa Kafka. Mỗi phần có một relay riêng, gửi theo lô **đúng thứ tự `id`**, chờ xác nhận rồi mới đánh dấu đã gửi. Các phần chạy song song, kể cả trên nhiều bản Director, mà thứ tự trong từng khóa vẫn giữ nguyên.

`pg_try_advisory_xact_lock` giữ cho mỗi phần chỉ có một relay tại một thời điểm; loại khóa này sống trong giao dịch nên dùng được với pooler. Gặp lỗi thì phần đó dừng lại, không nhảy qua tin lỗi; các phần khác vẫn chạy.

Relay không hỏi database liên tục. Giao dịch ghi tin xong thì rung chuông cho relay trong cùng chương trình, nên tin đi ngay sau khi commit. Tin không có ai rung chuông (bản ghi nó đã sập, hoặc một lệnh ngoài ghi) được một câu hỏi chung cho cả 8 phần nhặt lại, 5 giây một lần. Không dùng `NOTIFY` của PostgreSQL vì các giao dịch có `NOTIFY` phải commit lần lượt từng cái.

Vì bước 1 khóa dòng trước khi lấy `id` của outbox, hai thay đổi của cùng một show luôn có `id` đúng thứ tự.

### 5.5. Chọn ghế

Khách ngồi vào ghế trong một giao dịch: khóa các bàn liên quan theo thứ tự `id` để tránh khóa chéo, bỏ ghế cũ, rồi:

```sql
INSERT INTO seat_assignments (show_id, table_id, chair_number, guest_id)
VALUES ($1, $2, $3, $4)
ON CONFLICT (table_id, chair_number) DO NOTHING;
```

Không thêm được dòng nào thì hủy giao dịch, khách giữ nguyên ghế cũ và nhận mã `chair_taken`. `UNIQUE (show_id, guest_id)` bảo đảm mỗi người một ghế.

Số bàn không giới hạn và ghế không quyết định quyền xem, nên không cần giữ chỗ có hạn như brief ban đầu.

### 5.6. Thông báo và thư

Năm loại tin, ba đường báo (trên trang, qua thư, đẩy lên máy), mỗi ô một công tắc trong `/admin`. Tin ghi vào bảng `notices`, cũng là hàng đợi cho thư; máy chủ thư hỏng thì thư chờ, phòng nhạc không hay biết. Chi tiết và lý do không tách service: [thiết kế thông báo](notices-design.md).

## 6. Realtime (Rust)

### 6.1. Bên trong một bản

```mermaid
flowchart LR
  kafka["Kafka<br/>đọc mọi partition"] --> cache["Bộ nhớ trạng thái<br/>timeline, bàn"]
  cache -->|"bản mới nhất"| room["Room task<br/>mỗi show một task<br/>tính cue, hẹn giờ"]
  socketIn["Kết nối: đọc"] -->|"thao tác"| room
  room <-->|"nhịp mỗi 250 ms"| redis[("Redis Pub/Sub")]
  socketIn -->|"vị trí đang phát"| corrector["Bộ sửa nhịp<br/>mỗi khách một bộ"]
  room -->|"vị trí đúng"| corrector
  corrector -->|"lệnh tua"| socketOut["Kết nối: ghi"]
  room -->|"cue mới nhất"| socketOut
  room -->|"cuối mỗi bài"| attendance["Ghi nhận người nghe"]
  attendance --> kafkaOut["Kafka"]
```

- **Khởi động:** đọc các topic trạng thái từ đầu tới vị trí cuối đã ghi nhận lúc bật, rồi mới báo `ready`. Không cần gọi Director.
- **Khách mạng chậm:** gửi qua kênh chỉ giữ giá trị mới nhất. Khách chậm bỏ qua các bản cũ, không làm phình bộ nhớ hay chậm người khác.
- **Tắt để cập nhật:** báo "chưa sẵn sàng" trước 3 giây để proxy ngừng chuyển khách tới, rồi ngừng nhận kết nối mới, gửi `reconnect_soon` với độ trễ ngẫu nhiên 0–10 giây, rồi đóng. Tránh cả phòng nối lại cùng lúc.

### 6.2. Tin nhắn WebSocket

JSON, mỗi tin có `type`, `serverTimeMilliseconds` (tin từ server) và `data`. Tin từ trình duyệt tối đa 2 KB.

| Chiều | `type` | Khi nào |
|---|---|---|
| Gửi lên | `authenticate` | Tin đầu tiên, trong 5 giây; mang thẻ vào cửa |
| Gửi lên | `clock_ping` | Khi nối và mỗi 60 giây |
| Gửi lên | `gesture` | Mọi thao tác trong phòng: `key` và `isActive` nếu là loại bật tắt |
| Gửi lên | `chat_message` | Nội dung, và gửi cho `area` hay `table` |
| Gửi lên | `playback_report` | Mỗi 5 giây và ngay khi có lỗi: vị trí, trạng thái trình phát, còn theo show hay không |
| Gửi xuống | `welcome` | Cue hiện tại, dữ liệu khung cảnh và bài hát, bàn của khách, nhịp phòng |
| Gửi xuống | `clock_pong` | Trả lời `clock_ping` |
| Gửi xuống | `stage_cue` | Đầu mỗi đoạn và khi chương trình thay đổi |
| Gửi xuống | `stage_content` | Khung cảnh hoặc bài hát mới, gửi trước cue dùng tới nó |
| Gửi xuống | `playback_instruction` | Riêng từng khách, khi cần sửa nhịp |
| Gửi xuống | `table` | Bàn của khách thay đổi; chỉ gửi cho người cùng bàn |
| Gửi xuống | `room_pulse` | Kết quả gộp của các thao tác và số khách; chỉ gửi khi đổi |
| Gửi xuống | `table_gesture` | Thao tác của người cùng bàn, có tên người làm |
| Gửi xuống | `chat_message` | Tin trong khu hoặc bàn của khách |
| Gửi xuống | `chat_rejected` | Tin bị từ chối, kèm lý do |
| Gửi xuống | `chat_removed` | Gỡ một tin đã hiện |
| Gửi xuống | `client_tuning` | Hệ thống quá tải: giãn nhịp báo vị trí |
| Gửi xuống | `reconnect_soon` | Bản này sắp tắt |

Thẻ vào cửa đi trong tin đầu tiên, không nằm trong URL, để không lọt vào log. Thẻ hợp lệ mà bản Realtime chưa biết show nghĩa là bản đó đang đọc Kafka chậm hơn khách: nó chờ tối đa 5 giây rồi mới báo `show_not_found`, và trình duyệt hỏi lại Director thay vì bỏ cuộc.

### 6.3. Thao tác trong phòng

Mọi thao tác đi chung một đường. Mỗi thao tác được khai báo trong `contracts/gestures.json`, không viết xử lý riêng:

| `key` | Cách gộp | Giới hạn mỗi khách | Ai thấy | Khi nào dùng được |
|---|---|---|---|---|
| `clap` | `rate` | 8 lần/giây | Cả phòng | Từ lúc mở màn |
| `cheer` | `rate` | 1 lần/2 giây | Cả phòng | Từ lúc mở màn |
| `phone_light` | `share` | 2 lần/giây | Cả phòng | Trong bài |
| `sway` | `share` | 2 lần/giây | Cả phòng | Trong bài |
| `encore` | `share` | 2 lần/giây | Cả phòng | Lúc kết đêm, khi có bài để dành |
| `toss_flower` | `burst` | 1 lần/3 giây | Cả phòng | Cuối bài, lúc kết |
| `raise_glass` | `burst` và `table` | 1 lần/2 giây | Cả phòng, bàn thấy tên | Luôn được |
| `clink_glass` | `table` | 1 lần/giây | Chỉ cùng bàn | Luôn được |

Bốn cách gộp, mỗi cách là một Strategy trong Rust:

| Cách gộp | Kết quả gửi xuống | Ví dụ |
|---|---|---|
| `rate` | Cường độ 0–1 theo số lần mỗi người mỗi giây | Phòng 10 người vỗ hết mình vẫn nghe rộn ràng |
| `share` | Tỉ lệ khách đang bật | 40% bóng người giơ đèn |
| `burst` | Số lần trong nhịp vừa rồi, có trần khi vẽ | Hoa bay lên sân khấu |
| `table` | Gửi thẳng cho người cùng bàn | Tiếng cụng ly |

**Khách thấy mình ở đâu.** Khách và người cùng bàn được vẽ riêng ở hàng gần nhất (`room/tablemates.ts`), có tên; đám đông phía trước chỉ là trang trí. `room_pulse` đếm cả chính khách, nên trình duyệt trừ phần của khách ra trước khi vẽ đám đông (`room/otherGuests.ts`): phòng có một người thì không bóng người nào vỗ tay theo. Khu ngồi (gần sân khấu, giữa phòng, quầy bar) quyết định có mấy hàng người ngồi phía trước.

**Chuyển cảnh.** Mỗi thứ trên sân khấu đi từ chỗ cũ tới chỗ mới thay vì nhảy (`room/movingPlaces.ts`). Khi đổi bài, người đang lắc lư làm nốt động tác rồi mới theo nhịp mới (`room/mood.ts`). Lúc bảng trượt ra, cỡ sân khấu đổi theo từng khung hình: các lớp nền cũ được kéo giãn tạm, chỉ vẽ lại khi cỡ đã đứng yên. Việc nặng như trộn sẵn tiếng vỗ tay được chia thành phần 5 ms (`playback/inPieces.ts`). Khách bật giảm chuyển động trong máy thì không có các hiệu ứng này.

**Thêm thao tác mới** dùng cách gộp có sẵn: thêm một dòng vào danh mục và phần vẽ ở giao diện, không sửa logic của Realtime. Chỉ khi cần cách gộp mới thì mới thêm Strategy.

**Đường đi của một thao tác:**

1. Trình duyệt phản hồi ngay cho chính khách.
2. Realtime kiểm tra giới hạn và thời điểm được phép, rồi cộng vào bộ đếm. Phần vượt giới hạn bị bỏ, không báo lỗi. Giới hạn thuộc về khách, không thuộc về kết nối: mở thêm tab hay nối lại không được thêm lượt, và hai tab cùng bật đèn vẫn là một ngọn đèn.
3. Mỗi 250 ms, bản nào có thay đổi thì gửi **một** tin chứa mọi thao tác, kể cả cử chỉ trong bàn (`tableGestures`, vì người cùng bàn có thể ở hai bản khác nhau), lên Redis kênh `pulse:{showId}`. Thêm loại thao tác không làm tăng số tin. Phòng không có ở bản nào khác thì không gửi; bản mới mở phòng sẽ chào để được nghe (`adapters/src/neighbours.rs`).
4. Mỗi bản cộng số mới nhất từ mọi bản, bỏ số cũ hơn 2 giây.
5. Gửi xuống phòng một `room_pulse` nếu kết quả đổi đủ nhiều.

**Chi phí (ước tính, trường hợp xấu nhất):** 5.000 khách × 4 lần/giây = 20.000 tin gửi xuống mỗi giây, cộng 1.000 tin báo vị trí gửi lên mỗi giây. Đây là lý do chính để dùng Rust và là thứ phải đo.

### 6.4. Ai đã nghe bài nào

Khi một bài kết thúc, mỗi bản Realtime gửi danh sách khách đã nối ít nhất nửa bài, chia lô 500 người. Director thêm vào `attendances` với `ON CONFLICT DO NOTHING`, nên nhận trùng không sao.

Cùng tin đó cũng được ghi vào [nhật ký nghe](listening-diary-design.md) của khách, từ cả đêm diễn lẫn phòng mở suốt. Phòng mở suốt không có đêm diễn để kỷ niệm nên không ghi vào `attendances`. Danh sách khách và giờ nghe nằm sau cùng một khóa, nên người ra về đúng lúc đổi bài không bị tính nhầm sang bài sau.

Khách đổi bản đúng giữa bài có thể không đủ nửa bài ở bản nào, và cuống vé thiếu bài đó. Chấp nhận, vì cuống vé chỉ để kỷ niệm và cách sửa phức tạp hơn giá trị nó mang lại.

## 7. Kafka

| Topic | Khóa | Kiểu lưu | Ghi | Đọc |
|---|---|---|---|---|
| `ohlalalune.show.timeline.v1` | `showId` | Compacted | Director | Mọi bản Realtime |
| `ohlalalune.table.state.v1` | `showId:tableId` | Compacted | Director | Mọi bản Realtime |
| `ohlalalune.chat.message.v1` | Kênh chat: khu hoặc bàn của một show | Giữ 7 ngày | Realtime | Mọi bản Realtime; Director đếm và cất tin |
| `ohlalalune.moderation.state.v1` (tắt tiếng, danh sách chặn) | `guestId` | Compacted | Director | Mọi bản Realtime |
| `ohlalalune.attendance.recorded.v1` | `showId` | Giữ 7 ngày | Realtime | Director |
| `ohlalalune.attendance.dead-letter.v1` | `showId` | Giữ 30 ngày | Director | Người vận hành |
| `ohlalalune.room.moment.v1` (nhịp cả phòng, mỗi 2 giây khi có người vỗ tay, 10 giây khi ngồi yên) | `showId` | Giữ 7 ngày | Realtime | Director |
| `ohlalalune.room.moment.dead-letter.v1` | `showId` | Giữ 30 ngày | Director | Người vận hành |

**Vì sao compacted:** Kafka giữ lại bản mới nhất của mỗi khóa. Bản Realtime mới bật chỉ cần đọc topic là có đủ trạng thái, và thêm bản không làm Director nặng hơn.

**Thứ tự:** Kafka bảo đảm thứ tự theo khóa. Timeline cần đúng thứ tự trong một show, còn bàn chỉ cần đúng thứ tự trong từng bàn. Khóa của bàn phải là từng bàn, vì compaction chỉ giữ một bản cho mỗi khóa. Hai topic độc lập, không giả định thứ tự giữa chúng.

**Hai cách đọc khác nhau:**

- **Realtime:** mỗi bản tự gán mọi partition và không commit offset. Mất kết nối thì đọc tiếp từ chỗ đang dở; khởi động lại thì đọc lại từ đầu. Nếu dùng chung consumer group, mỗi bản chỉ nhận một phần và khách sẽ thiếu tin.
- **Director:** các bản chung một group cho mỗi topic (`director-attendance`, `director-moments`, `director-message-count`) để chia việc. Ghi database xong mới commit offset.

**Các thiết lập chính:**

- Bên gửi: `acks=all`, bật idempotence. Vẫn có thể trùng sau khi sập, nên bên nhận luôn so `revision` hoặc dùng `ON CONFLICT`.
- 12 partition mỗi topic. Khởi đầu đủ rộng, vì tăng partition sau này sẽ đổi vị trí của các khóa.
- Dọn show cũ bằng tin rỗng (tombstone) cho từng khóa.
- Tin attendance không đọc được chuyển sang dead-letter sau ba lần thử, để không chặn cả partition.
- Máy cá nhân: một broker KRaft, không cần ZooKeeper. Production có dự phòng: ba broker, `replication.factor=3`, `min.insync.replicas=2`.

**Nói thẳng về quy mô:** lượng tin của dự án này thấp hơn nhiều so với khả năng của Kafka. Lý do chọn là compacted topic, khả năng đọc lại và thứ tự theo khóa, không phải thông lượng. So sánh với thứ khác ở [mục 21.1](#211-công-nghệ).

**Vì sao thao tác trong phòng không đi qua Kafka:** dữ liệu chỉ có giá trị trong khoảng một giây, mất cũng không sao, và không cần lưu. Thứ đi qua Kafka là nhịp đã gộp của cả phòng, mỗi 2 giây một tin, để [nghe lại đêm cũ](room-memory-design.md).

## 8. Chạy song song và chịu tải

### 8.1. Nguyên tắc

1. **Tính một lần, gửi nhiều lần.** Cue và nhịp phòng được tính và mã hóa JSON một lần cho cả phòng, không lặp lại theo từng khách.
2. **Chia việc theo khóa, tránh dùng chung khóa (lock).** Việc của hai show không bao giờ chờ nhau.
3. **Mọi hàng đợi đều có giới hạn.** Đầy thì có quy tắc bỏ bớt rõ ràng, không để RAM tăng mãi.
4. **Đường nóng không chạm database.** Thao tác, báo vị trí và phát cue chỉ dùng bộ nhớ và Redis.

### 8.2. Realtime (Rust, Tokio)

```mermaid
flowchart TB
  store["Trạng thái show<br/>chỉ đọc, thay nguyên bản"] --> coordinator["Room coordinator<br/>1 task mỗi show"]
  coordinator -->|"JSON đã mã hóa"| shardA["Shard 1<br/>tối đa 1.000 khách"]
  coordinator --> shardB["Shard 2"]
  coordinator --> shardC["Shard N"]
  shardA --> connectionsA["Mỗi khách 1 task"]
  shardB --> connectionsB["Mỗi khách 1 task"]
  shardC --> connectionsC["Mỗi khách 1 task"]
  connectionsA -->|"bộ đếm atomic"| shardA
  shardA -->|"tổng mỗi 250 ms"| coordinator
```

| Kỹ thuật | Dùng ở đâu | Được gì |
|---|---|---|
| Runtime đa luồng, mỗi khách một task | Kết nối WebSocket | Tận dụng mọi nhân CPU |
| Chia show đông thành nhiều shard | Phát tin, gộp thao tác | Một show quá đông không dồn vào một task |
| Bộ đếm atomic cho mỗi shard | Mọi thao tác trong danh mục | Không cần khóa khi hàng nghìn người cùng bấm |
| Kênh `watch` (chỉ giữ bản mới nhất) | Cue, nhịp phòng | Khách chậm tự bỏ bản cũ, không giữ chân người khác |
| Kênh `mpsc` giới hạn 32 tin | Tin riêng từng khách | RAM mỗi khách có trần |
| Chia sẻ một vùng nhớ đã mã hóa | Phát tin | Không sao chép nội dung cho từng khách |
| Bộ sửa nhịp nằm trong task của khách | Báo vị trí | Không cần khóa, không cần tra bảng chung |
| Gom lô gửi Redis và Kafka | Ai đang online, ai đã nghe | Ít lượt gọi mạng |

Khách không nhận được tin trong 10 giây thì bị ngắt để nối lại. Việc nặng CPU không chạy trên luồng của Tokio.

### 8.3. Director (Go)

| Kỹ thuật | Dùng ở đâu | Được gì |
|---|---|---|
| Goroutine theo request, có `context` và hạn thời gian | API | Request treo không giữ tài nguyên |
| Giới hạn số việc đồng thời theo nhóm | Ghế, xin bài, đọc | Tranh ghế dồn dập không làm nghẽn lối vào |
| `singleflight` và bộ nhớ đệm ngắn hạn | Lịch và nội dung show | Nghìn người cùng hỏi, database chỉ đọc một lần |
| Mỗi phần outbox một goroutine | Gửi Kafka | Song song mà giữ thứ tự theo khóa |
| Mỗi partition một worker, ghi theo lô 500 | Đọc attendance | Song song theo partition, ít giao dịch |
| Mỗi show một goroutine hẹn giờ, một vòng hỏi chung | Cầm nhịp | Ngủ tới lúc cần; 1.000 show tốn khoảng 100 giao dịch mỗi giây |
| Worker pool bằng số nhân CPU | Phân tích file nhạc | Nạp nhiều bài cùng lúc mà không quá tải máy |

### 8.4. Khi quá tải thì bỏ gì trước

| Mức | Dấu hiệu | Hành động |
|---|---|---|
| 1 | Nhịp phòng trễ hơn 100 ms | Giảm `room_pulse` từ 4 xuống 2 lần/giây |
| 2 | Vẫn trễ | Giãn báo vị trí từ 5 lên 15 giây bằng `client_tuning` |
| 3 | Gần trần số kết nối | Báo chưa sẵn sàng để proxy chuyển khách sang bản khác |
| 4 | Mọi bản đều đầy | Khách mới xem qua HTTP, không có tương tác |

**Cue không bao giờ bị bỏ.** Vỗ tay chậm một chút thì phòng vẫn là phòng; sai bài thì không.

### 8.5. Scale: không đặt trần trong thiết kế

Không có hằng số nào giới hạn số khách, số show hay số máy. Khi lớn lên, điểm nghẽn sẽ chuyển chỗ, và mỗi mức có sẵn lối mở:

| Mức | Điểm nghẽn tiếp theo | Lối mở |
|---|---|---|
| **1. Một máy** | CPU, RAM, số kết nối | Thêm bản Realtime và Director |
| **2. Nhiều máy** | Tin gộp tăng theo bình phương số bản, vì bản nào cũng nghe mọi bản | Mỗi show có một bản làm *aggregator*; số tin chỉ còn tăng tuyến tính |
| **3. Một show khổng lồ** | Một kênh Redis và một aggregator | Gộp theo cây dựa trên các *khu* có sẵn (mục 9.2); Redis Cluster với sharded Pub/Sub |
| **4. Rất nhiều show** | Mọi bản Realtime đều đọc trạng thái của mọi show | Chia thành các *cell*: mỗi cell phục vụ một nhóm show, proxy chuyển khách theo `showId` |
| **5. Rất nhiều khách ghi** | Ghi vào Postgres | Partition theo `show_id`, bản đọc riêng, rồi mỗi cell một database |
| **6. Nhiều khu vực** | Độ trễ mạng | Mỗi khu vực một cụm Realtime, Kafka sao chép giữa các khu vực |

- **Đã làm:** mức 1, cùng ba điều kiện để mở mức sau mà không phải viết lại: `showId` có trong mọi khóa và mọi tin, cách gộp giữa các bản nằm sau port `PulseTopology`, và không có trạng thái riêng trên máy nào.
- **Chưa làm:** mức 2 tới 6. Mức 2 chỉ cần một bản hiện thực khác của `PulseTopology`. Chỉ làm khi thử tải cho thấy đã chạm điểm nghẽn.
- **Nói thẳng:** thiết kế không đặt trần, nhưng giới hạn thật luôn tồn tại và phụ thuộc số máy. Báo cáo thử tải ghi giới hạn đo được ở từng mức đã làm.

## 9. Chat và voice

### 9.1. Phạm vi

| | Trong bàn (tối đa 4 người) | Trong khu (khoảng 200 người) | Cả phòng |
|---|---|---|---|
| **Chat** | Có | Có | Không: hàng nghìn người cùng gõ thì không ai đọc kịp |
| **Voice** | Có | Không | Làm sau: giơ tay xin nói, chỉ giữa các bài |

Voice cả phòng không mở tự do vì sẽ át tiếng ca sĩ, và mọi loa đều vọng lại.

### 9.2. Khu

Phòng đông được chia thành các *khu* khoảng 200 người. Phòng ít người chỉ có một khu, nên ai cũng thấy nhau.

- Director xếp khu lúc cấp thẻ vào cửa: chọn khu đang đông nhất mà còn chỗ, dựa vào số người online. Mức 200 là mức mềm, lệch vài người không sao.
- Người ngồi cùng bàn luôn cùng khu; đổi bàn thì đổi khu theo bàn.
- Mỗi tin chỉ phát cho một khu, nên phòng 100.000 người thì một tin chat vẫn chỉ gửi tới khoảng 200 người.

### 9.3. Chat

```mermaid
flowchart LR
  sender["Người gửi"] --> gate["Realtime<br/>quyền, tần suất"]
  gate --> moderation["Chuỗi kiểm duyệt"]
  moderation -->|"đạt"| kafka["Kafka"]
  moderation -->|"không đạt"| rejected["chat_rejected"]
  kafka --> instances["Mọi bản Realtime"]
  instances -->|"bỏ người bị chặn"| receivers["Khu hoặc bàn"]
```

- **Thứ tự:** khóa Kafka là khu hoặc bàn, nên mọi người thấy tin theo cùng một thứ tự.
- **Lịch sử:** Realtime giữ 50 tin gần nhất của mỗi khu và bàn. Khi khởi động, nó đọc lại 15 phút cuối từ Kafka. Director nghe cùng topic đó và cất lời của người thật vào bảng `chat_messages`, **không tự xóa**. Realtime vẫn không chạm vào database, nên Postgres chậm thì chat vẫn chạy; tin chỉ được cất muộn hơn.
- **Đọc tin cũ:** `GET /api/v1/shows/{showId}/chat-messages` trả từng trang 40 tin, tính ngược từ tin cũ nhất trình duyệt đang có. Mã tin là UUIDv7 nên tăng theo thời gian, một chỉ mục `(show_id, channel_id, id)` là đủ cho trang nào cũng nhanh như nhau. Khách chỉ đọc được khu và bàn mình đang ngồi. Tin của người mình đã chặn, và tin người bị tắt tiếng nói trước đó, không hiện.
- **Riêng tư:** bảng không có cột tên; tên lấy từ `guests`. Khách bị quên sau 12 tháng thì tin còn, tên thì mất. Nhà nào không muốn cất thì đặt `CHAT_HISTORY=false`, khi đó Director chỉ đếm.
- **Giới hạn:** 200 ký tự, một tin mỗi 2 giây cho mỗi khách, tính chung mọi tab. Khu quá nhiều tin thì tự giãn thành một tin mỗi 5 rồi 10 giây.
- **Kiểm duyệt theo chuỗi:** ký tự lạ, tin lặp, đường link, danh sách từ cấm (đã chuẩn hóa dấu tiếng Việt và cách viết lách). Mỗi luật là một bước riêng.
- **Chặn:** Realtime không gửi tin của người bị chặn cho người đã chặn. Nếu hai người đang cùng bàn, Director bảo LiveKit ngừng gửi tiếng giữa họ.
- **Báo cáo:** Director lưu bản chụp tin nhắn, lấy từ bản Realtime gửi vào Redis (`chat:{id}`), nên người báo cáo không tự bịa được nội dung. Ba người khác nhau báo cùng một người trong 10 phút thì người đó tạm bị tắt tiếng 15 phút, chờ người vận hành xem. Tắt tiếng có hạn, để nhóm báo cáo ác ý không cấm được ai lâu.
- **Lúc đèn tắt:** ô chat tự thu lại. Trong bài, ô chat mờ đi. Ô chat không bao giờ đè lên khung YouTube.

Giới hạn thật: khách ẩn danh xóa cookie là thành người mới. Giới hạn số khách mới theo địa chỉ mạng giúp giảm, không chặn hết.

### 9.4. Voice

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant D as Director
  participant L as LiveKit
  B->>D: xin thẻ voice của bàn
  D->>D: kiểm tra ghế, tắt tiếng, chặn
  D-->>B: thẻ ngắn hạn, chỉ dùng cho bàn này
  B->>L: nối WebRTC, chỉ gửi tiếng
  L-->>B: tiếng của người cùng bàn
  Note over D,L: Rời ghế hoặc bị tắt tiếng thì<br/>Director đưa người đó ra khỏi phòng voice
```

- **Mỗi bàn là một phòng LiveKit.** Chỉ có tiếng, không có hình, không ghi âm.
- **Mic tắt sẵn.** Mặc định là giữ nút để nói; có thể chuyển sang mở liên tục.
- **Tiếng nhạc là chính:** trong bài, giọng nói tự nhỏ đi thành thì thầm. Hệ thống chỉnh tiếng nói, không chỉnh tiếng YouTube.
- **Khuyên dùng tai nghe,** vì loa ngoài có thể làm nhạc vọng vào mic.
- **Đối chiếu định kỳ:** Director so danh sách ghế với người đang trong phòng voice và sửa nếu lệch. Nhờ vậy lỗi lúc gọi LiveKit không để ai nghe lén bàn mình đã rời.
- **Scale:** thêm máy LiveKit; Redis giúp định tuyến giữa các máy ([tài liệu cấu hình](https://www.github.com/livekit/livekit/blob/master/config-sample.yaml)). LiveKit cần mở cổng UDP và dùng máy riêng khi đông ([tài liệu cổng](https://docs.livekit.io/home/self-hosting/ports-firewall/)).
- **Băng thông (ước tính):** 5.000 người ngồi kín bàn bốn và cùng nói là 15.000 luồng tiếng. Với khoảng 32 kbit/giây mỗi luồng, cần gần 480 Mbit/giây. Giữ nút để nói làm con số thật thấp hơn nhiều.

### 9.5. Ràng buộc pháp lý

[Nghị định 147/2024](https://vov.vn/xa-hoi/tu-hom-nay-nguoi-dung-mxh-phai-xac-thuc-moi-duoc-dang-bai-binh-luan-post1144421.vov) yêu cầu mạng xã hội xác thực tài khoản bằng số điện thoại Việt Nam thì người dùng mới được đăng bài, bình luận. Tôi chưa xác định được ohlalalune có thuộc diện này không. Thiết kế chuẩn bị sẵn:

- Quyền chat và voice đi qua `ChatEligibility`, đặt bằng biến `CHAT_ELIGIBILITY`: `disabled` (mặc định), `invited_only` với mã mời cho đêm thử, `everyone` cho máy cá nhân. Nếu luật yêu cầu xác thực số điện thoại thì thêm một cách nữa; chưa làm vì chưa biết có cần không.
- Xem show không bao giờ phụ thuộc quyền này.

## 10. Clean Architecture

### 10.1. Các tầng

```mermaid
flowchart LR
  bootstrap["Bootstrap<br/>ghép mọi thứ, cấu hình"] --> adapters
  adapters["Adapters<br/>HTTP, WebSocket, Postgres,<br/>Kafka, Redis, kho file"] --> application
  application["Application<br/>use case và port"] --> domain
  domain["Domain<br/>luật của phòng trà"]
```

Phụ thuộc chỉ đi từ ngoài vào trong.

| Tầng | Chứa gì | Không được biết |
|---|---|---|
| **Domain** | Timeline, cue, sửa nhịp, thao tác, ghế, vòng đời show. Hàm và kiểu thuần | I/O, đồng hồ, framework, JSON, `contracts/` |
| **Application** | Use case như `SkipSegment`, `TakeSeat`, `SelectRequestedSong`; các port mà use case cần | SQL, Kafka, Redis, HTTP |
| **Adapters** | Hiện thực các port; đổi kiểu của contracts sang kiểu của domain và ngược lại | Luật nghiệp vụ |
| **Bootstrap** | Đọc cấu hình, tạo adapter, ghép vào use case, bật và tắt êm | Luật nghiệp vụ |

- **Thời gian và số ngẫu nhiên** đi qua port `Clock` và `IdentifierGenerator`, nên test không phụ thuộc giờ thật.
- **Giao dịch** đi qua port `UnitOfWork`: use case nói "lưu show và gửi sự kiện cùng nhau", adapter Postgres lo giao dịch và outbox.
- **Lỗi:** domain và application trả lỗi có kiểu. Chỉ adapter đổi sang mã HTTP hay mã đóng WebSocket.
- **Ngoại lệ có chủ đích:** tầng application của Realtime được dùng `tokio` cho task và kênh, vì actor là cách tổ chức của chính nó. Tầng domain thì không.

### 10.2. Ví dụ: bỏ qua một bài

1. `stage-manager` (adapter) đọc tham số, gọi use case `SkipSegment`.
2. `SkipSegment` lấy show qua `ShowRepository`, lấy giờ qua `Clock`.
3. `Timeline.skipCurrent(now)` ở domain tính bản mới, hoặc trả lỗi `ShowNotRunning`.
4. Use case lưu qua `UnitOfWork`; adapter ghi `shows`, `show_events`, `outbox_messages` trong một giao dịch.

Bước 3 test được bằng hàm thuần. Bước 2–4 test bằng adapter trong bộ nhớ. Chỉ adapter Postgres cần database thật.

### 10.3. Máy kiểm, không dựa vào ý thức

| Nơi | Cách chặn import sai tầng |
|---|---|
| **Rust** | Mỗi tầng một crate. Crate domain không khai báo `tokio`, `rdkafka`, `redis`, nên dùng là không biên dịch được |
| **Go** | `depguard` trong `golangci-lint`, chạy ở CI. Liệt kê từng gói chuẩn được dùng, vì `$gostd` sẽ cho lọt cả `net/http` |
| **TypeScript** | ESLint `no-restricted-imports` giữa các thư mục |

### 10.4. Chuẩn hoàn thành

Làm ít tính năng mỗi đợt, nhưng phần đã làm thì phải trọn. Một thay đổi chỉ xong khi:

- Đúng tầng, có test cho domain, use case và adapter liên quan.
- Mọi lượt gọi ra ngoài có hạn thời gian; lỗi được xử lý rõ ràng.
- Có log, số đo và tắt êm nếu là tiến trình chạy lâu.
- Contract, fixture và tài liệu cập nhật trong cùng thay đổi.
- Không có đoạn tạm kiểu "sửa sau", không bỏ qua test.

Chỗ nào chỉ là đọc rồi trả ra thì làm đơn giản. Không thêm tầng hay interface chỉ để cho đủ hình thức.

## 11. Contracts và shared

### 11.1. Contracts: luật bắt buộc

Hai service viết bằng hai ngôn ngữ và deploy riêng. Lệch một trường là hỏng lúc đang chạy mà trình biên dịch không báo, nên contract là một phần của hệ thống, không phải tài liệu kèm theo.

`contracts/` là nguồn duy nhất cho mọi thứ đi qua ranh giới:

| Ranh giới | Định nghĩa |
|---|---|
| Kafka | JSON Schema cho từng topic và phiên bản |
| WebSocket | JSON Schema cho từng `type` |
| HTTP | `openapi.yaml` |
| Tin gộp qua Redis | JSON Schema, vì các bản Realtime cũ và mới chạy song song khi cập nhật |
| Thao tác, khung cảnh, kiểu sân khấu | Danh mục dùng chung |

**Các luật:**

1. **Sửa contract trước, code sau,** trong cùng một pull request.
2. **Không gửi gì ngoài contract.** Tin chưa có schema thì không được gửi.
3. **Trong cùng phiên bản chỉ được thêm trường không bắt buộc.** Xóa, đổi tên, đổi kiểu hay thêm trường bắt buộc là không tương thích.
4. **Thay đổi không tương thích thì lên `v2`.** Bên gửi phát cả `v1` và `v2` cho tới khi không còn ai đọc `v1`.
5. **Bên gửi chặt, bên nhận rộng.** Bên gửi phải đúng schema từng trường; bên nhận bỏ qua trường lạ để bản cũ đọc được tin của bản mới.
6. **Bên nhận luôn kiểm tra.** Tin sai không được làm sập service:

| Tin sai ở | Xử lý |
|---|---|
| Kafka, trạng thái show hoặc bàn | Giữ bản đúng gần nhất, ghi log và báo động |
| Kafka, attendance | Chuyển sang dead-letter |
| WebSocket từ trình duyệt | Trả mã lỗi; sai nhiều lần thì ngắt |
| HTTP | Trả `400` với chi tiết từng trường |

**CI chặn bằng ba bước:** fixture phải đúng schema; kiểu dữ liệu của Go, Rust và TypeScript đọc rồi ghi lại fixture phải ra cùng nội dung; schema mới phải đọc được mọi fixture đã phát hành. Fixture đã phát hành không được sửa.

### 11.2. Shared: dùng lại phần kỹ thuật

Go và Rust không dùng chung code được, nên mỗi ngôn ngữ một package:

| Phần | Go | Rust |
|---|---|---|
| Đọc và kiểm tra cấu hình | Có | Có |
| Log JSON | Có | Có |
| Retry có độ trễ ngẫu nhiên | Có | Có |
| Bulkhead | Có | Chưa cần |
| Circuit breaker | Chưa cần | Có |
| Health check, bật và tắt êm | Có | Có |

Vỏ của tin Kafka (phiên bản, kiểm tra) nằm trong `contracts/`, vì nó là một phần của contract.

**Luật cho `shared/`:**

- **Không có nghiệp vụ.** Không có show, ghế, bài hát hay thao tác. Nếu hai service cần cùng một luật, luật đó được khóa bằng fixture trong `contracts/`.
- Tầng domain không được dùng `shared/`.
- Chỉ đưa vào khi đã có nơi dùng thật, không viết sẵn phòng khi cần.
- `shared/` có test và job CI riêng. Đổi `shared/` thì CI chạy lại mọi service dùng nó.

## 12. Design pattern

**Quy tắc:** chỉ thêm pattern khi có từ hai cách làm thật sự khác nhau, hoặc có một lỗi cụ thể cần chặn.

### 12.1. Trong code

| Pattern | Ở đâu | Giải quyết gì |
|---|---|---|
| **Strategy** | `SourcePolicy` (Go) cho YouTube, audio, video | Mỗi nguồn có luật ghép và cách kiểm tra riêng |
| **Strategy + Registry** | `SceneComposer` (Go), mỗi khung cảnh một bản | Thêm khung cảnh không sửa code cũ |
| **Strategy** | `GestureAggregator` (Rust): `rate`, `share`, `burst`, `table` | Thêm thao tác không sửa đường xử lý |
| **Strategy** | `PulseTopology` (Rust): hiện là nghe chéo; aggregator thêm sau cùng port | Đổi cách gộp khi thêm máy |
| **Strategy + Registry** | `MusicProvider` (Go) và `TrackPlayer` (TypeScript), mỗi nơi có nhạc một bản | Thêm một nguồn nhạc cho link khách dán mà [không sửa phần còn lại](guest-songs-design.md#3-nguồn-nhạc-là-một-chiến-lược) |
| **Strategy** | `PlaybackSource`, `Staging` (TypeScript) | Giao diện đổi nguồn và kiểu sân khấu theo cue |
| **Ports and Adapters** | Repository, message bus, pulse bus | Logic không biết Postgres, Kafka hay Redis; test bằng bản trong bộ nhớ |
| **Chain of Responsibility** | Các bước kiểm duyệt tin nhắn | Thêm, bớt, đổi thứ tự luật mà không sửa luật khác |
| **Strategy** | `ChatEligibility` (Go) | Đổi điều kiện được chat theo yêu cầu pháp lý |
| **State machine** | Vòng đời show (Go), vòng đời kết nối (Rust `enum`) | Chuyển trạng thái sai bị chặn; Rust bắt xử lý đủ trường hợp lúc biên dịch |
| **Actor** | Room coordinator và shard | Mỗi task sở hữu dữ liệu của mình, nói chuyện bằng tin nhắn |
| **Decorator** | `cache.Shows` bọc kho show của Postgres (Go); lớp chung quanh mọi handler HTTP lo hạn giờ, số đo và lỗi | Thêm chức năng mà không sửa phần lõi |
| **Builder** | Dựng timeline từ file chương trình | Kiểm tra đủ và đúng trước khi có một timeline hợp lệ |
| **Functional core, imperative shell** | `resolveTimeline`, tạo cue, sửa nhịp | Phần khó nhất là hàm thuần, test nhanh và đo benchmark được |

Luật sửa nhịp (`CorrectionPolicy`) không phải Strategy: mọi nguồn phát dùng chung một bộ ngưỡng chỉnh được bằng cấu hình.

Ở Rust, tập lựa chọn đóng (như nguồn phát) dùng `enum`; chỗ cần thay bằng bản giả khi test dùng `trait`.

### 12.2. Giữa các service

| Pattern | Ở đâu | Chặn lỗi gì |
|---|---|---|
| **Transactional outbox** | Director gửi Kafka | Database đã đổi mà tin không đi, hoặc ngược lại |
| **Idempotent consumer** | Mọi bên nhận | Tin trùng |
| **Optimistic concurrency** | `revision` của show | Hai bên ghi đè nhau |
| **Lease** | Cầm nhịp | Nhiều bản làm cùng một việc |
| **Event-carried state transfer** | Compacted topic | Realtime phải gọi Director để hỏi trạng thái |
| **Circuit breaker** | Redis | Redis chậm kéo chậm cả phòng |
| **Bulkhead** | Nhóm việc trong Director | Một chức năng nghẽn làm nghẽn tất cả |
| **Load shedding, backpressure** | Mục 8.4 | Quá tải thành sập |
| **Retry có độ trễ ngẫu nhiên** | Trình duyệt, Kafka | Cả phòng nối lại cùng lúc |
| **Dead-letter** | Attendance, lệnh và câu trả lời của Ví | Một tin hỏng chặn cả partition |
| **Saga (orchestration)** | Mua vé, trả vé, hủy đêm diễn. Director điều phối, xem [Quầy vé](box-office-design.md) | Đã trừ điểm mà không có vé, hoặc giữ chỗ mà không trả điểm |

Saga chỉ dùng cho việc trải qua hai database. Mọi việc nằm trong một service vẫn là một giao dịch; saga cũng không thay outbox, hai thứ giải quyết hai việc khác nhau.

### 12.3. Đã cân nhắc và không dùng

| Pattern | Vì sao không | Khi nào cần |
|---|---|---|
| **Event sourcing** | `show_events` là nhật ký để tra cứu; trạng thái đọc thẳng từ `shows`. Dựng lại từ sự kiện chỉ thêm việc | Cần tua lại hoặc phân nhánh lịch sử show |
| **CQRS đầy đủ** | Realtime đã là bên đọc riêng qua Kafka. Tách thêm model đọc trong Director chưa có lợi | Trang thống kê làm chậm đường ghi |
| **Two-phase commit** | Chậm, và khóa lẫn nhau khi có sự cố | Không dự kiến |

## 13. Dữ liệu

Một database, chỉ Director truy cập. Ví điểm có database riêng; các bảng của vé, quản trị và ví nằm ở [thiết kế quầy vé](box-office-design.md#6-dữ-liệu).

| Bảng | Cột chính | Ràng buộc đáng chú ý |
|---|---|---|
| `shows` | `title`, `mode`, `status`, `starts_at`, `revision`, `timeline`, `ended_at`, `retired_at` | `revision` chỉ tăng; `timeline` chứa cả khung cảnh, bài hát và ánh sáng đã dựng |
| `show_requestable_performances` | `show_id`, `performance_id`, `performance`, `rights_note` | Danh sách được xin trong đêm |
| `show_events` | `show_id`, `revision`, `kind`, `timeline`, `created_at` | PK `(show_id, revision)`; chỉ thêm. Sau 30 ngày `timeline` được bỏ trống, dòng còn lại |
| `show_table_counters` | `show_id`, `last_number` | Cấp số bàn liên tục mà không khóa cả show |
| `show_leases` | `show_id`, `holder_id`, `expires_at` | PK `show_id`; đêm diễn do người điều khiển giữ, phòng 24/7 do người mời khách giả lập giữ |
| `guests` | `display_name`, `session_token_hash`, `last_seen_at` | Không có IP; địa chỉ thư nằm riêng ở `mailboxes` |
| `show_tables` | `show_id`, `table_number`, `position`, `invite_code`, `revision` | `UNIQUE (show_id, table_number)`, `UNIQUE (invite_code)` |
| `seat_assignments` | `show_id`, `table_id`, `chair_number`, `guest_id` | PK `(table_id, chair_number)`; `UNIQUE (show_id, guest_id)`; ghế 1–4 |
| `song_requests` | `show_id`, `guest_id`, `performance_id`, `dedication_key` | PK `(show_id, guest_id)` |
| `attendances` | `show_id`, `guest_id`, `segment_id` | PK `(show_id, guest_id, segment_id)` |
| `show_encores` | `show_id`, `performance_id`, `performance` | PK `show_id`; để riêng vì timeline được gửi cho khách |
| `show_moments` | `show_id`, `at`, `pulse`, `performance_id` | PK `(show_id, at)`; không có khách nào trong đó |
| `show_messages` | `show_id`, `at`, `messages` | Số tin chat mỗi 10 giây, không có nội dung |
| `show_hours` | `show_id`, `hour`, `performance_id` và các tổng | Cộng dồn ngay khi ghi khoảnh khắc ([thiết kế](statistics-design.md)) |
| `performed_songs` | `show_id`, `performance_id`, `song_key`, `title` | Tên các bài từng ở trong chương trình |
| `count_progress` | `topic`, `partition`, `next_offset` | Đã đếm chat tới đâu, ghi cùng transaction với số đếm |
| `guest_blocks` | `guest_id`, `blocked_guest_id` | PK cả hai cột |
| `chat_reports` | `message_id`, `reporter_guest_id`, `author_guest_id`, `message_text`, `reason` | PK `(message_id, reporter_guest_id)` |
| `guest_mutes` | `guest_id`, `muted_until`, `reason` | |
| `notices` | `guest_id`, `show_id`, `kind`, `reference`, `mail_state`, `next_attempt_at`, `useful_until` | `UNIQUE (show_id, kind, guest_id, reference)`: một tin chỉ ghi một lần |
| `mailboxes` | `guest_id`, `address`, `time_zone`, `is_confirmed`, `off_code` | Chỉ khi khách tự nhập; tắt là xóa |
| `devices` | `guest_id`, `endpoint`, `public_key`, `secret`, `time_zone` | Trình duyệt muốn nhận tin đẩy; tối đa 10 máy một khách |
| `pushes` | `notice_id`, `device_id`, `attempts`, `next_attempt_at` | Hàng đợi tin đẩy, xong thì xóa dòng |
| `favourite_songs` | `guest_id`, `song_key`, `title`, `artist` | Khách thích bài nào ([thiết kế](favourite-songs-design.md)), duy nhất `(guest_id, song_key)` |
| `heard_songs` | `guest_id`, `song_key`, `show_title`, `heard_at`, `times` | [Nhật ký nghe](listening-diary-design.md): một dòng cho mỗi bài, duy nhất `(guest_id, song_key)` |
| `show_songs` | `show_id`, `song_key` | Mục lục: bài nào có ở đêm chưa xong nào |
| `show_wishes` | `show_id`, `guest_id`, `wish`, `told_at` | PK `(show_id, guest_id)` |
| `notice_switches` | `kind`, `channel`, `is_on` | Chỉ có dòng khi khác mặc định |
| `outbox_messages` | `id`, `shard`, `topic`, `message_key`, `payload`, `published_at` | Index một phần `(shard, id)` với `published_at IS NULL` |

- **Cuống vé không có bảng riêng.** Nó được ghép từ `attendances`, `shows` và `seat_assignments`, vì show đã kết thúc thì không đổi nữa.
- Bài hát và khung cảnh không có bảng riêng: chúng nằm trọn trong `shows.timeline`, nên một bản timeline tự đủ nghĩa. `sceneryKey` là giá trị liệt kê trong contracts; frontend giữ phần vẽ.
- Bản dựng nằm ở `internal/adapters/postgres/migrations`, nhúng trong chương trình; `cmd/migrate` chạy trước khi bật bản mới.
- Bảng nào được dọn và sau bao lâu: [`housekeeping.yaml`](../../../services/director-service/housekeeping.yaml) của từng service ([thiết kế](housekeeping-design.md)).
- Thời gian lưu bằng `timestamptz`, truyền bằng UTC. Múi giờ chỉ xử lý ở giao diện.
- Ký tự U+0000 bị chặn khi kiểm tra đầu vào, vì hợp lệ trong JSON nhưng Postgres từ chối.

### Redis

| Khóa | Kiểu | Việc |
|---|---|---|
| `pulse:{showId}` | Pub/Sub | Thao tác đã gộp của từng bản |
| `presence:{showId}:areaId` | Sorted set, điểm là giờ hết hạn | Đếm khách không trùng giữa các bản; ai cùng bàn đang online |
| `area-count:{showId}` | Hash | Số khách mỗi khu, để Director chọn khu còn chỗ |
| `audience:{showId}` | Bộ nhớ đệm ngắn hạn | Tổng số khách của phòng |
| `chat:<id>` | Chuỗi, hết hạn sau 24 giờ | Bản gốc của tin nhắn, để kiểm tra báo cáo; tin cũ hơn thì tìm trong Postgres |
| `instances:realtime` | Hash có giờ cập nhật | Số liệu cho trang Hậu trường |
| `rate:…` | Bộ đếm có hạn | Giới hạn tần suất dùng chung giữa các bản Director |

Dấu ngoặc nhọn trong ba khóa đầu là hash tag của Redis Cluster: dữ liệu của một show nằm cùng một chỗ.

Xóa sạch Redis không mất dữ liệu nào cần giữ.

## 14. Giao diện (Next.js)

```mermaid
flowchart TB
  live["Live client<br/>WebSocket, đồng hồ"] -->|"cue"| stage["Stage<br/>chuyển cảnh mượt"]
  live -->|"lệnh tua"| source
  stage --> scenery["Scenery<br/>mỗi khung cảnh một module"]
  stage --> staging["Staging<br/>mỗi kiểu sân khấu một module"]
  staging --> source["Playback source<br/>YouTube hoặc audio"]
  source -->|"vị trí đang phát"| live
  scenery --> canvas["Canvas 2D"]
  staging --> canvas
  source --> player["Khung phát<br/>phần tử DOM trên canvas"]
```

- **Giao diện mỏng.** Không có quy tắc nghiệp vụ, không `Math.random()` cho những gì cả phòng phải thấy giống nhau, không ngưỡng đồng bộ. Phép tính duy nhất với show là `giờ server - startsAt`.
- **React chỉ lo trang và bảng bên cạnh.** Không có hộp thoại nổi: chat, bàn, xin bài nằm ở cột bên hoặc nửa dưới màn hình, sân khấu thu lại, nên không bao giờ đè lên YouTube. Vòng vẽ 60 hình/giây là TypeScript thuần, không đi qua React state.
- **Máy trạng thái của demo được bỏ.** Demo tự quyết định khi nào đổi pha; bản mới làm theo cue. Phần chuyển ánh sáng và phần vẽ dùng lại được.
- **Mỗi khung cảnh** cung cấp: lớp nền vẽ sẵn, đạo cụ, giàn đèn, thời tiết, tiếng nền và `screenAnchor` (vị trí khung video). Lớp tĩnh chỉ vẽ lại khi đổi kích thước màn hình.
- **Khung YouTube** là phần tử nằm trên canvas, không có gì đè lên. Lớp tối của demo phải chuyển vào canvas. Khung chỉ được tạo khi tới bài.
- **Kích thước:** màn hẹp dưới 480 px thì khung tràn hết chiều ngang. Ở 360 px, khung 16:9 cao 202 px, vừa qua mức tối thiểu 200 px; hẹp hơn nữa thì tăng chiều cao khung.
- **Lỗi trình phát** (100, 101, 150): chuyển ngay sang `fallbackStagingMode` có sẵn trong dữ liệu bài, và báo về qua `playback_report`.
- **`Referrer-Policy`** là `strict-origin-when-cross-origin`. YouTube cần referrer, thiếu thì báo lỗi 153.

## 15. Bảo mật và riêng tư

| Chủ đề | Cách làm |
|---|---|
| **Danh tính** | Token ngẫu nhiên 256 bit trong cookie `HttpOnly`, `Secure`, `SameSite=Lax`; database chỉ lưu hash |
| **Thẻ vào cửa** | Token ký Ed25519, chứa `guestId`, `showId`, hạn tới hết show cộng 1 giờ (phòng mở suốt: 12 giờ). Realtime chỉ giữ khóa công khai, nên tự kiểm tra được khi Director sập |
| **Đổi khóa ký** | Thẻ mang mã khóa; Realtime nhận hai khóa cùng lúc trong thời gian chuyển |
| **WebSocket** | Không dùng cookie: phải có thẻ vào cửa trong tin đầu tiên, nên trang khác không mượn được phiên của khách và không cần kiểm tra `Origin`. Giới hạn kích thước tin, tần suất, số kết nối mỗi khách và số kết nối chưa xưng danh |
| **API** | Từ chối yêu cầu ghi do trang khác gửi (`CrossOriginProtection`); tối đa 120 khách mới mỗi phút từ một địa chỉ mạng, đủ cho nhiều người chung mạng di động |
| **Link nhạc khách dán** | Director không mở địa chỉ đó: chỉ tách mã bài rồi hỏi địa chỉ cố định của nguồn, có hạn giờ và giới hạn kích thước |
| **Link mời bàn** | Mã ngẫu nhiên 128 bit, giới hạn số lần thử theo địa chỉ mạng |
| **Tên hiển thị** | Tối đa 24 ký tự, bỏ ký tự điều khiển, chỉ người cùng bàn thấy |
| **Địa chỉ thư** | Chỉ nhận sau khi gõ đúng mã 6 số; không vào log hay Kafka. Mã tắt thư nằm sau dấu `#` của link nên không tới log nào, và chỉ làm được việc tắt thư |
| **Trang Hậu trường** | Chỉ số tổng hợp, không có tên hay mã khách |
| **Kafka** | Director chỉ ghi topic trạng thái, Realtime chỉ ghi topic attendance và chat |
| **Xóa dữ liệu** | Khách không quay lại 12 tháng thì xóa cùng ghế, giấy xin bài và lịch sử nghe |

Thẻ vào cửa không thu hồi được trước hạn, nên chỉ phát từ giờ mở cửa. Với đêm có bán vé, vé bị xé ở đúng bước đó và không trả lại được nữa.

## 16. Khi có sự cố

| Sự cố | Khách thấy | Hệ thống tự làm |
|---|---|---|
| Director cầm nhịp chết | Không gì cả | Bản khác nhận việc sau tối đa khoảng 10 giây |
| Mọi Director chết | Nhạc vẫn chạy; tạm không chọn ghế, xin bài hay vào mới được | Bài mặc định phát ở chỗ dành cho bài khách xin |
| Một Realtime chết | Nhạc vẫn chạy, vẫn chuyển đoạn đúng giờ nhờ `next`; thao tác ngắt vài giây | Trình duyệt nối lại với độ trễ ngẫu nhiên tăng dần; bản mới tính lại cue từ timeline |
| Mọi Realtime chết | Xem tiếp qua HTTP, không có tương tác | Director trả cue mỗi 10 giây |
| Kafka chết | Thay đổi đến trễ, chat tạm dừng | Outbox giữ tin, gửi tiếp theo thứ tự. Realtime mới bật thì chưa sẵn sàng nhận khách |
| Redis chết | Thao tác chỉ thấy trong cùng một bản, số khách ẩn | Giới hạn tần suất dùng bộ đếm trong từng bản |
| PostgreSQL chết | Như mọi Director chết | Realtime không bị ảnh hưởng |
| Tin trùng hoặc cũ | Không gì cả | Bỏ qua theo `revision` |
| Media chết giữa chừng | Không gì cả | Kafka giao lại việc; kết quả ghi đè đúng chỗ cũ |
| Kho file chết | Ban nhạc nhà chơi thay các bài lấy từ kho | Việc tải lên và xử lý chờ tới khi kho sống lại |
| Máy chủ thư chết | Thông báo trên trang vẫn có | Thư chờ và thử lại, giãn từ 1 phút tới 1 giờ; quá giờ mở màn thì bỏ |
| Dịch vụ đẩy của một hãng chết | Máy của hãng khác vẫn có tin | Tin của các máy đó chờ và thử lại, quá hạn thì bỏ |
| LiveKit chết | Voice ngắt, chat và mọi thứ khác vẫn chạy | Trình duyệt thử nối lại; Director ngừng cấp thẻ voice |
| Video bị gỡ | Ban nhạc chơi giữa giờ tới bài sau | Ghi nhận lỗi để người vận hành thay bài |

**Phép thử chính:** `make chaos-director` tắt cả hai Director giữa show 24 khách, bỏ qua một bài khi chúng sống lại, rồi khởi động lại một Realtime. Lần chạy gần nhất: không thiếu cue nào, cue trễ nhất 4 ms, mọi khách của bản Realtime vừa tắt đều vào lại.

## 17. Quan sát và đo tải

- **Số đo (Prometheus):** số kết nối, độ trễ gửi timeline, tin trong outbox, độ trễ đọc Kafka, độ lệch phát nhạc của khách, tỉ lệ lỗi trình phát, số lần đổi người cầm nhịp.
- **Log:** JSON, có `showId` và `instanceId`; không ghi token hay tên khách.
- **Grafana:** bảng điều khiển nằm trong repo, bật bằng `make observe`.

Đo ngày 25/12/2026 bằng `make load-test`, khách và hệ thống chung một máy 32 luồng ([báo cáo đầy đủ](../../../tools/load-test/latest-report.md)):

| Bài đo | Mục tiêu | Đo được |
|---|---|---|
| 5.000 kết nối cùng show, hai bản Realtime | Không rớt kết nối | Rớt 0 |
| Từ lúc một người nâng ly tới lúc người khác nhận | p95 ≤ 600 ms (hai nhịp 250 ms cộng mạng) | p95 473 ms |
| Từ lúc bỏ qua bài tới lúc khách nhận cue | p99 ≤ 2 giây | p99 35 ms |
| 5.000 khách nối lại cùng lúc | Tất cả vào lại trong 30 giây | 1,5 giây |
| RAM Realtime cho mỗi khách | Ghi lại | Khoảng 174 KB ở lúc cao nhất |

**Nhiều phòng cùng lúc** (`measure.mjs --rooms 10`) đo riêng, xem [thiết kế](parallel-rooms-design.md#2-đo-trước-khi-sửa).

**Các kiểu thử tải.** Đã làm "Dồn cục" (15 giây thay vì một phút) và "Phá khi đang tải" cho Director và Realtime với 24 khách. Ba kiểu còn lại chưa chạy:

| Kiểu | Cách làm | Trả lời câu hỏi |
|---|---|---|
| Tăng dần tới khi gãy | Thêm khách đều đặn tới khi trễ hoặc lỗi vượt mức | Giới hạn thật là bao nhiêu, phần nào gãy trước |
| Dồn cục | 5.000 khách vào trong một phút, như lúc mở cửa | Lối vào có chịu được không |
| Kéo dài | Tải vừa trong hai giờ | Có rò bộ nhớ không |
| Thêm bản | Cùng cách đo với 1, 2 và 4 bản Realtime | Thêm máy thì sức chịu tăng bao nhiêu |
| Phá khi đang tải | Tắt Director, Realtime, Redis, Kafka lúc đang đông | Mục 16 có đúng không |

Để tìm giới hạn thật, máy tạo tải phải tách khỏi máy chạy hệ thống. Số ở trên là mức thấp nhất đạt được. Bài kéo dài và bài tăng tới khi gãy chạy riêng, không nằm trong CI.

Báo cáo phải ghi cấu hình máy và cách đo. Không đạt thì ghi số thật và nguyên nhân.

## 18. Cấu trúc repo

```txt
ohlalalune/
├── apps/
│   └── ohlalalune-lounge/             # Next.js
│       ├── src/
│       │   ├── app/                 # trang, gồm /admin và /wallet
│       │   ├── components/          # bảng, nút, vé, chia theo trang
│       │   │   ├── home/, room/, ticket/, my/, admin/
│       │   │   └── common/          # thứ nhiều trang cùng dùng
│       │   ├── stage/               # mọi thứ được vẽ
│       │   │   ├── room/            # vòng vẽ, bố cục, ánh sáng, khán giả, kiểu sân khấu
│       │   │   ├── sceneries/       # mỗi khung cảnh một file
│       │   │   ├── seasons/         # mỗi mùa một file
│       │   │   ├── performers/      # ca sĩ, ban nhạc
│       │   │   └── drawing/         # màu, cọ, số ngẫu nhiên theo seed
│       │   ├── api/, live/          # gọi Director; WebSocket, đồng hồ, cue, voice
│       │   ├── playback/            # YouTube, file nhạc, ban nhạc nhà
│       │   └── text/                # chữ tiếng Việt
│       └── tests/{unit,browser,stack,measure}/
├── services/
│   ├── director-service/            # Go
│   │   ├── cmd/{service,migrate,stage-manager}/
│   │   ├── internal/
│   │   │   ├── domain/              # show, table, songrequest, guest, ticketing, points, staff…
│   │   │   ├── application/         # use case và port
│   │   │   ├── adapters/            # httpapi, postgres (có migrations), kafka, redis, livekit…
│   │   │   └── bootstrap/
│   ├── wallet-service/              # Go, cùng cách chia tầng
│   │   ├── cmd/{service,migrate,ledger-audit}/
│   │   └── internal/{domain,application,adapters,bootstrap}/
│   ├── media-service/               # Go và ffmpeg, không có database
│   │   ├── cmd/{service,prepare}/
│   │   └── internal/{domain,application,adapters,bootstrap}/
│   └── realtime-service/            # Rust, Cargo workspace
│       └── crates/
│           ├── domain/              # timeline, cue, sửa nhịp, thao tác
│           ├── application/         # coordinator, shard, kết nối, port
│           ├── adapters/            # websocket, kafka, redis
│           └── service/             # bootstrap, main.rs
├── contracts/
│   ├── schemas/{kafka,websocket,pulse,redis,token,media}/
│   ├── fixtures/                    # ca mẫu dùng chung ba ngôn ngữ
│   ├── gestures.json
│   ├── openapi.yaml
│   ├── go/
│   ├── rust/
│   └── typescript/
├── shared/
│   ├── go/                          # database, outbox, broker, kho file, log, máy chủ HTTP
│   └── rust/
├── programmes/                      # chương trình diễn, YAML
├── infra/{postgres,redis,kafka,object-store,livekit,proxy,observability}/
├── tools/{chaos,ci,load-test,pretend-push}/
├── agent-system/{rules,plans}/
├── docker-compose-local.yaml
├── run.sh, run.cmd, Makefile        # mọi lệnh nằm trong run.sh
├── AGENTS.md
└── CLAUDE.md
```

Mỗi service có `docker-compose-local.yaml`, `Dockerfile.local` và `Dockerfile.prod` riêng; Compose gốc gộp lại. Bên trong, thư mục chia theo tầng để luật phụ thuộc kiểm được bằng máy.

**Cổng trên máy** khác các cổng mặc định, để không đụng chương trình khác đang chạy:

| Lounge, API và WebSocket (qua Caddy) | Postgres | Kafka | Redis | Kho file | LiveKit | Grafana |
|---|---|---|---|---|---|---|
| 42300 | 25432 | 29092 | 26379 | 42833 | 42880–42882 | 42030 |

## 19. Kiểm thử và CI

| Tầng | Kiểm gì | Công cụ |
|---|---|---|
| Tranh chấp | Lỗi đọc ghi cùng lúc | `go test -race` |
| Đơn vị | Tính timeline, tạo cue, sửa nhịp, chọn bài khách xin, từng cách gộp thao tác | `go test`, `cargo test`, Vitest |
| Kiến trúc | Không import sai tầng | `depguard`, ranh giới crate, ESLint |
| Contract | Ba bước ở mục 11.1; Go và Rust tính timeline ra cùng kết quả | JSON Schema, fixture |
| Golden | Cùng `seed` cho cùng khung cảnh và ánh sáng | So từng byte |
| Tích hợp | Tranh ghế, tranh cầm nhịp, outbox khi sập giữa chừng, Kafka gửi trùng | Máy chủ thật, địa chỉ qua biến `TEST_DATABASE_URL`, `TEST_KAFKA_BROKERS`, `TEST_REDIS_URL`; không có thì bỏ qua |
| Giao diện | Vào trễ, rớt mạng, video lỗi, không gì đè lên YouTube ở bảy cỡ màn hình | Playwright, backend và trình phát giả |
| Toàn tuyến | Hai khách trọn một đêm: bàn, voice, YouTube thật, chat, xin bài, cuống vé. Một đêm bán đúng một vé: mua, hết chỗ, trả vé, hủy đêm. Một video tải lên rồi được xem trong phòng | `make test-stack`, cần hệ thống đang chạy |
| Hình ảnh và tiếng | Sáng tối đúng pha, 60 hình/giây, có tiếng và không vỡ, ở mọi khung cảnh | `make measure-room` |
| Tập sự cố | Giết Director, Realtime, Ví giữa buổi diễn và giữa lúc bán vé, rồi đếm lại từng điểm | `make chaos-director`, `make chaos-box-office` |
| Máy thật | YouTube, quảng cáo, tự phát trên iPhone và Android | Làm tay, có danh sách kiểm |

CI chạy song song một job cho mỗi module, cộng job contracts và job kiểm tra file Compose. CI không gọi YouTube.

**CI chỉ kiểm phần bị đụng tới,** để có câu trả lời sớm:

- Job đầu tiên đọc danh sách file đã đổi và chọn job, theo bảng trong [`tools/ci/parts.mjs`](../../../tools/ci/parts.mjs). Đổi `contracts/` thì kiểm mọi bên dùng nó; đổi chính CI thì kiểm tất cả; chỉ đổi tài liệu thì không kiểm gì thêm.
- Pull request từ `staging` lên `main` thì kiểm tất cả. [Quy ước Git](../../rules/git-convention.md).
- Merge xong không kiểm lại, nếu pull request đã xanh trên đúng những file đó.
- Mỗi tuần một lần, và khi bấm tay, CI kiểm tất cả.

## 20. Triển khai

- **Bản đầu:** một VPS luôn bật, Docker Compose, hai bản Realtime và hai bản Director sau reverse proxy. Một broker Kafka, sao lưu Postgres hằng ngày.
- **Giới hạn phải nói rõ:** một VPS nghĩa là máy đó chết thì hệ thống dừng. Nhiều bản chỉ giúp cập nhật không gián đoạn và chịu lỗi từng tiến trình.
- **Lớn hơn:** Postgres, Kafka và Redis chuyển sang dịch vụ quản lý; Director và Realtime chạy trên nhiều máy. Không phải sửa code, chỉ đổi cấu hình.
- **Không dùng gói miễn phí tự ngủ:** show diễn theo giờ không thể chờ máy thức dậy.
- **Cập nhật khi đang diễn:** thay từng bản Realtime một; migration chỉ thêm, không xóa cột đang dùng.

## 21. Quyết định và phương án đã cân nhắc

### 21.1. Công nghệ

Đi từ việc phải làm tới công nghệ, không đi ngược lại. Muốn thêm hay đổi một công nghệ thì sửa hai bảng này trong cùng pull request.

**Việc phải làm cần gì:**

| Việc | Cần gì | Dùng |
|---|---|---|
| Cả phòng nghe cùng một đoạn, đổi bài thì ai cũng thấy ngay | Kết nối luôn mở, hai chiều; giữ hàng nghìn kết nối mà gửi đều nhịp | WebSocket, Rust |
| Hàng nghìn người vỗ tay cùng lúc | Cộng dồn rất nhanh rồi chia cho mọi bản; mất vài tiếng vỗ tay không sao | Rust, Redis |
| Bản Realtime mới bật phải biết ngay đêm nào đang ở bài nào | Giữ trạng thái mới nhất của từng đêm, đọc lại được, đúng thứ tự | Kafka |
| Director sập giữa bài mà nhạc không ngắt | Hai service không gọi thẳng nhau; tin chờ được bên nhận | Kafka |
| Chat đúng thứ tự, người vào sau đọc được tin cũ | Thứ tự trong từng kênh; lưu lâu dài | Kafka, PostgreSQL |
| Hai người giành ghế hoặc vé cuối cùng | Giao dịch và ràng buộc ngay trong database | PostgreSQL |
| Lên lịch, chọn bàn, xin bài, trang quản lý | Nhiều yêu cầu ngắn, luật thay đổi thường xuyên, code dễ đọc | Go |
| Phát bản thu của phòng trà, tua được | Trình duyệt tải thẳng từ kho, không qua service | Kho kiểu S3 |
| Nén video, cân âm lượng | Chạy nặng mà không ảnh hưởng đêm đang diễn | Service Media riêng, ffmpeg |
| Nói chuyện với người cùng bàn | Truyền tiếng độ trễ thấp qua mạng nhà và mạng di động | LiveKit |
| Vẽ căn phòng giống nhau trên mọi máy, kể cả điện thoại | Vẽ từ số liệu, không tải ảnh nặng | Canvas 2D |
| Một địa chỉ cho trang, API và WebSocket | HTTPS, tránh bản đang tắt | Caddy |

**Vì sao chọn từng thứ:**

| Chọn | Lý do chính | Vì sao không dùng thứ khác | Cái giá | Đổi khi |
|---|---|---|---|---|
| **Go** cho Director, Ví, Media | Mỗi yêu cầu viết như code tuần tự nhưng chạy song song; một file chạy duy nhất, khởi động nhanh | Rust: viết chậm hơn, mà phần này chờ database là chính. Node.js: một luồng, việc nặng làm nghẽn các việc khác | Kiểu dữ liệu lỏng hơn Rust, nên luật nghiệp vụ dựa nhiều vào test | Không dự kiến |
| **Rust** cho Realtime | Không có bộ dọn rác xen vào lúc gửi tin mỗi 250 ms; trình biên dịch chặn lỗi hai luồng cùng ghi. Đã đo 5.000 khách với hai bản, mỗi bản chưa hết một luồng CPU | Go có thể cũng đủ: **chưa đo so sánh hai bên** | Biên dịch lâu; dự án có hai ngôn ngữ ở backend | Phần này ít người sửa được, và Go đo ra cũng đạt |
| **Next.js** | Đường dẫn, chia code theo trang, header bảo mật và bản chạy gọn có sẵn | Vite: gọn hơn, nhưng phải tự ghép các phần đó | Thêm một tiến trình; chưa dùng hết phần dựng trang ở máy chủ | Không cần trang dựng sẵn cho máy tìm kiếm |
| **Canvas 2D** | Mỗi khung cảnh là một module, chạy được trên máy yếu | WebGL: đẹp hơn về ánh sáng, nhưng nặng và khó viết hơn cho cảnh phẳng | Không có ánh sáng 3D thật | `make measure-room` cho thấy không giữ được nhịp hình |
| **WebSocket** | Cue đi xuống, vỗ tay và vị trí bài đi lên, trên một kết nối | Server-Sent Events chỉ đi một chiều; hỏi lại định kỳ thì trễ và tốn hơn | Phải tự lo nối lại | Không dự kiến |
| **PostgreSQL** | Giao dịch nhiều bảng; `SKIP LOCKED` cho nhiều bản cùng lấy việc mà không trùng | MongoDB: ràng buộc giữa các bảng phải tự viết. MySQL cũng làm được | Một máy ghi duy nhất | Đường ghi thành điểm nghẽn: tách theo service trước, chia dữ liệu sau |
| **Kafka** | Compacted topic giữ đúng bản mới nhất của mỗi đêm; đọc lại từ đầu; thứ tự theo khóa | Redis Streams không tự giữ bản mới nhất theo khóa. RabbitMQ hợp với hàng đợi việc hơn là đọc lại trạng thái. NATS JetStream cũng làm được, nhẹ hơn | Khoảng 420–630 MB RAM. **Nặng so với lượng tin hiện tại**: chọn vì cách giữ dữ liệu, không vì thông lượng | Bộ nhớ thành vấn đề trên máy nhỏ: NATS JetStream là lựa chọn đầu tiên |
| **Redis** | Dữ liệu sống khoảng một giây, mọi bản đều phải thấy | Kafka: ghi ra đĩa những thứ không ai cần đọc lại. Bộ nhớ từng bản: bản khác không thấy | Thêm một thứ phải chạy | Một kênh vượt khả năng một Redis |
| **LiveKit** | Có sẵn máy chủ chuyển tiếp cho mạng khó, tự chạy được | Nối thẳng giữa các máy: hỏng ở nhiều mạng, tốn đường truyền của khách | Cần cổng và địa chỉ riêng | Chi phí băng thông quá lớn |
| **Kho kiểu S3** (SeaweedFS) | Đổi sang R2 hay S3 chỉ bằng cấu hình | Ổ đĩa thường: chỉ một máy đọc được. [Vì sao không MinIO](recordings-design.md) | Thêm một thứ phải sao lưu | Có khách mạng yếu: thêm HLS |
| **Caddy** | Tự lo chứng chỉ HTTPS, tự hỏi thăm từng bản, chuyển tiếp WebSocket mà không phải khai báo | Nginx: cần certbot, và [tự hỏi thăm là tính năng trả tiền](https://docs.nginx.com/nginx/admin-guide/load-balancer/http-health-check/). API gateway: chỉ hai service công khai, chưa có việc cho nó | Ít người quen hơn Nginx | Nơi deploy bắt dùng thứ khác; chỉ phải viết lại [một file](../../../infra/proxy/Caddyfile) |

### 21.2. Cách làm

| Quyết định | Phương án khác | Vì sao chọn | Xem lại khi |
|---|---|---|---|
| Backend tính, gửi cue kèm đoạn kế tiếp | Trình duyệt tự tính từ timeline | Quy tắc ở một nơi, sửa không cần phát hành giao diện; có `next` nên vẫn chịu được mất kết nối | Cần chạy lâu khi không có mạng |
| Realtime sửa nhịp cho từng khách | Trình duyệt tự sửa | Chỉnh ngưỡng tập trung, thấy được lệch nhịp của cả phòng | Số tin báo về thành điểm nghẽn |
| Gửi cả timeline mỗi lần đổi | Gửi phần thay đổi | Mất hay trùng tin đều tự lành; timeline nhỏ | Timeline vượt khoảng 50 KB |
| Redis Pub/Sub cho thao tác | Kafka | Dữ liệu tạm, cần nhanh, mất được | Một kênh vượt khả năng một Redis |
| Ghi nhịp phòng đã gộp để nghe lại | Quay video, hoặc ghi từng thao tác | Vài trăm KB một đêm, không có dữ liệu cá nhân, trình duyệt dựng lại đúng căn phòng từ seed | Cần nghe lại cả giọng khách |
| Dòng thuê và `revision` | Advisory lock, etcd | Không thêm hạ tầng; đúng ngay cả khi có hai người cầm nhịp | |
| Outbox chia 8 phần, rung chuông trong chương trình | Debezium; `LISTEN/NOTIFY` | Ít thành phần hơn; tin đi ngay mà lúc vắng không tốn lưu lượng; commit không phải xếp hàng | Outbox thành điểm nghẽn |
| Clean Architecture, chia theo tầng | Chia theo `handlers`, `services` | Luật nghiệp vụ test nhanh, đổi hạ tầng không đụng tới | |
| Chat đi qua Kafka | Redis Pub/Sub, lưu Postgres | Cần đúng thứ tự, cần lịch sử ngắn cho người vào sau, và cất vào Postgres mà không bắt người gửi chờ | Độ trễ đo được quá cao |
| Bốn service: Director, Realtime, Ví, Media | Một chương trình, hoặc nhiều service nhỏ | Director và Realtime có hai loại tải khác hẳn; Ví là miền độc lập có sổ cái riêng; Media chạy nặng nên phải tách khỏi đêm diễn | Có miền nghiệp vụ mới thật sự độc lập |
| Đăng nhập của nhân viên nằm trong Director | Service Identity riêng, Keycloak | Khách không có tài khoản, chỉ nhân viên đăng nhập, và chỉ Director cần biết họ là ai. Tách ra thì thêm một chỗ hỏng mà chưa bớt việc cho ai | Khách có tài khoản, hoặc có service thứ hai cần biết ai đang đăng nhập |
| JSON và JSON Schema cho mọi tin | Protobuf, Avro với schema registry | Đọc được bằng mắt khi gỡ lỗi, không cần công cụ sinh code | Băng thông thành vấn đề khi đo |

## 22. Còn lại

Mọi yêu cầu P0 và P1 trong PRD đã có code và test. Phần của thiết kế này chưa làm:

| Việc | Vì sao để lại | Khi nào làm |
|---|---|---|
| Dấu vết OpenTelemetry | Log có `showId` và số đo đang đủ để tìm lỗi | Khi có sự cố mà log không trả lời được |
| Aggregator cho `PulseTopology` | Hai bản nghe chéo nhau chỉ tốn vài tin mỗi giây | Khi chạy từ khoảng mười bản Realtime |
| `loom` và benchmark | Thử tải đã đo đường nóng từ đầu tới cuối | Khi sửa phần đếm atomic hay tối ưu một hàm |
| Thử tăng tới khi gãy, chạy hai giờ, thêm bản | Cần máy tạo tải riêng | Trước đợt 6 |

Phần chỉ con người làm được: xem trên iPhone và Android thật, hai đêm diễn thử, link YouTube thật cho chương trình, hỏi VCPMC và luật sư về Nghị định 147.

## 23. Điều chưa biết

| Câu hỏi | Trả lời bằng cách |
|---|---|
| `getCurrentTime()` trả về gì khi có quảng cáo? | Đo ở đợt 2 |
| Bấm vào cửa có đủ để iPhone cho phát tiếng trong iframe không? | Thử máy thật ở đợt 2 |
| Kafka tốn bao nhiêu RAM trên VPS? | Trên máy cá nhân khoảng 540–630 MB; đo lại khi chọn VPS |
| iPhone bật mic thì tiếng nhạc trong trang có nhỏ đi hay méo không? | Thử máy thật trước đợt 5b |
| Khử vọng của trình duyệt có loại được tiếng nhạc phát qua loa không? | Thử máy thật trước đợt 5b |
| Có chat thì ohlalalune có bị coi là mạng xã hội không? | Hỏi luật sư trước khi mở chat công khai |
| Một bản Realtime chịu được tối đa bao nhiêu khách? | 2.500 mỗi bản mới dùng nửa luồng CPU; thử tới khi gãy bằng máy tạo tải riêng |
| YouTube có chấp nhận việc xem đồng bộ không? | Chính sách không nói tới; hỏi YouTube trước đợt 6 |
