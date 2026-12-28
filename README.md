# Vương Triều / Realm of Ages

Game chiến thuật thời gian thực (RTS) góc nhìn isometric 2D chạy trên trình duyệt web, xây dựng bằng TypeScript, Vite, Phaser 3 và Vitest.

- Kế hoạch & thiết kế chi tiết: [KEHOACH.md](./KEHOACH.md)
- Theo dõi tiến độ từng giai đoạn: [TIENDO.md](./TIENDO.md)

## Lệnh phát triển
```bash
npm install
npm run dev        # Chạy máy chủ phát triển
npm test           # Chạy unit test (Vitest)
npm run lint       # Kiểm tra ESLint (kèm luật cấm core import Phaser)
npm run typecheck  # Kiểm tra TypeScript strict
npm run build      # Build web tĩnh ra thư mục dist/
```