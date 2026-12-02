export type OpticalDeviceType =
  | 'prism'
  | 'converging'
  | 'diverging'
  | 'plano-convex'
  | 'plano-concave';

export interface Vec2 {
  x: number;
  z: number;
}

export interface LaserState {
  x: number;
  z: number;
  angle: number; // radians, 0 = pointing +X
  beams: [boolean, boolean, boolean]; // [top (-Z), center (0), bottom (+Z)]
}

export interface OpticState {
  type: OpticalDeviceType;
  x: number;
  z: number;
  angle: number; // radians
  ior: number; // 1.33 - 2.00
}

export interface WorldLaserSource extends LaserState {
  id: string;
}

export interface WorldOpticElement extends OpticState {
  id: string;
  showAnnotations: boolean;
  whiteDispersion: boolean;
}

export interface WorldRayBounds {
  halfW: number;
  halfD: number;
}

export interface RaySegment {
  start: Vec2;
  end: Vec2;
  color: string;
  intensity: number;
  isVirtual?: boolean;
  isInside?: boolean;
  beamIndex: number;
}

export interface NormalGuide {
  point: Vec2;
  normal: Vec2; // unit outward normal
  length: number;
}

export interface AngleArc {
  center: Vec2;
  startAngle: number;
  endAngle: number;
  radius: number;
  label: string;
  color: string;
}

export interface LaserProjectedLabel {
  id: string;
  text: string;
  x: number; // bench local X (cm)
  z: number; // bench local Z (cm)
  y?: number; // bench local Y (cm)
  color?: string;
}

export interface PrismMetrics {
  kind: 'prism';
  hasHit: boolean;
  i1Deg: number | null;
  r1Deg: number | null;
  r2Deg: number | null;
  i2Deg: number | null;
  deviationDeg: number | null;
  totalInternalReflection: boolean;
}

export interface LensMetrics {
  kind: 'lens';
  focalLengthCm: number; // positive for converging, negative for diverging
  isConverging: boolean;
  passesThroughO: boolean;
  parallelAxis: boolean;
}

export type OpticalMetrics = PrismMetrics | LensMetrics;

export interface SimulationResult {
  segments: RaySegment[];
  virtualSegments: RaySegment[];
  normals: NormalGuide[];
  angleArcs: AngleArc[];
  labels: LaserProjectedLabel[];
  metrics: OpticalMetrics;
  conclusion: string;
}

export interface OpticInstanceSimulation {
  opticId: string;
  type: OpticalDeviceType;
  ior: number;
  metrics: OpticalMetrics;
  conclusion: string;
  showAnnotations: boolean;
  whiteDispersion: boolean;
}

export interface FocusMarker {
  x: number;
  z: number;
  colorHex: number;
}

export interface AxisLineSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface WorldSimulationResult {
  segments: RaySegment[];
  virtualSegments: RaySegment[];
  normals: NormalGuide[];
  angleArcs: AngleArc[];
  labels: LaserProjectedLabel[];
  axisLines: AxisLineSegment[];
  focusMarkers: FocusMarker[];
  perOptic: Record<string, OpticInstanceSimulation>;
  anyBeamHitOptic: boolean;
}

export type PresetId = 'hinh-4-4' | 'song-song' | 'hinh-5-8';
