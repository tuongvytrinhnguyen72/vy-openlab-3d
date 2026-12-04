/**
 * Logic nguồn của Dao động kí — đợt sửa 3.8.
 *
 * Yêu cầu của Tran (nguyên văn ý chính): "dao động kí tôi không muốn nó
 * được ghim sẵn mà có chuôi rồi mình tự kéo chuột tự ghim, nếu chưa ghim
 * chưa mở nguồn thì màn hình không sáng".
 *
 * Mô hình mới (thay cho tự cắm theo khoảng cách ở đợt 2/3):
 * - Dây nguồn trắng gắn cố định một đầu vào ổ AC mặt sau của máy, đầu còn
 *   lại là phích cắm 3 chân TỰ DO — người dùng tự kéo phích tới ổ điện âm
 *   sàn để ghim (kéo ra là rút điện).
 * - Màn hình CRT chỉ sáng khi CẢ HAI điều kiện đúng: phích đã ghim VÀ
 *   công tắc nguồn đã bật. Chưa ghim HOẶC chưa bật nguồn → màn hình TỐI
 *   HOÀN TOÀN (không sóng, không sáng nền, không chữ, không đốm sáng),
 *   đèn báo nguồn cũng tắt.
 * - Dây vẽ lại động theo vị trí phích thật; đủ dài cho bố cục mặc định
 *   (máy gần tâm bàn, phích nằm cạnh ổ); máy kéo ra xa quá thì dây căng
 *   hết cỡ và hiện gợi ý — không tự rút phích.
 *
 * File này chỉ chứa logic thuần (không chạm Three.js scene) để unit test
 * kiểm chứng được không cần trình duyệt.
 */
import * as THREE from 'three';

/** Bán kính bắt dính phích cắm vào ổ âm sàn (khoảng cách ngang, mét). */
export const SCOPE_POWER_PLUG_SNAP_RADIUS_M = 0.1;
/** Bán kính hiện vòng sáng gợi ý ghim khi đang kéo phích (mét). */
export const SCOPE_POWER_PLUG_HINT_RADIUS_M = 0.25;
/**
 * Chiều dài dây nguồn (tổng độ dài đường đi từ ổ AC sau máy tới phích,
 * mét). Đủ cho máy ở mọi vị trí spawn mặc định (quanh tâm bàn, đường đi
 * tới phích cạnh ổ dài nhất ≈ 2,25 m) với độ võng vừa phải; máy kéo ra
 * góc xa của bàn thì dây căng (đường đi ≈ 3,2 m).
 */
export const SCOPE_POWER_CORD_LENGTH_M = 2.6;
/** Vị trí nghỉ ban đầu của phích trên sàn, lệch so với tâm ổ âm sàn (mét). */
export const SCOPE_POWER_PLUG_REST_OFFSET_M = { x: 0.16, z: 0.12 };
/** Cao độ gốc phích khi nằm nghiêng / kéo trên sàn (mét) — thân phích
 * (đáy ở y cục bộ = 0) ngồi sát sàn, chỉ nhích 2 mm để tránh z-fighting
 * với mặt sàn. */
export const SCOPE_POWER_PLUG_FLOOR_Y_M = 0.002;
/** Vị trí ổ 3 chấu phải (hàng trên) trên mô-đun ổ âm sàn đã bật lên
 * (hệ cục bộ của nhóm ổ, mét) — mặt trên mô-đun y = 0.034. */
export const SCOPE_POWER_SOCKET_LOCAL = { x: 0.02, y: 0.034, z: -0.022 };

/** Màn hình CRT chỉ sáng khi phích đã ghim VÀ nguồn đã bật. */
export function isScopeScreenLit(
  powerOn: boolean,
  pluggedIn: boolean,
): boolean {
  return powerOn && pluggedIn;
}

/** Khoảng cách ngang phích → tâm ổ cắm 3 chân (mét). */
export function scopePowerPlugDistanceM(
  plugX: number,
  plugZ: number,
  socketX: number,
  socketZ: number,
): number {
  return Math.hypot(plugX - socketX, plugZ - socketZ);
}

/** Thả phích trong bán kính này thì ghim vào ổ. */
export function shouldSnapScopePowerPlug(distM: number): boolean {
  return distM <= SCOPE_POWER_PLUG_SNAP_RADIUS_M;
}

/** Đang kéo phích trong bán kính này thì hiện vòng sáng gợi ý ghim. */
export function shouldShowScopePowerPlugHint(distM: number): boolean {
  return distM <= SCOPE_POWER_PLUG_HINT_RADIUS_M;
}

/** Vị trí nghỉ ban đầu của phích trên sàn (tọa độ thế giới), cạnh ổ âm sàn. */
export function scopePowerPlugRestWorld(
  outletWorldX: number,
  outletWorldZ: number,
): THREE.Vector3 {
  return new THREE.Vector3(
    outletWorldX + SCOPE_POWER_PLUG_REST_OFFSET_M.x,
    SCOPE_POWER_PLUG_FLOOR_Y_M,
    outletWorldZ + SCOPE_POWER_PLUG_REST_OFFSET_M.z,
  );
}

/** Vị trí miệng ổ 3 chân tròn trong tọa độ thế giới. */
export function scopePowerSocketWorld(
  outletGroup: THREE.Object3D,
): THREE.Vector3 {
  return outletGroup.localToWorld(
    new THREE.Vector3(
      SCOPE_POWER_SOCKET_LOCAL.x,
      SCOPE_POWER_SOCKET_LOCAL.y,
      SCOPE_POWER_SOCKET_LOCAL.z,
    ),
  );
}

/** Độ dài đường gấp khúc qua các điểm (mét) — dùng để biết dây đã căng chưa. */
export function polylineLengthM(points: THREE.Vector3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += points[i].distanceTo(points[i - 1]);
  }
  return total;
}
