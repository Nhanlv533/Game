# Tiến độ dự án — Vương Triều / Realm of Ages

## Tổng quan giai đoạn
| GĐ | Trạng thái | Ghi chú |
|---|---|---|
| 0 | Hoàn thành | Đã dựng project, lint, test, build, kiểm thử trình duyệt & chụp ảnh |
| 1 | Tiếp theo | Bản đồ isometric 64×64, camera kéo và zoom |
| 2 | Chưa làm | Chọn đơn vị, đi chuột phải, A* + separation |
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
  - Đã tự mở trình duyệt kiểm tra `npm run dev`: 0 lỗi console, 0 lỗi JS, canvas Phaser hiển thị sắc nét, tick lõi tăng đều 20 tick/giây, nút chuyển ngôn ngữ `VI / EN` cập nhật tức thì cả DOM lẫn canvas (đã phát hiện & sửa lỗi gọi `setLocale` trước khi `BootScene.create()` chạy và lỗi 404 `favicon.ico` trong lúc kiểm thử).
- **Còn lỗi:** Không có. (Lưu ý nhẹ: Vite cảnh báo kích thước bundle Phaser > 500 kB khi build — bình thường với Phaser 3, sẽ tối ưu tách chunk ở GĐ 8 nếu cần.)
- **Việc tiếp theo:** Giai đoạn 1 — Bản đồ isometric 64×64, sinh địa hình cân bằng theo seed, camera kéo (chuột giữa / WASD / mũi tên / viền màn hình) & zoom theo trỏ chuột, bấm chọn sáng đúng ô ở mọi mức zoom.
