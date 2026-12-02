import * as THREE from 'three';
import {
  DYNAMO_DIM,
  DYNAMOMETER_SPECS,
  LAB_STAND_DIM,
  type DynamometerId,
} from './lucke/dynamometerConfig';
import {
  createDynamometerUnit,
  createSharedDynamometerMaterials,
  type DynamometerInstance,
  type SharedDynamometerMaterials,
} from './lucke/dynamometerModel';
import { createLabStand, type LabStandAssembly } from './lucke/labStand';
import { createContactShadowTexture } from './lucke/textures';
import type { SceneInstance } from '../domain/types';

/**
 * Tỉ lệ quy đổi từ đơn vị nội bộ `lucke/` (10 cm / unit) sang mét thực tế trên bàn lab 3D:
 * - Giá đỡ cao 5.0 units * 0.09 = 45.0 cm
 * - Thân lực kế dài 2.05 units * 0.09 = 18.45 cm (tổng cả móc = 22.8 cm)
 */
export const DYNAMO_STB_WORLD_SCALE = 0.09;

/**
 * Độ lệch căn giữa giá đỡ quanh tâm (0, 0, 0) trên mặt bàn (`base-center`):
 * Đế từ -2.30..-0.80, thanh ngang tới +1.25 -> dịch +0.525 theo X, +0.30 theo Z.
 */
export const STAND_CENTER_OFFSET_X = 0.525;
export const STAND_CENTER_OFFSET_Z = 0.3;

export const DYN_STAND_HANG_ROOT_Y_M =
  (LAB_STAND_DIM.RING_HANG_Y - LAB_STAND_DIM.HOOK_PIVOT_Y) *
  DYNAMO_STB_WORLD_SCALE;

export function parseDynStandSlotIndex(
  slot: SceneInstance['instanceState']['attachmentSlot'] | string | undefined,
): number | null {
  if (slot === 'dyn-stand-slot-0') return 0;
  if (slot === 'dyn-stand-slot-1') return 1;
  if (slot === 'dyn-stand-slot-2') return 2;
  return null;
}

export function dynStandSlotFromIndex(
  index: number,
): 'dyn-stand-slot-0' | 'dyn-stand-slot-1' | 'dyn-stand-slot-2' {
  if (index === 0) return 'dyn-stand-slot-0';
  if (index === 1) return 'dyn-stand-slot-1';
  return 'dyn-stand-slot-2';
}

export function getStandSlotLocalOffsetM(slotIndex: number): [number, number, number] {
  const clampedIdx = THREE.MathUtils.clamp(
    Math.round(slotIndex),
    0,
    LAB_STAND_DIM.HANG_SLOTS_X.length - 1,
  );
  const xM =
    (LAB_STAND_DIM.HANG_SLOTS_X[clampedIdx] + STAND_CENTER_OFFSET_X) *
    DYNAMO_STB_WORLD_SCALE;
  const yM = DYN_STAND_HANG_ROOT_Y_M;
  const zM =
    (LAB_STAND_DIM.CROSSBAR_Z + STAND_CENTER_OFFSET_Z) *
    DYNAMO_STB_WORLD_SCALE;
  return [
    Number(xM.toFixed(4)),
    Number(yM.toFixed(4)),
    Number(zM.toFixed(4)),
  ];
}

export interface StandaloneDynamometerStbRuntime {
  assemblyRoot: THREE.Group;
  unit: DynamometerInstance;
  sharedMats: SharedDynamometerMaterials;
  tableShadowMesh: THREE.Mesh;
  tableShadowMat: THREE.MeshBasicMaterial;
  tableShadowTex: THREE.CanvasTexture;
  holdForce: boolean;
  lastActionToken: number;
  attachedStandId: string | null;
  attachedSlotIndex: number | null;
  dragPullAxisWorld: THREE.Vector3;
  dragStartProjM: number;
  dragStartExtension: number;
  lastWorldAnchor: THREE.Vector3;
}

export interface DynamometerStandStbRuntime {
  assemblyRoot: THREE.Group;
  labStand: LabStandAssembly;
  elapsedSec: number;
}

export interface StandaloneDynamometerTelemetry {
  unitId: DynamometerId;
  maxForce: number;
  leastCount: number;
  forceN: number;
  holdForce: boolean;
  mounted: boolean;
  slotIndex: number | null;
  standInstanceId: string | null;
}

const DYN_STB_UNIT_RUNTIME_KEY = 'dynamometerStbUnitRuntime';
const DYN_STB_STAND_RUNTIME_KEY = 'dynamometerStbStandRuntime';

const telemetryByInstance = new Map<string, StandaloneDynamometerTelemetry>();

// Scratch vectors for zero-allocation frame stepping & world queries
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();

function getSpecForId(unitId: DynamometerId) {
  return (
    DYNAMOMETER_SPECS.find((s) => s.id === unitId) ?? DYNAMOMETER_SPECS[0]
  );
}

export function getStandaloneDynamometerTelemetry(
  instanceId: string,
): StandaloneDynamometerTelemetry | null {
  return telemetryByInstance.get(instanceId) ?? null;
}

export function getStandaloneDynamometerRuntime(
  obj: THREE.Object3D | undefined | null,
): StandaloneDynamometerStbRuntime | null {
  if (!obj) return null;
  const direct = obj.userData?.[DYN_STB_UNIT_RUNTIME_KEY] as
    | StandaloneDynamometerStbRuntime
    | undefined;
  if (direct) return direct;
  for (const child of obj.children) {
    const nested = child.userData?.[DYN_STB_UNIT_RUNTIME_KEY] as
      | StandaloneDynamometerStbRuntime
      | undefined;
    if (nested) return nested;
  }
  return null;
}

export function getDynamometerStandRuntime(
  obj: THREE.Object3D | undefined | null,
): DynamometerStandStbRuntime | null {
  if (!obj) return null;
  const direct = obj.userData?.[DYN_STB_STAND_RUNTIME_KEY] as
    | DynamometerStandStbRuntime
    | undefined;
  if (direct) return direct;
  for (const child of obj.children) {
    const nested = child.userData?.[DYN_STB_STAND_RUNTIME_KEY] as
      | DynamometerStandStbRuntime
      | undefined;
    if (nested) return nested;
  }
  return null;
}

/**
 * Xây dựng một Lực kế lò xo STB độc lập (`1N`, `2.5N`, hoặc `5N`), nằm ngang gọn trên mặt bàn
 * (thang chia hướng lên +Y) khi chưa gắn lên giá đỡ, và treo thẳng đứng khi được móc vào Giá đỡ lực kế.
 */
export function buildStandaloneDynamometerStbModel(
  unitId: DynamometerId,
  isSoftwareGl = false,
): THREE.Group {
  const root = new THREE.Group();
  root.name = `SpringDynamometerStb_${unitId}`;

  const assemblyRoot = new THREE.Group();
  assemblyRoot.scale.setScalar(DYNAMO_STB_WORLD_SCALE);
  root.add(assemblyRoot);

  const spec = getSpecForId(unitId);
  const sharedMats = createSharedDynamometerMaterials();
  const maxAniso = isSoftwareGl ? 2 : 8;

  const tableShadowTex = createContactShadowTexture();
  const tableShadowMat = new THREE.MeshBasicMaterial({
    map: tableShadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const tableShadowGeo = new THREE.PlaneGeometry(0.62, 2.38);
  tableShadowGeo.rotateX(-Math.PI / 2);
  const tableShadowMesh = new THREE.Mesh(tableShadowGeo, tableShadowMat);
  tableShadowMesh.position.set(0, 0.004, 0.02);
  tableShadowMesh.raycast = () => {};
  assemblyRoot.add(tableShadowMesh);

  const unit = createDynamometerUnit(spec, sharedMats, maxAniso, {
    standalone: true,
  });
  assemblyRoot.add(unit.rootGroup);

  const runtime: StandaloneDynamometerStbRuntime = {
    assemblyRoot,
    unit,
    sharedMats,
    tableShadowMesh,
    tableShadowMat,
    tableShadowTex,
    holdForce: false,
    lastActionToken: 0,
    attachedStandId: null,
    attachedSlotIndex: null,
    dragPullAxisWorld: new THREE.Vector3(0, -1, 0),
    dragStartProjM: 0,
    dragStartExtension: 0,
    lastWorldAnchor: new THREE.Vector3(),
  };

  root.userData[DYN_STB_UNIT_RUNTIME_KEY] = runtime;
  return root;
}

/**
 * Xây dựng Giá đỡ thí nghiệm hỗ trợ lực kế (3 khuyên treo trên thanh ngang),
 * căn giữa quanh `base-center` tại `(0, 0, 0)`.
 */
export function buildDynamometerStandStbModel(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'DynamometerStandStb';

  const assemblyRoot = new THREE.Group();
  assemblyRoot.scale.setScalar(DYNAMO_STB_WORLD_SCALE);
  root.add(assemblyRoot);

  const labStand = createLabStand();
  labStand.group.position.set(STAND_CENTER_OFFSET_X, 0, STAND_CENTER_OFFSET_Z);
  assemblyRoot.add(labStand.group);

  const runtime: DynamometerStandStbRuntime = {
    assemblyRoot,
    labStand,
    elapsedSec: 0,
  };

  root.userData[DYN_STB_STAND_RUNTIME_KEY] = runtime;
  return root;
}

export function getStandSlotRingWorldPos(
  standObj: THREE.Object3D,
  slotIndex: number,
  out: THREE.Vector3,
): boolean {
  const rt = getDynamometerStandRuntime(standObj);
  if (!rt) return false;
  const slot = rt.labStand.slots[slotIndex];
  if (!slot) return false;
  rt.labStand.group.updateWorldMatrix(true, false);
  out.copy(slot.ringCenter).applyMatrix4(rt.labStand.group.matrixWorld);
  return true;
}

export function getStandSlotHangRootWorldPos(
  standObj: THREE.Object3D,
  slotIndex: number,
  out: THREE.Vector3,
): boolean {
  const rt = getDynamometerStandRuntime(standObj);
  if (!rt) return false;
  const slot = rt.labStand.slots[slotIndex];
  if (!slot) return false;
  rt.labStand.group.updateWorldMatrix(true, false);
  out
    .set(
      slot.hangPoint.x,
      slot.hangPoint.y - LAB_STAND_DIM.HOOK_PIVOT_Y,
      slot.hangPoint.z,
    )
    .applyMatrix4(rt.labStand.group.matrixWorld);
  return true;
}

export function syncStandaloneDynamometerFromInstanceState(
  instanceRoot: THREE.Object3D,
  state: SceneInstance['instanceState'] | undefined,
): void {
  const rt = getStandaloneDynamometerRuntime(instanceRoot);
  if (!rt || !state) return;

  rt.holdForce = Boolean(state.dynStbHoldForce);
  const standId = state.attachedToInstanceId ?? null;
  const slotIdx = parseDynStandSlotIndex(state.attachmentSlot);

  if (standId && slotIdx !== null) {
    const slotChanged =
      rt.attachedStandId !== standId || rt.attachedSlotIndex !== slotIdx;
    rt.attachedStandId = standId;
    rt.attachedSlotIndex = slotIdx;
    if (rt.unit.placement !== 'hanging' || rt.unit.hungSlotIndex !== slotIdx || slotChanged) {
      rt.unit.snapToSlot(slotIdx, 0.72);
    }
  } else {
    rt.attachedStandId = null;
    rt.attachedSlotIndex = null;
    if (rt.unit.placement === 'hanging') {
      rt.unit.returnToTable();
    }
  }

  if (
    typeof state.dynStbTargetForceN === 'number' &&
    Number.isFinite(state.dynStbTargetForceN) &&
    !rt.unit.isDragging
  ) {
    rt.unit.setTargetForce(state.dynStbTargetForceN, false);
  }

  const token =
    typeof state.dynStbActionToken === 'number' ? state.dynStbActionToken : 0;
  if (token > 0 && token !== rt.lastActionToken) {
    rt.lastActionToken = token;
    const actionType = state.dynStbActionType;
    if (actionType === 'pull-test') {
      const testForce = Math.min(rt.unit.spec.maxForce, 1.0);
      rt.unit.setTargetForce(testForce, false);
      rt.unit.swayVelZ += 0.25;
    } else if (actionType === 'release-force') {
      rt.unit.setTargetForce(0, false);
    } else if (actionType === 'reset-table') {
      rt.unit.setTargetForce(0, false);
      rt.unit.returnToTable();
    }
  }
}

export function beginStandaloneDynamometerHookDrag(
  obj: THREE.Object3D,
  worldPoint: THREE.Vector3,
): boolean {
  const rt = getStandaloneDynamometerRuntime(obj);
  if (!rt) return false;
  const { unit } = rt;

  unit.rootGroup.updateWorldMatrix(true, false);
  // Vector trục -Y của lực kế trong không gian thế giới (chiều kéo giãn lò xo)
  _tmpVecA.set(0, 0, 0).applyMatrix4(unit.rootGroup.matrixWorld);
  _tmpVecB.set(0, -1, 0).applyMatrix4(unit.rootGroup.matrixWorld);
  rt.dragPullAxisWorld.copy(_tmpVecB).sub(_tmpVecA);
  if (rt.dragPullAxisWorld.lengthSq() < 1e-6) {
    rt.dragPullAxisWorld.set(0, -1, 0);
  } else {
    rt.dragPullAxisWorld.normalize();
  }

  rt.dragStartProjM = worldPoint.dot(rt.dragPullAxisWorld);
  rt.dragStartExtension = unit.extension;
  rt.lastWorldAnchor.copy(worldPoint);
  unit.isDragging = true;
  unit.targetExtension = unit.extension;
  return true;
}

export function moveStandaloneDynamometerHookDrag(
  obj: THREE.Object3D,
  worldPoint: THREE.Vector3,
): void {
  const rt = getStandaloneDynamometerRuntime(obj);
  if (!rt || !rt.unit.isDragging) return;
  const { unit } = rt;

  const projM = worldPoint.dot(rt.dragPullAxisWorld);
  const deltaLucke = (projM - rt.dragStartProjM) / DYNAMO_STB_WORLD_SCALE;
  unit.targetExtension = THREE.MathUtils.clamp(
    rt.dragStartExtension + deltaLucke,
    0,
    DYNAMO_DIM.L_SCALE,
  );

  // Truyền xung dao động ngang nhẹ cho con lắc nếu đang treo trên giá đỡ
  if (unit.placement === 'hanging') {
    const dxWorld = worldPoint.x - rt.lastWorldAnchor.x;
    const dzWorld = worldPoint.z - rt.lastWorldAnchor.z;
    unit.swayVelZ = THREE.MathUtils.clamp(
      unit.swayVelZ + dxWorld * 22.0,
      -1.8,
      1.8,
    );
    unit.swayVelX = THREE.MathUtils.clamp(
      unit.swayVelX - dzWorld * 22.0,
      -1.8,
      1.8,
    );
  }
  rt.lastWorldAnchor.copy(worldPoint);
}

export function endStandaloneDynamometerHookDrag(obj: THREE.Object3D): number {
  const rt = getStandaloneDynamometerRuntime(obj);
  if (!rt) return 0;
  rt.unit.isDragging = false;
  const forceN = rt.unit.getForce();
  if (!rt.holdForce) {
    rt.unit.targetExtension = 0;
  }
  return Number(forceN.toFixed(3));
}

export function stepStandaloneDynamometerWorld(
  entries: ReadonlyArray<{ instance: SceneInstance; object: THREE.Object3D }>,
  dt: number,
): boolean {
  let anyActive = false;
  const clampedDt = Math.min(dt, 0.05);

  for (const { instance, object } of entries) {
    const rt = getStandaloneDynamometerRuntime(object);
    if (!rt) continue;

    const { unit } = rt;
    const moved = unit.stepTransform(clampedDt);
    const physMoved = unit.stepPhysics(clampedDt, rt.holdForce);
    if (moved || physMoved || unit.isDragging) {
      anyActive = true;
    }

    const isOnTable = unit.placement === 'table';
    rt.tableShadowMesh.visible = isOnTable;
    if (isOnTable) {
      const distFromRest =
        Math.abs(unit.rootGroup.position.x - unit.restPos.x) +
        Math.abs(unit.rootGroup.position.y - unit.restPos.y) +
        Math.abs(unit.rootGroup.position.z - unit.restPos.z);
      rt.tableShadowMat.opacity = Math.max(0.06, 0.52 - distFromRest * 0.25);
    }

    telemetryByInstance.set(instance.instanceId, {
      unitId: unit.id,
      maxForce: unit.spec.maxForce,
      leastCount: Number((unit.spec.maxForce / unit.spec.totalTicks).toFixed(2)),
      forceN: Number(unit.getForce().toFixed(3)),
      holdForce: rt.holdForce,
      mounted: unit.placement === 'hanging',
      slotIndex: unit.hungSlotIndex,
      standInstanceId: rt.attachedStandId,
    });
  }

  return anyActive;
}

export function stepDynamometerStandWorld(
  stands: ReadonlyArray<{ instance: SceneInstance; object: THREE.Object3D }>,
  allInstances: ReadonlyArray<SceneInstance>,
  dragInfo: {
    isDraggingDynamometer: boolean;
    hoveredStandId: string | null;
    hoveredSlotIndex: number | null;
  },
  dt: number,
): boolean {
  let anyGlowing = false;
  const clampedDt = Math.min(dt, 0.05);

  for (const { instance, object } of stands) {
    const rt = getDynamometerStandRuntime(object);
    if (!rt) continue;

    rt.elapsedSec += clampedDt;
    const occupiedSlots = new Set<number>();
    for (const cand of allInstances) {
      if (
        cand.visible &&
        cand.instanceState.attachedToInstanceId === instance.instanceId
      ) {
        const sIdx = parseDynStandSlotIndex(cand.instanceState.attachmentSlot);
        if (sIdx !== null) {
          occupiedSlots.add(sIdx);
        }
      }
    }

    const snapSlot =
      dragInfo.hoveredStandId === instance.instanceId
        ? dragInfo.hoveredSlotIndex
        : null;

    rt.labStand.updateRingHighlights(
      dragInfo.isDraggingDynamometer,
      snapSlot,
      occupiedSlots,
      rt.elapsedSec,
    );

    if (dragInfo.isDraggingDynamometer && occupiedSlots.size < 3) {
      anyGlowing = true;
    }
  }

  return anyGlowing;
}

export function getDynamometerUnitHookWorldAnchor(
  obj: THREE.Object3D,
  out: THREE.Vector3,
): boolean {
  const rt = getStandaloneDynamometerRuntime(obj);
  if (!rt) return false;
  rt.unit.rootGroup.updateWorldMatrix(true, false);
  _tmpVecC.set(0, -0.15, 0);
  out.copy(_tmpVecC).applyMatrix4(rt.unit.rootGroup.matrixWorld);
  return true;
}

export function getDynamometerStandWorldAnchor(
  standObj: THREE.Object3D,
  out: THREE.Vector3,
): boolean {
  const rt = getDynamometerStandRuntime(standObj);
  if (!rt) return false;
  rt.assemblyRoot.updateWorldMatrix(true, false);
  _tmpVecC.set(0.25, 2.35, 0.05);
  out.copy(_tmpVecC).applyMatrix4(rt.assemblyRoot.matrixWorld);
  return true;
}
