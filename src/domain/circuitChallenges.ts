/**
 * Đợt 3.10 — Chế độ Thử thách: giao nhiệm vụ nhưng vẫn để học sinh tự lắp
 * và tự sai. Mỗi nhiệm vụ được đánh giá từ CHÍNH mạch học sinh đã lắp
 * (kết quả bộ giải mạch), không hard-code theo bài học.
 */
import type { DcCircuitSolverResult } from './dcCircuitSolverEngine';

export interface CircuitChallenge {
  id: string;
  titleVi: string;
  taskVi: string;
  hintVi: string;
  successVi: string;
}

export const CIRCUIT_CHALLENGES: CircuitChallenge[] = [
  {
    id: 'nv1-mot-pin',
    titleVi: 'Nhiệm vụ 1 — Thắp sáng đèn bằng 1 pin',
    taskVi: 'Lắp mạch kín để bóng đèn sáng chỉ với 1 viên pin 1,5 V (không dùng khay pin thứ hai).',
    hintVi: 'Chỉ nối 1 khay pin: lấy nguồn ra ở BAT1_POS (+) và BAT1_NEG (−), nối qua cầu dao và bóng đèn thành vòng kín.',
    successVi: 'Đèn đã sáng với đúng 1 pin (U_nguồn = 1,5 V)!',
  },
  {
    id: 'nv2-do-u-va-i',
    titleVi: 'Nhiệm vụ 2 — Đo đúng U và I của đèn',
    taskVi: 'Mắc ampe kế nối tiếp để đo dòng qua đèn, và vôn kế song song để đo hiệu điện thế qua đèn.',
    hintVi: 'Ampe kế: cọc AM_NEG về phía âm, cọc 0,6A/3A về phía dương, mắc nối tiếp trong mạch chính. Vôn kế: một đầu vào BULB_POS, một đầu vào BULB_NEG.',
    successVi: 'Đã đo đúng: ampe kế chỉ dòng qua đèn, vôn kế chỉ đúng U qua đèn!',
  },
  {
    id: 'nv3-bien-tro-lam-mo',
    titleVi: 'Nhiệm vụ 3 — Dùng biến trở làm đèn mờ dần',
    taskVi: 'Lắp mạch kín có biến trở, rồi tăng điện trở biến trở để đèn sáng yếu dần (công suất đèn dưới 0,15 W).',
    hintVi: 'Nối biến trở qua cọc RHEO_IN và RHEO_WIPER, rồi kéo con chạy để tăng điện trở lên trên 10 Ω.',
    successVi: 'Đèn đã mờ dần nhờ biến trở — dòng điện giảm khi điện trở tăng (định luật Ohm)!',
  },
  {
    id: 'nv4-hai-den-noi-tiep',
    titleVi: 'Nhiệm vụ 4 — Hai đèn nối tiếp sáng yếu hơn',
    taskVi: 'Lấy thêm 1 bóng đèn nữa từ kho thiết bị và mắc 2 đèn nối tiếp nhau: cả 2 đèn đều sáng nhưng yếu hơn khi chỉ có 1 đèn.',
    hintVi: 'Nối tiếp nghĩa là dòng điện đi qua đèn thứ nhất rồi mới tới đèn thứ hai — 2 đèn phải có cùng dòng điện chạy qua.',
    successVi: '2 đèn nối tiếp đã sáng yếu hơn — dòng qua 2 đèn bằng nhau, mỗi đèn chỉ nhận một phần điện áp nguồn!',
  },
];

export interface ChallengeEvaluation {
  completed: boolean;
  progressVi: string;
}

/**
 * Đánh giá một nhiệm vụ từ kết quả bộ giải mạch + trạng thái từng bóng đèn.
 * @param bulbStates trạng thái từng bóng đèn trên bàn (từ result.deviceStates).
 */
export function evaluateCircuitChallenge(
  challengeId: string,
  result: DcCircuitSolverResult | null,
  bulbStates: Array<{ instanceId: string; currentA: number; powerW: number; voltageV: number }>,
): ChallengeEvaluation {
  if (!result) {
    return { completed: false, progressVi: 'Chưa có mạch điện nào trên bàn — hãy đặt bộ mạch điện ra bàn trước.' };
  }
  const litBulbs = bulbStates.filter((b) => b.powerW > 0.05);
  switch (challengeId) {
    case 'nv1-mot-pin': {
      const oneCell = Math.abs(result.sourceVoltageV - 1.5) < 0.15;
      if (result.isCircuitClosed && litBulbs.length >= 1 && oneCell) {
        return { completed: true, progressVi: CIRCUIT_CHALLENGES[0].successVi };
      }
      if (!result.isCircuitClosed) {
        return { completed: false, progressVi: 'Mạch chưa kín — đèn chưa sáng. Hãy nối dây thành vòng kín từ cực (+) về cực (−) của 1 pin.' };
      }
      if (!oneCell) {
        return { completed: false, progressVi: `Đèn đã sáng nhưng U_nguồn = ${result.sourceVoltageV.toFixed(2)} V (đang dùng 2 pin). Chỉ dùng 1 khay pin (1,5 V) thôi.` };
      }
      return { completed: false, progressVi: 'Mạch đã kín với 1 pin nhưng đèn chưa sáng — kiểm tra cầu dao đã đóng chưa và dây đã cắm chắc chưa.' };
    }
    case 'nv2-do-u-va-i': {
      const ammOk = Math.abs(result.ammeterReadingA) > 0.05;
      const voltOk =
        Math.abs(result.voltmeterReadingV) > 0.05 &&
        Math.abs(Math.abs(result.voltmeterReadingV) - result.bulbVoltageV) < 0.15;
      if (result.isCircuitClosed && litBulbs.length >= 1 && ammOk && voltOk) {
        return { completed: true, progressVi: CIRCUIT_CHALLENGES[1].successVi };
      }
      if (!result.isCircuitClosed || litBulbs.length === 0) {
        return { completed: false, progressVi: 'Đèn chưa sáng — hãy lắp mạch kín có đèn sáng trước, rồi mới mắc đồng hồ đo.' };
      }
      if (!ammOk) {
        return { completed: false, progressVi: 'Ampe kế chưa đo được dòng qua đèn — hãy mắc ampe kế NỐI TIẾP vào mạch chính (cọc AM_NEG về phía âm).' };
      }
      if (!voltOk) {
        return { completed: false, progressVi: 'Vôn kế chưa chỉ đúng U qua đèn — hãy mắc vôn kế SONG SONG với bóng đèn (BULB_POS và BULB_NEG).' };
      }
      return { completed: false, progressVi: 'Đang kiểm tra cách mắc đồng hồ đo…' };
    }
    case 'nv3-bien-tro-lam-mo': {
      const dim = litBulbs.length >= 1 && litBulbs.every((b) => b.powerW > 0.02 && b.powerW < 0.15);
      if (result.isCircuitClosed && dim && result.rheostatEffectiveOhm >= 10) {
        return { completed: true, progressVi: CIRCUIT_CHALLENGES[2].successVi };
      }
      if (!result.isCircuitClosed || litBulbs.length === 0) {
        return { completed: false, progressVi: 'Đèn chưa sáng — hãy lắp mạch kín có biến trở và bóng đèn trước.' };
      }
      if (result.rheostatEffectiveOhm < 10) {
        return { completed: false, progressVi: `Biến trở đang ở ${result.rheostatEffectiveOhm.toFixed(1)} Ω — kéo con chạy để tăng điện trở lên trên 10 Ω.` };
      }
      return { completed: false, progressVi: `Đèn vẫn sáng mạnh (P = ${litBulbs[0]?.powerW.toFixed(2) ?? '0,00'} W) — tăng biến trở thêm để đèn mờ dần (P < 0,15 W).` };
    }
    case 'nv4-hai-den-noi-tiep': {
      const lit = bulbStates.filter((b) => b.currentA > 0.02);
      if (lit.length >= 2) {
        const currents = lit.map((b) => b.currentA);
        const maxI = Math.max(...currents);
        const minI = Math.min(...currents);
        const sameCurrent = maxI - minI < 0.005;
        // Nối tiếp thật sự: điện áp nguồn CHIA ĐỀU cho 2 đèn (mỗi đèn chỉ
        // nhận một phần điện áp). Mắc song song thì mỗi đèn nhận gần trọn
        // điện áp nguồn — dòng bằng nhau nhưng điện áp thì không chia.
        const sharedVoltage = lit.every(
          (b) => b.voltageV < 0.6 * Math.max(0.1, result.sourceVoltageV),
        );
        const dimEnough = lit.every((b) => b.powerW < 0.3);
        if (sameCurrent && sharedVoltage && dimEnough) {
          return { completed: true, progressVi: CIRCUIT_CHALLENGES[3].successVi };
        }
        if (!sameCurrent) {
          return { completed: false, progressVi: `2 đèn đang sáng nhưng dòng qua 2 đèn khác nhau (${currents.map((c) => c.toFixed(2)).join(' A, ')} A) — 2 đèn chưa nối tiếp thật sự, có thể đang mắc song song.` };
        }
        if (!sharedVoltage) {
          return { completed: false, progressVi: `2 đèn đang sáng nhưng mỗi đèn nhận gần trọn điện áp nguồn (U_đèn ≈ ${lit[0]?.voltageV.toFixed(2) ?? '–'} V) — 2 đèn đang mắc SONG SONG, chưa phải nối tiếp. Hãy nối đèn thứ nhất rồi mới tới đèn thứ hai.` };
        }
        return { completed: false, progressVi: '2 đèn đã nối tiếp nhưng vẫn sáng mạnh — thử dùng 1 pin hoặc tăng biến trở để thấy rõ đèn yếu hơn.' };
      }
      if (bulbStates.length < 2) {
        return { completed: false, progressVi: 'Mới có 1 bóng đèn trên bàn — hãy lấy thêm 1 bóng đèn nữa từ kho thiết bị.' };
      }
      return { completed: false, progressVi: 'Đã có 2 đèn nhưng chưa sáng cùng lúc — hãy mắc 2 đèn nối tiếp trong cùng một mạch kín.' };
    }
    default:
      return { completed: false, progressVi: 'Nhiệm vụ chưa xác định.' };
  }
}
