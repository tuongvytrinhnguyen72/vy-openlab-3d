/**
 * PO2-3D.ts — Mô hình 3D thí nghiệm Đốt phosphor đỏ trong khí oxi (R18):
 * 4P + 5O₂ → 2P₂O₅ (SGK Hóa 8 Bài 24; video TikTok @thinghiemne
 * 7218026921932655899).
 *
 * Bám sát ảnh thật lọ P đỏ Johnson Fine Chemicals (hinh-tham-khao-al-p/
 * lo-p-trang-do.png): lọ nhựa trắng, nắp vặn đỏ, nhãn trắng viền xanh
 * "Laboratory Reagent — PHOSPHORUS RED for Synthesis — P — A.W. 30.97".
 * Bình O₂ dùng chung với bài Al (node chớp sáng / bột P₂O₅ / dung dịch
 * H₃PO₄ được thêm vào buildO2FlaskModel trong AlO2-3D.ts).
 *
 * Trên màn hình KHÔNG có bàn tay — học sinh thao tác bằng con trỏ chuột.
 */
import * as THREE from 'three';
import type { AlO2State } from './alO2/alO2Engine';
import {
  P_O2_REACTION,
  pO2EffectScale,
  type PO2State,
} from './pO2/pO2Engine';

function tagRuntime(group: THREE.Group, kind: string): void {
  group.userData.__pO2Runtime = { kind };
}

/* ------------------------------------------------------------------ */
/* Vật liệu dùng chung                                                 */
/* ------------------------------------------------------------------ */

const whitePlasticMat = new THREE.MeshStandardMaterial({
  color: 0xf8fafc,
  roughness: 0.55,
  metalness: 0.0,
});

const redCapMat = new THREE.MeshStandardMaterial({
  color: 0xc8102e,
  roughness: 0.45,
  metalness: 0.05,
});

const redPhosphorusPowderMat = new THREE.MeshStandardMaterial({
  color: 0x8b1a1a,
  roughness: 0.95,
  metalness: 0.0,
});

/* ------------------------------------------------------------------ */
/* Nhãn lọ P đỏ (CanvasTexture)                                        */
/* ------------------------------------------------------------------ */

/**
 * Nhãn lọ P đỏ Johnson Fine Chemicals: nền trắng, viền xanh, dòng
 * "Laboratory Reagent", "PHOSPHORUS RED", "for Synthesis",
 * "P — A.W. 30.97", pictogram ngọn lửa (hình thoi đỏ) + "DANGER".
 */
export function createRedPhosphorusLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho nhãn lọ P đỏ');
  // Nền trắng + viền xanh.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 512, 640);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 484, 612);
  ctx.fillStyle = '#166534';
  ctx.fillRect(14, 14, 484, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('Laboratory Reagent', 256, 52);
  // Tên chất.
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 52px Arial';
  ctx.fillText('PHOSPHORUS', 256, 150);
  ctx.font = 'bold 52px Arial';
  ctx.fillText('RED', 256, 212);
  ctx.font = '28px Arial';
  ctx.fillStyle = '#374151';
  ctx.fillText('for Synthesis', 256, 258);
  ctx.font = 'bold 34px Arial';
  ctx.fillStyle = '#111827';
  ctx.fillText('P  —  A.W. 30.97', 256, 318);
  ctx.font = '24px Arial';
  ctx.fillStyle = '#374151';
  ctx.fillText('CAS 7723-14-0', 256, 356);
  // Pictogram GHS ngọn lửa: hình thoi viền đỏ, ngọn lửa đen bên trong.
  ctx.save();
  ctx.translate(256, 452);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 10;
  ctx.strokeRect(-52, -52, 104, 104);
  ctx.restore();
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.moveTo(256, 420);
  ctx.bezierCurveTo(278, 448, 282, 466, 272, 484);
  ctx.bezierCurveTo(266, 492, 254, 492, 248, 484);
  ctx.bezierCurveTo(238, 470, 240, 446, 256, 420);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(256, 452);
  ctx.bezierCurveTo(266, 466, 266, 478, 256, 486);
  ctx.bezierCurveTo(246, 478, 246, 466, 256, 452);
  ctx.fillStyle = '#f59e0b';
  ctx.fill();
  // Dải cảnh báo đỏ.
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(14, 556, 484, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Arial';
  ctx.fillText('DANGER — FLAMMABLE SOLID', 256, 594);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ------------------------------------------------------------------ */
/* Lọ bột phosphor đỏ                                                  */
/* ------------------------------------------------------------------ */

/**
 * Lọ P đỏ Johnson Fine Chemicals: lọ nhựa trắng Ø 7 cm, cao 11 cm,
 * nắp vặn đỏ (nhấp để mở/đóng — userData để viewport bắt tap), nhãn
 * trắng viền xanh quấn quanh thân, bề mặt bột đỏ nâu thấy khi mở nắp.
 */
export function buildRedPhosphorusBottleModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'red-phosphorus-bottle';
  tagRuntime(root, 'red-phosphorus-bottle');

  // Thân lọ nhựa trắng đục: Ø 7 cm, cao 11 cm.
  const bodyGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.11, 32);
  const body = new THREE.Mesh(bodyGeo, whitePlasticMat);
  body.name = 'p_bottle_body';
  body.position.y = 0.055;
  root.add(body);
  // Vai lọ thu nhỏ dần lên miệng.
  const shoulderGeo = new THREE.CylinderGeometry(0.02, 0.035, 0.02, 32);
  const shoulder = new THREE.Mesh(shoulderGeo, whitePlasticMat);
  shoulder.name = 'p_bottle_shoulder';
  shoulder.position.y = 0.12;
  root.add(shoulder);

  // Bề mặt bột phosphor đỏ nâu nhìn thấy khi mở nắp (ẩn khi đậy nắp).
  const powderGeo = new THREE.CircleGeometry(0.018, 32);
  const powder = new THREE.Mesh(powderGeo, redPhosphorusPowderMat);
  powder.name = 'p_powder_surface';
  powder.rotation.x = -Math.PI / 2;
  powder.position.y = 0.128;
  powder.visible = false;
  root.add(powder);

  // Nắp vặn nhựa đỏ (nhấp để mở/đóng — userData để viewport bắt tap).
  const capGroup = new THREE.Group();
  capGroup.name = 'p_cap';
  const capGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.022, 32);
  const cap = new THREE.Mesh(capGeo, redCapMat);
  cap.position.y = 0.011;
  capGroup.add(cap);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.002, 0.02, 0.003),
      redCapMat,
    );
    rib.position.set(Math.cos(a) * 0.024, 0.011, Math.sin(a) * 0.024);
    rib.rotation.y = -a;
    capGroup.add(rib);
  }
  capGroup.position.set(0, 0.13, 0);
  capGroup.userData.isPO2JarCap = true;
  root.add(capGroup);

  // Nhãn quấn quanh thân: "PHOSPHORUS RED for Synthesis — P — A.W. 30.97".
  const labelTex = createRedPhosphorusLabelTexture();
  const labelGeo = new THREE.CylinderGeometry(0.0355, 0.0355, 0.075, 32, 1, true);
  const label = new THREE.Mesh(
    labelGeo,
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.5,
      metalness: 0.0,
    }),
  );
  label.name = 'p_label';
  label.position.y = 0.055;
  root.add(label);

  return root;
}

/** Cập nhật lọ P đỏ theo trạng thái: nắp mở thì nắp lệch sang bên và
 *  thấy bề mặt bột đỏ; nắp đóng thì nắp đậy kín. */
export function updatePO2BottleVisuals(root: THREE.Group, jarOpen: boolean): void {
  const cap = root.getObjectByName('p_cap');
  if (cap) {
    cap.position.set(jarOpen ? 0.03 : 0, jarOpen ? 0.145 : 0.13, jarOpen ? 0.012 : 0);
    cap.rotation.z = jarOpen ? -0.5 : 0;
  }
  const powder = root.getObjectByName('p_powder_surface');
  if (powder) powder.visible = jarOpen;
}

/* ------------------------------------------------------------------ */
/* Bình O₂ — visual riêng cho bài P (gộp với visual bài Al)            */
/* ------------------------------------------------------------------ */

/**
 * Cập nhật bình O₂ theo trạng thái P + trạng thái Al (bình dùng chung
 * 2 bài): nút mở khi một trong hai bài mở; kẹp Keck dùng chung; khói
 * trắng lấy max của 2 bài; chớp sáng P (trắng-vàng, to và sáng hơn lửa
 * Al) chỉ hiện khi P đang cháy trong bình; bột trắng P₂O₅ và dung dịch
 * H₃PO₄ chỉ hiện theo trạng thái P.
 */
export function updatePO2FlaskVisuals(
  root: THREE.Group,
  p: PO2State,
  al: AlO2State | null,
  keckClampOn: boolean,
): void {
  const stopper = root.getObjectByName('o2_stopper');
  if (stopper) {
    const open = p.flaskOpen || al?.o2FlaskOpen === true;
    stopper.position.set(open ? 0.035 : 0, open ? 0.13 : 0.11, open ? 0.015 : 0);
    stopper.rotation.z = open ? -0.6 : 0;
  }
  const keck = root.getObjectByName('keck_clamp');
  if (keck) {
    if (keckClampOn) {
      keck.position.set(0, 0.112, 0);
      keck.rotation.set(0, 0, 0);
    } else {
      keck.position.set(0.055, 0.006, 0.03);
      keck.rotation.set(Math.PI / 2.2, 0, 0.7);
    }
  }
  // Chớp sáng trắng-vàng khi P cháy trong bình — to và sáng hơn lửa Al.
  const flash = root.getObjectByName('flask_flash');
  if (flash) {
    flash.visible = p.burning;
    const k = pO2EffectScale(p.flaskBurnMassG, p.dampPowder);
    flash.scale.set(k, k, k);
  }
  // Khói trắng: gộp cả 2 bài (lấy mức cao hơn).
  const smoke = root.getObjectByName('flask_smoke');
  if (smoke instanceof THREE.Mesh) {
    const alSmoke = al?.flaskBurning ? 0.25 + 0.45 * al.flaskBurnProgress : al?.flaskBurnDone ? 0.55 : 0;
    const pSmoke = p.burning ? 0.4 + 0.5 * p.burnProgress : p.smokeLevel > 0.02 ? 0.55 * p.smokeLevel + 0.2 : 0;
    const opacity = Math.max(alSmoke, pSmoke);
    smoke.visible = opacity > 0.02;
    const mat = smoke.material as THREE.MeshStandardMaterial;
    mat.opacity = opacity;
  }
  // Bột trắng P₂O₅ đọng ở đáy bình sau khi cháy.
  const p2o5 = root.getObjectByName('flask_p2o5');
  if (p2o5) {
    p2o5.visible = p.p2o5MassG > 0.001;
    const k = Math.max(0.4, Math.min(1.4, 0.4 + p.p2o5MassG * 0.8));
    p2o5.scale.set(k, 0.25 * k, k);
  }
  // Dung dịch H₃PO₄ trong suốt ở đáy bình sau khi phun nước.
  const solution = root.getObjectByName('flask_solution');
  if (solution) {
    solution.visible = p.dissolvedMl > 0;
    const k = Math.max(0.5, Math.min(1.6, 0.5 + p.dissolvedMl * 0.02));
    solution.scale.set(k, 1 + p.dissolvedMl * 0.02, k);
  }
}

/** Hiệu ứng động mỗi frame cho bình O₂ khi P đang cháy: chớp sáng
 *  trắng-vàng nhấp nháy mạnh + đèn point light chói lòa. */
export function stepPO2FlaskAnimation(
  root: THREE.Group,
  p: PO2State,
  al: AlO2State | null,
  keckClampOn: boolean,
  dtSec: number,
  tSec: number,
): boolean {
  updatePO2FlaskVisuals(root, p, al, keckClampOn);
  const flash = root.getObjectByName('flask_flash');
  if (flash?.visible) {
    const flicker = 1 + 0.25 * Math.sin(tSec * 31) + 0.15 * Math.sin(tSec * 53);
    const k = pO2EffectScale(p.flaskBurnMassG, p.dampPowder) * flicker;
    flash.scale.set(k, k, k);
    const light = flash.getObjectByName('flask_flash_light') as THREE.PointLight | undefined;
    if (light) light.intensity = 1.2 + 0.8 * Math.sin(tSec * 31);
  }
  // Cần frame tiếp khi đang cháy, khói còn, hoặc bình còn nóng.
  return p.burning || p.smokeLevel > 0.005 || p.hotSec > 0;
}

/* ------------------------------------------------------------------ */
/* Muỗng đốt — bột P trên muỗng                                        */
/* ------------------------------------------------------------------ */

/**
 * Bột P đỏ nâu trên muỗng đốt: hiện khi muỗng có P và chưa đưa vào
 * bình; sáng cam rực + nhấp nháy khi P đang cháy trong không khí.
 * Node 'spoon_phosphorus' được thêm vào buildCombustionSpoonModel
 * (NaCl3D.ts) cạnh 'spoon_sodium'.
 */
export function updateSpoonPhosphorusVisuals(
  obj: THREE.Object3D,
  p: PO2State,
  tSec: number,
): void {
  const piece = obj.getObjectByName('spoon_phosphorus') as THREE.Mesh | undefined;
  if (!piece) return;
  const show = p.powderOnSpoonG > 0.001 && !p.spoonInFlask;
  piece.visible = show;
  if (!show) return;
  const k = Math.max(0.5, Math.min(1.6, 0.5 + p.powderOnSpoonG * 2));
  piece.scale.set(k, 0.45 * k, k);
  const mat = piece.material as THREE.MeshStandardMaterial;
  if (p.spoonIgnited) {
    const flicker = 1 + 0.3 * Math.sin(tSec * 25);
    mat.emissive.setHex(0xff6a00);
    mat.emissiveIntensity = 1.8 * flicker;
  } else {
    mat.emissive.setHex(0x000000);
    mat.emissiveIntensity = 0;
  }
}

/* ------------------------------------------------------------------ */
/* Kết quả thí nghiệm — dữ liệu cho thẻ Kết Quả Phản Ứng               */
/* ------------------------------------------------------------------ */

export interface PO2ResultCardData {
  equation: string;
  nameVi: string;
  pBurnedG: number;
  p2o5MassG: number;
  o2UsedMl: number;
  o2RemainingMl: number;
  heatKj: number;
  solutionPh: number | null;
  dissolvedMl: number;
  residueG: number;
  comparison: string;
}

export function buildPO2ResultCardData(state: PO2State): PO2ResultCardData | null {
  if (!state.finished && state.p2o5MassG <= 0.001) return null;
  return {
    equation: P_O2_REACTION.equation,
    nameVi: P_O2_REACTION.nameVi,
    pBurnedG: state.pBurnedG,
    p2o5MassG: state.p2o5MassG,
    o2UsedMl: 250 - state.o2RemainingMl,
    o2RemainingMl: state.o2RemainingMl,
    heatKj: state.pBurnedG * 24.27,
    solutionPh: state.solutionPh,
    dissolvedMl: state.dissolvedMl,
    residueG: state.residueG,
    comparison: P_O2_REACTION.comparison,
  };
}
