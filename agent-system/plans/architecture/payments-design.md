# Trả tiền thẻ cho vé: thiết kế

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** nhóm PAY trong [PRD](../product/product-requirements.md)
> **Nền chung:** [Quầy vé và ví điểm](box-office-design.md). Tài liệu này chỉ nói phần thêm vào.

## 1. Tóm tắt

Điểm vẫn là cách trả chính. Đêm diễn có thể có thêm **giá thẻ**, tính bằng đồng, đi qua **Stripe ở chế độ thử**. Không có đồng tiền thật nào di chuyển, nhưng mọi thứ được làm như tiền thật.

| Quyết định | Vì sao |
|---|---|
| Vẫn là **một saga** do Director điều phối | Giữ chỗ, xuất vé, trả vé không khác gì khi trả bằng điểm |
| Cách trả là **một chiến lược** ở Director (`Cashier`): điểm hoặc thẻ | Có hai cách thật, và saga không cần biết đang dùng cách nào |
| Phần nói chuyện với cổng nằm trong **service Ví** | Mã khóa của cổng chỉ ở một service, và service đó không có đường nào cho khách |
| Cổng là **một port**, Stripe là adapter | Muốn thu tiền thật ở Việt Nam rất có thể phải đổi sang cổng khác |
| **Tin báo của cổng chỉ là chuông cửa** | Sự thật luôn được hỏi lại từ cổng. Tin đến hai lần, sai thứ tự hay không đến đều đi chung một đường |
| Khi thử, dùng một **Stripe giả nói đúng giao thức** | Adapter thật được chạy trong mọi bài thử, kể cả chữ ký |
| **Không bán điểm lấy tiền** | Xem mục 9 |

## 2. Saga

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant D as Director
  participant W as Ví
  participant G as Stripe
  B->>D: Mua vé, trả thẻ
  Note over D: Một giao dịch: giữ chỗ,<br/>đơn, lệnh "open" vào outbox
  D->>W: open (Kafka)
  Note over W: Ghi lại, chưa gọi ai
  W->>G: Mở trang trả tiền
  W->>D: open, kèm địa chỉ (Kafka)
  D-->>B: Địa chỉ trang trả tiền
  B->>G: Khách trả tiền
  G-->>W: Tin báo, có chữ ký
  W->>G: Hỏi lại: đã trả chưa?
  W->>D: paid (Kafka)
  Note over D: Xuất vé
```

Không giao dịch database nào mở trong lúc chờ cổng. Ghi ý định trước, gọi cổng sau, rồi ghi kết quả: sập ở giữa thì bản khác làm lại với cùng mã chống trùng.

## 3. Trạng thái của một lần trả tiền

```mermaid
stateDiagram-v2
  [*] --> requested: open
  requested --> open: cổng đã mở trang
  requested --> closed: hủy, quá hạn, hoặc cổng từ chối
  open --> paid: cổng nói đã trả
  open --> closing: Director hủy
  open --> closed: quá hạn, cổng đã khóa trang
  closing --> closed: cổng đã khóa trang
  closing --> paid: khách trả ngay trước khi khóa
  closed --> paid: cổng nói đã trả
  paid --> refunding: Director trả lại
  refunding --> refunded: cổng đã hoàn, vẫn theo dõi 35 ngày
  refunding --> refund_failed: cổng không hoàn được
  refunded --> refund_failed: ngân hàng trả về sau đó
```

**Khác điểm ở một chỗ quan trọng:** với điểm, Ví tự quyết là quá hạn. Với thẻ thì không: chỉ cổng mới biết khách có vừa bấm trả hay không. Vì vậy Ví chỉ báo "chưa trả" **sau khi cổng đã khóa trang**.

## 4. Thời gian

| Mốc | Bao lâu | Vì sao |
|---|---|---|
| Khách được giữ chỗ | 10 phút | Đủ để tìm thẻ và nhập mã ngân hàng |
| Director tự bỏ cuộc | 12 phút | Ví và cổng cần thời gian khóa trang. Chỉ dùng tới khi Ví sập |
| Trang của Stripe tự hết hạn | 45 phút | Stripe không cho dưới 30 phút. Chỉ là lưới cuối |
| Hỏi lại cổng khi trang đang mở | Mỗi 20 giây | Tin báo có thể không bao giờ đến |
| Một lần gọi cổng | Tối đa 10 giây | |
| Gọi hỏng | Chờ gấp đôi mỗi lần, tối đa 5 phút, có ngẫu nhiên | Cổng vừa sống lại không bị dồn |

## 5. Hỏng ở đâu thì sao

| Tình huống | Điều xảy ra |
|---|---|
| Tin báo đến hai lần, sai thứ tự | Mỗi tin chỉ làm Ví hỏi lại cổng sớm hơn. Hỏi thêm một lần không đổi gì |
| Tin báo không đến | Ví vẫn hỏi lại mỗi 20 giây |
| Tin báo đến đúng lúc Ví đang hỏi | Tin để lại một dấu; hỏi xong thấy dấu thì hỏi lại ngay |
| Tin báo giả | Sai chữ ký hoặc cũ hơn 5 phút thì bị từ chối. Kể cả lọt qua, tin giả không tạo ra được "đã trả" |
| Ví sập sau khi mở trang, trước khi ghi lại | Lần sau gọi với cùng mã chống trùng, Stripe trả lại đúng trang cũ. Không có hai trang cho một đơn |
| Stripe giữ lại lỗi 500 và lặp lại nó cho mã đó | Trang không bao giờ mở, đơn hết hạn, chỗ được nhả. Khách chưa thấy trang nào nên không thể trả |
| Khách bấm trả đúng lúc hết hạn | Khóa trang thất bại, Ví hỏi lại và thấy đã trả. Vé được xuất nếu đơn còn, hoàn tiền nếu không |
| Director đã nhả chỗ, tiền vẫn vào | Đơn nhận "paid" muộn và gửi lệnh hoàn. Cùng bước bù với điểm |
| Hoàn tiền hai lần | Trước khi tạo, Ví hỏi cổng đã có lần hoàn nào chưa. Cổng cũng không cho hoàn quá số đã trả |
| Ngân hàng từ chối sau khi cổng đã báo hoàn xong | Có thể tới 30 ngày sau. Ví tự hỏi lại, lúc đầu dày, về sau mỗi ngày một lần, đủ 35 ngày |
| Cổng giữ lệnh hoàn nhiều ngày | Khách thấy "đang hoàn" và vẫn mua được vé mới |
| Mua lúc đêm diễn sắp hết | Không bán nữa khi thời gian chờ tiền dài hơn phần còn lại của đêm |
| Một proxy trả lỗi 404 thay cho cổng | Không có lời của Stripe thì coi là trục trặc tạm thời, thử lại sau |
| Cổng không hoàn được | Đơn sang `refund_failed`, hiện ở trang quản trị. Người quản lý trả tay rồi đánh dấu; việc đó vào nhật ký |
| Cổng sập cả buổi | Đơn mới hết hạn và nhả chỗ. Vé đã có vẫn vào được. Lệnh hoàn nằm chờ |
| Hai bản Ví cùng làm một việc | Mỗi việc được giữ 30 giây cho một bản (`SKIP LOCKED`). Nếu vẫn trùng thì mã chống trùng và trạng thái chặn lại |

## 6. Đối soát

Mỗi giờ, và khi gõ `payment-audit`, Ví xin cổng danh sách trang của hai ngày gần nhất rồi so:

| Lệch | Xử lý |
|---|---|
| Cổng nói đã trả, ở đây chưa | Hỏi lại ngay, tự lành |
| Cổng có, ở đây không biết | Báo lỗi, cần người xem |
| Khác số tiền | Báo lỗi, cần người xem |
| Ở đây ghi đã trả, cổng nói chưa | Báo lỗi, cần người xem |

Mỗi lần đổi trạng thái để lại một dòng trong `payment_trail`, chỉ thêm, không sửa.

## 7. Các lớp trong code

| Lớp | Có gì |
|---|---|
| `domain/payment` | Máy trạng thái và "việc tiếp theo là gì" (`Errand`). Không biết Stripe, không biết database |
| `application` | `TakePaymentCommand`, `Clerk` (làm các việc với cổng), `Reconciler`; port `Gateway` |
| `adapters/stripe` | HTTP tới Stripe, cửa nhận tin báo và kiểm chữ ký |
| `adapters/postgres`, `kafka` | Lưu trữ, tin nhắn |

Bên Director, `application/cashier.go` có hai cách trả: `pointCashier` và `cardCashier`. Saga gọi `Charge`, `StopCharge`, `PayBack` mà không biết đang dùng cách nào. Thời gian chờ của từng cách nằm trong một bảng ở `domain/ticketing/method.go`.

Mỗi mẫu thiết kế ở đây chặn một lỗi cụ thể:

| Mẫu | Lỗi nó chặn |
|---|---|
| Saga, có bước bù | Tiền ở cổng, chỗ ở Director: không giao dịch nào bao được cả hai |
| Outbox | Có đơn mà không có lệnh, hoặc ngược lại |
| Strategy (`Cashier`) | `if` theo cách trả nằm rải khắp saga |
| Port và adapter (`Gateway`) | Đổi cổng mà phải sửa luật |
| Máy trạng thái là hàm thuần | Tin lặp và tin muộn làm sai trạng thái |
| Lease với `SKIP LOCKED` | Hai bản cùng gọi cổng cho một việc |

## 8. Bảo mật

- Trang nhập thẻ là của Stripe. Số thẻ không bao giờ đi qua máy của dự án.
- Khóa Stripe chỉ có trong service Ví, đọc từ file không commit. **Khóa thật (`sk_live_`) bị từ chối ngay khi khởi động.**
- Gửi sang Stripe: mã đơn, tên đêm diễn, số tiền. Không gửi tên khách hay mã khách.
- Cửa nhận tin báo: tối đa 64 KB, so chữ ký với thời gian không đổi, không ghi nội dung vào log.

## 9. Trước khi thu tiền thật

1. **Tài khoản khách.** Khách ẩn danh xóa cookie là mất vé.
2. **Cổng dùng được ở Việt Nam.** Phải kiểm tra lại Stripe có nhận người bán ở Việt Nam không; nếu không thì viết adapter cho cổng trong nước.
3. **Hóa đơn, thuế, điều khoản hoàn tiền**, và người am hiểu luật xem qua.
4. **Tranh chấp với ngân hàng** (chargeback): chưa làm gì cho việc này.

**Không bán điểm lấy tiền.** Điểm mua bằng tiền rồi giữ trong ví dễ bị coi là ví điện tử, thường cần giấy phép riêng.

## 10. Thử với Stripe thật (chế độ thử)

1. Tạo tài khoản Stripe, bật chế độ thử, chép khóa `sk_test_…`.
2. Tạo file `.env.stripe` ở thư mục gốc. File này không được commit:

   ```txt
   STRIPE_API_URL=https://api.stripe.com
   STRIPE_SECRET_KEY=sk_test_…
   STRIPE_WEBHOOK_SECRET=
   ```
3. Chạy lại stack. Trả bằng thẻ `4242 4242 4242 4242`, ngày hết hạn bất kỳ trong tương lai.

Không cần tin báo: Ví tự hỏi lại mỗi 20 giây. Muốn nhận tin báo ngay thì cài Stripe CLI, chạy lệnh dưới và chép mã `whsec_…` nó in ra vào `STRIPE_WEBHOOK_SECRET`:

```sh
stripe listen --forward-to localhost:42300/api/v1/payment-notifications
```

**Chưa kiểm chứng:** tới hôm nay code mới chạy với Stripe giả, dựng theo tài liệu của Stripe. Chưa có khóa nào để chạy với Stripe thật.

## 11. Kiểm thử

| Loại | Kiểm tra gì |
|---|---|
| Hàm thuần | Mọi cặp trạng thái và tin; 2.000 lượt trộn ngẫu nhiên: tiền thu trừ tiền hoàn bằng vé đang có |
| Adapter Stripe | Chạy với máy chủ giả: đúng tham số, mã chống trùng, lỗi tạm và lỗi hẳn, chữ ký sai, tin cũ |
| Postgres thật | Hai bản cùng nhận việc; tin báo đến giữa lúc đang hỏi; lệnh lặp |
| Cả stack | Khách bỏ giữa chừng, thẻ bị từ chối, trả lại bằng thẻ khác, rồi đêm bị hủy và tiền hoàn lại |
| Diễn tập hỏng, `./run.sh chaos-payments` | Mất mọi tin báo; bỏ vé rồi vẫn trả; giết Ví lúc có đơn; hủy đêm khi cổng sập và giết Director; ngân hàng từ chối nhận lại tiền. Kết thúc phải đếm đúng chỗ và đối soát 0 lệch |

## 12. Nguồn

Đọc ngày 25/12/2026: [Checkout Session](https://docs.stripe.com/api/checkout/sessions/create), [hết hạn sớm](https://docs.stripe.com/api/checkout/sessions/expire), [xuất hàng sau khi trả](https://docs.stripe.com/checkout/fulfillment), [webhook](https://docs.stripe.com/webhooks), [chống trùng](https://docs.stripe.com/api/idempotent_requests), [hoàn tiền](https://docs.stripe.com/refunds), [tiền tệ](https://docs.stripe.com/currencies) (đồng không có đơn vị nhỏ hơn), [thẻ thử](https://docs.stripe.com/testing).
