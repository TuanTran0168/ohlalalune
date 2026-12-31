# Dàn dựng sân khấu

> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (STG-12 tới STG-14), [Khung cảnh](venues-design.md), [Phòng nhạc 24/7](music-rooms-design.md)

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
