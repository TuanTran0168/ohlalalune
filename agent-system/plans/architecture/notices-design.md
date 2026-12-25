# Thông báo và thư

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** NOT-1 tới NOT-7 trong [PRD](../product/product-requirements.md)

## 1. Báo chuyện gì

| Loại tin | Khi nào | Báo cho ai | Trên trang | Qua thư |
|---|---|---|---|---|
| `ticket_issued` | Vé đã trả xong | Người mua | Bật | **Tắt** |
| `evening_reminder` | 2 giờ trước giờ mở màn | Người có vé, và người đã bấm "Nhắc tôi" ở đêm miễn phí | Bật | Bật |
| `evening_cancelled` | Đêm diễn bị hủy | Người có vé và người đã xin nhắc | Bật | Bật |
| `place_free` | Đêm hết vé có chỗ trống lại | Người đã bấm "Báo tôi khi có chỗ", ai xin trước báo trước | Bật | Bật |

Tám ô "Bật/Tắt" là tám **công tắc**, chủ phòng trà đổi trong `/admin` mà không phải khởi động lại. Bảng trên là giá trị ban đầu. Không nối hộp thư nào thì cả cột "Qua thư" nghỉ, phần còn lại vẫn chạy.

## 2. Vì sao không tách thành service riêng

Cổng thanh toán được tách vì nó giữ tiền và có khóa bí mật. Ở đây thì khác:

- Để biết phải báo ai, cần vé, lịch diễn, sổ xin chỗ: tất cả là dữ liệu của Director. Tách ra thì phải chép gần hết sang service mới qua Kafka.
- Thư gửi chậm hay máy chủ thư chết không được ảnh hưởng tới phòng nhạc. Điều đó cần **một hàng đợi và hạn thời gian**, không cần một service.

Hàng đợi là chính bảng `notices`. Khi lượng thư đủ lớn để cần máy riêng, chỉ việc chạy phần đưa thư (`Postman`) ở một tiến trình khác, cùng bảng đó.

## 3. Đường đi của một tin

```mermaid
flowchart LR
  subgraph Một giao dịch
    V[Vé đổi trạng thái] --> N[(notices)]
  end
  H[Herald, mỗi 30 giây] -->|nhắc giờ, chỗ trống, đêm hủy| N
  N -->|trên trang| T[Chuông và trang Thông báo]
  N -->|qua thư| P[Postman, mỗi 5 giây]
  P -->|SMTP, hạn 10 giây| M[Hộp thư]
```

- **Không báo hai lần.** Mỗi tin có khóa duy nhất (khách, loại, đêm, lần). Chạy lại bao nhiêu lần, trên bao nhiêu bản Director, vẫn một tin.
- **Không sót.** Tin về vé ghi cùng giao dịch với vé. Ba loại kia do Herald nhìn vào dữ liệu đang có mà suy ra, nên Director chết giữa chừng thì lần quét sau làm tiếp.
- **Thư gửi ít nhất một lần.** Director chết đúng lúc máy chủ thư vừa nhận thì thư có thể tới hai lần. `Message-ID` giống nhau nên nhiều hộp thư tự gộp.
- **Thư có hạn dùng.** Máy chủ thư hỏng thì thử lại, giãn dần từ 1 phút tới 1 giờ. Quá giờ mở màn thì thư nhắc không còn nghĩa và bị bỏ.
- **Chỗ trống báo từng đợt.** Có 1 chỗ thì báo 3 người đầu hàng. 10 phút sau chỗ vẫn còn thì báo 3 người kế. Báo cả hàng một lúc thì đa số bấm vào chỉ để thấy hết chỗ.

## 4. Địa chỉ thư

Khách không cần tài khoản, và vẫn không cần. Ai muốn nhận thư thì tự nhập địa chỉ ở trang Thông báo.

- **Phải chứng minh là hộp thư của mình.** Trang gửi một mã 6 số, có hạn 15 phút, sai 5 lần thì hỏng. Không có bước này thì ai cũng dùng được phòng trà để gửi thư rác cho người lạ. Đây là chỗ duy nhất không có công tắc.
- **Gõ mã, không bấm link.** Repo cấm đặt token trong URL, và mã gõ được cả khi mở thư trên máy khác.
- **Tắt thư lúc nào cũng được,** kể cả khi đã mất cookie: cuối mỗi thư có link `/notices/off#<mã>`. Phần sau dấu `#` không bao giờ được trình duyệt gửi lên máy chủ, nên không nằm trong log nào. Mã đó chỉ làm được một việc là tắt thư.
- **Tắt là xóa.** Địa chỉ bị xóa ngay, không chỉ đánh dấu.
- **Giờ trong thư theo múi giờ của khách.** Trình duyệt gửi múi giờ cùng địa chỉ. Khách ở xa mà đọc giờ Việt Nam thì lỡ buổi diễn.
- Địa chỉ không bao giờ vào log, Kafka hay trang quản lý.

**Chống lạm dụng:** mỗi khách 3 mã trong 10 phút, mỗi mạng 20 mã một giờ, mỗi địa chỉ nhận tối đa 3 mã một giờ. Redis hỏng thì từ chối, không cho qua.

## 5. Dữ liệu

| Bảng | Giữ gì |
|---|---|
| `notices` | Một tin cho một khách, có hiện trên trang không, thư đang ở đâu (`none`, `waiting`, `sent`, `given_up`). Xóa sau 60 ngày |
| `mailboxes` | Địa chỉ, múi giờ, đã xác nhận chưa, mã băm, mã tắt thư. Mất cùng khách |
| `show_wishes` | Khách nào xin nhắc, xin báo chỗ, đêm nào, đã báo chưa |
| `notice_switches` | Công tắc nào khác giá trị ban đầu |

## 6. Gửi thư bằng gì

| Lựa chọn | Miễn phí | Chọn |
|---|---|---|
| [Brevo](https://www.brevo.com/en/free-smtp-server/) | 300 thư mỗi ngày | **Gợi ý cho bản chạy thật** |
| [Resend](https://wpmailsmtp.com/resend-review/) | 100 thư mỗi ngày | Được, nhưng ít hơn |
| Tự dựng máy chủ thư | Miễn phí | Không: thư từ máy thuê mới rất dễ vào mục rác |

Code nói SMTP chuẩn, nên đổi nhà cung cấp chỉ là đổi `SMTP_URL`. Trên máy của mình, `SMTP_URL` trỏ vào [Mailpit](https://github.com/axllent/mailpit), một hộp thư thử: mọi thư nằm ở `http://localhost:42025`, **không thư nào ra ngoài**.

## 7. Trong code

| Phần | Việc |
|---|---|
| `domain/notice` | Loại tin, công tắc ban đầu, kiểm địa chỉ, luật của mã 6 số |
| `application.Herald` | Suy ra ai cần được nhắc |
| `application.Postman` | Lấy thư đang chờ, gửi, hẹn lần sau |
| `application.Mailboxes` | Thêm, xác nhận, xóa địa chỉ |
| Port `Mailer` | Gửi một lá thư. Bản thật là SMTP trong `adapters/mail`, cùng chỗ với lời thư tiếng Việt |

## 8. Đã nghĩ tới và chưa làm

| Ý | Vì sao để sau |
|---|---|
| Thông báo đẩy của trình duyệt (Web Push) | Hợp với điện thoại và không cần địa chỉ thư. Nhưng iPhone chỉ cho khi trang được thêm vào màn hình chính, cần làm phần đó trước |
| Giữ chỗ cho người được báo | Phải thêm một loại giữ chỗ nữa vào saga vé. Chờ xem có ai than là bấm vào thì đã hết không |
| Bản tin "tuần này có gì" | Đó là quảng cáo, không phải lời nhắc |
