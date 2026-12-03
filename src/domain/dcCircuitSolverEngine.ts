import { SceneInstance as SceneEquipmentInstance } from './types';

export type CircuitTerminalId =
  | 'BAT1_POS'
  | 'BAT1_NEG'
  | 'BAT2_NEG'
  | 'BAT2_POS'
  | 'SW_RED'
  | 'SW_GREEN'
  | 'BULB_NEG'
  | 'BULB_POS'
  | 'RHEO_IN'
  | 'RHEO_COIL_END'
  | 'RHEO_WIPER'
  | 'AM_NEG'
  | 'AM_06A'
  | 'AM_3A'
  | 'VM_NEG'
  | 'VM_6V'
  | 'VM_12V'
  | 'FUSE_IN'
  | 'FUSE_OUT';

export interface CircuitTerminalDefinition {
  id: CircuitTerminalId;
  labelVi: string;
  shortLabel: string;
  colorHex: number;
  deviceArchetype:
    | 'dc-battery-holder'
    | 'dc-knife-switch'
    | 'dc-light-bulb-126'
    | 'dc-rheostat-20'
    | 'dc-ammeter'
    | 'dc-voltmeter'
    | 'dc-fuse-1a';
  localPos: [number, number, number];
}

export interface CircuitWireConnection {
  id: string;
  /** Đầu dây "from": null = đầu dây đang rời (chưa cắm vào cọc nào). */
  fromInstanceId: string | null;
  fromTerminalId: CircuitTerminalId | null;
  /** Đầu dây "to": null = đầu dây đang rời (chưa cắm vào cọc nào). */
  toInstanceId: string | null;
  toTerminalId: CircuitTerminalId | null;
  /** Vị trí thế giới (m) của đầu dây đang rời — chỉ dùng khi đầu đó chưa cắm. */
  looseFromPos?: [number, number, number];
  looseToPos?: [number, number, number];
  colorHex: number;
}

export type CircuitDiagnosticCaseId = 1 | 2 | 3 | 4 | 5 | 6;

export interface DcCircuitDeviceCalculatedState {
  instanceId: string;
  archetype: string;
  ammeterReadingA?: number;
  ammeterRangeMaxA?: number;
  ammeterNeedleAngleRad?: number;
  voltmeterReadingV?: number;
  voltmeterRangeMaxV?: number;
  voltmeterNeedleAngleRad?: number;
  bulbCurrentA?: number;
  bulbVoltageV?: number;
  bulbPowerW?: number;
  /** Đợt 3.10 — bóng đèn đã cháy đứt dây tóc (mạch hở tại đèn). */
  bulbBurned?: boolean;
  /** Đợt 3.10 — công suất ở trạng thái ổn định vượt ngưỡng cháy (sẽ cháy sau khi dây tóc nóng lên). */
  bulbWillBurn?: boolean;
  /** Đợt 3.10 — bóng đang quá công suất định mức nhưng chưa tới ngưỡng cháy. */
  bulbOverheated?: boolean;
  rheostatEffectiveOhm?: number;
  /** Đợt 3.10 — cầu chì 1A: dòng qua cầu chì (A), đã đứt, sẽ đứt ở trạng thái ổn định. */
  fuseCurrentA?: number;
  fuseBlown?: boolean;
  fuseWouldBlow?: boolean;
  /** Đợt 3.10 — hệ số sức điện động còn lại của pin (1 = pin mới, 0 = pin hết). */
  batteryChargeScale?: number;
}

/** Giải thích "sai ở đâu — vì sao — sửa thế nào" cho panel cảnh báo (đợt 3.10). */
export interface DcCircuitDiagnostic {
  /** Sai ở đâu (vị trí / thiết bị / cách mắc). */
  whereVi: string;
  /** Vì sao sai / vì sao xảy ra hiện tượng này (giải thích vật lý ngắn gọn). */
  whyVi: string;
  /** Gợi ý sửa (không tự sửa thay học sinh). */
  fixVi: string;
}

export interface DcCircuitSolverResult {
  caseId: CircuitDiagnosticCaseId;
  statusSeverity: 'open' | 'normal' | 'warning' | 'danger';
  isCircuitClosed: boolean;
  isShortCircuit: boolean;
  sourceVoltageV: number;
  totalCurrentA: number;
  equivalentResistanceOhm: number;
  bulbCurrentA: number;
  bulbVoltageV: number;
  bulbPowerW: number;
  rheostatEffectiveOhm: number;
  ammeterReadingA: number;
  ammeterRangeMaxA: number;
  ammeterNeedleAngleRad: number;
  voltmeterReadingV: number;
  voltmeterRangeMaxV: number;
  voltmeterNeedleAngleRad: number;
  warningTitleVi: string;
  warningMessageVi: string;
  deviceStates: Record<string, DcCircuitDeviceCalculatedState>;
  /** Đợt 3.10 — giải thích sai ở đâu / vì sao / sửa thế nào (panel cảnh báo). */
  diagnostic: DcCircuitDiagnostic | null;
  /** Đợt 3.10 — dòng điện ước lượng qua từng sợi dây (A), khóa = wire.id (dùng tô màu nóng dây). */
  wireCurrentA: Record<string, number>;
  /** Đợt 3.10 — điện thế tại từng cọc (V, so với cực âm nguồn), khóa = `${instanceId}:${terminalId}` (dùng tia lửa khi cắm/tháo lúc có điện). */
  terminalVoltageV: Record<string, number>;
  /** Đợt 3.10 — các cầu chì đã đứt mà vẫn đang cắm trong mạch. */
  fuseBlownInstanceIds: string[];
  /** Đợt 3.10 — các bóng đèn đã cháy mà vẫn đang cắm trong mạch. */
  bulbBurnedInstanceIds: string[];
  /** Đợt 3.10 — dòng lớn nhất qua một cầu chì bất kỳ (A). */
  fuseCurrentA: number;
}

export const CIRCUIT_TERMINAL_DEFINITIONS: Record<CircuitTerminalId, CircuitTerminalDefinition> = {
  // Giá đỡ pin (Battery Holder): 2 khay (SLOT_1, SLOT_2) & 4 cọc ở 4 góc
  BAT1_POS: {
    id: 'BAT1_POS',
    labelVi: 'Khay 1 Dương (+ Đỏ, Trái-Trên)',
    shortLabel: 'BAT1+ (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-battery-holder',
    localPos: [-0.04, 0.025, -0.028],
  },
  BAT1_NEG: {
    id: 'BAT1_NEG',
    labelVi: 'Khay 1 Âm (- Đen, Trái-Dưới)',
    shortLabel: 'BAT1- (Đen)',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-battery-holder',
    localPos: [-0.04, 0.025, 0.028],
  },
  BAT2_NEG: {
    id: 'BAT2_NEG',
    labelVi: 'Khay 2 Âm (- Đen, Phải-Trên)',
    shortLabel: 'BAT2- (Đen)',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-battery-holder',
    localPos: [0.04, 0.025, -0.028],
  },
  BAT2_POS: {
    id: 'BAT2_POS',
    labelVi: 'Khay 2 Dương (+ Đỏ, Phải-Dưới)',
    shortLabel: 'BAT2+ (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-battery-holder',
    localPos: [0.04, 0.025, 0.028],
  },

  // Cầu dao K (Switch): 2 cọc SW_RED (Đỏ) và SW_GREEN (Xanh lá)
  SW_RED: {
    id: 'SW_RED',
    labelVi: 'Cọc Cầu dao Đỏ (SW_RED)',
    shortLabel: 'SW_RED',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-knife-switch',
    localPos: [-0.036, 0.014, 0],
  },
  SW_GREEN: {
    id: 'SW_GREEN',
    labelVi: 'Cọc Cầu dao Xanh lá (SW_GREEN)',
    shortLabel: 'SW_GREEN',
    colorHex: 0x16a34a,
    deviceArchetype: 'dc-knife-switch',
    localPos: [0.036, 0.014, 0],
  },

  // Bóng đèn 126 (Bulb): 2 cọc BULB_NEG (Đen, trái) và BULB_POS (Đỏ, phải), R_bulb = 8.5Ω
  BULB_NEG: {
    id: 'BULB_NEG',
    labelVi: 'Cọc Đèn Âm (- Đen, Trái)',
    shortLabel: 'BULB- (Đen)',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-light-bulb-126',
    localPos: [-0.036, 0.014, 0],
  },
  BULB_POS: {
    id: 'BULB_POS',
    labelVi: 'Cọc Đèn Dương (+ Đỏ, Phải)',
    shortLabel: 'BULB+ (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-light-bulb-126',
    localPos: [0.036, 0.014, 0],
  },

  // Biến trở con chạy 20Ω (Rheostat): 3 cọc RHEO_IN (Đỏ), RHEO_COIL_END (Xanh giữa), RHEO_WIPER (Xanh phải)
  RHEO_IN: {
    id: 'RHEO_IN',
    labelVi: 'Cọc Biến trở Đầu cuộn dây (RHEO_IN - Đỏ)',
    shortLabel: 'RHEO_IN (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-rheostat-20',
    localPos: [-0.068, 0.014, 0.024],
  },
  RHEO_COIL_END: {
    id: 'RHEO_COIL_END',
    labelVi: 'Cọc Biến trở Cuối cuộn dây (RHEO_COIL_END - Xanh giữa)',
    shortLabel: 'RHEO_END (Xanh)',
    colorHex: 0x1d4ed8,
    deviceArchetype: 'dc-rheostat-20',
    localPos: [0.0, 0.014, 0.024],
  },
  RHEO_WIPER: {
    id: 'RHEO_WIPER',
    labelVi: 'Cọc Biến trở Con chạy (RHEO_WIPER - Xanh phải)',
    shortLabel: 'RHEO_WIPER (C.Chạy)',
    colorHex: 0x1d4ed8,
    deviceArchetype: 'dc-rheostat-20',
    localPos: [0.068, 0.056, 0.0],
  },

  // Ampe kế DC (Ammeter): 3 cọc trên dải xanh lá: AM_NEG ('-'), AM_06A ('0.6A'), AM_3A ('3A'), R_A = 0.05Ω
  AM_NEG: {
    id: 'AM_NEG',
    labelVi: 'Ampe kế Cọc Âm (- Đen)',
    shortLabel: 'AM - (Đen)',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-ammeter',
    localPos: [-0.036, 0.02, 0.052],
  },
  AM_06A: {
    id: 'AM_06A',
    labelVi: 'Ampe kế Thang 0.6A (+ Đỏ)',
    shortLabel: 'AM 0.6A (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-ammeter',
    localPos: [0.0, 0.02, 0.052],
  },
  AM_3A: {
    id: 'AM_3A',
    labelVi: 'Ampe kế Thang 3A (+ Đỏ)',
    shortLabel: 'AM 3A (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-ammeter',
    localPos: [0.036, 0.02, 0.052],
  },

  // Vôn kế DC (Voltmeter): 3 cọc trên dải xanh dương: VM_NEG ('-'), VM_6V ('6V'), VM_12V ('12V'), R_V = 10000Ω
  VM_NEG: {
    id: 'VM_NEG',
    labelVi: 'Vôn kế Cọc Âm (- Đen)',
    shortLabel: 'VM - (Đen)',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-voltmeter',
    localPos: [-0.036, 0.02, 0.052],
  },
  VM_6V: {
    id: 'VM_6V',
    labelVi: 'Vôn kế Thang 6V (+ Đỏ)',
    shortLabel: 'VM 6V (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-voltmeter',
    localPos: [0.0, 0.02, 0.052],
  },
  VM_12V: {
    id: 'VM_12V',
    labelVi: 'Vôn kế Thang 12V (+ Đỏ)',
    shortLabel: 'VM 12V (Đỏ)',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-voltmeter',
    localPos: [0.036, 0.02, 0.052],
  },

  // Cầu chì 1A (Fuse): 2 cọc FUSE_IN (vào) và FUSE_OUT (ra), R ≈ 0.02Ω, đứt khi I > 1A
  FUSE_IN: {
    id: 'FUSE_IN',
    labelVi: 'Cầu chì Đầu vào (FUSE_IN)',
    shortLabel: 'FUSE IN',
    colorHex: 0x1e242b,
    deviceArchetype: 'dc-fuse-1a',
    localPos: [-0.032, 0.014, 0],
  },
  FUSE_OUT: {
    id: 'FUSE_OUT',
    labelVi: 'Cầu chì Đầu ra (FUSE_OUT)',
    shortLabel: 'FUSE OUT',
    colorHex: 0xd92626,
    deviceArchetype: 'dc-fuse-1a',
    localPos: [0.032, 0.014, 0],
  },
};

export function getDeviceTerminalsByArchetype(archetype?: string): CircuitTerminalDefinition[] {
  if (!archetype) return [];
  return Object.values(CIRCUIT_TERMINAL_DEFINITIONS).filter(
    (def) => def.deviceArchetype === archetype,
  );
}

const R_BULB_OHM = 8.5;
const R_AMMETER_OHM = 0.05;
const R_VOLTMETER_OHM = 10000.0;
const R_RHEOSTAT_MAX_OHM = 20.0;
const R_BATTERY_CELL_INTERNAL_OHM = 0.25;
const R_FUSE_OHM = 0.02;

/** Đợt 3.10 — Bóng đèn 126 định mức cho 1 pin 1,5 V: P_đm = 1,5² / 8,5 ≈ 0,27 W. */
export const DC_BULB_RATED_POWER_W = 0.27;
/** Đợt 3.10 — Dây tóc cháy khi công suất ổn định vượt ~2× định mức. */
export const DC_BULB_BURN_POWER_W = 0.55;
/** Đợt 3.10 — Cầu chì 1 A: đứt khi dòng qua cầu chì vượt 1 A. */
export const DC_FUSE_RATED_CURRENT_A = 1.0;
/** Đợt 3.10 — Dây tóc cháy khi nhiệt độ dây tóc đạt 1000 °C. */
export const DC_FILAMENT_BURN_TEMP_C = 1000;
/** Đợt 3.10 — Thời gian quá dòng liên tục trước khi cầu chì đứt (s). */
export const DC_FUSE_BLOW_DELAY_S = 0.5;

/**
 * Đợt 3.10 — Nhiệt độ dây tóc sau dt giây với công suất P (mô hình nhiệt bậc 1).
 * Nhiệt độ cân bằng T_eq = 25 + 2136·P (°C): P = 0,27 W → ~600 °C (sáng chuẩn),
 * P = 0,55 W → ~1200 °C (nóng trắng, sắp cháy). Hằng số thời gian nóng 0,5 s, nguội 0,8 s.
 */
export function updateFilamentTemperatureC(
  currentTempC: number,
  powerW: number,
  dtSec: number,
): number {
  const tEq = 25 + 2136 * Math.max(0, powerW);
  const tau = powerW > 0.02 ? 0.5 : 0.8;
  const k = 1 - Math.exp(-Math.max(0, dtSec) / tau);
  return currentTempC + (tEq - currentTempC) * k;
}

/** Đợt 3.10 — Độ sáng hiển thị của bóng đèn theo nhiệt độ dây tóc (0 = tối, 1 = sáng chuẩn, tới 1,5 = nóng trắng). */
export function filamentGlowFromTemperatureC(tempC: number): number {
  return Math.max(0, Math.min(1.5, (tempC - 25) / 575));
}

/**
 * Đợt 3.10 — Tích lũy thời gian quá dòng của cầu chì: I > 1 A thì cộng dồn,
 * I ≤ 1 A thì nguội dần về 0. Đứt khi tích lũy vượt DC_FUSE_BLOW_DELAY_S.
 */
export function updateFuseOvercurrentSeconds(
  currentSec: number,
  currentA: number,
  dtSec: number,
): number {
  if (currentA > DC_FUSE_RATED_CURRENT_A) {
    return currentSec + Math.max(0, dtSec);
  }
  return Math.max(0, currentSec - Math.max(0, dtSec) * 2);
}

/**
 * Đợt 3.10 — Kim đồng hồ có quán tính: lò xo – giảm chấn bậc 2
 * (tần số riêng ~2,2 Hz, hệ số tắt dần 0,55 → dao động nhẹ rồi ổn định).
 * Trả về {angleRad, velocityRadPerSec}; góc kẹp trong [-0,75; 0,78] rad
 * (chốt 0 bên trái, kịch khung bên phải).
 */
export function stepMeterNeedle(
  angleRad: number,
  velocityRadPerSec: number,
  targetAngleRad: number,
  dtSec: number,
): { angleRad: number; velocityRadPerSec: number } {
  const wn = 2 * Math.PI * 2.2;
  const zeta = 0.55;
  const dt = Math.max(0, Math.min(0.1, dtSec));
  const acc = wn * wn * (targetAngleRad - angleRad) - 2 * zeta * wn * velocityRadPerSec;
  let vel = velocityRadPerSec + acc * dt;
  let angle = angleRad + vel * dt;
  if (angle < -0.75) {
    angle = -0.75;
    vel = 0;
  } else if (angle > 0.78) {
    angle = 0.78;
    vel = 0;
  }
  return { angleRad: angle, velocityRadPerSec: vel };
}

// Góc quay kim đồng hồ:
// Vạch 0 nằm ở góc +0.70 rad (bên trái), kịch khung phải ở -0.70 rad.
// Nếu phân cực ngược, kim lệch sang trái vạch 0 tới +0.92 rad.
export function computeMeterNeedleAngle(readingAbs: number, maxRange: number, isReversed: boolean): number {
  const zeroAngle = 0.70;
  const fullScaleAngle = -0.70;
  if (isReversed && readingAbs > 0.005) {
    const revRatio = Math.min(1, readingAbs / (maxRange * 0.25));
    return zeroAngle + revRatio * 0.22; // Lệch trái vạch 0
  }
  const ratio = Math.max(0, Math.min(1.06, readingAbs / Math.max(0.001, maxRange)));
  return zeroAngle + ratio * (fullScaleAngle - zeroAngle);
}

/**
 * Đợt 3.10 — Giải thích "sai ở đâu — vì sao — sửa thế nào" cho từng trường
 * hợp mạch điện, suy ra từ chính mạch học sinh đã lắp (không hard-code theo bài).
 */
export function buildCircuitDiagnostic(
  caseId: CircuitDiagnosticCaseId,
  result: {
    totalCurrentA: number;
    bulbVoltageV: number;
    bulbPowerW: number;
    sourceVoltageV: number;
    ammeterReadingA: number;
    ammeterRangeMaxA: number;
    voltmeterReadingV: number;
  },
  blownFuseWired: boolean,
  burnedBulbWired: boolean,
  allBatteriesDead: boolean,
): DcCircuitDiagnostic {
  switch (caseId) {
    case 1:
      if (blownFuseWired) {
        return {
          whereVi: 'Cầu chì 1 A trong mạch đã đứt.',
          whyVi:
            'Dòng điện qua cầu chì đã vượt quá 1 A (thường do đoản mạch hoặc ampe kế mắc song song với nguồn/đèn). Dây chì nóng chảy và đứt, mạch trở thành mạch hở nên I = 0 A.',
          fixVi: 'Bấm "Thay cầu chì mới", rồi kiểm tra lại sơ đồ trước khi đóng công tắc: không nối tắt 2 cực nguồn, ampe kế phải mắc nối tiếp.',
        };
      }
      if (burnedBulbWired) {
        return {
          whereVi: 'Bóng đèn trong mạch đã cháy đứt dây tóc.',
          whyVi:
            'Công suất qua đèn vượt quá định mức (P > 0,55 W, khoảng 2 lần công suất định mức 0,27 W). Dây tóc nóng trắng rồi đứt, mạch trở thành mạch hở nên I = 0 A.',
          fixVi: 'Bấm "Thay bóng đèn mới". Để đèn không cháy lại: chỉ dùng 1 pin, hoặc tăng điện trở biến trở để hạn chế dòng điện qua đèn.',
        };
      }
      if (allBatteriesDead) {
        return {
          whereVi: 'Pin trong khay đã hết điện.',
          whyVi:
            'Pin đã yếu dần sau thời gian dài sử dụng hoặc sau khi bị đoản mạch: sức điện động còn gần bằng 0 V nên không đẩy được dòng điện qua mạch.',
          fixVi: 'Bấm "Thay pin mới" để lắp pin mới vào khay, rồi đóng công tắc để kiểm tra lại.',
        };
      }
      return {
        whereVi: 'Mạch chưa khép kín từ cực dương (+) về cực âm (−) của nguồn.',
        whyVi:
          'Dòng điện chỉ chạy khi có một vòng kín liên tục: pin → dây → thiết bị → dây → pin. Thiếu một đoạn dây, cầu dao đang mở, hoặc một thiết bị chưa được nối vào đều làm I = 0 A.',
        fixVi: 'Kiểm tra từng đầu dây: kéo đầu dây rời tới cọc cần cắm; nhớ đóng cầu dao K; kiểm tra 2 khay pin đã nối cầu BAT1_NEG – BAT2_POS khi dùng 2 pin.',
      };
    case 2:
      return {
        whereVi: 'Vôn kế đang mắc nối tiếp trong mạch chính.',
        whyVi: `Vôn kế có điện trở trong rất lớn (10.000 Ω) nên nó chặn gần hết dòng điện: I chỉ còn khoảng ${Math.abs(result.totalCurrentA).toFixed(4)} A, bóng đèn không đủ dòng để sáng, trong khi vôn kế chỉ gần bằng điện áp nguồn (${Math.abs(result.voltmeterReadingV).toFixed(2)} V).`,
        fixVi: 'Tháo dây vôn kế khỏi mạch chính. Mắc vôn kế SONG SONG với bóng đèn: một đầu vào cọc BULB_POS, một đầu vào cọc BULB_NEG — khi đó vôn kế đo đúng hiệu điện thế qua đèn.',
      };
    case 3:
      return {
        whereVi: 'Đoản mạch: hai cực nguồn bị nối tắt (hoặc ampe kế mắc song song với nguồn/đèn).',
        whyVi: `Điện trở toàn mạch gần bằng 0 Ω nên theo định luật Ohm, dòng điện vọt lên rất lớn (I ≈ ${result.totalCurrentA.toFixed(1)} A). Dây dẫn và pin nóng lên nhanh, có thể gây bỏng hoặc cháy. Bóng đèn không sáng vì dòng điện đi tắt qua dây nối tắt.`,
        fixVi: 'Tháo ngay dây nối tắt 2 cực nguồn. Nếu ampe kế đang mắc song song, rút dây ra và mắc ampe kế NỐI TIẾP vào mạch chính. Chỉ đóng công tắc khi đã kiểm tra lại toàn bộ sơ đồ.',
      };
    case 4:
      return {
        whereVi: 'Kim đồng hồ quay ngược, đập vào chốt 0.',
        whyVi:
          'Cọc (+) của đồng hồ đang nối về phía cực âm của nguồn (hoặc ngược lại): dòng điện (ampe kế) hoặc hiệu điện thế (vôn kế) đi vào đồng hồ theo chiều ngược, nên kim lệch sang trái vạch 0.',
        fixVi: 'Đổi 2 đầu dây ở đồng hồ: cọc đỏ (+) về phía cực dương nguồn, cọc đen (−) về phía cực âm nguồn. Với ampe kế, cọc AM_NEG về phía âm, cọc 0,6A/3A về phía dương.',
      };
    case 5:
      return {
        whereVi: 'Kim vọt quá thang đo hoặc cắm sai cọc thang đo.',
        whyVi:
          result.ammeterRangeMaxA === 0.6 && Math.abs(result.ammeterReadingA) > 0.6
            ? `Dòng điện thực tế ${Math.abs(result.ammeterReadingA).toFixed(2)} A lớn hơn thang đo 0,6 A đang chọn, kim vọt kịch khung phải và có thể làm hỏng đồng hồ.`
            : 'Đồng hồ chỉ đo đúng khi dùng 1 cọc âm (−) và 1 cọc dương (+). Cắm cả 2 dây vào 2 cọc dương mà bỏ trống cọc âm thì đồng hồ không tạo thành mạch đo.',
        fixVi: 'Chọn thang đo lớn hơn: chuyển dây ampe kế sang cọc 3 A (hoặc vôn kế sang cọc 12 V). Luôn cắm đủ 1 cọc âm (−) và 1 cọc dương (+) trên đồng hồ.',
      };
    case 6:
    default:
      return {
        whereVi: 'Mạch kín hoạt động đúng.',
        whyVi: `Dòng điện chạy theo định luật Ohm và Kirchhoff: U_nguồn = ${result.sourceVoltageV.toFixed(2)} V, I = ${result.totalCurrentA.toFixed(2)} A, U_đèn = ${result.bulbVoltageV.toFixed(2)} V, P_đèn = ${result.bulbPowerW.toFixed(2)} W. Độ sáng của đèn tỉ lệ với công suất thật qua dây tóc.`,
        fixVi: 'Thử thay đổi biến trở để xem độ sáng và số chỉ ampe kế thay đổi; thử mắc thêm 1 bóng đèn nối tiếp (sáng yếu hơn) hoặc song song (dòng tổng tăng).',
      };
  }
}

interface DisjointSet {
  parent: Map<string, string>;
  find: (x: string) => string;
  union: (a: string, b: string) => void;
}

function createDisjointSet(): DisjointSet {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    if (!parent.has(x)) {
      parent.set(x, x);
      return x;
    }
    const p = parent.get(x)!;
    if (p !== x) {
      const root = find(p);
      parent.set(x, root);
      return root;
    }
    return x;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(ra, rb);
    }
  };
  return { parent, find, union };
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  if (n === 0) return [];
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        maxRow = row;
      }
    }
    if (maxVal < 1e-12) {
      return null;
    }
    if (maxRow !== col) {
      const tmp = M[col];
      M[col] = M[maxRow];
      M[maxRow] = tmp;
    }
    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }
    for (let row = 0; row < n; row++) {
      if (row !== col) {
        const factor = M[row][col];
        if (Math.abs(factor) > 1e-15) {
          for (let j = col; j <= n; j++) {
            M[row][j] -= factor * M[col][j];
          }
        }
      }
    }
  }

  return M.map((row) => row[n]);
}

interface ResistiveElement {
  id: string;
  instanceId: string;
  kind: 'battery_tray_1' | 'battery_tray_2' | 'bulb' | 'rheostat' | 'ammeter' | 'voltmeter' | 'fuse';
  nodePos: string; // Cực chuẩn Dương (+) hoặc đầu vào
  nodeNeg: string; // Cực chuẩn Âm (-) hoặc đầu ra
  resistanceOhm: number;
  emfVolts: number; // > 0 cho khay pin
  rangeMax?: number;
}

export function solveDcCircuitGraph(
  instances: SceneEquipmentInstance[],
  wires: CircuitWireConnection[],
  archetypeLookup: (instance: SceneEquipmentInstance) => string | undefined,
): DcCircuitSolverResult {
  const deviceStates: Record<string, DcCircuitDeviceCalculatedState> = {};

  // Khởi tạo trạng thái mặc định cho tất cả thiết bị điện trên bàn
  for (const inst of instances) {
    const arch = archetypeLookup(inst) ?? '';
    const sliderRatio =
      typeof inst.instanceState.sliderRatio === 'number' ? inst.instanceState.sliderRatio : 0.4;
    deviceStates[inst.instanceId] = {
      instanceId: inst.instanceId,
      archetype: arch,
      ammeterReadingA: 0,
      ammeterRangeMaxA: 0.6,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, 0.6, false),
      voltmeterReadingV: 0,
      voltmeterRangeMaxV: 6.0,
      voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      bulbBurned: Boolean(inst.instanceState.bulbBurned),
      bulbWillBurn: false,
      bulbOverheated: false,
      rheostatEffectiveOhm: Number((sliderRatio * R_RHEOSTAT_MAX_OHM).toFixed(2)),
      fuseCurrentA: 0,
      fuseBlown: Boolean(inst.instanceState.fuseBlown),
      fuseWouldBlow: false,
      batteryChargeScale: Math.max(
        0,
        Math.min(1, typeof inst.instanceState.batteryCharge === 'number' ? inst.instanceState.batteryCharge : 1),
      ),
    };
  }

  // Đợt 3.10 — Cờ tổng hợp cho finish(): cầu chì đứt / đèn cháy đang cắm trong
  // mạch, pin đã hết. Khai báo ở đầu hàm (trước mọi return sớm) để finish()
  // dùng được trong mọi nhánh, kể cả các return sớm trước vòng tạo element.
  let blownFuseWired = false;
  let burnedBulbWired = false;
  let allBatteriesDead = false;
  const fuseBlownIds: string[] = [];
  const bulbBurnedIds: string[] = [];

  type PartialResult = Omit<
    DcCircuitSolverResult,
    'diagnostic' | 'wireCurrentA' | 'terminalVoltageV' | 'fuseBlownInstanceIds' | 'bulbBurnedInstanceIds' | 'fuseCurrentA'
  >;

  /**
   * Đợt 3.10 — Hoàn thiện kết quả: điền diagnostic "sai ở đâu — vì sao —
   * sửa thế nào", các map dòng qua dây / điện thế cọc, danh sách cầu chì đứt
   * và đèn cháy. Khi mạch hở do cầu chì đứt hoặc đèn cháy, ghi đè tiêu đề và
   * thông báo cảnh báo để học sinh biết đúng nguyên nhân.
   */
  const finish = (
    partial: PartialResult,
    extra?: { wireCurrentA?: Record<string, number>; terminalVoltageV?: Record<string, number>; fuseCurrentA?: number },
  ): DcCircuitSolverResult => {
    // Đợt 3.10 — Cầu chì đứt / đèn cháy là nguyên nhân GỐC của mạch hở: kể
    // cả khi vôn kế song song với đèn cháy khiến bộ giải nhận diện TH2
    // (vôn kế đang gánh dòng chính qua chỗ đèn hở), vẫn báo đúng nguyên
    // nhân là đèn cháy / cầu chì đứt và xếp về TH1 (mạch hở).
    let effective = partial;
    if (
      (blownFuseWired || burnedBulbWired) &&
      (partial.caseId === 1 || partial.caseId === 2)
    ) {
      effective = {
        ...partial,
        caseId: 1,
        isCircuitClosed: false,
        totalCurrentA: 0,
        bulbCurrentA: 0,
        bulbVoltageV: 0,
        bulbPowerW: 0,
        ammeterReadingA: 0,
      };
    }
    let warningTitleVi = effective.warningTitleVi;
    let warningMessageVi = effective.warningMessageVi;
    if (effective.caseId === 1 && (blownFuseWired || burnedBulbWired)) {
      if (blownFuseWired && burnedBulbWired) {
        warningTitleVi = 'Trường hợp 1: Cầu chì đã đứt và bóng đèn đã cháy — mạch hở';
        warningMessageVi =
          'Cầu chì đã đứt (do dòng điện vượt quá 1 A) và bóng đèn đã cháy. Mạch đang hở nên không có dòng điện. Hãy thay cầu chì mới và thay bóng đèn mới rồi lắp lại mạch.';
      } else if (blownFuseWired) {
        warningTitleVi = 'Trường hợp 1: Cầu chì đã đứt — mạch hở';
        warningMessageVi =
          'Cầu chì đã đứt vì dòng điện qua nó vượt quá 1 A (đoản mạch hoặc ampe kế mắc song song). Mạch đang hở nên không có dòng điện. Hãy bấm "Thay cầu chì mới" rồi lắp lại mạch.';
      } else {
        warningTitleVi = 'Trường hợp 1: Bóng đèn đã cháy — mạch hở';
        warningMessageVi =
          'Bóng đèn đã cháy (dây tóc nóng trắng rồi đứt vì công suất vượt quá định mức). Mạch đang hở nên không có dòng điện. Hãy bấm "Thay bóng đèn mới" rồi lắp lại mạch.';
      }
    } else if (effective.caseId === 1 && allBatteriesDead) {
      warningTitleVi = 'Trường hợp 1: Pin đã hết điện';
      warningMessageVi =
        'Pin đã yếu hẳn sau thời gian dài sử dụng hoặc đoản mạch (sức điện động gần bằng 0 V). Hãy bấm "Thay pin mới" để lắp pin mới vào khay.';
    }

    const diagnostic = buildCircuitDiagnostic(
      effective.caseId,
      effective,
      blownFuseWired,
      burnedBulbWired,
      allBatteriesDead,
    );
    return {
      ...effective,
      warningTitleVi,
      warningMessageVi,
      diagnostic,
      wireCurrentA: extra?.wireCurrentA ?? {},
      terminalVoltageV: extra?.terminalVoltageV ?? {},
      fuseBlownInstanceIds: [...fuseBlownIds],
      bulbBurnedInstanceIds: [...bulbBurnedIds],
      fuseCurrentA: extra?.fuseCurrentA ?? 0,
    };
  };

  if (wires.length === 0) {
    return finish({
      caseId: 1,
      statusSeverity: 'open',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: 0,
      totalCurrentA: 0,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm: 8.0,
      ammeterReadingA: 0,
      ammeterRangeMaxA: 0.6,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, 0.6, false),
      voltmeterReadingV: 0,
      voltmeterRangeMaxV: 6.0,
      voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
      warningTitleVi: 'Trường hợp 1: Mạch hở (Chưa nối dây)',
      warningMessageVi:
        'Mạch điện đang hở (I = 0A). Hãy nhấp vào các cọc cắm trên thiết bị để nối dây bắp chuối tạo thành mạch kín.',
      deviceStates,
    });
  }

  // Đếm số dây cắm vào từng cọc (terminalKey = `${instanceId}:${terminalId}`)
  const terminalWireCount = new Map<string, number>();
  const dsu = createDisjointSet();

  const makeKey = (instanceId: string, terminalId: CircuitTerminalId) =>
    `${instanceId}:${terminalId}`;

  for (const w of wires) {
    // Đợt 3.10 — Dây có đầu rời (chưa cắm) không nối gì trong đồ thị mạch: bỏ qua.
    if (
      !w.fromInstanceId ||
      !w.fromTerminalId ||
      !w.toInstanceId ||
      !w.toTerminalId
    ) {
      continue;
    }
    const kA = makeKey(w.fromInstanceId, w.fromTerminalId);
    const kB = makeKey(w.toInstanceId, w.toTerminalId);
    terminalWireCount.set(kA, (terminalWireCount.get(kA) ?? 0) + 1);
    terminalWireCount.set(kB, (terminalWireCount.get(kB) ?? 0) + 1);
    dsu.union(kA, kB);
  }

  const hasWireAt = (instanceId: string, terminalId: CircuitTerminalId) =>
    (terminalWireCount.get(makeKey(instanceId, terminalId)) ?? 0) > 0;

  // Kiểm tra Cầu dao K: nếu đóng (switchClosed === true) thì nối liền SW_RED và SW_GREEN
  let anySwitchOpenInWiredCircuit = false;
  let anySwitchBypassed = false;

  for (const inst of instances) {
    const arch = archetypeLookup(inst);
    if (arch === 'dc-knife-switch') {
      const redCount = terminalWireCount.get(makeKey(inst.instanceId, 'SW_RED')) ?? 0;
      const greenCount = terminalWireCount.get(makeKey(inst.instanceId, 'SW_GREEN')) ?? 0;
      const isClosed = Boolean(inst.instanceState.switchClosed);
      if ((redCount >= 2 && greenCount === 0) || (greenCount >= 2 && redCount === 0)) {
        anySwitchBypassed = true;
      }
      if (isClosed) {
        dsu.union(makeKey(inst.instanceId, 'SW_RED'), makeKey(inst.instanceId, 'SW_GREEN'));
      } else if (redCount > 0 && greenCount > 0) {
        anySwitchOpenInWiredCircuit = true;
      }
    }
  }

  // Kiểm tra lỗi cắm sai cọc thang đo trên Ampe kế / Vôn kế (Trường hợp 5a: cắm vào cả 2 cọc dương đỏ mà bỏ trống cọc âm '-')
  let wrongDualPositiveMeterError: string | null = null;
  // Kiểm tra lỗi Bóng đèn cắm 2 dây vào cùng 1 cọc mà bỏ trống cọc kia
  let bulbSingleTerminalBypassWarning: string | null = null;

  const elements: ResistiveElement[] = [];
  let totalConfiguredBatteryEmf = 0;
  let anyBatteryTrayEmptyOrMissingBridge = false;
  let unbridgedDualTrayWarning = false;

  for (const inst of instances) {
    const arch = archetypeLookup(inst);
    if (!arch) continue;

    if (arch === 'dc-battery-holder') {
      const slot1Inserted = inst.instanceState.slot1Inserted !== false; // mặc định có pin nếu đặt sẵn, hoặc theo state
      const slot2Inserted = inst.instanceState.slot2Inserted !== false;
      const slot1Rev = Boolean(inst.instanceState.slot1Reversed);
      const slot2Rev = Boolean(inst.instanceState.slot2Reversed);
      // Đợt 3.10 — Pin yếu dần theo thời gian dùng / đoản mạch: sức điện
      // động còn lại = 1,5 V × batteryCharge (1 = pin mới, 0 = pin hết).
      const chargeScale = Math.max(
        0,
        Math.min(1, typeof inst.instanceState.batteryCharge === 'number' ? inst.instanceState.batteryCharge : 1),
      );

      const tray1Wired =
        hasWireAt(inst.instanceId, 'BAT1_POS') || hasWireAt(inst.instanceId, 'BAT1_NEG');
      const tray2Wired =
        hasWireAt(inst.instanceId, 'BAT2_POS') || hasWireAt(inst.instanceId, 'BAT2_NEG');

      // Kiểm tra cầu nối giữa 2 khay: BAT1_NEG có nối với BAT2_POS (hoặc kết nối giữa khay 1 và khay 2) không?
      const k1Pos = makeKey(inst.instanceId, 'BAT1_POS');
      const k1Neg = makeKey(inst.instanceId, 'BAT1_NEG');
      const k2Neg = makeKey(inst.instanceId, 'BAT2_NEG');
      const k2Pos = makeKey(inst.instanceId, 'BAT2_POS');

      if (slot1Inserted) {
        const emf1 = (slot1Rev ? -1.5 : 1.5) * chargeScale;
        totalConfiguredBatteryEmf += Math.abs(emf1);
        elements.push({
          id: `${inst.instanceId}_tray1`,
          instanceId: inst.instanceId,
          kind: 'battery_tray_1',
          nodePos: dsu.find(k1Pos),
          nodeNeg: dsu.find(k1Neg),
          resistanceOhm: R_BATTERY_CELL_INTERNAL_OHM,
          emfVolts: emf1,
        });
      } else if (tray1Wired) {
        anyBatteryTrayEmptyOrMissingBridge = true;
      }

      if (slot2Inserted) {
        const emf2 = (slot2Rev ? -1.5 : 1.5) * chargeScale;
        totalConfiguredBatteryEmf += Math.abs(emf2);
        elements.push({
          id: `${inst.instanceId}_tray2`,
          instanceId: inst.instanceId,
          kind: 'battery_tray_2',
          nodePos: dsu.find(k2Pos),
          nodeNeg: dsu.find(k2Neg),
          resistanceOhm: R_BATTERY_CELL_INTERNAL_OHM,
          emfVolts: emf2,
        });
      } else if (tray2Wired) {
        anyBatteryTrayEmptyOrMissingBridge = true;
      }

      // Kiểm tra nếu người dùng cắm dây mạch ngoài vào cả 2 khay nhưng chưa nối cầu giữa 2 khay (BAT1_NEG sang BAT2_POS)
      if (tray1Wired && tray2Wired) {
        const bridgeConnected =
          dsu.find(k1Neg) === dsu.find(k2Pos) || dsu.find(k1Pos) === dsu.find(k2Neg);
        if (!bridgeConnected) {
          unbridgedDualTrayWarning = true;
        }
      }
    } else if (arch === 'dc-light-bulb-126') {
      const negCount = terminalWireCount.get(makeKey(inst.instanceId, 'BULB_NEG')) ?? 0;
      const posCount = terminalWireCount.get(makeKey(inst.instanceId, 'BULB_POS')) ?? 0;
      if ((negCount >= 2 && posCount === 0) || (posCount >= 2 && negCount === 0)) {
        bulbSingleTerminalBypassWarning =
          'SAI: Cắm cả 2 dây vào cùng 1 cọc của bóng đèn làm dòng điện đi tắt, bóng đèn không sáng!';
      }
      // Đợt 3.10 — Bóng đã cháy = dây tóc đứt = mạch hở tại đèn (không tạo
      // element). Ghi nhận để finish() đổi cảnh báo thành "thay đèn mới".
      if (inst.instanceState.bulbBurned && (negCount > 0 || posCount > 0)) {
        burnedBulbWired = true;
        bulbBurnedIds.push(inst.instanceId);
      } else if (negCount > 0 && posCount > 0) {
        elements.push({
          id: `${inst.instanceId}_bulb`,
          instanceId: inst.instanceId,
          kind: 'bulb',
          nodePos: dsu.find(makeKey(inst.instanceId, 'BULB_POS')),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'BULB_NEG')),
          resistanceOhm: R_BULB_OHM,
          emfVolts: 0,
        });
      }
    } else if (arch === 'dc-fuse-1a') {
      // Đợt 3.10 — Cầu chì 1 A: điện trở rất nhỏ (0,02 Ω). Cầu chì đã đứt =
      // mạch hở tại cầu chì (không tạo element).
      const inCount = terminalWireCount.get(makeKey(inst.instanceId, 'FUSE_IN')) ?? 0;
      const outCount = terminalWireCount.get(makeKey(inst.instanceId, 'FUSE_OUT')) ?? 0;
      if (inst.instanceState.fuseBlown && (inCount > 0 || outCount > 0)) {
        blownFuseWired = true;
        fuseBlownIds.push(inst.instanceId);
      } else if (inCount > 0 && outCount > 0) {
        elements.push({
          id: `${inst.instanceId}_fuse`,
          instanceId: inst.instanceId,
          kind: 'fuse',
          nodePos: dsu.find(makeKey(inst.instanceId, 'FUSE_IN')),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'FUSE_OUT')),
          resistanceOhm: R_FUSE_OHM,
          emfVolts: 0,
        });
      }
    } else if (arch === 'dc-rheostat-20') {
      const hasIn = hasWireAt(inst.instanceId, 'RHEO_IN');
      const hasEnd = hasWireAt(inst.instanceId, 'RHEO_COIL_END');
      const hasWiper = hasWireAt(inst.instanceId, 'RHEO_WIPER');
      const sliderRatio = Math.max(
        0.02,
        Math.min(
          1,
          typeof inst.instanceState.sliderRatio === 'number' ? inst.instanceState.sliderRatio : 0.4,
        ),
      );

      if (hasIn && hasWiper) {
        const rEff = Math.max(0.4, sliderRatio * R_RHEOSTAT_MAX_OHM);
        deviceStates[inst.instanceId].rheostatEffectiveOhm = Number(rEff.toFixed(2));
        elements.push({
          id: `${inst.instanceId}_rheo`,
          instanceId: inst.instanceId,
          kind: 'rheostat',
          nodePos: dsu.find(makeKey(inst.instanceId, 'RHEO_IN')),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'RHEO_WIPER')),
          resistanceOhm: rEff,
          emfVolts: 0,
        });
      } else if (hasIn && hasEnd) {
        // Nối qua RHEO_IN và RHEO_COIL_END: Điện trở cố định 20Ω (kéo con chạy không tác dụng)
        deviceStates[inst.instanceId].rheostatEffectiveOhm = R_RHEOSTAT_MAX_OHM;
        elements.push({
          id: `${inst.instanceId}_rheo`,
          instanceId: inst.instanceId,
          kind: 'rheostat',
          nodePos: dsu.find(makeKey(inst.instanceId, 'RHEO_IN')),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'RHEO_COIL_END')),
          resistanceOhm: R_RHEOSTAT_MAX_OHM,
          emfVolts: 0,
        });
      } else if (hasEnd && hasWiper) {
        const rEff = Math.max(0.4, (1 - sliderRatio) * R_RHEOSTAT_MAX_OHM);
        deviceStates[inst.instanceId].rheostatEffectiveOhm = Number(rEff.toFixed(2));
        elements.push({
          id: `${inst.instanceId}_rheo`,
          instanceId: inst.instanceId,
          kind: 'rheostat',
          nodePos: dsu.find(makeKey(inst.instanceId, 'RHEO_COIL_END')),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'RHEO_WIPER')),
          resistanceOhm: rEff,
          emfVolts: 0,
        });
      }
    } else if (arch === 'dc-ammeter') {
      const hasNeg = hasWireAt(inst.instanceId, 'AM_NEG');
      const has06 = hasWireAt(inst.instanceId, 'AM_06A');
      const has3 = hasWireAt(inst.instanceId, 'AM_3A');

      if (!hasNeg && has06 && has3) {
        wrongDualPositiveMeterError =
          'SAI: Phải sử dụng 1 cọc âm (-) và 1 cọc dương (+)! Bạn đang cắm cả 2 dây vào 2 cọc dương (0.6A và 3A) của Ampe kế mà bỏ trống cọc âm (-).';
      } else if (hasNeg && (has06 || has3)) {
        const activePosTerm: CircuitTerminalId = has3 ? 'AM_3A' : 'AM_06A';
        const rangeMax = has3 ? 3.0 : 0.6;
        deviceStates[inst.instanceId].ammeterRangeMaxA = rangeMax;
        elements.push({
          id: `${inst.instanceId}_ammeter`,
          instanceId: inst.instanceId,
          kind: 'ammeter',
          nodePos: dsu.find(makeKey(inst.instanceId, activePosTerm)),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'AM_NEG')),
          resistanceOhm: R_AMMETER_OHM,
          emfVolts: 0,
          rangeMax,
        });
      }
    } else if (arch === 'dc-voltmeter') {
      const hasNeg = hasWireAt(inst.instanceId, 'VM_NEG');
      const has6 = hasWireAt(inst.instanceId, 'VM_6V');
      const has12 = hasWireAt(inst.instanceId, 'VM_12V');

      if (!hasNeg && has6 && has12) {
        wrongDualPositiveMeterError =
          'SAI: Phải sử dụng 1 cọc âm (-) và 1 cọc dương (+)! Bạn đang cắm cả 2 dây vào 2 cọc dương (6V và 12V) của Vôn kế mà bỏ trống cọc âm (-).';
      } else if (hasNeg && (has6 || has12)) {
        const activePosTerm: CircuitTerminalId = has12 ? 'VM_12V' : 'VM_6V';
        const rangeMax = has12 ? 12.0 : 6.0;
        deviceStates[inst.instanceId].voltmeterRangeMaxV = rangeMax;
        elements.push({
          id: `${inst.instanceId}_voltmeter`,
          instanceId: inst.instanceId,
          kind: 'voltmeter',
          nodePos: dsu.find(makeKey(inst.instanceId, activePosTerm)),
          nodeNeg: dsu.find(makeKey(inst.instanceId, 'VM_NEG')),
          resistanceOhm: R_VOLTMETER_OHM,
          emfVolts: 0,
          rangeMax,
        });
      }
    }
  }

  // Trường hợp 5a: Cắm vào 2 cọc đỏ bỏ trống cọc âm (-)
  if (wrongDualPositiveMeterError) {
    return finish({
      caseId: 5,
      statusSeverity: 'warning',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: totalConfiguredBatteryEmf,
      totalCurrentA: 0,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm: 8.0,
      ammeterReadingA: 0,
      ammeterRangeMaxA: 0.6,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, 0.6, false),
      voltmeterReadingV: 0,
      voltmeterRangeMaxV: 6.0,
      voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
      warningTitleVi: 'Trường hợp 5: Cắm sai cọc thang đo',
      warningMessageVi: 'SAI: Phải sử dụng 1 cọc âm (-) và 1 cọc dương (+)!',
      deviceStates,
    });
  }

  // Tìm các nguồn pin đang tham gia vào mạch
  const batteryElements = elements.filter(
    (e) => e.kind === 'battery_tray_1' || e.kind === 'battery_tray_2',
  );

  // Đợt 3.10 — Pin đã hết (sức điện động ≈ 0 V ở mọi khay đang tham gia).
  allBatteriesDead =
    batteryElements.length > 0 && batteryElements.every((e) => Math.abs(e.emfVolts) < 0.05);

  if (batteryElements.length === 0 || anyBatteryTrayEmptyOrMissingBridge) {
    return finish({
      caseId: 1,
      statusSeverity: 'open',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: 0,
      totalCurrentA: 0,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm: 8.0,
      ammeterReadingA: 0,
      ammeterRangeMaxA: 0.6,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, 0.6, false),
      voltmeterReadingV: 0,
      voltmeterRangeMaxV: 6.0,
      voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
      warningTitleVi: 'Trường hợp 1: Chưa lắp pin vào khay nguồn',
      warningMessageVi:
        'Khay pin đang trống hoặc chưa lắp đúng chiều. Hãy lắp Viên Pin đại 1.5V vào SLOT_1 / SLOT_2 trên Giá đỡ pin.',
      deviceStates,
    });
  }

  if (unbridgedDualTrayWarning) {
    return finish({
      caseId: 1,
      statusSeverity: 'warning',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: 0,
      totalCurrentA: 0,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm: 8.0,
      ammeterReadingA: 0,
      ammeterRangeMaxA: 0.6,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, 0.6, false),
      voltmeterReadingV: 0,
      voltmeterRangeMaxV: 6.0,
      voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
      warningTitleVi: 'Trường hợp 1: Mạch hở (Chưa nối cầu giữa 2 khay pin)',
      warningMessageVi:
        'Muốn lấy nguồn 3.0V từ 2 khay pin, bạn bắt buộc phải nối 1 dây cầu từ BAT1_NEG sang BAT2_POS và lấy nguồn ra ở BAT1_POS (+) và BAT2_NEG (-). Hiện tại mạch đang hở (U = 0V)!',
      deviceStates,
    });
  }

  // Kiểm tra trường hợp nối tắt trực tiếp 2 cực của cùng 1 khay pin bằng dây dẫn (nodePos === nodeNeg)
  for (const bat of batteryElements) {
    if (bat.nodePos === bat.nodeNeg) {
      // Đoản mạch trực tiếp hai cực nguồn!
      return finish({
        caseId: 3,
        statusSeverity: 'danger',
        isCircuitClosed: true,
        isShortCircuit: true,
        sourceVoltageV: Math.abs(bat.emfVolts),
        totalCurrentA: Math.min(6.5, Math.abs(bat.emfVolts) / R_BATTERY_CELL_INTERNAL_OHM),
        equivalentResistanceOhm: 0.05,
        bulbCurrentA: 0,
        bulbVoltageV: 0,
        bulbPowerW: 0,
        rheostatEffectiveOhm: 8.0,
        ammeterReadingA: Math.min(6.5, Math.abs(bat.emfVolts) / R_BATTERY_CELL_INTERNAL_OHM),
        ammeterRangeMaxA: 0.6,
        ammeterNeedleAngleRad: computeMeterNeedleAngle(6.0, 0.6, false),
        voltmeterReadingV: 0,
        voltmeterRangeMaxV: 6.0,
        voltmeterNeedleAngleRad: computeMeterNeedleAngle(0, 6.0, false),
        warningTitleVi: 'Trường hợp 3: ĐOẢN MẠCH (CHẬP MẠCH NGUỒN)',
        warningMessageVi:
          'NGUY HIỂM: Đoản mạch (Chập mạch) do mắc Ampe kế song song hoặc nối tắt hai cực nguồn!',
        deviceStates,
      });
    }
  }

  // Giải mạng điện bằng Phương pháp Thế nút (Nodal Analysis) trên từng thành phần liên thông có chứa nguồn pin
  // Xây dựng danh sách kề để tìm thành phần liên thông chứa pin
  const adj = new Map<string, Set<string>>();
  for (const el of elements) {
    if (el.nodePos === el.nodeNeg) continue;
    if (!adj.has(el.nodePos)) adj.set(el.nodePos, new Set());
    if (!adj.has(el.nodeNeg)) adj.set(el.nodeNeg, new Set());
    adj.get(el.nodePos)!.add(el.nodeNeg);
    adj.get(el.nodeNeg)!.add(el.nodePos);
  }

  const nodePotentials = new Map<string, number>();
  const visitedNodes = new Set<string>();

  for (const bat of batteryElements) {
    const groundNode = bat.nodeNeg;
    if (visitedNodes.has(groundNode)) continue;

    // BFS lấy tập các nút trong cùng thành phần liên thông
    const compNodes: string[] = [];
    const queue: string[] = [groundNode];
    visitedNodes.add(groundNode);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      compNodes.push(curr);
      const neighbors = adj.get(curr);
      if (neighbors) {
        for (const nxt of neighbors) {
          if (!visitedNodes.has(nxt)) {
            visitedNodes.add(nxt);
            queue.push(nxt);
          }
        }
      }
    }

    nodePotentials.set(groundNode, 0);
    const unknownNodes = compNodes.filter((n) => n !== groundNode);
    if (unknownNodes.length === 0) continue;

    const nodeIndex = new Map<string, number>();
    unknownNodes.forEach((n, idx) => nodeIndex.set(n, idx));

    const N = unknownNodes.length;
    const G = Array.from({ length: N }, () => Array(N).fill(0));
    const Ivec = Array(N).fill(0);

    const compSet = new Set(compNodes);
    for (const el of elements) {
      if (el.nodePos === el.nodeNeg) continue;
      if (!compSet.has(el.nodePos) || !compSet.has(el.nodeNeg)) continue;

      const g = 1.0 / Math.max(1e-4, el.resistanceOhm);
      const iIdx = nodeIndex.get(el.nodePos);
      const jIdx = nodeIndex.get(el.nodeNeg);

      if (iIdx !== undefined) {
        G[iIdx][iIdx] += g;
        if (jIdx !== undefined) {
          G[iIdx][jIdx] -= g;
        }
      }
      if (jIdx !== undefined) {
        G[jIdx][jIdx] += g;
        if (iIdx !== undefined) {
          G[jIdx][iIdx] -= g;
        }
      }

      // Nguồn sức điện động Norton tương đương: dòng I_norton = E * g bơm vào nodePos và hút ra từ nodeNeg
      if (Math.abs(el.emfVolts) > 1e-6) {
        const iNorton = el.emfVolts * g;
        if (iIdx !== undefined) Ivec[iIdx] += iNorton;
        if (jIdx !== undefined) Ivec[jIdx] -= iNorton;
      }
    }

    const solvedV = solveLinearSystem(G, Ivec);
    if (solvedV) {
      unknownNodes.forEach((n, idx) => {
        nodePotentials.set(n, solvedV[idx]);
      });
    }
  }

  // Tính dòng điện và hiệu điện thế trên từng phần tử
  let totalSourceCurrentA = 0;
  let activeSourceVoltageV = 0;
  let bulbCurrentA = 0;
  let bulbVoltageV = 0;
  let bulbPowerW = 0;
  let rheostatEffectiveOhm = 8.0;

  let ammeterReadingA = 0;
  let ammeterRangeMaxA = 0.6;
  let ammeterNeedleAngleRad = computeMeterNeedleAngle(0, 0.6, false);
  let ammeterReversed = false;
  let ammeterOverRange = false;

  let voltmeterReadingV = 0;
  let voltmeterRangeMaxV = 6.0;
  let voltmeterNeedleAngleRad = computeMeterNeedleAngle(0, 6.0, false);
  let voltmeterReversed = false;
  let voltmeterCarryingMainCurrent = false;

  // Đợt 3.10 — Dòng qua từng phần tử (để ước lượng dòng qua dây nối) và dòng
  // lớn nhất qua cầu chì.
  const elementCurrentsById = new Map<string, { currentA: number; voltageV: number }>();
  let maxFuseCurrentA = 0;

  for (const el of elements) {
    const vPos = nodePotentials.get(el.nodePos) ?? 0;
    const vNeg = nodePotentials.get(el.nodeNeg) ?? 0;
    const vDiff = vPos - vNeg; // Điện thế tại cực Dương/Đỏ trừ cực Âm/Đen

    if (el.kind === 'battery_tray_1' || el.kind === 'battery_tray_2') {
      // Dòng phóng ra từ cực Dương của pin: I = (E - (V_pos - V_neg)) / r
      const iBat = (el.emfVolts - vDiff) / el.resistanceOhm;
      elementCurrentsById.set(el.id, { currentA: Math.abs(iBat), voltageV: Math.abs(vDiff) });
      if (Math.abs(iBat) > 1e-5) {
        totalSourceCurrentA = Math.max(totalSourceCurrentA, Math.abs(iBat));
        activeSourceVoltageV += Math.abs(el.emfVolts);
      } else if (activeSourceVoltageV < Math.abs(el.emfVolts)) {
        activeSourceVoltageV = Math.abs(el.emfVolts);
      }
    } else if (el.kind === 'bulb') {
      const iBulb = Math.abs(vDiff) / el.resistanceOhm;
      const pBulb = iBulb * iBulb * el.resistanceOhm;
      bulbCurrentA = iBulb;
      bulbVoltageV = Math.abs(vDiff);
      bulbPowerW = pBulb;
      elementCurrentsById.set(el.id, { currentA: iBulb, voltageV: Math.abs(vDiff) });
      if (deviceStates[el.instanceId]) {
        deviceStates[el.instanceId].bulbCurrentA = iBulb;
        deviceStates[el.instanceId].bulbVoltageV = Math.abs(vDiff);
        deviceStates[el.instanceId].bulbPowerW = pBulb;
        // Đợt 3.10 — Đèn sẽ cháy khi công suất ổn định vượt ngưỡng cháy;
        // quá nóng khi vượt 1,3× công suất định mức.
        deviceStates[el.instanceId].bulbWillBurn = pBulb > DC_BULB_BURN_POWER_W;
        deviceStates[el.instanceId].bulbOverheated = pBulb > DC_BULB_RATED_POWER_W * 1.3;
      }
    } else if (el.kind === 'rheostat') {
      rheostatEffectiveOhm = el.resistanceOhm;
      elementCurrentsById.set(el.id, {
        currentA: Math.abs(vDiff) / el.resistanceOhm,
        voltageV: Math.abs(vDiff),
      });
    } else if (el.kind === 'ammeter') {
      // Dòng đi vào cọc Đỏ (+) và đi ra cọc Đen (-): I = (V_pos - V_neg) / R_A
      const iSigned = vDiff / el.resistanceOhm;
      const iAbs = Math.abs(iSigned);
      const rMax = el.rangeMax ?? 0.6;
      const isRev = iSigned < -0.005;
      if (isRev) ammeterReversed = true;
      if (iAbs > rMax + 0.005 && rMax === 0.6) {
        ammeterOverRange = true;
      }
      const angle = computeMeterNeedleAngle(iAbs, rMax, isRev);
      ammeterReadingA = iSigned;
      ammeterRangeMaxA = rMax;
      ammeterNeedleAngleRad = angle;
      elementCurrentsById.set(el.id, { currentA: iAbs, voltageV: Math.abs(vDiff) });
      if (deviceStates[el.instanceId]) {
        deviceStates[el.instanceId].ammeterReadingA = iSigned;
        deviceStates[el.instanceId].ammeterRangeMaxA = rMax;
        deviceStates[el.instanceId].ammeterNeedleAngleRad = angle;
      }
    } else if (el.kind === 'voltmeter') {
      // Hiệu điện thế giữa cọc Đỏ (+) và cọc Âm (-): U = V_pos - V_neg
      const uSigned = vDiff;
      const uAbs = Math.abs(uSigned);
      const rMax = el.rangeMax ?? 6.0;
      const isRev = uSigned < -0.02;
      if (isRev) voltmeterReversed = true;
      const angle = computeMeterNeedleAngle(uAbs, rMax, isRev);
      voltmeterReadingV = uSigned;
      voltmeterRangeMaxV = rMax;
      voltmeterNeedleAngleRad = angle;
      if (deviceStates[el.instanceId]) {
        deviceStates[el.instanceId].voltmeterReadingV = uSigned;
        deviceStates[el.instanceId].voltmeterRangeMaxV = rMax;
        deviceStates[el.instanceId].voltmeterNeedleAngleRad = angle;
      }

      // Kiểm tra Trường hợp 2: Vôn kế mắc nối tiếp vào mạch chính
      // Dòng qua Vôn kế xấp xỉ dòng tổng của nguồn (I ≈ 0.00015A - 0.00035A) và bóng đèn không sáng (I_bulb < 0.01A), trong khi U_voltmeter >= 1.0V
      const iVolt = uAbs / el.resistanceOhm;
      elementCurrentsById.set(el.id, { currentA: iVolt, voltageV: uAbs });
      if (uAbs >= 1.0 && bulbCurrentA < 0.01 && Math.abs(totalSourceCurrentA - iVolt) < 0.002) {
        voltmeterCarryingMainCurrent = true;
      }
    } else if (el.kind === 'fuse') {
      // Đợt 3.10 — Cầu chì: dòng qua cầu chì quyết định việc đứt cầu chì.
      const iFuse = Math.abs(vDiff) / el.resistanceOhm;
      maxFuseCurrentA = Math.max(maxFuseCurrentA, iFuse);
      elementCurrentsById.set(el.id, { currentA: iFuse, voltageV: Math.abs(vDiff) });
      if (deviceStates[el.instanceId]) {
        deviceStates[el.instanceId].fuseCurrentA = iFuse;
        deviceStates[el.instanceId].fuseWouldBlow = iFuse > DC_FUSE_RATED_CURRENT_A;
      }
    }
  }

  // Đợt 3.10 — Dòng qua từng sợi dây: dòng qua dây = dòng qua phần tử gắn
  // với đầu dây đó; khi 2 đầu gắn 2 phần tử khác nhau (dây nhánh song song),
  // lấy giá trị NHỎ HƠN — đó mới là dòng thật qua dây (ví dụ dây tới vôn
  // kế chỉ mang 0,00016 A dù nút chung với đèn mang 0,187 A). Điện thế tại
  // từng cọc (so với cực âm nguồn).
  const wireCurrentA: Record<string, number> = {};
  const terminalVoltageV: Record<string, number> = {};
  const terminalsByInstance = new Map<string, string[]>();
  for (const terminalKey of terminalWireCount.keys()) {
    const iid = terminalKey.slice(0, terminalKey.lastIndexOf(':'));
    const list = terminalsByInstance.get(iid) ?? [];
    list.push(terminalKey);
    terminalsByInstance.set(iid, list);
  }
  const currentByTerminalKey = new Map<string, number>();
  for (const el of elements) {
    const c = elementCurrentsById.get(el.id);
    if (!c) continue;
    for (const key of terminalsByInstance.get(el.instanceId) ?? []) {
      const root = dsu.find(key);
      if (root === el.nodePos || root === el.nodeNeg) {
        currentByTerminalKey.set(key, Math.max(currentByTerminalKey.get(key) ?? 0, c.currentA));
      }
    }
  }
  for (const w of wires) {
    if (!w.fromInstanceId || !w.fromTerminalId || !w.toInstanceId || !w.toTerminalId) continue;
    const cFrom = currentByTerminalKey.get(makeKey(w.fromInstanceId, w.fromTerminalId));
    const cTo = currentByTerminalKey.get(makeKey(w.toInstanceId, w.toTerminalId));
    if (cFrom === undefined && cTo === undefined) {
      wireCurrentA[w.id] = 0;
    } else {
      wireCurrentA[w.id] = Math.min(cFrom ?? Infinity, cTo ?? Infinity);
    }
  }
  for (const terminalKey of terminalWireCount.keys()) {
    terminalVoltageV[terminalKey] = nodePotentials.get(dsu.find(terminalKey)) ?? 0;
  }

  // Nếu có 2 khay pin nối tiếp nhau cùng hoạt động, tính tổng nguồn khả dụng
  if (batteryElements.length === 2) {
    const b1 = batteryElements[0];
    const b2 = batteryElements[1];
    if (b1.nodeNeg === b2.nodePos || b1.nodePos === b2.nodeNeg) {
      activeSourceVoltageV = Math.abs(b1.emfVolts + b2.emfVolts);
    }
  }

  // Phân loại chính xác 6 Trường hợp Vật lý bắt buộc:

  // Trường hợp 3: Mắc Ampe kế SONG SONG với nguồn hoặc bóng đèn / Đoản mạch (I_short > 4.5A hoặc chập mạch khiến đèn tắt mà dòng qua nguồn/Ampe kế cực lớn)
  const isShortCircuit =
    totalSourceCurrentA > 4.2 ||
    Math.abs(ammeterReadingA) > 4.2 ||
    (totalSourceCurrentA > 2.5 && bulbCurrentA < 0.05);

  if (isShortCircuit) {
    // Kim Ampe kế đập kịch khung phải
    for (const inst of instances) {
      if (archetypeLookup(inst) === 'dc-ammeter') {
        const rMax = deviceStates[inst.instanceId]?.ammeterRangeMaxA ?? 0.6;
        const slamAngle = computeMeterNeedleAngle(rMax * 1.1, rMax, false);
        deviceStates[inst.instanceId].ammeterReadingA = 6.0;
        deviceStates[inst.instanceId].ammeterNeedleAngleRad = slamAngle;
        ammeterNeedleAngleRad = slamAngle;
        ammeterReadingA = 6.0;
      }
      if (archetypeLookup(inst) === 'dc-light-bulb-126') {
        deviceStates[inst.instanceId].bulbPowerW = 0;
        deviceStates[inst.instanceId].bulbCurrentA = 0;
      }
    }
    return finish({
      caseId: 3,
      statusSeverity: 'danger',
      isCircuitClosed: true,
      isShortCircuit: true,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: Math.max(totalSourceCurrentA, 5.5),
      equivalentResistanceOhm: 0.05,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm,
      ammeterReadingA,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad,
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: 'Trường hợp 3: NGUY HIỂM - ĐOẢN MẠCH (CHẬP MẠCH)',
      warningMessageVi:
        'NGUY HIỂM: Đoản mạch (Chập mạch) do mắc Ampe kế song song hoặc nối tắt hai cực nguồn!',
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  // Trường hợp 2: Mắc Vôn kế NỐI TIẾP vào mạch chính
  if (voltmeterCarryingMainCurrent) {
    return finish({
      caseId: 2,
      statusSeverity: 'warning',
      isCircuitClosed: true,
      isShortCircuit: false,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: totalSourceCurrentA,
      equivalentResistanceOhm: R_VOLTMETER_OHM,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm,
      ammeterReadingA: 0,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, ammeterRangeMaxA, false),
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: 'Trường hợp 2: Mắc Vôn kế nối tiếp vào mạch chính',
      warningMessageVi:
        'SAI: Vôn kế đang mắc nối tiếp làm cản trở dòng điện! Hãy mắc Vôn kế song song với bóng đèn.',
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  // Trường hợp 4: Cắm ngược cực '+' và '-' của Ampe kế hoặc Vôn kế
  if (ammeterReversed || voltmeterReversed) {
    return finish({
      caseId: 4,
      statusSeverity: 'warning',
      isCircuitClosed: totalSourceCurrentA > 0.005,
      isShortCircuit: false,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: totalSourceCurrentA,
      equivalentResistanceOhm:
        totalSourceCurrentA > 1e-4 ? activeSourceVoltageV / totalSourceCurrentA : Infinity,
      bulbCurrentA,
      bulbVoltageV,
      bulbPowerW,
      rheostatEffectiveOhm,
      ammeterReadingA,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad,
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: 'Trường hợp 4: Cắm ngược cực đồng hồ đo',
      warningMessageVi: 'SAI: Cắm ngược cực (+) và (-) của đồng hồ đo!',
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  // Trường hợp 5b: Dòng điện thực tế I > 0.6A nhưng cắm ở cọc AM_06A
  if (ammeterOverRange) {
    return finish({
      caseId: 5,
      statusSeverity: 'warning',
      isCircuitClosed: true,
      isShortCircuit: false,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: totalSourceCurrentA,
      equivalentResistanceOhm:
        totalSourceCurrentA > 1e-4 ? activeSourceVoltageV / totalSourceCurrentA : Infinity,
      bulbCurrentA,
      bulbVoltageV,
      bulbPowerW,
      rheostatEffectiveOhm,
      ammeterReadingA,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad,
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: 'Trường hợp 5: Quá thang đo Ampe kế (0.6A)',
      warningMessageVi:
        'QUÁ THANG ĐO: Dòng điện vượt quá 0.6A, hãy rút dây chuyển sang cọc 3A!',
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  if (bulbSingleTerminalBypassWarning) {
    return finish({
      caseId: 1,
      statusSeverity: 'warning',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: totalSourceCurrentA,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm,
      ammeterReadingA,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad,
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: 'Trường hợp 1: Đèn tắt do cắm dây cùng 1 cọc',
      warningMessageVi: bulbSingleTerminalBypassWarning,
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  // Trường hợp 1: Mạch hở / Mở cầu dao / Thiếu dây (I ≈ 0A)
  if (totalSourceCurrentA < 0.005) {
    const openReason = anySwitchOpenInWiredCircuit
      ? 'Cầu dao K đang mở (I = 0A). Hãy nhấp vào Cầu dao K trên bàn để đóng mạch điện.'
      : 'Mạch điện chưa khép kín từ cực Dương (+) về cực Âm (-) của nguồn (I = 0A). Hãy kiểm tra lại các đầu dây cắm.';
    return finish({
      caseId: 1,
      statusSeverity: 'open',
      isCircuitClosed: false,
      isShortCircuit: false,
      sourceVoltageV: activeSourceVoltageV,
      totalCurrentA: 0,
      equivalentResistanceOhm: Infinity,
      bulbCurrentA: 0,
      bulbVoltageV: 0,
      bulbPowerW: 0,
      rheostatEffectiveOhm,
      ammeterReadingA: 0,
      ammeterRangeMaxA,
      ammeterNeedleAngleRad: computeMeterNeedleAngle(0, ammeterRangeMaxA, false),
      voltmeterReadingV,
      voltmeterRangeMaxV,
      voltmeterNeedleAngleRad,
      warningTitleVi: anySwitchOpenInWiredCircuit
        ? 'Trường hợp 1: Cầu dao K đang NGẮT (Mạch hở)'
        : 'Trường hợp 1: Mạch hở / Thiếu dây',
      warningMessageVi: openReason,
      deviceStates,
    }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
  }

  // Trường hợp 6: Mạch điện kín hoạt động chuẩn xác
  const bypassNote = anySwitchBypassed
    ? ' (Lưu ý: Bạn đang cắm cả 2 dây vào cùng 1 cọc của Cầu dao nên dòng điện đi tắt không qua cầu dao!)'
    : '';

  return finish({
    caseId: 6,
    statusSeverity: 'normal',
    isCircuitClosed: true,
    isShortCircuit: false,
    sourceVoltageV: activeSourceVoltageV,
    totalCurrentA: totalSourceCurrentA,
    equivalentResistanceOhm: activeSourceVoltageV / totalSourceCurrentA,
    bulbCurrentA,
    bulbVoltageV,
    bulbPowerW,
    rheostatEffectiveOhm,
    ammeterReadingA,
    ammeterRangeMaxA,
    ammeterNeedleAngleRad,
    voltmeterReadingV,
    voltmeterRangeMaxV,
    voltmeterNeedleAngleRad,
    warningTitleVi: 'Trường hợp 6: Mạch điện kín hoạt động đúng chuẩn vật lý',
    warningMessageVi: `I = ${totalSourceCurrentA.toFixed(2)} A | U_đèn = ${bulbVoltageV.toFixed(2)} V | P_đèn = ${bulbPowerW.toFixed(2)} W | R_biến_trở = ${rheostatEffectiveOhm.toFixed(1)} Ω${bypassNote}`,
    deviceStates,
  }, { wireCurrentA, terminalVoltageV, fuseCurrentA: maxFuseCurrentA });
}
