/**
 * AlO2-3D.ts — Mô hình 3D thí nghiệm Đốt bột nhôm trong không khí
 * (4Al + 3O₂ → 2Al₂O₃) của OpenLab 3D (Three.js, PBR).
 *
 * Bám sát video YouTube (Hóa học ABC, s2acQqW0zZ0) + SGK Hóa 9 Bài 18:
 *  - Lọ bột nhôm: Liberty Scientific A01060 — lọ nhựa trắng đục, nắp vặn
 *    đen, nhãn trắng "Aluminum — Powder, -325 mesh, Silver Bright",
 *    dải đỏ "FLAMMABLE SOLID" (ảnh hinh-tham-khao-al-p/lo-bot-nhom-liberty.jpg).
 *  - Đĩa kết tinh thủy tinh borosilicate 1000 mL, thành cao, đáy phẳng
 *    dày, có mỏ rót (eBay 318039796937).
 *  - Tờ giấy trắng A4 — mặt nền để đổ bột nhôm thành đống nhỏ.
 *  - Bình O₂: bình cầu 250 mL nạp sẵn O₂, ngoại hình GIỐNG HỆT bình Cl₂
 *    Tran gửi (nhãn trắng nhỏ dán ôm cổ bình, nút thủy tinh mài hình
 *    giọt nước, vạch chia 100–250 mL ôm thân) — chỉ khác khí bên trong
 *    là O₂ KHÔNG MÀU thay vì Cl₂ vàng lục. Trên cổ bình có kẹp Keck
 *    nhựa màu đỏ kẹp chặt nút bình (node trên bình, không phải món
 *    riêng — Q6 bài P + O₂; kẹp DÙNG ĐƯỢC như thật: bấm để tháo/lắp).
 *
 * Trên màn hình KHÔNG có bàn tay — học sinh thao tác bằng con trỏ chuột.
 */

import * as THREE from 'three';
import type { AlO2State } from './alO2/alO2Engine';
import { AL_O2_REACTION, AL2O3_G_PER_AL_G, alEffectScale } from './alO2/alO2Engine';

/* ------------------------------------------------------------------ */
/* Vật liệu dùng chung                                                 */
/* ------------------------------------------------------------------ */

function clearGlassMat(opacity = 0.25): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xcbe0f5,
    transparent: true,
    opacity,
    roughness: 0.03,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.8,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

const whitePlasticMat = new THREE.MeshStandardMaterial({
  color: 0xf1f5f9,
  roughness: 0.45,
  metalness: 0.0,
});

const blackCapMat = new THREE.MeshStandardMaterial({
  color: 0x1f2937,
  roughness: 0.55,
  metalness: 0.1,
});

const alPowderMat = new THREE.MeshStandardMaterial({
  color: 0x9aa0a6,
  roughness: 0.85,
  metalness: 0.55,
  envMapIntensity: 0.8,
});

const al2o3PowderMat = new THREE.MeshStandardMaterial({
  color: 0xf8fafc,
  roughness: 1.0,
  metalness: 0.0,
});

const paperMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.9,
  metalness: 0.0,
  side: THREE.DoubleSide,
});

const keckRedMat = new THREE.MeshStandardMaterial({
  color: 0xdc2626,
  roughness: 0.5,
  metalness: 0.05,
});

const steelMat = new THREE.MeshStandardMaterial({
  color: 0xb8c2cc,
  metalness: 0.9,
  roughness: 0.28,
  envMapIntensity: 1.4,
});

/** Ngọn lửa mồi trong đĩa (vàng cam, gốc hơi xanh như video). */
const pilotFlameMat = new THREE.MeshBasicMaterial({
  color: 0xffa726,
  transparent: true,
  opacity: 0.85,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const pilotFlameCoreMat = new THREE.MeshBasicMaterial({
  color: 0x4fc3f7,
  transparent: true,
  opacity: 0.7,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

/** Lửa bột nhôm đang cháy: vàng cam sáng chói, lõi trắng. */
const burnFlameMat = new THREE.MeshBasicMaterial({
  color: 0xffb300,
  transparent: true,
  opacity: 0.92,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

const burnFlameCoreMat = new THREE.MeshBasicMaterial({
  color: 0xfffde7,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});

function tagRuntime(group: THREE.Group, kind: string): void {
  group.userData.__alO2Runtime = { kind };
}

/* ------------------------------------------------------------------ */
/* Nhãn CanvasTexture                                                  */
/* ------------------------------------------------------------------ */

/** Nhãn lọ bột nhôm Liberty A01060 (theo ảnh thật): nền trắng, tiêu đề
 *  "Aluminum", "Powder, -325 mesh", "Silver Bright — A.W. 26.98",
 *  dải đỏ "FLAMMABLE SOLID" ở đáy nhãn. */
function createAlPowderLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho nhãn bột nhôm');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 512, 384);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 52px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Aluminum', 256, 52);
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('Powder, -325 mesh', 256, 118);
  ctx.fillText('Silver Bright', 256, 162);
  ctx.font = '28px Arial, sans-serif';
  ctx.fillText('Al  A.W. 26.98', 256, 208);
  ctx.font = '26px Arial, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText('100 g', 256, 252);
  // Dải đỏ FLAMMABLE SOLID ở đáy nhãn (như ảnh thật).
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(0, 300, 512, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText('FLAMMABLE SOLID', 256, 328);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Nhãn trắng nhỏ dán ôm cổ bình O₂ (giống nhãn bình Cl₂ Tran gửi). */
function createO2NeckLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho nhãn bình O₂');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 64px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('O₂', 128, 52);
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('OXYGEN', 128, 104);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/* 1. Lọ bột nhôm — Liberty Scientific A01060                          */
/* ------------------------------------------------------------------ */

export function buildAlPowderBottleModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'al-powder-bottle';
  tagRuntime(root, 'al-powder-bottle');

  // Thân lọ nhựa trắng đục: Ø 7 cm, cao 11 cm (phần thân, chưa tính nắp).
  const bodyGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.11, 32);
  const body = new THREE.Mesh(bodyGeo, whitePlasticMat);
  body.name = 'al_bottle_body';
  body.position.y = 0.055;
  root.add(body);
  // Vai lọ thu nhỏ dần lên miệng.
  const shoulderGeo = new THREE.CylinderGeometry(0.02, 0.035, 0.02, 32);
  const shoulder = new THREE.Mesh(shoulderGeo, whitePlasticMat);
  shoulder.name = 'al_bottle_shoulder';
  shoulder.position.y = 0.12;
  root.add(shoulder);

  // Bề mặt bột nhôm xám bạc nhìn thấy khi mở nắp (ẩn khi đậy nắp).
  const powderGeo = new THREE.CircleGeometry(0.018, 32);
  const powder = new THREE.Mesh(powderGeo, alPowderMat);
  powder.name = 'al_powder_surface';
  powder.rotation.x = -Math.PI / 2;
  powder.position.y = 0.128;
  powder.visible = false;
  root.add(powder);

  // Nắp vặn nhựa đen (nhấp để mở/đóng — userData để viewport bắt tap).
  const capGroup = new THREE.Group();
  capGroup.name = 'al_cap';
  const capGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.022, 32);
  const cap = new THREE.Mesh(capGeo, blackCapMat);
  cap.position.y = 0.011;
  capGroup.add(cap);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.002, 0.02, 0.003),
      blackCapMat,
    );
    rib.position.set(Math.cos(a) * 0.024, 0.011, Math.sin(a) * 0.024);
    rib.rotation.y = -a;
    capGroup.add(rib);
  }
  capGroup.position.set(0, 0.13, 0);
  capGroup.userData.isAlO2JarCap = true;
  root.add(capGroup);

  // Nhãn quấn quanh thân: "Aluminum — Powder, -325 mesh" + dải đỏ.
  const labelTex = createAlPowderLabelTexture();
  const labelGeo = new THREE.CylinderGeometry(0.0355, 0.0355, 0.075, 32, 1, true);
  const label = new THREE.Mesh(
    labelGeo,
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.5,
      metalness: 0.0,
    }),
  );
  label.name = 'al_label';
  label.position.y = 0.055;
  root.add(label);

  return root;
}

/** Cập nhật lọ bột nhôm theo trạng thái: nắp mở thì nắp lệch sang bên
 *  và thấy bề mặt bột; nắp đóng thì nắp đậy kín. */
export function updateAlO2BottleVisuals(root: THREE.Group, jarOpen: boolean): void {
  const cap = root.getObjectByName('al_cap');
  if (cap) {
    cap.position.set(jarOpen ? 0.045 : 0, jarOpen ? 0.145 : 0.13, jarOpen ? 0.02 : 0);
    cap.rotation.z = jarOpen ? 0.5 : 0;
  }
  const powder = root.getObjectByName('al_powder_surface');
  if (powder) powder.visible = jarOpen;
}

/* ------------------------------------------------------------------ */
/* 2. Đĩa kết tinh thủy tinh borosilicate 1000 mL (có mỏ rót)         */
/* ------------------------------------------------------------------ */

let cachedSoftSmokeTex: THREE.CanvasTexture | null = null;
/** Texture tròn mềm cho khói: trắng đặc ở tâm, mờ dần ra rìa. */
function getSoftSmokeTexture(): THREE.CanvasTexture {
  if (cachedSoftSmokeTex) return cachedSoftSmokeTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedSoftSmokeTex = tex;
  return tex;
}

function buildFlameCone(
  radius: number,
  height: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material,
  name: string,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const outer = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 24), outerMat);
  outer.name = `${name}_outer`;
  outer.position.y = height / 2;
  g.add(outer);
  const inner = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.55, height * 0.62, 24),
    innerMat,
  );
  inner.name = `${name}_inner`;
  inner.position.y = height * 0.31;
  g.add(inner);
  return g;
}

/** Tia lửa trắng bắn tung khi bột nhôm cháy (36 hạt, bay lên rồi rơi). */
function buildSparkPoints(): THREE.Points {
  const count = 36;
  const positions = new Float32Array(count * 3);
  const speeds: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.03;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 0.01 + Math.random() * 0.09;
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds.push(0.08 + Math.random() * 0.12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.0055,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'burn_sparks';
  points.userData.speeds = speeds;
  points.userData.baseY = Array.from({ length: count }, (_, i) => positions[i * 3 + 1]);
  return points;
}

export function buildCrystallizingDishModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'crystallizing-dish';
  tagRuntime(root, 'crystallizing-dish');

  // Thân đĩa: thành cao 10 cm, Ø 19 cm, thủy tinh trong suốt.
  const wallGeo = new THREE.CylinderGeometry(0.095, 0.092, 0.1, 48, 1, true);
  const wall = new THREE.Mesh(wallGeo, clearGlassMat(0.22));
  wall.name = 'dish_wall';
  wall.position.y = 0.05;
  wall.renderOrder = 4;
  root.add(wall);
  // Đáy phẳng dày.
  const bottomGeo = new THREE.CircleGeometry(0.092, 48);
  const bottom = new THREE.Mesh(
    bottomGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.3,
      roughness: 0.05,
    }),
  );
  bottom.name = 'dish_bottom';
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.002;
  root.add(bottom);
  // Vành đĩa.
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.095, 0.002, 8, 48),
    clearGlassMat(0.4),
  );
  rim.name = 'dish_rim';
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.1;
  root.add(rim);
  // Mỏ rót trên vành đĩa (như ảnh thật).
  const spout = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.025, 16), clearGlassMat(0.35));
  spout.name = 'dish_spout';
  spout.position.set(0.098, 0.1, 0);
  spout.rotation.z = -Math.PI / 2.3;
  root.add(spout);

  // Ngọn lửa mồi trong đĩa (đốt bằng đèn cồn) — ẩn mặc định.
  const dishFire = buildFlameCone(0.02, 0.05, pilotFlameMat, pilotFlameCoreMat, 'dish_fire');
  dishFire.position.set(0, 0.005, 0);
  dishFire.visible = false;
  root.add(dishFire);

  // Đống bột nhôm đã rắc vào đĩa nhưng chưa cháy — ẩn mặc định.
  const powderPile = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 24, 12),
    alPowderMat,
  );
  powderPile.name = 'powder_pile';
  powderPile.scale.set(1, 0.22, 1);
  powderPile.position.y = 0.006;
  powderPile.visible = false;
  root.add(powderPile);

  // Ngọn lửa bột nhôm đang cháy: vàng cam sáng chói + tia lửa trắng.
  const burnFlame = buildFlameCone(0.045, 0.11, burnFlameMat, burnFlameCoreMat, 'burn_flame');
  burnFlame.position.set(0, 0.005, 0);
  burnFlame.visible = false;
  burnFlame.add(buildSparkPoints());
  root.add(burnFlame);

  // Bột trắng Al₂O₃ còn lại sau khi cháy — ẩn mặc định.
  const al2o3 = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 24, 12),
    al2o3PowderMat,
  );
  al2o3.name = 'al2o3_powder';
  al2o3.scale.set(1, 0.18, 1);
  al2o3.position.y = 0.005;
  al2o3.visible = false;
  root.add(al2o3);

  return root;
}

/** Cập nhật đĩa theo trạng thái engine (gọi sau mỗi action + mỗi tick). */
export function updateAlO2DishVisuals(root: THREE.Group, s: AlO2State): void {
  const dishFire = root.getObjectByName('dish_fire');
  if (dishFire) dishFire.visible = s.dishFireLit && !s.burning;
  const powderPile = root.getObjectByName('powder_pile');
  if (powderPile) {
    powderPile.visible = s.powderInDishG > 0;
    const k = Math.max(0.25, Math.min(1.2, 0.3 + s.powderInDishG * 0.4));
    powderPile.scale.set(k, 0.22 * k, k);
  }
  const burnFlame = root.getObjectByName('burn_flame');
  if (burnFlame) {
    burnFlame.visible = s.burning;
    const k = alEffectScale(Math.max(s.burnEpisodeTotalG, 0.1));
    burnFlame.scale.set(k, Math.min(1.4, k), k);
  }
  const al2o3 = root.getObjectByName('al2o3_powder');
  if (al2o3) {
    al2o3.visible = s.al2o3MassG > 0;
    const k = Math.max(0.3, Math.min(1.3, 0.3 + s.al2o3MassG * 0.3));
    al2o3.scale.set(k, 0.18 * k, k);
  }
}

/** Hiệu ứng động mỗi frame: lửa cháy nhấp nháy + tia lửa bay lên. */
export function animateAlO2Dish(root: THREE.Group, tSec: number, s: AlO2State): void {
  const burnFlame = root.getObjectByName('burn_flame');
  if (burnFlame?.visible) {
    const flicker = 1 + 0.12 * Math.sin(tSec * 23) + 0.06 * Math.sin(tSec * 41);
    const k = alEffectScale(Math.max(s.burnEpisodeTotalG, 0.1)) * flicker;
    burnFlame.scale.set(k, Math.min(1.5, k * 1.05), k);
    const sparks = burnFlame.getObjectByName('burn_sparks') as THREE.Points | undefined;
    if (sparks) {
      const pos = sparks.geometry.getAttribute('position') as THREE.BufferAttribute;
      const speeds = (sparks.userData.speeds as number[]) ?? [];
      const baseY = (sparks.userData.baseY as number[]) ?? [];
      for (let i = 0; i < pos.count; i++) {
        const y = baseY[i] + ((tSec * (speeds[i] ?? 0.1)) % 0.12);
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      (sparks.material as THREE.PointsMaterial).opacity =
        0.6 + 0.35 * Math.sin(tSec * 31);
    }
  }
  const dishFire = root.getObjectByName('dish_fire');
  if (dishFire?.visible) {
    const flicker = 1 + 0.08 * Math.sin(tSec * 17);
    dishFire.scale.set(flicker, 1 + 0.1 * Math.sin(tSec * 29), flicker);
  }
}

/* ------------------------------------------------------------------ */
/* 3. Tờ giấy trắng A4                                                 */
/* ------------------------------------------------------------------ */

export function buildWhitePaperModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'white-paper';
  tagRuntime(root, 'white-paper');

  // Tờ giấy A4 nằm trên mặt bàn (297 × 210 mm, dày ~0,1 mm → vẽ 1 mm cho nhìn thấy).
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.297, 0.001, 0.21), paperMat);
  sheet.name = 'paper_sheet';
  sheet.position.y = 0.0005;
  root.add(sheet);

  // Đống bột nhôm xám trên giấy — ẩn mặc định.
  const pile = new THREE.Mesh(new THREE.SphereGeometry(0.035, 24, 12), alPowderMat);
  pile.name = 'powder_pile';
  pile.scale.set(1, 0.3, 1);
  pile.position.y = 0.003;
  pile.visible = false;
  root.add(pile);

  return root;
}

/** Cập nhật tờ giấy theo lượng bột trên giấy (g). */
export function updateAlO2PaperVisuals(root: THREE.Group, powderG: number): void {
  const pile = root.getObjectByName('powder_pile');
  if (pile) {
    pile.visible = powderG > 0;
    const k = Math.max(0.3, Math.min(1.6, 0.4 + powderG * 0.5));
    pile.scale.set(k, 0.3 * k, k);
  }
}

/* ------------------------------------------------------------------ */
/* 4. Bình cầu O₂ 250 mL (dùng chung Al + P) + kẹp Keck               */
/* ------------------------------------------------------------------ */

/** Kẹp Keck nhựa màu đỏ: 2 càng ôm cổ bình + khối bản lề + 2 tai bấm.
 *  Nhóm có userData.isKeckClamp = true để viewport bắt tap tháo/lắp. */
function buildKeckClampModel(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'keck_clamp';
  g.userData.isKeckClamp = true;
  // Khối bản lề ở phía sau cổ bình.
  const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.008), keckRedMat);
  hinge.name = 'keck_hinge';
  hinge.position.set(0, 0, -0.02);
  g.add(hinge);
  // 2 càng ôm quanh cổ bình (vòng cung ~240°).
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(
      new THREE.TorusGeometry(0.016, 0.0035, 8, 24, Math.PI * 1.3),
      keckRedMat,
    );
    arm.name = `keck_arm_${side > 0 ? 'right' : 'left'}`;
    arm.rotation.x = Math.PI / 2;
    arm.rotation.z = side > 0 ? -Math.PI * 0.15 : Math.PI * 0.15;
    arm.position.y = 0;
    g.add(arm);
    // Tai bấm để tháo/lắp kẹp.
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.008, 0.012), keckRedMat);
    tab.name = `keck_tab_${side > 0 ? 'right' : 'left'}`;
    tab.position.set(side * 0.02, 0, -0.012);
    tab.rotation.y = side * 0.5;
    g.add(tab);
  }
  return g;
}

export function buildO2FlaskModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'o2-flask';
  tagRuntime(root, 'o2-flask');

  // Thân bình cầu: hình cầu Ø 85 mm, đáy hơi phẳng để đặt vững trên bàn
  // (dạng bình cầu đáy phẳng — như bình Florence dùng trong PTN trường học).
  const bodyGeo = new THREE.SphereGeometry(0.0425, 32, 24);
  const body = new THREE.Mesh(bodyGeo, clearGlassMat(0.22));
  body.name = 'o2_body';
  body.scale.set(1, 0.92, 1);
  body.position.y = 0.039;
  body.renderOrder = 4;
  root.add(body);
  // Khí O₂ không màu — chỉ vẽ một lớp trong suốt rất nhạt để thấy ranh giới.
  const gasGeo = new THREE.SphereGeometry(0.04, 32, 24);
  const gas = new THREE.Mesh(
    gasGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.04,
      roughness: 0.1,
    }),
  );
  gas.name = 'o2_gas';
  gas.scale.set(1, 0.92, 1);
  gas.position.y = 0.039;
  root.add(gas);
  // Cổ bình.
  const neckGeo = new THREE.CylinderGeometry(0.013, 0.017, 0.035, 24, 1, true);
  const neck = new THREE.Mesh(neckGeo, clearGlassMat(0.25));
  neck.name = 'o2_neck';
  neck.position.y = 0.092;
  neck.renderOrder = 4;
  root.add(neck);
  // Vành cổ.
  const neckRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.013, 0.0018, 8, 24),
    clearGlassMat(0.4),
  );
  neckRim.name = 'o2_neck_rim';
  neckRim.rotation.x = Math.PI / 2;
  neckRim.position.y = 0.11;
  root.add(neckRim);

  // Vạch chia 100–250 mL ôm sát thân (3 vòng mảnh, mờ).
  [0.03, 0.05, 0.068].forEach((y, i) => {
    const r = Math.sqrt(Math.max(0.0004, 0.0425 * 0.0425 - (y - 0.039) * (y - 0.039)));
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.0006, 6, 48),
      new THREE.MeshBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.55 }),
    );
    ring.name = `o2_graduation_${i}`;
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    root.add(ring);
  });

  // Nhãn trắng nhỏ dán ôm sát cổ bình, ghi "O₂".
  const labelTex = createO2NeckLabelTexture();
  const labelGeo = new THREE.CylinderGeometry(0.0175, 0.0175, 0.022, 24, 1, true, -0.9, 1.8);
  const label = new THREE.Mesh(
    labelGeo,
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.5 }),
  );
  label.name = 'o2_label';
  label.position.y = 0.088;
  root.add(label);

  // Nút thủy tinh mài hình giọt nước (mặc định đậy kín) — nhấp để mở/đóng.
  const stopperGroup = new THREE.Group();
  stopperGroup.name = 'o2_stopper';
  stopperGroup.userData.isO2FlaskStopper = true;
  const stopperBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.016, 24, 16),
    new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.55,
      roughness: 0.08,
      clearcoat: 1.0,
    }),
  );
  stopperBall.name = 'o2_stopper_ball';
  stopperBall.scale.set(1, 1.35, 1);
  stopperBall.position.y = 0.02;
  stopperGroup.add(stopperBall);
  const stopperStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.011, 0.02, 16),
    stopperBall.material as THREE.Material,
  );
  stopperStem.name = 'o2_stopper_stem';
  stopperStem.position.y = 0.0;
  stopperGroup.add(stopperStem);
  stopperGroup.position.set(0, 0.11, 0);
  root.add(stopperGroup);

  // Kẹp Keck đỏ kẹp chặt chỗ nối nút – cổ bình (mặc định ĐANG kẹp).
  const keck = buildKeckClampModel();
  keck.position.set(0, 0.112, 0);
  root.add(keck);

  // Ngọn lửa sáng chói khi bột cháy trong bình — ẩn mặc định.
  const burnFlame = buildFlameCone(0.02, 0.05, burnFlameMat, burnFlameCoreMat, 'flask_burn_flame');
  burnFlame.position.set(0, 0.012, 0);
  burnFlame.visible = false;
  root.add(burnFlame);

  // Khói trắng P₂O₅ / bột trắng Al₂O₃ sau khi cháy trong bình — ẩn mặc
  // định. Dùng texture tròn mềm (tâm đặc, rìa mờ dần) để khói trông như
  // cụm khói thật chứ không phải quả bóng trắng đặc.
  const smoke = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: getSoftSmokeTexture(),
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    }),
  );
  smoke.name = 'flask_smoke';
  smoke.scale.set(1, 0.9, 1);
  smoke.position.y = 0.04;
  smoke.visible = false;
  root.add(smoke);

  // Bột trắng Al₂O₃ đọng ở đáy bình sau khi cháy — ẩn mặc định.
  const residue = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 16, 8),
    al2o3PowderMat,
  );
  residue.name = 'flask_al2o3';
  residue.scale.set(1, 0.25, 1);
  residue.position.y = 0.004;
  residue.visible = false;
  root.add(residue);

  // --- Thí nghiệm P + O₂ (R18) — chớp sáng trắng-vàng chói lòa, bột
  // trắng P₂O₅, dung dịch H₃PO₄ sau khi phun nước. Ẩn mặc định. ---
  const flash = new THREE.Group();
  flash.name = 'flask_flash';
  const flashBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0xfff6c0,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  flashBall.name = 'flask_flash_ball';
  flash.add(flashBall);
  const flashLight = new THREE.PointLight(0xfff2b0, 0, 0.6, 1.6);
  flashLight.name = 'flask_flash_light';
  flash.add(flashLight);
  flash.position.y = 0.04;
  flash.visible = false;
  root.add(flash);

  // Bột trắng P₂O₅ đọng ở đáy bình sau khi cháy — ẩn mặc định.
  const p2o5 = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 16, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0 }),
  );
  p2o5.name = 'flask_p2o5';
  p2o5.scale.set(1, 0.25, 1);
  p2o5.position.y = 0.004;
  p2o5.visible = false;
  root.add(p2o5);

  // Dung dịch H₃PO₄ trong suốt ở đáy bình sau khi phun nước — ẩn mặc định.
  const solution = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.032, 0.006, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.35,
      roughness: 0.05,
    }),
  );
  solution.name = 'flask_solution';
  solution.position.y = 0.006;
  solution.visible = false;
  root.add(solution);

  return root;
}

/** Cập nhật bình O₂ theo trạng thái engine + trạng thái kẹp Keck. */
export function updateAlO2FlaskVisuals(
  root: THREE.Group,
  s: AlO2State,
  keckClampOn: boolean,
): void {
  const stopper = root.getObjectByName('o2_stopper');
  if (stopper) {
    // Mở nút: nút nhấc lên và nghiêng sang bên; đậy: nút về chỗ cũ.
    stopper.position.set(s.o2FlaskOpen ? 0.035 : 0, s.o2FlaskOpen ? 0.13 : 0.11, s.o2FlaskOpen ? 0.015 : 0);
    stopper.rotation.z = s.o2FlaskOpen ? -0.6 : 0;
  }
  const keck = root.getObjectByName('keck_clamp');
  if (keck) {
    if (keckClampOn) {
      // Đang kẹp: ôm chặt chỗ nối nút – cổ bình.
      keck.position.set(0, 0.112, 0);
      keck.rotation.set(0, 0, 0);
    } else {
      // Đã tháo: kẹp nằm nghiêng trên mặt bàn cạnh bình.
      keck.position.set(0.055, 0.006, 0.03);
      keck.rotation.set(Math.PI / 2.2, 0, 0.7);
    }
  }
  const flame = root.getObjectByName('flask_burn_flame');
  if (flame) {
    flame.visible = s.flaskBurning;
    const k = 0.8 + 0.5 * s.flaskBurnProgress;
    flame.scale.set(k, k, k);
  }
  const smoke = root.getObjectByName('flask_smoke');
  if (smoke instanceof THREE.Mesh) {
    const showSmoke = s.flaskBurning || s.flaskBurnDone;
    smoke.visible = showSmoke;
    const mat = smoke.material as THREE.MeshStandardMaterial;
    mat.opacity = s.flaskBurning
      ? 0.25 + 0.45 * s.flaskBurnProgress
      : s.flaskBurnDone
        ? 0.55
        : 0;
  }
  const residue = root.getObjectByName('flask_al2o3');
  if (residue) {
    residue.visible = s.flaskAl2o3MassG > 0;
    const k = Math.max(0.4, Math.min(1.4, 0.4 + s.flaskAl2o3MassG * 0.5));
    residue.scale.set(k, 0.25 * k, k);
  }
}

/** Hiệu ứng động mỗi frame cho bình O₂: lửa nhấp nháy khi đang cháy. */
export function animateAlO2Flask(root: THREE.Group, tSec: number, s: AlO2State): void {
  const flame = root.getObjectByName('flask_burn_flame');
  if (flame?.visible) {
    const flicker = 1 + 0.15 * Math.sin(tSec * 27) + 0.08 * Math.sin(tSec * 47);
    const k = (0.8 + 0.5 * s.flaskBurnProgress) * flicker;
    flame.scale.set(k, k, k);
  }
}

/* ------------------------------------------------------------------ */
/* Kết quả thí nghiệm — dữ liệu cho thẻ Kết Quả Phản Ứng               */
/* ------------------------------------------------------------------ */

export interface AlO2ResultCardData {
  equation: string;
  nameVi: string;
  /** Đã cháy trong đĩa (không khí mở). */
  dishBurnedG: number;
  dishAl2o3G: number;
  dishHeatKJ: number;
  /** Đã cháy trong bình O₂. */
  flaskBurnedG: number;
  flaskAl2o3G: number;
  flaskHeatKJ: number;
  o2RemainingMl: number;
}

export function alO2ResultCard(s: AlO2State): AlO2ResultCardData {
  return {
    equation: AL_O2_REACTION.equation,
    nameVi: AL_O2_REACTION.nameVi,
    dishBurnedG: s.totalBurnedG,
    dishAl2o3G: s.al2o3MassG,
    dishHeatKJ: s.heatKJ,
    flaskBurnedG: s.flaskAl2o3MassG / AL2O3_G_PER_AL_G,
    flaskAl2o3G: s.flaskAl2o3MassG,
    flaskHeatKJ: s.flaskHeatKJ,
    o2RemainingMl: s.o2RemainingMl,
  };
}
