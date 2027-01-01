# Dàn dựng sân khấu

> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (STG-10, STG-12 tới STG-14), [Khung cảnh](venues-design.md), [Phòng nhạc 24/7](music-rooms-design.md)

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

Một dòng trong `stage-looks.json`, khóa của nó trong `scene.schema.json` và `domain/scene/look.go`, một mục trong `LINE_UPS` của phòng trà. Test so các danh sách này với nhau, còn TypeScript không biên dịch nếu thiếu hình.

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
- **Trang phục vẫn theo đêm diễn.** Mỗi người mặc nó theo cách của mình: người váy dạ hội, người vest quần, người thắt nơ, người áo cổ lọ.

Thêm một ca sĩ: một dòng trong `singers.json`, khóa trong ba schema và `singer.go`, một mục trong `CAST` và một mục trong `VOICES`. Test so các danh sách này với nhau, còn TypeScript không biên dịch nếu thiếu hình hoặc giọng.
