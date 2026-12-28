# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Đã dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Hoàn thành | Bản đồ isometric 64×64, camera kéo & zoom, bấm sáng đúng ô + sửa lỗi HUD "—" |
| 2 | Hoàn thành | Chọn quân, A* + tách va chạm, nhóm quân Ctrl+1..9/1..9, nút toàn màn hình, chặn phím trình duyệt, sửa dừng đích bị chiếm (34 test) |
| 3 | Tiếp theo | 4 tài nguyên, dân khai thác và mang về |
| 4 | Chưa làm | Đặt móng, xây, sửa, trần dân số, hàng đợi sinh quân |
| 5 | Chưa làm | Chiến đấu, đạn vật lý, khắc chế, tháp, thắng/thua |
| 6 | Chưa làm | Máy đối thủ (tuân thủ sương mù, không gian lận) |
| 7 | Chưa làm | Sương mù 3 trạng thái, minimap, phím tắt, lên đời 2 |
| 8 | Chưa làm | Sprite gốc, âm thanh Web Audio, menu, cân bằng, deploy |

## Nhật ký chi tiết

### Giai đoạn 0 — Hoàn thành (2026-12-28)
- **Đã xong:** Dựng khung TypeScript strict, Vite (`base: './'`), Phaser 3, Vitest, ESLint (cấm `src/core` import Phaser), `SeededRng`, `FixedClock` 20 tick/giây, i18n `vi`/`en`, kiểm thử trình duyệt & chụp ảnh.
- **Còn lỗi:** Không có.

### Giai đoạn 1 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - `GameMap` 64×64 đối xứng cân bằng theo seed (`src/core/map.ts`), module toán isometric (`src/render/iso.ts`), `MapScene`, `CameraController`, `MapHud`, 11 test mới (`map.test.ts`, `iso.test.ts`).
  - Bật GitHub Pages tự động deploy qua `.github/workflows/deploy-pages.yml` (`https://nhanlv533.github.io/Game/`).
  - Sửa lỗi ô **Đang trỏ** hiển thị `"—"` lúc mới mở.
- **Còn lỗi:** Không có.

### Giai đoạn 2 — Hoàn thành + Hoàn thiện trước GĐ 3 (2026-12-28)
- **Đã xong:**
  - Chỉ số 4 loại đơn vị (`src/data/units.ts`), A\* 8 hướng chặn cắt góc (`src/core/pathfinding.ts`), chia slot đội hình BFS né ô đã bị đồng đội `idle` chiếm (`src/core/formation.ts`), mô phỏng fixed-tick 20/giây với spatial hash separation (`src/core/world.ts`).
  - **Sửa lỗi quân đi hoài khi đích bị đồng đội chiếm (kể cả cách đích ~2+ ô):** dùng tiến bộ đơn điệu `bestDistToWaypoint`, ưu tiên slot trống quanh đám đông, giới hạn số lần repath và tự dừng gọn về `idle` mà vẫn giữ thông suốt khe 1 ô.
  - **Nhóm quân & Toàn màn hình:** `Ctrl+1..9` (`event.code` + `preventDefault`) lưu nhóm, bấm `1..9` một lần chọn lại và nhảy camera tới tâm nhóm; thêm nút Toàn màn hình kèm `navigator.keyboard.lock()` / `unlock()`.
  - **Chặn xung đột phím tắt trình duyệt:** `Ctrl+-` / `Ctrl++` không zoom game; `Ctrl+S` gọi `preventDefault()` không mở hộp lưu trang và không dừng quân; mọi phím game bỏ qua khi giữ `Ctrl`/`Meta`/`Alt`.
  - Cố định chiều rộng ô HUD để thanh trên cùng giữ gọn 1 hàng không bị nhảy khi di chuột trên màn hình 1280px.
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (7 file, **34/34 test pass** — gồm test hồi quy đích bị cụm đồng đội chiếm >2 ô và **test stress 200 lệnh di chuyển ngẫu nhiên** toàn bộ 20 quân đều về `idle`), `npm run build` (pass).
  - Tự kiểm thử trình duyệt (`npm run dev`): 0 lỗi console/JS; đã thử `Ctrl+1` lưu nhóm, `Escape` bỏ chọn, kéo camera đi xa rồi bấm `1` nhảy camera về đúng 20 quân; xác nhận `Ctrl+-` / `Ctrl++` giữ nguyên `100%`, `+` thường tăng `115%`, `Ctrl+S` không mở hộp lưu trang; nút Toàn màn hình hoạt động không lỗi.
- **Còn lỗi:** Không có. *(Ghi chú minh bạch: `navigator.keyboard.lock()` phụ thuộc hỗ trợ từng trình duyệt và chỉ có hiệu lực khi thực sự vào fullscreen bằng thao tác người dùng trên trình duyệt máy thật — trong headless browser không đo được OS-level key lock.)*
- **Việc tiếp theo:** Giai đoạn 3 — 4 tài nguyên (Gỗ, Thực, Vàng, Đá), dân khai thác và mang về Nhà chính/Kho, tự lặp lại và tự tìm mỏ gần đó khi hết mỏ.
