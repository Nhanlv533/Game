# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Hoàn thành | Bản đồ isometric 64×64, camera kéo & zoom, bấm sáng đúng ô + sửa lỗi HUD "—" |
| 2 | Hoàn thành | Chọn quân, A* + tách va chạm, nhóm quân Ctrl+1..9/1..9, nút toàn màn hình, chặn phím trình duyệt |
| 3 | Hoàn thành | Nhà chính 3×3 & 4 tài nguyên đối xứng, dân khai thác/xếp hàng/nộp đồ/tự tìm mỏ mới, bảo toàn 100% (40 test) |
| 4 | Tiếp theo | Đặt móng, xây, sửa, trần dân số, hàng đợi sinh quân |
| 5 | Chưa làm | Chiến đấu, đạn vật lý, khắc chế, tháp, thắng/thua |
| 6 | Chưa làm | Máy đối thủ (tuân thủ sương mù, không gian lận) |
| 7 | Chưa làm | Sương mù 3 trạng thái, minimap, phím tắt, lên đời 2 |
| 8 | Chưa làm | Sprite gốc, âm thanh Web Audio, menu, cân bằng, deploy |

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
- **Việc tiếp theo:** Giai đoạn 4 — Đặt móng, xây dựng & sửa công trình, giới hạn dân số (tối đa 50), hàng đợi sinh quân (tối đa 5/nhà) + rally point, và trả Player 0 về đúng 3 Dân khởi điểm.
