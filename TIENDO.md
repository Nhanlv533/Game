# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Đã dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Hoàn thành | Bản đồ isometric 64×64, camera kéo & zoom, bấm sáng đúng ô + sửa lỗi HUD "—" |
| 2 | Hoàn thành | Chọn quân (bấm, khoanh vùng), chuột phải di chuyển, A* + tách va chạm 20 quân |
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
  - Đã bật GitHub Pages tự động deploy qua `.github/workflows/deploy-pages.yml` (`https://nhanlv533.github.io/Game/`).
  - Đã sửa lỗi nhỏ ô **Đang trỏ** hiển thị `"—"` lúc mới mở (chỉ hiện `"Ngoài bản đồ"` khi chuột nằm trong canvas ngoài rìa bản đồ).
- **Còn lỗi:** Không có.

### Giai đoạn 2 — Hoàn thành (2026-12-28)
- **Đã xong:**
  - Chỉ số 4 loại đơn vị chuẩn trong `src/data/units.ts`, cấu hình di chuyển/chọn quân trong `src/data/config.ts`, từ điển i18n song ngữ `vi`/`en`.
  - Lõi thuần TS (`src/core/`): `unit.ts`, `pathfinding.ts` (A\* 8 hướng Octile, chặn cắt góc chéo, rơi về ô đi được gần nhất khi click vật cản, làm mượt đường đi bảo toàn khe 1 ô), `formation.ts` (chia slot đội hình BFS cùng miền liên thông, ưu tiên quân đầu đi vào slot sâu), `world.ts` (`GameWorld` chạy 20 tick/giây, `Command` `move`/`stop`, lực tách spatial hash 2×2 ô, trượt mép AABB vật cản, đứng yên tuyệt đối không rung sau khi tới đích).
  - Render & Input: `UnitRenderer` (4 hình khối phân biệt Dân / Bộ binh / Cung thủ / Kỵ binh, sắp xếp chiều sâu theo `x + y`, vòng chọn, hiệu ứng chuột phải), `SelectionController` (click, `Shift+click`, double-click cùng loại, kéo khung khoanh vùng, chuột phải di chuyển, phím `S` dừng, `Escape` bỏ chọn), cập nhật `CameraController` chuyển pan bàn phím sang 4 phím Mũi tên.
  - Unit & stress tests: `tests/core/pathfinding.test.ts` (6 test) và `tests/core/movement.test.ts` (5 test nặng gồm 20 quân đi vòng vật cản, **20 quân qua khe rộng 1 ô không kẹt**, **đứng yên 100 tick không rung/không đẩy nhau**, **ra lệnh liên tục khi đang đi**, lệnh `stop` và kiểm tra quyền sở hữu `playerId`).
  - Tự kiểm tra: `npm run lint` (0 lỗi), `npm run typecheck` (0 lỗi), `npm test` (7 file, 32/32 test pass), `npm run build` (pass).
  - Tự kiểm thử trình duyệt (`npm run dev`): 0 lỗi console/JS; xác nhận ô **Đang trỏ** = `"—"` lúc mới mở, kéo khung chọn đủ **20 quân**, chuột phải đi vòng rừng/đá, đổi lệnh liên tục giữa chừng, phím `S` dừng ngay lập tức, đứng gọn không chồng lên nhau.
- **Còn lỗi:** Không có. *(Lưu ý minh bạch: double-click chọn cùng loại và `Shift+click` chưa tự bấm riêng trên trình duyệt — mới kiểm tra click/kéo khung/chuột phải/phím `S`; hiệu ứng vòng tròn chuột phải kéo dài 420ms nên không hiện trong khung hình chụp trễ sau click.)*
- **Việc tiếp theo:** Giai đoạn 3 — 4 loại tài nguyên (Gỗ, Thực từ bụi quả, Vàng, Đá), Kho/Nhà chính nhận tài nguyên, dân tự lặp khai thác & mang về, hết mỏ tự tìm mỏ cùng loại gần đó.
