# Khung cảnh, ban nhạc và chế độ xem ca sĩ

> **Ngày viết:** 31/12/2026. Yêu cầu: mục 9 và SCN trong [PRD](../product/product-requirements.md).

## 1. Cần gì

- **Nhiều không khí hơn, có ban ngày và ngoài trời.** Sáu cảnh cũ đều là ban đêm. Phòng mở suốt 24 giờ cần cảnh cho buổi sáng và lúc hoàng hôn.
- **Ban nhạc phải hợp với chỗ diễn.** Trước đây mọi nơi đều là piano, guitar và contrabass, vẽ gần như bóng đen.
- **Phòng phát YouTube cũng muốn nhìn ca sĩ đứng hát cùng ban nhạc,** không chỉ nhìn khung video.

## 2. Các khung cảnh mới

Tham khảo ảnh các phòng trà và sân khấu ngoài trời thật ở TP.HCM, Đà Lạt và Hà Nội để lấy ánh sáng, vật liệu và cách bày ban nhạc. Không chép ảnh, không dùng tên hay logo của nơi nào.

| Khóa | Tên | Nét chính lấy từ ngoài đời | Ban nhạc |
|---|---|---|---|
| `sunset_terrace` | Đồi hoàng hôn | Sàn gỗ trên đồi, thung lũng đầy đèn nhà, trời cam tím, hoa trắng dọc sân khấu | Trên đồi |
| `cloud_garden` | Vườn mây | Ban ngày, biển mây, cây thông đứng một mình, ghế và dù trắng, bụi cẩm tú cầu | Mộc |
| `moon_ring_rooftop` | Sân thượng vầng trăng | Vòng sáng lớn sau lưng ca sĩ, cây quấn đèn, thành phố phía xa | Tam tấu jazz |
| `neon_club` | Phòng đèn màu | Tường LED xanh tím, giàn đèn, sàn bóng, trống trên bục | Hiện đại |
| `golden_hall` | Nhà hát xưa | Phông tia nắng, vòm vàng, đèn chùm, màn đỏ hai bên | Đầy đủ |
| `valley_dome` | Vòm thung lũng | Mái vòm trong suốt trên khung trắng đan, thung lũng sương tím lúc chạng vạng, hoa trắng dọc sân khấu | Hiện đại |
| `beach_evening` | Bãi biển chiều | Sàn gỗ trên cát, hai hàng dừa, mặt trời chạm biển, đuốc, sóng vào bờ | Mộc |

Mỗi cảnh vẫn là **một file** theo cùng giao diện `Scenery`. Thêm khóa vào hợp đồng mà quên vẽ thì không biên dịch được.

Cảnh ban ngày khai báo `daylight`: đèn sân khấu và viền tối quanh màn hình nhạt đi theo số đó. Phần vẽ chung không biết tên cảnh nào.

### Cổng vào của từng nơi

**Cần gì.** Khách đổi phòng phải thấy mình **bước ra khỏi nơi này và bước vào nơi khác**. Trước đây mọi nơi chung một cánh cửa, chỉ khác màu, nên đi đâu cũng như nhau.

| Khung cảnh | Cổng | Mở ra thế nào |
|---|---|---|
| Phòng nhung đỏ | Vòm bóng đèn, rèm nhung, dây chắn đồng | Rèm kéo sang hai bên |
| Hầm jazz | Cửa vòm thấp, lan can sắt, mũi tên neon | Hai cánh mở vào trong |
| Phòng đèn màu | Khối đen nghiêng, các thanh neon chạy sóng | Cửa gương trượt |
| Nhà hát xưa | Bậc thềm trải thảm, cột, trán tường | Hai cánh cửa cao |
| Hiên phố đèn lồng | Cửa gỗ tấm của nhà phố cổ, mái ngói, đèn lồng đung đưa | Hai cánh gỗ |
| Sân thượng mưa | Cửa thang máy dưới mái tôn, mưa nhỏ giọt | Cửa thép trượt |
| Sân thượng vầng trăng | Vòng sáng cao bằng căn nhà | Đi xuyên qua |
| Bến trăng | Cổng tre đầu cầu gỗ, lưới phơi, thuyền chờ | Đi xuyên qua |
| Đồi thông | Hai thân gỗ bắt chéo phủ hoa, lửa trại | Đi xuyên qua |
| Đồi hoàng hôn | Cột gỗ phủ hoa leo, bảng gỗ tròn dưới đèn | Cổng nan thấp |
| Vườn mây | Vòm cẩm tú cầu trắng | Cổng rào trắng |
| Vòm thung lũng | Mặt trước nhà vòm trong suốt | Rèm voan trắng |
| Bãi biển chiều | Cổng tre treo vải trắng, hai ngọn đuốc | Đi xuyên qua |

Cách làm: mỗi khung cảnh khai báo một `entrance` trong file riêng (`sceneries/entrances`), gồm kích thước cửa, cách vẽ và **khóa cách mở**. Các cách mở là một danh mục trong `room/doorway.ts`: thêm cách mới là thêm một mục. Lúc khách đi ra, đúng cái cổng đó được vẽ lại từ phía trong, nên không có cảnh nào phải vẽ hai lần. Tiếng cửa nằm ở danh mục riêng (`room/doorSounds.ts`), vì khung cảnh chỉ vẽ, không phát tiếng.

Khách bật chế độ giảm chuyển động thì không có đoạn đi bộ.

## 3. Ban nhạc là danh mục, không phải một hình

**Cần gì.** Dàn nhạc đầu tiên chỉ có piano, guitar mộc và contrabass ở phần lớn các nơi, nên phòng nào cũng cũ kỹ như nhau. Xem ảnh sân khấu thật thì thấy khác:

| Loại nơi diễn | Trên sân khấu thường có |
|---|---|
| Phòng trà trong nhà, màn nhung | Bộ trống đầy đủ trên bục, đàn phím màu đỏ hoặc trắng, guitar điện, đại dương cầm ở mép, saxophone đứng cạnh ca sĩ |
| Câu lạc bộ nhỏ | Trống ở giữa phía sau, guitar điện và bass điện đứng hai bên, kèn lên solo |
| Sân khấu ngoài trời | Trống nhỏ, đàn phím, guitar có loa riêng, micro đứng, đèn dây và hoa |

Từ đó có các đội hình sau. Nơi nào cũng có ban riêng, để đổi phòng là nghe và thấy khác:

| Khóa | Ai chơi | Nơi dùng mặc định |
|---|---|---|
| `modern` | Trống, đàn phím, guitar điện, saxophone, bass điện | Sân thượng mưa, phòng đèn màu, vòm thung lũng |
| `hillside` | Trống, đàn phím, violin, guitar mộc, bass điện | Đồi hoàng hôn, đồi thông |
| `brass` | Saxophone, trumpet, trống, piano, contrabass | Hầm jazz |
| `jazz_trio` | Piano, contrabass, trống | Sân thượng vầng trăng |
| `strings` | Piano, violin, guitar mộc | Bến trăng |
| `full` | Trống, piano, contrabass, saxophone, guitar điện | Phòng nhung |
| `acoustic` | Đàn phím, guitar mộc, cajón | Bãi biển chiều |
| `folk` | Đàn tranh, sáo trúc, guitar mộc, contrabass | Hiên đèn lồng |
| `cafe` | Accordion, guitar mộc, violin, contrabass | Vườn mây |
| `salon` | Piano, cello, violin, contrabass | Nhà hát xưa |
| `guitar_duo`, `piano_solo`, `lounge` | Guitar mộc và cajón; một mình piano; piano, guitar mộc, contrabass | Người soạn chọn khi cần |

Mỗi nhạc công là một hàm vẽ riêng. Guitar cầm cần đàn bên tay trái của người chơi, nên nhìn từ bàn khách thì cần đàn chĩa sang phải. Một **đội hình** là danh sách nhạc công và chỗ đứng của họ; khung cảnh chọn đội hình bằng khóa. Thêm một nhạc cụ không phải sửa nhạc cụ khác.

Sân khấu hẹp (điện thoại) không đủ chỗ cho năm người. Mỗi chỗ đứng khai báo bề ngang tối thiểu, ai không đủ chỗ thì không ra sân khấu. Trống và piano hoặc đàn phím luôn được giữ lại.

Bài của ban nhạc nhà có tiếng của đúng những người trong đội hình: [thiết kế tiếng ban nhạc](band-sound-design.md). Với bản thu và bài từ nơi khác thì hình chỉ là minh họa: có người chơi saxophone không có nghĩa bản thu có saxophone.

### Nhạc công mặc gì

**Cần gì.** Cùng một người chơi trống ở phòng nhung và ở sân thượng mà mặc y hệt nhau thì nơi nào cũng như nơi nào. Ảnh thật cho thấy quần áo đi theo **dịp diễn**: phòng trà thì vest và nơ, sân nhỏ thì áo da và áo thun, nhạc dân tộc thì áo dài.

Mỗi đội hình thuộc một dịp (`OCCASIONS` trong `band/lineUps.ts`), và mỗi người có đồ cho từng dịp (`PEOPLE` trong `band/people.ts`). Dịp nào người đó không có đồ riêng thì mặc đồ quen của mình, nên thêm một dịp không phải sửa mọi người.

| Dịp | Mặc | Đội hình |
|---|---|---|
| `evening` | Vest đen với nơ, vest nhung, váy lụa không tay | `full`, `lounge`, `strings`, `salon`, `piano_solo` |
| `street` | Áo khoác da hoặc bò, áo thun, quần jeans | `modern`, `acoustic` |
| `heritage` | Áo dài, khăn vấn | `folk` |
| `house` | Áo ghi-lê, áo cổ lọ, sơ mi | Các ban còn lại |

### Ca sĩ mặc gì

Mười hai bộ, mỗi bộ có bản cho nữ và cho nam. Một bộ là **màu**, **kiểu cắt** (áo dài, lễ phục, thường ngày, lụa, đường phố) và **chất vải** (nhung, gấm, ren, lụa, da). Chất vải vẽ chồng lên kiểu cắt nào cũng được (`performers/fabrics.ts`), nên thêm một màu nhung mới chỉ là một dòng trong `costumes.ts`.

Áo dài ren nhạt dần ở vai và đậm ở gấu, áo dài nhung tím và gấm lục có khăn vấn: lấy ý từ ảnh áo dài biểu diễn thật, không chép bộ nào của ai.

### Ghế ngồi

**Cần gì.** Ảnh các nơi thật cho thấy chỗ ngồi nói lên kiểu đêm nhạc rõ như sân khấu: phòng trà cũ có ghế bành tròn quanh bàn nhỏ có nến, sân khấu trên đồi có các hàng ghế trắng uốn cong, rừng thông có ghế băng.

| Ghế | Nơi dùng | Bàn nến |
|---|---|---|
| Ghế bành tròn | Phòng nhung, sân thượng vầng trăng | Có |
| Ghế gỗ uốn | Hầm jazz, hiên đèn lồng | Có |
| Ghế mây | Bến trăng | Có |
| Ghế cao | Sân thượng mưa, phòng đèn màu | Có |
| Ghế rạp | Nhà hát xưa | Không, ngồi theo hàng |
| Ghế lưng chéo | Vườn mây; đồi hoàng hôn và vòm thung lũng ngồi theo hàng | Tùy nơi |
| Ghế băng | Đồi thông | Không |
| Ghế vải | Bãi biển | Không |

Ghế là danh mục trong `room/seating.ts`. Khung cảnh chọn khóa, màu, có bàn hay không và độ cong của hàng. Ghế trống vẫn được vẽ.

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
