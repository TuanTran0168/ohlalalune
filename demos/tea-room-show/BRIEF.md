# ohlalalune: gói ý tưởng để bắt đầu repo mới

> Ngày viết: 24/12/2026. Trạng thái: ý tưởng đã được chủ dự án chọn, có bản demo giao diện, chưa có backend.
>
> File này đủ để một session mới bắt đầu mà không cần đọc lại cuộc trò chuyện cũ.
> Tên sản phẩm và tên repo là `ohlalalune`. "Phòng trà Khuya" trên biển hiệu trong demo là tên tạm cũ.

## 1. Ý tưởng

**Một trang web cho bạn đi nghe nhạc phòng trà từ xa.** Bạn là khán giả: bước vào từ ngoài phố, ngồi vào bàn, chờ đèn tắt, rồi nghe ca sĩ hát live trên sân khấu. Show diễn đúng giờ và mọi người trong phòng nghe cùng một đoạn nhạc cùng lúc.

Ý tưởng đến từ chủ dự án, người hay đi show ở những nơi như Mây Lang Thang và Phòng trà Bến Thành.

Thứ cần tái hiện là **cảm giác đi xem show**, không phải một trình phát nhạc có hình nền. Khi phân vân về một tính năng, hãy hỏi: nó có làm người dùng thấy mình đang ngồi trong phòng không?

## 2. Đã chốt và chưa chốt

**Chủ dự án đã nói rõ:**

- Người dùng là khán giả ngồi bên dưới; trên sân khấu phát bản nhạc ca sĩ hát live.
- Không phụ thuộc 3D, vì tìm asset rất khó.
- Backend phải có kiến trúc tốt, đáng để làm.
- Ý tưởng phải độc đáo và dùng phải thấy thú vị.
- Làm ở repo riêng, tách khỏi Myunivokai.
- **Không thu tiền người xem.** Tấm vé trong demo chỉ để tạo cảm giác đi show, không phải thứ để bán.
- **Tên là `ohlalalune`**, đọc là "ô-la-la-lun": *oh là là* (tiếng trầm trồ), *la la* (ngân nga) và *la lune* (mặt trăng, tiếng Pháp). Ngày 24/12/2026, tên miền .com, .app và tài khoản GitHub cùng tên chưa có ai đăng ký; chưa tra nhãn hiệu.

**Mới là đề xuất, có thể thay đổi:** mọi thứ còn lại trong file này, gồm kiến trúc, mô hình dữ liệu và thứ tự làm.

## 3. Trải nghiệm một đêm

| Bước | Người dùng thấy và nghe | Người dùng làm được |
|---|---|---|
| Ngoài phố | Đêm mưa, biển neon, cửa sáng đèn, tấm vé | Xé vé vào cửa |
| Vào bàn | Tiếng mưa nhỏ dần, tiếng khách rì rầm rõ lên | Chọn bàn, ngồi cùng bạn |
| Chờ diễn | Đèn vàng, nến, ly nước | Nhấp môi, xin bài |
| Đèn tắt | Phòng im, tối hẳn vài giây | Chờ. Đây là khoảnh khắc quan trọng nhất |
| Ca sĩ ra | Vỗ tay, đèn rọi, một câu chào | Vỗ tay |
| Trong bài | Đèn đổi màu theo bài, khán giả lắc lư | Bật đèn điện thoại, vỗ tay |
| Giữa các bài | Vỗ tay, ca sĩ nói vài câu | Viết giấy xin bài |
| Ra về | Đèn sáng lại | Giữ cuống vé ghi ngày, bàn, các bài đã nghe |

Hướng mở rộng: phòng thứ hai kiểu ngoài trời với trời đêm, đồi thông và sương.

## 4. Demo hiện có

Hai file, nằm trong repo Myunivokai, nhánh `feat/repo/tea-room-show-demo`, thư mục `demos/tea-room-show/`:

- `tea-room-show.html`: toàn bộ demo trong một file, mở thẳng bằng trình duyệt, không cần mạng.
- `measure.mjs`: bài kiểm tra tự động bằng Playwright.

**Cả hai cần được chép sang repo mới.** `measure.mjs` đang lấy Playwright từ `apps/myunivokai-personalization`, nên phải sửa đường dẫn đó.

Demo đã có: đủ các bước ở mục 3 (trừ chọn bàn và ngồi cùng bạn), ba bài nhạc tạo bằng code, và nút đưa video từ máy lên sân khấu. Khi chiếu video, viền được làm mờ để hòa vào phòng, tiếng có thêm độ vang, và đèn phòng đổi theo màu của video.

Đã đo trên máy của chủ dự án (RTX 4060 Laptop), khung 1280×760: 60 hình/giây, âm thanh không vỡ, không có lỗi. Bố cục cũng đã kiểm ở khung điện thoại 400×800, nhưng chưa thử trên điện thoại thật.

**Demo chưa chứng minh được:**

- Giọng hát trong demo là tiếng ngân nga do máy tạo, chỉ để giữ chỗ. Chưa ai đánh giá nó nghe có hay không.
- Chưa thử với một video show thật.
- Khán giả, vé và giờ diễn đều là giả lập trong trình duyệt.

Phần đáng dùng lại trong code: máy trạng thái của đêm diễn (`PHASE_SECONDS`, `phaseEnter`, `advanceShow`), chuyển ánh sáng (`easeShow`), đưa video lên sân khấu (`drawGuestVideo`) và âm thanh phòng (`sound`).

## 5. Nguồn nhạc: việc phải quyết định sớm nhất

Đây là rủi ro lớn nhất, và nó quyết định sân khấu trông ra sao.

| Nguồn | Được gì | Vướng gì |
|---|---|---|
| **Nhúng YouTube** | Có sẵn nhiều bản live, không phải lưu video | Các giới hạn bên dưới |
| **Hợp tác với ca sĩ hoặc phòng trà** | Tự do xử lý hình và tiếng, trong phạm vi được cho phép | Phải đi xin phép, mất thời gian |
| **Người dùng tự mở file trên máy** | Trải nghiệm đẹp nhất về hình và tiếng | Chỉ xem một mình; không được chia sẻ file cho người khác |

Quy định của YouTube, tra ngày 24/12/2026 ([chức năng tối thiểu](https://developers.google.com/youtube/terms/required-minimum-functionality), [chính sách nhà phát triển](https://developers.google.com/youtube/terms/developer-policies), [hướng dẫn tuân thủ](https://developers.google.com/youtube/terms/developer-policies-guide)):

- Không đặt hình ảnh hay hiệu ứng nào đè lên trình phát. Vì vậy đèn, khói và đầu khán giả phải nằm **ngoài** khung video.
- Khung phát tối thiểu 200×200 px; với tỉ lệ 16:9 nên từ 480×270 px.
- Không tách tiếng khỏi hình, không phát khi trang đã đóng hoặc thu nhỏ.
- Chỉ tự phát khi hơn một nửa khung phát đang hiện trên màn hình.
- Không thu tiền để xem video nhúng. Dự án này miễn phí nên không vướng.
- **Không bắt người xem làm hành động nào khác ngoài bấm phát** để được xem.

Hệ quả cho sản phẩm:

- Bước xé vé, giữ chỗ hay giới hạn số ghế có thể bị coi là chặn quyền xem. Cần đọc kỹ chính sách; cách an toàn hơn là luôn có lối vào thẳng, và ghế chỉ để trang trí hoặc ngồi cùng bạn.
- Trình phát YouTube nằm trong iframe của trang khác, nên trang không đọc được màu video và không thêm được độ vang như demo. Màu đèn phải soạn sẵn theo từng bài.

Trước khi ra công khai còn phải tìm hiểu: quyền biểu diễn và tác quyền âm nhạc tại Việt Nam, và không dùng tên hay hình ảnh của phòng trà, ca sĩ thật khi chưa được phép.

**Đề xuất:** dùng YouTube ở bản đầu để kiểm chứng ý tưởng; song song đó thử hỏi một ca sĩ hoặc phòng trà nhỏ, để sau này có hình và tiếng đẹp như demo.

## 6. Kiến trúc backend

**Server không phát nhạc, nó làm đạo diễn.** Hình và tiếng đi thẳng từ nguồn tới trình duyệt. Server giữ giờ, giữ chỗ và báo cho mọi người biết đêm diễn đang ở đâu.

```
Next.js ──HTTP──────► Director (Go) ──► Postgres
   │                       │            lịch diễn, chỗ ngồi, sự kiện, cuống vé
   │                       ▼
   └──WebSocket──► Realtime (Go) ◄──── NATS
                       │
                     Redis
              ai đang online, số đếm tạm
```

Chỉ hai service, vì chúng khác nhau thật:

- **Director:** API, lịch diễn, chỗ ngồi, và nhịp của đêm diễn. Mỗi show chỉ có đúng một bản đang cầm nhịp.
- **Realtime:** giữ kết nối WebSocket. Không có dữ liệu riêng cần giữ, muốn chịu nhiều người hơn thì thêm máy.

Nếu muốn đi nhanh hơn, có thể bắt đầu bằng một chương trình Go có hai module này rồi tách sau.

### Đồng bộ thời gian

1. Khi kết nối, trình duyệt hỏi giờ server vài lần, bỏ các lần chậm, rồi tính độ lệch đồng hồ.
2. Server chỉ gửi mốc, ví dụ: đoạn 4 là bài X, bắt đầu lúc `startedAt`.
3. Trình duyệt tự tính vị trí: giờ server hiện tại trừ `startedAt`.
4. Vài giây một lần, trình duyệt so vị trí thật với vị trí đúng. Lệch quá ngưỡng (thử từ 1,5 giây) thì tua lại.

Người vào trễ, rớt mạng hay bị quảng cáo chen ngang đều dùng chung cách này. Không thể khớp tuyệt đối, và người ngồi mỗi nơi cũng khó nhận ra.

### Sập giữa chừng vẫn chạy tiếp

- Trạng thái show được **tính ra** từ lịch trong Postgres và giờ hiện tại, không giữ trong bộ nhớ.
- Mọi thay đổi trong lúc diễn (đổi bài, chèn bài khách xin, tạm dừng) là một dòng thêm vào `show_events`, có số thứ tự tăng dần.
- Quyền cầm nhịp lấy bằng khóa của Postgres (advisory lock). Bản đang giữ mà chết thì bản khác lấy được khóa và tính lại từ lịch.
- Trình duyệt nối lại sẽ nhận một ảnh chụp trạng thái hiện tại, kèm số thứ tự cuối; thấy nhảy số thì xin lại ảnh chụp.

### Giữ chỗ không bị trùng

Một bảng duy nhất là nguồn sự thật: khóa chính `(show_id, seat_id)`, có `hold_expires_at`. Giữ ghế là một câu lệnh ghi có điều kiện: chỉ thành công khi ghế trống hoặc hết hạn giữ. Hai người bấm cùng lúc thì cơ sở dữ liệu quyết định.

### Cả phòng vỗ tay cùng lúc

Không gửi lại từng lần bấm cho từng người. Mỗi máy Realtime cộng dồn trong khoảng 250 ms, gửi tổng qua NATS, rồi phát cho phòng **một con số độ lớn**. Giới hạn số lần bấm mỗi người. Đèn điện thoại làm tương tự.

### Dữ liệu ban đầu

| Bảng | Chứa gì |
|---|---|
| `venues` | Phòng, kiểu trang trí, sơ đồ bàn |
| `performances` | Bài hát, nguồn phát, độ dài, bảng màu đèn |
| `shows` | Giờ mở cửa, giờ diễn, phòng, trạng thái |
| `show_segments` | Thứ tự: chờ, tắt đèn, bài hát, lời dẫn, kết |
| `show_events` | Nhật ký chỉ thêm, có số thứ tự |
| `seat_reservations` | Ghế, người giữ, hạn giữ |
| `song_requests` | Giấy xin bài |
| `ticket_stubs` | Cuống vé: ngày, bàn, các bài đã nghe |

### Tin nhắn WebSocket

- Server gửi: `snapshot`, `segment_started`, `lighting_cue`, `applause_level`, `phone_lights`, `seat_changed`, `show_ended`.
- Trình duyệt gửi: `clock_ping`, `clap`, `phone_light`, `song_request`.
- Mỗi tin có `type`, `sequence` và `serverTime`. Khai báo kiểu ở một nơi rồi dùng chung cho Go và TypeScript.

## 7. Thứ tự làm

Mỗi bước phải tự chứng minh được trước khi sang bước sau.

1. **Kiểm chứng cảm giác.** Mở demo với một video show thật. *Xong khi:* chủ dự án và vài người bạn hay đi show thấy giống, hoặc nói được thiếu gì.
2. **Quyết định nguồn nhạc** theo mục 5. *Xong khi:* có danh sách bài cho một đêm và biết chắc được phép dùng.
3. **Đưa giao diện vào Next.js**, dùng YouTube với hiệu ứng nằm ngoài khung phát. *Xong khi:* xem trọn một đêm trên máy tính và điện thoại thật.
4. **Đồng bộ giờ:** Director, Postgres, Realtime. *Xong khi:* hai máy vào lệch nhau vài phút vẫn nghe cùng một đoạn; tắt Director giữa bài rồi bật lại thì show chạy tiếp đúng chỗ.
5. **Có người thật trong phòng:** chỗ ngồi, vỗ tay, đèn điện thoại, xin bài. *Xong khi:* thử tải với kết nối giả lập và ghi lại số người tối đa đo được.
6. **Đêm diễn đầu tiên** với người thật, theo giờ đã hẹn. *Xong khi:* biết có ai muốn quay lại đêm sau không.

Chưa làm ở bản đầu: 3D, chat, ứng dụng điện thoại, trang quản trị đầy đủ.

## 8. Kinh nghiệm mang từ Myunivokai

- **Server miễn phí của Render ngủ khi vắng khách.** Show diễn theo giờ nên phải đánh thức trước giờ mở cửa, hoặc trả phí cho máy luôn bật.
- **nats.go xóa durable consumer** do `PullSubscribe` tạo ra khi subscription đó đóng. Hãy tạo consumer riêng rồi bind vào, nếu không một lần deploy có thể làm bản mới ngừng nhận việc.
- **Ký tự U+0000** hợp lệ trong JSON nhưng Postgres từ chối. Chặn ngay khi kiểm tra đầu vào.
- **Đừng tách quá nhiều service.** Bảy service là quá nặng cho một sản phẩm chưa có người dùng.
- **Trình duyệt chặn tự phát có tiếng.** Cần một cú bấm trước, và xé vé là lúc hợp lý. Với YouTube, phải xem lại cùng quy định ở mục 5.

## 9. Cách làm việc

- Trả lời chủ dự án bằng tiếng Việt, ngắn và dễ hiểu. Code, comment và commit bằng tiếng Anh.
- Đặt tên đầy đủ, không viết tắt; không để số hay chuỗi bí ẩn trong code, hãy đặt thành hằng có tên.
- Commit trên máy trước, chỉ push khi chủ dự án yêu cầu, không tự merge.
- Hình ảnh phải mượt 60 hình/giây; không giảm chất lượng hình để đổi lấy tốc độ.
- Máy của chủ dự án: Windows 11, dự án chạy bằng Docker.

## 10. Câu hỏi còn mở

1. Bản đầu dùng YouTube, xin phép ca sĩ, hay cả hai?
2. Show chỉ diễn theo giờ, hay có thêm phòng mở suốt để vào lúc nào cũng có nhạc?
3. Khách lạ có thấy nhau không, hay chỉ thấy bạn ngồi cùng bàn?
4. Mục tiêu chính là sản phẩm có người dùng thật, hay portfolio?

## 11. Câu mở đầu cho session mới

Chép `BRIEF.md`, `tea-room-show.html` và `measure.mjs` vào thư mục `demo/` của repo mới, rồi gửi:

```text
Đọc demo/BRIEF.md và mở demo/tea-room-show.html để hiểu ý tưởng.
Hỏi tôi các câu còn mở ở mục 10 mà bạn cần để bắt đầu.
Sau đó đề xuất cấu trúc repo và kế hoạch cho bước 3 ở mục 7.
Chưa viết code cho tới khi tôi đồng ý.
```
