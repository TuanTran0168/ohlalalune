# Khách giả lập trong phòng nhạc

> **Trạng thái:** Đã vào `main` (PR 25, và PR 26 cho mục 5). Đối đáp (mục 6) đang xây trên nhánh `feat/be/company-exchanges`.
> **Ngày viết:** 25/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (COM-1 tới COM-9), [Phòng nhạc 24/7](music-rooms-design.md), [Thống kê](statistics-design.md)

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
| Có người nhắn tin | Một người trả lời sau 2 tới 5 giây: chào lại, nói tên bài đang hát, đồng tình khi được khen bài hay, an ủi người buồn hay nhớ nhà, tạm biệt, cười theo |
| Có người hỏi "có phải người thật không" | Nói thẳng mình là khách giả lập |
| Phòng im lâu | Thỉnh thoảng một câu chuyện nhỏ |

- **Không có người thật thì không ai nói gì.** Chỉ vỗ tay cho ai nhìn từ trang đầu thấy phòng sống.
- Có ai vừa nói thì cả nhóm im ít nhất 12 giây, trừ lúc trả lời, để người thật luôn là người dẫn chuyện.
- Nhiều người thật đang nói với nhau thì khách giả lập gần như không chen vào.
- Câu chữ là mẫu có sẵn ở `internal/adapters/words`. Nội dung khách viết chỉ được đọc để chọn mẫu câu, không lưu, không ghi log.
- Mỗi giây chỉ một khách giả lập vào hoặc ra, không cả nhóm cùng một lúc.

## 5. Tính cách

Hai mươi người nói cùng một giọng thì nghe ra máy ngay. Mỗi khách giả lập có ba thứ của riêng mình: tên, tính cách và một câu cửa miệng.

| Tính cách | Hay làm gì | Giọng |
|---|---|---|
| Ấm áp `warm` | Chào người mới, trả lời người chào | Ân cần, mời ngồi |
| Sôi nổi `lively` | Vỗ tay nhiều và lâu, khen khi hết bài, trả lời nhanh | Cảm thán, có biểu tượng |
| Ít nói `quiet` | Hiếm khi nói, trả lời chậm, đung đưa | Vài chữ |
| Mơ mộng `dreamy` | Bật đèn, tặng hoa | Có hình ảnh |
| Tai thính `keen_ear` | Nói tên bài, bàn về bài | Nhịp, đoạn chuyển, cách thu |
| Hay đùa `joker` | Cười theo, trêu nhẹ | Tự trêu mình là giả lập |
| Hoài cổ `nostalgic` | Đung đưa, tặng hoa | Xưng "tui", nhắc băng đĩa, radio |
| Hay hỏi `curious` | Phá im lặng bằng câu hỏi | Hỏi ý người nghe |

- **Tính cách là số, giọng là chữ.** `domain/company` giữ các con số: nói nhiều hay ít, thích chuyện gì, vỗ tay thế nào, nhanh hay chậm. `adapters/words` giữ câu chữ. Thêm một tính cách là thêm một dòng ở mỗi bên, không thêm nhánh `if`.
- **Chọn người nói trước, chọn câu sau.** Ai cũng có thể lên tiếng, người hợp chuyện thì dễ được chọn hơn. Không ai nói hai lần liền khi còn người khác.
- **Câu cửa miệng** chỉ nói khi phòng im lâu, và mỗi người chỉ nói một lần cho tới khi có người nghe mới vào phòng vắng.
- Tám khách đầu tiên có tám tính cách khác nhau, nên phòng ít khách vẫn nhiều giọng.
- Ai buồn thì không ai đùa, kể cả người hay đùa.
- Không ai kể về đời sống ngoài phòng, vì họ không có.

Test giữ các điều đó: mỗi tính cách có ít nhất ba câu cho mỗi chuyện, không câu nào trùng nhau, không câu nào quá dài với màn hình điện thoại.

## 6. Đối đáp với nhau

Khi phòng im lâu, thay vì một câu lẻ, thường là hai khách giả lập nói qua nói lại hai tới bốn câu và gọi tên nhau.

```mermaid
stateDiagram-v2
  [*] --> Im
  Im --> Đang_nói: im lâu, có đủ hai tính cách
  Đang_nói --> Đang_nói: 4 tới 8 giây sau, người kia đáp
  Đang_nói --> Im: hết đoạn
  Đang_nói --> Im: người thật lên tiếng, hoặc một trong hai ra về
```

- **Người thật lên tiếng thì đoạn đối đáp bỏ ngang.** Câu kế tiếp chỉ được quyết định khi tới lượt, không hẹn trước, nên không có câu nào lỡ bay ra sau lời của khách.
- Đoạn đối đáp viết theo tính cách, không theo tên: bất kỳ hai khách nào có đúng hai tính cách đó đều đóng được. Nhờ vậy cùng một đoạn, mỗi lần là hai người khác nhau.
- Mỗi đoạn chỉ kể một lần cho tới khi có người nghe mới vào phòng vắng. Kể hết thì quay về câu lẻ.
- Cặp tính cách nào cũng có ít nhất một đoạn, và ba khách đầu tiên đã đủ người để đối đáp.

**Không dùng:** cho khách giả lập đọc câu của nhau rồi tự trả lời. Câu mẫu trả lời câu mẫu dễ lạc đề, và hai bên có thể nói mãi không dừng.

## 7. Giới hạn

- Mỗi phòng nhiều nhất 60 khách giả lập, và có tối đa 20 phòng. Đo trên máy cá nhân: hai phòng, 40 người, Director và Realtime mỗi bản dùng dưới 4% một nhân CPU.
- Phòng mở từ tệp chương trình cũng mời được. Trang quản lý nay liệt kê cả những phòng đó, chỉ không đổi bài được.
- Realtime từ chối hay sập thì khách giả lập chờ lâu dần rồi thử lại, như trình duyệt. Một phòng lỗi không ảnh hưởng phòng khác.

## 8. Kiểm thử

- Domain Go: nhường chỗ, không nói khi không có người, giữ khoảng cách giữa hai câu, chọn câu trả lời, đối đáp đúng lượt và dừng khi người thật lên tiếng.
- Realtime: khách giả lập có trong nhịp phòng, không có trong khoảnh khắc và danh sách nghe, hai bản cùng tính ra một kết quả.
- Trình duyệt: chữ "giả lập", số khách, không có nút báo cáo; công tắc trong trang quản lý ở cỡ điện thoại.
- Cả hệ thống: bật 6 khách, một người thật chào và được trả lời, thống kê vẫn chỉ đếm một người.
