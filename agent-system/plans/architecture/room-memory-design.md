# Đòi hát thêm và nghe lại đêm cũ

> **Trạng thái:** Đã xây trên nhánh `feat/repo/encore`, đã thử với hai khách trên cả hệ thống.
> **Ngày viết:** 25/12/2026
> **Tài liệu đi kèm:** [PRD](../product/product-requirements.md) (TOG-9, STB-4), [System Design](system-design.md), [Bản thu](recordings-design.md)

Hai tính năng, một dòng dữ liệu. Căn phòng có một nhịp chung: bao nhiêu phần khách đang vỗ tay, bật đèn, xin hát thêm. Lâu nay nhịp đó hiện ra rồi mất. Giờ nó được ghi lại, để:

1. **Đêm nay:** đủ khách xin thì ca sĩ quay lại hát thêm một bài.
2. **Về sau:** ai đã ngồi trong phòng đêm đó mở cuống vé ra nghe lại, và nghe đúng tiếng vỗ tay của đêm đó, ở đúng chỗ đó.

## 1. Vì sao chọn hai ý này

| Nguồn | Nói gì | Rút ra |
|---|---|---|
| [Nghiên cứu về hòa nhạc trực tuyến, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8180877) | Cảm giác có người khác ở cùng là phần đáng kể của trải nghiệm | Khách phải thấy mình **cùng cả phòng** làm được một việc |
| [Khán giả dựng lại thói quen đi xem nhạc trên mạng](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11066592/) | Người hâm mộ tự mang nghi thức của buổi diễn thật lên mạng | Đòi hát thêm là nghi thức ai cũng biết, không phải giải thích |
| [Bình luận chạy theo video, SIGHCI 2024](https://aisel.aisnet.org/sighci2024/28) | Phản ứng cũ hiện lại đúng thời điểm làm người xem sau thấy như đang xem cùng nhau | Nghe lại phải có phản ứng của phòng, không chỉ có nhạc |
| [Khán giả yêu cầu bài ở phòng trà](https://www.vtcnews.vn/bieu-cam-cua-my-tam-khi-fans-yeu-cau-hat-bao-gio-lay-chong-ar301748.html) | Khách phòng trà vẫn xin bài ngay tại chỗ | Hợp với không khí phòng trà |

**Đã cân nhắc và để sau:** đề tặng bài hát trả bằng điểm. Nó dùng lại saga có sẵn nên không khó, nhưng biến lời tặng thành thứ phải trả tiền trước khi biết có ai cần.

## 2. Ý chính

1. **Con số quyết định cũng là con số mọi người nhìn thấy.** Thanh "xin hát thêm" trên màn hình và Director dùng chung một số do Realtime gộp. Không ai thắc mắc vì sao đầy rồi mà không hát.
2. **Realtime chỉ ghi lại, Director mới quyết định.** Bài hát thêm là một thay đổi của timeline, nên đi đúng con đường của mọi thay đổi khác.
3. **Ghi cảm xúc của phòng, không ghi khách.** Không có mã khách, tên khách hay tin nhắn nào trong dòng dữ liệu này.
4. **Nghe lại không phải quay phim.** Chỉ lưu timeline và nhịp phòng, vài trăm KB một đêm. Trình duyệt dựng lại căn phòng từ cùng seed.

## 3. Đường đi

```mermaid
flowchart LR
  guests["Khách trong phòng"] -->|"thao tác"| realtime["Realtime × N<br/>gộp thành nhịp phòng"]
  realtime -->|"nhịp phòng"| guests
  realtime -->|"mỗi 2 giây<br/>một khoảnh khắc"| kafka[["Kafka<br/>room.moment"]]
  kafka --> director["Director × N"]
  director --> database[("PostgreSQL<br/>show_moments")]
  database -->|"đủ người xin?"| conductor["Người cầm nhịp"]
  conductor -->|"timeline mới"| realtime
  database -->|"nghe lại"| stub["Khách có cuống vé"]
```

### Khoảnh khắc

Mỗi bản Realtime chia thời gian thành ô 2 giây theo đồng hồ chung. Hết ô, nó gộp các nhịp trong ô đó:

| Cách gộp của thao tác | Trong một ô |
|---|---|
| `rate` (vỗ tay, hò reo) | Trung bình |
| `share` (đèn, lắc lư, xin hát thêm) | Lớn nhất |
| `burst` (tung hoa, nâng ly) | Tổng |

- Bản nào cũng biết nhịp của **cả phòng**, nên các bản cùng gửi và Director giữ tin đến trước, theo khóa `(show, ô)`. Một bản sập thì không mất gì, tin trùng cũng không sao.
- Ô không có thao tác nào thì không gửi.
- Chỉ ghi khi đang diễn, và chỉ với đêm diễn một lần. Phòng mở suốt không có điểm cuối nên không ghi.
- Mất Kafka thì đêm diễn vẫn chạy, chỉ thiếu phần ghi nhớ.

## 4. Đòi hát thêm

1. Người làm chương trình chuẩn bị sẵn một bài `encore`. Khách không biết trước là bài nào.
2. Kết đêm có hai đoạn `finale`: 32 giây để xin, rồi 8 giây chào. Trong đoạn đầu, cue mang thêm `encoreShare: 0.5`: cần một nửa phòng. Không có bài chuẩn bị thì không có trường này và nút không hiện.
3. Khách bấm **Hát nữa đi!**. Đó là thao tác kiểu `share`, như bật đèn: bấm lần nữa để thôi. Mỗi khách tính một lần dù mở nhiều tab.
4. Người cầm nhịp nhìn các khoảnh khắc từ lúc `finale` bắt đầu. Có ô nào đạt mức thì đổi timeline trong một transaction:

```txt
trước:  … song │ finale, xin (32 giây) │ finale, chào (8 giây)            │ hết
sau:    … song │ finale, rút còn 3 giây nữa │ walk_on │ song │ finale     │ hết
```

- Còn dưới 3 giây thì không đổi nữa: trình duyệt cần chừng đó để hạ đèn.
- Chỉ thêm **một lần**. Kết đêm sau bài hát thêm không còn `encoreShare`.
- Hai Director cùng quyết thì kiểm tra `revision` chỉ cho một bên ghi, như khi chọn bài theo lời xin.
- Vì sao có đoạn chào 8 giây: lời xin ở giây cuối còn phải gộp, qua Kafka và chờ người cầm nhịp nhìn tới, tổng cộng dưới 5 giây. Nút biến mất trước, nên thanh không bao giờ đầy mà bị bỏ qua.
- Mức cần đạt lấy từ chính timeline đã gửi cho khách, không lấy từ hằng số trong code.
- Khách rớt mạng rồi vào lại thì trình duyệt tự gửi lại lời xin và đèn đang bật.
- Mất Redis thì mỗi bản Realtime chỉ biết khách của mình, đó không phải cả phòng, nên không ghi khoảnh khắc nào và đêm đó không có hát thêm.

**Điểm yếu đã biết:** số được làm tròn theo bậc 5%, nên 48% cũng tính là đủ. Khách mở tab trên hai bản Realtime khác nhau thì được đếm hai lần.

## 5. Nghe lại đêm cũ

`GET /api/v1/shows/{showId}/memory`, chỉ cho khách đã nghe ít nhất một bài của đêm đó, và chỉ khi đêm đã diễn xong. Trả về:

- `content`: khung cảnh và bài hát, đúng hình dạng trình duyệt đã biết.
- `cues`: các cue đã tính sẵn, theo thứ tự. **Trình duyệt không tự tính timeline**, chỉ chọn cue đang tới giờ.
- `moments`: nhịp phòng theo thời gian.

Trình duyệt chạy lại đúng căn phòng cũ, chỉ khác là đồng hồ bắt đầu từ giờ diễn đêm đó. Thanh dưới cùng vẽ **đường tiếng vỗ tay của cả đêm**; bấm vào chỗ cao nhất là tới lúc phòng vỡ òa.

- **Không phát lại chat và voice.** Khách nói trong phòng, không nói để lưu lại.
- Video YouTube vẫn phát trong khung của YouTube và không bị che.
- Bản thu đã bị xóa thì ban nhạc nhà chơi thay, như khi video hỏng.
- Không có ai để đồng bộ cùng, nên không có lệnh chỉnh vị trí phát từ backend.

## 6. Dữ liệu

| Bảng | Giữ gì |
|---|---|
| `show_encores` | Bài đã chuẩn bị của mỗi đêm. Không nằm trong timeline, vì timeline được gửi cho khách |
| `show_moments` | `(show_id, at)` và nhịp phòng dạng `jsonb`. Một giờ diễn tối đa 1.800 dòng |

Từ khi có [thống kê](statistics-design.md), phòng ngồi yên và phòng nhạc 24/7 cũng có khoảnh khắc. Của phòng nhạc chỉ giữ 2 ngày.

## 7. Kiểm thử

- Domain Go: thêm bài đúng chỗ, quá muộn, đã thêm rồi, không có bài chuẩn bị.
- Domain Rust: gộp nhịp thành khoảnh khắc.
- `contracts/fixtures/timeline/encore.json`: Go và Rust hiểu `encoreShare` giống nhau.
- Tích hợp với PostgreSQL: tin trùng, hai Director cùng quyết, người không có mặt không nghe lại được.
- Trình duyệt: nút chỉ hiện khi có bài, thanh nhích theo phòng, nghe lại và nhảy tới một đoạn.
- Cả hệ thống: hai khách cùng xin, bài được thêm, rồi mở lại đêm đó.
