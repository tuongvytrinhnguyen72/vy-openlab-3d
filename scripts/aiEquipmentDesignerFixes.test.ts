/**
 * Test sửa "Tự thiết kế Dụng cụ AI" — FIX 1–5 (2026-12-04).
 * Chạy bằng: npx tsx scripts/aiEquipmentDesignerFixes.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Gồm:
 *  A. Làm tròn số đo (FIX 1): không còn số float dài kiểu 1.2000000476837158.
 *  B. Phác thảo 2D (FIX 1 + bổ sung sửa trực tiếp): tổng chiều cao các khối
 *     = chiều cao đã nhập; Ø khối chính = Ø đã nhập; sửa bằng ô nhập / kéo /
 *     thêm / xóa đều chia lại tổng đúng.
 *  C. Mẫu tự điền + nhãn/hình học hình trụ + kiểm tra dữ liệu + trùng tên (FIX 2).
 *  D. Một nguồn đếm + ảnh Fallback SVG đúng hình (FIX 3).
 *  E. Ngôn ngữ học sinh + gợi ý hỏi đáp theo loại dụng cụ (FIX 4).
 *  F. Bước chọn nguyên lý hoạt động (FIX 5).
 *
 * LEFTOVER ĐÃ SỬA XONG (parent, sau khi agent xương hoàn thành): 2 chỗ
 * `equipmentCount={filteredAssets.length}` (dòng 8596, 8769) đã đổi thành
 * `equipmentCount={allAssets.length}` — mọi bộ đếm giờ cùng một nguồn.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addSketchPart,
  applyPrincipleToModuleControls,
  buildShapeIllustrationSvg,
  findDuplicateEquipmentName,
  formatCm1,
  getCompatiblePrinciples,
  getOperatingPrincipleLabelVi,
  getPrincipleBehaviorFlags,
  getQaSuggestions,
  getTemplateDefaults,
  isCylindricalTemplateId,
  normalizeSketchParts,
  OPERATING_PRINCIPLES,
  redistributeBlockHeight,
  removeSketchPart,
  resolveOperatingPrinciple,
  round1,
  setBlockWidthCm,
  sketchBlockHeightsCm,
  sketchHeightMismatchCm,
  sketchTotalHeightCm,
  STATIC_MODEL_WARNING_VI,
  TEMPLATE_DEFAULT_DIMENSIONS,
  validateBeforeSave,
  validateDesignerInput,
} from '../src/domain/aiEquipmentDesignerUtils';
import type {
  AiEquipmentInputSpec,
  AiGeneratedPartSpec,
} from '../src/services/aiEquipmentBuilderService';
import {
  buildHtmlModuleFromBlueprint,
  synthesizeSmartBlueprint,
} from '../src/services/aiEquipmentBuilderService';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (rel: string): string =>
  readFileSync(join(repoRoot, rel), 'utf8');
const stripComments = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');

let checks = 0;
let failures = 0;
function check(name: string, cond: boolean): void {
  checks += 1;
  if (!cond) {
    failures += 1;
    console.log(`  ✗ ${name}`);
  } else {
    console.log(`  ✓ ${name}`);
  }
}

function makePart(
  partName: string,
  scaleH: number,
  scaleW: number,
  posY = 0.5,
): AiGeneratedPartSpec {
  return {
    partName,
    shape: 'cylinder',
    colorHex: '#38BDF8',
    metalness: 0.2,
    roughness: 0.5,
    opacity: 0.9,
    relativeScale: [scaleW, scaleH, scaleW],
    relativePos: [0, posY, 0],
  };
}

/* ---------------- A. Làm tròn số đo (FIX 1) ---------------- */
function testRounding(): void {
  console.log('\nA. Làm tròn số đo (FIX 1)');
  check('1.2000000476837158 → 1.2', round1(1.2000000476837158) === 1.2);
  check('7.199999809265137 → 7.2', round1(7.199999809265137) === 7.2);
  check('11.699999809265137 → 11.7', round1(11.699999809265137) === 11.7);
  check('3.0999999046325684 → 3.1', round1(3.0999999046325684) === 3.1);
  check('15 → 15 (không đổi)', round1(15) === 15);
  check('formatCm1(15) = "15.0"', formatCm1(15) === '15.0');
  check('formatCm1(1.2000000476837158) = "1.2"', formatCm1(1.2000000476837158) === '1.2');
}

/* ---------------- B. Phác thảo 2D (FIX 1 + sửa trực tiếp) ---------------- */
function testSketchNormalization(): void {
  console.log('\nB. Phác thảo 2D — chuẩn hóa + sửa trực tiếp');
  // Ví dụ lỗi Tran gặp: 4 khối, tổng chiều cao 21.3 cm trong khi nhập 15 cm.
  const broken = [
    makePart('Thân chính', 0.5, 0.75),
    makePart('Cổ', 0.4, 0.6),
    makePart('Miệng', 0.3, 0.8),
    makePart('Chân đế', 0.22, 0.9),
  ];
  const normalized = normalizeSketchParts(broken, true);
  const scaleSum = normalized.reduce((acc, p) => acc + p.relativeScale[1], 0);
  check('tổng tỉ lệ chiều cao sau chuẩn hóa = 1.000', Math.abs(scaleSum - 1) < 0.001);
  const heights = sketchBlockHeightsCm(normalized, 15);
  check(
    'tổng chiều cao các khối = 15.0 cm khi nhập 15 cm',
    sketchTotalHeightCm(normalized, 15) === 15,
  );
  check(
    'mọi khối đều làm tròn tối đa 1 dp',
    heights.every((h) => Number(h.toFixed(1)) === h),
  );
  check('không còn chênh lệch tổng chiều cao', sketchHeightMismatchCm(normalized, 15) === 0);
  const mainIdx = normalized.reduce(
    (best, p, idx) => (p.relativeScale[1] > normalized[best].relativeScale[1] ? idx : best),
    0,
  );
  check(
    'Ø khối chính = Ø đã nhập (relativeScale[0] = 1 → 4.0 cm khi nhập Ø 4 cm)',
    normalized[mainIdx].relativeScale[0] === 1 &&
      round1(normalized[mainIdx].relativeScale[0] * 4) === 4,
  );
  check(
    'khối rỗng vẫn chuẩn hóa được (không vỡ)',
    normalizeSketchParts([], true).length === 0,
  );

  // Sửa trực tiếp bằng ô nhập: đổi khối 0 từ 6 cm → 9 cm, tổng vẫn 15 cm.
  const four = normalizeSketchParts(
    [makePart('A', 0.4, 1), makePart('B', 0.3, 0.8), makePart('C', 0.2, 0.7), makePart('D', 0.1, 0.6)],
    true,
  );
  const afterInput = redistributeBlockHeight(four, 0, 9, 15);
  const inputHeights = sketchBlockHeightsCm(afterInput, 15);
  check(
    'sửa chiều cao bằng ô nhập: khối 0 = 9.0 cm',
    inputHeights[0] === 9,
  );
  check(
    'sửa chiều cao bằng ô nhập: tổng vẫn = 15.0 cm (khối khác tự co lại)',
    sketchTotalHeightCm(afterInput, 15) === 15,
  );
  check(
    'sửa chiều cao quá lớn bị chặn để khối còn lại ≥ 0.4 cm',
    sketchBlockHeightsCm(redistributeBlockHeight(four, 0, 99, 15), 15)[0] <= 13.9,
  );

  // Kéo đổi kích thước: đổi rộng khối 1 → 3.0 cm trên tổng rộng 4 cm.
  const afterDrag = setBlockWidthCm(four, 1, 3, 4);
  check(
    'kéo đổi rộng: số liệu cập nhật theo (3.0 / 4.0)',
    round1(afterDrag[1].relativeScale[0] * 4) === 3,
  );

  // Thêm / xóa khối: tổng chia lại đúng.
  const added = addSketchPart(four, makePart('Mới', 0.14, 0.32), true);
  check('thêm khối: vẫn 5 khối', added.length === 5);
  check(
    'thêm khối: tổng chiều cao chia lại = 15.0 cm',
    sketchTotalHeightCm(added, 15) === 15,
  );
  const removed = removeSketchPart(added, 2, true);
  check('xóa khối: còn 4 khối', removed.length === 4);
  check(
    'xóa khối: tổng chiều cao chia lại = 15.0 cm',
    sketchTotalHeightCm(removed, 15) === 15,
  );
}

/* ---------------- C. Mẫu + kiểm tra dữ liệu (FIX 2) ---------------- */
function testTemplatesAndValidation(): void {
  console.log('\nC. Mẫu tự điền + kiểm tra dữ liệu (FIX 2)');
  const glassware = getTemplateDefaults('graduated-glassware');
  check('mẫu Ống đong tự điền cao 15 cm', glassware?.heightCm === 15);
  check('mẫu Ống đong tự điền Ø 4 cm', glassware?.widthCm === 4);
  check('mẫu Ống đong tự điền khối lượng 50 g', glassware?.massG === 50);
  check('mẫu Ống đong tự điền dung tích 100 ml', glassware?.capacityMl === 100);
  check('mẫu Ống nghiệm tự điền cao 15 cm, Ø 1.6 cm', getTemplateDefaults('test-tube')?.heightCm === 15 && getTemplateDefaults('test-tube')?.widthCm === 1.6);
  check('mẫu Bình nón tự điền dung tích 250 ml', getTemplateDefaults('conical-flask')?.capacityMl === 250);
  check('mẫu Đèn cồn tự điền cao 9 cm, Ø 7 cm', getTemplateDefaults('alcohol-burner')?.heightCm === 9 && getTemplateDefaults('alcohol-burner')?.widthCm === 7);
  check('không có mẫu mặc định nào = 0.0', Object.values(
    TEMPLATE_DEFAULT_DIMENSIONS,
  ).every((d) => d && d.heightCm > 0 && d.widthCm > 0 && d.massG > 0));

  check('ống đong là hình trụ', isCylindricalTemplateId('graduated-glassware'));
  check('ống nghiệm là hình trụ', isCylindricalTemplateId('test-tube'));
  check('bình nón là hình trụ', isCylindricalTemplateId('conical-flask'));
  check('ampe kế không phải hình trụ', !isCylindricalTemplateId('analog-ammeter-voltmeter'));
  check('mẫu tự do không phải hình trụ', !isCylindricalTemplateId('custom-apparatus'));

  const base = {
    nameVi: 'Ống đong 100 ml',
    category: 'volume-measurement',
    heightCm: 15,
    widthCm: 4,
    depthCm: 4,
    isCylinder: true,
  };
  check('dữ liệu đủ → không lỗi', validateDesignerInput(base).length === 0);
  check(
    'tên trống → chặn chạy AI',
    validateDesignerInput({ ...base, nameVi: '   ' }).some((e) => e.includes('tên dụng cụ')),
  );
  check(
    'chưa chọn nhóm → chặn chạy AI',
    validateDesignerInput({ ...base, category: '' }).some((e) => e.includes('nhóm dụng cụ')),
  );
  check(
    'chiều cao = 0 → chặn chạy AI',
    validateDesignerInput({ ...base, heightCm: 0 }).length > 0,
  );
  check(
    'Ø = 0 → lỗi ghi rõ "Đường kính Ø"',
    validateDesignerInput({ ...base, widthCm: 0 }).some((e) => e.includes('Đường kính Ø')),
  );

  const inventory = ['Ống đong 100 ml', 'Cốc thủy tinh 250 ml', 'Ampe kế'];
  check(
    'tên trùng hệt → cảnh báo trùng',
    findDuplicateEquipmentName('Ống đong 100 ml', inventory)?.kind === 'exact',
  );
  check(
    'tên gần trùng (bỏ dấu) → cảnh báo',
    findDuplicateEquipmentName('Ong dong 100 ml', inventory)?.kind === 'near',
  );
  check(
    'tên khác hẳn → không cảnh báo',
    findDuplicateEquipmentName('Nhiệt kế thủy tinh', inventory) === null,
  );

  // Nhãn + hình học hình trụ đã nối vào giao diện.
  const designer = readSource('src/components/student/StudentAiEquipmentDesignerView.tsx');
  check(
    'nhãn "Đường kính Ø (cm)" có trong form',
    designer.includes('Đường kính Ø (cm)'),
  );
  check(
    'chọn mẫu tự điền kích thước chuẩn (dùng getTemplateDefaults)',
    designer.includes('getTemplateDefaults'),
  );
  check(
    'nút chạy AI bị chặn khi dữ liệu chưa đủ (dùng validateDesignerInput)',
    designer.includes('validateDesignerInput'),
  );
  check(
    'cảnh báo trùng tên đã nối vào giao diện',
    designer.includes('findDuplicateEquipmentName'),
  );
}

/* ---------------- D. Một nguồn đếm + Fallback SVG (FIX 3) ---------------- */
function testSingleCountAndFallbackSvg(): void {
  console.log('\nD. Một nguồn đếm + Fallback SVG (FIX 3)');
  const app = readSource('src/App.tsx');
  const sidebar = readSource('src/components/student/StudentEquipmentSidebar.tsx');
  const designer = readSource('src/components/student/StudentAiEquipmentDesignerView.tsx');

  check(
    'thẻ trang chủ đếm từ allAssets.length',
    app.includes('equipmentCount={allAssets.length}'),
  );
  check(
    'thanh bên trái đếm từ assets.length (cùng nguồn allAssets)',
    sidebar.includes('assets.length') && sidebar.includes('libraryCount'),
  );
  check(
    'tiêu đề "Kho dụng cụ" đếm từ assets.length',
    designer.includes('Kho dụng cụ ({assets.length})'),
  );
  check(
    'App truyền assets={allAssets} cho thanh bên + studio AI',
    (app.match(/assets=\{allAssets\}/g) ?? []).length >= 2,
  );
  // ĐÃ SỬA XONG (parent): không còn chỗ nào dùng filteredAssets.length
  // cho LabViewport3D — mọi bộ đếm đều về allAssets.length.
  const staleCount = (app.match(/equipmentCount=\{filteredAssets\.length\}/g) ?? []).length;
  check(
    'không còn equipmentCount={filteredAssets.length} trong App.tsx (đã đồng bộ về allAssets.length)',
    staleCount === 0,
  );

  // Fallback SVG: ống đong không được hiện ảnh đồng hồ đo nữa.
  const svg = buildShapeIllustrationSvg('graduated-glassware', '#38BDF8', '#0EA5E9');
  check('ảnh minh họa ống đong có nhãn "Ống đong"', svg.includes('Ống đong'));
  check(
    'ảnh minh họa ống đong không chứa cung mặt đồng hồ (A 20 20)',
    !svg.includes('A 20 20'),
  );
  check(
    'ảnh minh họa ống đong vẽ thân trụ + vạch chia độ',
    svg.includes('<rect') && svg.includes('line'),
  );
  const meterSvg = buildShapeIllustrationSvg('analog-ammeter-voltmeter', '#38BDF8', '#0EA5E9');
  check('ảnh minh họa đồng hồ vẫn là đồng hồ (không đổi nhầm)', meterSvg.includes('Đồng hồ đo'));
  const service = readSource('src/services/aiEquipmentBuilderService.ts');
  check(
    'service dùng ảnh minh họa theo họ hình dáng cho template real-photo',
    service.includes('buildShapeIllustrationSvg'),
  );
  check(
    'service không còn gán icon đồng hồ cho template real-photo',
    !service.includes('<template id="ol3d-module-real-photo">\\n        ${iconSvg}'),
  );

  // Nút .HTML đã nới rộng (không còn px-1 hẹp gây cắt chữ).
  const panel = readSource('src/components/common/EquipmentPreviewPanel.tsx');
  const htmlButtonBlock = panel.slice(
    panel.indexOf('onOpenHtmlUpdaterForAsset(asset)'),
    panel.indexOf('onOpenHtmlUpdaterForAsset(asset)') + 400,
  );
  check('nút .HTML đã nới padding (px-2.5)', htmlButtonBlock.includes('px-2.5'));
}

/* ---------------- E. Ngôn ngữ + hỏi đáp (FIX 4) ---------------- */
function testCleanLanguageAndQa(): void {
  console.log('\nE. Ngôn ngữ học sinh + hỏi đáp (FIX 4)');
  const designer = stripComments(
    readSource('src/components/student/StudentAiEquipmentDesignerView.tsx'),
  );
  const sidebar = stripComments(
    readSource('src/components/student/StudentEquipmentSidebar.tsx'),
  );
  check(
    'không còn "openlab_global_equipment" trong giao diện studio AI',
    !designer.includes('openlab_global_equipment'),
  );
  check(
    'không còn "OPENLAB_GLOBAL_EQUIPMENT" trong giao diện studio AI',
    !designer.includes('OPENLAB_GLOBAL_EQUIPMENT'),
  );
  check(
    'không còn "Three.js" trong giao diện studio AI',
    !designer.includes('Three.js'),
  );
  check(
    'không còn "openlab_global_equipment" trong thanh bên',
    !sidebar.includes('openlab_global_equipment'),
  );
  check(
    'nút đặt lại mức chất lỏng đã đổi tên đúng',
    readSource('src/components/student/StudentAiEquipmentDesignerView.tsx').includes(
      'Đặt lại mức chất lỏng về 0 ml',
    ),
  );

  const panel = readSource('src/components/common/EquipmentPreviewPanel.tsx');
  check(
    'bảng chi tiết dùng "Khối lượng" (không còn "Khối lượng chuẩn")',
    panel.includes('Khối lượng') && !panel.includes('Khối lượng chuẩn'),
  );

  // Gợi ý hỏi đáp theo loại dụng cụ.
  const glasswareHints = getQaSuggestions('graduated-glassware', 'Ống đong 100 ml');
  check(
    'gợi ý cho ống đong nhắc tới ml / vạch chia độ',
    glasswareHints.some((h) => h.includes('ml')),
  );
  check(
    'gợi ý cho ống đong không còn là 4 câu nam châm/đồng hồ cũ',
    !glasswareHints.some((h) => h.includes('nam châm')),
  );
  const meterHints = getQaSuggestions('analog-ammeter-voltmeter', 'Ampe kế');
  check(
    'gợi ý cho ampe kế nhắc tới kim chỉ / chốt cắm',
    meterHints.some((h) => h.includes('kim chỉ')),
  );
  const designerRaw = readSource('src/components/student/StudentAiEquipmentDesignerView.tsx');
  check(
    'giao diện dùng gợi ý theo loại dụng cụ (getQaSuggestions)',
    designerRaw.includes('getQaSuggestions'),
  );
  check(
    'giao diện hiện dòng "Đã bỏ qua bước hỏi đáp" khi bỏ qua',
    designerRaw.includes('QA_SKIPPED_STATUS_VI'),
  );
}

/* ---------------- F. Nguyên lý hoạt động (FIX 5) ---------------- */
function testOperatingPrinciples(): void {
  console.log('\nF. Nguyên lý hoạt động (FIX 5)');
  check('có đủ 5 mẫu nguyên lý', OPERATING_PRINCIPLES.length === 5);
  check(
    'ống đong gắn được: chứa + bình phản ứng + tĩnh',
    JSON.stringify(getCompatiblePrinciples('graduated-glassware')) ===
      JSON.stringify(['container', 'reaction-vessel', 'static-model']),
  );
  check(
    'ampe kế gắn được: đồng hồ đo + nối mạch + tĩnh',
    getCompatiblePrinciples('analog-ammeter-voltmeter').includes('meter') &&
      getCompatiblePrinciples('analog-ammeter-voltmeter').includes('circuit-connectable'),
  );
  check(
    'ống đong KHÔNG gắn được đồng hồ đo',
    !getCompatiblePrinciples('graduated-glassware').includes('meter'),
  );
  check(
    'mẫu tự do chỉ còn mô hình tĩnh',
    JSON.stringify(getCompatiblePrinciples('custom-apparatus')) ===
      JSON.stringify(['static-model']),
  );
  check(
    'chọn "Dụng cụ chứa" cho ống đong → giữ nguyên',
    resolveOperatingPrinciple('graduated-glassware', 'container') === 'container',
  );
  check(
    'chọn "Dụng cụ chứa" cho ampe kế → rơi về mô hình tĩnh',
    resolveOperatingPrinciple('analog-ammeter-voltmeter', 'container') === 'static-model',
  );
  check(
    'chọn "mô hình tĩnh" luôn hợp lệ',
    resolveOperatingPrinciple('graduated-glassware', 'static-model') === 'static-model',
  );
  check(
    'chưa chọn nguyên lý → không lưu được',
    validateBeforeSave(null).length > 0,
  );
  check(
    'đã chọn nguyên lý → lưu được',
    validateBeforeSave('container').length === 0,
  );

  const baseControls = {
    stateKey: 'multimeterValue',
    label: 'Thông số điện áp',
    unit: 'V',
    min: 0,
    max: 12,
    step: 0.5,
    defaultValue: 6,
    canHoldLiquid: false,
    canConnectCircuit: false,
    isStaticModel: false,
  };
  const containerControls = applyPrincipleToModuleControls(
    baseControls,
    'container',
    'graduated-glassware',
    100,
  );
  check(
    '"Dụng cụ chứa" → điều khiển mức chất lỏng (liquidLevelMl)',
    containerControls.stateKey === 'liquidLevelMl',
  );
  check(
    '"Dụng cụ chứa" → rót/đựng được thật (canHoldLiquid = true, max 100 ml)',
    containerControls.canHoldLiquid === true && containerControls.max === 100,
  );
  const staticControls = applyPrincipleToModuleControls(
    baseControls,
    'static-model',
    'custom-apparatus',
    null,
  );
  check(
    '"mô hình tĩnh" → tắt hành vi (isStaticModel, không đựng chất lỏng)',
    staticControls.isStaticModel === true && staticControls.canHoldLiquid === false,
  );
  const unchosenControls = applyPrincipleToModuleControls(
    { ...baseControls, canHoldLiquid: true },
    null,
    'graduated-glassware',
    100,
  );
  check(
    'chưa chọn nguyên lý → giữ nguyên hành vi cũ (không ép về tĩnh)',
    unchosenControls.canHoldLiquid === true &&
      unchosenControls.isStaticModel !== true &&
      unchosenControls.stateKey === 'multimeterValue',
  );
  const circuitControls = applyPrincipleToModuleControls(
    baseControls,
    'circuit-connectable',
    'analog-ammeter-voltmeter',
    null,
  );
  check(
    '"Nối mạch được" → có đầu nối (canConnectCircuit, terminalCount = 3)',
    circuitControls.canConnectCircuit === true && circuitControls.terminalCount === 3,
  );
  check(
    'cờ hành vi "Dụng cụ chứa" đúng',
    JSON.stringify(getPrincipleBehaviorFlags('container')) ===
      JSON.stringify({ canHoldLiquid: true, canConnectCircuit: false, isStaticModel: false, terminalCount: 0 }),
  );
  check(
    'nhãn cảnh báo mô hình tĩnh đúng câu Tran chốt',
    STATIC_MODEL_WARNING_VI === 'Chỉ để xem hình dáng — chưa dùng được như thật',
  );
  check(
    'nhãn "Dụng cụ chứa" tra được tiếng Việt',
    getOperatingPrincipleLabelVi('container') === 'Dụng cụ chứa',
  );

  // Nguyên lý đã nối vào giao diện: chọn trước khi lưu, lưu cùng dụng cụ,
  // hiện ở thư viện + bảng chi tiết.
  const designer = readSource('src/components/student/StudentAiEquipmentDesignerView.tsx');
  check(
    'studio AI có bước chọn nguyên lý (selectedOperatingPrinciple)',
    designer.includes('selectedOperatingPrinciple'),
  );
  check(
    'nút lưu bị chặn khi chưa chọn nguyên lý (validateBeforeSave)',
    designer.includes('validateBeforeSave'),
  );
  check(
    'nguyên lý được đưa vào blueprint trước khi lưu',
    designer.includes('operatingPrinciple'),
  );
  const sidebar = readSource('src/components/student/StudentEquipmentSidebar.tsx');
  check(
    'thư viện hiện nhãn cảnh báo mô hình tĩnh',
    sidebar.includes('STATIC_MODEL_WARNING_VI'),
  );
  const panel = readSource('src/components/common/EquipmentPreviewPanel.tsx');
  check(
    'bảng chi tiết hiện nhãn cảnh báo mô hình tĩnh',
    panel.includes('STATIC_MODEL_WARNING_VI'),
  );
  check(
    'bảng chi tiết hiện nguyên lý đã chọn',
    panel.includes('operatingPrinciple'),
  );
  const registry = readSource('src/three-runtime/HtmlEquipmentModuleRegistry.ts');
  check(
    'registry giữ nguyên lý trong asset đã parse',
    registry.includes('operatingPrinciple'),
  );
  const service = readSource('src/services/aiEquipmentBuilderService.ts');
  check(
    'service đưa nguyên lý vào manifest module .HTML',
    service.includes('operatingPrinciple'),
  );
}

/**
 * G. Dựng tại máy khi AI hết hạn mức (lỗi Preview 05/12/2026): trang
 *    thiết kế hiện "Error: Quota exceeded" nhưng không có nút chọn nguyên
 *    lý vì bước đó chỉ hiện khi đã có blueprint (chỉ AI build mới tạo).
 *    Phải dựng được phác thảo + gói module NGAY TẠI MÁY từ thông tin đã
 *    nhập (không cần AI) để tới được bước duyệt phác thảo → chọn nguyên
 *    lý → lưu. Yêu cầu chọn nguyên lý trước khi lưu vẫn giữ nguyên.
 */
function testLocalBuildWithoutAi(): void {
  console.log('G. Dựng tại máy không cần AI (lỗi Preview 05/12)');
  const spec: AiEquipmentInputSpec = {
    templateId: 'graduated-glassware',
    nameVi: 'Ống đong chia độ',
    category: 'volume-measurement',
    subject: 'chemistry',
    heightCm: 16,
    widthCm: 12,
    depthCm: 10,
    massG: 200,
    focalLengthCm: null,
    capacityMl: 100,
    rangeMax: 100,
    leastCount: 0.1,
    unitLabel: 'ml',
    material: 'Thủy tinh Borosilicate',
    description: 'Ống đong chia độ 100 ml',
    appearancePrompt: 'Ống đong chia độ 100 ml',
    operationPrompt: 'Đo thể tích chất lỏng',
    clarificationMemory: [],
  };
  const blueprint = synthesizeSmartBlueprint(spec);
  check(
    'G1a Bộ tổng hợp tại máy dựng được blueprint (không cần gọi AI)',
    blueprint.nameVi === 'Ống đong chia độ' &&
      blueprint.assetId.startsWith('OL3D-AI-') &&
      blueprint.slug.length > 0,
  );
  check(
    'G1b Blueprint có khối phác thảo 2D để duyệt (customParts không rỗng)',
    Array.isArray(blueprint.customParts) &&
      blueprint.customParts.length > 0,
  );
  const html = buildHtmlModuleFromBlueprint(spec, blueprint);
  check(
    'G2a Bộ dựng module tại máy cho ra file HTML chứa assetId',
    html.length > 1000 && html.includes(blueprint.assetId),
  );
  const manifestMatch =
    html.match(
      /<script[^>]*id="ol3d-module-manifest"[^>]*>([\s\S]*?)<\/script>/,
    ) ?? html.match(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/);
  let manifestAssetId = '';
  if (manifestMatch) {
    try {
      const parsed = JSON.parse(
        manifestMatch[1].trim().replace(/,\s*([\]}])/g, '$1'),
      ) as { asset?: { assetId?: string }; assetId?: string };
      manifestAssetId = parsed.asset?.assetId ?? parsed.assetId ?? '';
    } catch {
      manifestAssetId = '';
    }
  }
  check(
    'G2b Manifest trong HTML tự dựng parse được và đúng assetId (đủ để lưu vào kho)',
    manifestAssetId === blueprint.assetId,
  );

  const designer = readSource(
    'src/components/student/StudentAiEquipmentDesignerView.tsx',
  );
  check(
    'G3a Có nút dựng phác thảo tại máy (không cần AI) trên giao diện',
    designer.includes('Dựng phác thảo 2D ngay (không cần AI)') &&
      designer.includes('handleBuildLocallyFromForm'),
  );
  check(
    'G3b Nút tại máy dùng đúng bộ tổng hợp + bộ dựng module tại máy',
    designer.includes('synthesizeSmartBlueprint(localSpec)') &&
      designer.includes('buildHtmlModuleFromBlueprint('),
  );
  check(
    'G3c Dựng tại máy vẫn bắt duyệt phác thảo 2D trước (không bỏ bước)',
    designer.includes('setIs2DSketchApproved(false)') &&
      designer.includes("setPreviewMode('sketch-2d')"),
  );
  check(
    'G3d Dựng tại máy đặt lại nguyên lý đã chọn về null (vẫn phải chọn mới lưu được)',
    designer.includes('setSelectedOperatingPrinciple(null)'),
  );
  check(
    'G3e Khi AI hết hạn mức, banner nói rõ đã dựng tại máy (không để lỗi Quota chặn)',
    designer.includes("result.source === 'smart-synthesizer'") &&
      designer.includes('AI tạm hết hạn mức'),
  );
  check(
    'G3f Yêu cầu chọn nguyên lý trước khi lưu vẫn còn (không gỡ bỏ)',
    designer.includes('validateBeforeSave(selectedOperatingPrinciple)'),
  );
}

async function main(): Promise<void> {
  testRounding();
  testSketchNormalization();
  testTemplatesAndValidation();
  testSingleCountAndFallbackSvg();
  testCleanLanguageAndQa();
  testOperatingPrinciples();
  testLocalBuildWithoutAi();
  console.log(`\naiEquipmentDesignerFixes: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
