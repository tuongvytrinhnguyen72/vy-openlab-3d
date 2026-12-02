import React, { useEffect, useState } from 'react';
import { Eye, Hand, Lock, RotateCcw, Unlock } from 'lucide-react';
import type { SceneInstance } from '../../domain/types';
import {
  getStandaloneDynamometerTelemetry,
  parseDynStandSlotIndex,
  type StandaloneDynamometerTelemetry,
} from '../../three-runtime/DynamometerStb3D';
import {
  DYNAMOMETER_SPECS,
  type DynamometerId,
} from '../../three-runtime/lucke/dynamometerConfig';

interface DynamometerStbControlsProps {
  instance: SceneInstance;
  archetype:
    | 'spring-dynamometer-stb-1n'
    | 'spring-dynamometer-stb-2-5n'
    | 'spring-dynamometer-stb-5n'
    | 'spring-dynamometer-stb-stand';
  allInstances: SceneInstance[];
  onUpdateState: (
    instanceId: string,
    patch: Partial<SceneInstance['instanceState']>,
  ) => void;
  onMountToStand?: (dynInstanceId: string) => void;
  onUnmountFromStand?: (dynInstanceId: string) => void;
  onUnmountAllFromStand?: (standInstanceId: string) => void;
  onFocusTarget: () => void;
}

function unitIdFromArchetype(
  arch: DynamometerStbControlsProps['archetype'],
): DynamometerId {
  if (arch === 'spring-dynamometer-stb-1n') return '1N';
  if (arch === 'spring-dynamometer-stb-2-5n') return '2.5N';
  return '5N';
}

export const DynamometerStbControls: React.FC<DynamometerStbControlsProps> = ({
  instance,
  archetype,
  allInstances,
  onUpdateState,
  onMountToStand,
  onUnmountFromStand,
  onUnmountAllFromStand,
  onFocusTarget,
}) => {
  const isStand = archetype === 'spring-dynamometer-stb-stand';
  const unitId = unitIdFromArchetype(archetype);
  const spec =
    DYNAMOMETER_SPECS.find((s) => s.id === unitId) ?? DYNAMOMETER_SPECS[0];

  const [telemetry, setTelemetry] = useState<StandaloneDynamometerTelemetry | null>(
    () => getStandaloneDynamometerTelemetry(instance.instanceId),
  );
  const [standSlotReadouts, setStandSlotReadouts] = useState<
    Array<{
      slotIndex: number;
      dynInstanceId: string | null;
      label: string;
      forceN: number;
    }>
  >([]);

  useEffect(() => {
    const refresh = () => {
      if (!isStand) {
        setTelemetry(getStandaloneDynamometerTelemetry(instance.instanceId));
      } else {
        const slots = [0, 1, 2].map((slotIndex) => {
          const mounted = allInstances.find(
            (cand) =>
              cand.visible &&
              cand.instanceState.attachedToInstanceId === instance.instanceId &&
              parseDynStandSlotIndex(cand.instanceState.attachmentSlot) ===
                slotIndex,
          );
          if (!mounted) {
            return {
              slotIndex,
              dynInstanceId: null,
              label: 'Trống',
              forceN: 0,
            };
          }
          const tel = getStandaloneDynamometerTelemetry(mounted.instanceId);
          return {
            slotIndex,
            dynInstanceId: mounted.instanceId,
            label: tel ? tel.unitId : mounted.customLabel || 'Lực kế',
            forceN: tel ? tel.forceN : 0,
          };
        });
        setStandSlotReadouts(slots);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 90);
    return () => window.clearInterval(timer);
  }, [instance.instanceId, isStand, allInstances]);

  if (isStand) {
    const mountedCount = standSlotReadouts.filter((s) => s.dynInstanceId).length;
    return (
      <div className="bg-slate-950/92 border border-amber-400/35 rounded-2xl px-3.5 py-2.5 shadow-2xl text-white flex flex-col gap-2 max-w-[590px] w-full pointer-events-auto">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-300/35 text-[10px] font-bold uppercase tracking-wider text-amber-300">
              Giá đỡ lực kế · 3 móc
            </span>
            <span className="text-[11px] text-slate-200 font-semibold">
              Đang treo {mountedCount}/3 lực kế
            </span>
          </div>

          <button
            type="button"
            onClick={onFocusTarget}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-[10.5px] font-semibold text-cyan-200 transition-colors cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            Soi giá đỡ
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {standSlotReadouts.map((slot) => (
            <div
              key={slot.slotIndex}
              className={`rounded-xl px-2.5 py-1.5 border flex items-center justify-between gap-1.5 ${
                slot.dynInstanceId
                  ? 'bg-emerald-500/12 border-emerald-400/45'
                  : 'bg-slate-900/80 border-white/10'
              }`}
            >
              <div className="flex flex-col leading-tight">
                <span className="text-[10px] font-bold text-slate-300">
                  Móc {slot.slotIndex + 1}
                </span>
                <span
                  className={`text-[10px] font-semibold ${
                    slot.dynInstanceId ? 'text-amber-300' : 'text-slate-400'
                  }`}
                >
                  {slot.label}
                </span>
              </div>
              {slot.dynInstanceId && (
                <span className="font-mono text-[11px] font-bold text-emerald-300">
                  {slot.forceN.toFixed(2)}N
                </span>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {mountedCount > 0 && (
              <button
                type="button"
                onClick={() => onUnmountAllFromStand?.(instance.instanceId)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Tháo tất cả xuống bàn
              </button>
            )}
          </div>
          <span className="text-[10px] text-slate-400">
            Kéo lực kế 1N / 2.5N / 5N lại gần khuyên phát sáng trên thanh ngang để treo
          </span>
        </div>
      </div>
    );
  }

  const holdForce = Boolean(instance.instanceState.dynStbHoldForce);
  const currentForceN = telemetry?.forceN ?? 0;
  const targetForceN =
    typeof instance.instanceState.dynStbTargetForceN === 'number'
      ? instance.instanceState.dynStbTargetForceN
      : currentForceN;
  const isMounted = Boolean(
    instance.instanceState.attachedToInstanceId &&
      parseDynStandSlotIndex(instance.instanceState.attachmentSlot) !== null,
  );
  const slotIdx = parseDynStandSlotIndex(instance.instanceState.attachmentSlot);
  const hasStandOnBench = allInstances.some(
    (c) =>
      c.visible &&
      c.instanceId !== instance.instanceId &&
      c.assetId === 'OL3D-EQP-DYN-STAND',
  );
  const nextToken = (instance.instanceState.dynStbActionToken ?? 0) + 1;
  const testForceVal = spec.maxForce <= 1.0 ? 0.5 : 1.0;

  const leastCount = Number((spec.maxForce / spec.totalTicks).toFixed(2));

  return (
    <div className="bg-slate-950/92 border border-amber-400/35 rounded-2xl px-3.5 py-2.5 shadow-2xl text-white flex flex-col gap-2 max-w-[590px] w-full pointer-events-auto">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-400/15 border border-amber-300/35 text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Lực kế STB {spec.label}
          </span>
          <span className="text-[10.5px] text-slate-300">
            GHĐ {spec.maxForce}N · ĐCNN {leastCount}N
          </span>
          <span
            className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-md border ${
              isMounted
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-slate-800 border-white/10 text-slate-300'
            }`}
          >
            {isMounted && slotIdx !== null
              ? `Treo móc ${slotIdx + 1}`
              : 'Nằm trên bàn'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] font-extrabold text-amber-300">
            F = {currentForceN.toFixed(2)} N
          </span>
          <button
            type="button"
            onClick={onFocusTarget}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-[10.5px] font-semibold text-cyan-200 transition-colors cursor-pointer"
          >
            <Eye className="w-3 h-3" />
            Soi cận cảnh
          </button>
        </div>
      </div>

      {/* Thanh kéo lực thử trực quan */}
      <div className="flex items-center gap-2.5 bg-slate-900/75 border border-white/10 rounded-xl px-2.5 py-1.5">
        <span className="text-[10.5px] font-semibold text-slate-300 whitespace-nowrap">
          Kéo lực (N):
        </span>
        <input
          type="range"
          min={0}
          max={spec.maxForce}
          step={leastCount}
          value={Math.min(spec.maxForce, Math.max(0, holdForce ? targetForceN : currentForceN))}
          onChange={(e) => {
            const val = Number(e.target.value);
            onUpdateState(instance.instanceId, {
              dynStbHoldForce: val > 0 ? true : holdForce,
              dynStbTargetForceN: val,
            });
          }}
          className="flex-1 accent-amber-400 cursor-pointer h-1.5"
        />
        <span className="font-mono text-[11px] font-bold text-amber-200 w-14 text-right">
          {currentForceN.toFixed(2)} N
        </span>
      </div>

      <div className="flex items-center justify-between gap-1.5 flex-wrap text-[11px]">
        <div className="flex items-center gap-1.5 flex-wrap">
          {!isMounted ? (
            <button
              type="button"
              onClick={() => onMountToStand?.(instance.instanceId)}
              title={
                hasStandOnBench
                  ? 'Treo lực kế lên móc trống trên giá đỡ'
                  : 'Cần có Giá đỡ lực kế trên bàn'
              }
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-semibold transition-colors cursor-pointer"
            >
              Treo lên giá đỡ
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onUnmountFromStand?.(instance.instanceId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Tháo xuống bàn
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateState(instance.instanceId, {
                dynStbHoldForce: true,
                dynStbTargetForceN: testForceVal,
                dynStbActionToken: nextToken,
                dynStbActionType: 'pull-test',
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-semibold transition-colors cursor-pointer"
          >
            <Hand className="w-3 h-3" />
            Kéo thử {testForceVal} N
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateState(instance.instanceId, {
                dynStbHoldForce: !holdForce,
                ...(!holdForce ? {} : { dynStbTargetForceN: 0 }),
              })
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-semibold transition-colors cursor-pointer ${
              holdForce
                ? 'bg-amber-400/25 border-amber-300/60 text-amber-100'
                : 'bg-slate-800/85 hover:bg-slate-700 border-white/15 text-slate-200'
            }`}
          >
            {holdForce ? (
              <Lock className="w-3 h-3 text-amber-300" />
            ) : (
              <Unlock className="w-3 h-3 text-slate-400" />
            )}
            Giữ lực: {holdForce ? 'Bật' : 'Tắt'}
          </button>

          {currentForceN > 0.01 && (
            <button
              type="button"
              onClick={() =>
                onUpdateState(instance.instanceId, {
                  dynStbHoldForce: false,
                  dynStbTargetForceN: 0,
                  dynStbActionToken: nextToken,
                  dynStbActionType: 'release-force',
                })
              }
              className="px-2 py-1 rounded-lg bg-slate-800/85 hover:bg-slate-700 border border-white/15 text-slate-200 font-semibold transition-colors cursor-pointer"
            >
              Thả về 0 N
            </button>
          )}
        </div>

        <span className="text-[10px] text-slate-400">
          Kéo móc dưới để đo lực • Kéo thân lên giá đỡ để treo
        </span>
      </div>
    </div>
  );
};
