# Kế hoạch game đế chế trên web — Vương Triều / Realm of Ages

## 1. Mục tiêu
Game chiến thuật thời gian thực (RTS) kiểu Đế chế, chạy trên trình duyệt máy tính, 1 người đấu với máy.
Vòng chơi: thu tài nguyên → xây nhà → sinh quân → lên đời → phá Nhà chính địch.
Tên, hình, âm thanh đều tự làm hoặc dùng tài nguyên CC0. Không lấy asset hay tên của Age of Empires.

**Chưa làm ở bản đầu:** chơi mạng, hải quân, nhiều nền văn minh, điện thoại, lưu game.

## 2. Công nghệ
- TypeScript (`strict`), Vite, Phaser 3, Vitest, ESLint, `npm`.
- Không có server, build ra web tĩnh (deploy GitHub Pages từ repo `Nhanlv533/Game`, `base: './'`).
- Góc nhìn isometric 2D. Giai đoạn đầu (GĐ 1–7) dùng hình khối vẽ bằng code; GĐ 8 thay bằng bộ sprite isometric nguyên bản (SVG/Canvas tối ưu texture atlas) + âm thanh tổng hợp Web Audio API.
- Hỗ trợ đa ngôn ngữ (**Việt / Anh**) ngay từ đầu qua từ điển i18n trong `src/data/i18n/`.

## 3. Cấu trúc thư mục
```
src/
  core/     luật game thuần TypeScript, KHÔNG import Phaser (cấm bằng ESLint)
  render/   vẽ bản đồ, đơn vị, camera
  input/    chuột, bàn phím
  ui/       thanh tài nguyên, bảng lệnh, minimap
  ai/       máy đối thủ
  data/     toàn bộ chỉ số cân bằng và từ điển i18n
tests/
KEHOACH.md
TIENDO.md
```

Nguyên tắc kiến trúc:
- `core` chạy theo tick cố định (**20 tick/giây**), tách khỏi FPS.
- Người chơi và máy đều ra lệnh qua cùng một kiểu `Command` (di chuyển, attack-move, dừng, khai thác, xây, sửa, huỷ móng, sinh quân, huỷ hàng đợi, rally point, lên đời, tấn công).
- Đơn vị và đạn dùng toạ độ thực (`float`) trên hệ lưới ô + tìm đường **A\*** trên lưới ô nguyên + **lực tách (separation)** để không chồng lên nhau/không kẹt; công trình và vật cản neo vào ô nguyên. Chỉ `render` đổi sang toạ độ isometric.
- Ngẫu nhiên dùng **seed** để tái hiện được lỗi.

## 4. Nội dung bản đầu (chỉ số khởi điểm, toàn bộ đặt trong `src/data`)
Bản đồ **64×64 ô** (địa hình phẳng: đất đi được + nước, vách đá, rừng làm vật cản; sinh theo seed có đảm bảo cân bằng mỏ tài nguyên quanh 2 Nhà chính).
Mỗi bên bắt đầu: 1 Nhà chính (+8 dân số), 5 dân, 200 gỗ, 200 thực, 100 vàng, 100 đá.

| Công trình | Kích thước | Giá | Máu | Tác dụng |
|---|---|---|---|---|
| Nhà chính | 3×3 | 275 gỗ, 100 đá | 2400 | Sinh dân, nhận tài nguyên, lên đời, +8 dân số (xây thêm được từ Đời 2) |
| Nhà dân | 2×2 | 30 gỗ | 500 | +4 dân số (tối đa 50) |
| Kho | 2×2 | 100 gỗ | 600 | Điểm trả cả 4 loại tài nguyên |
| Ruộng (đời 2) | 2×2 (đi qua được) | 60 gỗ | 200 | 250 thực, tối đa 1 dân/ruộng, hết thì biến mất (xây lại thủ công) |
| Trại lính | 3×3 | 150 gỗ | 1200 | Sinh bộ binh |
| Trại cung (đời 2) | 3×3 | 175 gỗ | 1200 | Sinh cung thủ |
| Chuồng ngựa (đời 2) | 3×3 | 175 gỗ | 1200 | Sinh kỵ binh |
| Tháp (đời 2) | 1×1 | 50 gỗ, 125 đá | 1000 | Tự bắn địch (tầm 6 ô, chưa có trú ẩn ở bản đầu) |

| Đơn vị | Giá | Máu | Công | Tầm | Tốc độ (ô/giây) |
|---|---|---|---|---|---|
| Dân | 50 thực | 40 | 3 | 1 | 1.2 |
| Bộ binh | 60 thực, 20 vàng | 70 | 8 | 1 | 1.1 |
| Cung thủ | 40 gỗ, 40 vàng | 40 | 6 | 5 | 1.1 |
| Kỵ binh | 70 thực, 60 vàng | 110 | 10 | 1 | 1.8 |

### Chi tiết cơ chế đã chốt
- **Kinh tế, Hệ sinh thái & Xây dựng:**
  - Nguồn Thực tự nhiên Đời 1 gồm: **bụi quả** (2 cụm đối xứng/bên), **cá ven bờ** (mỗi bên 1 hồ nước đối xứng có ổ cá sát bờ, dân đứng trên bờ câu trực tiếp), **Gà/Vịt** đi loanh quanh thành bầy gần căn cứ (dân săn lấy 100 Thực/con, nhanh ~1.4× bụi quả), và **Sư tử** hoang dã ở khu trung lập (HP 45, Công 6, tự vồ quân/dân đi ngang tầm 4.5 ô; dân bị cắn tự đánh trả tự vệ; hạ xong lấy 120 Thực). Ruộng mở khoá từ Đời 2.
  - Tốc độ khai thác cơ bản tăng ~1.3× để nhịp trận gọn và AI lên Đời 2 kịp đánh sang ngay sau phút thứ 5.
  - Đặt móng trừ tài nguyên ngay, móng bắt đầu ở 1 HP; huỷ móng hoàn `floor(giá × (1 - %đã_xây))`; nhiều dân xây cùng lúc sẽ nhanh hơn (`1.0×` + `0.5×` mỗi dân thêm); dân sửa được công trình hỏng (sửa 100% HP tốn 50% giá xây gốc, thiếu tài nguyên thì dừng và báo).
  - Hàng đợi sinh quân tối đa **10 đơn vị/nhà**, đặt lệnh trừ tài nguyên ngay (huỷ hoàn **95%** làm tròn xuống); chạm trần dân số thì tạm dừng ở 100% và thông báo (không xoá khỏi hàng đợi); hỗ trợ điểm tập kết (**rally point**).
- **Chiến đấu & Lên Đời 2:**
  - Khắc chế (**×1.5 sát thương**): bộ binh > kỵ binh > cung thủ > bộ binh.
  - Lính đứng yên tự đánh địch/sư tử trong tầm (không tự bắn Gà/Vịt) + hỗ trợ `Attack-Move (A)`; dân không tự lao vào đánh trước (chỉ tự vệ khi bị Sư tử vồ hoặc khi được ra lệnh).
  - **Đạn vật lý (Cung thủ & Tháp):** Bay thẳng tới vị trí hiện tại của mục tiêu lúc bắn (Kỵ binh chạy ngang có thể né), chạm bất kỳ địch nào trong bán kính nhỏ thì gây sát thương, không trúng đồng minh.
  - **Lên Đời 2:** 500 thực (0 vàng), mất 60 giây trong hàng đợi Nhà chính (khoá nút lên đời khi Nhà chính đang có hàng đợi sinh dân; đang lên đời thì chặn sinh dân tại nhà đó, huỷ hoàn 100%). Lên xong mở khoá Ruộng, Trại cung, Chuồng ngựa, Tháp, xây thêm Nhà chính và cộng **+10% máu (cộng cả máu tối đa và máu hiện tại) +10% công** cho toàn bộ đơn vị (cấu hình trong `src/data`).
- **Menu, Đa phe & Thắng/Thua:** Menu thiết lập trước trận hỗ trợ 4 cỡ bản đồ (`48×48`, `64×64`, `96×96`, `128×128`), 1–3 bot, chọn phe/đội (`Đội 1..4` hoặc `Tự do`) + màu cờ, độ khó chung & riêng từng bot. Khi một bên mất Nhà chính hoàn thiện cuối cùng sẽ bị loại; nếu người chơi bị loại nhưng đồng minh AI vẫn còn sống thì chuyển sang chế độ theo dõi và vẫn thắng nếu đồng minh thắng.
- **Sương mù (GĐ 7):** 3 trạng thái chuẩn RTS (Chưa khám phá → Đã khám phá giữ địa hình & bóng công trình thấy lần cuối → Đang thấy).
- **AI (GĐ 6):** Tuyệt đối không gian lận tài nguyên/tốc độ sinh quân và **tuân thủ Sương mù** (tự đi trinh sát tìm nhà địch), có 3 độ khó **Dễ** (nhẹ nhàng từ phút 10+), **Thường** (cân bằng từ phút 7:30) và **Khó** (đánh rát từ phút 5:00).
- **Điều khiển:** Kéo chuột giữa / Space+kéo chuột trái / phím mũi tên + cuộn chuột zoom theo trỏ chuột + kéo viền màn hình (bật/tắt). Phím tắt: `A` (Attack-move), `S` (Dừng), `H` (Về Nhà chính), `.` (Chọn dân rảnh), `Ctrl+1..9` / `1..9` (Nhóm quân), `P` (Tạm dừng), phím nhanh xây/sinh quân.

## 5. Lộ trình
Làm đúng thứ tự. Mỗi giai đoạn phải chơi được trên trình duyệt.

| GĐ | Việc | Nghiệm thu |
|---|---|---|
| 0 | Dựng project, lint, test, TIENDO.md | `npm run dev`, `npm test`, `npm run build` đều chạy |
| 1 | Bản đồ isometric, camera kéo và zoom | Bấm vào ô nào thì sáng đúng ô đó, kể cả khi zoom |
| 2 | Chọn đơn vị (bấm, khoanh vùng), đi bằng chuột phải, A* | 20 quân đi vòng vật cản, không kẹt, không chồng lên nhau |
| 3 | 4 tài nguyên, dân khai thác và mang về | Dân tự lặp lại việc; hết mỏ thì tìm mỏ gần đó |
| 4 | Đặt móng, xây, giới hạn dân số, hàng đợi sinh quân | Không xây đè được; thiếu tài nguyên hoặc dân số thì báo |
| 5 | Chiến đấu, khắc chế, tháp, thắng/thua | Phá Nhà chính địch thì hiện màn hình thắng |
| 6 | Máy đối thủ: thu tài nguyên, xây, lên đời, đánh theo đợt | Để yên 15 phút thì máy đánh sang; máy không được gian lận tài nguyên |
| 7 | Sương mù, minimap, phím tắt, lên đời | Không thấy địch ở vùng chưa khám phá |
| 8 | Ảnh, âm thanh, menu, cân bằng, deploy | 200 đơn vị vẫn từ 50 FPS trở lên |

## 6. Quy trình bắt buộc cho agent
1. Đọc file này (`KEHOACH.md`) và `TIENDO.md` trước khi làm.
2. Mỗi lần chỉ làm **một** giai đoạn.
3. Trước khi code: liệt kê file sẽ tạo/sửa và cách làm, rồi **dừng chờ duyệt**.
4. Code xong: chạy test và build, mở trình duyệt tự chơi thử theo cột Nghiệm thu, chụp ảnh màn hình.
5. Logic trong `core` phải có test.
6. Chỉ số nằm hết trong `src/data`, không viết cứng trong code.
7. Không thêm thư viện hay tính năng ngoài kế hoạch khi chưa hỏi.
8. Sửa lỗi: tái hiện trước, tìm nguyên nhân, rồi mới sửa. Sửa 2 lần không được thì dừng và báo cáo.
9. Kết thúc giai đoạn: cập nhật `TIENDO.md` (đã xong, còn lỗi, việc tiếp theo), commit git, **dừng**.
10. Không báo "xong" nếu chưa tự kiểm tra; cái gì chưa kiểm tra thì ghi rõ.
