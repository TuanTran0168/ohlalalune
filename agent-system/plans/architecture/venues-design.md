# Khung cảnh, ban nhạc và chế độ xem ca sĩ

> **Ngày viết:** 31/12/2026. Yêu cầu: mục 9 và SCN trong [PRD](../product/product-requirements.md).

## 1. Cần gì

- **Nhiều không khí hơn, có ban ngày và ngoài trời.** Sáu cảnh cũ đều là ban đêm. Phòng mở suốt 24 giờ cần cảnh cho buổi sáng và lúc hoàng hôn.
- **Ban nhạc phải hợp với chỗ diễn.** Trước đây mọi nơi đều là piano, guitar và contrabass, vẽ gần như bóng đen.
- **Phòng phát YouTube cũng muốn nhìn ca sĩ đứng hát cùng ban nhạc,** không chỉ nhìn khung video.

## 2. Năm khung cảnh mới

Tham khảo ảnh các phòng trà và sân khấu ngoài trời thật ở TP.HCM, Đà Lạt và Hà Nội để lấy ánh sáng, vật liệu và cách bày ban nhạc. Không chép ảnh, không dùng tên hay logo của nơi nào.

| Khóa | Tên | Nét chính lấy từ ngoài đời | Ban nhạc |
|---|---|---|---|
| `sunset_terrace` | Đồi hoàng hôn | Sàn gỗ trên đồi, thung lũng đầy đèn nhà, trời cam tím, hoa trắng dọc sân khấu | Mộc |
| `cloud_garden` | Vườn mây | Ban ngày, biển mây, cây thông đứng một mình, ghế và dù trắng, bụi cẩm tú cầu | Mộc |
| `moon_ring_rooftop` | Sân thượng vầng trăng | Vòng sáng lớn sau lưng ca sĩ, cây quấn đèn, thành phố phía xa | Đầy đủ |
| `neon_club` | Phòng đèn màu | Tường LED xanh tím, giàn đèn, sàn bóng, trống trên bục | Đầy đủ |
| `golden_hall` | Nhà hát xưa | Phông tia nắng, vòm vàng, đèn chùm, màn đỏ hai bên | Phòng trà |

Mỗi cảnh vẫn là **một file** theo cùng giao diện `Scenery`. Thêm khóa vào hợp đồng mà quên vẽ thì không biên dịch được.

Cảnh ban ngày khai báo `daylight`: đèn sân khấu và viền tối quanh màn hình nhạt đi theo số đó. Phần vẽ chung không biết tên cảnh nào.

## 3. Ban nhạc là danh mục, không phải một hình

Mỗi nhạc công là một hàm vẽ riêng: piano, đàn phím, guitar mộc, contrabass, trống, saxophone, cajón. Một **đội hình** là danh sách nhạc công và chỗ đứng của họ; khung cảnh chọn đội hình bằng khóa. Thêm một nhạc cụ không phải sửa nhạc cụ khác.

Sân khấu hẹp (điện thoại) không đủ chỗ cho năm người. Mỗi chỗ đứng khai báo bề ngang tối thiểu, ai không đủ chỗ thì không ra sân khấu.

Hình vẽ là minh họa: người chơi saxophone xuất hiện không có nghĩa bản thu có saxophone.

## 4. Xem ca sĩ khi bài phát từ YouTube

| Cách | Vì sao |
|---|---|
| Ẩn khung YouTube, chỉ giữ tiếng | **Không được phép**: điều khoản cấm tách tiếng khỏi hình và yêu cầu khung tối thiểu 200 × 200 |
| Vẽ ca sĩ đè lên khung | **Không được phép**: không được che khung phát |
| **Thu nhỏ khung vào góc trên, ca sĩ và ban nhạc ra giữa sân khấu** | ✔ Khung vẫn hiện đủ và phát bình thường |

**Khung nhỏ là mặc định** (từ 01/01/2027), vì khách tới để xem ca sĩ và sân khấu. Ai đã chọn khung lớn thì lần sau vẫn vào khung lớn.

Đưa khung ra sau làm nền đã được cân nhắc và bỏ: ca sĩ và ban nhạc sẽ đè lên khung phát, đúng điều YouTube cấm.

Đây là lựa chọn của **từng khách**, có nút bật tắt và được nhớ trên máy. Đạo diễn vẫn quyết định bài nào, lúc nào; chỉ góc nhìn thay đổi, nên máy chủ và hợp đồng không đổi.

Khung không bao giờ nhỏ hơn 200 × 200. Cửa sổ quá thấp để đứng cạnh khung thì ca sĩ nhường chỗ như trước. Kiểm thử trình duyệt đo cả hai điều này ở mọi cỡ màn hình.

## 5. Chưa làm

- Khách tự thiết kế ca sĩ hay phòng trà: để sau, vì cốt lõi là nghe nhạc.
