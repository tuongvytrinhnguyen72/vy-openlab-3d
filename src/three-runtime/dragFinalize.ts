import * as THREE from 'three';

/**
 * Hàm thuần phục vụ đợt sửa 3.4 (kiểm chứng bằng `npx tsx scripts/round34Fixes.test.ts`).
 *
 * Vấn đề gốc (LỖI 1 — kéo nhanh không bám 1:1): ở khung hình thưa
 * (SwiftShader trong Preview), các sự kiện pointermove được gom/coalesce
 * nên lần di chuột cuối mà handler xử lý có thể cách điểm thả chuột cả
 * chục pixel; nhưng handler pointerup vẫn chốt vị trí bằng tọa độ cũ đó
 * (ds.lastX/lastZ, fObj.position) thay vì dùng tọa độ của chính sự kiện
 * pointerup. Hàm dưới đây tính điểm thả cuối từ tia chuột lúc THẢ.
 */

/**
 * Tính điểm thả cuối trên mặt phẳng kéo từ tia chuột lúc pointerup.
 * Trả về true và ghi vào `out` (đã cộng grabOffset và kẹp trong giới hạn
 * bàn) khi tia cắt được mặt phẳng kéo (hoặc mặt phẳng dự phòng); trả về
 * false khi tia song song cả hai mặt phẳng — khi đó caller giữ nguyên vị
 * trí từ lần di chuột cuối.
 */
export function computePointerupDropXZ(
  ray: THREE.Ray,
  dragPlane: THREE.Plane,
  fallbackPlane: THREE.Plane | null,
  grabOffsetX: number,
  grabOffsetZ: number,
  limitX: number,
  limitZ: number,
  out: THREE.Vector3,
): boolean {
  const hit =
    ray.intersectPlane(dragPlane, out) ??
    (fallbackPlane ? ray.intersectPlane(fallbackPlane, out) : null);
  if (!hit) return false;
  out.x = THREE.MathUtils.clamp(out.x + grabOffsetX, -limitX, limitX);
  out.z = THREE.MathUtils.clamp(out.z + grabOffsetZ, -limitZ, limitZ);
  return true;
}

/**
 * Bấm vòng xoay có bắt được không (đợt sửa 3.4, LỖI 3 + vòng trên vật nhỏ).
 * - Không có tia chạm vành → không bắt.
 * - Không có tia chạm thân vật → bắt vành.
 * - Chế độ Xoay: ưu tiên vành (bấm gần bán kính vòng thì xoay bằng vòng dù
 *   tia chạm thân vật gần hơn — vật nhỏ như khối gỗ 0,10 m trước đây luôn
 *   bị thân vật thắng vành vì tia ngắm vành hay chạm mép thân trước).
 * - Chế độ khác: chỉ bắt vành khi tia chạm vành TRƯỚC thân vật (giữ sửa
 *   3.3, LỖI 1b — tránh kéo thân vật bị nhận thành kéo vòng).
 */
export function shouldGrabRotateRing(
  ringHitDistance: number | null,
  bodyHitDistance: number | null,
  toolMode: string,
): boolean {
  if (ringHitDistance === null) return false;
  if (bodyHitDistance === null) return true;
  if (toolMode === 'rotate') return true;
  return ringHitDistance < bodyHitDistance;
}

/** Một cử chỉ có phải là "chạm nhẹ" (di chuyển dưới ngưỡng px) không. */
export function isTapGesture(
  startClientX: number,
  startClientY: number,
  endClientX: number,
  endClientY: number,
  maxPx = 6,
): boolean {
  return (
    Math.hypot(endClientX - startClientX, endClientY - startClientY) < maxPx
  );
}

export interface BenchTopSpec {
  widthM: number;
  depthM: number;
  topY: number;
}

/**
 * Một điểm trên sàn có nhìn thấy được từ camera không, hay bị mặt bàn che
 * (đợt sửa 3.4, LỖI 5 — ổ điện âm sàn). Tia từ camera tới điểm cắt mặt
 * phẳng y = topY; nếu giao điểm nằm trong hình chữ nhật mặt bàn thì điểm
 * bị mặt bàn che khuất từ góc nhìn đó.
 */
export function isFloorPointVisibleFromCamera(
  cameraPos: THREE.Vector3,
  point: THREE.Vector3,
  bench: BenchTopSpec,
): boolean {
  const dir = new THREE.Vector3().subVectors(point, cameraPos);
  if (Math.abs(dir.y) < 1e-9) return true;
  const t = (bench.topY - cameraPos.y) / dir.y;
  if (t <= 0 || t >= 1) return true;
  const ix = cameraPos.x + dir.x * t;
  const iz = cameraPos.z + dir.z * t;
  const inside =
    Math.abs(ix) <= bench.widthM / 2 && Math.abs(iz) <= bench.depthM / 2;
  return !inside;
}

/**
 * Góc lệch (độ) giữa trục nhìn của camera và hướng từ camera tới một điểm
 * (đợt sửa 3.5, LỖI 3 — ổ điện âm sàn ở góc mặc định). Một điểm chỉ nằm
 * trong khung hình khi góc lệch này nhỏ hơn nửa góc nhìn dọc (fov / 2) —
 * kiểm tra này BỔ SUNG cho isFloorPointVisibleFromCamera (chỉ kiểm tra che
 * khuất bởi mặt bàn, không kiểm tra khung hình). Dùng camera đã lookAt
 * (updateMatrixWorld) để getWorldDirection đúng.
 */
export function cameraOffAxisAngleDeg(
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3,
): number {
  const viewDir = new THREE.Vector3();
  camera.getWorldDirection(viewDir);
  const toPoint = new THREE.Vector3().subVectors(point, camera.position);
  if (toPoint.lengthSq() < 1e-12) return 0;
  toPoint.normalize();
  return (
    (Math.acos(THREE.MathUtils.clamp(viewDir.dot(toPoint), -1, 1)) * 180) /
    Math.PI
  );
}

/**
 * Một điểm có nằm trong khung hình + không bị mặt bàn che từ camera mặc
 * định không (đợt sửa 3.5, LỖI 3). Kết hợp góc lệch khỏi trục nhìn
 * (< nửa fov) với kiểm tra che khuất bởi mặt bàn.
 */
export function isPointVisibleFromCamera(
  camera: THREE.PerspectiveCamera,
  point: THREE.Vector3,
  bench: BenchTopSpec,
): boolean {
  return (
    cameraOffAxisAngleDeg(camera, point) < camera.fov / 2 &&
    isFloorPointVisibleFromCamera(camera.position, point, bench)
  );
}
