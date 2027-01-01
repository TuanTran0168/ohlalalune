# Dọn dữ liệu cũ

Yêu cầu: OPS-5 và OPS-6 trong [PRD](../product/product-requirements.md). Cách dùng hằng ngày:
[README của gói](../../../shared/go/housekeeping/README.md).

## Ai cần, để làm gì

- **Người vận hành** muốn máy chạy nhiều tháng mà không đầy ổ, và đổi được "giữ bao lâu" mà không
  phải sửa code, dựng lại image hay khởi động lại.
- **Người viết code** thêm một bảng mới thì chỉ thêm vài dòng cấu hình để nó được dọn.
- **Khách** được hứa là thông tin bị xóa sau 12 tháng không quay lại.

## Trước đây

Director và Wallet tự dọn, nhưng thời hạn ghi cứng trong code, và thêm một bảng là thêm một câu
truy vấn, một port và một hằng số. Đo ngày 01/01/2027 trên máy cá nhân, sau hai tuần chạy thử:

| Nơi | Dung lượng | Ai dọn |
|---|---|---|
| PostgreSQL của Director | 49 MB, trong đó `show_events` 12 MB | `show_events` không ai dọn. Gần hết là bản sao nguyên chương trình mà không màn hình nào đọc |
| PostgreSQL của Wallet | 12 MB | Chỉ outbox |
| Kafka | 41 MB | Kafka tự dọn, nhưng chỉ bỏ cả đoạn log: phòng vắng thì tin "giữ 7 ngày" nằm tới 14 ngày |
| Log của container | 20 MB | Ở máy cá nhân không ai dọn, và không có trần |

Docker báo Kafka chiếm 5,3 GB. Đó là cỡ file index Kafka đặt chỗ sẵn, không phải dung lượng thật.

## Quyết định

**1. Luật nằm trong file YAML của từng service.** Mỗi service sở hữu database của mình, nên file
`housekeeping.yaml` cũng nằm cạnh nó. Worker nhìn file mỗi phút; lưu file là luật mới có hiệu lực.

**2. Lõi không biết database, Kafka hay dự án này.** Nó chỉ đọc file, hẹn giờ và gọi. Cách dọn là
plugin, tìm theo chữ sau `uses`:

```mermaid
flowchart LR
  file[housekeeping.yaml] --> core[shared/go/housekeeping]
  core --> postgres[postgres.delete_rows<br/>postgres.clear_columns]
  core --> kafka[kafka.delete_records]
  core --> files[files.delete]
  core --> director[director.free_abandoned_seats<br/>director.retire_empty_tables<br/>director.return_to_house_songs]
```

**3. Việc phải báo cho khách thì vẫn là use case.** Trả ghế bỏ trống hay cất bàn trống phải kèm một
tin cho cả phòng. Viết bằng một câu `DELETE` trong YAML thì database sạch mà mọi người vẫn thấy bàn
đó. Các việc này ở tầng application của Director, và được cắm vào cùng worker.

**4. Luật sai thì không xóa gì cả.** Thiếu `older_than`, gõ nhầm một chữ trong `with`, hay gọi một
plugin không có: cả file bị từ chối và lỗi được ghi vào log. Service vẫn chạy, vì đêm nhạc quan
trọng hơn việc dọn. Bài thử chạy đúng file sẽ giao đi trên database và Kafka thật.

**5. Xóa từng lô 5.000 dòng, bỏ qua dòng đang có người giữ.** Hai bản cùng dọn thì chia nhau việc
(`FOR UPDATE SKIP LOCKED`), và không câu lệnh nào chạy quá giới hạn thời gian của kết nối.

**6. Plugin Kafka không bao giờ xóa tin chưa ai đọc.** Nó lùi về chỗ của nhóm đọc chậm nhất. Topic
giữ bản mới nhất của mỗi khóa thì bị từ chối, vì tin cũ ở đó có thể là bản duy nhất.

**7. Log container do Docker cắt.** Mỗi container giữ tối đa ba file 20 MB, khai báo một chỗ ở
`infra/logging.yaml` cho cả máy cá nhân và máy chủ.

## Cố ý không dọn

| Bảng | Lý do |
|---|---|
| `staff_actions` | Nhật ký việc nhân viên đã làm. Chính database từ chối xóa. Chưa tới 1 MB |
| `ledger_entries` | Nói số dư của khách từ đâu ra |
| `processed_commands` | Giữ cho một lệnh tới hai lần không bị tính hai lần |
| `chat_messages` | Chủ nhà muốn giữ tin nhắn |
| `shows`, `attendances` | Cuống vé và nghe lại đêm cũ cần tới |

## Đã cân nhắc

| Cách | Vì sao không |
|---|---|
| `pg_cron` | Gói PostgreSQL miễn phí thường không có; không dọn được Kafka hay file; không gọi được use case |
| Một service dọn riêng | Nó phải có quyền vào database của mọi service |
| Chia bảng theo tháng rồi bỏ cả tháng | Đáng làm khi mỗi ngày có hàng triệu dòng. Hiện cả database là 49 MB |
| Cho quản lý chỉnh trong `/admin` | Xóa nhầm thì không lấy lại được; đây là việc của người vận hành |
