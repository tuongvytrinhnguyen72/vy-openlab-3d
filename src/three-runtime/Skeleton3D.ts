import * as THREE from 'three';
import type { SceneInstance } from '../domain/types';
import {
  SKELETON_AUTO_ROTATE_SPEED_RAD_S,
  SKELETON_DETACH_SNAP_RADIUS_M,
  SKELETON_FOCUS_WHOLE,
  SKELETON_WHEEL_RADIUS_M,
  clampSkeletonDetachedCenter,
  computeSkeletonDetachParkCenter,
  getSkeletonRegion,
} from './skeleton/skeletonData';

/**
 * Mô hình 3D Bộ xương người — Erler-Zimmer "Oscar" 178 cm (procedural).
 *
 * - 16 vùng xương bấm chọn riêng (mỗi vùng một vật liệu xương màu ngà
 *   riêng để highlight theo vùng), cột sống có đĩa đệm xanh nhạt/vàng nhạt
 *   xen kẽ như mô hình thật, xương hàm dưới là vòng cung riêng.
 * - Chân đế kim loại: trục đứng gắn sau xương chậu, đế 5 chân + 5 bánh xe
 *   đen chạm sàn chuẩn xác (tâm bánh xe y = bán kính bánh xe).
 * - Xương quay quanh trục đứng (spinGroup), chân đế đứng yên; bánh xe lăn
 *   theo quãng đường kéo (góc lăn = quãng đường / bán kính bánh xe).
 * - Gốc mô hình ở mặt sàn (y = 0), mặt hướng +Z, cao 1,78 m.
 *
 * Runtime gắn trên root qua userData.skeletonRuntime (xem getSkeletonRuntime).
 */

const BONE_COLOR = 0xede3cc;
const BONE_ROUGHNESS = 0.65;

const DISC_BLUE = 0xa9d6e5;
const DISC_YELLOW = 0xf2e3a1;
const METAL_COLOR = 0x9aa3ad;
const WHEEL_COLOR = 0x111827;
const HUB_COLOR = 0x6b7280;
const ORBIT_COLOR = 0x3f2d20;

export interface SkeletonRuntime {
  root: THREE.Group;
  /** Nhóm xương — xoay quanh trục đứng khi kéo vòng / xoay tự động. */
  spinGroup: THREE.Group;
  /** Nhóm chân đế (trục + đế 5 chân + bánh xe) — đứng yên khi xương xoay. */
  standGroup: THREE.Group;
  /** Trục quay của từng bánh xe (quay quanh trục ngang tiếp tuyến). */
  wheelSpinners: THREE.Group[];
  regionGroups: Map<string, THREE.Group>;
  regionMaterials: Map<string, THREE.MeshStandardMaterial>;
  /** Góc xoay hiện tại của xương quanh trục đứng (rad). */
  yawRad: number;
  /** Góc xoay đã commit vào instanceState (tránh áp lại state cũ). */
  committedYaw: number;
  /** Id các vùng xương đang tháo rời khỏi bộ xương. */
  detached: Set<string>;
  /** Bóng mờ (ghost) tại ổ cắm của từng vùng đang tháo rời. */
  ghostGroups: Map<string, THREE.Group>;
}

export interface SkeletonWorldEntry {
  instanceId: string;
  group: THREE.Object3D;
  instance: SceneInstance;
}

// ---------------------------------------------------------------------------
// Helpers dựng hình
// ---------------------------------------------------------------------------

function boneMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: BONE_COLOR,
    roughness: BONE_ROUGHNESS,
    metalness: 0.02,
  });
}

function stdMaterial(color: number, roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  regionId?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  mat: THREE.Material,
  regionId?: string,
  segments = 12,
): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBottom, h, segments),
    mat,
  );
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

function sph(
  r: number,
  mat: THREE.Material,
  regionId?: string,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  if (regionId) m.userData.skeletonRegion = regionId;
  return m;
}

/** Xương dài giữa 2 điểm (trụ + 2 đầu khớp tròn). */
function limb(
  from: THREE.Vector3,
  to: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  regionId: string,
): THREE.Group {
  const g = new THREE.Group();
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  const shaft = cyl(r, r, len, mat, regionId, 10);
  shaft.position.copy(mid);
  shaft.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  g.add(shaft);
  const capA = sph(r * 1.25, mat, regionId);
  capA.position.copy(from);
  g.add(capA);
  const capB = sph(r * 1.25, mat, regionId);
  capB.position.copy(to);
  g.add(capB);
  return g;
}

function tagGroup(group: THREE.Group, regionId: string): void {
  group.userData.skeletonRegion = regionId;
  group.traverse((o) => {
    o.userData.skeletonRegion = regionId;
  });
}

// ---------------------------------------------------------------------------
// Dựng mô hình
// ---------------------------------------------------------------------------

/** Vị trí các đốt sống (y) theo vùng — dùng chung cho thân + đĩa đệm. */
function spineLevels(
  count: number,
  topY: number,
  spacing: number,
): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(topY - i * spacing);
  return out;
}

export function buildSkeletonModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'skeleton_root';

  const regionMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const regionGroups = new Map<string, THREE.Group>();
  const boneMat = (regionId: string): THREE.MeshStandardMaterial => {
    let m = regionMaterials.get(regionId);
    if (!m) {
      m = boneMaterial();
      regionMaterials.set(regionId, m);
    }
    return m;
  };
  const regionGroup = (regionId: string): THREE.Group => {
    let g = regionGroups.get(regionId);
    if (!g) {
      g = new THREE.Group();
      g.name = `skeleton_region_${regionId}`;
      g.userData.skeletonRegion = regionId;
      regionGroups.set(regionId, g);
    }
    return g;
  };

  const discBlue = stdMaterial(DISC_BLUE, 0.5);
  const discYellow = stdMaterial(DISC_YELLOW, 0.5);
  const metalMat = stdMaterial(METAL_COLOR, 0.35, 0.85);
  const wheelMat = stdMaterial(WHEEL_COLOR, 0.6);
  const hubMat = stdMaterial(HUB_COLOR, 0.4, 0.6);
  const orbitMat = stdMaterial(ORBIT_COLOR, 0.8);

  const spinGroup = new THREE.Group();
  spinGroup.name = 'skeleton_spin_group';
  const standGroup = new THREE.Group();
  standGroup.name = 'skeleton_stand_group';
  root.add(standGroup);
  root.add(spinGroup);

  // ============================ ĐẦU ============================
  // Hộp sọ (sọ não).
  const cranium = regionGroup('skull-cranium');
  const skull = sph(0.095, boneMat('skull-cranium'), 'skull-cranium', 1, 1.08, 1.02);
  skull.position.set(0, 1.665, 0.005);
  cranium.add(skull);
  const occipital = sph(0.03, boneMat('skull-cranium'), 'skull-cranium', 1, 1, 0.7);
  occipital.position.set(0, 1.64, -0.085);
  cranium.add(occipital);
  spinGroup.add(cranium);

  // Xương mặt + hàm dưới.
  const face = regionGroup('skull-face');
  const faceBox = box(0.105, 0.085, 0.075, boneMat('skull-face'), 'skull-face');
  faceBox.position.set(0, 1.585, 0.045);
  face.add(faceBox);
  for (const s of [-1, 1]) {
    const orbit = sph(0.017, orbitMat, 'skull-face');
    orbit.position.set(s * 0.032, 1.6, 0.078);
    face.add(orbit);
    const cheek = box(0.03, 0.02, 0.02, boneMat('skull-face'), 'skull-face');
    cheek.position.set(s * 0.055, 1.585, 0.06);
    face.add(cheek);
  }
  const nasal = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.025, 8), boneMat('skull-face'));
  nasal.castShadow = true;
  nasal.userData.skeletonRegion = 'skull-face';
  nasal.position.set(0, 1.575, 0.085);
  nasal.rotation.x = Math.PI / 2.4;
  face.add(nasal);
  // Hàm dưới: vòng cung chữ U (xương duy nhất của sọ cử động được).
  const mandible = new THREE.Mesh(
    new THREE.TorusGeometry(0.048, 0.008, 8, 20, Math.PI),
    boneMat('skull-face'),
  );
  mandible.castShadow = true;
  mandible.userData.skeletonRegion = 'skull-face';
  // Vòng cung nằm ngang, hở về phía sau (mở miệng về phía gáy).
  mandible.rotation.x = Math.PI / 2;
  mandible.position.set(0, 1.545, 0.045);
  face.add(mandible);
  const chin = box(0.03, 0.014, 0.02, boneMat('skull-face'), 'skull-face');
  chin.position.set(0, 1.543, 0.078);
  face.add(chin);
  spinGroup.add(face);

  // ============================ CỘT SỐNG ============================
  // Mỗi đốt: thân đốt (trụ ngắn) + gai sau + đĩa đệm xen kẽ xanh/vàng.
  const addVertebra = (
    regionId: string,
    y: number,
    r: number,
    discIndex: number,
    bodyH = 0.016,
  ) => {
    const g = regionGroup(regionId);
    const body = cyl(r, r, bodyH, boneMat(regionId), regionId);
    body.position.set(0, y, -0.005);
    g.add(body);
    const spine = box(0.012, 0.01, 0.028, boneMat(regionId), regionId);
    spine.position.set(0, y - 0.004, -0.028);
    spine.rotation.x = 0.35;
    g.add(spine);
    const disc = cyl(r * 0.92, r * 0.92, 0.005, discIndex % 2 === 0 ? discBlue : discYellow, regionId);
    disc.position.set(0, y - bodyH / 2 - 0.0025, -0.005);
    g.add(disc);
  };
  let discIdx = 0;
  for (const y of spineLevels(7, 1.545, 0.0133)) addVertebra('spine-cervical', y, 0.016, discIdx++, 0.011);
  for (const y of spineLevels(12, 1.445, 0.018)) addVertebra('spine-thoracic', y, 0.02, discIdx++, 0.015);
  for (const y of spineLevels(5, 1.225, 0.03)) addVertebra('spine-lumbar', y, 0.024, discIdx++, 0.022);
  // Xương cùng + xương cụt.
  const sacrum = regionGroup('spine-sacrum');
  const sacrumBox = box(0.09, 0.12, 0.03, boneMat('spine-sacrum'), 'spine-sacrum');
  sacrumBox.position.set(0, 1.01, -0.01);
  sacrum.add(sacrumBox);
  const coccyx = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.04, 8), boneMat('spine-sacrum'));
  coccyx.castShadow = true;
  coccyx.userData.skeletonRegion = 'spine-sacrum';
  coccyx.position.set(0, 0.925, -0.01);
  coccyx.rotation.x = Math.PI;
  sacrum.add(coccyx);
  spinGroup.add(sacrum);
  spinGroup.add(regionGroup('spine-cervical'));
  spinGroup.add(regionGroup('spine-thoracic'));
  spinGroup.add(regionGroup('spine-lumbar'));

  // ============================ LỒNG NGỰC ============================
  // 12 đôi xương sườn: vòng cung hở phía sau (chỗ cột sống), bọc trước ngực.
  const ribs = regionGroup('ribs');
  for (let i = 0; i < 12; i++) {
    const y = 1.455 - i * 0.0195;
    const radius = i < 6 ? 0.075 + i * 0.008 : 0.123 - (i - 6) * 0.005;
    const ribGroup = new THREE.Group();
    ribGroup.name = `skeleton_rib_${i + 1}`;
    ribGroup.userData.skeletonRegion = 'ribs';
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.0055, 8, 28, Math.PI * 1.25),
      boneMat('ribs'),
    );
    rib.castShadow = true;
    rib.userData.skeletonRegion = 'ribs';
    rib.rotation.x = Math.PI / 2;
    ribGroup.add(rib);
    ribGroup.position.set(0, y, -0.01);
    // Xoay khe hở về phía sau (chỗ cột sống), scale thành bầu dục.
    ribGroup.rotation.y = 0.39;
    ribGroup.scale.set(1.05, 1, 0.95);
    ribs.add(ribGroup);
  }
  spinGroup.add(ribs);

  // Xương ức.
  const sternum = regionGroup('sternum');
  const sternumBox = box(0.028, 0.17, 0.012, boneMat('sternum'), 'sternum');
  sternumBox.position.set(0, 1.36, 0.105);
  sternum.add(sternumBox);
  const manubrium = box(0.045, 0.04, 0.014, boneMat('sternum'), 'sternum');
  manubrium.position.set(0, 1.46, 0.1);
  sternum.add(manubrium);
  spinGroup.add(sternum);

  // ============================ VAI + TAY ============================
  const shoulder = regionGroup('shoulder');
  for (const s of [-1, 1]) {
    shoulder.add(
      limb(
        new THREE.Vector3(s * 0.015, 1.475, 0.095),
        new THREE.Vector3(s * 0.185, 1.465, 0.015),
        0.006,
        boneMat('shoulder'),
        'shoulder',
      ),
    );
    const scapula = box(0.095, 0.115, 0.01, boneMat('shoulder'), 'shoulder');
    scapula.position.set(s * 0.105, 1.415, -0.095);
    scapula.rotation.x = -0.15;
    scapula.rotation.y = -s * 0.2;
    shoulder.add(scapula);
  }
  spinGroup.add(shoulder);

  const arm = regionGroup('arm');
  const hand = regionGroup('hand');
  for (const s of [-1, 1]) {
    arm.add(
      limb(
        new THREE.Vector3(s * 0.21, 1.45, 0.01),
        new THREE.Vector3(s * 0.235, 1.17, 0.02),
        0.011,
        boneMat('arm'),
        'arm',
      ),
    );
    arm.add(
      limb(
        new THREE.Vector3(s * 0.235, 1.15, 0.025),
        new THREE.Vector3(s * 0.245, 0.95, 0.03),
        0.008,
        boneMat('arm'),
        'arm',
      ),
    );
    arm.add(
      limb(
        new THREE.Vector3(s * 0.235, 1.15, -0.005),
        new THREE.Vector3(s * 0.245, 0.95, 0.0),
        0.008,
        boneMat('arm'),
        'arm',
      ),
    );
    const palm = box(0.055, 0.075, 0.016, boneMat('hand'), 'hand');
    palm.position.set(s * 0.25, 0.9, 0.015);
    hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const finger = cyl(0.0045, 0.004, 0.055, boneMat('hand'), 'hand', 8);
      finger.position.set(s * (0.229 + f * 0.014), 0.83, 0.015);
      finger.rotation.z = s * (f - 1.5) * 0.06;
      hand.add(finger);
    }
    const thumb = cyl(0.005, 0.0045, 0.04, boneMat('hand'), 'hand', 8);
    thumb.position.set(s * 0.278, 0.885, 0.03);
    thumb.rotation.z = s * 0.7;
    hand.add(thumb);
  }
  spinGroup.add(arm);
  spinGroup.add(hand);

  // ============================ CHẬU + CHÂN ============================
  const pelvis = regionGroup('pelvis');
  for (const s of [-1, 1]) {
    const hip = sph(0.075, boneMat('pelvis'), 'pelvis', 1, 1.15, 0.55);
    hip.position.set(s * 0.085, 0.97, 0);
    pelvis.add(hip);
  }
  const pubic = box(0.05, 0.04, 0.02, boneMat('pelvis'), 'pelvis');
  pubic.position.set(0, 0.93, 0.075);
  pelvis.add(pubic);
  spinGroup.add(pelvis);

  const femur = regionGroup('femur');
  const patella = regionGroup('patella');
  const lowerLeg = regionGroup('lower-leg');
  const foot = regionGroup('foot');
  for (const s of [-1, 1]) {
    femur.add(
      limb(
        new THREE.Vector3(s * 0.09, 0.93, 0),
        new THREE.Vector3(s * 0.085, 0.53, 0.01),
        0.013,
        boneMat('femur'),
        'femur',
      ),
    );
    const kneeCap = sph(0.02, boneMat('patella'), 'patella', 1, 1.2, 0.6);
    kneeCap.position.set(s * 0.085, 0.505, 0.045);
    patella.add(kneeCap);
    lowerLeg.add(
      limb(
        new THREE.Vector3(s * 0.085, 0.5, 0.005),
        new THREE.Vector3(s * 0.08, 0.05, 0.01),
        0.011,
        boneMat('lower-leg'),
        'lower-leg',
      ),
    );
    lowerLeg.add(
      limb(
        new THREE.Vector3(s * 0.105, 0.48, -0.005),
        new THREE.Vector3(s * 0.1, 0.06, 0),
        0.006,
        boneMat('lower-leg'),
        'lower-leg',
      ),
    );
    const footBox = box(0.065, 0.035, 0.17, boneMat('foot'), 'foot');
    footBox.position.set(s * 0.082, 0.022, 0.055);
    foot.add(footBox);
    const heel = sph(0.025, boneMat('foot'), 'foot');
    heel.position.set(s * 0.082, 0.025, -0.01);
    foot.add(heel);
    for (let t = 0; t < 5; t++) {
      const toe = box(0.011, 0.012, 0.03, boneMat('foot'), 'foot');
      toe.position.set(s * (0.058 + t * 0.012), 0.012, 0.15);
      foot.add(toe);
    }
  }
  spinGroup.add(femur);
  spinGroup.add(patella);
  spinGroup.add(lowerLeg);
  spinGroup.add(foot);

  // ============================ CHÂN ĐẾ (đứng yên khi xương xoay) ============================
  // Trục đứng gắn sau xương chậu (z = -0,085), cao tới ngang xương chậu.
  const pole = cyl(0.012, 0.012, 0.98, metalMat, undefined, 12);
  pole.position.set(0, 0.53, -0.085);
  standGroup.add(pole);
  const collar = cyl(0.018, 0.018, 0.02, metalMat, undefined, 12);
  collar.position.set(0, 1.0, -0.085);
  standGroup.add(collar);
  const clampArm = box(0.012, 0.012, 0.09, metalMat);
  clampArm.position.set(0, 1.0, -0.042);
  standGroup.add(clampArm);
  const hub = cyl(0.03, 0.035, 0.03, metalMat, undefined, 16);
  hub.position.set(0, 0.035, 0);
  standGroup.add(hub);

  // 5 chân đế + 5 bánh xe đen (tâm bánh xe y = bán kính → chạm sàn chuẩn).
  const wheelSpinners: THREE.Group[] = [];
  for (let k = 0; k < 5; k++) {
    const theta = Math.PI / 2 + (k * 2 * Math.PI) / 5;
    const dirX = Math.cos(theta);
    const dirZ = Math.sin(theta);
    const leg = box(0.3, 0.015, 0.035, metalMat);
    leg.position.set(dirX * 0.15, 0.032, dirZ * 0.15);
    leg.rotation.y = -theta;
    standGroup.add(leg);

    const pivot = new THREE.Group();
    pivot.name = `skeleton_wheel_${k}`;
    pivot.position.set(dirX * 0.3, SKELETON_WHEEL_RADIUS_M, dirZ * 0.3);
    pivot.rotation.y = -theta;
    const spinner = new THREE.Group();
    spinner.name = `skeleton_wheel_spinner_${k}`;
    const disc = cyl(SKELETON_WHEEL_RADIUS_M, SKELETON_WHEEL_RADIUS_M, 0.012, wheelMat, undefined, 20);
    disc.rotation.x = Math.PI / 2;
    spinner.add(disc);
    const hubCap = cyl(0.009, 0.009, 0.014, hubMat, undefined, 12);
    hubCap.rotation.x = Math.PI / 2;
    spinner.add(hubCap);
    // Chấm đánh dấu trên mặt bánh xe để thấy bánh đang lăn.
    const spoke = sph(0.004, hubMat, undefined);
    spoke.position.set(0.014, 0, 0);
    spinner.add(spoke);
    pivot.add(spinner);
    standGroup.add(pivot);
    wheelSpinners.push(spinner);
  }

  // Đánh dấu region lên mọi mesh (raycast hit → đi lên tìm region).
  spinGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.skeletonRegion) {
      let p: THREE.Object3D | null = o.parent;
      while (p && !p.userData.skeletonRegion) p = p.parent;
      if (p) o.userData.skeletonRegion = p.userData.skeletonRegion;
    }
  });
  for (const [, g] of regionGroups) tagGroup(g, g.userData.skeletonRegion as string);

  const rt: SkeletonRuntime = {
    root,
    spinGroup,
    standGroup,
    wheelSpinners,
    regionGroups,
    regionMaterials,
    yawRad: 0,
    committedYaw: 0,
    detached: new Set<string>(),
    ghostGroups: new Map<string, THREE.Group>(),
  };
  root.userData.skeletonRuntime = rt;
  return root;
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export function getSkeletonRuntime(
  obj: THREE.Object3D | null | undefined,
): SkeletonRuntime | null {
  let cur: THREE.Object3D | null | undefined = obj;
  while (cur) {
    const rt = cur.userData?.skeletonRuntime as SkeletonRuntime | undefined;
    if (rt) return rt;
    cur = cur.parent;
  }
  return null;
}

/** Tìm id vùng xương từ object raycast trúng (đi lên cây cha). */
export function findSkeletonRegionId(
  obj: THREE.Object3D | null | undefined,
): string | null {
  let cur: THREE.Object3D | null | undefined = obj;
  while (cur) {
    const id = cur.userData?.skeletonRegion as string | undefined;
    if (typeof id === 'string' && getSkeletonRegion(id)) return id;
    cur = cur.parent;
  }
  return null;
}

/**
 * Highlight vùng xương: hover → phát sáng cam nhạt; vùng đang chọn → phát
 * sáng cam đậm (giữ lại). Các vùng khác tắt phát sáng.
 */
export function setSkeletonRegionHighlight(
  rt: SkeletonRuntime,
  hoveredId: string | null,
  selectedId: string | null,
): void {
  for (const [id, mat] of rt.regionMaterials) {
    if (id === selectedId) {
      mat.emissive.setHex(0xb45309);
      mat.emissiveIntensity = 0.55;
    } else if (id === hoveredId) {
      mat.emissive.setHex(0xd97706);
      mat.emissiveIntensity = 0.4;
    } else {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    }
  }
}

/** Đặt góc xoay của xương quanh trục đứng (chân đế đứng yên). */
export function setSkeletonYaw(rt: SkeletonRuntime, yaw: number): void {
  rt.yawRad = yaw;
  rt.spinGroup.rotation.y = yaw;
}

/** Lăn bánh xe theo quãng đường chân đế vừa di chuyển (m). */
export function rollSkeletonWheels(rt: SkeletonRuntime, distanceM: number): void {
  const angle = distanceM / SKELETON_WHEEL_RADIUS_M;
  for (const spinner of rt.wheelSpinners) {
    spinner.rotation.z += angle;
  }
}

// ---------------------------------------------------------------------------
// Tháo rời từng vùng xương (Tran chốt 23:32 +07 ngày 2026-12-04)
// ---------------------------------------------------------------------------

/** Vật liệu bóng mờ (ghost) tại ổ cắm — vàng hổ phách, trong suốt, không bắt tia. */
const GHOST_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xf59e0b,
  transparent: true,
  opacity: 0.22,
  depthWrite: false,
});

/** Tâm hộp bao thế giới của một nhóm xương (cập nhật ma trận thế giới trước). */
function regionGroupCenterWorld(group: THREE.Group, out: THREE.Vector3): boolean {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return false;
  box.getCenter(out);
  return true;
}

/** Tâm thế giới hiện tại của một vùng xương (đang gắn hay đã tháo đều được). */
export function getSkeletonRegionCenterWorld(
  rt: SkeletonRuntime,
  regionId: string,
  out: THREE.Vector3,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group) return false;
  rt.root.updateWorldMatrix(true, true);
  return regionGroupCenterWorld(group, out);
}

/** Tâm thế giới của ổ cắm của một vùng (bóng mờ nếu có, không thì điểm ngắm chuẩn). */
export function getSkeletonRegionSocketWorld(
  rt: SkeletonRuntime,
  regionId: string,
  out: THREE.Vector3,
): boolean {
  const ghost = rt.ghostGroups.get(regionId);
  if (ghost) {
    rt.root.updateWorldMatrix(true, true);
    return regionGroupCenterWorld(ghost, out);
  }
  const region = getSkeletonRegion(regionId);
  if (!region) return false;
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const local = new THREE.Vector3(
    region.focusLocal.x,
    region.focusLocal.y,
    region.focusLocal.z,
  );
  local.applyAxisAngle(new THREE.Vector3(0, 1, 0), totalYaw);
  rt.root.updateWorldMatrix(true, true);
  out.copy(rt.root.position).add(local);
  return true;
}

/** Vùng xương có đang tháo rời khỏi bộ xương không. */
export function isSkeletonRegionDetached(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  return rt.detached.has(regionId);
}

/** Dựng bóng mờ (ghost) của một vùng: bản sao hình dáng tại ổ cắm, không bắt tia. */
function buildSkeletonGhost(group: THREE.Group, regionId: string): THREE.Group {
  const ghost = group.clone(true);
  ghost.name = `skeleton_ghost_${regionId}`;
  ghost.userData.skeletonRegion = undefined;
  ghost.userData.skeletonGhost = true;
  ghost.traverse((o) => {
    o.userData.skeletonRegion = undefined;
    o.userData.skeletonGhost = true;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.material = GHOST_MATERIAL;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      // Bóng mờ không chặn tia chuột — bấm xuyên qua nó tới xương thật.
      mesh.raycast = () => {};
    }
  });
  return ghost;
}

/**
 * Tháo rời một vùng xương: bóng mờ ở lại ổ cắm, xương tách ra lơ lửng
 * phía trước bộ xương (vị trí "đỗ"). Trả về false khi vùng không tồn tại
 * hoặc đã tháo rồi.
 */
export function detachSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || rt.detached.has(regionId)) return false;
  rt.root.updateWorldMatrix(true, true);

  // Tâm ổ cắm (trước khi tháo) = tâm hộp bao hiện tại của vùng.
  const socketCenter = new THREE.Vector3();
  if (!regionGroupCenterWorld(group, socketCenter)) return false;

  // Bóng mờ tại ổ cắm (con của spinGroup → xoay theo bộ xương).
  const ghost = buildSkeletonGhost(group, regionId);
  ghost.position.copy(group.position);
  ghost.quaternion.copy(group.quaternion);
  ghost.scale.copy(group.scale);
  rt.spinGroup.add(ghost);
  rt.ghostGroups.set(regionId, ghost);

  // Tách xương khỏi spinGroup → gắn vào root (không xoay theo xương nữa).
  rt.root.add(group);
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const park = computeSkeletonDetachParkCenter(socketCenter, totalYaw);
  const centerOffset = socketCenter
    .clone()
    .sub(rt.root.getWorldPosition(new THREE.Vector3()));
  const parkLocal = new THREE.Vector3(park.x, park.y, park.z)
    .sub(centerOffset);
  rt.root.worldToLocal(parkLocal);
  group.position.copy(parkLocal);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);

  rt.detached.add(regionId);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Lắp lại một vùng xương đã tháo: xương về đúng ổ cắm, bóng mờ biến mất.
 * Trả về false khi vùng không tồn tại hoặc đang gắn rồi.
 */
export function reattachSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || !rt.detached.has(regionId)) return false;
  const ghost = rt.ghostGroups.get(regionId);
  if (ghost) {
    ghost.removeFromParent();
    rt.ghostGroups.delete(regionId);
  }
  rt.spinGroup.add(group);
  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);
  rt.detached.delete(regionId);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Thả xương đã tháo gần ổ cắm → khớp vào (bắt dính trong bán kính
 * SKELETON_DETACH_SNAP_RADIUS_M). Thả sai chỗ → KHÔNG dính, KHÔNG có
 * chữ báo lỗi (hiện tượng tự dạy — nguyên tắc môi trường tự do).
 */
export function trySnapSkeletonRegion(
  rt: SkeletonRuntime,
  regionId: string,
): boolean {
  if (!rt.detached.has(regionId)) return false;
  const center = new THREE.Vector3();
  const socket = new THREE.Vector3();
  if (!getSkeletonRegionCenterWorld(rt, regionId, center)) return false;
  if (!getSkeletonRegionSocketWorld(rt, regionId, socket)) return false;
  if (center.distanceTo(socket) > SKELETON_DETACH_SNAP_RADIUS_M) return false;
  return reattachSkeletonRegion(rt, regionId);
}

/** Lắp lại tất cả xương đã tháo trong một lần. Trả về id các vùng đã lắp lại. */
export function reassembleAllSkeletonRegions(rt: SkeletonRuntime): string[] {
  const done: string[] = [];
  for (const regionId of [...rt.detached]) {
    if (reattachSkeletonRegion(rt, regionId)) done.push(regionId);
  }
  return done;
}

/**
 * Di chuyển xương đã tháo tới tâm thế giới cho trước (khi kéo bằng chuột /
 * cảm ứng) — kẹp trong phòng, không rơi khỏi sàn. Trả về false khi vùng
 * không tồn tại hoặc đang gắn.
 */
export function moveSkeletonDetachedRegion(
  rt: SkeletonRuntime,
  regionId: string,
  targetCenterWorld: THREE.Vector3,
): boolean {
  const group = rt.regionGroups.get(regionId);
  if (!group || !rt.detached.has(regionId)) return false;
  rt.root.updateWorldMatrix(true, true);
  const center = new THREE.Vector3();
  if (!regionGroupCenterWorld(group, center)) return false;
  const groupWorldPos = group.getWorldPosition(new THREE.Vector3());
  const centerOffset = center.clone().sub(groupWorldPos);
  const clamped = clampSkeletonDetachedCenter(
    targetCenterWorld.x,
    targetCenterWorld.y,
    targetCenterWorld.z,
  );
  const nextWorldPos = new THREE.Vector3(
    clamped.x,
    clamped.y,
    clamped.z,
  ).sub(centerOffset);
  rt.root.worldToLocal(nextWorldPos);
  group.position.copy(nextWorldPos);
  rt.root.updateWorldMatrix(true, true);
  return true;
}

/**
 * Tính điểm ngắm thế giới của một vùng (hoặc toàn thân khi regionId null)
 * để camera focus tới. Trả về khoảng cách camera nên đứng.
 */
export function getSkeletonRegionFocusWorld(
  rt: SkeletonRuntime,
  regionId: string | null,
  out: THREE.Vector3,
): number {
  // Vùng đã tháo: ngắm thẳng vào xương đang lơ lửng, không ngắm ổ cắm trống.
  if (regionId && rt.detached.has(regionId)) {
    const center = new THREE.Vector3();
    if (getSkeletonRegionCenterWorld(rt, regionId, center)) {
      out.copy(center);
      return 0.6;
    }
  }
  const region = regionId ? getSkeletonRegion(regionId) : null;
  const focusLocal = region
    ? region.focusLocal
    : SKELETON_FOCUS_WHOLE.focusLocal;
  const distance = region
    ? region.focusDistanceM
    : SKELETON_FOCUS_WHOLE.focusDistanceM;
  const totalYaw = rt.root.rotation.y + rt.yawRad;
  const local = new THREE.Vector3(focusLocal.x, focusLocal.y, focusLocal.z);
  local.applyAxisAngle(new THREE.Vector3(0, 1, 0), totalYaw);
  out.copy(rt.root.position).add(local);
  return distance;
}

/** Đếm số tam giác + số vật liệu riêng của mô hình (để đối chiếu catalog). */
export function countSkeletonModelStats(root: THREE.Group): {
  triangles: number;
  materials: number;
} {
  let triangles = 0;
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry | undefined;
    if (geo) {
      const pos = geo.getAttribute('position');
      const idx = geo.getIndex();
      triangles += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
    }
    const m = mesh.material;
    if (Array.isArray(m)) m.forEach((mm) => mats.add(mm));
    else if (m) mats.add(m);
  });
  return { triangles: Math.round(triangles), materials: mats.size };
}

/**
 * Bước mô phỏng mỗi khung hình: nhận góc xoay đã commit từ instanceState
 * (kéo vòng xong) và xoay tự động 360° khi đang ở chế độ quan sát.
 * Trả về true khi có thay đổi cần render thêm khung hình.
 */
export function stepSkeletonWorld(
  entries: SkeletonWorldEntry[],
  dt: number,
  autoRotateIds: ReadonlySet<string>,
): boolean {
  let changed = false;
  for (const e of entries) {
    const rt = getSkeletonRuntime(e.group);
    if (!rt) continue;
    const stateYaw = e.instance.instanceState.skeletonYawRad;
    if (typeof stateYaw === 'number' && rt.committedYaw !== stateYaw) {
      rt.yawRad = stateYaw;
      rt.committedYaw = stateYaw;
      rt.spinGroup.rotation.y = rt.yawRad;
      changed = true;
    }
    if (autoRotateIds.has(e.instanceId)) {
      rt.yawRad += SKELETON_AUTO_ROTATE_SPEED_RAD_S * dt;
      rt.spinGroup.rotation.y = rt.yawRad;
      changed = true;
    }
  }
  return changed;
}
