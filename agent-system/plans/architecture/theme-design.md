# Theme của nhà

Yêu cầu: SCN-10 trong [PRD](../product/product-requirements.md). Đã làm đủ bốn theme.

## Ai cần, để làm gì

- **Quản lý** muốn căn nhà có một vẻ riêng cho một dịp dài hơn một ngày lễ: một tháng nhạc
  xưa, một đêm nhạc Trịnh, một tuần kỷ niệm. Hiện chỉ đổi được khung cảnh của từng phòng;
  trang ngoài, nút bấm và nét vẽ lúc nào cũng như nhau.
- **Khách** vào là biết ngay hôm nay nhà khác mọi hôm, mà không phải học lại chỗ nào để bấm.

## Theme khác gì khung cảnh và mùa

| | Trả lời câu hỏi | Ví dụ | Ai chọn |
|---|---|---|---|
| Khung cảnh | Đang ở đâu? | Hầm jazz, đồi thông | Chương trình của từng phòng |
| Mùa | Đang là dịp gì? | Tết, Trung thu | Lịch, quản lý chỉ bật tắt |
| Theme | Nhìn bằng chất liệu gì? | Sơn mài, khắc gỗ | Quản lý |

Ba thứ chồng lên nhau: vẽ nơi chốn, treo đồ của mùa, rồi cả hai được thể hiện bằng chất liệu
của theme. Nhờ vậy thêm một theme không phải vẽ lại mười ba khung cảnh.

## Các theme

| Khóa | Tên | Nét riêng |
|---|---|---|
| `lounge_night` | Đêm phòng trà | Mặc định, như hiện nay: ánh đèn ấm, sàn bóng, trăng sau ca sĩ |
| `lacquer` | Sơn mài | Nền đen nâu, sàn son cong, trăng dán vàng lá, áo ca sĩ khảm vỏ trứng |
| `old_print` | In xưa | Tím, cam, vàng như bìa đĩa cũ; chuyển màu bằng chấm in trên giấy |
| `woodcut` | Khắc gỗ | Xanh đậm, kem và một màu cam; nét đục trên trăng và áo, thớ gỗ trong mảng lớn |

Chủ nhà đã xem bản vẽ thử và vẫn thích vẻ hiện nay nhất, nên nó là mặc định; ba vẻ kia là
lựa chọn thêm.

## Quyết định

**1. Theme đổi vào đầu bài kế tiếp, cùng lúc với mọi người.** Đổi giữa bài làm khách giật
mình, và hai người ngồi cạnh nhau không được thấy hai căn phòng khác nhau. Khi quản lý chọn,
Director ghi theme mới kèm `startsAtMilliseconds` = bây giờ + 10 phút, đúng bằng khoảng thời gian
giữa hai lần trang đọc lại. Đến lúc đó trang nào cũng đã biết. Theme của một bài là theme mới
nhất bắt đầu trước khi bài đó bắt đầu. Cách tính này không cần Realtime báo, và người vào
muộn cũng ra cùng kết quả.

**2. Giữ lại lịch sử thay vì ghi đè.** Mỗi lần đổi là một dòng mới. Nhờ vậy nghe lại đêm cũ thấy
đúng vẻ của đêm đó, như mùa đã làm.

**3. Cả nhà một theme, từng phòng đổi riêng được.** Phòng nhạc Trịnh có thể là sơn mài trong khi cả
nhà vẫn như thường. Phòng không chọn thì theo nhà. Trang ngoài luôn theo nhà.

**4. Director giữ danh mục khóa, trang giữ cách vẽ.** Khóa nằm trong `contracts/`. Trang gặp khóa
chưa biết thì dùng mặc định, nên đưa backend lên trước trang cũng không hỏng.

**5. Mỗi theme một công tắc.** Theme đã tắt thì không chọn được nữa. Nơi nào đang dùng nó thì Director
ghi thêm một lần đổi: nhà trở về mặc định, phòng trở về theo nhà, cũng sau 10 phút như mọi lần đổi
khác. Đêm cũ không bị đổi theo. Không tắt được mặc định.

## Dữ liệu và API

| Thứ | Nội dung |
|---|---|
| Bảng `theme_changes` | `id`, `show_id` (trống là cả nhà), `theme_key` (trống là theo nhà), `starts_at`, `changed_by` |
| Bảng `theme_switches` | `theme_key`, `is_on` |
| `GET /api/v1/themes` | Các lần đổi của nhà và của từng phòng, từ một năm trước; giữ trong bộ nhớ một giây như mùa. Gộp một chỗ vì cả hai rất ngắn, và trang chỉ phải hỏi một lần |
| `GET /api/v1/staff/themes` | Theme nào đang bật, nhà và phòng đang dùng gì |
| `PUT /api/v1/staff/themes/current` | Đặt theme cho nhà hoặc cho một phòng |
| `PUT /api/v1/staff/themes/{themeKey}` | Bật tắt |

Quyền: `decorate_house`, cùng quyền với mùa. Mỗi lần đổi có một dòng nhật ký.

Dùng PostgreSQL vì dữ liệu ít, cần giữ lâu, và lần đổi phải nằm cùng giao dịch với dòng nhật
ký. Không đưa qua Kafka: không service nào khác cần biết.

## Vẽ

Mỗi theme một file trong `apps/ohlalalune-lounge/src/stage/themes`, cùng một hình dạng (`theme.ts`):

| Phần | Việc |
|---|---|
| `finishBackdrop`, `finishHanging`, `finishFront` | In lại lớp đứng yên bằng vài màu mực của chất liệu, kèm hạt: vàng lá, chấm in, nét đục |
| `moon`, `drawFloor`, `drawLamps`, `haze` | Trăng, sàn và ánh đèn của theme |
| `dress`, `singer`, `band` | Vải áo của ca sĩ, viền sáng và độ tối của nhạc công. Kiểu áo và màu áo vẫn theo đêm diễn |
| `toneOf` | Một màu đèn trông ra sao trên chất liệu này |
| `hasButtonsInLamplight` | Nút và thanh bấm lấy màu đèn của phòng, hay theme có màu riêng |

- **In lại thay vì vẽ lại.** `drawing/inks.ts` đọc độ sáng của ảnh đã vẽ xong, chia đều thành vài mức,
  rồi thay mỗi mức bằng một màu mực. Nhờ vậy theme không cần biết khung cảnh hay mùa nào, và khung cảnh
  mới tự có đủ bốn vẻ.
- **Chỉ chạy một lần mỗi khung cảnh,** lúc vẽ lớp đứng yên. Sơn mài tốn 114 đến 160 ms ở 1920×1080, lần đầu
  khoảng 270 ms. Phần chuyển động chỉ đổi màu và nét nên vẫn giữ 16,6 đến 16,7 ms mỗi khung hình;
  `make measure-room` đo mọi theme ở hai phòng nặng nhất.
- Hạt và vết lệch lấy số ngẫu nhiên từ seed cố định, để cả phòng thấy giống nhau.
- **Màu và phông của trang** là biến CSS trong `styles/colours.css`, chọn bằng `data-theme`. Chữ trên nền phải đạt
  độ tương phản 4,5:1 ở mọi theme; có test đọc bảng màu để kiểm tra.
- Theme không đổi vị trí của bất cứ nút nào, và không phủ gì lên khung video.

**Nút theo màu đèn.** Ở theme mặc định, nút, thanh bấm và các bảng trong phòng lấy `accentColor` của khung cảnh
(`components/room/lamplight.ts`): tím ở quán neon, xanh ở mái mưa. Chỉ đổi khi đổi khung cảnh, không đổi theo
từng nhịp đèn vì sẽ làm mỏi mắt. Màu đèn quá tối thì được làm sáng lên tới khi chữ nhỏ vẫn đọc được.

## Ở `/admin`

Mục **Theme**, cạnh **Theo mùa**: mỗi theme một ảnh vẽ bằng chính mã của sân khấu. **Xem thử** cho xem lớn ở bất kỳ
khung cảnh nào, **Dùng theme này** đặt cho cả nhà, và một công tắc cho phép chọn hay không. Bên dưới là danh sách phòng
đang mở, mỗi phòng chọn **Theo nhà** hoặc một theme riêng.

## Thêm một theme

1. Thêm khóa vào `contracts/themes.json`, `openapi.yaml` và `EveryKey` của Director.
2. Thêm một file trong `stage/themes` và ghi vào danh mục `index.ts`.
3. Thêm khối màu trong `styles/colours.css` và tên trong `text/house.ts`.

Test sẽ báo nếu khóa, tên hoặc cách vẽ không khớp nhau. Thiếu khối màu thì trang dùng màu mặc định.

## Không chọn

| Cách | Vì sao không |
|---|---|
| Khách tự chọn theme cho mình | Mỗi người thấy một căn phòng khác nhau, mất cảm giác ngồi chung |
| Nhét theme vào timeline | Phòng 24/7 giữ một timeline nhiều tháng; đổi theme sẽ phải sửa timeline đang phát |
| Một bộ lọc màu phủ lên canvas | Rẻ nhất, nhưng chỉ ra ảnh bị ám màu chứ không ra chất liệu, và tốn sức máy ở mỗi khung hình |
