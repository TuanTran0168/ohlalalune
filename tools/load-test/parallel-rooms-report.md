# Báo cáo thử tải

Tạo bởi `node tools/load-test/measure.mjs --rooms 10` lúc 2026-12-25T00:03:53.246Z.

Máy: Intel(R) Core(TM) i9-14900HX, 32 luồng, 32 GB RAM, win32, Docker Desktop.
**Máy tạo khách và hệ thống nằm chung một máy** nên hai bên giành CPU của nhau: đây là mức thấp nhất đạt được, chưa phải giới hạn thật.

Cách đo: 5000 khách vào 10 phòng đang diễn cùng lúc trong 15 giây qua Caddy, hai bản Realtime. Thêm 500 khách có vé của mọi phòng, cứ khoảng 4 giây lại đổi phòng một lần. Một phần mười vỗ tay 4 lần mỗi giây, mỗi khu một người nhắn tin mỗi 5 giây, mọi người báo vị trí phát mỗi 5 giây. Sau đó cắt mọi kết nối cùng lúc.

| Bài đo | Mục tiêu | Kết quả | |
|---|---|---|---|
| Vào phòng | Không ai bị kẹt ngoài cửa | 5499 khách trong 15.0 giây, 0 lần phải thử lại | đạt |
| Giữ kết nối | Không rớt | Rớt 0 | đạt |
| Từ gõ cửa tới lúc ở trong phòng | p99 ≤ 1000 ms | 9.488 lượt vào, p99 47 ms | đạt |
| Phòng này không lẫn sang phòng kia | Không tin nào lạc, chỉ phòng được đổi bài mới đổi | 0 tin lạc | đạt |
| Nâng ly tới lúc người khác thấy | p95 ≤ 600 ms | p50 259, p95 285, p99 298 ms | đạt |
| Bỏ qua bài tới lúc khách nhận | p99 ≤ 2000 ms, đủ mọi khách | p99 99 ms, đủ khách ở 5 phòng được đổi | đạt |
| Cue đổi đoạn tới trễ | (ghi lại) | p50 17, p99 44 ms | |
| Chat qua Kafka tới lúc khách thấy | (ghi lại) | p50 10, p95 18, p99 29 ms | |
| Tất cả rớt mạng rồi vào lại | ≤ 30 giây | 5341 khách trong 1.8 giây | đạt |

Mỗi số trên là của phòng **chậm nhất**, không phải trung bình các phòng.

Realtime gửi ra khoảng 10.366 tin mỗi giây. Mỗi khách tốn thêm khoảng 43 KB RAM ở Realtime (lấy mức cao nhất, gồm cả lúc mọi người vào lại).

| Tiến trình | RAM trước | RAM cao nhất | CPU cao nhất (100% = một luồng) |
|---|---|---|---|
| realtime-1 | 734 MB | 864 MB | 69% |
| realtime-2 | 738 MB | 839 MB | 69% |
| director-1 | 77 MB | 240 MB | 398% |
| director-2 | 80 MB | 80 MB | 5% |
| proxy | 614 MB | 1799 MB | 145% |
| kafka | 456 MB | 541 MB | 204% |
| redis | 22 MB | 24 MB | 2% |
