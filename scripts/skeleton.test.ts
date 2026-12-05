/**
 * Test Bộ xương người (Erler-Zimmer "Oscar" 178 cm) — XUONG-NGUOI-SPEC.md.
 * Chạy bằng: npx tsx scripts/skeleton.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Gồm 3 tầng:
 *  A. Test thuần skeletonData.ts: vị trí mặc định (bên phải, sát góc
 *     tường, cách vách phải ~35 cm, mặt hướng về phía trước), kẹp vị trí
 *     trên sàn (không xuyên tường, không lên bàn/kệ, không đè ổ điện),
 *     tìm kiếm/lọc vùng xương bằng tiếng Việt, dữ liệu thẻ thông tin.
 *  B. Test tích hợp qua model thật: dựng mô hình (16 vùng xương, chân đế
 *     5 bánh xe chạm sàn), xoay xương quanh trục đứng, lăn bánh xe theo
 *     quãng đường, highlight hover/chọn, focus camera, xoay tự động 360°.
 *  C. Catalog + mạng nơ-ron: mục OL3D-EQP-SKL-0001, catalog 129 mục
 *     (116 thiết bị + 13 mẫu vật), demo scene có bộ xương mặc định,
 *     node mạng nơ-ron có 4 cạnh, cụm EXP-SKELETON.
 */

import * as THREE from 'three';
import * as fs from 'node:fs';

// --- Shim DOM tối thiểu cho builder (texture canvas) — chỉ dùng trong test Node. ---
function installDomShim(): void {
  const ctxProxy = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'canvas') return undefined;
        return (..._args: unknown[]) => ctxProxy;
      },
      set() {
        return true;
      },
    },
  );
  const fakeCanvas = () => {
    const canvas: Record<string, unknown> = {
      width: 256,
      height: 256,
      getContext: () => ctxProxy,
      toDataURL: () => '',
    };
    return canvas;
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: (tag: string) => {
      if (tag === 'canvas') return fakeCanvas();
      return {};
    },
  };
}
installDomShim();

import { INITIAL_DEMO_SCENE, MOCK_EQUIPMENT_ASSETS } from '../src/data/mockCatalog';
import type { SceneInstance } from '../src/domain/types';
import {
  EXPERIMENT_MACRO_CLUSTERS,
  NEURAL_DEVICE_NODES,
  NEURAL_SYNAPSE_EDGES,
} from '../src/domain/neuralNetworkTopology';
import { OpenLabAssetLoader } from '../src/three-runtime/AssetLoader';
import { buildProceduralEquipmentGroup } from '../src/three-runtime/ProceduralLabModels';
import {
  buildSkeletonModel,
  countSkeletonModelStats,
  detachSkeletonRegion,
  findSkeletonRegionId,
  getSkeletonRegionFocusWorld,
  getSkeletonRuntime,
  reassembleAllSkeletonRegions,
  rollSkeletonWheels,
  setSkeletonRegionHighlight,
  setSkeletonYaw,
  stepSkeletonWorld,
  type SkeletonWorldEntry,
} from '../src/three-runtime/Skeleton3D';
import {
  SKELETON_FOCUS_WHOLE,
  SKELETON_OVERVIEW,
  SKELETON_ROOM,
  clampSkeletonFloorPosition,
  computeSkeletonDefaultPosition,
  filterSkeletonRegions,
  getSkeletonRegion,
  isSkeletonFloorPositionClearOfBench,
  normalizeYawRad,
  searchSkeletonRegions,
  wheelAngleForRoll,
} from '../src/three-runtime/skeleton/skeletonData';

let failures = 0;
let checks = 0;

function check(name: string, cond: boolean, detail?: string): void {
  checks += 1;
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function approx(a: number, b: number, eps = 1e-6): boolean {
  return Math.abs(a - b) <= eps;
}

function fakeInstance(id: string, yaw?: number): SceneInstance {
  return {
    instanceId: id,
    instanceState: yaw === undefined ? {} : { skeletonYawRad: yaw },
  } as SceneInstance;
}

// ---------------------------------------------------------------------------
// A. skeletonData thuần
// ---------------------------------------------------------------------------
function testData(): void {
  console.log('== A. skeletonData: vị trí mặc định + kẹp sàn + tìm kiếm ==');

  // A1. Vị trí mặc định: bên phải, sát góc tường, cách vách phải ~35 cm,
  // mặt hướng về phía trước (yaw = 0 → +Z).
  const def = computeSkeletonDefaultPosition();
  check(
    'A1a Vị trí mặc định x = 6,60 (cách vách phải 0,35 m)',
    approx(def.x, 6.6, 0.005) &&
      approx(SKELETON_ROOM.rightWallInnerXM - def.x, 0.35, 0.005),
    `got x=${def.x}`,
  );
  check(
    'A1b Vị trí mặc định z = -3,30 (sát góc tường sau, cách vách sau 0,45 m)',
    approx(def.z, -3.3, 0.005) &&
      approx(def.z - SKELETON_ROOM.backWallInnerZM, 0.45, 0.005),
    `got z=${def.z}`,
  );
  check('A1c Mặt hướng về phía trước (yaw = 0)', def.yawRad === 0);

  // A2. Vị trí mặc định không đè ổ điện âm sàn (0,30; 0,28) và không lấn bàn.
  check(
    'A2a Vị trí mặc định cách ổ điện âm sàn > 0,55 m',
    Math.hypot(def.x - 0.3, def.z - 0.28) > 0.55,
    `dist=${Math.hypot(def.x - 0.3, def.z - 0.28).toFixed(2)}`,
  );
  check(
    'A2b Vị trí mặc định không lấn khối bàn/kệ',
    isSkeletonFloorPositionClearOfBench(def.x, def.z),
  );

  // A3. Kẹp vị trí: xuyên tường / lên bàn / đè ổ điện đều bị đẩy ra.
  const clampedBench = clampSkeletonFloorPosition(0, 1.2);
  check(
    'A3a Kéo vào giữa bàn → bị đẩy ra khỏi khối bàn/kệ',
    isSkeletonFloorPositionClearOfBench(clampedBench.x, clampedBench.z),
    `got (${clampedBench.x}, ${clampedBench.z})`,
  );
  const clampedWall = clampSkeletonFloorPosition(10, 10);
  check(
    'A3b Kéo ra ngoài tường → kẹp trong phòng (x ≤ 6,62; z ≤ 5,82)',
    clampedWall.x <= 6.62 && clampedWall.z <= 5.82,
    `got (${clampedWall.x}, ${clampedWall.z})`,
  );
  const clampedBack = clampSkeletonFloorPosition(-10, -10);
  check(
    'A3c Kéo ra ngoài vách sau/trái → kẹp (x ≥ -6,62; z ≥ -3,42)',
    clampedBack.x >= -6.62 && clampedBack.z >= -3.42,
    `got (${clampedBack.x}, ${clampedBack.z})`,
  );
  const clampedOutlet = clampSkeletonFloorPosition(0.3, 0.28);
  check(
    'A3d Kéo đè ổ điện âm sàn → bị đẩy ra ≥ 0,55 m',
    Math.hypot(clampedOutlet.x - 0.3, clampedOutlet.z - 0.28) >= 0.55 - 1e-6,
    `got (${clampedOutlet.x}, ${clampedOutlet.z})`,
  );
  const clampedSame = clampSkeletonFloorPosition(6.6, -3.3);
  check(
    'A3e Vị trí mặc định đã hợp lệ → kẹp giữ nguyên',
    clampedSame.x === 6.6 && clampedSame.z === -3.3,
    `got (${clampedSame.x}, ${clampedSame.z})`,
  );

  // A4. Tìm kiếm tiếng Việt (có dấu / không dấu).
  check(
    'A4a Tìm "xương đùi" → xương đùi',
    searchSkeletonRegions('xương đùi').some((r) => r.id === 'femur'),
    `got ${searchSkeletonRegions('xương đùi').map((r) => r.id).join(',')}`,
  );
  check(
    'A4b Tìm không dấu "xuong dui" → xương đùi',
    searchSkeletonRegions('xuong dui').some((r) => r.id === 'femur'),
  );
  check(
    'A4c Tìm "cột sống" → 3 vùng đốt sống (cổ/ngực/thắt lưng)',
    searchSkeletonRegions('cột sống').length === 3 &&
      searchSkeletonRegions('cột sống').every((r) =>
        r.id.startsWith('spine-'),
      ),
    `got ${searchSkeletonRegions('cột sống').map((r) => r.id).join(',')}`,
  );
  check(
    'A4d Tìm "hộp sọ" → hộp sọ (sọ não)',
    searchSkeletonRegions('hộp sọ').some((r) => r.id === 'skull-cranium'),
  );
  check(
    'A4e Tìm "bánh chè" → xương bánh chè',
    searchSkeletonRegions('bánh chè').some((r) => r.id === 'patella'),
  );
  check(
    'A4f Tìm linh tinh → không có kết quả',
    searchSkeletonRegions('xyzabc').length === 0,
  );

  // A5. Lọc nhanh theo nhóm xương.
  check('A5a Lọc "Xương đầu" → 2 vùng', filterSkeletonRegions('head').length === 2);
  check('A5b Lọc "Xương thân" → 6 vùng', filterSkeletonRegions('trunk').length === 6);
  check('A5c Lọc "Chi trên" → 3 vùng', filterSkeletonRegions('upper').length === 3);
  check('A5d Lọc "Chi dưới" → 5 vùng', filterSkeletonRegions('lower').length === 5);
  check('A5e Lọc "Toàn thân" → 16 vùng', filterSkeletonRegions('all').length === 16);

  // A6. Dữ liệu thẻ thông tin (SGK Sinh học 8).
  const femur = getSkeletonRegion('femur');
  check(
    'A6a Xương đùi = xương dài, khớp động, 2 xương',
    femur !== null &&
      femur.boneType === 'long' &&
      femur.joint === 'movable' &&
      femur.countText === '2 xương',
  );
  const patella = getSkeletonRegion('patella');
  check(
    'A6b Xương bánh chè = xương vừng (loại đặc biệt)',
    patella !== null && patella.boneType === 'sesamoid',
  );
  const cranium = getSkeletonRegion('skull-cranium');
  check(
    'A6c Hộp sọ = 8 xương, xương dẹt, khớp bất động',
    cranium !== null &&
      cranium.countText === '8 xương' &&
      cranium.boneType === 'flat' &&
      cranium.joint === 'immovable',
  );
  check(
    'A6d Tổng quan: 206 = 80 trục + 126 chi; 29+51+64+62 = 206',
    SKELETON_OVERVIEW.totalBones === 206 &&
      SKELETON_OVERVIEW.axialBones + SKELETON_OVERVIEW.limbBones === 206 &&
      SKELETON_OVERVIEW.parts.reduce((s, p) => s + p.count, 0) === 206,
  );
  check(
    'A6e Tổng quan: 5 chức năng chung (nâng đỡ/bảo vệ/vận động/tạo máu/dự trữ khoáng)',
    SKELETON_OVERVIEW.functions.length === 5,
  );

  // A7. Tiện ích: góc lăn bánh xe + chuẩn hóa yaw.
  check(
    'A7a Lăn 1,0 m → bánh xe quay 40 rad (r = 0,025 m)',
    approx(wheelAngleForRoll(1.0), 40),
    `got ${wheelAngleForRoll(1.0)}`,
  );
  check(
    'A7b normalizeYawRad(3π) = π; normalizeYawRad(2π) = 0',
    approx(normalizeYawRad(3 * Math.PI), Math.PI) &&
      approx(normalizeYawRad(2 * Math.PI), 0),
  );
}

// ---------------------------------------------------------------------------
// B. Model thật
// ---------------------------------------------------------------------------
function testModel(): void {
  console.log('== B. Model 3D: 16 vùng xương + chân đế 5 bánh xe ==');
  const root = buildSkeletonModel();
  const rt = getSkeletonRuntime(root);
  check('B1a buildSkeletonModel có runtime', rt !== null);
  if (!rt) return;

  // B1. 16 vùng xương, mọi mesh XƯƠNG đều gắn region (chân đế kim loại +
  // bánh xe không phải xương nên không gắn region — bấm vào đó vẫn vào
  // chế độ xem nhưng không chọn vùng nào).
  const regionIds = new Set<string>();
  let meshesWithoutRegion = 0;
  let meshCount = 0;
  rt.spinGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    const id = findSkeletonRegionId(mesh);
    if (id) regionIds.add(id);
    else meshesWithoutRegion += 1;
  });
  check(
    'B1b Đủ 16 vùng xương bấm chọn riêng',
    regionIds.size === 16,
    `got ${regionIds.size}: ${[...regionIds].sort().join(',')}`,
  );
  check(
    'B1c Mọi mesh xương đều gắn region (raycast tìm được vùng)',
    meshesWithoutRegion === 0,
    `got ${meshesWithoutRegion}/${meshCount} mesh không có region`,
  );
  let standMeshesWithoutRegion = 0;
  rt.standGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && findSkeletonRegionId(mesh) === null) {
      standMeshesWithoutRegion += 1;
    }
  });
  check(
    'B1d Chân đế/bánh xe KHÔNG gắn region xương (bấm vào đó không chọn nhầm xương)',
    standMeshesWithoutRegion > 0,
    `got ${standMeshesWithoutRegion} mesh chân đế không có region`,
  );

  // B2. Kích thước + bánh xe chạm sàn.
  const bbox = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  bbox.getSize(size);
  check(
    'B2a Cao ≈ 1,77 m (mô hình Oscar 178 cm)',
    size.y > 1.7 && size.y < 1.8,
    `got ${size.y.toFixed(3)} m`,
  );
  check(
    'B2b Rộng ≈ 0,62 m, sâu ≈ 0,59 m (chân đế 5 chân)',
    size.x > 0.55 && size.x < 0.7 && size.z > 0.5 && size.z < 0.7,
    `got ${size.x.toFixed(3)} × ${size.z.toFixed(3)} m`,
  );
  check(
    'B2c Đáy mô hình ở y = 0 (không lơ lửng, không chìm xuống sàn)',
    Math.abs(bbox.min.y) < 0.001,
    `got min.y=${bbox.min.y.toFixed(4)}`,
  );
  const wheelBottoms: number[] = [];
  root.traverse((o) => {
    if (o.name.startsWith('skeleton_wheel_') && !o.name.includes('spinner')) {
      wheelBottoms.push(new THREE.Box3().setFromObject(o).min.y);
    }
  });
  check(
    'B2d Đủ 5 bánh xe, tất cả chạm sàn (đáy bánh y = 0)',
    wheelBottoms.length === 5 &&
      wheelBottoms.every((y) => Math.abs(y) < 0.001),
    `got ${wheelBottoms.map((y) => y.toFixed(4)).join(',')}`,
  );
  check(
    'B2e Chân đế có 5 trục quay bánh xe',
    rt.wheelSpinners.length === 5,
    `got ${rt.wheelSpinners.length}`,
  );

  // B3. Xoay xương quanh trục đứng: spinGroup quay, chân đế đứng yên.
  const poleBefore = rt.standGroup.children
    .map((c) => c.position.clone())
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`)
    .join('|');
  setSkeletonYaw(rt, Math.PI / 2);
  check(
    'B3a setSkeletonYaw(π/2) → spinGroup.rotation.y = π/2',
    approx(rt.spinGroup.rotation.y, Math.PI / 2) &&
      approx(rt.yawRad, Math.PI / 2),
  );
  const poleAfter = rt.standGroup.children
    .map((c) => c.position.clone())
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`)
    .join('|');
  check(
    'B3b Xoay xương không làm chân đế/trục đứng nhúc nhích',
    poleBefore === poleAfter,
  );
  setSkeletonYaw(rt, 0);

  // B4. Lăn bánh xe theo quãng đường.
  const spinBefore = rt.wheelSpinners.map((s) => s.rotation.z);
  rollSkeletonWheels(rt, 0.5);
  check(
    'B4a Lăn 0,5 m → mỗi bánh xe quay 20 rad (= 0,5 / 0,025)',
    rt.wheelSpinners.every(
      (s, i) => approx(s.rotation.z - spinBefore[i], 20),
    ),
    `got ${rt.wheelSpinners.map((s, i) => (s.rotation.z - spinBefore[i]).toFixed(2)).join(',')}`,
  );

  // B5. Highlight hover/chọn theo vùng.
  setSkeletonRegionHighlight(rt, 'femur', null);
  const femurMat = rt.regionMaterials.get('femur');
  const otherMat = rt.regionMaterials.get('ribs');
  check(
    'B5a Hover xương đùi → chỉ vật liệu xương đùi phát sáng',
    femurMat !== undefined &&
      femurMat.emissiveIntensity === 0.4 &&
      otherMat !== undefined &&
      otherMat.emissiveIntensity === 0,
  );
  setSkeletonRegionHighlight(rt, 'femur', 'ribs');
  check(
    'B5b Vùng đang chọn (sườn) sáng đậm hơn vùng hover (đùi)',
    (rt.regionMaterials.get('ribs')?.emissiveIntensity ?? 0) === 0.55 &&
      (rt.regionMaterials.get('femur')?.emissiveIntensity ?? 0) === 0.4,
  );
  setSkeletonRegionHighlight(rt, null, null);
  check(
    'B5c Tắt highlight → mọi vật liệu hết phát sáng',
    [...rt.regionMaterials.values()].every(
      (m) => m.emissiveIntensity === 0,
    ),
  );

  // B6. Focus camera: điểm ngắm + khoảng cách theo vùng, xoay theo yaw.
  const out = new THREE.Vector3();
  const distFemur = getSkeletonRegionFocusWorld(rt, 'femur', out);
  check(
    'B6a Focus xương đùi: khoảng cách 0,9 m, điểm ngắm đúng vị trí đùi',
    approx(distFemur, 0.9) &&
      approx(out.x, 0.09, 0.01) &&
      approx(out.y, 0.72, 0.01),
    `got dist=${distFemur}, out=(${out.x.toFixed(2)}, ${out.y.toFixed(2)}, ${out.z.toFixed(2)})`,
  );
  const distWhole = getSkeletonRegionFocusWorld(rt, null, out);
  check(
    'B6b Focus toàn thân: khoảng cách 1,7 m, điểm ngắm giữa thân',
    approx(distWhole, SKELETON_FOCUS_WHOLE.focusDistanceM) &&
      approx(out.y, 0.95, 0.01),
    `got dist=${distWhole}, y=${out.y.toFixed(2)}`,
  );
  setSkeletonYaw(rt, Math.PI / 2);
  getSkeletonRegionFocusWorld(rt, 'femur', out);
  check(
    'B6c Xoay xương 90° → điểm ngắm xương đùi xoay theo (x ≈ 0, z ≈ -0,09)',
    approx(out.x, 0, 0.01) && approx(out.z, -0.09, 0.01),
    `got (${out.x.toFixed(2)}, ${out.y.toFixed(2)}, ${out.z.toFixed(2)})`,
  );
  setSkeletonYaw(rt, 0);

  // B7. stepSkeletonWorld: nhận góc đã commit + xoay tự động.
  const inst = fakeInstance('inst-skeleton-01', 1.2);
  const entries: SkeletonWorldEntry[] = [
    { instanceId: 'inst-skeleton-01', group: root, instance: inst },
  ];
  check(
    'B7a step nhận skeletonYawRad từ instanceState (1,2 rad)',
    stepSkeletonWorld(entries, 1 / 60, new Set()) &&
      approx(rt.yawRad, 1.2),
    `got yaw=${rt.yawRad.toFixed(3)}`,
  );
  const yawBeforeAuto = rt.yawRad;
  check(
    'B7b Xoay tự động 360°: 1 s → yaw tăng 0,3 rad',
    stepSkeletonWorld(entries, 1, new Set(['inst-skeleton-01'])) &&
      approx(rt.yawRad - yawBeforeAuto, 0.3),
    `got Δ=${(rt.yawRad - yawBeforeAuto).toFixed(3)}`,
  );
  const yawBeforeIdle = rt.yawRad;
  const changedIdle = stepSkeletonWorld(entries, 1, new Set());
  check(
    'B7c Không xoay tự động → step không đổi yaw',
    !changedIdle && approx(rt.yawRad, yawBeforeIdle),
    `got changed=${changedIdle}, yaw=${rt.yawRad.toFixed(3)}`,
  );
}

// ---------------------------------------------------------------------------
// C. Catalog + mạng nơ-ron + demo scene
// ---------------------------------------------------------------------------
function testCatalog(): void {
  console.log('== C. Catalog + mạng nơ-ron + demo scene ==');
  const asset = MOCK_EQUIPMENT_ASSETS.find(
    (a) => a.assetId === 'OL3D-EQP-SKL-0001',
  );
  check(
    'C1a Catalog có mục OL3D-EQP-SKL-0001 (Bộ xương người)',
    asset !== undefined,
  );
  check(
    'C1b Mục xương: archetype skeleton, kind equipment, subject biology',
    asset?.geometry.proceduralArchetype === 'skeleton' &&
      asset?.kind === 'equipment' &&
      asset?.subject === 'biology',
  );
  check(
    'C2. Catalog có đúng 129 mục (116 thiết bị + 13 mẫu vật) sau khi thêm bộ xương',
    MOCK_EQUIPMENT_ASSETS.length === 129 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'equipment').length ===
        116 &&
      MOCK_EQUIPMENT_ASSETS.filter((a) => a.kind === 'specimen').length ===
        13,
    `count=${MOCK_EQUIPMENT_ASSETS.length}`,
  );

  if (asset) {
    const stats = countSkeletonModelStats(buildSkeletonModel());
    check(
      'C3a triangleCount/materialCount trong catalog khớp model thật',
      asset.geometry.triangleCount === stats.triangles &&
        asset.geometry.materialCount === stats.materials,
      `catalog=${asset.geometry.triangleCount}/${asset.geometry.materialCount}, model=${stats.triangles}/${stats.materials}`,
    );
    const group = buildProceduralEquipmentGroup(asset, false);
    const inner = group.getObjectByName('skeleton_root');
    check(
      'C3b Catalog → buildProceduralEquipmentGroup dựng đúng model xương',
      inner !== undefined && getSkeletonRuntime(inner) !== null,
    );
  }

  // Demo scene: bộ xương mặc định đã có sẵn trong phòng.
  const demoSkeleton = INITIAL_DEMO_SCENE.instances.find(
    (i) => i.assetId === 'OL3D-EQP-SKL-0001',
  );
  check(
    'C4a Demo scene có bộ xương người (inst-skeleton-01)',
    demoSkeleton !== undefined,
  );
  check(
    'C4b Bộ xương mặc định ở (6,6; -0,82; -3,3), parentZone room-floor, yaw 0',
    demoSkeleton !== undefined &&
      approx(demoSkeleton.transform.positionM[0], 6.6) &&
      approx(demoSkeleton.transform.positionM[1], -0.82) &&
      approx(demoSkeleton.transform.positionM[2], -3.3) &&
      demoSkeleton.parentZone === 'room-floor' &&
      demoSkeleton.instanceState.skeletonYawRad === 0,
    demoSkeleton
      ? `got pos=${demoSkeleton.transform.positionM.join(',')}, zone=${demoSkeleton.parentZone}`
      : 'không có instance',
  );

  // Mạng nơ-ron: node xương + 4 cạnh, không còn node trơ trọi.
  const node = NEURAL_DEVICE_NODES.find((n) => n.id === 'human-skeleton');
  check(
    'C5a Mạng nơ-ron có node human-skeleton (assetId OL3D-EQP-SKL-0001)',
    node !== undefined && node.assetId === 'OL3D-EQP-SKL-0001',
  );
  const edges = NEURAL_SYNAPSE_EDGES.filter(
    (e) => e.source === 'human-skeleton' || e.target === 'human-skeleton',
  );
  check(
    'C5b Node xương có 4 cạnh (kính hiển vi, thước cặp, lực kế, DNA)',
    edges.length === 4,
    `got ${edges.length}: ${edges.map((e) => e.id).join(',')}`,
  );
  check(
    'C5c Mạng nơ-ron có 129 node',
    NEURAL_DEVICE_NODES.length === 129,
    `got ${NEURAL_DEVICE_NODES.length}`,
  );
  check(
    'C5d Mạng nơ-ron có 181 cạnh (177 cũ + 4 cạnh xương)',
    NEURAL_SYNAPSE_EDGES.length === 181,
    `got ${NEURAL_SYNAPSE_EDGES.length}`,
  );
  const cluster = EXPERIMENT_MACRO_CLUSTERS.find(
    (c) => c.id === 'EXP-SKELETON',
  );
  check(
    'C5e Có cụm bài EXP-SKELETON (Sinh học 8, Bài 7) chứa node xương',
    cluster !== undefined &&
      cluster.deviceIds.includes('human-skeleton'),
  );
}

/**
 * D. Đường dựng thật qua OpenLabAssetLoader (khóa lỗi Preview 05/12/2026):
 *    prototype + clone() làm vỡ SkeletonRuntime (userData JSON hóa
 *    Group/Map/Set có tham chiếu vòng → clone ném "Converting circular
 *    structure to JSON") nên xương không bao giờ vào scene, tháo rời
 *    không chạy, và vòng đồng bộ đứt khiến cả kính hiển vi đặt sau xương
 *    cũng không dựng được. Xương phải đi đường dựng mới từng phiên bản
 *    (AssetLoader) + runtime phải tìm được từ root ngoài.
 */
async function testLoaderPath(): Promise<void> {
  console.log('D. Đường dựng thật qua OpenLabAssetLoader (lỗi Preview 05/12)');
  const loader = new OpenLabAssetLoader();
  const skelAsset = MOCK_EQUIPMENT_ASSETS.find(
    (a) => a.assetId === 'OL3D-EQP-SKL-0001',
  );
  check('D1 Có mục xương OL3D-EQP-SKL-0001', skelAsset !== undefined);
  if (!skelAsset) return;
  const loaded1 = await loader.loadInstanceMesh(skelAsset);
  let meshes1 = 0;
  loaded1.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes1 += 1;
  });
  const box1 = new THREE.Box3().setFromObject(loaded1.root);
  const size1 = new THREE.Vector3();
  box1.getSize(size1);
  check(
    'D2a Loader dựng được xương (198 mesh, cao ~1,77 m, không rỗng)',
    meshes1 === 198 && size1.y > 1.7 && size1.y < 1.85,
    `meshes=${meshes1} height=${size1.y.toFixed(2)}`,
  );
  const rt1 = getSkeletonRuntime(loaded1.root);
  check(
    'D2b Runtime tìm được từ root ngoài (không chỉ root trong)',
    rt1 !== null,
  );
  check(
    'D2c Runtime còn nguyên: spinGroup là Group, regionGroups/detached còn hàm',
    rt1 !== null &&
      rt1.spinGroup instanceof THREE.Group &&
      typeof rt1.regionGroups?.get === 'function' &&
      typeof rt1.detached?.has === 'function',
  );
  if (rt1) {
    check(
      'D2d Tháo xương đùi qua runtime của nhóm đã load: tháo được',
      detachSkeletonRegion(rt1, 'femur') === true,
    );
    check(
      'D2e Xương đùi đã vào tập detached (điều kiện hiện nút "Lắp lại tất cả")',
      rt1.detached.has('femur'),
    );
    const done = reassembleAllSkeletonRegions(rt1);
    check(
      'D2f Lắp lại tất cả trả về đúng xương đã tháo',
      done.length === 1 && done[0] === 'femur',
      `got ${JSON.stringify(done)}`,
    );
  }
  const loaded2 = await loader.loadInstanceMesh(skelAsset);
  const rt2 = getSkeletonRuntime(loaded2.root);
  check(
    'D3 Lần load thứ hai vẫn dựng mới, root khác, runtime còn nguyên (không clone vỡ)',
    loaded2.root !== loaded1.root &&
      rt2 !== null &&
      rt2.spinGroup instanceof THREE.Group &&
      typeof rt2.regionGroups?.get === 'function',
  );

  const assetLoaderSrc = fs.readFileSync(
    'src/three-runtime/AssetLoader.ts',
    'utf8',
  );
  check(
    'D4 AssetLoader đưa xương vào đường dựng mới (không qua prototype clone)',
    assetLoaderSrc.includes("proceduralArchetype === 'skeleton'"),
  );
  const viewportSrc = fs.readFileSync(
    'src/three-runtime/LabViewport3D.tsx',
    'utf8',
  );
  check(
    'D5 Khung 360° riêng cho xương (thu nhỏ 0.5×, camera lùi xa) để thấy trọn 1,77 m',
    viewportSrc.includes("arch === 'skeleton'") &&
      viewportSrc.includes('defaultScale: 0.5'),
  );
  check(
    'D6 Vòng đồng bộ không đứt khi một món dựng lỗi (try/catch quanh loadInstanceMesh)',
    viewportSrc.includes('Không dựng được mô hình 3D cho'),
  );
}

async function main(): Promise<void> {
  testData();
  testModel();
  testCatalog();
  await testLoaderPath();
  console.log(`\nskeleton: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
