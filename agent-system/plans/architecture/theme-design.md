# Theme của nhà

Yêu cầu: SCN-10 trong [PRD](../product/product-requirements.md). **Mới là thiết kế, chưa làm.**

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
| `lacquer` | Sơn mài | Nền đen và son, mảng vàng lá, hạt vỏ trứng; ánh đèn là vàng dát mỏng |
| `old_print` | In xưa | Ít màu, mỗi màu một lượt in hơi lệch, hạt mực trên giấy ngà |
| `woodcut` | Khắc gỗ | Mảng phẳng, nét đen dày, thớ gỗ lộ trong mảng lớn |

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

Mỗi theme một file trong `apps/ohlalalune-lounge/src/stage/themes`, cùng một hình dạng:

| Phần | Việc |
|---|---|
| `inks` | Đổi một màu của khung cảnh thành màu của chất liệu |
| `finish` | Phủ chất liệu lên lớp đứng yên: vàng lá, hạt mực, thớ gỗ |
| `outline` | Có nét viền quanh người và đồ vật không, dày bao nhiêu |
| `light` | Đèn sân khấu là quầng sáng mềm, hay mảng màu có cạnh |
| `interface` | Màu, phông tiêu đề và độ bo góc của nút, thẻ, thanh bấm |

- `finish` chỉ chạy một lần mỗi khung cảnh, lúc vẽ lớp đứng yên. Phần chuyển động chỉ đổi màu
  và nét, nên vẫn giữ 60 hình mỗi giây. Bài đo `make measure-room` chạy cho cả bốn theme.
- Hạt và vết lệch lấy số ngẫu nhiên từ seed của đêm diễn, để cả phòng thấy giống nhau.
- Chữ trên nền phải đạt độ tương phản 4,5:1 ở mọi theme; có test đọc bảng màu để kiểm tra.
- Theme không đổi vị trí của bất cứ nút nào, và không phủ gì lên khung video.

## Ở `/admin`

Thẻ **Vẻ của nhà**, cạnh **Theo mùa**: bốn ảnh nhỏ vẽ bằng chính mã của sân khấu, bấm để xem thử lớn,
rồi **Dùng cho cả nhà**. Dưới nút ghi rõ giờ bắt đầu. Trong phần sửa phòng có ô chọn
**Theo nhà** hoặc một theme riêng.

## Thứ tự làm

1. Contract, Director, trang quản lý, với một mình theme mặc định.
2. Tách màu của giao diện và của nét vẽ ra `themes/loungeNight.ts`. Ảnh trước và sau phải giống nhau.
3. Sơn mài, in xưa, khắc gỗ; mỗi theme một pull request, kèm ảnh điện thoại và số đo.

## Không chọn

| Cách | Vì sao không |
|---|---|
| Khách tự chọn theme cho mình | Mỗi người thấy một căn phòng khác nhau, mất cảm giác ngồi chung |
| Nhét theme vào timeline | Phòng 24/7 giữ một timeline nhiều tháng; đổi theme sẽ phải sửa timeline đang phát |
| Một bộ lọc màu phủ lên canvas | Rẻ nhất, nhưng chỉ ra ảnh bị ám màu chứ không ra chất liệu, và tốn sức máy ở mỗi khung hình |
