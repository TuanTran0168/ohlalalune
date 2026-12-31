# Chạy ohlalalune mà không tốn tiền

> **Ngày tra cứu:** 25/12/2026. Hạn mức miễn phí hay đổi; xem lại trang gốc trước khi làm theo.

## 1. Kết luận

**Một máy ảo Oracle Cloud Always Free, chạy cả hệ thống bằng Docker Compose.** Đây là nơi miễn phí duy nhất trong các nơi đã xem vừa luôn bật vừa đủ chỗ cho Kafka.

Khi kho bản thu vượt ổ đĩa, hoặc muốn khách tải nhanh hơn: chuyển kho sang Cloudflare R2, chỉ đổi cấu hình.

## 2. Hệ thống cần gì

Đo trên máy cá nhân, không có khách, hai bản mỗi service:

| Phần | Bộ nhớ |
|---|---|
| Kafka | 490 MB |
| PostgreSQL | 245 MB |
| LiveKit | 70 MB |
| Director × 2 | 140 MB |
| Ví × 2, Realtime × 2 | 90 MB |
| Lounge | 45 MB |
| Redis | 17 MB |

Khoảng **1,1 GB** khi rảnh, chưa kể proxy, kho file và lúc nén video. Ba điều kiện loại phần lớn gói miễn phí:

1. **Không được ngủ.** Đêm diễn theo giờ, và WebSocket phải giữ hàng tiếng.
2. **Phải có Kafka**, hoặc đủ bộ nhớ để tự chạy.
3. **Phải mở được cổng UDP** cho voice.

## 3. So sánh

| Nơi | Miễn phí được gì | Hợp không |
|---|---|---|
| [Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) | Máy ARM 2 nhân, 12 GB RAM; ổ 200 GB; tải ra 10 TB mỗi tháng | **Chọn.** Đủ cho tất cả, còn dư để nén video |
| [Render](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) | Web service ngủ sau 15 phút không có ai | Không: ngủ, không Kafka, không UDP |
| Koyeb, Fly.io, Railway | Nguồn tin trái nhau; gói miễn phí hoặc đã bỏ, hoặc cũng ngủ | Không |
| [Neon](https://neon.com/pricing) | PostgreSQL 1 GB mỗi project, 100 giờ tính toán mỗi tháng, luôn ngủ sau 5 phút | Không: Director hỏi database liên tục nên không bao giờ ngủ; ở cỡ nhỏ nhất 100 giờ chỉ đủ khoảng 17 ngày |
| [Upstash Redis](https://upstash.com/pricing/redis) | 500.000 lệnh mỗi tháng | Không: thao tác trong phòng dùng hết rất nhanh |
| [LiveKit Cloud](https://livekit.com/pricing) | 5.000 phút mỗi tháng, tối đa 100 người cùng lúc | Dự phòng, nếu không mở được cổng UDP |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | Kho 10 GB, không tính tiền tải ra | Khi cần thêm chỗ, và để cất bản sao lưu |
| Máy ở nhà và Cloudflare Tunnel | Đường hầm miễn phí | Được cho bản thử. [Điều khoản CDN](https://www.cloudflare.com/service-specific-terms-application-services/) hạn chế phát video không nằm trên dịch vụ của Cloudflare, và voice không đi qua đường hầm |

## 4. Rủi ro của lựa chọn này

| Rủi ro | Làm gì |
|---|---|
| Oracle [đã giảm một nửa phần miễn phí](https://www.linuxtoday.com/blog/oracle-quietly-cuts-free-tier-ampere-a1-resources-in-half/) trong năm 2026, có thể giảm nữa | Mọi thứ nằm trong một file Compose: chuyển sang bất kỳ máy Linux nào trong một buổi |
| Máy bị coi là bỏ không và **có thể bị thu hồi** nếu trong 7 ngày cả CPU, mạng và bộ nhớ đều dưới 20% | 20% của 12 GB là 2,4 GB. Cấp cho PostgreSQL và Kafka bộ nhớ đệm rộng rãi đúng cỡ máy này, và luôn có bản sao lưu ở nơi khác |
| Khu vực hết máy ARM | Thử lại sau, hoặc chọn khu vực khác khi tạo tài khoản (không đổi được về sau) |
| Đăng ký cần thẻ để xác minh | Đăng ký bằng tay, một lần |
| Một máy chết là cả phòng trà dừng | Chấp nhận với chi phí bằng không; nói rõ với khách |

## 5. Còn phải trả gì

Tên miền là thứ duy nhất nên mua. Chưa mua thì dùng tên miễn phí trỏ theo địa chỉ IP như `sslip.io`; Caddy tự xin chứng chỉ HTTPS.

Cách làm từng bước đi cùng cấu hình chạy thật, ở [infra/production](../../../infra/production/README.md).
