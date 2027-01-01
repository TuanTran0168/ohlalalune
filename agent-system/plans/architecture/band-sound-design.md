# Nghe thấy đúng người đang đứng trên sân khấu

> **Ngày viết:** 01/01/2027. Yêu cầu: STG-16 trong [PRD](../product/product-requirements.md). Ai đứng ở đâu: [thiết kế khung cảnh](venues-design.md#3-ban-nhạc-là-danh-mục-không-phải-một-hình).

## 1. Cần gì

Trên sân khấu có saxophone, trumpet, violin và guitar điện, nhưng bài của ban nhạc nhà chỉ có một tiếng đàn gảy, một tiếng bass và tiếng chổi trống. Người thổi kèn lắc lư mà không ra tiếng thì khách thấy giả ngay. Cốt lõi là nghe nhạc, nên tiếng phải theo hình.

Chỉ áp dụng cho **bài của ban nhạc nhà**. Bản thu và bài từ YouTube, SoundCloud hay Vimeo có ban nhạc của chính nó.

## 2. Khách nghe thấy gì

1. **Hai ô nhịp đầu:** nhạc công solo gợi giai điệu.
2. **Lượt đầu:** ca sĩ hát cả bài. Chỗ ca sĩ nghỉ hoặc ngân dài, nhạc công solo đáp lại ba nốt ngắn, cách một chỗ đáp một lần.
3. **Lượt sau:** ban nhạc dạo nửa bài đầu, ca sĩ vào lại từ nửa sau. Rồi lặp lại.
4. Ban có hai người solo thì họ **thay phiên**.

| Ban | Nhịp | Hòa âm | Người solo |
|---|---|---|---|
| `modern` | Trống, bass điện | Keyboard, guitar điện | Guitar điện, saxophone |
| `brass` | Trống, contrabass | Piano | Saxophone, trumpet |
| `full` | Trống, contrabass | Piano, guitar điện | Saxophone, guitar điện |
| `strings` | Tay trái của piano | Piano, guitar mộc | Violin |
| `acoustic` | Cajón, tay trái của keyboard | Keyboard, guitar mộc | Không có |
| `lounge` | Contrabass | Piano, guitar mộc | Không có |
| `jazz_trio` | Trống, contrabass | Piano | Không có |
| `guitar_duo` | Cajón, ngón cái của guitar | Guitar mộc | Không có |
| `piano_solo` | Tay trái của piano | Piano | Không có |
| `folk` | Contrabass | Guitar mộc | Đàn tranh, sáo trúc |
| `cafe` | Contrabass | Guitar mộc, accordion | Violin |
| `salon` | Contrabass | Piano | Cello, violin |

Ban không có người solo thì ca sĩ hát mọi lượt như trước. Quản lý chọn ban nào là chọn luôn tiếng đó, nên không cần công tắc riêng.

## 3. Quyết định

| Quyết định | Vì sao |
|---|---|
| Tiếng theo **đội hình của khung cảnh**, không theo số người vẽ được trên màn hình | Điện thoại hẹp vẽ ít người hơn. Nếu tiếng cũng bớt thì hai khách cùng phòng nghe hai bài khác nhau |
| Ai làm gì chỉ phụ thuộc **số thứ tự của lượt** | Khách vào trễ tính ra đúng lượt đó, nên nghe như mọi người. Không có ngẫu nhiên |
| Một người không làm hai việc | Guitar điện đang solo thì piano giữ hòa âm; kèn đang đáp thì không giữ nốt nền |
| Ca sĩ nhường ở chỗ **câu nhạc kết thúc**, không phải đúng giữa bài | Dân ca thường có nốt lấy đà. Cắt giữa bài là cắt vào giữa câu |
| Tạo tiếng bằng bộ dao động của trình duyệt, không dùng mẫu thu | Mẫu thu nhạc cụ nặng nhiều MB và phải có giấy phép. Đổi lại, tiếng nghe ra nhạc cụ chứ không y như thật |
| Hợp đồng và máy chủ không đổi | `scene.bandKey` đã nói ai đứng trên sân khấu |

## 4. Thêm một nhạc cụ

| Việc | Ở đâu |
|---|---|
| Tên, và ban nào có người đó | `stage/performers/band/lineUps.ts` |
| Vẽ ra sao | `MUSICIANS` trong `stage/performers/band/index.ts` |
| Làm được gì: bass, trống, hòa âm, solo | `SKILLS` trong `playback/ensemble.ts` |
| Tiếng ra sao | Một hàm trong `playback/instruments/` |

Quên vẽ hoặc quên tiếng thì không biên dịch được.

Các nhạc cụ ngân được (saxophone, trumpet, violin, cello, sáo trúc) dùng chung một cách phát: các họa âm, chỗ thân đàn cộng hưởng, lúc thổi thì sáng dần, trượt nhẹ vào nốt, rung ở cuối nốt dài. Mỗi nhạc cụ chỉ là một bảng số.

Hai nhạc cụ có nét riêng nên có hàm riêng: **accordion** là ba lưỡi gà lệch nhau vài phần trăm nửa cung, giữ nốt bằng hơi; **đàn tranh** là dây thép mảnh ngân dài, và tay trái nhấn dây nên nốt rung sau khi gảy.

## 5. Đã đo

- Mỗi nhạc cụ được dựng riêng thành tệp rồi so độ to với ca sĩ. Đoạn solo nhỏ hơn lúc ca sĩ hát chừng 3 dB, câu đáp nhỏ hơn nữa.
- Cao độ từng nốt lệch không đáng kể, và không bài nào vượt ngưỡng vỡ tiếng.
- Test đơn vị: mọi ban đều có bass và hòa âm; không ai đáp lúc ca sĩ vào nốt; ca sĩ và ban nhạc chia nhau giai điệu mà không mất nốt nào.

## 6. Chưa làm

- Chưa có người có chuyên môn nhạc nghe và góp ý về âm sắc.
- Đèn chưa rọi vào người đang solo.
