# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Hoàn thành | Bản đồ isometric 64×64, camera kéo & zoom, bấm sáng đúng ô + sửa lỗi HUD "—" |
| 2 | Hoàn thành | Chọn quân, A* + tách va chạm, nhóm quân Ctrl+1..9/1..9, nút toàn màn hình, chặn phím trình duyệt |
| 3 | Hoàn thành | Nhà chính 3×3 & 4 tài nguyên đối xứng, dân khai thác/xếp hàng/nộp đồ/tự tìm mỏ mới, bảo toàn 100% (40 test) |
| 4 | Hoàn thành | Đặt móng, xây dựng/sửa chữa, trần dân số (50), hàng đợi sinh quân (10/nhà, hoàn 95%), điểm tập kết, soi trữ lượng mỏ |
| 5 | Hoàn thành | Chiến đấu, khắc chế ×1.5, tên vật lý né được, tự động đánh/Attack-Move (A), Tháp canh, soi địch, Thắng/Thua & Đầu hàng |
| 6 | Hoàn thành | AI không gian lận tự trinh sát đánh sau phút 5, Lên Đời 2 (core & UI), hệ sinh thái (thêm quả, Cá ven bờ, Gà/Vịt, Sư tử) |
| 7 | Hoàn thành | Sương mù 3 trạng thái (3 chế độ Menu), Minimap hình thoi góc dưới-phải, phím `.` chọn dân rảnh, tạm dừng chặt `P` (người dùng đã chơi thử live đạt) |
| 8 | Hoàn thành *(chờ đo FPS live trên trình duyệt)* | Sprite isometric gốc (4 khung hoạt ảnh lao động/chiến đấu, 8 nghề Dân lưu bền & Ruộng căn chuẩn), chọn ôm sát hình vẽ, lệnh xin tài nguyên `Enter`, Web Audio `SoundEngine`, giáp thực + HUD AoE 2, tối ưu `FogRenderer`, Menu & deploy GitHub Pages (89/89 test pass) |

## Nhật ký chi tiết

### Giai đoạn 0 — Hoàn thành (2026-12-28)
- **Đã xong:** Dựng khung TypeScript strict, Vite (`base: './'`), Phaser 3, Vitest, ESLint (cấm `src/core` import Phaser), `SeededRng`, `FixedClock` 20 tick/giây, i18n `vi`/`en`, kiểm thử trình duyệt & chụp ảnh.
- **Còn lỗi:** Không có.

### Giai đoạn 1 — Hoàn thành (2026-12-28)
- **Đã xong:** `GameMap` 64×64 đối xứng theo seed, `src/render/iso.ts`, `MapScene`, `CameraController`, `MapHud`, bật GitHub Pages auto-deploy (`https://nhanlv533.github.io/Game/`), sửa lỗi HUD `"—"`.
- **Còn lỗi:** Không có.

### Giai đoạn 2 — Hoàn thành (2026-12-28)
- **Đã xong:** Chỉ số 4 loại quân (`src/data/units.ts`), A\* 8 hướng chặn cắt góc, đội hình BFS, spatial hash separation, nhóm quân `Ctrl+1..9`/`1..9` nhảy camera, nút toàn màn hình + `navigator.keyboard.lock`, chặn xung đột phím trình duyệt, sửa lỗi dừng khi đích bị đồng đội chiếm + test 200 lệnh ngẫu nhiên.
- **Còn lỗi:** Không có.

### Giai đoạn 3 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Dữ liệu cấu hình đầy đủ trong `src/data/resources.ts` (Gỗ 100 / 0.45/s, Thực 150 / 0.50/s, Vàng 600 / 0.45/s, Đá 450 / 0.40/s, sức mang 10, kho khởi điểm `200/200/100/100`) và `src/data/buildings.ts` (Nhà chính `3×3`, 2400 HP, nhận cả 4 tài nguyên).
  - Lớp chặn ô động trong `src/core/map.ts` (`setTileBlocked`): Nhà chính & các mỏ tài nguyên chặn A\*, mỏ cạn lập tức xoá và gỡ chặn ô đi lại bình thường.
  - Thực thể `Building` (`src/core/building.ts`), `ResourceNode` & sinh mỏ đối xứng cân bằng 2 bên (`src/core/resource.ts`), và máy trạng thái khai thác trong `GameWorld` (`src/core/world.ts`):
    - Dân tự đi tới ô trống quanh mỏ, đứng gọn (kèm hard overlap projection tránh nén va chạm), xếp hàng chờ yên (`waiting_for_resource`) khi mỏ bị vây kín và tự lấp chỗ khi có dân mang đồ về.
    - Mỏ cạn: gỡ chặn ô, dân đang cầm đồ lỡ cỡ mang ngay về nộp Nhà chính rồi mới tự tìm mỏ cùng loại gần nhất trong 12 ô.
    - Xử lý đổi lệnh giữa chừng: `move`/`stop` giữ nguyên đồ đang mang; đổi mỏ cùng loại gom tiếp; đổi mỏ khác loại kiểu AoE 2 (chỉ bỏ đồ cũ vào `discardedResources` khi bắt đầu nhát khai thác đầu tiên ở mỏ mới); chuột phải vào Nhà chính phe mình nộp xong đứng nghỉ (`idle`).
    - Hạch toán nguyên tử số nguyên (`getResourceAccounting()`) bảo toàn tổng tài nguyên tuyệt đối (sai số = 0).
  - Giao diện & Render: `WorldEntityRenderer` (vẽ Nhà chính 3×3 + 4 loại mỏ có viewport culling), chấm màu đồ trên dân (`UnitRenderer`), chuột phải ngữ cảnh (`SelectionController`), thanh 4 tài nguyên Gỗ/Thực/Vàng/Đá gọn 1 hàng trên `MapHud`. Riêng GĐ 3 đặt tạm 6 Dân cho Player 0 (sang GĐ 4 trả về 3 Dân khi có sinh dân).
  - Unit & stress tests (`tests/core/economy.test.ts` — 6 test): cân bằng 2 bên & chặn A\*, vòng lặp tự động, 8 dân xếp hàng 1 hốc mỏ hẹp, mỏ cạn mở đường + nộp đồ lỡ cỡ + tìm mỏ mới, đủ 4 tình huống đổi lệnh giữa chừng, và **test mô phỏng chạy dài 3.600 tick (12 dân, 4 loại mỏ)** bảo toàn tổng tài nguyên sai số = 0.
  - **Điều chỉnh tốc độ gameplay (`1×..10×`):** thêm `speedMultiplier` vào `FixedClock.advance` (kèm unit test ở `tests/core/clock.test.ts`) và bộ nút `− 1× +` trên HUD (bấm số nhảy nhanh `1× → 2× → 4× → 8× → 10×`, chỉ tăng tốc mô phỏng lõi, giữ tốc độ camera mượt theo thời gian thực).
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (8 file, **41/41 test pass**), `npm run build` (pass).
  - Tự kiểm thử trình duyệt (`npm run dev`): 0 lỗi console/JS; thanh HUD 4 tài nguyên gọn 1 hàng (48px); chọn 6 × Dân chuột phải bụi quả `(9, 58) • Thực` → cả 6 dân gom đủ 10 mang chấm đỏ về Nhà chính làm Thực tăng `200 → 260` rồi tự quay lại khai thác chuyến thứ 2.
- **Còn lỗi:** Không có. *(Ghi chú minh bạch: trên trình duyệt mới trực tiếp chơi thử luồng hái quả → nộp → quay lại làm tiếp; các trường hợp mỏ cạn, đổi lệnh sang mỏ khác loại, manual dropoff và chạy dài 3.600 tick được xác nhận qua unit test tự động ở `tests/core/economy.test.ts`.)*

### Giai đoạn 4 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Chỉ số đầy đủ 8 công trình trong `src/data/buildings.ts` (`house` +4 dân số, `storage`, `barracks` mở ở Đời 1; `farm` 250 thực đi xuyên được & tối đa 1 dân, `archery_range`, `stable`, `tower`, `town_center` xây thêm khoá Đời 2) + thời gian sinh quân trong `src/data/units.ts` + bản dịch `vi`/`en` trong `src/data/i18n/index.ts`.
  - Lõi mô phỏng `src/core/world.ts`, `src/core/building.ts`, `src/core/unit.ts`, `src/core/types.ts`:
    - Kiểm tra đặt móng chặt chẽ (`canPlaceBuilding`): cấm xây đè lên nhà khác (kể cả Ruộng đi xuyên), mỏ tài nguyên, nước/vách đá, ngoài bản đồ, đơn vị đứng trong móng; kiểm tra Đời 2 và tài nguyên.
    - Xây dựng từ `1 HP`, trừ tài nguyên ngay, chặn ô ngay (trừ Ruộng), nhiều dân cùng xây tăng tốc `1 + (n - 1) × 0.5`, hỗ trợ `Shift+Click` nối hàng xây liên tiếp, chuột phải phụ xây (`assistBuild`), tự nộp đồ mang sẵn khi xây xong Kho/Nhà chính, và huỷ móng (`cancelConstruction`) hoàn tỷ lệ `floor(cost × (1 - tiến độ))` + gỡ chặn ô.
    - Sửa nhà (`repair`): chuột phải công trình bị hư hại, hồi máu theo tốc độ nhiều dân và trừ tài nguyên tỷ lệ 50% giá xây cho 100% HP; hết tài nguyên tự dừng và báo `insufficient_resources`.
    - Logic Ruộng Đời 2 đầy đủ trong `core`: đi xuyên được, tối đa 1 dân (`farm_occupied`), thu hoạch 250 thực rồi tự biến mất gọn gàng.
    - Giới hạn dân số (`Nhà chính +5`, `Nhà dân +4`, trần cứng `50`), hàng đợi sinh quân tối đa `10` đơn vị/nhà, đặt lệnh trừ tài nguyên ngay, bấm ô hàng đợi để huỷ hoàn `95%` làm tròn xuống (`floor`), tạm dừng ở `100%` + báo `population_capped` khi chạm trần và tự nhả quân ngay khi xây thêm nhà, điểm tập kết (`setRallyPoint`, gồm tự khai thác khi Nhà chính cắm cờ vào mỏ).
    - Trả khởi đầu trận về đúng chuẩn `KEHOACH.md`: mỗi bên **1 Nhà chính, 3 Dân (`3/5` dân số)**, `200 Gỗ / 200 Thực / 100 Vàng / 100 Đá`.
  - Render, Input & UI:
    - `WorldEntityRenderer`: hình khối isometric riêng cho cả 8 công trình, giàn giáo + thanh tiến độ xây, thanh máu/sinh quân, viền chọn nhà, bóng đặt móng xanh/đỏ theo từng ô, cờ + đường nét đứt điểm tập kết.
    - `SelectionController` & `MapScene`: chọn công trình phe mình, chế độ đặt móng + `Shift` đặt liên tiếp, chuột phải ngữ cảnh (phụ xây / sửa nhà / làm ruộng / nộp đồ / cắm cờ tập kết), phím tắt `Q/W/E/R`, `Delete`, `Esc` có chặn xung đột phím tắt trình duyệt.
    - `CommandPanel` (góc dưới phải, tối ưu cập nhật tại chỗ cho HP & thanh tiến độ để không làm rớt click khi đang chạy nhanh) & `MapHud` (chỉ báo Dân số `3/5` đổi đỏ khi đầy, thanh thông báo `#hud-toast`, giữ `#hud-top` gọn 1 hàng `41px` ở `1280×712`).
  - Unit tests (`tests/core/construction.test.ts` — 6 bộ test): đặt móng/chống xây đè/Đời 2/thiếu tài nguyên, xây từ 1 HP + tăng tốc nhiều dân + Shift-chain, Kho nhận 4 tài nguyên + tự nộp đồ + huỷ móng hoàn tỷ lệ, sửa nhà 50% chi phí + dừng khi thiếu tài nguyên, Ruộng Đời 2 (đi xuyên, tối đa 1 dân, thu đủ 250 thực rồi biến mất), hàng đợi tối đa 10 + huỷ hoàn 95% + tạm dừng trần dân số & tự nhả quân + trần cứng 50 + điểm tập kết (di chuyển & tự khai thác).
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (9 file, **47/47 test pass**), `npm run build` (pass).
  - Tự kiểm thử trình duyệt (`npm run dev`, viewport `1280×712`): 0 lỗi console/JS; `#hud-top` gọn 1 hàng (`41px`); khởi đầu `3/5` dân số & `200/200/100/100`; đặt sinh 3 Dân (`200 → 50` Thực), bấm huỷ ô #3 hoàn đúng `47` Thực (`50 → 97`, hoàn 95%); cắm cờ tập kết Nhà chính; chạm trần `5/5` đỏ + cảnh báo `"Tạm dừng 100% — Thiếu nhà dân!"`; bấm Ruộng hiện báo Đời 2; đặt móng đè Nhà chính hiện báo `"Không thể xây đè ở vị trí này!"`; xây Nhà dân (`200 → 170` Gỗ) xong tự nhả dân thứ 6 thành `6/9`; xây Trại lính (`170 → 20` Gỗ) xong bấm sinh Bộ binh khi thiếu Thực hiện `"Không đủ tài nguyên!"`.
- **Còn lỗi:** Không có. *(Ghi chú minh bạch: trên trình duyệt chưa có nút gây sát thương hay nút lên Đời 2 nên luồng sửa nhà `repair`, Ruộng Đời 2 `farm`, huỷ móng đang xây dở và trần cứng `50` dân số được kiểm chứng qua unit test tự động ở `tests/core/construction.test.ts`.)*
- **Bổ sung sau GĐ 4:** Bấm chuột trái vào mỏ tài nguyên (Gỗ, Thực, Vàng, Đá) sáng viền vàng và hiện trực tiếp trữ lượng còn lại (`còn lại / ban đầu` + thanh tiến độ) trong `CommandPanel` và HUD trên.

### Giai đoạn 5 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Chỉ số chiến đấu trong `src/data/combat.ts` (`COUNTER_MULTIPLIER = 1.5`, vòng khắc chế `Bộ binh > Kỵ binh > Cung thủ > Bộ binh`, `COMBAT_CONFIG`, `TOWER_COMBAT_STATS`: công 10, tầm 6, bắn mỗi 1.6s), bổ sung `attackIntervalSec` & `isRanged` trong `src/data/units.ts`, bản dịch `vi`/`en` mới trong `src/data/i18n/index.ts`.
  - Lõi chiến đấu & đạn vật lý trong `src/core/projectile.ts`, `src/core/types.ts`, `src/core/unit.ts`, `src/core/building.ts`, `src/core/world.ts`:
    - Tam giác khắc chế `×1.5` (`Bộ binh` đánh `Kỵ binh` 12, `Kỵ binh` đánh `Cung thủ` 15, `Cung thủ` bắn `Bộ binh` 9).
    - Tên bay vật lý đường thẳng có kiểm tra va chạm quét đoạn (`distancePointToSegment` & `segmentIntersectsBuilding`): Kỵ binh chạy ngang có thể né tên; tên không bao giờ gây sát thương đồng đội.
    - Tự động tấn công (`aggroRange = 6.5`, dây xích đuổi `9.5`) cho quân chiến đấu đứng nhàn, còn Dân luôn thụ động trừ khi người chơi ra lệnh `attack` trực tiếp.
    - Chế độ `Attack-Move (A)`: hành quân về đích, gặp địch dọc đường dừng lại tiêu diệt rồi tiếp tục đi tới đích.
    - Tháp canh hoàn thiện (`tower`) tự động bắn tên vào địch gần nhất trong tầm `6` ô; móng tháp chưa xây xong không bắn.
    - Điều kiện Thắng/Thua (`MatchOutcome`): phá huỷ Nhà chính hoàn thiện cuối cùng của địch → Thắng (kể cả khi địch đang có móng Nhà chính dở); mất Nhà chính cuối cùng hoặc bấm Đầu hàng (`surrender`) → Thua; đóng băng mô phỏng sau khi trận kết thúc.
  - Render, Input & UI:
    - `UnitRenderer` & `WorldEntityRenderer`: thanh máu trên đầu đơn vị, tia chém cận chiến, tên bay vật lý, vòng đánh dấu lệnh tấn công màu đỏ, vòng soi địch màu đỏ cho cả quân và nhà địch.
    - `SelectionController` & `MapScene`: chuột phải vào quân địch hoặc nhà địch để tấn công; phím `A` + chuột trái để `Attack-Move` (`Esc`/chuột phải để huỷ); bấm trái vào quân/nhà địch để soi chỉ số & máu trực tiếp (chỉ đọc, chặn mọi thao tác sinh quân/huỷ móng lên nhà địch); tự dọn ID quân đã chết khỏi vùng chọn.
    - `CommandPanel`, `MapHud`, `index.html`, `src/style.css`, `src/main.ts`: thẻ quân chiến đấu & soi địch (badge `Địch` đỏ, cập nhật HP tại chỗ), banner `Attack-Move`, nút `Đầu hàng` trên HUD (giữ `#hud-top` gọn 1 hàng `41px` ở `1280×712`), hộp thoại kết quả `CHIẾN THẮNG!` / `THẤT BẠI` kèm nút `Chơi lại`.
  - Unit tests (`tests/core/combat.test.ts` — 6 bộ test): khắc chế `×1.5` công thức & thực chiến, tên bay vật lý Kỵ binh né được & không bắn trúng đồng đội, auto-aggro quân chiến đấu vs Dân thụ động, `Attack-Move`, Tháp canh tự bắn trong tầm 6 & bỏ qua móng chưa xong, Thắng/Thua khi phá Nhà chính cuối cùng (kèm móng Nhà chính dở) & Đầu hàng + đóng băng tick.
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (10 file, **53/53 test pass**), `npm run build` (pass).
  - Tự kiểm thử trình duyệt (`npm run dev`, viewport `1280×712`): 0 lỗi console/JS; `#hud-top` gọn 1 hàng (`41px`) có nút `Đầu hàng`; bấm `Đầu hàng` → hiện modal `THẤT BẠI` → bấm `Chơi lại` reset sạch trận; xây Trại lính & sinh 2 Bộ binh (`5/5` dân số); test `A` bật/tắt banner `Attack-Move`; kéo camera sang căn cứ địch `(52, 9)`, bấm soi Nhà chính địch (`Nhà chính (Địch)`, `HP 2400/2400`, chỉ đọc); điều quân đánh tụt HP Nhà chính địch trực tiếp (`2400 → 1520 → 1423 → 1390 → 0`) → hiện modal `CHIẾN THẮNG!` và chụp ảnh nghiệm thu.
- **Còn lỗi:** Không có. *(Ghi chú minh bạch: trên trình duyệt chưa mở khoá nút lên Đời 2 để xây Trại cung/Chuồng ngựa/Tháp canh trực tiếp, nên cung thủ bắn tên vật lý né được, tam giác khắc chế `×1.5` giữa 3 binh chủng và Tháp canh tự bắn được kiểm chứng qua unit test tự động ở `tests/core/combat.test.ts`.)*

### Giai đoạn 6 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - **Cấu hình nhịp trận & dữ liệu mới (`src/data/ages.ts`, `src/data/wildlife.ts`, `src/data/ai.ts`, `src/data/resources.ts`, `src/data/buildings.ts`, `src/data/i18n/index.ts`, `KEHOACH.md`):**
    - Khởi đầu cả 2 bên: **5 Dân**, **Nhà chính `+8` dân số (`5/8`)**, tăng nhẹ tốc độ khai thác cơ bản `~1.3×` (`Gỗ 0.58/s`, `Quả 0.65/s`, `Vàng 0.58/s`, `Đá 0.52/s`).
    - Mở rộng tài nguyên Thực & Hệ sinh thái đối xứng: tăng lên **2 cụm bụi quả/bên** (`6` gần + `5` phụ), **1 hồ cá sát bờ đối xứng/bên** (`4` ổ cá `200` Thực/ổ, `0.78/s` ≈ `1.2×` hái quả), **Gà rừng** (`4` con gần TC) & **Vịt đồng** (`4` con ngoài, `100` Thực/con, mổ `0.91/s` ≈ `1.4×` hái quả), và **Sư tử** trung lập (`8` con rải đối xứng vùng giữa cách TC `≥ 15` ô, `45 HP`, `6 Công`, tầm vồ `4.5` ô, dây xích `8` ô, hạ xong để lại `120` Thực).
    - ESLint (`eslint.config.js`) bổ sung luật cấm `src/ai/**` import Phaser/render/ui/input giống `src/core/**`.
  - **Lõi Lên Đời 2 & Hệ sinh thái (`src/core/wildlife.ts`, `src/core/resource.ts`, `src/core/building.ts`, `src/core/unit.ts`, `src/core/types.ts`, `src/core/world.ts`):**
    - Lệnh `advanceAge` / `cancelAdvanceAge` tại Nhà chính (`500 Thực + 200 Vàng`, `60s`, khoá khi Nhà chính đang có hàng đợi sinh dân với thông báo `age_queue_blocked`, chặn sinh dân lúc đang lên đời, huỷ hoàn `100%`, lên xong mở khoá công trình Đời 2, cộng `+10%` máu tối đa + máu hiện tại & `+10%` công cho cả quân đang sống lẫn quân sinh sau, chỉ báo `age_2_reached` cho phe vừa lên đời).
    - Câu cá ven bờ (giữ nguyên ô nước không đi qua được khi cạn cá), săn Gà/Vịt (`hunt`) tạo xác thịt không chặn đường & dân tự mổ + tự tìm con gần đó; lính đứng yên tuyệt đối không tự bắn Gà/Vịt; Sư tử tự vồ cả người chơi lẫn AI, dân bị vồ tự đánh trả tự vệ, hạ xong rơi xác `120` Thực; bảo toàn 100% tài nguyên (`wildlifeGenerated` trong `getResourceAccounting()`).
  - **Máy đối thủ AI không gian lận & tự trinh sát (`src/ai/AiController.ts`, `src/ai/index.ts`):**
    - Chỉ phát `Command` chuẩn qua `world.enqueueCommand`, không cộng tài nguyên ngầm, không đọc thẳng `map.spawns[0]` — tự cử quân trinh sát quét bản đồ qua bộ nhớ tầm nhìn (`AiMemory`, sẵn sàng ghép Fog of War ở GĐ 7).
    - Tự quản lý kinh tế (Gà/Vịt, Quả, Cá, Gỗ, Vàng, Ruộng Đời 2), xây Nhà dân chủ động, tự lên Đời 2 hợp lệ, xây Trại lính + Trại cung + Chuồng ngựa (+ Tháp canh), phản xạ thủ nhà + sửa Nhà chính (chỉ kéo dân đánh khi hết sạch lính mà Nhà chính bị đánh), và **đánh sang từng đợt quân hỗn hợp ngay từ sau phút thứ 5 (`5 → 8 → 12` quân)**.
  - **Render, Điều khiển & UI (`WorldEntityRenderer.ts`, `UnitRenderer.ts`, `SelectionController.ts`, `MapScene.ts`, `CommandPanel.ts`, `MapHud.ts`, `index.html`, `src/style.css`, `src/main.ts`):**
    - Vẽ ổ cá lấp lánh trên nước, xác thịt săn được, Gà/Vịt/Sư tử sắp xếp chiều sâu isometric cùng đơn vị, thanh tiến độ Lên Đời 2 màu vàng trên Nhà chính người chơi (ẩn trên Nhà chính AI).
    - Chuột phải vào Gà/Vịt/Sư tử để săn/đánh, chuột trái để soi HP & chỉ số; hiện nhãn `Đời 1`/`Đời 2` trên HUD (vẫn gọn 1 hàng `41px` ở `1280×712`), nút **Lên Đời 2** + thanh tiến độ & nút **Huỷ (hoàn 100%)** trong bảng lệnh Nhà chính.
  - **Unit tests (13 file, 60/60 test pass):**
    - `tests/core/age.test.ts` (2 bộ test): khoá hàng đợi sinh dân, chặn sinh dân lúc lên đời, huỷ hoàn 100%, thưởng `+10%` HP/ATK & mở công trình Đời 2.
    - `tests/core/wildlife.test.ts` (4 bộ test): đối xứng `5/8` & hệ sinh thái, câu cá ven bờ, săn Gà/Vịt bảo toàn tài nguyên & lính không bắn Gà/Vịt, Sư tử vồ + dân tự vệ + xác `120` Thực.
    - `tests/ai/ai.test.ts` (1 bộ test mô phỏng 15 phút): xác nhận AI xây nhà, lên Đời 2, tự trinh sát thấy căn cứ người chơi, phát động đợt tấn công sau phút 5, đánh vào Nhà chính người chơi và **sai số tài nguyên = 0 (không gian lận)**.
  - **Tự kiểm tra:** `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (**60/60 pass**), `npm run build` (pass).
  - **Tự kiểm thử trình duyệt (`npm run dev`, viewport `1280×712`):** 0 lỗi console/JS; `#hud-top` gọn 1 hàng (`41px`) có `5/8`, `Đời 1` và `Đầu hàng`; bấm Nhà chính kiểm tra nút `Lên Đời 2` bị khoá + báo `age_queue_blocked` khi đang có hàng đợi Dân, huỷ hàng đợi thì mở khoá lại; bật `10×` để yên hoàn toàn → ~40s thật (~6.5 phút game) quân AI đã trinh sát xong, tràn sang diệt hết 5 dân và đánh tụt HP Nhà chính người chơi (`2400 → 1912 → 776 → 695 → 227 → 0`) → phút ~10.2 game hiện modal `THẤT BẠI` và chụp ảnh nghiệm thu.
- **Còn lỗi:** Không có. *(Ghi chú minh bạch: trên trình duyệt mới trực tiếp kiểm tra khởi đầu `5/8` + `Đời 1`, khoá nút Lên Đời 2 khi đang sinh dân, hiển thị hồ cá/gà/sư tử, và để AI tự đánh sập Nhà chính người chơi; các luồng chi tiết câu cá cạn, mổ xác Gà/Vịt/Sư tử, dân tự vệ trước Sư tử, hoàn 100% khi huỷ Lên Đời 2 và thưởng `+10%` HP/ATK được kiểm chứng qua unit test tự động ở `tests/core/age.test.ts` và `tests/core/wildlife.test.ts`.)*
- **Bổ sung sau GĐ 6 — Menu thiết lập, Nerf AI 3 độ khó, Đa phe (1–3 Bot), 4 Cỡ bản đồ & Lên Đời 2 bằng 500 Thực (2026-12-29):**
  - **Lên Đời 2 (`src/data/ages.ts`):** bỏ yêu cầu Vàng → chỉ còn **500 Thực (`0 Vàng`)**, giữ nguyên 60s, hoàn 100% khi huỷ và thưởng `+10%` HP & Công.
  - **Nerf AI & 3 độ khó không gian lận (`src/data/ai.ts`, `src/ai/AiController.ts`):**
    - `Dễ`: nhịp 1.5s, tối đa 7/10 dân, 1 nhà quân, đánh nhẹ từ phút `10:00` (`3 → 4 → 6` quân, giãn cách 150s).
    - `Thường` *(mặc định mới)*: nhịp 1.0s, tối đa 9/12 dân, 2 nhà quân, đánh cân bằng từ phút `7:30` (`4 → 6 → 9` quân, giãn cách 120s).
    - `Khó`: giữ bản AI rát cũ (nhịp 0.5s, 11/16 dân, 3 nhà quân + Tháp canh, đánh từ phút `5:00`, `5 → 8 → 12` quân).
    - Hỗ trợ đồng minh (`areAllies` / `areEnemies`) và tự điều chỉnh điểm trinh sát theo 4 cỡ bản đồ.
  - **Đa bên (1–3 Bot), Đội/Liên minh, Màu cờ, 4 Cỡ bản đồ & Chế độ Xem tiếp (`src/data/match.ts`, `src/core/map.ts`, `src/core/resource.ts`, `src/core/wildlife.ts`, `src/core/world.ts`):**
    - Mở rộng `PlayerId = 0 | 1 | 2 | 3`, 6 màu cờ động (`UnitRenderer`, `WorldEntityRenderer`), chọn `Đội 1..4` hoặc `Tự do (FFA)`.
    - 4 cỡ bản đồ: `Nhỏ (48×48)`, `Vừa (64×64)`, `Lớn (96×96)`, `Rất lớn (128×128)` với chia chunk texture `<= 2048px` trong `MapScene` để tránh vượt giới hạn WebGL.
    - Loại từng bên khi mất Nhà chính cuối (dọn sạch quân/nhà còn sót); nếu người chơi bị loại khi đồng minh AI còn sống → bật banner **Chế độ theo dõi** (`#spectator-banner`), thắng chung cuộc nếu đồng minh thắng.
  - **Màn hình Menu (`src/ui/MainMenu.ts`, `src/ui/MapHud.ts`, `src/main.ts`, `index.html`, `src/style.css`):**
    - Mở web vào thẳng Menu (mặc định `1v1 • Thường • Vừa 64×64`), có nút chọn nhanh (`1v1`, `2v2`, `1v3`, `Hỗn chiến 4`), Seed ngẫu nhiên, chỉnh độ khó chung & riêng từng bot, kiểm tra lỗi tất cả cùng 1 phe; nút `Menu` trên HUD tạm dừng/quay lại trận và nút `Về Menu` trên bảng Thắng/Thua.
  - **Kiểm tra:** `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (14 file, **65/65 test pass**, gồm `tests/core/match_setup.test.ts`), `npm run build` (pass).
  - **Chơi thử trình duyệt (`1280×712`, `0` lỗi console):** kiểm tra mặc định Menu, kiểm tra chặn lỗi khi 4 bên cùng `Đội 1`, chọn nhanh `2v2` + `Rất lớn (128×128)` + `Dễ` chung + Bot 2 `Thường` → vào trận thành công, `#hud-top` gọn 1 hàng (`41px`), bấm Nhà chính xác nhận `Lên Đời 2` tốn đúng `500 Thực` (không cần Vàng), kiểm tra `Menu` → `Quay lại trận đang chơi`, phát hiện và sửa ngay lỗi bấm `Về Menu` từ bảng Đầu hàng không đóng bảng kết quả cũ rồi xác nhận lại sạch hoàn toàn kèm ảnh chụp màn hình.
  - **Đồng hồ trận đấu giữa màn hình & chuyển bảng thông số xuống góc dưới trái (2026-12-29):**
    - Đặt đồng hồ `#hud-timer-panel` (`MM:SS` → `HH:MM:SS`, `tabular-nums`, kèm nhãn tốc độ `1×..10×`) đúng tâm ngang phía trên bằng lưới 3 cột `#hud-top` (`639.99px` trên màn `1280px`, cao `32px`), đếm theo giờ trong game (`tick / 20`), tự dừng khi mở Menu/hết trận và tự reset `00:00` khi chơi trận mới.
    - Chuyển cụm `Đang chọn | Đang trỏ | Thu phóng | Tốc độ` xuống `#hud-bottom` (góc dưới bên trái, xếp gọn ngay trên dòng hướng dẫn phím tắt) và nới rộng ô `Đang trỏ` để không bị cắt chữ.
    - Kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (15 file, **67/67 test pass**, gồm `tests/ui/timer.test.ts`), `npm run build` (pass), và chơi thử trình duyệt (`0` lỗi console, tua `4×` tăng `00:02 → 00:10`, mở Menu đứng im `02:12`, chụp ảnh nghiệm thu sạch không đè UI).
  - *(Ghi chú minh bạch: chế độ theo dõi khi đồng minh gánh thắng 2v2, đồng minh không bắn nhau và so sánh nhịp AI `Dễ / Thường / Khó` không gian lận chạy dài được kiểm chứng qua unit test tự động ở `tests/core/match_setup.test.ts`; chuyển định dạng `HH:MM:SS` từ phút 60 trở lên được kiểm chứng ở `tests/ui/timer.test.ts`.)*
- **Việc tiếp theo:** Giai đoạn 7 — Sương mù 3 trạng thái (Chưa khám phá → Đã khám phá → Đang thấy), Minimap tương tác (bấm/kéo nhảy camera, chuột phải điều quân), phím tắt chọn dân rảnh (`.`) và tạm dừng (`P`).

### Giai đoạn 7 — Hoàn thành code & unit test (chưa tự test trình duyệt do hết quota `flash`) (2026-12-30)
- **Đã xong:**
  - **Cấu hình tầm nhìn & Sương mù (`src/data/vision.ts`, `src/data/match.ts`, `src/data/i18n/index.ts`):**
    - Tầm nhìn cho toàn bộ đơn vị (`Dân 6`, `Bộ binh 7`, `Cung thủ 8`, `Kỵ binh 9`) và công trình (`Nhà chính 10`, `Tháp canh 9`, công trình thường `6`, móng dở `4`), chu kỳ cập nhật sương mù `5 Hz` (`updateIntervalTicks = 4`), lộ kẻ tấn công ngoài tầm nhìn `2.0s` (bán kính `2.5` ô), chấm đỏ báo bị đánh `4.5s` (gộp bán kính `7` ô).
    - Thêm 3 chế độ Sương mù vào `MatchConfig` và màn hình Menu (`src/ui/MainMenu.ts`): `Sương mù chuẩn` *(mặc định)*, `Đã khám phá` (thấy địa hình & mỏ, vẫn giấu quân/nhà địch), `Mở toàn bản đồ` (công bằng cho cả người chơi lẫn AI).
  - **Lõi Sương mù 3 trạng thái (`src/core/fog.ts`, `src/core/projectile.ts`, `src/core/world.ts`, `src/ai/AiController.ts`):**
    - 3 trạng thái ô: `FOG_UNEXPLORED` (tối đen) → `FOG_EXPLORED` (xám mờ, nhớ địa hình, mỏ tài nguyên và bóng nhà địch lần cuối thấy, chỉ xoá bóng khi trinh sát lại) → `FOG_VISIBLE` (thấy trực tiếp).
    - Chia sẻ tầm nhìn đồng minh (`2v2` & chế độ theo dõi), tự mở toàn bản đồ khi trận kết thúc, tự lộ kẻ bắn lén ngoài tầm nhìn `2s` kèm phát cảnh báo giao tranh khi đơn vị/công trình bị đánh.
    - `AiController` đọc trực tiếp từ hệ thống `FogOfWarSystem` chung của `GameWorld`, không gian lận tầm nhìn.
    - Hàm `world.getIdleVillagers(playerId)` liệt kê dân rảnh theo thứ tự ID tăng dần.
  - **Render Sương mù & chống lộ thông tin (`src/render/FogRenderer.ts`, `src/render/WorldEntityRenderer.ts`, `src/render/MapScene.ts`):**
    - `FogRenderer` (depth `22`, viewport culling theo 4 góc màn hình) phủ sương mù lên địa hình/mỏ/bóng nhà mà không vẽ thừa ngoài khung hình; `WorldEntityRenderer` vẽ bóng mờ nhà địch (`drawGhostBuilding`) không kèm thanh máu ở vùng đã khám phá.
    - Chặn lộ thông tin triệt để trong `MapScene`: ẩn quân/nhà/động vật/mũi tên địch ngoài tầm nhìn khỏi cả render lẫn chọn/soi; rê chuột vào ô chưa khám phá chỉ hiện `(tx, ty) • Chưa khám phá`; tự bỏ soi nếu quân/nhà địch đi khuất vào sương mù; chuột phải vào vùng chưa khám phá không tự bám vào nhà/mỏ ẩn.
  - **Minimap hình thoi góc dưới-phải (`src/ui/Minimap.ts`, `index.html`, `src/style.css`, `src/main.ts`):**
    - Canvas `224×126` góc dưới-phải vẽ sương mù 3 trạng thái, mỏ tài nguyên đã khám phá, bóng nhà & công trình, quân đang thấy theo màu cờ, vòng đỏ nhấp nháy báo bị đánh và khung camera trắng.
    - Bấm/kéo chuột trái trên Minimap để nhảy/kéo camera tức thì; chuột phải để ra lệnh di chuyển / `Attack-Move` / đặt điểm tập kết. Đẩy `#command-panel` sang bên trái Minimap (`right: 250px; width: 312px`) tránh chồng lên `#hud-bottom`.
  - **Phím tắt dân rảnh (`.`) & Tạm dừng chặt (`P`) (`src/input/SelectionController.ts`, `src/ui/MapHud.ts`, `src/render/MapScene.ts`):**
    - Nhấn `.` hoặc bấm nút **`Rảnh: N (.)`** (trên thanh tài nguyên trái, nổi vàng khi `N > 0`) để xoay vòng từng dân rảnh và nhảy camera tới; nhấn `Shift+.` chọn toàn bộ dân rảnh.
    - Nhấn `P` hoặc nút **`⏸/▶`** trên đồng hồ giữa màn hình để đóng băng mô phỏng & đồng hồ, hiện nhãn `TẠM DỪNG` + banner `#pause-banner`, vẫn cho kéo/zoom camera tự do nhưng khoá toàn bộ thao tác chọn/xây/ra lệnh cho đến khi bấm `P` tiếp tục; không đụng độ khi mở Menu.
  - **Tự kiểm tra tự động:**
    - `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (16 file, **75/75 test pass**, gồm 8 test mới trong `tests/core/fog.test.ts`), `npm run build` (pass).
- **Chưa kiểm tra / Ghi chú minh bạch:**
  - Bước **tự mở trình duyệt chơi thử & chụp ảnh nghiệm thu** chưa chạy được do browser subagent (model `flash`) gặp lỗi hết quota (`Individual quota reached`). Toàn bộ logic Sương mù, chia sẻ tầm nhìn, bóng nhà địch, lộ kẻ bắn lén + cảnh báo giao tranh, mở bản đồ khi hết trận và danh sách dân rảnh đã được kiểm chứng qua unit test tự động ở `tests/core/fog.test.ts`; bố cục UI thực tế (Minimap, `#command-panel`, `#hud-top` 1 hàng, banner `P`) cần kiểm tra trực tiếp trên trình duyệt.
- **Việc tiếp theo:** Kiểm tra trực tiếp GĐ 7 trên trình duyệt (nếu phát hiện lỗi UI/sương mù thì sửa ngay), sau đó sang **Giai đoạn 8** (Sprite gốc, âm thanh Web Audio, cân bằng, tối ưu 200 đơn vị ≥ 50 FPS, deploy).

### Giai đoạn 8 — Hoàn thành code, sprite, âm thanh & tối ưu 200 quân (2026-12-30)
- **Đã xong:**
  - **Bộ Sprite Isometric Nguyên Bản 100% (`src/render/SpriteAtlasGenerator.ts`):**
    - Sinh sẵn 1 lần lúc khởi tạo lên các `Phaser.Textures.CanvasTexture` (không lấy asset AoE):
      - **4 loại quân × 6 màu cờ × 2 khung hoạt ảnh đi bộ** + tự lật hướng trái/phải theo hướng di chuyển (`Dân` đội nón lá cầm cuốc, `Bộ binh` mũ sắt/khiên tròn/giáo thép, `Cung thủ` áo choàng/ống tên/cung cong, `Kỵ binh` cưỡi chiến mã/thương + cờ đuôi nheo).
      - **3 loài thú hoang × 2 khung** (`Gà`, `Vịt`, `Sư tử`).
      - **8 công trình × 6 màu cờ** (`Nhà chính` 2 tầng tháp chuông, `Nhà dân`, `Kho`, `Ruộng` luống lúa, `Trại lính`, `Trại cung` có bia bắn tên, `Chuồng ngựa` có hàng rào & rơm, `Tháp canh` đá cao) + **móng giàn giáo** (`1×1`, `2×2`, `3×3`) + **bóng mờ nhà địch** (tái sử dụng texture có tint xám trong vùng Đã khám phá).
      - **8 loại tài nguyên** (`Cây rừng` tán nhiều tầng, `Bụi quả`, `Ổ cá` lấp lánh, `Mỏ vàng`, `Mỏ đá`, xác thịt Gà/Vịt/Sư tử).
  - **Tối ưu hiệu năng GPU & Lõi cho 200 đơn vị ≥ 50 FPS (`UnitRenderer.ts`, `WorldEntityRenderer.ts`, `FogRenderer.ts`, `fog.ts`, `world.ts`, `vite.config.ts`):**
    - Chuyển toàn bộ vẽ đơn vị, thú hoang, công trình, bóng ma và tài nguyên từ vẽ `Graphics` từng khung sang **GPU `Phaser.GameObjects.Image` pool** trong `Container` có sắp xếp chiều sâu isometric + **viewport culling** (loại bỏ hoàn toàn đối tượng ngoài màn hình).
    - Thêm `FogOfWarSystem.getVersion()` và tối ưu `FogRenderer`: bỏ qua vẽ lại hoàn toàn khi phiên bản sương mù và khung nhìn camera không đổi; gom vẽ 2 lượt theo màu (`Unexplored` / `Explored`).
    - Thêm chế độ **Test 200 quân (`setup200UnitBenchmark`, nút trong Menu và URL `?bench=200`)** thả 100 vs 100 quân hỗn hợp giao tranh ngay giữa bản đồ kèm bộ đo FPS thời gian thực (`#fps-badge`, bật/tắt bằng `F3`).
    - Tách chunk `phaser-vendor` riêng trong `vite.config.ts` (code game chỉ còn `73.21 kB` gzip, hết cảnh báo bundle lớn).
  - **Âm thanh Web Audio API nguyên bản (`src/audio/SoundEngine.ts`, `src/data/audio.ts`, `src/core/types.ts`, `src/core/world.ts`):**
    - 14 hiệu ứng âm thanh tổng hợp thuần Web Audio API (0 file ngoài, tự mở khoá sau click đầu, giới hạn voice & cooldown chống rè khi 200 quân đánh nhau): click UI, chọn quân/nhà, lệnh đi/tấn công, đặt móng, xây xong, sinh quân xong, báo lỗi, chém cận chiến, bắn tên, còi báo bị đánh, kèn Lên Đời 2, nhạc Thắng/Thua.
    - Hàng đợi sự kiện âm thanh thuần TypeScript `world.drainSoundEvents(0)` lọc theo Sương mù (không lộ tiếng xây/đánh ngoài tầm nhìn); bổ sung luật ESLint cấm `src/core` & `src/ai` import `src/audio`.
    - Nút bật/tắt tiếng (`🔊`/`🔇`) trên HUD và thanh trượt âm lượng lưu `localStorage` trong Menu.
  - **Menu & Kiểm tra cân bằng (`src/ui/MainMenu.ts`, `src/ui/MapHud.ts`, `src/data/i18n/index.ts`, `tests/core/perf.test.ts`):**
    - Bổ sung bảng tóm tắt **Khắc chế (×1.5) & Phím tắt nhanh**, thanh chỉnh âm lượng và nút **Test 200 quân (FPS)** ngay trong Menu.
    - Unit & benchmark tests (`tests/core/perf.test.ts` — 3 bộ test): mô phỏng 200 quân (100 vs 100) giao tranh 160 tick trong `1490ms` (~`9.3ms/tick`, dưới 19% tải thời gian thực ở 20 tick/giây), kiểm tra lọc âm thanh qua Sương mù, và kiểm tra toàn vẹn chỉ số cân bằng `src/data`.
  - **Tự kiểm tra tự động:** `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (**17 file, 78/78 test pass**), `npm run build` (pass, tách chunk sạch).
- **Bổ sung hoàn thiện sau GĐ 8 — Căn chỉnh Ruộng, 8 ngoại hình nghề Dân, Giáp thực & Thẻ thông tin quân kiểu AoE (2026-12-30):**
  - **Sửa Ruộng 2×2 bị lệch (`src/render/SpriteAtlasGenerator.ts`):** vẽ 7 luống cây theo toạ độ tham số hình thoi isometric `(u, v)` có `ctx.clip()` gọn tuyệt đối trong khung đất 2×2, không còn tràn mép dưới-trái.
  - **8 trang phục & công cụ nghề Dân lưu bền kiểu AoE (`src/data/units.ts`, `src/core/unit.ts`, `src/core/world.ts`, `src/render/SpriteAtlasGenerator.ts`, `src/render/UnitRenderer.ts`):** dân mới sinh tay không đầu trần (`none`), tự đổi trang phục & dụng cụ theo việc được giao và **giữ nguyên nghề gần nhất ngay cả khi đi lại hoặc đứng rảnh**: Làm ruộng (`farmer` — nón lá + cuốc), Chặt gỗ (`lumberjack` — quấn khăn lên đầu + rìu), Đào vàng/đá (`miner` — băng trán tối + cuốc chim), Xây/sửa nhà (`builder` — đầu trần + búa gỗ), Hái quả (`forager` — nón lá + tay không), Câu cá (`fisher` — nón lá + cần câu), Đi săn (`hunter` — băng da + giáo săn).
  - **Giáp thực cho quân (`src/data/units.ts`, `src/data/combat.ts`, `src/core/world.ts`):** thêm `armor` vào `UNIT_STATS` (`Dân: 0`, `Bộ binh: 1`, `Cung thủ: 0`, `Kỵ binh: 2`), trừ giáp thật vào sát thương cận chiến, mũi tên, tháp canh và sư tử với sàn tối thiểu `1` sát thương (`max(1, round(attack × counter) - armor)`).
  - **Thẻ thông tin quân kiểu AoE trong `#command-panel` (`src/ui/CommandPanel.ts`, `src/render/MapScene.ts`, `src/style.css`, `src/data/i18n/index.ts`):** hiển thị chân dung sprite 52×52 đúng màu cờ & nghề dân (`getUnitPortraitDataUrl`), thanh máu xanh/đỏ + chữ `HP` ngay dưới chân dung, tên nghề/đơn vị, chỉ số `⚔ Công`, `🛡 Giáp`, `🎯 Tầm` và dòng **Tài nguyên đang cầm** cập nhật trực tiếp theo thời gian thực (`Gỗ: 7/10`, `Tay không`, hoặc tổng tài nguyên khi chọn nhiều dân) mà không phá nút xây nhà.
  - **Bố cục chuẩn AoE 2 ở góc dưới-trái & thanh tiện ích khít Minimap góc dưới-phải (`index.html`, `src/ui/CommandPanel.ts`, `src/render/SpriteAtlasGenerator.ts`, `src/render/MapScene.ts`, `src/style.css`):**
    - Đặt `#command-panel` sát đáy góc dưới-trái (`left: 10px; bottom: 10px`), đảo chuẩn AoE 2: **Hộp trái (`.cmd-action-box`)** chứa lưới **4×2 ô vuông icon sprite** Xây nhà (Dân) hoặc ô vuông icon Sinh quân + icon vương miện vàng **Lên Đời 2** (`getAge2IconDataUrl`) + hàng đợi (tự ẩn khi chọn đối tượng chỉ xem), kèm **tooltip nổi custom tức thì (`#cmd-tooltip`)** hiện tên, phím tắt, giá từng tài nguyên có chấm màu (tự tô đỏ tài nguyên thiếu) và tác dụng; **Hộp phải sát cạnh (`.cmd-info-box`)** hiển thị chân dung sprite `48×48` đồng bộ 100% cho Dân, Lính, Công trình (gồm móng giàn giáo & màu cờ), Mỏ tài nguyên và Thú hoang.
    - Chuyển dòng tọa độ **Đang trỏ** và thanh **`Thu phóng | Tốc độ`** lên sát trên Minimap góc dưới-phải (`#hud-bottom-right`, khít chiều rộng `235px`), bỏ ô Đang chọn & dòng hướng dẫn phím tắt dài ở góc trái cho thoáng bản đồ.
  - **Chọn đối tượng ôm sát hình vẽ & Hoạt ảnh lao động / chiến đấu kèm hạt hiệu ứng (`src/input/picking.ts`, `src/input/SelectionController.ts`, `src/render/SpriteAtlasGenerator.ts`, `src/render/UnitRenderer.ts`, `src/render/MapScene.ts`, `src/data/config.ts`, `tests/input/picking.test.ts`):**
    - Thay hoàn toàn chọn bán kính rộng (`18px`) và tự chọn theo ô vuông bằng **hitbox ôm sát hình vẽ + ưu tiên vật vẽ phía trước** (`pickTopEntityAtScreen`, kiểm tra đúng hình thoi `2×2` cho Ruộng, `0px` hút thừa cho chuột trái, `+3px` đệm riêng cho chuột phải lên địch/thú di chuyển); tắt hẳn ô sáng vàng cố định khi bấm nền cỏ trống; quét khung xanh theo giao nhau hitbox hình vẽ quân.
    - Mở rộng bộ sprite GPU lên **4 khung (`0/1` đi bộ, `2` giơ vũ khí/dụng cụ, `3` bổ/đâm/thả cung)** cho đủ 8 nghề Dân & 3 binh chủng chiến đấu, tự xoay mặt đúng hướng mục tiêu đang chặt/đào/xây/đánh, kèm pool hạt nhẹ giới hạn `90` hạt (dăm gỗ, tia lửa vàng/đá, bụi xây, vụn đất ruộng, giọt nước câu cá và vệt chém cận chiến cong sắc nét).
  - **Lệnh xin tài nguyên trong trận bằng phím `Enter` (`src/core/cheat.ts`, `src/core/world.ts`, `src/data/resources.ts`, `src/ui/MapHud.ts`, `src/render/MapScene.ts`, `src/main.ts`, `index.html`, `src/style.css`, `tests/core/cheat.test.ts`):**
    - Nhấn `Enter` trong trận mở thanh gõ lệnh giữa-dưới (`#cheat-bar`, game vẫn chạy, tự khoá phím tắt game & camera lúc đang gõ; `Esc` đóng); hỗ trợ `food+N`, `wood+N`, `gold+N`, `stone+N`, `all+N` (không phân biệt hoa/thường, cho phép khoảng trắng quanh `+`, giới hạn số nguyên `1..100.000`), cập nhật ngay kho tài nguyên & nút xây/sinh quân kèm toast ngắn và hạch toán minh bạch qua `cheatGranted`.
  - **Tự kiểm tra tự động sau chỉnh sửa:** `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (**19 file, 89/89 test pass**, bổ sung 3 test lệnh xin tài nguyên ở `tests/core/cheat.test.ts`), `npm run build` (pass).
- **Chưa kiểm tra / Ghi chú minh bạch:**
  - Chưa chạy kiểm thử trình duyệt tự động bằng browser subagent do quota model `flash` đã chạm giới hạn trước đó. Cần mở trực tiếp trên trình duyệt thực tế (`https://nhanlv533.github.io/Game/` và `https://nhanlv533.github.io/Game/?bench=200`) để kiểm chứng trực quan luống Ruộng 2×2, 8 bộ trang phục dân, thẻ thông tin quân mới, âm thanh và FPS ≥ 50 ở cảnh 200 quân.
- **Việc tiếp theo:** Người dùng chơi thử bản hoàn thiện trên GitHub Pages (cả trận thường và `?bench=200`); nếu cần chỉnh cân bằng, âm lượng hay sửa chi tiết hình ảnh nào thì tinh chỉnh tiếp.
