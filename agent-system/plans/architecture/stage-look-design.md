# Dàn dựng sân khấu

> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (STG-10, STG-12 tới STG-14, STG-19), [Khung cảnh](venues-design.md), [Phòng nhạc 24/7](music-rooms-design.md)

## 1. Cần gì

Người soạn chương trình chọn được nơi hát, nhưng ai chơi đàn, ca sĩ mặc gì, trời mưa hay có đom đóm thì máy tự quyết. Một đêm chỉ có piano và ca sĩ, hay một phòng mưa suốt đêm, chưa dựng được. Bài của ban nhạc nhà cũng luôn dài 1 phút 30 và một tốc độ.

Cần:

1. Chọn ban nhạc, trang phục, thời tiết và hoa cho cả chương trình hoặc phòng. Mục nào không chọn thì nhà tự chọn theo khung cảnh, như trước.
2. Chọn độ dài và nhịp cho bài của ban nhạc nhà.
3. Thấy ngay sân khấu sẽ trông thế nào, trước khi mở phòng.

## 2. Ai quyết định

| Việc | Ở đâu | Vì sao |
|---|---|---|
| Danh mục có những gì | [`contracts/stage-looks.json`](../../../contracts/stage-looks.json) | Director kiểm tra, trang quản lý liệt kê, cùng một nguồn |
| Dáng vẻ cuối cùng của đêm | Director, `domain/scene` | Mọi khách phải thấy giống nhau, nên trình duyệt không tự đổi |
| Vẽ | Trình duyệt | Chỉ đọc `scene` |

`scene.Compile` vẫn rút thăm theo hạt giống, rồi mới thay những gì đã được chọn. Vì vậy thêm một lựa chọn không làm đổi những phần còn lại của đêm đó.

## 3. Luật

- **Thời tiết phải hợp chỗ.** Mưa, sương, cánh hoa, đom đóm cần trời. Phòng đi qua cả hầm jazz lẫn sân thượng mà chọn mưa thì sân thượng mưa, còn hầm giữ khói của nó. Đây không phải lỗi, nên không từ chối.
- **Tiếng đi cùng cảnh.** Chọn mưa thì nghe mưa. Sân thượng mưa mà chọn trời quang thì hết tiếng mưa.
- **Nhịp** là chậm hơn hoặc nhanh hơn bản gốc, không phải số nhịp mỗi phút: người soạn nghe bằng tai, và mỗi điệu có khoảng hợp lý riêng.
- **Đổi dàn dựng khi phòng đang mở** thì màn hạ xuống rồi mở lại, bài đang hát không dừng.

## 4. Hợp đồng

- `scene.bandKey`: không bắt buộc. Thiếu thì trình duyệt dùng ban nhạc quen của khung cảnh, nên lịch đã phát ra trước đây vẫn vẽ như cũ.
- `ProgrammeDraft.look` và `RoomDraft.look`: `{bandKey, costumeKey, weatherKind, flowerKey}`, mục nào cũng có thể thiếu.
- `DraftSong.tempo` và `DraftSong.durationMilliseconds` cho bài của ban nhạc nhà.

## 5. Thêm một ban nhạc mới

Một dòng trong `stage-looks.json`, khóa của nó trong `scene.schema.json` và `domain/scene/look.go`, một mục trong `LINE_UPS` của phòng trà (`band/lineUps.ts`). Tiếng của ban đó có ngay, vì được chia từ [những người trong đội hình](band-sound-design.md). Test so các danh sách này với nhau, còn TypeScript không biên dịch nếu thiếu hình.

## 6. Dàn ca sĩ của nhà

**Cần gì.** Một phòng mở suốt ngày mà chỉ có hai người thay nhau hát thì bài nào trông cũng giống bài nào. Khách cần thấy người khác bước ra khi nhạc đổi, và nghe ra giọng khác.

| Việc | Ở đâu | Vì sao |
|---|---|---|
| Ai có trong dàn | [`contracts/singers.json`](../../../contracts/singers.json) | Director kiểm tra, trang quản lý liệt kê, cùng một nguồn |
| Ai hát bài nào | Director, `domain/show/singer.go` | Cả phòng phải thấy cùng một người, nên trình duyệt không tự chọn |
| Trông ra sao | `CAST` trong `stage/performers/cast.ts` | Tóc, da, vóc dáng, kính, râu, cách mặc ghép từ các phần vẽ sẵn |
| Giọng ra sao | `VOICES` trong `playback/voices.ts` | Chỉ đổi theo quãng tám, để ai hát cũng đúng tông của ban nhạc |

Luật:

- **Người soạn chọn thì giữ nguyên.** Không chọn thì nhà lấy một người hợp dòng nhạc, theo tên bài: bài đó ở phòng nào cũng do cùng một người hát, không phải rút thăm mỗi lần.
- **Không vẽ theo người thật.** Hình ảnh của một ca sĩ là của họ, và vẽ họ đứng hát ở đây dễ bị hiểu là có hợp tác. Vì vậy dàn này không mang tên, nét mặt hay kiểu dáng của ai, và không gắn một nhân vật với bài của một nghệ sĩ nào.
- **Mỗi người mặc một bộ theo cách của mình**: người váy dạ hội, người vest quần, người thắt nơ, người áo cổ lọ.

Thêm một ca sĩ: một dòng trong `singers.json`, khóa trong ba schema và `singer.go`, một mục trong `CAST` và một mục trong `VOICES`. Test so các danh sách này với nhau, còn TypeScript không biên dịch nếu thiếu hình hoặc giọng.

### Trang phục theo từng bài

**Cần gì.** Khách nghe một bài dân ca rồi một bài slow rock mà ca sĩ vẫn một bộ đồ thì mắt không thấy nhạc đã đổi.

| Quyết định | Vì sao |
|---|---|
| Director chọn bộ đồ cho từng bài (`domain/show/costume.go`) và ghi vào từng đoạn của đêm, như đã làm với ca sĩ | Cả phòng phải thấy cùng một bộ. Realtime chỉ chuyển tiếp |
| Chọn theo dòng nhạc, rồi theo tên bài | Dân ca thì áo dài, slow rock thì áo da. Một bài ở phòng nào cũng cùng một bộ |
| Không biết dòng nhạc thì mặc đồ của đêm (`scene.costumeKey`) | Khách dán link thì không ai biết bài đó thuộc dòng nào, và đoán sai trông ngớ ngẩn |
| Quản lý đã chọn trang phục thì cả đêm giữ bộ đó | Đây cũng là công tắc tắt việc thay đồ |
| Ca sĩ vào cánh gà thay, rồi bước ra lại | Đang đứng hát mà áo đổi màu thì giật mình. Giữa hai bài có ít nhất 8 giây, đi vào và đi ra mất chưa tới 4 |

## 7. Người trên sân khấu trông như người

**Cần gì.** Khách ngồi nhìn ca sĩ và ban nhạc suốt một bài. Mảng màu phẳng với đường viền thì giống phim hoạt hình, và mọi người đứng cùng một kiểu thì bài nào cũng như bài nào.

| Phần | Cách làm | Vì sao |
|---|---|---|
| Khuôn mặt, da | `face.ts`: má, sống mũi, hốc mắt, môi chỉ là mảng sáng và mảng tối mềm, không có đường viền | Mắt người nhận ra khuôn mặt qua sáng tối. Ca sĩ và nhạc công dùng chung một khuôn mặt, khác nhau ở thông số |
| Tóc | `hairParts.ts`: chải, buông, xoăn | Kiểu tóc mới chỉ cần hình dáng bên ngoài; sợi tóc và ánh sáng có sẵn |
| Vải, tay, chân | `modelling.ts`: khối tròn, nếp gấp mờ dần | Quần áo nào cũng dùng lại được |
| Ánh đèn | `spotlight.ts`: phủ lên hình đã vẽ xong, sáng ở đầu và vai, tối dần xuống chân, có viền sáng | Không phải sửa từng nhân vật; thêm nhạc cụ mới là có sẵn |
| Cử chỉ | `MANNERS` trong `singingGestures.ts`: tha thiết, phóng khoáng, rụt rè, tinh nghịch, điềm tĩnh | Mỗi ca sĩ một phong thái; cử chỉ đổi theo nhịp nên cả phòng thấy giống nhau |

Vẽ bằng mã thay cho ảnh chụp hay mô hình 3D, vì cử động phải theo đúng nhịp, đổi được trang phục và màu đèn theo từng đêm, và không cần tải thêm gì.

**Giữ cho nhẹ.** Một ban năm người tốn hơn cả phần còn lại của căn phòng, nên lúc khách bước vào, mỗi khung hình chỉ thêm một người.

**Tay chân không rời khỏi thân.** Trước đây mỗi tay chân là một đường cong đặt tại điểm cố định, còn thân thì lắc theo nhạc. Khi thân đi, chân ở lại và lộ mép cắt ở hông; tay gập gắt thì mất khuỷu. Giờ ai cũng dùng chung một bộ khung (`performers/limbs.ts`, `band/musician.ts`):

- Tay bắt đầu từ bên trong vai, và vai đi đâu thì tay theo đó. Người vẽ nhạc cụ chỉ nói **cổ tay ở đâu**; khuỷu được tính từ độ dài xương, nên tay không dài ra hay co lại.
- Ống quần vươn lên dưới áo, hông đi theo thân còn bàn chân đứng yên.
- Vạt áo và váy hất theo nhịp, nhưng không xa hơn chân.
- `tests/unit/limbs.test.ts` giữ độ dài xương ở mọi hướng và mọi cử chỉ.

**Giữ cho mượt.** Ai cũng được vẽ lại ở mọi khung hình. Trước đây mỗi khung hình chỉ vẽ nửa ban nhạc cho nhẹ: trang vẫn chạy 60 hình một giây nhưng nhạc công chỉ có 30, nhìn thấy giật. Mọi động tác (`band/strokes.ts`) là hàm liên tục theo nhịp: tay, đầu và cần đàn không nhảy chỗ giữa hai khung hình, và tay chạm đàn đúng phách. Một bài thử giới hạn quãng đi được trong một khung hình ở bài nhanh nhất.

**Nhạc đi trước hình.** Trình duyệt giải mã bản thu và vẽ sân khấu trong cùng một tiến trình. Sân khấu vẽ quá nhiều thì bản thu không tới lượt: nhạc và hình đứng lại dù file đã tải đủ. `room/framePace.ts` giữ hai điều:

- **Vẽ đủ, không vẽ thừa.** Màn hình 60 Hz vẽ mọi lần làm mới; 120, 144 và 165 Hz vẽ cách một lần. Không bao giờ dưới 60 hình/giây, và nhịp luôn đều. Trên màn hình 165 Hz, việc của tiến trình đồ họa giảm một nửa.
- **Nhường khi máy quá tải.** Bản thu đã tải sẵn phía trước mà vẫn đứng quá nửa giây thì sân khấu vẽ 30 hình/giây, vẫn chưa đủ thì 15, tới hết bài. Nhạc chạy lại, và Realtime kéo khách về đúng chỗ cả phòng đang nghe.

Trình duyệt tự quyết được việc này vì nó chỉ là vẽ bao nhiêu, không phải phát gì. Với trình phát của YouTube, SoundCloud và Vimeo thì chỉ có điều thứ nhất: chúng không nói đang chờ mạng hay chờ máy.

Đã đo với nhiều tab cùng xem một bản thu trong một trình duyệt, trên màn hình 165 Hz:

| | Trước | Sau |
|---|---|---|
| Ba tab | Đứng ở mọi bài, không tự chạy lại | Không đứng |
| Sáu tab | Đứng ở mọi bài, không tự chạy lại | Đứng rồi chạy lại sau khoảng 1,7 giây |

## 8. Ánh sáng và chiều sâu

**Cần gì.** Chủ nhà xem ba vẻ vẽ lại từ đầu và vẫn thích vẻ hiện có, nhưng thấy nó còn phẳng: đèn là những tam giác có cạnh, phông nền rõ ngang với ca sĩ, sàn không có chất liệu. Ngoài đời, mắt nhìn vào ca sĩ vì mọi thứ quanh họ tối và mờ hơn.

| Phần | Cách làm | Vì sao |
|---|---|---|
| Luồng đèn | Một hình mờ vẽ sẵn, kéo theo hướng đèn | Cạnh mềm như đèn qua khói; không phải làm mờ ở mỗi khung hình |
| Phông nền | Làm mờ một lần lúc vẽ lớp đứng yên, tối thêm sau lưng ca sĩ | Ca sĩ tách khỏi nền |
| Trăng của nhà | Đĩa sáng trên tường sau ca sĩ, chỉ ở trong nhà và khi không có màn hình | Trùng với tên và logo; ngoài trời đã có trăng thật, sân khấu màn LED đã có ánh sáng riêng |
| Sàn | Bóng, soi lại người đứng trên đó; mép sân khấu là một vạch sáng mảnh | Người có chỗ đứng, không lơ lửng |
| Ca sĩ và ban nhạc | Ca sĩ lớn hơn và đứng trước; ban nhạc lùi lại một chút | Biết ngay ai là chính |
| Hàng ghế | Tối hơn sân khấu, vẽ ít điểm ảnh hơn | Gần như là bóng đen, không ai cần thấy rõ từng nếp áo |

Không dùng `filter` của canvas: có trình duyệt không hỗ trợ, và nơi có thì tốn sức ở mỗi khung hình. Làm mờ bằng cách thu nhỏ rồi phóng to, một lần.

Mỗi khung cảnh khai báo màu không khí của nó (`air` trong `scenery.ts`), để khói và đèn phụ hợp với nơi đó.

**Nút bấm và chữ.** Nút chính có màu đèn như vạch sáng ở mép sân khấu. Thanh thao tác là hai mảng kính tối nổi trên bàn. Tên bài ở góc trên bên trái, đúng chỗ nó thu nhỏ lại sau bảy giây, nên không đè lên đầu ca sĩ. Kính không làm mờ phía sau, vì sân khấu luôn chuyển động và như vậy tốn sức ở mỗi khung hình.
