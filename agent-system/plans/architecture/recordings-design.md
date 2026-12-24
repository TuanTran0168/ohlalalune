# Bản thu: tải lên, xử lý và phát

> **Trạng thái:** Đã xây trên nhánh `feat/repo/recordings`.
> **Ngày viết:** 25/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md), [System Design](system-design.md), [Quầy vé](box-office-design.md), [Chạy miễn phí](free-deployment.md)

Người quản lý tải video hoặc file âm thanh của mình lên ở `/admin`, ghép chúng thành một chương trình, rồi lên lịch và bán vé như mọi đêm khác.

## 1. Ý chính

1. **File nằm trong kho kiểu S3, không nằm trong database.** Ở máy là SeaweedFS; khi chạy thật là SeaweedFS trên cùng máy chủ, hoặc Cloudflare R2. Cùng một giao thức nên đổi bằng cấu hình.
2. **Byte không đi qua Director.** Trình duyệt tải thẳng từng phần lên kho bằng địa chỉ ký sẵn. Director chỉ cấp phép và ghi sổ.
3. **Xử lý file là một service riêng, không giữ trạng thái.** Nén video ăn CPU hàng phút; để chung với Director thì cả phòng trà chậm theo.
4. **Sổ ghi bản thu và chương trình nằm trong PostgreSQL** của Director.

## 2. Vì sao không phải MongoDB

Ý tưởng ban đầu là để file trong MongoDB cho dễ phát. Đã xem kỹ và không chọn:

| | MongoDB GridFS | Kho kiểu S3 |
|---|---|---|
| Lưu thế nào | Cắt file thành mẩu 255 KiB, mỗi mẩu một document | Nguyên file |
| Phát và tua | Tua được, nhưng service của ta phải đọc từng mẩu rồi gửi lại cho từng khách | Kho trả lời thẳng yêu cầu `Range` của trình duyệt |
| Tải lên | Mọi byte đi qua service của ta | Trình duyệt tải thẳng, từng phần, đứt thì gửi lại phần đó |
| Gói miễn phí có sẵn | [Atlas](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/): 0,5 GB, và 10 GB tải ra trong 7 ngày | [R2](https://developers.cloudflare.com/r2/pricing/): 10 GB, không tính tiền tải ra |
| Một video 60 MB, 100 người xem | 6 GB, hơn nửa hạn mức tuần của Atlas | Không tốn gì trên R2 |

**Còn cấu hình ca sĩ và phòng trà tùy chỉnh sau này?** Đó là dữ liệu có hình dạng linh hoạt, đúng sở trường của MongoDB. Nhưng PostgreSQL có `jsonb` làm được việc đó mà không phải chạy, sao lưu và học thêm một database. Xem lại khi có nhu cầu mà `jsonb` không đáp ứng được.

**Không dùng MinIO**, lựa chọn quen thuộc nhất: [bản cộng đồng đã ngừng phát triển](https://github.com/minio/minio) và kho mã đã khóa trong năm 2026. [SeaweedFS](https://github.com/seaweedfs/seaweedfs) còn được phát triển, giấy phép Apache 2.0, và nói rõ chạy một máy là dùng thật được. [Garage](https://garagehq.deuxfleurs.fr/documentation/quick-start/) thì khuyên không chạy một máy.

## 3. Các thành phần

```mermaid
flowchart LR
  office["/admin<br/>trình duyệt"] -->|"1. xin phép tải"| director["Director"]
  office -->|"2. tải từng phần"| store[("Kho S3<br/>bản gốc, bản phát")]
  office -->|"3. báo đã xong"| director
  director -->|"4. việc cần xử lý"| kafka[["Kafka"]]
  kafka --> worker["Media × N<br/>Go, ffmpeg"]
  worker <-->|"đọc bản gốc,<br/>ghi bản phát"| store
  worker -->|"5. kết quả"| kafka
  kafka --> director
  store -->|"6. phát, có Range"| guests["Trình duyệt của khách"]
```

| Thành phần | Trách nhiệm | Mất nó thì sao |
|---|---|---|
| **Kho S3** | Bản gốc (riêng tư) và bản phát (đọc được) | Bài đang phát từ kho dừng, ban nhạc nhà chơi thay như khi YouTube hỏng |
| **Media** (Go và ffmpeg) | Kiểm tra file, nén, cân âm lượng, đo tiếng hát | Bản thu mới phải chờ. Đêm diễn không bị ảnh hưởng |

Service Media không có database. Sập giữa chừng thì Kafka giao lại việc, và nó ghi đè đúng chỗ cũ, vì tên file kết quả tính từ mã bản thu.

## 4. Vòng đời một bản thu

```mermaid
stateDiagram-v2
  [*] --> uploading: xin phép tải
  uploading --> processing: đã tải xong
  uploading --> removed: bỏ, hoặc quá 24 giờ
  processing --> ready: kết quả tốt
  processing --> failed: không phải nhạc hay video, quá dài, hỏng
  processing --> failed: 12 giờ không có kết quả
  failed --> processing: thử lại
  ready --> removed: xóa, khi không chương trình nào dùng
  failed --> removed: xóa
  removed --> [*]: file trong kho đã được dọn
```

- Câu trả lời tốt đến muộn vẫn được nhận: file đã nằm sẵn trong kho. Câu trả lời xấu của một lần thử cũ thì bỏ qua, để không làm hỏng lần đang chạy.
- **Bản gốc bị xóa ngay khi có bản phát.** Giữ cả hai thì kho miễn phí đầy gấp nhiều lần. Đổi lại, muốn nén kiểu khác sau này thì phải tải lên lại. Hỏng thì bản gốc còn đó để thử lại.
- **Xóa là hai bước:** ghi `removed` trong database trước, một việc chạy nền dọn file rồi mới xóa dòng. Kho sập giữa chừng thì lần sau dọn tiếp, không có file mồ côi. File đã phát hành được tìm theo mã bản thu, vì service làm ra chúng có thể sập trước khi kịp báo tên. Địa chỉ ký sẵn còn sống một giờ, nên bản ghi được giữ tới hết giờ đó rồi mới quên hẳn.
- **Tổng dung lượng có trần** (mặc định 8 GB). File xin tải lên được tính ngay theo cỡ đã khai, cộng 300 MB cho bản sẽ được làm ra, nên nhiều người tải cùng lúc cũng không vượt.

### Tải lên từng phần

1. `POST /staff/recordings` với tên bài, cỡ file và xác nhận quyền: Director kiểm tra trần rồi ghi sổ.
2. `POST /staff/recordings/{id}/upload-parts`: Director hỏi kho đã có phần nào, trả về địa chỉ ký sẵn cho **các phần còn thiếu**. Đứt mạng thì gọi lại đúng yêu cầu này.
3. Trình duyệt `PUT` ba phần một lúc, mỗi phần 16 MiB.
4. `POST /staff/recordings/{id}/completion`: Director tự hỏi kho danh sách phần, đủ mới ghép. Trình duyệt không phải khai gì nên không khai gian được. Gọi lại nhiều lần vẫn đúng.

## 5. Xử lý những gì

| Bước | Vì sao |
|---|---|
| Đọc thông tin bằng `ffprobe`, không tin tên hay loại file | Người ta có thể đổi tên một file bất kỳ thành `.mp4` |
| File không ghi độ dài thì đọc hết một lượt để đo | File thu bằng trình duyệt hay phần mềm phát trực tiếp là như vậy; bài thử toàn tuyến đã lộ ra chuyện này |
| Từ chối file quá 20 phút hoặc 1 GB | Mỗi tiết mục là một bài hát; giữ kho trong hạn mức miễn phí |
| Video: H.264 và AAC, cao nhất 720p, khung hình khóa mỗi 2 giây | Phát được trên mọi trình duyệt; vào trễ và sửa nhịp phải tua nhanh |
| Phần mục lục đặt ở đầu file (`faststart`) | Khách tua tới giữa bài mà không phải tải cả file |
| Âm thanh: AAC 160 kbps, bỏ mọi thông tin kèm theo file | Video quay bằng điện thoại có thể chứa vị trí nhà người quay |
| Đưa về cùng âm lượng (−16 LUFS), nghe hai lượt | Bài này không to hơn bài kia; lượt đầu chỉ đo để lượt sau chỉnh một mức duy nhất, không làm bẹp nhạc |
| Đo tiếng hát 50 ms một lần | Ca sĩ 2D mở miệng theo tiếng thật |

**Một file phát có hỗ trợ `Range`, không phải HLS.** Mỗi tiết mục chỉ vài phút và cả phòng nghe cùng một đoạn. HLS cho phép đổi chất lượng theo mạng, đổi lại phải thêm thư viện trong trình duyệt và hàng trăm file nhỏ. Xem lại khi khách có mạng yếu bị khựng.

## 6. An toàn

- Chỉ tài khoản có quyền `manage_recordings` được xin địa chỉ tải. Mỗi địa chỉ dùng cho đúng một phần của một file và hết hạn sau 1 giờ.
- Địa chỉ ký sẵn là **ngoại lệ có chủ ý** của luật "không để token trong URL": giao thức S3 chỉ có cách này. Nó chỉ ghi được một phần, đúng cỡ đã khai, và proxy không ghi nhật ký địa chỉ.
- Tải lên và phát đều qua cùng địa chỉ với trang web, nên không phải mở CORS.
- Bản gốc không bao giờ có địa chỉ công khai. Proxy chỉ mở thư mục bản phát, chỉ cho đọc.
- `ffmpeg` đọc file do người khác đưa, nên chạy trong container riêng, không quyền root, có giới hạn thời gian, bộ nhớ và chỉ được mở file ở máy. Danh sách phát (HLS, concat) bị từ chối, vì đó là cách quen thuộc để lừa `ffmpeg` đọc file khác hoặc gọi mạng.
- Bản phát có địa chỉ không đoán được. Ai có địa chỉ thì tải được, kể cả bài của đêm có bán vé. Chấp nhận, vì trình duyệt nào phát được thì cũng lưu được.
- Người tải lên phải xác nhận mình có quyền dùng bản thu. Việc xác nhận được ghi vào nhật ký.

## 7. Từ bản thu đến đêm diễn

Chương trình trước đây chỉ là file YAML. Giờ người quản lý ghép được ngay trong `/admin`: đặt tên, chọn khung cảnh, chọn và sắp xếp bài, viết lời chào. Director tự dựng phần còn lại (đèn tắt, ca sĩ bước ra, nghỉ giữa bài, chào cuối) để không ai phải học cú pháp.

Hai nguồn, một đường đi: `ProgrammeLibrary` đọc cả file YAML lẫn bảng `programmes`, và cả hai đều qua cùng `programme.Compile`, nên cùng luật, cùng lỗi.

## 8. Kiểm thử

- Tải lên khi mạng đứt giữa chừng, gửi tiếp sau khi đóng trang: trình duyệt thật với backend giả, và test đơn vị cho phần chia, thử lại.
- `make test-stack`: một người quản lý tải video 49 MB (nhiều phần) qua proxy, ghép chương trình, lên lịch; hai khách xem cùng một khoảnh khắc (lệch dưới 0,3 giây); đang dùng thì không xóa được; xong thì dọn sạch.
- `ffmpeg` thật trong CI: file có danh sách phát trỏ sang file khác bị từ chối, âm lượng đúng mức, không còn thông tin kèm theo.

## 9. Đã cân nhắc

| Phương án | Vì sao không |
|---|---|
| Lưu thẳng xuống ổ đĩa, Caddy phát | Đơn giản nhất, nhưng không chạy được với nhiều máy, và tải từng phần phải tự viết |
| Director nhận file rồi chuyển tiếp | Một file 500 MB giữ một kết nối nhiều phút; mất ưu điểm của Go là phục vụ rất nhiều yêu cầu ngắn |
| Nén trong Director | Một đêm tải mười video là Director hết CPU, đúng lúc cần cầm nhịp |
| Dịch vụ xử lý video có sẵn | Tốn tiền, và mất phần đáng học nhất |
