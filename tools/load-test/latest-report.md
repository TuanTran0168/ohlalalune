# Báo cáo thử tải

Tạo bởi `node tools/load-test/measure.mjs 5000` lúc 2026-12-24T17:18:17.181Z.

Máy: Intel(R) Core(TM) i9-14900HX, 32 luồng, 32 GB RAM, win32, Docker Desktop.
**Máy tạo khách và hệ thống nằm chung một máy** nên hai bên giành CPU của nhau: đây là mức thấp nhất đạt được, chưa phải giới hạn thật.

Cách đo: 5000 khách vào một phòng trong 15 giây qua Caddy, hai bản Realtime. Một phần mười vỗ tay 4 lần mỗi giây, mỗi khu một người nhắn tin mỗi 5 giây, mọi người báo vị trí phát mỗi 5 giây. Sau đó cắt mọi kết nối cùng lúc.

| Bài đo | Mục tiêu | Kết quả | |
|---|---|---|---|
| Vào phòng | Không ai bị kẹt ngoài cửa | 5000 khách trong 15.0 giây, 0 lần phải thử lại | đạt |
| Giữ kết nối | Không rớt | Rớt 0 | đạt |
| Nâng ly tới lúc người khác thấy | p95 ≤ 600 ms | p50 228, p95 473, p99 476 ms | đạt |
| Bỏ qua bài tới lúc khách nhận | p99 ≤ 2000 ms, đủ mọi khách | p50 24, p99 35 ms, 5000/5000 khách | đạt |
| Cue đổi đoạn tới trễ | (ghi lại) | p50 23, p99 35 ms | |
| Chat qua Kafka tới lúc khách thấy | (ghi lại) | p50 8, p95 12, p99 23 ms | |
| Tất cả rớt mạng rồi vào lại | ≤ 30 giây | 5000 khách trong 1.5 giây | đạt |

Realtime gửi ra khoảng 8.581 tin mỗi giây. Mỗi khách tốn thêm khoảng 174 KB RAM ở Realtime (lấy mức cao nhất, gồm cả lúc mọi người vào lại).

| Tiến trình | RAM trước | RAM cao nhất | CPU cao nhất (100% = một luồng) |
|---|---|---|---|
| realtime-1 | 16 MB | 435 MB | 47% |
| realtime-2 | 16 MB | 447 MB | 51% |
| director-1 | 93 MB | 96 MB | 4% |
| director-2 | 56 MB | 57 MB | 4% |
| proxy | 31 MB | 892 MB | 80% |
| kafka | 538 MB | 629 MB | 181% |
| redis | 13 MB | 15 MB | 3% |
