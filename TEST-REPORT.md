# Báo cáo kiểm tra

## Đã kiểm tra

- `node --check` trên các module JavaScript chính (`main.js`, `world.js`, `entities.js`, `audio.js`, `data.js`, `textures.js`) và `vite.config.js`: **PASS**.
- Phân tích/transpile cú pháp TypeScript bằng TypeScript compiler API cho bốn module rig/scene: **PASS** (không thay thế type-check đầy đủ).
- Kiểm tra tên hàm âm thanh sau khi đổi `playOculus()` thành `playWindCrystal()`: **PASS**.
- Ảnh `screenshots/title-screen-preview.png`: **đã tạo**, kích thước 1440 × 900. Đây là ảnh preview tĩnh được dựng từ artwork `assets/cover.svg` và bố cục trang khởi đầu, không phải ảnh chụp runtime WebGL.

## Chưa thể xác minh trong môi trường hiện tại

- `npm install` không tải được package vì môi trường không phân giải/kết nối được máy chủ npm (`three`, `vite`). Vì vậy không thể chạy `npm run build` hoặc mở game WebGL thực tế tại đây.
- `tsc --noEmit` đã được chạy; các lỗi báo đều là không tìm thấy module `three` và `three/addons/controls/OrbitControls.js` do dependency chưa được cài, chưa phải xác nhận type-check thành công.
- Chưa thể chụp ảnh runtime của Rig Lab hoặc game đang chạy. Ảnh preview tĩnh không thay thế kiểm thử tương tác.

## Kiểm tra sau khi giải nén trên máy có Internet

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

Mở URL Vite được in ra trong terminal. Vào game nhấn `V` hoặc mở nút `Spine Rig Lab` để kiểm tra rig, preset, target marker và các công tắc debug.
