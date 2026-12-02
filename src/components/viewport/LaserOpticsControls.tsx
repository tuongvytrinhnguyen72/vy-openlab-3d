import React from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Move,
  Power,
  RotateCcw,
  RotateCw,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import type { SceneInstance } from '../../domain/types';
import {
  archetypeToOpticalDeviceType,
  getLaserUnitTelemetry,
  getLatestWorldSimulation,
  isOpticArchetype,
  markOpticLensCracked,
  type LaserOrOpticArchetype,
} from '../../three-runtime/LaserOptics3D';
import { DEVICE_LABELS } from '../../three-runtime/laser/presets';
import { computeLensFocalLength } from '../../three-runtime/laser/raytracer';
import type { FocusDangerAssessment } from '../../three-runtime/laser/types';

/**
 * Thời gian tích lũy tối đa trong vùng nguy hiểm trước khi thấu kính nứt (ms).
 * Vết nứt là tích lũy và không tự lành: hết nguy hiểm thì ngừng tích thêm
 * nhưng không trừ đi; chỉ nút “Đặt lại” mới xóa trạng thái nứt.
 */
const CRACK_EXPOSURE_MS = 3000;
/** Chu kỳ theo dõi vùng nguy hiểm trong vòng lặp giao diện (ms). */
const DANGER_POLL_MS = 200;

/** Id của thấu kính đang chịu nguy hiểm (thấu kính bị chiếu / đặt sát laser). */
function dangerOpticId(danger: FocusDangerAssessment): string {
  return danger.kind === 'focus'
    ? (danger.victimOpticId ?? danger.sourceLensId)
    : danger.sourceLensId;
}

function dangerKey(danger: FocusDangerAssessment | null): string {
  if (!danger) return 'safe';
  return [
    danger.kind,
    danger.sourceLensId,
    danger.victimOpticId ?? '',
    danger.distanceCm.toFixed(2),
    danger.intensityMwPerCm2.toFixed(0),
  ].join('|');
}

function formatIntensity(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} mW/cm²`;
}

/** Hình vết nứt vẽ bằng SVG (hiện trong cảnh báo khi thấu kính đã nứt). */
function CrackGlyph() {
  return (
    <svg
      viewBox="0 0 100 100"
      className="h-14 w-14 shrink-0"
      role="img"
      aria-label="Vết nứt trên thấu kính"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="50,52 44,38 48,24 42,10" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 62,40 58,26 66,12" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 66,54 82,50 96,54" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 64,64 80,70 92,82" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 40,66 34,80 22,90" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 34,50 18,54 6,48" stroke="#fca5a5" strokeWidth="3" />
        <polyline points="50,52 56,70 52,84" stroke="#fca5a5" strokeWidth="2.5" />
        <polyline points="50,52 46,58 52,64" stroke="#fecaca" strokeWidth="1.5" />
        <circle cx="50" cy="52" r="5" fill="#450a0a" stroke="#fca5a5" strokeWidth="2" />
      </g>
    </svg>
  );
}

export interface LaserOpticsControlsProps {
  instance: SceneInstance;
  archetype: LaserOrOpticArchetype;
  pairedLaserInstance?: SceneInstance | null;
  onUpdateState: (instanceId: string, patch: Partial<SceneInstance['instanceState']>) => void;
  onUpdateTransform: (
    instanceId: string,
    posM: [number, number, number],
    rotRad: [number, number, number],
  ) => void;
  onFocusView?: (view: 'overview' | 'top-down') => void;
}

function rotYToDeg360(rotY: number): number {
  let d = Math.round((-rotY * 180) / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}

function degToRotY(deg: number): number {
  return -(deg * Math.PI) / 180;
}

export const LaserOpticsControls: React.FC<LaserOpticsControlsProps> = ({
  instance,
  archetype,
  pairedLaserInstance,
  onUpdateState,
  onUpdateTransform,
  onFocusView,
}) => {
  const [expandedTuning, setExpandedTuning] = React.useState(true);
  const st = instance.instanceState || {};
  const isLaser = archetype === 'laser-3beam-source';
  const opticType = isOpticArchetype(archetype) ? archetypeToOpticalDeviceType(archetype) : null;

  const interactionMode: 'move' | 'rotate' =
    st.laserInteractionMode === 'rotate' ? 'rotate' : 'move';
  const whiteDispersion = Boolean(st.laserWhiteDispersion);
  const ior = typeof st.laserOpticIor === 'number' ? st.laserOpticIor : 1.5;

  const currentRotY = instance.transform.rotationRad[1] ?? 0;
  const currentDeg = rotYToDeg360(currentRotY);

  const beamSourceInstance = isLaser ? instance : pairedLaserInstance ?? null;
  const beamSourceState = beamSourceInstance?.instanceState || {};
  const beams: [boolean, boolean, boolean] =
    Array.isArray(beamSourceState.laserBeams) && beamSourceState.laserBeams.length === 3
      ? [
          Boolean(beamSourceState.laserBeams[0]),
          Boolean(beamSourceState.laserBeams[1]),
          Boolean(beamSourceState.laserBeams[2]),
        ]
      : [false, false, false];
  const activeBeamCount = beams.filter(Boolean).length;

  const unitTel = getLaserUnitTelemetry(instance.instanceId);
  const opticSim = unitTel?.kind === 'optic' ? unitTel.opticSim : null;

  // --- Cảnh báo đỏ: thấu kính trong vùng tiêu điểm / quá sát đèn laser ---
  // Mô phỏng thế giới (vị trí mọi thấu kính + tia laser) được tính lại trong
  // vòng lặp render của bàn quang học; panel này theo dõi liên tục bằng
  // polling 200 ms qua getLatestWorldSimulation() nên cảnh báo hiện ngay khi
  // thấu kính đi vào vùng nguy hiểm và tự ẩn khi đã ra khỏi vùng đó.
  // Chỉ cảnh báo, không khóa thao tác nào của người dùng.
  const [focusDanger, setFocusDanger] = React.useState<FocusDangerAssessment | null>(null);
  const [crackedOpticIds, setCrackedOpticIds] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const exposureByOpticRef = React.useRef(new Map<string, number>());
  const crackedOpticIdsRef = React.useRef<ReadonlySet<string>>(new Set());
  const dangerKeyRef = React.useRef('safe');

  React.useEffect(() => {
    const tick = () => {
      const danger = getLatestWorldSimulation().focusDanger ?? null;
      const key = dangerKey(danger);
      if (key !== dangerKeyRef.current) {
        dangerKeyRef.current = key;
        setFocusDanger(danger);
      }
      if (danger) {
        const opticId = dangerOpticId(danger);
        const nextExposure =
          (exposureByOpticRef.current.get(opticId) ?? 0) + DANGER_POLL_MS;
        exposureByOpticRef.current.set(opticId, nextExposure);
        if (nextExposure >= CRACK_EXPOSURE_MS && !crackedOpticIdsRef.current.has(opticId)) {
          const next = new Set(crackedOpticIdsRef.current);
          next.add(opticId);
          crackedOpticIdsRef.current = next;
          setCrackedOpticIds(next);
          // Nối vết nứt lên mặt kính 3D (đợt sửa 2, việc 5).
          markOpticLensCracked(opticId, true);
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, DANGER_POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const clearDamageForInstance = React.useCallback((opticId: string) => {
    exposureByOpticRef.current.delete(opticId);
    if (crackedOpticIdsRef.current.has(opticId)) {
      const next = new Set(crackedOpticIdsRef.current);
      next.delete(opticId);
      crackedOpticIdsRef.current = next;
      setCrackedOpticIds(next);
      // Gỡ vết nứt khỏi mặt kính 3D (thay kính mới).
      markOpticLensCracked(opticId, false);
    }
  }, []);

  const dangerOpticIsCracked = focusDanger
    ? crackedOpticIds.has(dangerOpticId(focusDanger))
    : false;
  const selectedOpticIsCracked = crackedOpticIds.has(instance.instanceId);

  const handleToggleBeam = (idx: 0 | 1 | 2) => {
    if (!beamSourceInstance) return;
    const nextBeams: [boolean, boolean, boolean] = [...beams] as [boolean, boolean, boolean];
    nextBeams[idx] = !nextBeams[idx];
    onUpdateState(beamSourceInstance.instanceId, { laserBeams: nextBeams });
  };

  const handleToggleAllBeams = () => {
    if (!beamSourceInstance) return;
    const nextVal = activeBeamCount < 3;
    onUpdateState(beamSourceInstance.instanceId, {
      laserBeams: [nextVal, nextVal, nextVal],
    });
  };

  const setDegAngle = (deg: number) => {
    onUpdateTransform(instance.instanceId, [...instance.transform.positionM], [
      instance.transform.rotationRad[0] ?? 0,
      degToRotY(deg),
      instance.transform.rotationRad[2] ?? 0,
    ]);
  };

  const fallbackFocal =
    opticType && opticType !== 'prism' ? computeLensFocalLength(opticType, ior) : null;
  const focalCm =
    opticSim?.metrics.kind === 'lens' ? opticSim.metrics.focalLengthCm : fallbackFocal;
  const isConverging = focalCm !== null ? focalCm > 0 : false;

  const laserConclusion =
    activeBeamCount === 0
      ? 'Đèn Laser đang tắt. Bấm trực tiếp 3 công tắc đỏ trên thân đèn (hoặc nút Tia 1/2/3) để bật tia sáng.'
      : unitTel?.kind === 'laser' && unitTel.anyBeamHitOptic
        ? 'Đèn Laser đang chiếu qua khối quang học trên bàn — kéo hoặc xoay 360° để khảo sát đường truyền tia sáng.'
        : `Đang phát ${activeBeamCount}/3 tia laser đỏ. Kéo hoặc đặt Lăng kính / Thấu kính vào trước chùm tia để quan sát khúc xạ.`;

  const opticConclusion = opticSim
    ? opticSim.conclusion
    : opticType === 'prism'
      ? 'Đặt Đèn Laser 3 tia hướng vào mặt bên lăng kính và bật công tắc đỏ để quan sát khúc xạ / tán sắc.'
      : focalCm !== null
        ? isConverging
          ? `Thấu kính hội tụ (f = +${Math.abs(focalCm).toFixed(1)} cm). Bật Đèn Laser 3 tia chiếu qua để quan sát điểm hội tụ F'.`
          : `Thấu kính phân kì (f = -${Math.abs(focalCm).toFixed(1)} cm). Bật Đèn Laser 3 tia chiếu qua để quan sát chùm tia ló phân kì.`
        : '';

  const dangerSourceLabel = focusDanger ? DEVICE_LABELS[focusDanger.sourceLensType] : '';
  const dangerVictimLabel = focusDanger?.victimOpticType
    ? DEVICE_LABELS[focusDanger.victimOpticType]
    : '';
  const dangerRatio = focusDanger
    ? focusDanger.intensityMwPerCm2 / focusDanger.safeIntensityMwPerCm2
    : 0;

  return (
    <>
      {/* Cảnh báo đỏ giữa màn hình: chỉ là cảnh báo, không chặn thao tác
          (pointer-events-none). Hiện ngay khi thấu kính vào vùng nguy hiểm,
          tự ẩn khi đã ra khỏi vùng đó. */}
      {focusDanger && (
        <div
          role="alert"
          aria-live="assertive"
          className="pointer-events-none fixed inset-0 z-[9999] flex items-start justify-center pt-[10vh]"
        >
          <div className="pointer-events-none mx-4 w-full max-w-[600px] rounded-2xl border-4 border-red-500 bg-red-950/95 px-5 py-4 text-center text-white shadow-[0_0_48px_rgba(239,68,68,0.6)]">
            <div className="flex items-center justify-center gap-2">
              <span className="flex h-9 w-9 shrink-0 animate-pulse items-center justify-center rounded-full bg-red-600">
                <TriangleAlert className="h-5 w-5 text-white" />
              </span>
              <h3 className="text-base font-black tracking-wide text-red-100 uppercase">
                {focusDanger.kind === 'focus'
                  ? 'Nguy hiểm — Thấu kính đang ở điểm hội tụ của tia laser'
                  : 'Nguy hiểm — Thấu kính đặt quá sát đèn laser'}
              </h3>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-red-100">
              {focusDanger.kind === 'focus' ? (
                <>
                  {dangerVictimLabel} đang nằm trong vùng tiêu điểm thật F&apos; của{' '}
                  {dangerSourceLabel} — cách F&apos; chỉ{' '}
                  <strong>{focusDanger.distanceCm.toFixed(1)} cm</strong> (trong bán kính
                  nguy hiểm {focusDanger.dangerRadiusCm.toFixed(1)} cm, f ={' '}
                  {focusDanger.focalLengthCm !== null
                    ? `+${focusDanger.focalLengthCm.toFixed(1)}`
                    : '?'}{' '}
                  cm). Tại đây chùm tia hội tụ thành điểm rất nhỏ nên mật độ công suất
                  lên tới khoảng <strong>{formatIntensity(focusDanger.intensityMwPerCm2)}</strong>{' '}
                  — gấp {dangerRatio.toFixed(0)} lần ngưỡng an toàn của kính (
                  {focusDanger.safeIntensityMwPerCm2} mW/cm²). Kính hấp thụ năng lượng,
                  nóng cục bộ, ứng suất nhiệt làm nứt lớp phủ và thủy tinh; trường hợp
                  nặng có thể vỡ, nổ tung và văng mảnh.
                </>
              ) : (
                <>
                  {dangerSourceLabel} đặt quá sát cửa phát tia laser — cách đầu vòi phát
                  gần nhất chỉ <strong>{focusDanger.distanceCm.toFixed(1)} cm</strong>.
                  Toàn bộ công suất dồn lên diện tích rất nhỏ của mặt kính (khoảng{' '}
                  <strong>{formatIntensity(focusDanger.intensityMwPerCm2)}</strong>), dễ
                  gây nóng cục bộ, nứt lớp phủ và thủy tinh, đồng thời dễ chạm, trầy
                  xước khi thao tác sát đèn.
                </>
              )}
            </p>
            <div className="mt-3 rounded-xl border border-red-400/70 bg-red-500/20 px-3 py-2 text-[13px] leading-relaxed">
              <strong className="text-red-100">Cách xử lý: </strong>
              <span className="text-white">
                {focusDanger.kind === 'focus'
                  ? 'Kéo thấu kính ra xa điểm hội tụ F\u2019 (khỏi vùng nguy hiểm) và/hoặc tắt bớt tia laser.'
                  : 'Kéo thấu kính ra xa đèn laser (cách cửa phát tia ít nhất 4 cm) và/hoặc tắt bớt tia laser.'}{' '}
                Không nhìn trực tiếp vào điểm hội tụ.
              </span>
            </div>
            {dangerOpticIsCracked && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-amber-400/70 bg-amber-500/15 px-3 py-2 text-left">
                <CrackGlyph />
                <p className="text-[12.5px] leading-relaxed text-amber-100">
                  <strong>Vết nứt đã xuất hiện trên bề mặt thấu kính</strong> do để quá
                  lâu trong vùng nguy hiểm (≥ 3 giây tích lũy). Hãy thay thấu kính mới
                  trước khi tiếp tục thí nghiệm — thấu kính nứt có thể vỡ thêm khi gặp
                  tia laser.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

    <div className="pointer-events-auto flex flex-col gap-2 rounded-2xl border border-slate-700/85 bg-[#0d1524]/96 p-3 text-slate-100 shadow-2xl max-w-[820px]">
      {/* Dải cảnh báo gọn trong panel (đề phòng overlay giữa màn hình bị che) */}
      {focusDanger && (
        <div
          role="alert"
          className="rounded-xl border-2 border-red-500 bg-red-950/90 px-3 py-2 text-[12px] leading-relaxed text-red-100"
        >
          <strong className="text-red-200">
            ⚠ Nguy hiểm: thấu kính đang trong vùng tiêu điểm / quá sát laser
          </strong>{' '}
          — {focusDanger.kind === 'focus'
            ? `cách tiêu điểm F' ${focusDanger.distanceCm.toFixed(1)} cm, mật độ công suất ${formatIntensity(focusDanger.intensityMwPerCm2)}. Kéo thấu kính ra xa F' và/hoặc tắt bớt tia laser.`
            : `cách cửa phát tia ${focusDanger.distanceCm.toFixed(1)} cm. Kéo thấu kính ra xa đèn laser và/hoặc tắt bớt tia laser.`}
          {dangerOpticIsCracked ? ' Thấu kính đã nứt — hãy thay kính mới.' : ''}
        </div>
      )}
      {selectedOpticIsCracked && !focusDanger && (
        <div className="rounded-xl border border-amber-400/70 bg-amber-500/15 px-3 py-2 text-[12px] leading-relaxed text-amber-100">
          <strong>Vết nứt đã xuất hiện trên thấu kính này</strong> do đã để quá lâu
          trong vùng tiêu điểm của tia laser. Hãy thay thấu kính mới trước khi tiếp
          tục thí nghiệm (nút “Đặt lại” sẽ xóa trạng thái nứt sau khi thay kính).
        </div>
      )}
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
              {isLaser ? 'Đèn Laser 3 Tia' : opticType ? DEVICE_LABELS[opticType] : 'Quang học 3D'}
            </h4>
            {isLaser ? (
              <span
                className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                  activeBeamCount > 0
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                    : 'border-slate-600/60 bg-slate-800/80 text-slate-300'
                }`}
              >
                {activeBeamCount > 0 ? `Đang bật ${activeBeamCount}/3 tia` : 'Đang tắt'}
              </span>
            ) : (
              <span className="rounded-md border border-sky-400/45 bg-sky-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-sky-200">
                n = {ior.toFixed(2)}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 truncate">
            {isLaser
              ? 'Bấm trực tiếp 3 công tắc đỏ trên thân đèn · Kéo thân đèn để di chuyển · Kéo vòng 360° để xoay'
              : 'Kéo khối kính để di chuyển trên mặt bàn · Kéo vòng chia độ 360° xung quanh để xoay góc'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!isLaser && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/90 px-2.5 py-1 text-[11.5px] font-mono tabular-nums">
              {opticType === 'prism' ? (
                opticSim?.metrics.kind === 'prism' && opticSim.metrics.hasHit ? (
                  <>
                    <span>
                      i₁=<strong className="text-sky-300">{opticSim.metrics.i1Deg?.toFixed(1)}°</strong>
                    </span>
                    <span className="text-slate-600">·</span>
                    {opticSim.metrics.totalInternalReflection ? (
                      <span className="font-sans font-bold text-amber-300">Phản xạ toàn phần</span>
                    ) : (
                      <>
                        <span>
                          i₂=
                          <strong className="text-rose-300">
                            {opticSim.metrics.i2Deg?.toFixed(1)}°
                          </strong>
                        </span>
                        <span className="text-slate-600">·</span>
                        <span>
                          D=
                          <strong className="text-white">
                            {opticSim.metrics.deviationDeg?.toFixed(1)}°
                          </strong>
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <span className="font-sans text-slate-300">Chưa có tia chiếu vào</span>
                )
              ) : focalCm !== null ? (
                <>
                  <span>
                    f ={' '}
                    <strong className={isConverging ? 'text-sky-300' : 'text-pink-300'}>
                      {focalCm > 0 ? '+' : ''}
                      {focalCm.toFixed(1)} cm
                    </strong>
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-sans text-slate-200">
                    {isConverging ? "Tiêu điểm thật F'" : "Tiêu điểm ảo F'"}
                  </span>
                </>
              ) : null}
            </div>
          )}

          {onFocusView && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
              <button
                type="button"
                onClick={() => onFocusView('overview')}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                Góc nhìn 3D
              </button>
              <button
                type="button"
                onClick={() => onFocusView('top-down')}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/20 transition-colors"
              >
                <Camera className="h-3.5 w-3.5" />
                Từ trên
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setExpandedTuning((v) => !v)}
            className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 transition-colors"
          >
            {expandedTuning ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" />
            )}
            <span>Thông số</span>
          </button>
        </div>
      </div>

      {/* Collapsible Sliders & Beam Switches */}
      {expandedTuning && (
        <div
          className={`grid gap-2.5 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3 py-2 ${
            !isLaser ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {!isLaser && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">
                  Chiết suất <span className="italic font-serif">n</span>
                </span>
                <span className="font-mono font-bold text-rose-400 tabular-nums">
                  {ior.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={1.33}
                max={2.0}
                step={0.01}
                value={ior}
                onChange={(e) =>
                  onUpdateState(instance.instanceId, {
                    laserOpticIor: parseFloat(e.target.value),
                  })
                }
                className="w-full accent-rose-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>1.33 (Nước)</span>
                <span>1.50 (Thủy tinh)</span>
                <span>2.00</span>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">
                {isLaser ? 'Góc xoay đèn laser' : 'Góc xoay khối kính'}
              </span>
              <span className="font-mono font-bold text-sky-300 tabular-nums">{currentDeg}°</span>
            </div>
            <input
              type="range"
              min={0}
              max={359}
              step={1}
              value={currentDeg}
              onChange={(e) => setDegAngle(parseFloat(e.target.value))}
              className="w-full accent-sky-400 cursor-pointer"
            />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDegAngle(currentDeg - 15)}
                className="flex-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 py-0.5 text-[10.5px] font-mono font-semibold text-slate-200"
              >
                -15°
              </button>
              <button
                type="button"
                onClick={() => setDegAngle(0)}
                className="px-2 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 py-0.5 text-[10.5px] font-mono font-semibold text-slate-300"
              >
                0°
              </button>
              <button
                type="button"
                onClick={() => setDegAngle(currentDeg + 15)}
                className="flex-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 py-0.5 text-[10.5px] font-mono font-semibold text-slate-200"
              >
                +15°
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Action Bar: Switches + Move/Rotate + Annotations/Dispersion + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {beamSourceInstance && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
              {([0, 1, 2] as const).map((idx) => {
                const on = beams[idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleToggleBeam(idx)}
                    className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      on
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    Tia {idx + 1}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleToggleAllBeams}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeBeamCount > 0
                    ? 'bg-slate-700 text-slate-200 hover:bg-slate-600'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                <Power className="h-3 w-3" />
                <span>{activeBeamCount === 3 ? 'Tắt hết' : 'Bật cả 3'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() =>
                onUpdateState(instance.instanceId, { laserInteractionMode: 'move' })
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                interactionMode === 'move'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Move className="h-3.5 w-3.5" />
              <span>Di chuyển</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateState(instance.instanceId, { laserInteractionMode: 'rotate' })
              }
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
                interactionMode === 'rotate'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Xoay 360°</span>
            </button>
          </div>

          {opticType === 'prism' && (
            <button
              type="button"
              onClick={() =>
                onUpdateState(instance.instanceId, {
                  laserWhiteDispersion: !whiteDispersion,
                })
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                whiteDispersion
                  ? 'border-transparent bg-gradient-to-r from-rose-600 via-amber-500 to-indigo-600 text-white'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Tán sắc trắng</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setDegAngle(0);
            // Đặt lại cũng xóa trạng thái nứt của thấu kính đang chọn (thay kính mới).
            clearDamageForInstance(instance.instanceId);
            onUpdateState(instance.instanceId, {
              laserInteractionMode: 'move',
              ...(isLaser
                ? { laserBeams: [false, false, false] }
                : {
                    laserOpticIor: 1.5,
                    laserShowAnnotations: false,
                    laserWhiteDispersion: false,
                  }),
            });
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-rose-700 hover:bg-rose-950/70 hover:text-rose-200 transition-colors"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Đặt lại</span>
        </button>
      </div>

      {/* Live Physics Conclusion */}
      <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3 py-1.5 text-[11.5px] leading-relaxed text-slate-200">
        {isLaser ? laserConclusion : opticConclusion}
      </div>
    </div>
    </>
  );
};
