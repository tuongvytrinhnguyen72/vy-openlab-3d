/**
 * Kiểm chứng đợt sửa 3.8 — PHÍCH CẮM NGUỒN DAO ĐỘNG KÍ (Tran: "dao động
 * kí tôi không muốn nó được ghim sẵn mà có chuôi rồi mình tự kéo chuột
 * tự ghim, nếu chưa ghim chưa mở nguồn thì màn hình không sáng").
 * Chạy bằng: npx tsx scripts/round38Fixes.test.ts
 * (Không chạy `npm run build`; file này cũng phải sạch khi `npm run lint`.)
 *
 * Hành vi cũ (đợt 2/3): dây nguồn TỰ cắm khi máy đủ gần ổ âm sàn
 * (isScopePowerCordConnected, tầm 0,9 m) — đặt dao động kí lên bàn là
 * dây trắng tự cắm xuống ổ. Hành vi mới: phích cắm 3 chân là vật kéo
 * được, ban đầu nằm trên sàn cạnh ổ (chưa ghim); người dùng tự kéo tới
 * ổ để ghim (bán kính bắt dính 0,10 m, vòng sáng gợi ý trong 0,25 m,
 * nắp ổ phải mở); màn hình CRT chỉ sáng khi phích đã ghim VÀ nguồn đã
 * bật; chưa ghim hoặc chưa bật thì màn hình TỐI HOÀN TOÀN (đen tuyền,
 * không sóng/chữ/đốm sáng), đèn báo nguồn cũng tắt; rút phích hoặc tắt
 * nguồn thì màn hình tắt ngay; dây vẽ lại động theo vị trí phích thật,
 * đủ dài cho bố cục mặc định, kéo máy ra xa quá thì dây căng và hiện
 * gợi ý — không tự rút phích.
 */
import * as THREE from 'three';
import {
  isScopeScreenLit,
  polylineLengthM,
  scopePowerPlugDistanceM,
  scopePowerPlugRestWorld,
  scopePowerSocketWorld,
  shouldShowScopePowerPlugHint,
  shouldSnapScopePowerPlug,
  SCOPE_POWER_CORD_LENGTH_M,
  SCOPE_POWER_PLUG_FLOOR_Y_M,
  SCOPE_POWER_PLUG_HINT_RADIUS_M,
  SCOPE_POWER_PLUG_SNAP_RADIUS_M,
  SCOPE_POWER_SOCKET_LOCAL,
} from '../src/three-runtime/scopePower';

let failures = 0;
let checks = 0;

function check(name: string, cond: boolean, detail = ''): void {
  checks += 1;
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const OUTLET_X = 0.3;
const OUTLET_Z = 0.28;
/** Ổ 3 chấu phải trên mô-đun ổ âm sàn đã bật lên (hệ cục bộ của nhóm ổ).
 * Đợt phản hồi mới 04/12 làm lại ổ âm sàn theo ảnh SINOAMIGO: mặt trên
 * mô-đun là y = 0.034, ổ 3 chấu phải ở (x = 0.02, z = -0.022). */
const SOCKET_LOCAL = SCOPE_POWER_SOCKET_LOCAL;
const socketWorld = new THREE.Vector3(
  OUTLET_X + SOCKET_LOCAL.x,
  SOCKET_LOCAL.y,
  OUTLET_Z + SOCKET_LOCAL.z,
);

// ---------------------------------------------------------------- MÀN HÌNH
console.log('MÀN HÌNH CRT — chỉ sáng khi ghim phích VÀ bật nguồn:');
{
  check(
    'đã ghim + đã bật nguồn → màn hình SÁNG',
    isScopeScreenLit(true, true),
  );
  check(
    'đã ghim + chưa bật nguồn → màn hình TỐI',
    !isScopeScreenLit(false, true),
  );
  check(
    'chưa ghim + đã bật nguồn → màn hình TỐI (đây là lỗi cũ: đặt máy lên bàn là sáng)',
    !isScopeScreenLit(true, false),
  );
  check(
    'chưa ghim + chưa bật nguồn → màn hình TỐI',
    !isScopeScreenLit(false, false),
  );
}

// ---------------------------------------------------------------- GHIM / GỢI Ý
console.log('BẮT DÍNH + VÒNG SÁNG GỢI Ý GHIM:');
{
  check(
    `thả trong ${SCOPE_POWER_PLUG_SNAP_RADIUS_M * 100} cm thì ghim`,
    shouldSnapScopePowerPlug(0.05) && shouldSnapScopePowerPlug(0.1),
  );
  check(
    'thả ngoài 10 cm thì KHÔNG ghim (phích nằm yên tại điểm thả)',
    !shouldSnapScopePowerPlug(0.11) && !shouldSnapScopePowerPlug(0.25),
  );
  check(
    `kéo tới trong ${SCOPE_POWER_PLUG_HINT_RADIUS_M * 100} cm thì hiện vòng sáng gợi ý`,
    shouldShowScopePowerPlugHint(0.24) && shouldShowScopePowerPlugHint(0.25),
  );
  check(
    'kéo ngoài 25 cm thì không hiện vòng sáng',
    !shouldShowScopePowerPlugHint(0.26),
  );
  check(
    'bán kính gợi ý lớn hơn bán kính bắt dính (vòng sáng hiện trước khi tới tầm ghim)',
    SCOPE_POWER_PLUG_HINT_RADIUS_M > SCOPE_POWER_PLUG_SNAP_RADIUS_M,
  );
  check(
    'khoảng cách phích → ổ tính đúng (tam giác 3-4-5)',
    Math.abs(scopePowerPlugDistanceM(0, 0, 0.03, 0.04) - 0.05) < 1e-9,
    `tính được ${scopePowerPlugDistanceM(0, 0, 0.03, 0.04)} m`,
  );
}

// ------------------------------------------------------- VỊ TRÍ NGHỈ + Ổ CẮM
console.log('VỊ TRÍ NGHỈ BAN ĐẦU + VỊ TRÍ Ổ 3 CHÂN:');
{
  const rest = scopePowerPlugRestWorld(OUTLET_X, OUTLET_Z);
  check(
    'phích nghỉ nằm trên sàn (không lơ lửng, không chìm)',
    Math.abs(rest.y - SCOPE_POWER_PLUG_FLOOR_Y_M) < 1e-9,
    `y = ${rest.y} m`,
  );
  check(
    'phích nghỉ nằm cạnh ổ (nhìn thấy ngay khi mở lab, kéo ngắn là tới)',
    rest.x > OUTLET_X && rest.z > OUTLET_Z,
    `(${rest.x.toFixed(2)}, ${rest.z.toFixed(2)}) so với tâm ổ (${OUTLET_X}, ${OUTLET_Z})`,
  );
  const restToSocket = scopePowerPlugDistanceM(
    rest.x,
    rest.z,
    socketWorld.x,
    socketWorld.z,
  );
  check(
    'phích nghỉ KHÔNG tự ghim (cách ổ xa hơn bán kính bắt dính)',
    restToSocket > SCOPE_POWER_PLUG_SNAP_RADIUS_M,
    `cách ổ ${restToSocket.toFixed(3)} m > ${SCOPE_POWER_PLUG_SNAP_RADIUS_M} m`,
  );

  const outletGroup = new THREE.Group();
  outletGroup.position.set(OUTLET_X, 0, OUTLET_Z);
  const socket = scopePowerSocketWorld(outletGroup);
  check(
    'vị trí miệng ổ 3 chân trong tọa độ thế giới đúng',
    socket.distanceTo(socketWorld) < 1e-6,
    `(${socket.x.toFixed(3)}, ${socket.y.toFixed(3)}, ${socket.z.toFixed(3)})`,
  );
}

// ---------------------------------------------------------------- ĐỘ DÀI DÂY
console.log('ĐỘ DÀI DÂY NGUỒN (đủ cho bố cục mặc định, căng ở góc xa):');
{
  check(
    'polylineLengthM tính đúng (3 + 4 = 7)',
    Math.abs(
      polylineLengthM([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(3, 0, 0),
        new THREE.Vector3(3, 4, 0),
      ]) - 7,
    ) < 1e-9,
  );
  // Lộ trình dây (cùng cấu trúc với updateScopePowerCable): ổ AC sau máy
  // → mép bàn → dưới gầm bàn → trên phích → phích. Máy ở vị trí spawn
  // mặc định (quanh tâm bàn), ổ AC sau ở (0,11; 0,90; −0,02).
  const rearAnchor = new THREE.Vector3(0.11, 0.9, -0.02);
  const edgeTop = new THREE.Vector3(0.11, 0.826, -0.5);
  const under = new THREE.Vector3(0.11, 0.71, -0.5);
  const mid = new THREE.Vector3(0.3, 0.71, -0.05);
  const aboveSocket = new THREE.Vector3(socketWorld.x, 0.71, socketWorld.z);
  const socketTop = new THREE.Vector3(socketWorld.x, 0.061, socketWorld.z);
  const routeToSocket = polylineLengthM([
    rearAnchor,
    edgeTop,
    under,
    mid,
    aboveSocket,
    socketTop,
  ]);
  check(
    'dây đủ dài để ghim khi máy ở vị trí mặc định (còn võng)',
    routeToSocket < SCOPE_POWER_CORD_LENGTH_M,
    `đường đi ${routeToSocket.toFixed(2)} m < dây ${SCOPE_POWER_CORD_LENGTH_M} m`,
  );
  const rest = scopePowerPlugRestWorld(OUTLET_X, OUTLET_Z);
  const aboveRest = new THREE.Vector3(rest.x, 0.71, rest.z);
  const restTop = new THREE.Vector3(rest.x, 0.017, rest.z);
  const routeToRest = polylineLengthM([
    rearAnchor,
    edgeTop,
    under,
    new THREE.Vector3(0.35, 0.71, 0),
    aboveRest,
    restTop,
  ]);
  check(
    'dây đủ dài tới vị trí nghỉ ban đầu của phích (còn võng)',
    routeToRest < SCOPE_POWER_CORD_LENGTH_M,
    `đường đi ${routeToRest.toFixed(2)} m < dây ${SCOPE_POWER_CORD_LENGTH_M} m`,
  );
  // Máy kéo ra góc xa trước-trái của bàn (−1,05; 0,90; 0,38) thì đường đi
  // dài hơn dây → dây căng (báo gợi ý, không tự rút phích).
  const farAnchor = new THREE.Vector3(-1.05, 0.9, 0.38);
  const farEdgeTop = new THREE.Vector3(-1.05, 0.826, -0.5);
  const farUnder = new THREE.Vector3(-1.05, 0.71, -0.5);
  const farMid = new THREE.Vector3(-0.36, 0.71, -0.12);
  const routeFar = polylineLengthM([
    farAnchor,
    farEdgeTop,
    farUnder,
    farMid,
    aboveSocket,
    socketTop,
  ]);
  check(
    'máy kéo ra góc xa thì dây CĂNG (đường đi dài hơn dây → hiện gợi ý)',
    routeFar > SCOPE_POWER_CORD_LENGTH_M,
    `đường đi ${routeFar.toFixed(2)} m > dây ${SCOPE_POWER_CORD_LENGTH_M} m`,
  );
}

console.log(`\n${checks - failures}/${checks} kiểm tra đạt.`);
if (failures > 0) {
  console.log(`${failures} kiểm tra THẤT BẠI.`);
  process.exit(1);
}
