# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Đã dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Hoàn thành | Bản đồ isometric 64×64, camera kéo & zoom, bấm sáng đúng ô + unit test |
| 2 | Tiếp theo | Chọn đơn vị (bấm, khoanh vùng), đi chuột phải, A* + separation |
| 3 | Chưa làm | 4 tài nguyên, dân khai thác và mang về |
| 4 | Chưa làm | Đặt móng, xây, sửa, trần dân số, hàng đợi sinh quân |
| 5 | Chưa làm | Chiến đấu, đạn vật lý, khắc chế, tháp, thắng/thua |
| 6 | Chưa làm | Máy đối thủ (tuân thủ sương mù, không gian lận) |
| 7 | Chưa làm | Sương mù 3 trạng thái, minimap, phím tắt, lên đời 2 |
| 8 | Chưa làm | Sprite gốc, âm thanh Web Audio, menu, cân bằng, deploy |

## Nhật ký chi tiết

### Giai đoạn 0 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Lưu bản kế hoạch và các quyết định thiết kế đã chốt vào `KEHOACH.md`, cập nhật `README.md`.
  - Dựng dự án TypeScript (`strict`), Vite (`base: './'`), Phaser 3, Vitest, ESLint (có luật cấm `src/core/**` import `phaser` hoặc phụ thuộc `render`/`ui`/`input`).
  - Tạo cấu trúc thư mục đầy đủ: `src/{core,render,input,ui,ai,data}`, `src/data/i18n/`, `tests/`.
  - Hiện thực các thành phần lõi đầu tiên: `SeededRng` (Mulberry32 theo seed), `FixedClock` (20 tick/giây tách FPS), khung kiểu `Command`, hằng số trong `src/data/config.ts`, từ điển song ngữ `vi`/`en` trong `src/data/i18n/index.ts`, và `BootScene` tối giản bằng Phaser 3.
  - Đã tự kiểm tra đầy đủ: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (3 file / 10 test pass), `npm run build` (build tĩnh thành công ra `dist/`).
  - Đã tự mở trình duyệt kiểm tra `npm run dev`: 0 lỗi console, 0 lỗi JS, canvas Phaser hiển thị sắc nét, tick lõi tăng đều 20 tick/giây, nút chuyển ngôn ngữ `VI / EN` cập nhật tức thì cả DOM lẫn canvas.
- **Còn lỗi:** Không có.

### Giai đoạn 1 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Bộ sinh bản đồ phẳng 64×64 thuần TS theo seed (`src/core/map.ts`) với 4 loại địa hình (`grass`, `forest`, `water`, `cliff`), đối xứng cân bằng 2 bên, vùng trống quanh 2 điểm xuất phát và bảo đảm có đường thông suốt (BFS).
  - Module toán học isometric thuần TS (`src/render/iso.ts`): chuyển đổi chính xác `grid ↔ world ↔ screen ↔ tile`, kéo camera bám 1:1 theo chuột ở mọi mức zoom (`panCameraByScreenDelta`), zoom neo theo vị trí trỏ chuột (`zoomCameraAtScreenPoint`) trong `[0.4, 2.2]`, kẹp biên camera.
  - `MapScene` (`src/render/MapScene.ts`) vẽ bản đồ 64×64 isometric lên 2 `CanvasTexture` tĩnh (tối ưu 2 draw call, tương thích mọi GPU WebGL) cùng lớp overlay highlight ô đang trỏ và ô đang chọn.
  - `CameraController` (`src/input/CameraController.ts`): chuột trái chọn ô, chuột giữa hoặc `Space + kéo chuột trái` di camera, phím `WASD` / mũi tên, kéo viền màn hình (bật/tắt), cuộn chuột hoặc phím `+`/`-` zoom, phím `H` về căn cứ.
  - `MapHud` (`src/ui/MapHud.ts`): hiển thị ô đã chọn + địa hình, ô đang trỏ, mức zoom `%`, nút `+`/`-`, nút về căn cứ, nút bật/tắt kéo viền và nút đổi ngôn ngữ `VI / EN`.
  - Unit tests mới: `tests/core/map.test.ts` (5 test) và `tests/render/iso.test.ts` (6 test phủ kín 4 ô góc/rìa, điểm ngoài rìa trả `null`, zoom min `0.4` / chuẩn `1.0` / max `2.2`, zoom neo trỏ chuột và kéo camera).
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (5 file, 21/21 test pass), `npm run build` (pass).
  - Tự kiểm thử trên trình duyệt (`npm run dev`): 0 lỗi console/JS; đã thử bấm chọn ở 100% (`(10, 53)`), zoom tối đa 220% (`(13, 55)`), kéo camera + zoom tối thiểu 40% (`(17, 48)`), đổi ngôn ngữ `VI / EN` và kiểm tra ảnh chụp màn hình xác nhận ô sáng khớp chính xác vị trí bấm.
- **Còn lỗi:** Không có. (Chưa kiểm thử trực tiếp hành vi kéo viền màn hình bằng di chuột thực tế trên trình duyệt — mới kiểm tra trạng thái nút bật/tắt; logic nằm trong `CameraController.update`.)
- **Việc tiếp theo:** Giai đoạn 2 — Chọn đơn vị (bấm, khoanh vùng), di chuyển bằng chuột phải, tìm đường A* trên lưới + lực tách (separation) cho 20 quân đi vòng vật cản không kẹt, không chồng lên nhau.
