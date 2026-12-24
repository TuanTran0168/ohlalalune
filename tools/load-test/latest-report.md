# Báo cáo thử tải

Tạo bởi `node tools/load-test/measure.mjs 5000` lúc 2026-12-24T20:36:55.044Z.

Máy: Intel(R) Core(TM) i9-14900HX, 32 luồng, 32 GB RAM, win32, Docker Desktop.
**Máy tạo khách và hệ thống nằm chung một máy** nên hai bên giành CPU của nhau: đây là mức thấp nhất đạt được, chưa phải giới hạn thật.

Cách đo: 5000 khách vào một phòng trong 15 giây qua Caddy, hai bản Realtime. Một phần mười vỗ tay 4 lần mỗi giây, mỗi khu một người nhắn tin mỗi 5 giây, mọi người báo vị trí phát mỗi 5 giây. Sau đó cắt mọi kết nối cùng lúc.

| Bài đo | Mục tiêu | Kết quả | |
|---|---|---|---|
| Vào phòng | Không ai bị kẹt ngoài cửa | 5000 khách trong 15.0 giây, 0 lần phải thử lại | đạt |
| Giữ kết nối | Không rớt | Rớt 0 | đạt |
| Nâng ly tới lúc người khác thấy | p95 ≤ 600 ms | p50 224, p95 478, p99 481 ms | đạt |
| Bỏ qua bài tới lúc khách nhận | p99 ≤ 2000 ms, đủ mọi khách | p50 95, p99 106 ms, 5000/5000 khách | đạt |
| Cue đổi đoạn tới trễ | (ghi lại) | p50 23, p99 33 ms | |
| Chat qua Kafka tới lúc khách thấy | (ghi lại) | p50 8, p95 13, p99 22 ms | |
| Tất cả rớt mạng rồi vào lại | ≤ 30 giây | 5000 khách trong 1.6 giây | đạt |

Realtime gửi ra khoảng 6.665 tin mỗi giây. Mỗi khách tốn thêm khoảng 87 KB RAM ở Realtime (lấy mức cao nhất, gồm cả lúc mọi người vào lại).

| Tiến trình | RAM trước | RAM cao nhất | CPU cao nhất (100% = một luồng) |
|---|---|---|---|
| realtime-1 | 451 MB | 695 MB | 94% |
| realtime-2 | 423 MB | 602 MB | 96% |
| director-1 | 80 MB | 82 MB | 7% |
| director-2 | 51 MB | 53 MB | 6% |
| proxy | 917 MB | 947 MB | 398% |
| kafka | 420 MB | 512 MB | 200% |
| redis | 18 MB | 18 MB | 4% |
