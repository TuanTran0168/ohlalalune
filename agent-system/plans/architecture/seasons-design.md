# Khung cảnh theo mùa

Yêu cầu: SCN-5 trong [PRD](../product/product-requirements.md). Người ở xa nhớ nhà
nhất vào ngày lễ, nên phòng trà cũng vào mùa: Giáng sinh, Tết, Trung thu. Giữa các ngày lễ
có những mùa nhỏ hơn mà ai xa quê cũng nhận ra: sen và phượng của mùa hè, cúc họa mi chở
trên xe đạp ở Hà Nội. Thêm Valentine, 8/3 và Halloween, là những đêm phòng trà ngoài đời hay đông khách.

## Quyết định

**Mùa là của cả nhà, không phải của đêm diễn.** Trang trí nằm chồng lên mọi khung
cảnh. Phòng 24/7 mở nhiều tháng với một timeline duy nhất, nên mùa không thể nằm
trong timeline: timeline đó được tính một lần, lúc mở phòng.

**Director biết lịch, trang chỉ vẽ.** `GET /api/v1/seasons` trả các mùa từ một năm trước
đến một năm sau, đã bỏ những mùa bị tắt. Trang đối chiếu với giờ của Director, nên cả
phòng đổi cảnh cùng lúc. Một năm trước là để nghe lại đêm cũ đúng không khí đêm đó.

**Realtime không biết gì về mùa.** Không thêm gì vào timeline, cue hay fixture. Không đọc
được lịch thì phòng vẫn như ngày thường.

## Lịch

Theo giờ Việt Nam. Tết và Trung thu tính từ tuần trăng trung bình, công thức đã dùng để
vẽ trăng. Cách này có thể lệch một ngày so với âm lịch chính thức; trang trí bắt đầu
trước đó hơn một tuần nên không ai nhận ra. Test so với ngày thật từ 2026 đến 2035.

| Mùa | Từ | Đến hết |
|---|---|---|
| Giáng sinh | 10/12 | 1/1 |
| Tết | 10 ngày trước mùng một | mùng 7 |
| Trung thu | 10 ngày trước rằm tháng tám | ngày sau rằm |
| Valentine | 7/2 | 14/2 |
| Ngày 8/3 | 1/3 | 8/3 |
| Mùa sen và phượng | 1/6 | 31/7 |
| Halloween | 22/10 | 31/10 |
| Mùa cúc họa mi | 5/11 | 30/11 |

- Mùng một là trăng non đầu tiên từ 21/1.
- Rằm tháng tám là trăng tròn đầu tiên từ 7/9.

**Một lúc chỉ một mùa.** Tết và Trung thu dời theo trăng nên có năm Tết trùng Valentine.
Director bỏ phần trùng của mùa kém quan trọng hơn, theo thứ tự trong `season.EveryKey`; Tết đứng
đầu. Trùng hết thì năm đó không có Valentine. Quản lý tắt Tết thì Valentine lại đủ ngày, vì
mùa đã tắt được bỏ ra trước khi so. Trang chỉ nhận lịch đã gỡ xong, không phải tự chọn.

## Công tắc

Mỗi mùa một công tắc ở `/admin`, thẻ **Theo mùa**, mặc định bật. Cùng chỗ đó xem trước
được từng mùa, không phải đợi tới ngày; mùa đang có hoặc sắp tới nằm trên cùng. Đổi công tắc thì có dòng nhật ký. Khách đang
mở trang thấy thay đổi trong mười phút.

## Vẽ

Thêm một mùa là thêm một file trong `apps/ohlalalune-lounge/src/stage/seasons`: vật đặt hai bên
sân khấu, dây treo phía trên, và thứ bay trong không khí nếu có. Phần đứng yên vẽ một
lần; mỗi file trả về vị trí các bóng đèn để phòng tự cho lấp lánh.

- Vật đặt hai bên đứng ở hai góc trước sân khấu, thấp hơn nhạc công, chỉ khi sân khấu còn chỗ và không có màn hình.
- Tuyết, cánh hoa, lá và đàn dơi chỉ có ngoài trời, và không có khi đang mưa.
- Ở lối vào, hai vật đó đứng hai bên cửa.
