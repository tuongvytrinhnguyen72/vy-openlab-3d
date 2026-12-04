/**
 * NaCl3D.ts — Mô hình 3D thí nghiệm Natri + Clo → Muối ăn
 * (2Na + Cl₂ → 2NaCl) của OpenLab 3D (Three.js, PBR).
 *
 * Bám sát Hình 18.3 SGK Kết nối tri thức + 2 video YouTube (giảng viên
 * khoa Hóa ĐH Sài Gòn; Kết nối tri thức) + 2 video TikTok:
 *  - Lọ natri: lọ thủy tinh miệng rộng, natri ngâm trong dầu (chỉ ghi
 *    "ngâm trong dầu" — video không nêu tên dầu), nhãn "Na".
 *  - Bình khí clo: bình nón Erlenmeyer 250 ml, khí clo vàng lục đậm
 *    dần xuống đáy, nhãn "Cl₂" dán sát cổ bình, vạch chia 100–250 mL;
 *    lúc chưa làm đậy nút thủy tinh mài hình giọt nước, khi đưa natri
 *    vào đậy ngay bằng nút cao su có thìa sắt xuyên qua, khi đưa dây
 *    sắt vào đậy lại bằng nút bần gốc.
 *  - Muỗng đốt / thìa sắt: lòng thìa đựng mẩu natri, cán dài đưa vào bình.
 *  - Kẹp gắp kim loại dài: kẹp giữ vật nóng ở khoảng cách an toàn.
 *  - Dao cắt natri: natri mềm, cắt được bằng dao.
 *  - Tủ hút: đặt mặc định trong phòng (như ổ điện âm sàn), tắt sẵn;
 *    bật: quạt hút chạy + đèn trong tủ sáng.
 *  - Đĩa thủy tinh (mặt kính đồng hồ) đã có sẵn — dùng lại, không làm mới.
 *  - Đèn cồn đã có sẵn (OL3D-EQP-ALC-0001) — nguồn đốt chuẩn, dùng lại.
 *
 * Mỗi món mới làm đúng nguyên lý hoạt động thật để dùng lại cho thí
 * nghiệm khác (tủ hút dùng cho mọi thí nghiệm sinh khí độc; kẹp gắp
 * dùng cho mọi thao tác cầm vật nóng; muỗng đốt dùng cho mọi thí nghiệm
 * đốt chất rắn trong bình khí; nút cao su có thìa sắt dùng cho các thí
 * nghiệm cần đậy kín nhanh).
 */

import * as THREE from 'three';
import type { SceneInstance } from '../domain/types';
import { buildFeClFlaskVisuals } from './FeCl3D';

/* ------------------------------------------------------------------ */
/* Nhãn CanvasTexture (mẫu lọ hóa chất hiện có)                        */
/* ------------------------------------------------------------------ */

function createNaClLabelTexture(opts: {
  title: string;
  formula: string;
  lines: string[];
  accent: string;
}): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho nhãn NaCl');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 512, 320);
  // Dải màu nhấn trên cùng.
  ctx.fillStyle = opts.accent;
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.title.toUpperCase(), 256, 28);
  // Công thức lớn ở giữa.
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 84px Arial, sans-serif';
  ctx.fillText(opts.formula, 256, 130);
  // Các dòng ghi chú.
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillStyle = '#334155';
  opts.lines.forEach((line, i) => {
    ctx.fillText(line, 256, 215 + i * 36);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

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

const steelMat = new THREE.MeshStandardMaterial({
  color: 0xb8c2cc,
  metalness: 0.9,
  roughness: 0.28,
  envMapIntensity: 1.4,
});

const sodiumMetalMat = new THREE.MeshStandardMaterial({
  color: 0xd7dde3,
  metalness: 0.85,
  roughness: 0.32,
  envMapIntensity: 1.3,
});

/** Natri thật: thân khối xỉn xám do oxi hóa ngoài không khí. */
const sodiumOxidizedMat = new THREE.MeshStandardMaterial({
  color: 0x9aa0a6,
  metalness: 0.6,
  roughness: 0.65,
  envMapIntensity: 0.9,
});

/** Natri thật: mặt cắt mới sáng bóng màu bạc (vừa cắt bằng dao). */
const sodiumFreshCutMat = new THREE.MeshStandardMaterial({
  color: 0xf2f5f7,
  metalness: 0.95,
  roughness: 0.08,
  envMapIntensity: 1.6,
});

/** Vết dao trên mặt cắt mới của natri (rãnh xám đậm song song). */
const sodiumKnifeMarkMat = new THREE.MeshStandardMaterial({
  color: 0xb8c2cc,
  metalness: 0.9,
  roughness: 0.3,
});

const corkMat = new THREE.MeshStandardMaterial({
  color: 0xc89b6a,
  roughness: 1.0,
  metalness: 0.0,
});

const rubberMat = new THREE.MeshStandardMaterial({
  color: 0x3f3a36,
  roughness: 0.95,
  metalness: 0.0,
});

function tagRuntime(group: THREE.Group, kind: string): void {
  group.userData.__naClRuntime = { kind };
}

/* ------------------------------------------------------------------ */
/* 1. Lọ natri — lọ thủy tinh miệng rộng, natri ngâm trong dầu        */
/* ------------------------------------------------------------------ */

export function buildSodiumBottleModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'chemical-bottle-na-metal';
  tagRuntime(root, 'sodium-bottle');

  // Thân lọ thủy tinh miệng rộng: Ø 7 cm, cao 11 cm.
  const bodyGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.11, 32, 1, true);
  const body = new THREE.Mesh(bodyGeo, clearGlassMat(0.28));
  body.name = 'na_bottle_body';
  body.position.y = 0.055;
  body.renderOrder = 4;
  root.add(body);
  const bottomGeo = new THREE.CircleGeometry(0.035, 32);
  const bottom = new THREE.Mesh(
    bottomGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.3,
      roughness: 0.05,
    }),
  );
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.001;
  root.add(bottom);

  // Lớp dầu vàng nâu ở đáy lọ (cao ~4 cm).
  const oilGeo = new THREE.CylinderGeometry(0.033, 0.033, 0.04, 32);
  const oil = new THREE.Mesh(
    oilGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xa67c2e,
      transparent: true,
      opacity: 0.55,
      roughness: 0.15,
      clearcoat: 0.6,
    }),
  );
  oil.name = 'na_oil';
  oil.position.y = 0.021;
  root.add(oil);

  // 3 khối natri kim loại trắng bạc chìm một nửa trong dầu — tinh chỉnh
  // cho giống natri thật (ảnh tham khảo NA-CL-SPEC.md §1): kim loại mềm
  // trắng bạc/xám bạc như sáp; mỗi khối có thân xỉn xám do oxi hóa +
  // một mặt cắt mới sáng bóng màu bạc có vết dao (rãnh cắt). Khối không
  // đều (Dodecahedron biến dạng) thay vì hộp chữ nhật đều nhau.
  const chunkDefs: {
    pos: [number, number, number];
    scale: [number, number, number];
    rot: [number, number, number];
  }[] = [
    { pos: [-0.012, 0.038, 0.006], scale: [1.1, 0.75, 0.95], rot: [0.3, 0.7, 0.1] },
    { pos: [0.011, 0.036, -0.008], scale: [0.9, 0.85, 1.1], rot: [-0.2, 1.4, -0.3] },
    { pos: [0.002, 0.042, 0.012], scale: [1.0, 0.7, 0.9], rot: [0.5, 2.1, 0.2] },
  ];
  chunkDefs.forEach((def, i) => {
    const chunk = new THREE.Group();
    chunk.name = `na_chunk_${i}`;
    chunk.position.set(...def.pos);
    chunk.rotation.set(...def.rot);
    // Thân khối: xỉn xám do oxi hóa ngoài không khí.
    const bodyGeo = new THREE.DodecahedronGeometry(0.009, 0);
    const body = new THREE.Mesh(bodyGeo, sodiumOxidizedMat);
    body.name = `na_chunk_${i}_body`;
    body.scale.set(...def.scale);
    chunk.add(body);
    // Mặt cắt mới: mặt phẳng sáng bóng màu bạc đặt nghiêng trên thân
    // khối, kèm 3 rãnh vết dao song song (màu xám đậm hơn).
    const faceGeo = new THREE.BoxGeometry(0.013, 0.0012, 0.011);
    const face = new THREE.Mesh(faceGeo, sodiumFreshCutMat);
    face.name = `na_chunk_${i}_cut_face`;
    face.position.set(0.001, 0.0075, 0.002);
    face.rotation.set(-0.25, 0.3, 0.1);
    chunk.add(face);
    for (let g = 0; g < 3; g++) {
      const groove = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.0004, 0.0011),
        sodiumKnifeMarkMat,
      );
      groove.name = `na_chunk_${i}_knife_mark_${g}`;
      groove.position.set(0.001, 0.0082, -0.0015 + g * 0.0035);
      groove.rotation.set(-0.25, 0.3, 0.1);
      chunk.add(groove);
    }
    root.add(chunk);
  });

  // Nắp vặn nhựa đen (nhấp để mở/đóng — userData để viewport bắt tap).
  const capGroup = new THREE.Group();
  capGroup.name = 'na_cap';
  const capGeo = new THREE.CylinderGeometry(0.037, 0.037, 0.02, 32);
  const cap = new THREE.Mesh(
    capGeo,
    new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.55,
      metalness: 0.1,
    }),
  );
  cap.position.y = 0.01;
  capGroup.add(cap);
  // Gân chống trượt quanh nắp.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.002, 0.018, 0.004),
      cap.material as THREE.Material,
    );
    rib.position.set(Math.cos(a) * 0.037, 0.01, Math.sin(a) * 0.037);
    rib.rotation.y = -a;
    capGroup.add(rib);
  }
  capGroup.position.set(0, 0.12, 0);
  capGroup.userData.isNaClSodiumCap = true;
  root.add(capGroup);

  // Nhãn quấn quanh thân: "Sodium — Na — Bảo quản trong dầu — Tránh nước".
  const labelTex = createNaClLabelTexture({
    title: 'Sodium',
    formula: 'Na',
    lines: ['Bảo quản trong dầu', 'Tránh nước — Ăn mòn / Cháy'],
    accent: '#64748B',
  });
  const labelGeo = new THREE.CylinderGeometry(
    0.0355,
    0.0355,
    0.055,
    32,
    1,
    true,
    -Math.PI * 0.75,
    Math.PI * 1.5,
  );
  const label = new THREE.Mesh(
    labelGeo,
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.5,
      metalness: 0.0,
    }),
  );
  label.name = 'na_bottle_label';
  label.position.y = 0.062;
  root.add(label);

  return root;
}

/** Hoạt hình nắp lọ natri: mở → nắp trượt sang cạnh lọ, đặt trên bàn. */
export function stepNaClSodiumBottleAnimation(
  obj: THREE.Group,
  inst: SceneInstance,
  dt: number,
): boolean {
  const cap = obj.getObjectByName('na_cap');
  if (!cap) return false;
  const open = Boolean(inst.instanceState.naClSodiumCapOpen);
  const target = open
    ? new THREE.Vector3(0.062, 0.012, 0.025)
    : new THREE.Vector3(0, 0.12, 0);
  const k = Math.min(1, dt * 7);
  cap.position.lerp(target, k);
  if (open) cap.rotation.z = THREE.MathUtils.lerp(cap.rotation.z, 1.35, k);
  else cap.rotation.z = THREE.MathUtils.lerp(cap.rotation.z, 0, k);
  return cap.position.distanceTo(target) > 0.0015;
}

/* ------------------------------------------------------------------ */
/* 2. Bình khí clo — bình nón Erlenmeyer 250 ml, khí vàng lục         */
/* ------------------------------------------------------------------ */

/**
 * Miếng dán trắng nhỏ "Cl₂" dán sát cổ bình (ảnh mẫu: nhãn trắng chữ
 * Cl₂ dán trên cổ thủy tinh mờ, chỉ vừa đủ chữ, không che thân bình).
 */
function createCl2NeckLabelTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho nhãn cổ bình Cl₂');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 288, 192);
  // Viền xám nhạt như miếng dán trong ảnh.
  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 276, 180);
  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 96px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Cl₂', 144, 100);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Vạch chia thể tích 100–250 mL trên thân nón (ảnh mẫu: vạch ngang mờ
 * + số 100/150/200/250). Tính theo thể tích thật của hình nón cụt
 * (R đáy 42 mm → r cổ 17 mm, cao 95 mm; tổng ~275 mL):
 * 100 mL → y 25,6 mm; 125 → 31,8; 150 → 38,7; 175 → 46,4;
 * 200 → 55,3; 225 → 65,9; 250 → 79,4 mm (tính từ đáy bình).
 * Dải vạch phủ y 20–85 mm, canvas cao 1024 nên vị trí vạch:
 * 100→936, 125→838, 150→730, 175→608, 200→469, 225→302, 250→88.
 */
function createCl2GraduationTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho vạch chia bình Cl₂');
  ctx.clearRect(0, 0, 512, 1024);
  ctx.strokeStyle = '#475569';
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const marks: Array<{ y: number; label: string | null }> = [
    { y: 936, label: '100' },
    { y: 838, label: null },
    { y: 730, label: '150' },
    { y: 608, label: null },
    { y: 469, label: '200' },
    { y: 302, label: null },
    { y: 88, label: '250' },
  ];
  for (const m of marks) {
    const major = m.label !== null;
    ctx.lineWidth = major ? 6 : 4;
    ctx.beginPath();
    ctx.moveTo(150, m.y);
    ctx.lineTo(major ? 330 : 270, m.y);
    ctx.stroke();
    if (major) {
      ctx.font = 'bold 52px Arial, sans-serif';
      ctx.fillText(m.label as string, 345, m.y);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Khí clo đậm dần xuống đáy như ảnh mẫu (vàng lục nhạt trên → đậm dưới). */
function createCl2GasGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không tạo được context 2D cho gradient khí Cl₂');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#CBD645');
  grad.addColorStop(0.55, '#B7C82E');
  grad.addColorStop(1, '#7A8A1C');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function coneRadiusAt(y: number): number {
  // Thân nón: y 0,005 → 0,10; bán kính 0,042 (đáy) → 0,017 (cổ).
  const t = THREE.MathUtils.clamp((y - 0.005) / 0.095, 0, 1);
  return 0.042 - t * 0.025;
}

export function buildChlorineFlaskModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'chlorine-flask-erlenmeyer';
  tagRuntime(root, 'chlorine-flask');

  const glassMat = clearGlassMat(0.25);

  // Thân nón + cổ bình (bám mẫu erlenmeyer-flask có sẵn).
  const coneGeo = new THREE.CylinderGeometry(0.017, 0.042, 0.095, 32, 1, true);
  const cone = new THREE.Mesh(coneGeo, glassMat);
  cone.name = 'cl2_flask_cone';
  cone.position.y = 0.0525;
  cone.renderOrder = 4;
  root.add(cone);
  const neckGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.042, 28, 1, true);
  const neck = new THREE.Mesh(neckGeo, glassMat);
  neck.name = 'cl2_flask_neck';
  neck.position.y = 0.121;
  neck.renderOrder = 4;
  root.add(neck);
  const bottomGeo = new THREE.CircleGeometry(0.042, 32);
  const bottom = new THREE.Mesh(
    bottomGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.3,
      roughness: 0.05,
    }),
  );
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = 0.005;
  root.add(bottom);

  // Khí clo vàng lục lấp đầy bình (hơi nhỏ hơn thân), đậm dần xuống đáy.
  const gasGeo = new THREE.CylinderGeometry(0.0155, 0.0395, 0.088, 32);
  const gasMat = new THREE.MeshPhysicalMaterial({
    map: createCl2GasGradientTexture(),
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    roughness: 0.35,
    metalness: 0.0,
    emissive: 0x000000,
    emissiveIntensity: 1,
    depthWrite: false,
  });
  const gas = new THREE.Mesh(gasGeo, gasMat);
  gas.name = 'cl2_gas';
  gas.position.y = 0.052;
  root.add(gas);

  // Miếng dán trắng nhỏ "Cl₂" DÁN SÁT cổ bình (ảnh mẫu) — hình trụ mở
  // mỏng ôm sát cổ (r 17,6 mm, cao 16 mm, cung ~74° quanh mặt trước),
  // không còn nhãn to lơ lửng trước thân nón. Các cảnh báo "Khí độc /
  // Chỉ dùng trong tủ hút" đã có trong thẻ thông tin/panel nên không
  // in lên bình nữa.
  const neckLabelTex = createCl2NeckLabelTexture();
  const neckLabelGeo = new THREE.CylinderGeometry(0.0176, 0.0176, 0.016, 24, 1, true, -0.65, 1.3);
  const neckLabel = new THREE.Mesh(
    neckLabelGeo,
    new THREE.MeshStandardMaterial({ map: neckLabelTex, roughness: 0.5 }),
  );
  neckLabel.name = 'cl2_flask_label';
  neckLabel.position.y = 0.122;
  neckLabel.renderOrder = 5;
  root.add(neckLabel);
  // Vòng cổ thủy tinh mài (mờ trắng) ở đỉnh cổ — khớp nối mài nơi nút
  // thủy tinh cắm vào, như ảnh mẫu.
  const jointGeo = new THREE.CylinderGeometry(0.0182, 0.0182, 0.01, 28, 1, true);
  const joint = new THREE.Mesh(
    jointGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.55,
      roughness: 0.9,
    }),
  );
  joint.name = 'cl2_flask_ground_joint';
  joint.position.y = 0.137;
  joint.renderOrder = 5;
  root.add(joint);
  // Vạch chia 100–250 mL dán sát thân nón (mặt trước) — hình nón cụt
  // mở ôm sát thân (r theo đúng bán kính thân tại y 20–85 mm).
  const gradTex = createCl2GraduationTexture();
  const gradGeo = new THREE.CylinderGeometry(0.0218, 0.0389, 0.065, 32, 1, true, -0.95, 1.9);
  const grad = new THREE.Mesh(
    gradGeo,
    new THREE.MeshBasicMaterial({
      map: gradTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  grad.name = 'cl2_flask_graduations';
  grad.position.y = 0.0525;
  grad.renderOrder = 5;
  root.add(grad);

  // Nút bần gốc — đậy lại sau khi đưa dây sắt vào (video 1 YouTube;
  // nút mặc định lúc chưa làm là nút thủy tinh mài, xem dưới).
  const corkGroup = new THREE.Group();
  corkGroup.name = 'cl2_cork_stopper';
  const corkGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.032, 24);
  const cork = new THREE.Mesh(corkGeo, corkMat);
  cork.position.y = 0.016;
  corkGroup.add(cork);
  corkGroup.position.set(0, 0.138, 0);
  corkGroup.userData.isNaClFlaskStopper = true;
  root.add(corkGroup);

  // Nút thủy tinh mài hình giọt nước trong suốt (ảnh mẫu) — nút đậy
  // MẶC ĐỊNH lúc chưa làm thí nghiệm: thân nút cắm vào cổ bình, bầu
  // tròn phình như giọt nước nhô lên trên miệng bình.
  const glassGroup = new THREE.Group();
  glassGroup.name = 'cl2_glass_stopper';
  const stopperProfile: Array<[number, number]> = [
    [0.0, 0.0],
    [0.01, 0.0],
    [0.0125, 0.006],
    [0.0125, 0.028],
    [0.011, 0.036],
    [0.013, 0.042],
    [0.0165, 0.048],
    [0.018, 0.056],
    [0.0165, 0.064],
    [0.012, 0.072],
    [0.006, 0.078],
    [0.0, 0.08],
  ];
  const stopperGeo = new THREE.LatheGeometry(
    stopperProfile.map(([x, y]) => new THREE.Vector2(x, y)),
    32,
  );
  const stopperMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbe0f5,
    transparent: true,
    opacity: 0.35,
    roughness: 0.03,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.8,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const stopper = new THREE.Mesh(stopperGeo, stopperMat);
  stopper.name = 'cl2_glass_stopper_bulb';
  stopper.renderOrder = 5;
  glassGroup.add(stopper);
  glassGroup.position.set(0, 0.1, 0);
  glassGroup.userData.isNaClFlaskStopper = true;
  root.add(glassGroup);

  // Nút cao su có thìa sắt xuyên qua (video 2 YouTube) — đậy kín ngay
  // khi đưa natri vào; thìa sắt giữ mẩu natri trong bình khi cháy.
  const rubberGroup = new THREE.Group();
  rubberGroup.name = 'cl2_rubber_stopper_spoon';
  rubberGroup.visible = false;
  const rubberGeo = new THREE.CylinderGeometry(0.015, 0.02, 0.035, 24);
  const rubber = new THREE.Mesh(rubberGeo, rubberMat);
  rubber.position.y = 0.0175;
  rubberGroup.add(rubber);
  const shaftGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.11, 12);
  const shaft = new THREE.Mesh(shaftGeo, steelMat);
  shaft.position.y = -0.038;
  rubberGroup.add(shaft);
  // Lòng thìa sắt ở đầu dưới (đựng mẩu natri đang cháy).
  const bowlGeo = new THREE.SphereGeometry(0.011, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const bowl = new THREE.Mesh(bowlGeo, steelMat);
  bowl.name = 'cl2_spoon_bowl';
  bowl.position.y = -0.092;
  bowl.rotation.x = Math.PI;
  rubberGroup.add(bowl);
  // Mẩu natri trong lòng thìa (sáng cam khi cháy).
  const pieceGeo = new THREE.SphereGeometry(0.006, 14, 10);
  const pieceMat = new THREE.MeshStandardMaterial({
    color: 0xd7dde3,
    metalness: 0.85,
    roughness: 0.3,
    emissive: 0x000000,
    emissiveIntensity: 1,
  });
  const piece = new THREE.Mesh(pieceGeo, pieceMat);
  piece.name = 'cl2_sodium_piece';
  piece.position.y = -0.09;
  rubberGroup.add(piece);
  rubberGroup.position.set(0, 0.138, 0);
  rubberGroup.userData.isNaClFlaskStopper = true;
  root.add(rubberGroup);

  // --- Hiệu ứng phản ứng ---
  // Ngọn lửa cam ở lòng thìa.
  const flameGroup = new THREE.Group();
  flameGroup.name = 'cl2_flame';
  flameGroup.visible = false;
  const flameGeo = new THREE.SphereGeometry(0.009, 14, 10);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8c1a });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flameGroup.add(flame);
  const flameLight = new THREE.PointLight(0xff9a3c, 0, 0.5, 2);
  flameLight.name = 'cl2_flame_light';
  flameGroup.add(flameLight);
  flameGroup.position.set(0, 0.048, 0);
  root.add(flameGroup);

  // Ánh sáng vàng-trắng chói cả bình.
  const glowGroup = new THREE.Group();
  glowGroup.name = 'cl2_glow';
  glowGroup.visible = false;
  const glowGeo = new THREE.SphereGeometry(0.032, 20, 14);
  const glowMat = new THREE.MeshBasicMaterial({
    color: 0xffd75e,
    transparent: true,
    opacity: 0.55,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glowGroup.add(glow);
  const glowLight = new THREE.PointLight(0xffe27a, 0, 0.9, 2);
  glowLight.name = 'cl2_glow_light';
  glowGroup.add(glowLight);
  glowGroup.position.set(0, 0.055, 0);
  root.add(glowGroup);

  // Khói trắng (6 cụm cầu, bay lên trong bình).
  const smokeGroup = new THREE.Group();
  smokeGroup.name = 'cl2_smoke';
  smokeGroup.visible = false;
  const smokeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.32,
  });
  for (let i = 0; i < 6; i++) {
    const r = 0.007 + (i % 3) * 0.003;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), smokeMat);
    puff.name = `cl2_smoke_puff_${i}`;
    puff.position.set(0, 0.06 + i * 0.012, 0);
    smokeGroup.add(puff);
  }
  root.add(smokeGroup);

  // Tinh thể NaCl trắng bám thành bình (36 hạt, hiện dần theo tiến trình).
  const crystalGroup = new THREE.Group();
  crystalGroup.name = 'cl2_crystals';
  crystalGroup.visible = false;
  const crystalGeo = new THREE.TetrahedronGeometry(0.0032);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.0,
  });
  // Giả ngẫu nhiên xác định (LCG) để vị trí ổn định giữa các lần chạy.
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 36; i++) {
    const y = 0.012 + rand() * 0.075;
    const angle = rand() * Math.PI * 2;
    const r = coneRadiusAt(y) - 0.002;
    const c = new THREE.Mesh(crystalGeo, crystalMat);
    c.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    c.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    crystalGroup.add(c);
  }
  // 8 hạt ở đáy bình.
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const c = new THREE.Mesh(crystalGeo, crystalMat);
    c.position.set(Math.cos(angle) * 0.02, 0.008, Math.sin(angle) * 0.02);
    crystalGroup.add(c);
  }
  root.add(crystalGroup);

  // Vết nứt khi dùng natri ≥ 2 g (bình nứt do sốc nhiệt).
  const crackGroup = new THREE.Group();
  crackGroup.name = 'cl2_cracks';
  crackGroup.visible = false;
  const crackMat = new THREE.MeshBasicMaterial({ color: 0x1f2937 });
  for (let i = 0; i < 3; i++) {
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.05, 0.001), crackMat);
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    crack.position.set(Math.cos(angle) * 0.036, 0.05, Math.sin(angle) * 0.036);
    crack.rotation.z = 0.5 - i * 0.35;
    crack.rotation.y = -angle;
    crackGroup.add(crack);
  }
  root.add(crackGroup);

  // Hiệu ứng thí nghiệm Dây sắt + Clo (2Fe + 3Cl₂ → 2FeCl₃): lớp cát
  // lót đáy, dây sắt trong bình, khói cam-nâu đỏ, tia sáng, tinh thể
  // FeCl₃, dung dịch đỏ nâu — cùng bình clo, điều khiển riêng.
  root.add(buildFeClFlaskVisuals());

  return root;
}

/**
 * Hoạt hình bình clo theo trạng thái thí nghiệm (đọc instanceState):
 * nút thủy tinh mài / nút bần / nút cao su, ngọn lửa cam, ánh sáng
 * vàng-trắng, khói trắng, tinh thể NaCl bám thành bình, vết nứt.
 * Trả về true khi còn hiệu ứng đang chạy (để vòng lặp render tiếp tục).
 */
export function stepNaClFlaskAnimation(
  obj: THREE.Group,
  inst: SceneInstance,
  _dt: number,
  nowSec: number,
): boolean {
  const st = inst.instanceState;
  const running = Boolean(st.naClReactionRunning);
  const progress = Math.max(0, Math.min(1, st.naClReactionProgress ?? 0));
  const inserted = Boolean(st.naClInserted);
  const flaskOpen = Boolean(st.naClFlaskOpen);
  const cracked = Boolean(st.naClFlaskCracked);
  const done = Boolean(st.naClReactionDone);
  const feClInserted = Boolean(st.feClInserted);
  const feClFlaskOpen = Boolean(st.feClFlaskOpen);
  const anyFlaskOpen = flaskOpen || feClFlaskOpen;

  const glass = obj.getObjectByName('cl2_glass_stopper');
  const cork = obj.getObjectByName('cl2_cork_stopper');
  const rubber = obj.getObjectByName('cl2_rubber_stopper_spoon');
  // Chưa làm: đậy nút thủy tinh mài hình giọt nước (ảnh mẫu). Đã mở
  // (cả hai thí nghiệm): không nút nào. Đã đưa natri vào (đang cháy /
  // đã xong, chưa mở lại): đậy nút cao su có thìa sắt. Đã đưa dây sắt
  // vào: đậy lại bằng nút bần gốc.
  if (glass) glass.visible = !inserted && !anyFlaskOpen && !feClInserted;
  if (cork) cork.visible = feClInserted && !feClFlaskOpen;
  if (rubber) rubber.visible = inserted && !flaskOpen && !feClInserted;

  const flame = obj.getObjectByName('cl2_flame');
  const glow = obj.getObjectByName('cl2_glow');
  const smoke = obj.getObjectByName('cl2_smoke');
  const crystals = obj.getObjectByName('cl2_crystals');
  const cracks = obj.getObjectByName('cl2_cracks');
  const gas = obj.getObjectByName('cl2_gas') as THREE.Mesh | undefined;
  const piece = obj.getObjectByName('cl2_sodium_piece') as THREE.Mesh | undefined;

  // Pha cháy: 0–0,2 lửa cam; 0,2–0,65 sáng vàng-trắng; 0,65–1 khói + tinh thể.
  const phase =
    !running && progress <= 0
      ? 'idle'
      : progress >= 1
        ? 'done'
        : progress < 0.2
          ? 'flame-orange'
          : progress < 0.65
            ? 'glow-white'
            : 'smoke-crystals';

  if (flame) {
    flame.visible = running && phase === 'flame-orange';
    if (flame.visible) {
      const s = 1 + 0.25 * Math.sin(nowSec * 22);
      flame.scale.setScalar(s);
      const light = flame.getObjectByName('cl2_flame_light') as THREE.PointLight | undefined;
      if (light) light.intensity = 1.1 + 0.3 * Math.sin(nowSec * 18);
    }
  }
  if (glow) {
    const glowOn = running && (phase === 'glow-white' || phase === 'smoke-crystals');
    glow.visible = glowOn || done;
    if (glow.visible) {
      const target = done ? 0.25 : phase === 'glow-white' ? 1 : 0.6;
      const mat = (glow.children[0] as THREE.Mesh)
        .material as THREE.MeshBasicMaterial;
      mat.opacity = 0.55 * target;
      const light = glow.getObjectByName('cl2_glow_light') as THREE.PointLight | undefined;
      if (light) {
        light.intensity = (done ? 0.4 : 2.4) * target;
      }
    }
  }
  if (smoke) {
    smoke.visible = running && progress > 0.15;
    if (smoke.visible) {
      smoke.children.forEach((puff, i) => {
        const frac = (nowSec * 0.12 + i * 0.17) % 1;
        puff.position.y = 0.05 + frac * 0.075;
        const wob = Math.sin(nowSec * 2 + i * 1.7) * 0.008;
        puff.position.x = wob;
        puff.position.z = Math.cos(nowSec * 1.6 + i) * 0.006;
        puff.scale.setScalar(0.7 + frac * 0.8);
      });
    }
  }
  if (crystals) {
    const show = progress > 0.6 || done;
    crystals.visible = show;
    if (show) {
      const k = done ? 1 : THREE.MathUtils.clamp((progress - 0.6) / 0.4, 0, 1);
      crystals.scale.setScalar(Math.max(0.05, k));
    }
  }
  if (cracks) cracks.visible = cracked;
  if (gas) {
    const mat = gas.material as THREE.MeshPhysicalMaterial;
    // Khí clo vơi dần khi phản ứng (đáy bình còn khí vàng — video 2).
    mat.opacity = 0.5 - 0.2 * progress;
    mat.emissive.setHex(0xffe27a);
    mat.emissiveIntensity = running && phase === 'glow-white' ? 0.55 : 0;
  }
  if (piece) {
    const mat = piece.material as THREE.MeshStandardMaterial;
    mat.emissive.setHex(running ? 0xff6a00 : 0x000000);
    mat.emissiveIntensity = running ? 1.6 : 0;
    piece.visible = inserted;
  }

  return running;
}

/* ------------------------------------------------------------------ */
/* 3. Tủ hút — đặt mặc định trong phòng, tắt sẵn                      */
/* ------------------------------------------------------------------ */

export interface FumeHoodBuild {
  group: THREE.Group;
  fan: THREE.Object3D;
  light: THREE.PointLight;
  switchButton: THREE.Object3D;
  indicator: THREE.Mesh;
}

/**
 * Tủ hút đứng sàn (0,9 × 1,9 × 0,75 m): tủ dưới, mặt bàn làm việc,
 * khoang trên có kính chắn trước, quạt hút trên nóc + đèn trong tủ.
 * Nguyên lý thật: quạt hút khí độc trong khoang ra ngoài qua ống thoát,
 * đèn chiếu sáng khoang; chỉ mở bình khí độc khi quạt đang chạy.
 */
export function buildFumeHoodModel(): FumeHoodBuild {
  const root = new THREE.Group();
  root.name = 'fume-hood';
  tagRuntime(root, 'fume-hood');

  // Trắng sáng như tủ ESCO Frontier trong ảnh mẫu (thân trắng, cửa kính lớn).
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.45,
    metalness: 0.15,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.6,
    metalness: 0.3,
  });

  // Tủ dưới (0,9 × 0,75 × 0,7).
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.7), bodyMat);
  base.name = 'hood_base';
  base.position.y = 0.375;
  root.add(base);
  // Hai cánh tủ dưới (như tủ ESCO Frontier: 2 cánh trắng, tay nắm ngang).
  [-0.205, 0.205].forEach((x, idx) => {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.6, 0.02), bodyMat);
    door.name = idx === 0 ? 'hood_base_door_left' : 'hood_base_door_right';
    door.position.set(x, 0.38, 0.355);
    root.add(door);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.018, 0.018),
      steelMat,
    );
    handle.name = idx === 0 ? 'hood_door_handle_left' : 'hood_door_handle_right';
    handle.position.set(x, 0.55, 0.375);
    root.add(handle);
  });

  // Mặt bàn làm việc trong khoang (0,9 × 0,04 × 0,68) — xám sáng như ảnh mẫu.
  const worktop = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.04, 0.68),
    new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.4 }),
  );
  worktop.name = 'hood_worktop';
  worktop.position.y = 0.77;
  root.add(worktop);

  // Hai vách bên khoang trên.
  [-0.44, 0.44].forEach((x) => {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.85, 0.68), bodyMat);
    side.position.set(x, 1.21, 0);
    root.add(side);
  });
  // Vách sau khoang.
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.85, 0.02), bodyMat);
  back.position.set(0, 1.21, -0.33);
  root.add(back);
  // Kính chắn trước lớn hơn (trong suốt, trượt lên xuống).
  const sash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.64),
    new THREE.MeshPhysicalMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.18,
      roughness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sash.name = 'hood_sash';
  sash.position.set(0, 1.29, 0.335);
  root.add(sash);
  // Khung kính (thanh dưới cửa kính).
  const sashFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.02), darkMat);
  sashFrame.position.set(0, 0.98, 0.335);
  root.add(sashFrame);

  // Bảng núm vặn bên hông trái (như tủ ESCO Frontier: núm tròn xanh/vàng).
  const sidePanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.015, 0.3, 0.16),
    darkMat,
  );
  sidePanel.name = 'hood_side_panel';
  sidePanel.position.set(-0.458, 1.25, 0.12);
  root.add(sidePanel);
  const knobColors = [0x16a34a, 0xeab308, 0x16a34a];
  knobColors.forEach((color, i) => {
    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.02, 16),
      new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.2 }),
    );
    knob.name = `hood_knob_${i + 1}`;
    knob.rotation.z = Math.PI / 2;
    knob.position.set(-0.472, 1.16 + i * 0.09, 0.12);
    root.add(knob);
  });

  // Hộp nóc chứa quạt + đèn.
  const topBox = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.28, 0.7), bodyMat);
  topBox.name = 'hood_top';
  topBox.position.y = 1.77;
  root.add(topBox);

  // Đèn trong tủ (dải LED dưới hộp nóc) + đèn điểm chiếu khoang.
  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.015, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0,
    }),
  );
  ledStrip.name = 'hood_led';
  ledStrip.position.set(0, 1.63, 0.1);
  root.add(ledStrip);
  const light = new THREE.PointLight(0xfff2cc, 0, 1.6, 1.6);
  light.name = 'hood_light';
  light.position.set(0, 1.5, 0.05);
  root.add(light);

  // Quạt hút trên nóc: vỏ tròn + rotor 4 cánh (quay khi bật).
  const fanHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.06, 24),
    darkMat,
  );
  fanHousing.name = 'hood_fan_housing';
  fanHousing.position.set(0, 1.94, 0);
  root.add(fanHousing);
  const fan = new THREE.Group();
  fan.name = 'hood_fan';
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.004, 0.035), steelMat);
    blade.position.x = 0.055;
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 4) * Math.PI * 2;
    pivot.rotation.x = 0.5;
    pivot.add(blade);
    fan.add(pivot);
  }
  fan.position.set(0, 1.945, 0);
  root.add(fan);
  // Ống thoát khí lên trần.
  const duct = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.22, 20),
    bodyMat,
  );
  duct.name = 'hood_duct';
  duct.position.set(0, 2.02, 0);
  root.add(duct);

  // Nút bật/tắt trên mặt trước tủ dưới + đèn báo (đỏ = tắt, xanh = bật).
  const switchButton = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, 0.015, 20),
    new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.4,
      metalness: 0.3,
    }),
  );
  switchButton.name = 'hood_switch';
  switchButton.rotation.x = Math.PI / 2;
  switchButton.position.set(0.32, 0.62, 0.375);
  switchButton.userData.isFumeHoodToggle = true;
  root.add(switchButton);
  const indicator = new THREE.Mesh(
    new THREE.SphereGeometry(0.008, 12, 8),
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xef4444,
      emissiveIntensity: 0.9,
    }),
  );
  indicator.name = 'hood_indicator';
  indicator.position.set(0.32, 0.68, 0.375);
  root.add(indicator);

  // Nhãn "TỦ HÚT — FUME HOOD" trên hộp nóc.
  const labelTex = createNaClLabelTexture({
    title: 'Tủ hút',
    formula: 'FUME HOOD',
    lines: ['Bật trước khi mở bình khí độc'],
    accent: '#0E7490',
  });
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.31),
    new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.5 }),
  );
  label.name = 'hood_label';
  label.position.set(0, 1.77, 0.356);
  root.add(label);

  return { group: root, fan, light, switchButton, indicator };
}

/** Hoạt hình tủ hút: quạt quay + đèn sáng dần khi bật. */
export function stepFumeHoodAnimation(
  group: THREE.Group,
  on: boolean,
  dt: number,
): boolean {
  const fan = group.getObjectByName('hood_fan');
  const light = group.getObjectByName('hood_light') as THREE.PointLight | undefined;
  const led = group.getObjectByName('hood_led') as THREE.Mesh | undefined;
  const indicator = group.getObjectByName('hood_indicator') as THREE.Mesh | undefined;
  const spin = (group.userData.__hoodSpin as number | undefined) ?? 0;
  const targetSpin = on ? 7 : 0;
  const nextSpin = THREE.MathUtils.lerp(spin, targetSpin, Math.min(1, dt * 2));
  group.userData.__hoodSpin = nextSpin;
  if (fan) fan.rotation.y += nextSpin * dt;
  if (light) {
    light.intensity = THREE.MathUtils.lerp(light.intensity, on ? 1.4 : 0, Math.min(1, dt * 4));
  }
  if (led) {
    const mat = led.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = THREE.MathUtils.lerp(
      mat.emissiveIntensity,
      on ? 1.6 : 0,
      Math.min(1, dt * 4),
    );
  }
  if (indicator) {
    const mat = indicator.material as THREE.MeshStandardMaterial;
    mat.emissive.setHex(on ? 0x22c55e : 0xef4444);
    mat.color.setHex(on ? 0x14532d : 0x7f1d1d);
  }
  return Math.abs(nextSpin - targetSpin) > 0.05 || (light?.intensity ?? 0) > 0.02;
}

/* ------------------------------------------------------------------ */
/* 4. Kẹp gắp kim loại dài — giữ vật nóng ở khoảng cách an toàn       */
/* ------------------------------------------------------------------ */

export function buildMetalTongsModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'metal-tongs';
  tagRuntime(root, 'metal-tongs');

  // Hai càng thép dài 22 cm, chụm ở đầu kẹp, mở ở chuôi.
  const armGeo = new THREE.BoxGeometry(0.22, 0.006, 0.014);
  const armA = new THREE.Mesh(armGeo, steelMat);
  armA.position.set(0, 0.004, 0.008);
  armA.rotation.z = 0.03;
  root.add(armA);
  const armB = new THREE.Mesh(armGeo, steelMat);
  armB.position.set(0, 0.004, -0.008);
  armB.rotation.z = -0.03;
  root.add(armB);
  // Khớp nối ở chuôi.
  const pivot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 0.03, 16),
    steelMat,
  );
  pivot.rotation.x = Math.PI / 2;
  pivot.position.set(-0.105, 0.004, 0);
  root.add(pivot);
  // Đầu kẹp có răng cưa (2 mấu nhỏ mỗi càng).
  [0.008, -0.008].forEach((z) => {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.008, 0.006), steelMat);
    tip.position.set(0.115, 0.004, z * 0.7);
    root.add(tip);
  });
  // Mẩu natri đang được kẹp giữ (hiện khi lấy natri).
  const held = new THREE.Mesh(
    new THREE.BoxGeometry(0.012, 0.01, 0.01),
    sodiumMetalMat,
  );
  held.name = 'tongs_sodium';
  held.visible = false;
  held.position.set(0.118, 0.004, 0);
  root.add(held);

  return root;
}

/* ------------------------------------------------------------------ */
/* 5. Muỗng đốt / thìa sắt — lòng thìa đựng mẩu chất rắn, cán dài     */
/* ------------------------------------------------------------------ */

export function buildCombustionSpoonModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'combustion-spoon';
  tagRuntime(root, 'combustion-spoon');

  // Cán dài 25 cm.
  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0035, 0.0035, 0.25, 12),
    steelMat,
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0, 0.004, 0);
  root.add(handle);
  // Lòng thìa (bán cầu Ø ~2,5 cm) ở đầu.
  const bowlGeo = new THREE.SphereGeometry(0.013, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const bowl = new THREE.Mesh(bowlGeo, steelMat);
  bowl.name = 'spoon_bowl';
  bowl.position.set(0.125, 0.004, 0);
  bowl.rotation.z = -Math.PI / 2;
  root.add(bowl);
  // Mẩu natri trong lòng thìa (sáng cam khi đun nóng).
  const pieceMat = new THREE.MeshStandardMaterial({
    color: 0xd7dde3,
    metalness: 0.85,
    roughness: 0.3,
    emissive: 0x000000,
    emissiveIntensity: 1,
  });
  const piece = new THREE.Mesh(new THREE.SphereGeometry(0.006, 14, 10), pieceMat);
  piece.name = 'spoon_sodium';
  piece.visible = false;
  piece.position.set(0.125, 0.009, 0);
  root.add(piece);
  // Bột phosphor đỏ nâu trong lòng thìa (sáng cam rực khi đang cháy
  // trong không khí — thí nghiệm P + O₂, R18). Ẩn mặc định.
  const pPieceMat = new THREE.MeshStandardMaterial({
    color: 0x8b1a1a,
    roughness: 0.95,
    metalness: 0.0,
    emissive: 0x000000,
    emissiveIntensity: 1,
  });
  const pPiece = new THREE.Mesh(new THREE.SphereGeometry(0.008, 14, 10), pPieceMat);
  pPiece.name = 'spoon_phosphorus';
  pPiece.scale.set(1, 0.45, 1);
  pPiece.visible = false;
  pPiece.position.set(0.125, 0.008, 0);
  root.add(pPiece);

  return root;
}

/* ------------------------------------------------------------------ */
/* 6. Nút cao su có thìa sắt xuyên qua (đậy kín nhanh)                */
/* ------------------------------------------------------------------ */

export function buildRubberStopperSpoonModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'rubber-stopper-spoon';
  tagRuntime(root, 'rubber-stopper-spoon');

  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.02, 0.035, 24),
    rubberMat,
  );
  cone.name = 'rubber_cone';
  cone.position.y = 0.0175;
  root.add(cone);
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0028, 0.0028, 0.11, 12),
    steelMat,
  );
  shaft.position.y = -0.038;
  root.add(shaft);
  const bowlGeo = new THREE.SphereGeometry(0.011, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const bowl = new THREE.Mesh(bowlGeo, steelMat);
  bowl.position.y = -0.092;
  bowl.rotation.x = Math.PI;
  root.add(bowl);

  return root;
}

/* ------------------------------------------------------------------ */
/* 7. Nút bần (đậy bình clo lúc chưa làm)                             */
/* ------------------------------------------------------------------ */

export function buildCorkStopperModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'cork-stopper';
  tagRuntime(root, 'cork-stopper');

  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.018, 0.032, 24),
    corkMat,
  );
  cone.name = 'cork_cone';
  cone.position.y = 0.016;
  root.add(cone);
  return root;
}

/* ------------------------------------------------------------------ */
/* 8. Dao cắt natri — natri mềm, cắt được bằng dao                   */
/* ------------------------------------------------------------------ */

export function buildSodiumKnifeModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'sodium-knife';
  tagRuntime(root, 'sodium-knife');

  // Cán dao.
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.016, 0.013),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5 }),
  );
  handle.position.set(-0.045, 0.008, 0);
  root.add(handle);
  // Lưỡi dao thép (mỏng, hơi vát đầu).
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.0025, 0.02), steelMat);
  blade.position.set(0.0425, 0.008, 0);
  root.add(blade);
  // Gờ chắn tay.
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.024, 0.016), steelMat);
  guard.position.set(0, 0.008, 0);
  root.add(guard);

  return root;
}

/* ------------------------------------------------------------------ */
/* Trạng thái dụng cụ (kẹp / muỗng đốt)                               */
/* ------------------------------------------------------------------ */

/**
 * Đồng bộ dụng cụ với trạng thái thí nghiệm: kẹp đang giữ mẩu natri,
 * muỗng đốt đang đựng mẩu natri (sáng cam khi đã đun nóng).
 */
export function applyNaClToolState(obj: THREE.Object3D, inst: SceneInstance): void {
  const st = inst.instanceState;
  const held = obj.getObjectByName('tongs_sodium');
  if (held) held.visible = Boolean(st.naClTongsHolding);
  const piece = obj.getObjectByName('spoon_sodium') as THREE.Mesh | undefined;
  if (piece) {
    piece.visible = Boolean(st.naClSpoonLoaded);
    const mat = piece.material as THREE.MeshStandardMaterial;
    const heated = Boolean(st.naClSpoonHeated);
    mat.emissive.setHex(heated ? 0xff6a00 : 0x000000);
    mat.emissiveIntensity = heated ? 1.6 : 0;
  }
}
