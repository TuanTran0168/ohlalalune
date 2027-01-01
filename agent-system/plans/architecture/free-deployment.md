# Kế hoạch triển khai: miễn phí và không cần thẻ

> **Ngày tra cứu:** 31/12/2026. Hạn mức miễn phí hay đổi: mở lại trang gốc trước khi đăng ký.
> **Trạng thái:** kế hoạch. Hiện tại phát triển trên máy cá nhân, chưa có gì chạy trên mạng.

## 1. Cần gì

Ràng buộc: không tốn tiền, **không có thẻ để xác minh** (nên không dùng được Oracle Cloud, Koyeb, Northflank, Google Cloud Run, Cloudflare R2).

| Việc phải làm được | Vì vậy nơi chạy phải |
|---|---|
| Đêm nhạc bắt đầu đúng giờ, có phòng mở suốt ngày | Không ngủ khi vắng khách |
| Mọi người trong phòng nghe cùng một nhịp | Giữ được WebSocket hàng tiếng |
| Vé và điểm không bao giờ lệch nhau | Có PostgreSQL và Kafka bền |
| Bạn cùng bàn nói chuyện | Có đường cho voice (UDP hoặc dịch vụ riêng) |
| Nén video, âm thanh tải lên | Có CPU và ổ đĩa trong vài phút |

### Máy cần mạnh cỡ nào

| | Tối thiểu | Tiêu chuẩn |
|---|---|---|
| Dùng khi | Chạy thử, mời bạn bè, một hai phòng | Mở cho khách thật, nhiều phòng cùng lúc |
| Khách cùng lúc | Khoảng 200 | Khoảng 1.000 |
| CPU | 2 nhân | 4 nhân |
| RAM | 4 GB, thêm 4 GB swap | 8 GB |
| Ổ đĩa | SSD 40 GB | SSD 100 GB |
| Mạng, khi phát bài dán link | 100 Mbit/s | 200 Mbit/s |
| Bản thu tự tải lên | Chỉ âm thanh | Âm thanh, và video cho phòng nhỏ |
| Hệ điều hành | Ubuntu 24.04 LTS hoặc Debian 12 | Như bên trái |

Máy tối thiểu phải giảm bộ nhớ của PostgreSQL và Kafka. Các dòng cần thêm nằm trong [hướng dẫn chạy](../../../infra/production/README.md#which-machine).

**Số này từ đâu:** đo ngày 01/01/2027 trên máy cá nhân, tất cả container dùng 2,2 GB khi vắng, 2,3 GB với 200 khách và 2,6 GB với 1.000 khách trong một phòng. Cộng thêm phần cho hệ điều hành, cho database và cho lúc nén bản thu (tới 1,5 GB) thì ra bảng trên. Bảng là **ước tính**, chưa thử trên máy thuê. Chạy `make load-test` trên máy đó trước khi bán nhiều vé.

**Mạng tốn vào đâu:** mỗi khách chỉ cần khoảng 2 kbit/s cho đêm diễn. Bài dán link phát thẳng từ nơi có bài, không tốn mạng của mình. Bản thu tự tải lên thì tốn 160 kbit/s cho âm thanh và khoảng 2 Mbit/s cho video, **nhân với số khách**: 200 khách xem video là 400 Mbit/s.

## 2. Ba cách

| | A. Máy cá nhân và đường hầm | B. Giao diện trên Vercel, còn lại như A | C. Hoàn toàn trên dịch vụ miễn phí |
|---|---|---|---|
| Chạy được hôm nay | **Có** | Chưa: cookie đăng nhập cần cùng một tên miền | Chưa: xem mục 4 |
| Phải sửa mã | Không | Ít | Nhiều |
| Khi tắt máy | Phòng trà đóng cửa | Vẫn mở được trang, không vào được phòng | Vẫn chạy |
| Hợp với | Cho xem thử, mời bạn bè | Có trang giới thiệu luôn bật | Mở lâu dài |

**Chọn A trước.** Nó dùng đúng những gì đã chạy và đã kiểm tra, không phụ thuộc hạn mức của ai, và không khóa đường đi tiếp. C chỉ đáng làm khi có người dùng thật.

## 3. Cách A, từng bước

1. Chạy cả hệ thống bằng cấu hình trong [infra/production](../../../infra/production/README.md). Caddy vẫn là cửa vào duy nhất.
2. Mở đường hầm tới Caddy, chọn một:

   | Đường hầm | Được | Giới hạn |
   |---|---|---|
   | [Tailscale Funnel](https://tailscale.com/kb/1223/funnel) | Tên cố định, có HTTPS | Cần tài khoản; băng thông có hạn, không công bố con số |
   | [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) | Không cần tài khoản | Tên đổi mỗi lần chạy; tối đa 200 yêu cầu cùng lúc, nên chỉ để thử nhanh |

3. Voice không đi qua đường hầm HTTP. Dùng [LiveKit Cloud](https://docs.livekit.io/deploy/admin/quotas-and-limits/): 5.000 phút người dùng mỗi tháng, khoảng 21 giờ cho một bàn bốn người. Chỉ đổi địa chỉ và khóa trong cấu hình, hoặc tắt voice bằng công tắc có sẵn.
4. Đặt máy không tự ngủ trong giờ diễn.
5. Sao lưu PostgreSQL mỗi đêm ra một ổ khác.

**Rủi ro:** mạng nhà chậm hoặc mất điện là phòng trà dừng. Mở máy ra Internet: chỉ mở Caddy, không mở cổng của database, Kafka hay Redis, và đổi mọi mật khẩu mặc định trước khi mở.

**Dừng lại và làm cách khác khi:** có khách vào mỗi ngày, hoặc máy phải bật cả đêm chỉ vì phòng trà.

## 4. Cách C cần gì trước

Từng phần có thể ở đâu mà không cần thẻ:

| Phần | Nơi có thể dùng | Vướng gì |
|---|---|---|
| Giao diện | [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Chỉ cho mục đích phi thương mại |
| PostgreSQL | [Aiven](https://aiven.io/docs/products/postgresql/concepts/pg-free-tier): 1 GB, 20 kết nối | Hai service hai bản phải chia nhau 20 kết nối |
| | [Neon](https://neon.com/pricing) | 5 GB truyền ra mỗi tháng |
| Redis | [Aiven Valkey](https://aiven.io/docs/products/valkey/concepts/valkey-free-tier) | Chưa thử Lua và Pub/Sub |
| | [Upstash](https://upstash.com/docs/redis/overall/billing) | 500.000 lệnh mỗi tháng |
| Kafka | [ntail](https://ntail.io/free/) | Ít tên tuổi, chưa thử. Kafka miễn phí của Aiven đóng ngày 16/01/2027; Redpanda và Confluent chỉ cho dùng thử |
| Các service | [Railway Free](https://docs.railway.com/pricing/free-plan) | 3 service, 0,5 GB bộ nhớ. Render thì ngủ sau 15 phút |
| Kho file | [Tigris](https://www.tigrisdata.com/pricing/): 5 GB | |
| Voice | LiveKit Cloud | Như cách A |
| Nén video | Không nơi nào | Nén ở nhà rồi tải lên |

Hệ thống lúc **không có khách** đang dùng, đo trên máy cá nhân:

| | Trước đây | Bây giờ, mỗi giây | Mỗi tháng | So với gói miễn phí |
|---|---|---|---|---|
| Redis | 21 triệu lệnh một tháng | 0,03 lệnh | Khoảng 90.000 lệnh | Vừa trong 500.000 lệnh của Upstash |
| PostgreSQL | 152 GB một tháng | 1,8 KB truyền ra | 4,7 GB | Vừa dưới mức 5 GB của Neon, chưa kể lúc có khách |

Số này là **lượng truyền qua lại**, không phải dữ liệu nằm trên đĩa. Nó lớn vì các service hỏi đi hỏi lại dù không có gì mới. Đã sửa năm chỗ:

- **Outbox chỉ hỏi khi có tin.** Giao dịch vừa ghi tin xong thì báo ngay cho phần gửi trong cùng chương trình. Cứ 5 giây mới hỏi một câu cho cả 8 phần, để nhặt tin bị bỏ lại khi một bản sập. Không dùng `LISTEN/NOTIFY` của PostgreSQL, vì các giao dịch có `NOTIFY` phải xếp hàng khi commit, đúng lúc nhiều người mua vé là nghẽn.
- **Danh sách phòng chỉ tải phòng đã đổi.** Trước đây mỗi lần có người mở trang ngoài là tải lại toàn bộ bài của mọi phòng, 454 KB. Nay lần đầu như cũ, các lần sau khoảng 3 KB.
- **Phòng chỉ có khách giả lập thì đếm khách thưa hơn,** 30 giây một lần thay vì 2 giây.
- **Phòng chỉ nằm trên một bản Realtime thì không báo nhịp phòng cho ai.** Mỗi lần gửi, Redis trả lời có bao nhiêu bản nhận được. Chỉ có chính mình thì im 30 giây. Bản khác mở phòng đó sẽ chào một tiếng, và bản đầu nói lại ngay. Cách này cần một Redis đơn: Redis Cluster chỉ đếm người nghe ở một nút.
- **Bản Realtime không có gì mới thì 30 giây mới báo tình trạng một lần,** thay vì 5 giây. Số người hoặc mức tải đổi thì báo trong 5 giây như cũ. Đổi lại, một bản bị sập biến khỏi bảng vận hành sau 90 giây thay vì 15.

Số của Redis là của một bản Realtime, tắt khách giả lập: chỉ còn lệnh báo tình trạng, đếm được 1 đến 2 lần mỗi phút. Không tính lệnh `ping` mà Docker ở máy cá nhân dùng để kiểm tra sức khỏe. Các trường hợp khác:

| | Lệnh Redis mỗi giây | |
|---|---|---|
| Hai phòng khách giả lập, một bản Realtime | 0,8 | 2,2 triệu một tháng, quá 500.000. Chạy bằng gói miễn phí thì để trống `COMPANY_ROOM_URLS` |
| Hai phòng khách giả lập, hai bản Realtime cùng giữ cả hai phòng | Khoảng 5,5 | Trước đây khoảng 8 |
| Một phòng có khách thật, một bản Realtime | Khoảng 2 (tính, chưa đo) | 500.000 lệnh đủ khoảng 70 giờ có khách mỗi tháng |

Dữ liệu nằm trên đĩa cũng tự dọn, theo [luật trong một file](housekeeping-design.md): tin outbox đã gửi bị xóa sau 24 giờ, tin trong Kafka sau 7 ngày. Sau hai tuần chạy thử, hai database cộng lại là 61 MB và Kafka 41 MB.

Việc phải làm, theo thứ tự:

1. Kết nối Kafka và Redis có TLS và mật khẩu, ở cả Go và Rust.
2. Số phần của mỗi topic thành cấu hình; hiện cố định 12, còn gói nhỏ cho ít hơn.
3. Đăng nhập chạy được khi giao diện và API khác tên miền, hoặc để Vercel chuyển tiếp API.

## 5. Không chọn

| Nơi | Lý do |
|---|---|
| Oracle Cloud Always Free | Đủ mạnh cho tất cả, nhưng đăng ký cần thẻ. Có thẻ thì đây lại là lựa chọn tốt nhất |
| Render | Ngủ sau 15 phút không có ai: đêm nhạc sẽ không bắt đầu |
| Koyeb, Northflank, Cloud Run, Cloudflare R2 | Cần thẻ |
| Bỏ Kafka để dễ tìm chỗ chạy | Vé, điểm và nhật ký đêm nhạc đang dựa vào nó. Không đổi kiến trúc vì một bản chạy thử |
