# Quyền với nhạc trong nhà

Một bài hát có hai lớp quyền: **bài hát** (giai điệu, lời) và **bản thu** (ai đó hát và thu lại). Bài hát xưa có thể đã hết hạn trong khi bản thu mới của nó vẫn còn. Muốn thêm nhạc thì phải trả lời được cả hai.

| Nguồn | Bài hát | Bản thu |
|---|---|---|
| Sáu bài của nhà | Viết riêng cho dự án | Trình duyệt tự chơi từ nốt nhạc |
| Năm bài xưa bên dưới | Hết hạn từ lâu | Như trên: không dùng bản thu của ai |
| Video YouTube | Của chủ kênh | Phát bằng khung của YouTube, không tải về. Xem [phần pháp lý](product-requirements.md) |
| Video do người hâm mộ quay ở phòng trà | Chủ kênh **không** giữ quyền bài hát | Ca sĩ và ban nhạc có quyền với phần biểu diễn. Chỉ dùng khi chạy thử: phòng [`bui-anh-tuan-fans-room`](../../../programmes/bui-anh-tuan-fans-room.yaml). Mở cho công chúng thì phải hỏi bên ca sĩ, hoặc đổi sang video kênh chính thức |
| Bài khách hoặc nhân viên dán link | Của người đăng | Phát bằng khung của chính YouTube, SoundCloud hoặc Vimeo, không tải về. Người đăng tắt nhúng thì bài không dùng được. [Vì sao Spotify và Zing MP3 không phát được](../architecture/guest-songs-design.md#3-nguồn-nhạc-là-một-chiến-lược) |
| Bản thu tải lên | Người tải lên xác nhận quyền (REC-7) | Như bên trái |

## Năm bài xưa của Anh và Mỹ

| Khóa | Bài | Nguồn gốc của giai điệu |
|---|---|---|
| `greensleeves` | Greensleeves | Dân ca Anh, [ghi sổ ở London năm 1580](https://en.wikipedia.org/wiki/Greensleeves) |
| `auld_lang_syne` | Auld Lang Syne | Dân ca Scotland, [giai điệu này được in năm 1799](https://en.wikipedia.org/wiki/Auld_Lang_Syne) |
| `amazing_grace` | Amazing Grace | Giai điệu "New Britain", không rõ tác giả, [in năm 1829 ở Cincinnati](https://people.bethel.edu/~rhomar/TunePages/NewBritain.html) |
| `aura_lea` | Aura Lea | George R. Poulton, [in năm 1861](https://en.wikipedia.org/wiki/Aura_Lea). "Love Me Tender" dùng lại giai điệu này năm 1956; ta không dùng tên hay lời của bài đó |
| `saints_march` | When the Saints Go Marching In | Dân ca của người Mỹ gốc Phi, không rõ tác giả, [bản thu sớm nhất năm 1923](https://en.wikipedia.org/wiki/When_the_Saints_Go_Marching_In). Về sau có vài người nhận là tác giả của bản phối riêng; ta không dùng bản phối nào |

**Vì sao dùng được.** Ở Mỹ, tác phẩm công bố từ năm 1930 trở về trước [đã thuộc về công chúng từ ngày 1/1/2026](https://web.law.duke.edu/cspd/publicdomainday/2026/). Ở Việt Nam, tác phẩm khuyết danh được bảo hộ [75 năm từ lần công bố đầu](https://luatvietnam.vn/tin-phap-luat/thoi-han-bao-ho-quyen-so-huu-tri-tue-230-30744-article.html). Chưa có luật sư nào xem lại bảng này.

**Phần đệm** (hợp âm, tiết tấu) viết riêng trong [`arrangements.ts`](../../../apps/ohlalalune-lounge/src/playback/arrangements.ts). Không có lời: ca sĩ chỉ ngân nga.

## Thêm một bài nữa

1. Tìm năm công bố và tác giả, thêm một dòng vào bảng trên.
2. Thêm khóa vào `contracts/schemas/common/performance.schema.json` và `contracts/openapi.yaml`, rồi chạy `npm --prefix contracts/typescript run generate`.
3. Thêm nhịp vào `housetunes.go`, nốt nhạc vào `arrangements.ts`, tên vào `house.ts`. Thiếu chỗ nào thì trình kiểm kiểu hoặc test báo.

Bản hit hiện nay của Anh, Mỹ không thể vào đây dưới bất kỳ hình thức nào ngoài video chính thức trên YouTube.
