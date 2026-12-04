/**
 * Test HCl + AgNO₃ → AgCl↓ + HNO₃, tỉ lệ mol 1:1:1:1 (đợt 2026-12-04,
 * việc 8 — Tran 16:02 +07). Chạy bằng: npx tsx scripts/agno3hcl.test.ts
 * (File này cũng phải sạch khi `npm run lint`.)
 *
 * Kiểm tra đầu–cuối: trộn bằng cách rót (lọ → bình, bình → bình) hoặc
 * bằng pipette (hút rồi nhỏ/rót vào bình) → phản ứng kích hoạt; kết tủa
 * trắng AgCl hiện và lắng đáy; thẻ kết quả hiện đúng số mol theo tỉ lệ
 * 1:1:1:1 (chất hết trước / chất dư, AgCl = n × 143,5 g, HNO₃ tạo thành,
 * pH từ HNO₃ + acid dư); thử cả 2 chiều dư (HCl dư và AgNO₃ dư).
 * Số liệu theo yêu cầu: AgNO₃ 0,1 M × 20 mL + HCl 1 M × 5 mL.
 */

import { resolveLiquidReaction } from '../src/three-runtime/hoachat/reactionSimulator';
import {
  buildStoichCardData,
  computePostReactionPh,
  solveStoichiometry,
  vesselStoichFromState,
  type StoichInputAmount,
  type StoichSolution,
} from '../src/three-runtime/hoachat/stoichiometry';
import {
  pipetteDrawFromVessel,
  publishLiquidReactionProducts,
} from '../src/three-runtime/hoachat/productReuse';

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

function approx(a: number, b: number, eps = 0.01): boolean {
  return Math.abs(a - b) <= eps;
}

/** gam ±0,02 g, mol ±0,0005 mol, pH ±0,1. */
const G = (a: number, b: number) => approx(a, b, 0.02);
const MOL = (a: number, b: number) => approx(a, b, 0.0005);
const PH = (a: number, b: number) => approx(a, b, 0.1);

function ml(id: string, mlAmount: number, c?: number): StoichInputAmount {
  return { speciesId: id, amount: mlAmount, unit: 'mL', concentrationM: c };
}
function sol(reactionId: string, inputs: StoichInputAmount[]): StoichSolution {
  return solveStoichiometry(reactionId, inputs);
}
function phOf(s: StoichSolution, totalMl: number): number {
  return computePostReactionPh(s, totalMl).ph;
}


// ---------------------------------------------------------------------------
// A. Kích hoạt: trộn 2 chiều đều ra AgCl↓
// ---------------------------------------------------------------------------
function testTrigger(): void {
  console.log('A. Trộn HCl + AgNO₃ kích hoạt phản ứng (cả 2 chiều rót):');
  check(
    'A1. Rót HCl vào AgNO₃ → agno3-hcl',
    resolveLiquidReaction('agno3', 'hcl') === 'agno3-hcl',
  );
  check(
    'A2. Rót AgNO₃ vào HCl → agno3-hcl (đảo chiều vẫn kích hoạt)',
    resolveLiquidReaction('hcl', 'agno3') === 'agno3-hcl',
  );
  check(
    'A3. AgNO₃ + H₂SO₄ → không phản ứng (không bịa kết tủa)',
    resolveLiquidReaction('agno3', 'h2so4') === 'none',
  );
  check(
    'A4. AgNO₃ + nước → không phản ứng',
    resolveLiquidReaction('agno3', 'water') === 'none',
  );
}

// ---------------------------------------------------------------------------
// B. Tỉ lệ mol 1:1:1:1 — số liệu Tran yêu cầu (20 mL AgNO₃ 0,1 M + 5 mL HCl 1 M)
// ---------------------------------------------------------------------------
function testMolarRatio(): void {
  console.log('B. Tỉ lệ mol 1:1:1:1 (AgNO₃ 0,1 M × 20 mL + HCl 1 M × 5 mL):');
  // AgNO₃: 0,002 mol; HCl: 0,005 mol → AgNO₃ hết, HCl dư 0,003 mol.
  const s = sol('agno3-hcl', [ml('agno3', 20, 0.1), ml('hcl', 5, 1)]);
  check('B1. Chất hết trước là AgNO₃ (0,002 < 0,005 mol)', s.limitingId === 'agno3');
  check(
    'B2. Tỉ lệ phản ứng đúng 1:1:1:1 (AgNO₃ = HCl phản ứng = AgCl = HNO₃ = 0,002 mol)',
    MOL(s.reactedMoles['agno3'] ?? 0, 0.002) &&
      MOL(s.reactedMoles['hcl'] ?? 0, 0.002) &&
      MOL(s.products['agcl'].moles, 0.002) &&
      MOL(s.products['hno3'].moles, 0.002),
    `agcl=${s.products['agcl'].moles} hno3=${s.products['hno3'].moles}`,
  );
  check(
    'B3. AgCl tạo thành = 0,002 × 143,5 = 0,287 g',
    G(s.products['agcl'].grams, 0.287),
    `m=${s.products['agcl'].grams.toFixed(3)} g`,
  );
  check(
    'B4. HCl dư đúng 0,003 mol (0,005 − 0,002)',
    MOL(s.excess['hcl'].moles, 0.003),
    `dư=${s.excess['hcl'].moles}`,
  );
  check(
    'B5. HNO₃ tạo thành 0,002 mol (0,126 g)',
    MOL(s.products['hno3'].moles, 0.002) && G(s.products['hno3'].grams, 0.126),
  );
  // H⁺ tổng = HCl dư 0,003 + HNO₃ 0,002 = 0,005 mol / 25 mL = 0,2 M → pH ≈ 0,70.
  check('B6. pH ≈ 0,70 (H⁺ 0,2 M — tính cả HCl dư + HNO₃)', PH(phOf(s, 25), 0.7), `pH=${phOf(s, 25).toFixed(2)}`);
  check(
    'B7. Đảo thứ tự cho vào (HCl trước, AgNO₃ sau) → kết quả như nhau',
    (() => {
      const r = sol('agno3-hcl', [ml('hcl', 5, 1), ml('agno3', 20, 0.1)]);
      return (
        r.limitingId === 'agno3' &&
        G(r.products['agcl'].grams, 0.287) &&
        MOL(r.excess['hcl'].moles, 0.003)
      );
    })(),
  );
  // Chiều dư ngược: AgNO₃ dư (20 mL AgNO₃ + 1 mL HCl).
  const s2 = sol('agno3-hcl', [ml('agno3', 20, 0.1), ml('hcl', 1, 1)]);
  check(
    'B8. Chiều dư ngược (1 mL HCl): HCl hết, AgNO₃ dư 0,001 mol, AgCl 0,144 g, pH ≈ 1,32',
    s2.limitingId === 'hcl' &&
      MOL(s2.excess['agno3'].moles, 0.001) &&
      G(s2.products['agcl'].grams, 0.144) &&
      PH(phOf(s2, 21), 1.32),
    `pH=${phOf(s2, 21).toFixed(2)}`,
  );
  // Vừa đủ: 20 mL AgNO₃ + 2 mL HCl.
  const s3 = sol('agno3-hcl', [ml('agno3', 20, 0.1), ml('hcl', 2, 1)]);
  check(
    'B9. Vừa đủ (2 mL HCl): isExact, AgCl 0,287 g, pH ≈ 1,04 (HNO₃ là acid mạnh)',
    s3.isExact && G(s3.products['agcl'].grams, 0.287) && PH(phOf(s3, 22), 1.04),
    `pH=${phOf(s3, 22).toFixed(2)}`,
  );
}

// ---------------------------------------------------------------------------
// C. Adapter từ trạng thái bình + công bố sản phẩm (kết tủa, thẻ kết quả)
// ---------------------------------------------------------------------------
function testPublishAndCard(): void {
  console.log('C. Trạng thái bình → kết tủa AgCl + thẻ kết quả:');
  // Bình sau khi rót: 20 mL AgNO₃ + 5 mL HCl (tổng 25 mL).
  const adapted = vesselStoichFromState({
    liquidReaction: 'agno3-hcl',
    baseLiquidLevelMl: 25,
    phAcidMmol: 5,
    phAgMmol: 2,
  });
  check(
    'C1. Adapter suy đúng từ số mol đã theo dõi (AgNO₃ hết, AgCl 0,287 g, pH ≈ 0,70)',
    adapted !== null &&
      adapted.solution.limitingId === 'agno3' &&
      G(adapted.solution.products['agcl'].grams, 0.287) &&
      PH(adapted.ph.ph, 0.7),
    adapted ? `lim=${adapted.solution.limitingId} pH=${adapted.ph.ph.toFixed(2)}` : 'adapter=null',
  );
  const published = publishLiquidReactionProducts({
    liquidReaction: 'agno3-hcl',
    baseLiquidLevelMl: 25,
    phAcidMmol: 5,
    phAgMmol: 2,
    vesselSolidType: 'none',
    vesselSolidMassG: 0,
    vesselSecondSolidType: 'none',
    vesselSecondSolidMassG: 0,
    vesselPrecipitate: 'none',
    vesselPrecipitateMassG: 0,
  });
  check(
    'C2. Công bố kết tủa trắng AgCl đúng 0,287 g, lắng đáy',
    published !== null &&
      published.vesselPrecipitate === 'agcl' &&
      G(published.vesselPrecipitateMassG ?? 0, 0.287),
    `ppt=${published?.vesselPrecipitate} m=${published?.vesselPrecipitateMassG}`,
  );
  check(
    'C3. Sau phản ứng: Ag⁺ hết (phAgMmol = 0), acid còn 5 mmol (HCl dư 3 + HNO₃ 2)',
    published !== null &&
      (published.phAgMmol ?? -1) === 0 &&
      Math.abs((published.phAcidMmol ?? 0) - 5) < 0.001,
    `ag=${published?.phAgMmol} acid=${published?.phAcidMmol}`,
  );
  check(
    'C4. HCl dư → dung dịch vẫn là HCl (chưa đổi sang HNO₃)',
    published !== null && published.liquidSubstance === undefined,
  );
  check(
    'C5. Thẻ kết quả ghi đúng phản ứng + số mol gốc để học sinh đối chiếu',
    published !== null &&
      published.vesselLastReactionId === 'agno3-hcl' &&
      published.reactionProductsPublished === true &&
      (published.vesselLastReactionInputs?.length ?? 0) === 2,
  );
  if (adapted) {
    const card = buildStoichCardData(adapted);
    check(
      'C6. Thẻ kết quả hiện đúng sản phẩm: m(AgCl) = 0,0020 × 143,5 = 0,29 g; m(HNO₃) = 0,13 g; HCl dư',
      card.step3Lines.some((l) => l.includes('m(AgCl)') && l.includes('0,29 g')) &&
        card.step3Lines.some((l) => l.includes('m(HNO₃)')) &&
        card.step4Lines.some((l) => l.includes('HCl') && l.includes('dư')),
      `step3=${card.step3Lines.join(' | ')}`,
    );
  }
  // Vừa đủ: HCl hết hẳn → dung dịch đổi sang HNO₃ (để lần rót NaOH sau ra R20).
  const exactPublished = publishLiquidReactionProducts({
    liquidReaction: 'agno3-hcl',
    baseLiquidLevelMl: 22,
    phAcidMmol: 2,
    phAgMmol: 2,
    vesselSolidType: 'none',
    vesselSolidMassG: 0,
    vesselSecondSolidType: 'none',
    vesselSecondSolidMassG: 0,
    vesselPrecipitate: 'none',
    vesselPrecipitateMassG: 0,
  });
  check(
    'C7. Vừa đủ: HCl hết → dung dịch đổi danh tính sang HNO₃, AgCl vẫn 0,287 g',
    exactPublished !== null &&
      exactPublished.liquidSubstance === 'hno3' &&
      G(exactPublished.vesselPrecipitateMassG ?? 0, 0.287),
    `liquid=${exactPublished?.liquidSubstance}`,
  );
}

// ---------------------------------------------------------------------------
// D. Pipette: hút đúng số mol rồi nhỏ/rót vào bình trộn được
// ---------------------------------------------------------------------------
function testPipetteMix(): void {
  console.log('D. Trộn bằng pipette (hút → rót vào bình có HCl):');
  const drawnAg = pipetteDrawFromVessel(
    {
      baseLiquidLevelMl: 20,
      liquidLevelMl: 20,
      liquidSubstance: 'agno3',
      phAcidMmol: 0,
      phBaseMmol: 0,
      phCuMmol: 0,
      phBr2Mmol: 0,
      phAgMmol: 2,
    },
    5,
  );
  check(
    'D1. Hút 5 mL AgNO₃ 0,1 M từ bình → pipette mang đúng 0,5 mmol Ag⁺',
    drawnAg !== null && Math.abs((drawnAg.agMmol ?? 0) - 0.5) < 0.001,
    `ag=${drawnAg?.agMmol}`,
  );
  const drawnHcl = pipetteDrawFromVessel(
    {
      baseLiquidLevelMl: 5,
      liquidLevelMl: 5,
      liquidSubstance: 'hcl',
      phAcidMmol: 5,
      phBaseMmol: 0,
      phCuMmol: 0,
      phBr2Mmol: 0,
      phAgMmol: 0,
    },
    5,
  );
  check(
    'D2. Hút 5 mL HCl 1 M → pipette mang đúng 5 mmol H⁺',
    drawnHcl !== null && Math.abs((drawnHcl.acidMmol ?? 0) - 5) < 0.001,
    `acid=${drawnHcl?.acidMmol}`,
  );
  check(
    'D3. Rót pipette AgNO₃ vào bình HCl → kích hoạt agno3-hcl',
    resolveLiquidReaction('hcl', drawnAg?.liquidSubstance ?? 'water') === 'agno3-hcl',
  );
}

async function main(): Promise<void> {
  testTrigger();
  testMolarRatio();
  testPublishAndCard();
  testPipetteMix();
  console.log(`\nagno3hcl: ${checks - failures}/${checks} kiểm tra đạt.`);
  if (failures > 0) {
    console.log(`THẤT BẠI: ${failures} kiểm tra.`);
    process.exitCode = 1;
  } else {
    console.log('Tất cả kiểm tra đều đạt.');
  }
}

void main();
