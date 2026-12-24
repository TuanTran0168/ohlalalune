# Quầy vé, ví điểm và trang quản trị: thiết kế

> **Ngày viết:** 25/12/2026
> **Yêu cầu:** nhóm TIX và ADM trong [PRD](../product/product-requirements.md)
> **Nền chung:** [System Design](system-design.md). Tài liệu này chỉ nói phần thêm vào.

## 1. Tóm tắt

Khách dùng **điểm** (không phải tiền) để mua vé cho đêm diễn có bán vé. Người vận hành lên lịch đêm diễn, mở bán, phát phiếu điểm và hủy đêm diễn ở trang `/admin`.

Bốn quyết định chính:

1. **Ví điểm là một service riêng** (`wallet-service`, Go) với database riêng. Vé nằm ở Director, vì vé quyết định ai được vào phòng.
2. **Mua vé là một saga** do Director điều phối: giữ chỗ, trừ điểm ở Ví, xuất vé. Hỏng ở bước nào thì có bước bù của bước đó.
3. **Hai service chỉ nói chuyện qua Kafka**, dùng outbox và mã lệnh không trùng. Không có lời gọi HTTP nào giữa chúng.
4. **Trang quản trị nằm trong Lounge** ở `/admin`, không phải ứng dụng riêng. Mọi quyền do Director kiểm tra.

## 2. Vì sao tách Ví ra

System Design trước đây ghi: chưa dùng saga vì chỉ một service ghi database. Điều đó vẫn đúng cho mọi phần khác. Ví điểm được tách vì ba lý do cụ thể:

| Lý do | Nghĩa là gì |
|---|---|
| **Sổ cái cần luật chặt hơn** | Chỉ thêm, không sửa, không xóa; số dư không bao giờ âm. Không đoạn code nào khác được chạm vào bảng này |
| **Ví phục vụ nhiều nơi** | Hôm nay là vé và quà. Sau này có thể là tặng hoa trả điểm, hoặc cổng thanh toán thật. Người gọi đổi, sổ cái không đổi |
| **Hỏng riêng** | Ví sập thì đêm diễn vẫn chạy, khách có vé vẫn vào được; chỉ việc mua vé phải chờ |

**Cái giá, nói thẳng:** nếu để ví và vé chung một database thì mua vé chỉ là một giao dịch SQL, đơn giản hơn nhiều. Tách ra thì phải chấp nhận trạng thái "đang chờ trả điểm" và viết các bước bù. Với quy mô hôm nay, để chung cũng chạy tốt; tách là lựa chọn về ranh giới và để có một cổng thanh toán thay được, không phải vì tải.

**Không tách thêm service Vé:** cửa vào phòng phải biết khách có vé không. Nếu vé ở service khác, mỗi lượt vào phòng thêm một lần gọi mạng đúng lúc đông nhất.

## 3. Chỗ nào một giao dịch là đủ, chỗ nào cần saga

| Việc | Cách làm | Vì sao |
|---|---|---|
| Giữ chỗ, ghi đơn, ghi lệnh trừ điểm | Một giao dịch ở Director | Cùng một database |
| Trừ điểm, ghi sổ cái, ghi câu trả lời | Một giao dịch ở Ví | Cùng một database |
| Dùng phiếu điểm: trừ lượt dùng và ghi lệnh cộng | Một giao dịch ở Director | Cùng một database |
| Ghi thao tác quản trị và nhật ký | Một giao dịch ở Director | Không có thao tác nào thiếu nhật ký |
| **Mua vé** | **Saga** | Chỗ ngồi ở Director, điểm ở Ví |
| **Trả vé, hủy đêm diễn** | **Saga** | Vé ở Director, điểm phải trả về ở Ví |

## 4. Saga mua vé

Kiểu **orchestration**: đơn vé (`ticket_orders`) là nơi duy nhất ghi saga đang ở bước nào. Chọn kiểu này thay vì để các service tự phản ứng với nhau, vì mở một dòng ra là biết đơn đang chờ gì.

```mermaid
sequenceDiagram
  participant B as Trình duyệt
  participant D as Director
  participant K as Kafka
  participant W as Ví
  B->>D: PUT /ticket-orders/{mã đơn}
  Note over D: Một giao dịch: giữ 1 chỗ,<br/>đơn awaiting_payment, lệnh vào outbox
  D-->>B: 202, đơn đang chờ
  D->>K: wallet.command: charge
  K->>W: charge
  Note over W: Một giao dịch: đánh dấu lệnh đã làm,<br/>trừ điểm, ghi sổ, câu trả lời vào outbox
  W->>K: wallet.event: applied hoặc declined
  K->>D: câu trả lời
  Note over D: applied: xuất vé<br/>declined: nhả chỗ
  B->>D: GET /ticket-orders/{mã đơn}
  D-->>B: issued
```

### Trạng thái của đơn

```mermaid
stateDiagram-v2
  [*] --> awaiting_payment: giữ chỗ
  awaiting_payment --> issued: Ví đã trừ điểm
  awaiting_payment --> declined: không đủ điểm, nhả chỗ
  awaiting_payment --> expired: quá 2 phút hoặc Ví nhận lệnh quá muộn, nhả chỗ
  awaiting_payment --> withdrawn: đêm diễn bị hủy
  issued --> refunding: khách trả vé hoặc đêm diễn bị hủy, nhả chỗ
  expired --> refunding: Ví trả lời muộn là đã trừ
  withdrawn --> refunding: Ví trả lời muộn là đã trừ
  refunding --> refunded: Ví đã trả điểm
```

Mỗi đơn đang giữ hoặc đã có vé chiếm đúng một chỗ. Mọi trạng thái khác không chiếm chỗ nào.

### Hỏng ở đâu thì sao

| Tình huống | Điều xảy ra |
|---|---|
| Khách bấm mua hai lần | Cùng mã đơn do trình duyệt tạo: lần hai trả về đơn cũ. Khác mã đơn: `UNIQUE` cho phép mỗi khách một vé mỗi đêm |
| Mua, trả lời của Ví và hủy đêm cùng lúc | Ở mọi nơi, đơn được khóa trước, dòng đếm chỗ sau. Cùng một thứ tự nên không khóa chéo nhau |
| Giá đổi đúng lúc khách bấm mua | Trình duyệt gửi kèm giá khách đã thấy; khác giá thì từ chối, không trừ nhiều hơn |
| Nhiều người giành chỗ cuối | `UPDATE … WHERE held < capacity` khóa một dòng; `CHECK (held <= capacity)` là lớp chặn thứ hai. Không bán quá |
| Director sập sau khi giữ chỗ | Lệnh đã nằm trong outbox cùng giao dịch, bản khác gửi tiếp |
| Ví sập | Lệnh nằm chờ trong Kafka. Quá 2 phút thì đơn hết hạn và nhả chỗ. Lệnh trừ điểm mang theo hạn đó, nên khi sống lại Ví bỏ qua các lệnh đã quá hạn thay vì trừ rồi hoàn; đơn mua lại của khách không bị thiếu điểm oan |
| Ví trừ điểm rồi, nhưng đơn đã hết hạn | Câu trả lời tới muộn; Director thấy đơn đã đóng nên gửi lệnh hoàn. Xảy ra khi Ví trừ ngay trước hạn. **Đây là bước bù quan trọng nhất** |
| Một lệnh tới Ví hai lần | Bảng `processed_commands` nhớ câu trả lời cũ và gửi lại y nguyên, không trừ lần hai |
| Một câu trả lời tới Director hai lần | Chuyển trạng thái chỉ chạy từ trạng thái trước đó; lần hai không làm gì |
| Lệnh hoàn không thấy trả lời | Bộ quét gửi lại sau 5 phút, với cùng mã lệnh |
| Tin hỏng không đọc được | Chuyển sang dead-letter, giữ 30 ngày, không chặn tin sau |

**Điều luôn đúng, và có test kiểm tra:** khi mọi đơn đã yên, tổng điểm bị trừ trừ đi tổng điểm hoàn bằng tổng giá các vé đang có hiệu lực; số chỗ đã giữ bằng số vé; số dư mỗi ví bằng tổng các dòng sổ cái.

### Hủy đêm diễn có nhiều vé

Hủy show chỉ đổi show và đóng bán, trong một giao dịch ngắn. Việc hoàn điểm do **bộ quét** làm sau đó: mỗi lượt 200 đơn, mỗi đơn một giao dịch rất ngắn. Không gộp cả lượt vào một giao dịch, vì dòng đếm chỗ của đêm diễn là dòng mà mọi người đang mua đều cần. Hai bản Director cùng quét thì bản đến sau thấy đơn đã chuyển và bỏ qua. Sập giữa chừng thì làm tiếp phần còn lại. Hủy bằng dòng lệnh cũng được hoàn, vì bộ quét chỉ nhìn trạng thái của show.

## 5. Tin nhắn

| Topic | Khóa | Giữ | Ghi | Đọc |
|---|---|---|---|---|
| `ohlalalune.wallet.command.v1` | `guestId` | 7 ngày | Director | Ví, nhóm `wallet-commands` |
| `ohlalalune.wallet.event.v1` | `guestId` | 7 ngày | Ví | Director, nhóm `director-wallet-events` |
| `ohlalalune.wallet.dead-letter.v1` | như tin gốc | 30 ngày | Cả hai | Người vận hành |

Khóa là khách nên mọi lệnh của một khách được làm đúng thứ tự: phiếu điểm cộng trước thì lệnh mua sau đó thấy đủ điểm.

Ba loại lệnh:

| `kind` | Việc | Bị từ chối khi |
|---|---|---|
| `charge` | Trừ điểm | Không đủ điểm, hoặc tới sau `expiresAtMilliseconds` |
| `refund` | Trả lại một lần trừ, tìm bằng `referenceId` | Lần trừ đó không có, đã được trả, hoặc khác số điểm |
| `gift` | Cộng điểm | Vượt số dư tối đa |

Lệnh hoàn không được tin mù quáng: Ví tự kiểm tra có lần trừ tương ứng. Director viết sai cũng không tạo ra điểm từ hư không.

Câu trả lời mang theo số dư mới và số bản của ví. Director giữ một bản sao số dư để hiện cho khách, nên trang mua vé không phải gọi sang Ví. Bản sao có thể trễ nửa giây; nó chỉ để xem, còn quyết định đủ điểm hay không luôn do Ví.

## 6. Dữ liệu

### Director, thêm vào

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `ticket_sales` | `show_id`, `price_points`, `capacity`, `held`, `is_open` | `CHECK (held BETWEEN 0 AND capacity)` |
| `ticket_orders` | `id`, `show_id`, `guest_id`, `price_points`, `status`, `admitted_at`, `changed_at` | `UNIQUE (show_id, guest_id)` khi đang chờ hoặc đã có vé |
| `wallet_balances` | `guest_id`, `balance`, `revision` | Bản sao, chỉ nhận bản mới hơn |
| `point_vouchers` | `code`, `points`, `maximum_uses`, `used`, `expires_at` | `CHECK (used <= maximum_uses)` |
| `point_gifts` | `guest_id`, `source` | PK cả hai: mỗi nguồn quà một lần |
| `staff_accounts` | `username`, `password_hash`, `role`, `is_active` | `UNIQUE (username)` |
| `staff_sessions` | `token_hash`, `staff_id`, `expires_at` | |
| `staff_actions` | `staff_id`, `action`, `subject`, `details`, `created_at` | Chỉ thêm |

### Ví, database riêng `ohlalalune_wallet`

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `wallets` | `guest_id`, `balance`, `revision` | `CHECK (balance >= 0)` |
| `ledger_entries` | `command_id`, `guest_id`, `kind`, `points`, `balance_after`, `reference_id` | `UNIQUE (command_id)`; trigger chặn sửa và xóa |
| `processed_commands` | `command_id`, `outcome` | PK `command_id` |
| `outbox_messages` | như Director | |

Ở máy cá nhân, hai database nằm chung một máy chủ Postgres và có hai tài khoản riêng. Tài khoản của Ví không mở được database của Director. Chiều ngược lại chỉ đúng khi triển khai thật: ở máy cá nhân, tài khoản của Director cũng là tài khoản quản trị của máy chủ Postgres.

## 7. Cửa vào phòng

- Đêm diễn **có dòng `ticket_sales`** thì cần vé để: lấy thẻ vào cửa, đọc nội dung sân khấu, mở bàn, xin bài. Thiếu vé nhận mã `ticket_required`.
- Lần vào đầu tiên **xé vé** (`admitted_at`). Vé đã xé không trả được, vì thẻ vào cửa không thu hồi được. Đêm diễn bị hủy thì vé đã xé vẫn được hoàn.
- Trả vé được tới giờ diễn, nếu chưa xé. Ghế ở bàn và giấy xin bài được trả lại trong cùng giao dịch, và voice của bàn cũng kiểm tra vé.
- **Chưa tới giờ mở cửa thì không ai lấy được thẻ vào cửa.** Nhờ vậy một đêm đang miễn phí có thể chuyển sang bán vé, miễn là trước giờ mở cửa ít nhất một phút. Sau đó thì từ chối (`sale_too_late`), vì có thể đã có người vào không cần vé.
- Khách mua vé thì phiên của họ được gia hạn, và khách có đơn trong 12 tháng gần nhất không bị xóa.
- Đóng bán không ảnh hưởng vé đã xuất.

**Đêm diễn có video YouTube thì không được bán vé.** Quy định của YouTube không cho bắt làm gì ngoài bấm phát để xem. Điểm không phải tiền, nhưng vé vẫn là một cánh cửa đặt trước video. Director từ chối mở bán các đêm này; đêm bán vé dùng nhạc và video tự có quyền. Phòng mở suốt cũng không bán vé, vì luôn phải có một nơi vào thẳng được.

## 8. Điểm đến từ đâu

| Nguồn | Số điểm | Chống lạm dụng |
|---|---|---|
| Quà chào mừng | 100, một lần mỗi khách | Giới hạn 120 khách mới mỗi phút mỗi địa chỉ mạng (đã có) |
| Phiếu điểm | Do quản trị đặt | Số lượt dùng, hạn dùng, mỗi khách một lần, 10 lần thử mỗi phút |

Khách ẩn danh xóa cookie là thành khách mới và nhận quà lại. Chấp nhận: điểm không đổi được ra tiền, và số vé có hạn vẫn được giữ đúng. **Không dùng thiết kế này cho tiền thật** khi chưa có tài khoản khách.

Vì khách ẩn danh, quản trị không có cách nào "cộng điểm cho anh A". Phiếu điểm giải quyết việc đó: đưa mã cho đúng người.

## 9. Quản trị

### Vì sao nằm trong Lounge

| | Trong Lounge, `/admin` | Ứng dụng riêng |
|---|---|---|
| Phải thêm | Vài trang | Một app, một image, một job CI, một bộ giao diện |
| Khách tải thêm gì không? | Không, Next.js chia theo trang | Không |
| An toàn hơn không? | Như nhau: quyền do Director kiểm tra | Có thể chặn riêng ở mạng nội bộ |

Chọn trong Lounge. Muốn chặn mạng thì proxy chặn hai đường `/admin` và `/api/v1/staff`. Tách ra khi trang quản trị có người dùng và nhịp phát hành riêng.

### Đăng nhập

- Tài khoản do `stage-manager create-staff` tạo trên máy chủ. Không có trang đăng ký. Mật khẩu do chương trình sinh và chỉ hiện một lần.
- Mật khẩu lưu bằng Argon2id. Sai tên hay sai mật khẩu đều trả một câu, và tốn thời gian như nhau.
- Cookie riêng, `HttpOnly`, `Secure`, `SameSite=Strict`, hết hạn sau 12 giờ. Database chỉ giữ hash.
- Tối đa 5 lần thử mỗi phút cho mỗi tài khoản và 20 lần cho mỗi địa chỉ mạng. Redis hỏng thì **từ chối** đăng nhập, khác với các giới hạn dành cho khách.

### Vai trò

| Quyền | `manager` | `usher` |
|---|---|---|
| Xem đêm diễn, số vé, nhật ký | ✓ | ✓ |
| Lên lịch đêm diễn, mở bán, đổi giá và số vé | ✓ | |
| Hủy đêm diễn | ✓ | |
| Tạo phiếu điểm | ✓ | |

Mỗi đường API nêu quyền nó cần ngay trong bảng đường đi, nên không thể thêm một đường mà quên kiểm tra. Giao diện ẩn nút không được phép, nhưng đó chỉ là cho dễ nhìn.

Nhật ký chỉ ghi ba ký tự cuối của phiếu điểm: ai xem được nhật ký cũng không dùng được phiếu.

### Lên lịch đêm diễn

Quản trị chọn một **chương trình có sẵn** trong thư mục `programmes/` rồi đặt giờ. Soạn chương trình ngay trên web chưa làm: file YAML đi qua review và được kiểm tra trong CI, an toàn hơn một biểu mẫu dài.

## 10. API thêm vào

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| `GET` | `/api/v1/wallet` | Số dư và đã nhận quà chào mừng chưa |
| `POST` | `/api/v1/wallet/welcome-gift` | Nhận quà chào mừng |
| `POST` | `/api/v1/wallet/voucher-redemptions` | Dùng một phiếu điểm |
| `GET` | `/api/v1/shows/{showId}` | Một đêm diễn như trên lịch, kể cả giá vé |
| `GET` | `/api/v1/shows/{showId}/ticket-sale` | Giá, số vé còn, đơn của khách |
| `PUT` | `/api/v1/ticket-orders/{orderId}` | Mua vé |
| `GET` | `/api/v1/ticket-orders/{orderId}` | Đơn đang ở bước nào |
| `DELETE` | `/api/v1/ticket-orders/{orderId}` | Trả vé |
| `POST`, `GET`, `DELETE` | `/api/v1/staff/session` | Đăng nhập, xem mình là ai, đăng xuất |
| `GET`, `POST` | `/api/v1/staff/shows` | Danh sách, lên lịch |
| `PUT` | `/api/v1/staff/shows/{showId}/ticket-sale` | Mở bán, đổi giá, đóng bán |
| `POST` | `/api/v1/staff/shows/{showId}/cancellation` | Hủy đêm diễn |
| `GET` | `/api/v1/staff/programmes` | Các chương trình có sẵn |
| `GET`, `POST` | `/api/v1/staff/vouchers` | Phiếu điểm |
| `GET` | `/api/v1/staff/actions` | Nhật ký |

Mua vé trả `202` và trình duyệt hỏi lại mỗi nửa giây. Không dùng WebSocket cho việc này: người mua chưa vào phòng nên chưa có kết nối, và một đơn xong trong khoảng một giây.

## 11. Tải và quy mô

- **Điểm nóng là dòng `ticket_sales` của một đêm:** mọi đơn của cùng đêm xếp hàng qua một dòng. Giao dịch giữ chỗ rất ngắn nên hàng đi nhanh, và con số thật phải đo. Khi cần hơn: chia số vé thành nhiều dòng (quầy 1, quầy 2…), mỗi đơn chọn một dòng.
- **Hết vé thì trả lời rẻ:** đọc `held < capacity` trước khi mở giao dịch, nên người đến sau không xếp hàng vào khóa.
- **Ví chia theo khách** qua 12 partition: thêm bản Ví là thêm sức, vì hai khách không bao giờ khóa nhau.
- **Kafka làm bộ giảm xóc:** đợt mua dồn thành hàng chờ, không thành lỗi.

## 12. Dùng chung code

Outbox, relay và bên gửi Kafka giờ có hai người dùng thật (Director và Ví), nên chuyển từ Director sang `shared/go`: `outbox`, `broker`, `database`. Chúng không chứa luật nghiệp vụ. Trước đây chỉ một nơi dùng nên để trong Director là đúng.

## 13. Kiểm thử

| Loại | Kiểm tra gì |
|---|---|
| Hàm thuần | Máy trạng thái của đơn, luật của sổ cái, quyền theo vai trò |
| Postgres thật | 200 người giành 20 vé: đúng 20 đơn; trừ điểm song song không âm; sổ cái không sửa được |
| Lệnh lặp | Cùng lệnh 10 lần chỉ trừ một lần, trả lời giống nhau |
| Saga với các bản hỏng | Ví trả lời muộn sau khi đơn hết hạn: có hoàn điểm; câu trả lời lặp: không đổi gì |
| Cả stack | Quản trị đăng nhập, lên lịch, mở bán; khách nhận quà, mua, vào phòng; hủy đêm và điểm trở về |

## 14. Chưa làm

| Việc | Khi nào |
|---|---|
| Tài khoản khách, chuyển ví giữa hai máy | Trước khi điểm có giá trị thật |
| Thưởng điểm khi nghe hết bài | Khi quà chào mừng không đủ |
| Chọn chỗ ngồi khi mua vé | Khi khách hỏi; bàn vẫn chọn sau khi vào |
| Xác thực hai bước cho quản trị | Trước khi mở công khai |
| Soạn chương trình trên web | Khi có người vận hành không dùng được file |

## 15. Khi chuyển sang tiền thật

Hôm nay chỉ dùng điểm. Hướng đã chọn cho sau này là **trả tiền thẳng cho từng vé**, cổng thanh toán nằm sau service Ví. Chưa có dòng code nào cho phần này.

| Phần | Hôm nay | Khi dùng tiền thật |
|---|---|---|
| Director: giữ chỗ, saga, xuất vé, bước bù | Hỏi Ví "trừ điểm cho đơn này" | Hỏi y như vậy. Không biết tiền đi qua cổng nào |
| Ví | Trừ trong sổ cái, trả lời ngay | Mở một giao dịch ở cổng, trả lời khi cổng báo đã nhận tiền |
| Sổ cái, chống làm hai lần, outbox | Mã lệnh | Giữ nguyên, thêm mã giao dịch của cổng |

Những chỗ **sẽ phải đổi**, để không ai nghĩ là chỉ cần cắm vào:

1. **Thời gian chờ.** Hai phút đủ cho sổ cái, không đủ cho khách mở ứng dụng ngân hàng. Chỗ phải được giữ lâu hơn, và khách cần thấy đồng hồ đếm ngược.
2. **Câu trả lời mới:** "khách cần trả ở địa chỉ này", nằm giữa lệnh và kết quả. Đây là phiên bản mới của contract.
3. **Số tiền và loại tiền** thay cho số điểm. Tiền là số nguyên theo đơn vị nhỏ nhất.
4. **Cổng gọi ngược lại:** kiểm chữ ký, có thể đến hai lần, đến trễ, hoặc không đến. Phải tự hỏi lại cổng và đối soát mỗi ngày.
5. **Hoàn tiền** chậm hơn nhiều và có thể bị từ chối, nên cần chỗ cho người xử lý tay.

**Không bán điểm lấy tiền.** Điểm mua bằng tiền rồi giữ trong ví dễ bị coi là ví điện tử, loại dịch vụ thường cần giấy phép riêng. Phải hỏi người am hiểu luật trước khi đi hướng đó. Điểm tặng và phiếu điểm vẫn tồn tại song song.
