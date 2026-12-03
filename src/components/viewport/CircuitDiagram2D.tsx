/**
 * Đợt 3.10 — Sơ đồ mạch 2D tự vẽ từ mạch 3D vừa lắp (góc màn hình).
 * Không hard-code theo bài: tự đọc đồ thị dây nối, tìm vòng chính bằng
 * cách đi từ cực dương nguồn qua từng thiết bị, rồi đặt các thiết bị lên
 * chu vi hình chữ nhật theo đúng thứ tự vòng; nhánh song song (vôn kế)
 * vẽ bằng đường đứt nét. Số đo trực tiếp lấy từ kết quả bộ giải mạch.
 */
import React, { useMemo } from 'react';
import type {
  CircuitTerminalId,
  CircuitWireConnection,
  DcCircuitSolverResult,
} from '../../domain/dcCircuitSolverEngine';
import type { SceneInstance } from '../../domain/types';

export const DC_ARCHETYPES_2D = [
  'dc-battery-holder',
  'dc-knife-switch',
  'dc-light-bulb-126',
  'dc-rheostat-20',
  'dc-ammeter',
  'dc-voltmeter',
  'dc-fuse-1a',
] as const;

const DC_SHORT_LABEL: Record<string, string> = {
  'dc-battery-holder': 'Pin',
  'dc-knife-switch': 'Cầu dao K',
  'dc-light-bulb-126': 'Đèn',
  'dc-rheostat-20': 'Biến trở',
  'dc-ammeter': 'Ampe kế',
  'dc-voltmeter': 'Vôn kế',
  'dc-fuse-1a': 'Cầu chì 1A',
};

type TermKey = string;

function makeKey(instanceId: string, terminalId: CircuitTerminalId): TermKey {
  return `${instanceId}:${terminalId}`;
}

function createMiniDsu(): { find: (x: string) => string; union: (a: string, b: string) => void } {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    if (!parent.has(x)) {
      parent.set(x, x);
      return x;
    }
    const p = parent.get(x)!;
    if (p !== x) {
      const r = find(p);
      parent.set(x, r);
      return r;
    }
    return x;
  };
  return {
    find,
    union: (a: string, b: string) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    },
  };
}

/** Các cặp cọc nối thông bên trong từng thiết bị (theo trạng thái hiện tại). */
function internalTerminalPairs(
  inst: SceneInstance,
  archetype: string,
  wired: Set<TermKey>,
): Array<[CircuitTerminalId, CircuitTerminalId]> {
  const has = (t: CircuitTerminalId) => wired.has(makeKey(inst.instanceId, t));
  switch (archetype) {
    case 'dc-battery-holder': {
      const pairs: Array<[CircuitTerminalId, CircuitTerminalId]> = [];
      if (inst.instanceState.slot1Inserted !== false) pairs.push(['BAT1_POS', 'BAT1_NEG']);
      if (inst.instanceState.slot2Inserted !== false) pairs.push(['BAT2_POS', 'BAT2_NEG']);
      return pairs;
    }
    case 'dc-knife-switch':
      return inst.instanceState.switchClosed ? [['SW_RED', 'SW_GREEN']] : [];
    case 'dc-light-bulb-126':
      return [['BULB_POS', 'BULB_NEG']];
    case 'dc-rheostat-20': {
      if (has('RHEO_IN') && has('RHEO_WIPER')) return [['RHEO_IN', 'RHEO_WIPER']];
      if (has('RHEO_IN') && has('RHEO_COIL_END')) return [['RHEO_IN', 'RHEO_COIL_END']];
      if (has('RHEO_COIL_END') && has('RHEO_WIPER')) return [['RHEO_COIL_END', 'RHEO_WIPER']];
      return [];
    }
    case 'dc-ammeter': {
      if (has('AM_NEG') && has('AM_06A')) return [['AM_NEG', 'AM_06A']];
      if (has('AM_NEG') && has('AM_3A')) return [['AM_NEG', 'AM_3A']];
      return [];
    }
    case 'dc-voltmeter': {
      if (has('VM_NEG') && has('VM_6V')) return [['VM_NEG', 'VM_6V']];
      if (has('VM_NEG') && has('VM_12V')) return [['VM_NEG', 'VM_12V']];
      return [];
    }
    case 'dc-fuse-1a':
      return inst.instanceState.fuseBlown ? [] : [['FUSE_IN', 'FUSE_OUT']];
    default:
      return [];
  }
}

/**
 * Tìm thứ tự các thiết bị trên vòng chính: đi từ cực dương nguồn, qua từng
 * thiết bị (cặp cọc trong), rồi theo dây sang thiết bị kế tiếp. Vôn kế
 * (nhánh song song) được ưu tiên đi sau cùng để không "cướp" vòng chính.
 * Trả về danh sách instanceId theo thứ tự vòng (có thể rỗng nếu mạch hở).
 */
export function computeCircuitLoopOrder(
  instances: SceneInstance[],
  wires: CircuitWireConnection[],
  archetypeOf: (inst: SceneInstance) => string | undefined,
): string[] {
  const dcInstances = instances.filter(
    (i) => i.visible && archetypeOf(i) && (DC_ARCHETYPES_2D as readonly string[]).includes(archetypeOf(i)!),
  );
  if (dcInstances.length === 0) return [];

  const dsu = createMiniDsu();
  const wired = new Set<TermKey>();
  const terminalsByNode = new Map<string, TermKey[]>();
  for (const w of wires) {
    if (!w.fromInstanceId || !w.fromTerminalId || !w.toInstanceId || !w.toTerminalId) continue;
    const kA = makeKey(w.fromInstanceId, w.fromTerminalId);
    const kB = makeKey(w.toInstanceId, w.toTerminalId);
    wired.add(kA);
    wired.add(kB);
    dsu.union(kA, kB);
  }
  for (const k of wired) {
    const root = dsu.find(k);
    const list = terminalsByNode.get(root) ?? [];
    list.push(k);
    terminalsByNode.set(root, list);
  }

  const pairsByInstance = new Map<string, Array<[CircuitTerminalId, CircuitTerminalId]>>();
  for (const inst of dcInstances) {
    pairsByInstance.set(inst.instanceId, internalTerminalPairs(inst, archetypeOf(inst)!, wired));
  }
  const archOfId = new Map(dcInstances.map((i) => [i.instanceId, archetypeOf(i)!]));

  // Điểm bắt đầu: cực dương của khay pin (BAT1_POS rồi BAT2_POS), nếu không
  // có thì cọc có dây đầu tiên.
  let start: { instanceId: string; terminalId: CircuitTerminalId } | null = null;
  const holder = dcInstances.find((i) => archOfId.get(i.instanceId) === 'dc-battery-holder');
  if (holder) {
    if (wired.has(makeKey(holder.instanceId, 'BAT1_POS'))) {
      start = { instanceId: holder.instanceId, terminalId: 'BAT1_POS' };
    } else if (wired.has(makeKey(holder.instanceId, 'BAT2_POS'))) {
      start = { instanceId: holder.instanceId, terminalId: 'BAT2_POS' };
    }
  }
  if (!start) {
    const firstWired = [...wired][0];
    if (!firstWired) return [];
    const [iid, tid] = firstWired.split(':');
    start = { instanceId: iid, terminalId: tid as CircuitTerminalId };
  }

  const loop: string[] = [];
  const visitedEntry = new Set<string>();
  let cur = start;
  for (let step = 0; step < 30; step++) {
    if (!loop.includes(cur.instanceId)) loop.push(cur.instanceId);
    const entryKey = `${cur.instanceId}:${cur.terminalId}`;
    if (visitedEntry.has(entryKey)) break;
    visitedEntry.add(entryKey);
    const pairs = pairsByInstance.get(cur.instanceId) ?? [];
    const pair = pairs.find(([a, b]) => a === cur.terminalId || b === cur.terminalId);
    if (!pair) break;
    const exitTerminal = pair[0] === cur.terminalId ? pair[1] : pair[0];
    const exitKey = makeKey(cur.instanceId, exitTerminal);
    const nodeTerms = terminalsByNode.get(dsu.find(exitKey)) ?? [];
    const candidates = nodeTerms
      .filter((k) => k !== exitKey)
      .map((k) => {
        const [iid, tid] = k.split(':');
        return { instanceId: iid, terminalId: tid as CircuitTerminalId };
      })
      .sort((a, b) => {
        // Ưu tiên thiết bị khác trước (vôn kế — nhánh song song — đi sau cùng);
        // cầu nối giữa 2 khay pin (cùng giá đỡ, cặp cọc khác) là phương án dự phòng.
        const aSame = a.instanceId === cur.instanceId ? 1 : 0;
        const bSame = b.instanceId === cur.instanceId ? 1 : 0;
        if (aSame !== bSame) return aSame - bSame;
        const av = archOfId.get(a.instanceId) === 'dc-voltmeter' ? 1 : 0;
        const bv = archOfId.get(b.instanceId) === 'dc-voltmeter' ? 1 : 0;
        return av - bv;
      });
    const next = candidates.find(
      (c) =>
        c.instanceId !== cur.instanceId || !pair.includes(c.terminalId),
    );
    if (!next) break;
    // Đã đi hết vòng và trở về thiết bị bắt đầu (qua thiết bị khác) → khép vòng.
    if (next.instanceId === loop[0] && next.instanceId !== cur.instanceId) break;
    cur = next;
  }
  return loop;
}

function deviceValueLine(
  archetype: string,
  inst: SceneInstance,
  result: DcCircuitSolverResult | null,
): string {
  const st = result?.deviceStates[inst.instanceId];
  switch (archetype) {
    case 'dc-battery-holder':
      return result ? `E = ${result.sourceVoltageV.toFixed(1)} V` : '';
    case 'dc-knife-switch':
      return inst.instanceState.switchClosed ? 'Đang đóng' : 'Đang mở';
    case 'dc-light-bulb-126':
      return st ? `P = ${st.bulbPowerW?.toFixed(2) ?? '0,00'} W` : '';
    case 'dc-rheostat-20':
      return st ? `R = ${st.rheostatEffectiveOhm?.toFixed(1) ?? '–'} Ω` : '';
    case 'dc-ammeter':
      return st ? `I = ${st.ammeterReadingA?.toFixed(2) ?? '0,00'} A` : '';
    case 'dc-voltmeter':
      return st ? `U = ${st.voltmeterReadingV?.toFixed(2) ?? '0,00'} V` : '';
    case 'dc-fuse-1a':
      if (inst.instanceState.fuseBlown) return 'ĐÃ ĐỨT';
      return st ? `I = ${st.fuseCurrentA?.toFixed(2) ?? '0,00'} A` : '';
    default:
      return '';
  }
}

function DeviceSymbol({ archetype, x, y, closed }: { archetype: string; x: number; y: number; closed: boolean }) {
  const stroke = '#0f172a';
  const sw = 2;
  switch (archetype) {
    case 'dc-battery-holder':
      return (
        <g>
          <line x1={x - 8} y1={y - 5} x2={x + 8} y2={y - 5} stroke={stroke} strokeWidth={sw} />
          <line x1={x - 4} y1={y + 5} x2={x + 4} y2={y + 5} stroke={stroke} strokeWidth={sw} />
          <line x1={x} y1={y - 5} x2={x} y2={y - 12} stroke={stroke} strokeWidth={1.5} />
          <line x1={x} y1={y + 5} x2={x} y2={y + 12} stroke={stroke} strokeWidth={1.5} />
        </g>
      );
    case 'dc-light-bulb-126':
      return (
        <g>
          <circle cx={x} cy={y} r={10} fill="#fef9c3" stroke={stroke} strokeWidth={sw} />
          <line x1={x - 5} y1={y - 5} x2={x + 5} y2={y + 5} stroke={stroke} strokeWidth={1.5} />
          <line x1={x + 5} y1={y - 5} x2={x - 5} y2={y + 5} stroke={stroke} strokeWidth={1.5} />
        </g>
      );
    case 'dc-rheostat-20':
      return (
        <g>
          <polyline
            points={`${x - 14},${y} ${x - 9},${y - 7} ${x - 4},${y + 7} ${x + 1},${y - 7} ${x + 6},${y + 7} ${x + 11},${y - 7} ${x + 14},${y}`}
            fill="none"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
        </g>
      );
    case 'dc-knife-switch':
      return (
        <g>
          <circle cx={x - 10} cy={y} r={2.5} fill={stroke} />
          <circle cx={x + 10} cy={y} r={2.5} fill={stroke} />
          <line
            x1={x - 10}
            y1={y}
            x2={closed ? x + 10 : x + 6}
            y2={closed ? y : y - 10}
            stroke={stroke}
            strokeWidth={sw}
          />
        </g>
      );
    case 'dc-ammeter':
      return (
        <g>
          <circle cx={x} cy={y} r={10} fill="#fff" stroke={stroke} strokeWidth={sw} />
          <text x={x} y={y + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={stroke}>A</text>
        </g>
      );
    case 'dc-voltmeter':
      return (
        <g>
          <circle cx={x} cy={y} r={10} fill="#fff" stroke={stroke} strokeWidth={sw} />
          <text x={x} y={y + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={stroke}>V</text>
        </g>
      );
    case 'dc-fuse-1a':
      return (
        <g>
          <line x1={x - 14} y1={y} x2={x - 5} y2={y} stroke={stroke} strokeWidth={sw} />
          <line x1={x + 5} y1={y} x2={x + 14} y2={y} stroke={stroke} strokeWidth={sw} />
          <rect x={x - 5} y={y - 4} width={10} height={8} fill="#e2e8f0" stroke={stroke} strokeWidth={1.5} />
        </g>
      );
    default:
      return <circle cx={x} cy={y} r={8} fill="#e2e8f0" stroke={stroke} strokeWidth={sw} />;
  }
}

export interface CircuitDiagram2DProps {
  result: DcCircuitSolverResult | null;
  wires: CircuitWireConnection[];
  instances: SceneInstance[];
  archetypeOf: (inst: SceneInstance) => string | undefined;
}

/** Sơ đồ mạch 2D tự vẽ từ mạch 3D (SVG nhỏ, đặt ở góc màn hình). */
export function CircuitDiagram2D({ result, wires, instances, archetypeOf }: CircuitDiagram2DProps) {
  const dcDevices = useMemo(
    () =>
      instances.filter(
        (i) => i.visible && archetypeOf(i) && (DC_ARCHETYPES_2D as readonly string[]).includes(archetypeOf(i)!),
      ),
    [instances, archetypeOf],
  );

  const loopOrder = useMemo(
    () => computeCircuitLoopOrder(instances, wires, archetypeOf),
    [instances, wires, archetypeOf],
  );

  const ordered = useMemo(() => {
    const inLoop = loopOrder.filter((id) => dcDevices.some((d) => d.instanceId === id));
    const rest = dcDevices.map((d) => d.instanceId).filter((id) => !inLoop.includes(id));
    return [...inLoop, ...rest];
  }, [loopOrder, dcDevices]);

  const W = 300;
  const H = 196;
  const marginX = 34;
  const marginY = 34;
  const perim = 2 * (W - 2 * marginX) + 2 * (H - 2 * marginY);

  const anchorOf = (index: number, total: number): { x: number; y: number } => {
    if (total === 0) return { x: W / 2, y: H / 2 };
    if (total === 1) return { x: W / 2, y: marginY + 8 };
    const d = (index / total) * perim;
    const topW = W - 2 * marginX;
    const rightH = H - 2 * marginY;
    if (d < topW) return { x: marginX + d, y: marginY };
    if (d < topW + rightH) return { x: W - marginX, y: marginY + (d - topW) };
    if (d < topW + rightH + topW)
      return { x: W - marginX - (d - topW - rightH), y: H - marginY };
    return { x: marginX, y: H - marginY - (d - topW - rightH - topW) };
  };

  const anchors = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    ordered.forEach((id, idx) => map.set(id, anchorOf(idx, ordered.length)));
    return map;
  }, [ordered]);

  const wirePairs = useMemo(() => {
    const pairs = new Map<string, { a: string; b: string }>();
    for (const w of wires) {
      if (!w.fromInstanceId || !w.toInstanceId || w.fromInstanceId === w.toInstanceId) continue;
      if (!anchors.has(w.fromInstanceId) || !anchors.has(w.toInstanceId)) continue;
      const key = [w.fromInstanceId, w.toInstanceId].sort().join('|');
      pairs.set(key, { a: w.fromInstanceId, b: w.toInstanceId });
    }
    return [...pairs.values()];
  }, [wires, anchors]);

  const loopSet = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < loopOrder.length; i++) {
      const a = loopOrder[i];
      const b = loopOrder[(i + 1) % loopOrder.length];
      set.add([a, b].sort().join('|'));
    }
    return set;
  }, [loopOrder]);

  const caseLabel = !result
    ? 'Chưa có mạch điện'
    : result.caseId === 3
      ? '⚠️ Đoản mạch!'
      : result.caseId === 6
        ? 'Mạch kín — hoạt động đúng'
        : result.caseId === 2
          ? 'Vôn kế mắc nối tiếp'
          : result.caseId === 4
            ? 'Cắm ngược cực'
            : result.caseId === 5
              ? 'Quá thang đo / sai cọc'
              : 'Mạch hở';

  if (dcDevices.length === 0) {
    return (
      <div style={{ fontSize: 12, color: '#64748b' }}>
        Sơ đồ mạch 2D — chưa có thiết bị mạch điện nào trên bàn.
      </div>
    );
  }

  return (
    <div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sơ đồ mạch 2D tự vẽ từ mạch 3D">
        {/* Khung mạch chính */}
        <rect x={marginX} y={marginY} width={W - 2 * marginX} height={H - 2 * marginY} fill="none" stroke="#cbd5e1" strokeWidth={1} strokeDasharray="3 3" />
        {/* Dây nối: liền = thuộc vòng chính, đứt nét = nhánh ngoài vòng */}
        {wirePairs.map(({ a, b }) => {
          const pa = anchors.get(a)!;
          const pb = anchors.get(b)!;
          const inLoop = loopSet.has([a, b].sort().join('|'));
          return (
            <line
              key={`${a}|${b}`}
              x1={pa.x}
              y1={pa.y}
              x2={pb.x}
              y2={pb.y}
              stroke={inLoop ? '#0f172a' : '#94a3b8'}
              strokeWidth={inLoop ? 2 : 1.5}
              strokeDasharray={inLoop ? undefined : '5 4'}
            />
          );
        })}
        {/* Thiết bị */}
        {ordered.map((id) => {
          const inst = dcDevices.find((d) => d.instanceId === id)!;
          const arch = archetypeOf(inst)!;
          const p = anchors.get(id)!;
          return (
            <g key={id}>
              <circle cx={p.x} cy={p.y} r={15} fill="#ffffff" stroke="#e2e8f0" strokeWidth={1} />
              <DeviceSymbol archetype={arch} x={p.x} y={p.y} closed={Boolean(inst.instanceState.switchClosed)} />
              <text x={p.x} y={p.y + 27} textAnchor="middle" fontSize={10} fontWeight={600} fill="#334155">
                {DC_SHORT_LABEL[arch] ?? arch}
              </text>
              <text x={p.x} y={p.y + 39} textAnchor="middle" fontSize={9.5} fill="#0284c7">
                {deviceValueLine(arch, inst, result)}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
        {caseLabel}
        {loopOrder.length === 0 && dcDevices.length > 0 ? ' — chưa khép kín thành vòng.' : ''}
      </div>
    </div>
  );
}
