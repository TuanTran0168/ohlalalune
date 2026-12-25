# Khách giả lập trong phòng nhạc

> **Trạng thái:** Đang xây trên nhánh `feat/repo/company`.
> **Ngày viết:** 25/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (COM-1 tới COM-6), [Phòng nhạc 24/7](music-rooms-design.md), [Thống kê](statistics-design.md)

Ngồi một mình trong phòng trà thì buồn. Khách giả lập ngồi cùng, vỗ tay sau mỗi bài, đung đưa theo nhạc, nói vài câu và trả lời khi có người bắt chuyện.

## 1. Ý chính

1. **Không giả làm người.** Mỗi câu chat của khách giả lập có chữ "giả lập", và số người luôn được đếm riêng với số giả lập.
2. **Nhường chỗ cho người.** Chủ phòng chọn phòng nên có ít nhất bao nhiêu khách. Người thật vào thì khách giả lập về, chỉ một người ở lại để biết lúc nào phòng lại vắng.
3. **Không làm sai con số.** Khách giả lập không vào thống kê, không vào danh sách nghe, không làm chậm khung chat của người thật.
4. **Là khách thật về mặt kỹ thuật.** Họ nối WebSocket như trình duyệt, qua đúng các giới hạn đó. Realtime không có đường tắt riêng.
5. **Tắt sẵn, từng phòng một công tắc.** Chỉ có ở phòng nhạc 24/7. Đêm diễn có vé, bàn, bài xin thêm và cuống vé: chỗ đó chỉ dành cho người.

## 2. Ai làm gì

```mermaid
flowchart LR
  office["Trang quản lý<br/>phòng này: 20 khách"] --> database[("shows<br/>company_seats")]
  database --> host["Chủ tiệc<br/>trong Director giữ lease"]
  host -->|"20 kết nối WebSocket,<br/>thẻ vào cửa có dấu giả lập"| realtime["Realtime × N"]
  realtime -->|"nhịp phòng, chat"| host
  realtime --> people["Trình duyệt của khách"]
```

- **Director** giữ khách giả lập. Nó vốn ký thẻ vào cửa và biết phòng nào đang mở, nên không cần thêm service, thêm khóa hay thêm máy.
- **Mỗi phòng chỉ một Director giữ**, bằng đúng bảng `show_leases` mà người điều khiển đêm diễn dùng. Bản đó sập thì sau 10 giây bản khác mời lại.
- **Mỗi khách giả lập là một goroutine và một kết nối.** Một người nghe hộ cả nhóm, nên không có chuyện hai mươi người cùng trả lời.
- `COMPANY_ROOM_URLS` là địa chỉ các bản Realtime. Để trống thì cả tính năng tắt.

**Đã cân nhắc và không dùng:**

| Phương án | Vì sao không |
|---|---|
| Realtime tự cộng số khách và tự sinh chat | Đường nóng phải gánh thêm luật chỉ để cho vui, và mỗi bản sẽ tự bịa một kiểu |
| Service riêng | Phải mở thêm API nội bộ để xin thẻ vào cửa, và thêm một tiến trình trên cái máy miễn phí |
| Mô hình ngôn ngữ viết câu chat | Tốn tiền theo từng câu, có thể nói bậy, và đọc nội dung chat của khách |
| Trình duyệt tự vẽ thêm người | Mỗi người thấy một phòng khác nhau |

## 3. Dấu "giả lập" đi tới đâu

Chỉ thêm trường không bắt buộc, nên bản cũ và bản mới chạy cùng nhau được.

| Chỗ | Trường | Ai dùng |
|---|---|---|
| Thẻ vào cửa (đã ký) | `isCompanion` | Realtime. Không khách nào tự nhận hay tự bỏ được dấu này |
| Tin chat | `isCompanion` | Trình duyệt hiện chữ "giả lập", ẩn nút báo cáo; Director không đếm tin này |
| Nhịp phòng | `companionCount` | Trình duyệt ghi "4 khách, 20 giả lập", hai số tách nhau |
| Nhịp giữa các bản Realtime | `companionGestures` | Để phần của người được tính riêng |

Realtime tính **hai nhịp**: nhịp cả phòng để vẽ, và nhịp của riêng người để ghi khoảnh khắc. Thống kê và mọi quyết định của Director chỉ thấy nhịp thứ hai. Phòng chỉ có khách giả lập thì không có khoảnh khắc nào.

## 4. Họ làm gì

Mọi quyết định nằm ở `domain/company`, không đụng mạng và không đụng giờ thật, nên test được từng câu.

| Lúc | Việc |
|---|---|
| Mở đầu bài hát | Vài người đung đưa, có bài thì bật đèn; đôi khi một người nói về bài |
| Bài vừa dứt | Hơn nửa số khách vỗ tay vài giây, một hai người tặng hoa, có khi khen một câu |
| Có người mới vào | Một người chào |
| Có người nhắn tin | Một người trả lời sau 2 tới 5 giây: chào lại, nói tên bài đang hát, tạm biệt, hoặc cười theo |
| Phòng im lâu | Thỉnh thoảng một câu chuyện nhỏ |

- **Không có người thật thì không ai nói gì.** Chỉ vỗ tay cho ai nhìn từ trang đầu thấy phòng sống.
- Có ai vừa nói thì cả nhóm im ít nhất 12 giây, trừ lúc trả lời, để người thật luôn là người dẫn chuyện.
- Nhiều người thật đang nói với nhau thì khách giả lập gần như không chen vào.
- Câu chữ là mẫu có sẵn ở `internal/adapters/words`. Nội dung khách viết chỉ được đọc để chọn mẫu câu, không lưu, không ghi log.
- Mỗi giây chỉ một khách giả lập vào hoặc ra, không cả nhóm cùng một lúc.

## 5. Giới hạn

- Mỗi phòng nhiều nhất 60 khách giả lập, và có tối đa 20 phòng. Đo trên máy cá nhân: hai phòng, 40 người, Director và Realtime mỗi bản dùng dưới 4% một nhân CPU.
- Phòng mở từ tệp chương trình cũng mời được. Trang quản lý nay liệt kê cả những phòng đó, chỉ không đổi bài được.
- Realtime từ chối hay sập thì khách giả lập chờ lâu dần rồi thử lại, như trình duyệt. Một phòng lỗi không ảnh hưởng phòng khác.

## 6. Kiểm thử

- Domain Go: nhường chỗ, không nói khi không có người, giữ khoảng cách giữa hai câu, chọn câu trả lời.
- Realtime: khách giả lập có trong nhịp phòng, không có trong khoảnh khắc và danh sách nghe, hai bản cùng tính ra một kết quả.
- Trình duyệt: chữ "giả lập", số khách, không có nút báo cáo; công tắc trong trang quản lý ở cỡ điện thoại.
- Cả hệ thống: bật 6 khách, một người thật chào và được trả lời, thống kê vẫn chỉ đếm một người.
