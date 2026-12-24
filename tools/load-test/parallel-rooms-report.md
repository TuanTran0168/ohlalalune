# Báo cáo thử tải

Tạo bởi `node tools/load-test/measure.mjs --rooms 100` lúc 2026-12-24T23:39:10.804Z.

Máy: Intel(R) Core(TM) i9-14900HX, 32 luồng, 32 GB RAM, win32, Docker Desktop.
**Máy tạo khách và hệ thống nằm chung một máy** nên hai bên giành CPU của nhau: đây là mức thấp nhất đạt được, chưa phải giới hạn thật.

Cách đo: 5000 khách vào 100 phòng đang diễn cùng lúc trong 15 giây qua Caddy, hai bản Realtime. Thêm 500 khách có vé của mọi phòng, cứ khoảng 4 giây lại đổi phòng một lần. Một phần mười vỗ tay 4 lần mỗi giây, mỗi khu một người nhắn tin mỗi 5 giây, mọi người báo vị trí phát mỗi 5 giây. Sau đó cắt mọi kết nối cùng lúc.

| Bài đo | Mục tiêu | Kết quả | |
|---|---|---|---|
| Vào phòng | Không ai bị kẹt ngoài cửa | 5498 khách trong 15.0 giây, 0 lần phải thử lại | đạt |
| Giữ kết nối | Không rớt | Rớt 0 | đạt |
| Từ gõ cửa tới lúc ở trong phòng | p99 ≤ 1000 ms | 9.482 lượt vào, p99 93 ms | đạt |
| Phòng này không lẫn sang phòng kia | Không tin nào lạc, chỉ phòng được đổi bài mới đổi | 0 tin lạc | đạt |
| Nâng ly tới lúc người khác thấy | p95 ≤ 600 ms | p50 460, p95 494, p99 505 ms | đạt |
| Bỏ qua bài tới lúc khách nhận | p99 ≤ 2000 ms, đủ mọi khách | p99 202 ms, đủ khách ở 5 phòng được đổi | đạt |
| Cue đổi đoạn tới trễ | (ghi lại) | p50 3, p99 11 ms | |
| Chat qua Kafka tới lúc khách thấy | (ghi lại) | p50 14, p95 20, p99 22 ms | |
| Tất cả rớt mạng rồi vào lại | ≤ 30 giây | 5170 khách trong 1.0 giây | đạt |

Mỗi số trên là của phòng **chậm nhất**, không phải trung bình các phòng.

Realtime gửi ra khoảng 9.349 tin mỗi giây. Mỗi khách tốn thêm khoảng 80 KB RAM ở Realtime (lấy mức cao nhất, gồm cả lúc mọi người vào lại).

| Tiến trình | RAM trước | RAM cao nhất | CPU cao nhất (100% = một luồng) |
|---|---|---|---|
| realtime-1 | 486 MB | 697 MB | 71% |
| realtime-2 | 491 MB | 712 MB | 77% |
| director-1 | 72 MB | 76 MB | 478% |
| director-2 | 52 MB | 56 MB | 12% |
| proxy | 1156 MB | 1539 MB | 172% |
| kafka | 444 MB | 538 MB | 228% |
| redis | 18 MB | 22 MB | 12% |
