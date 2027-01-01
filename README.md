# Phong Lữ Hành — Ba Đảo Gió

Game hành động phiêu lưu 3D chạy trên trình duyệt, xây dựng bằng **Three.js + JavaScript ES Module + Vite**. Dự án giữ vòng lặp khám phá, chiến đấu, thu thập và đội hình từ bản gốc do người dùng cung cấp, đồng thời bổ sung hệ thống rig thân trên có quán tính và một khu vực kiểm tra chuyển động trực quan.

Đây là thế giới giả tưởng nguyên bản với tên vùng đất, nhân vật proxy, địa danh và hình ảnh tự tạo; không chứa mô hình nhân vật, bản đồ hay tệp hình ảnh trích xuất từ trò chơi thương mại khác.

## Chạy trên máy tính

Yêu cầu Node.js 20 trở lên.

```bash
npm install
npm run dev
```

Mở URL Vite in trong terminal (mặc định `http://localhost:5173`). Để tạo bản tĩnh:

```bash
npm run typecheck
npm run build
npm run preview
```

Bản phát hành nằm trong `dist/`. Có thể triển khai thư mục `dist/` lên GitHub Pages bằng GitHub Actions hoặc dịch vụ host tĩnh tương thích.

## Điều khiển game

| Phím / thao tác | Chức năng |
| --- | --- |
| `W A S D` | Di chuyển |
| `Shift` | Chạy nhanh / lướt |
| `Space` | Nhảy / bung cánh lượn khi đang ở trên không |
| Kéo chuột | Xoay camera |
| Cuộn chuột | Zoom |
| Chuột trái / `J` | Đánh thường |
| `E` / `Q` | Kỹ năng / kỹ năng nộ |
| `1`–`4` | Đổi nhân vật trong đội |
| `F` | Tương tác |
| `G` / `C` / `M` / `T` | Cầu nguyện / đội hình / bản đồ / đổi thời gian |
| `V` | Mở Spine Rig Lab |

Điện thoại có joystick cảm ứng và các nút hành động trên màn hình.

## Spine Rig — kiến trúc module

```text
src/
├── rig/
│   ├── SpineRig.ts          # Bone chain, Skeleton, restPose, bindPose, angular limits
│   ├── SpineSolver.ts       # Fixed-step semi-implicit spring-damper solver
│   └── BoneDebugHelper.ts   # Local axes, joints, bone links, velocity/spring-torque vectors
└── scene/
    └── DemoScene.ts         # Grid, lights, OrbitControls, SkinnedMesh proxy, target drag
```

### Cách hoạt động

- Skeleton gồm `pelvis → spine_01 → spine_02 → spine_03 → chest → neck → head`.
- Pelvis và chest counter-rotate khi đổi hướng; `phaseDelay` lan chuyển động từ hông lên đầu.
- Spring-damper áp dụng riêng cho từng trục pitch/yaw/roll, kẹp theo giới hạn góc của từng đốt sống.
- Bộ giải tích lũy frame time rồi mô phỏng theo fixed step 1/60s; `dt` đầu vào được giới hạn tối đa 0,05s.
- Vòng lặp solver tái sử dụng `Float32Array` và scratch `Vector3`, không tạo `Vector3`, `Quaternion` hoặc `Euler` mới trong `update()`.
- Chế độ `Look At Target` chuyển điểm mục tiêu về local space và blend vào cổ/đầu/ngực.

### Preset trong Spine Rig Lab

`Idle Breathing`, `Walk`, `Run`, `Strafe/Dodge`, `Look At Target`.

Các thanh điều chỉnh gồm `counterRotationStrength`, `phaseDelay`, `springStiffness`, `springDamping`, `waveAmplitude`, `timeScale`. Có các công tắc `Show Mesh`, `Show Debug Bones`, `Show Axes`, `Pause` và `Step Frame`. Trong preset `Look At Target`, hãy kéo điểm vàng để đổi mục tiêu nhìn. Khung xem hỗ trợ xoay và zoom bằng OrbitControls.

## Gắn solver vào GLTF skeleton có sẵn

`SpineRig.fromGLTF()` nhận `gltf.scene`, `THREE.Skeleton` của một `SkinnedMesh` và bảng tên xương tương ứng. Hàm dùng lại bone và skeleton đang có; không gọi `calculateInverses()` lại trên skeleton đã bind.

```ts
const gltf = await loader.loadAsync('/models/hero.glb');
let skin: THREE.SkinnedMesh | undefined;
gltf.scene.traverse((object) => {
  if ((object as THREE.SkinnedMesh).isSkinnedMesh) skin = object as THREE.SkinnedMesh;
});
if (!skin) throw new Error('GLTF không có SkinnedMesh');

const rig = SpineRig.fromGLTF(gltf.scene, skin.skeleton, {
  pelvis: 'Hips',
  spine_01: 'Spine',
  spine_02: 'Spine1',
  spine_03: 'Spine2',
  chest: 'Chest',
  neck: 'Neck',
  head: 'Head',
});
const solver = new SpineSolver(rig);
// Trong animation loop: solver.update(dt, motionInput);
```

Nếu asset dùng tên khác, thay bảng ánh xạ bằng đúng tên trong GLTF. Nếu GLTF không có một khớp tương ứng, cần rig/retarget lại model trước; không tự ánh xạ nhiều slot vào cùng một bone. Giữ nguyên bind matrices của `SkinnedMesh` và không gọi `calculateInverses()` sau khi đã bind.

## Tối ưu đồ họa

- `renderer.shadowMap.autoUpdate = false`; shadow map được đánh dấu dirty khi nhân vật dịch chuyển đủ ngưỡng, khi đổi nhân vật hoặc khi đổi thời gian trong ngày.
- Cột gió dùng ShaderMaterial Fresnel trong suốt, không tái tạo geometry mỗi frame.
- Trang đầu có panorama ba đảo nổi; khi vào game, các đảo trang trí được ẩn để giảm tải render.
- HUD năng lượng kỹ năng nộ hiển thị thành một vạch ngang nhỏ.

## Cấu trúc dự án chính

```text
phong-lu-hanh/
├── index.html
├── style.css
├── package.json
├── vite.config.js
├── tsconfig.json
├── assets/cover.svg
├── js/
│   ├── main.js
│   ├── world.js
│   ├── entities.js
│   ├── data.js
│   ├── textures.js
│   └── audio.js
└── src/
    ├── rig/
    └── scene/
```

## Ảnh xem trước & kiểm tra

- `screenshots/title-screen-preview.png`: preview tĩnh 1440 × 900 của trang khởi đầu với ba đảo. Đây không phải ảnh chụp runtime WebGL.
- `TEST-REPORT.md`: liệt kê các kiểm tra đã chạy và các bước chưa thể xác minh do môi trường đóng mạng không tải được package npm.
