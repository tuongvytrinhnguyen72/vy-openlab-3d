import * as THREE from 'three';
import { SceneInstance } from '../domain/types';

/**
 * OPENLAB 3D — BỘ DỤNG CỤ THÍ NGHIỆM TẦN SỐ NGUỒN ÂM & ĐỘ CAO ÂM (TÁCH RIÊNG 7 DỤNG CỤ)
 *
 * Đồ họa 3D, vật liệu PBR, kết cấu CanvasTexture, bộ tổng hợp Web Audio và vật lý sóng CRT
 * được bảo toàn nguyên bản từ dự án thí nghiệm Âm thoa – Hộp cộng hưởng – Micro – Dao động kí,
 * tách thành 7 dụng cụ độc lập tương tác trực tiếp bằng thao tác kéo thả chuột trên bàn 3D:
 *  1. Giá 4 âm thoa (C3 → C6) (`acoustic-fork-rack`)
 *  2. Hộp cộng hưởng (1 lỗ) (`acoustic-resonance-box`)
 *  3. Búa cao su (`acoustic-rubber-mallet`)
 *  4. Micro thu âm (`acoustic-microphone`)
 *  5. Giá đỡ micro (`acoustic-mic-stand`)
 *  6. Dao động kí (`acoustic-oscilloscope`)
 *  7. Cáp BNC → CH1 INPUT (`acoustic-bnc-cable`)
 *
 * Quy ước tỉ lệ:
 *  - Không gian nội bộ dụng cụ: 1 unit = 10.5 cm
 *  - Hệ số chuyển sang mét của OpenLab 3D: ACOUSTIC_WORLD_SCALE = 0.105
 */

export const ACOUSTIC_WORLD_SCALE = 0.105;

export const HORIZONTAL_DIVISIONS = 10;
export const VERTICAL_DIVISIONS = 8;
export const LOCKED_TIMEBASE_MS = 1.5625; // 10 ô = 15.625 ms -> C3=2, C4=4, C5=8, C6=16 chu kì!

export const TIMEBASE_OPTIONS_MS = [0.5, 1.0, 1.5625, 2.0, 5.0, 10.0] as const;
export const GAIN_OPTIONS_V = [0.5, 1.0, 2.0, 5.0] as const;

export type AcousticForkId = 'c3_128' | 'c4_256' | 'c5_512' | 'c6_1024';

export const STANDARD_FORK_IDS: AcousticForkId[] = [
  'c3_128',
  'c4_256',
  'c5_512',
  'c6_1024',
];

export interface AcousticForkSpec {
  id: AcousticForkId;
  code: string;
  label: string;
  frequencyHz: number;
  tineHeight: number;
  tineWidth: number;
  uSpread: number;
  collarHex: number;
  rackSlotX: number;
}

export const ACOUSTIC_FORK_SPECS: Record<AcousticForkId, AcousticForkSpec> = {
  c3_128: {
    id: 'c3_128',
    code: 'C3',
    label: 'C3 · 128 Hz (Trầm)',
    frequencyHz: 128,
    tineHeight: 1.72,
    tineWidth: 0.118,
    uSpread: 0.24,
    collarHex: 0x4f46e5,
    rackSlotX: -1.11,
  },
  c4_256: {
    id: 'c4_256',
    code: 'C4',
    label: 'C4 · 256 Hz (Chuẩn)',
    frequencyHz: 256,
    tineHeight: 1.34,
    tineWidth: 0.098,
    uSpread: 0.215,
    collarHex: 0x0284c7,
    rackSlotX: -0.37,
  },
  c5_512: {
    id: 'c5_512',
    code: 'C5',
    label: 'C5 · 512 Hz (Bổng)',
    frequencyHz: 512,
    tineHeight: 0.96,
    tineWidth: 0.084,
    uSpread: 0.19,
    collarHex: 0x059669,
    rackSlotX: 0.37,
  },
  c6_1024: {
    id: 'c6_1024',
    code: 'C6',
    label: 'C6 · 1024 Hz (Rất bổng)',
    frequencyHz: 1024,
    tineHeight: 0.62,
    tineWidth: 0.072,
    uSpread: 0.168,
    collarHex: 0xd97706,
    rackSlotX: 1.11,
  },
};

export type AcousticSubPartKind =
  | 'fork'
  | 'fork-rack-base'
  | 'resonance-box'
  | 'mallet-striker'
  | 'mallet-cradle'
  | 'scope-gain-knob'
  | 'scope-timebase-knob'
  | 'scope-power-btn'
  | 'scope-screen'
  | 'scope-ch1-bnc'
  | 'scope-body'
  | 'bnc-plug-mic'
  | 'bnc-plug-scope'
  | 'bnc-cable-body';

export const MIC_YOKE_LOCAL_Y_M = 1.84 * ACOUSTIC_WORLD_SCALE;
export const FORK_MOUNT_LOCAL_Y = 0.58; // local inner units inside ResonanceBox

// ============================================================================
// 1. WEB AUDIO ACOUSTIC ENGINE (Exact pure sine + 6.27x strike clang transient)
// ============================================================================

class AcousticLabAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private harmonicOsc: OscillatorNode | null = null;
  private mainGain: GainNode | null = null;
  private harmonicGain: GainNode | null = null;
  private isPlaying = false;
  private currentFreq = 256;
  private isMuted = false;
  private userVolume = 0.28;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startTone(
    fSource: number,
    muted: boolean,
    volume = 0.28,
    envelopeScale = 1.0,
  ): boolean {
    this.currentFreq = fSource;
    this.isMuted = muted;
    this.userVolume = Math.max(0, Math.min(1, volume));
    if (fSource < 20 || fSource > 20000) {
      this.stopTone();
      return false;
    }
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const now = ctx.currentTime;

    if (!this.isPlaying || !this.osc || !this.mainGain) {
      this.stopTone();
      const osc = ctx.createOscillator();
      const harmonicOsc = ctx.createOscillator();
      const mainGain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(fSource, now);

      harmonicOsc.type = 'sine';
      harmonicOsc.frequency.setValueAtTime(fSource * 6.27, now);

      const targetGain = this.isMuted
        ? 0
        : this.userVolume * 0.35 * envelopeScale;
      mainGain.gain.setValueAtTime(0.0001, now);
      mainGain.gain.linearRampToValueAtTime(
        Math.max(0.0001, targetGain),
        now + 0.03,
      );

      const pingGain = this.isMuted ? 0 : this.userVolume * 0.045;
      harmonicGain.gain.setValueAtTime(Math.max(0.0001, pingGain), now);
      harmonicGain.gain.exponentialRampToValueAtTime(0.00001, now + 0.18);

      osc.connect(mainGain);
      harmonicOsc.connect(harmonicGain);
      mainGain.connect(ctx.destination);
      harmonicGain.connect(ctx.destination);

      osc.start(now);
      harmonicOsc.start(now);

      this.osc = osc;
      this.harmonicOsc = harmonicOsc;
      this.mainGain = mainGain;
      this.harmonicGain = harmonicGain;
      this.isPlaying = true;
    } else {
      this.osc.frequency.setTargetAtTime(fSource, now, 0.01);
      if (this.harmonicOsc && this.harmonicGain) {
        this.harmonicOsc.frequency.setValueAtTime(fSource * 6.27, now);
        const pingGain = this.isMuted ? 0 : this.userVolume * 0.04;
        this.harmonicGain.gain.cancelScheduledValues(now);
        this.harmonicGain.gain.setValueAtTime(
          Math.max(0.0001, pingGain),
          now,
        );
        this.harmonicGain.gain.exponentialRampToValueAtTime(
          0.00001,
          now + 0.16,
        );
      }
      const targetGain = this.isMuted
        ? 0
        : this.userVolume * 0.35 * envelopeScale;
      this.mainGain.gain.cancelScheduledValues(now);
      this.mainGain.gain.setTargetAtTime(targetGain, now, 0.02);
    }
    return true;
  }

  public updateParameters(
    fSource: number,
    muted: boolean,
    envelopeScale: number,
  ): void {
    this.currentFreq = fSource;
    this.isMuted = muted;
    if (!this.isPlaying || !this.ctx || !this.osc || !this.mainGain) return;
    const now = this.ctx.currentTime;
    this.osc.frequency.setTargetAtTime(fSource, now, 0.008);
    const effectiveGain = this.isMuted
      ? 0
      : this.userVolume * 0.35 * Math.max(0, Math.min(1.5, envelopeScale));
    this.mainGain.gain.setTargetAtTime(effectiveGain, now, 0.025);
  }

  public stopTone(): void {
    if (this.osc) {
      try {
        this.osc.stop();
        this.osc.disconnect();
      } catch {
        // ignore
      }
      this.osc = null;
    }
    if (this.harmonicOsc) {
      try {
        this.harmonicOsc.stop();
        this.harmonicOsc.disconnect();
      } catch {
        // ignore
      }
      this.harmonicOsc = null;
    }
    if (this.mainGain) {
      try {
        this.mainGain.disconnect();
      } catch {
        // ignore
      }
      this.mainGain = null;
    }
    if (this.harmonicGain) {
      try {
        this.harmonicGain.disconnect();
      } catch {
        // ignore
      }
      this.harmonicGain = null;
    }
    this.isPlaying = false;
  }

  public isActive(): boolean {
    return this.isPlaying;
  }

  public getCurrentFrequency(): number {
    return this.currentFreq;
  }
}

export const acousticLabAudio = new AcousticLabAudioEngine();

// ============================================================================
// 2. SHARED PROCEDURAL TEXTURE PACK (Verbatim from labEquipmentTextures.ts)
// ============================================================================

interface SharedAcousticTextures {
  pineMap: THREE.CanvasTexture;
  pineBump: THREE.CanvasTexture;
  brushedSteelBump: THREE.CanvasTexture;
  foamMap: THREE.CanvasTexture;
  foamBump: THREE.CanvasTexture;
  micColumnMap: THREE.CanvasTexture;
  scopeFrontPanelMap: THREE.CanvasTexture;
  rackLabelsMap: THREE.CanvasTexture;
}

let cachedSharedTextures: SharedAcousticTextures | null = null;

function seededNoise(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function getSharedAcousticTextures(maxAniso = 4): SharedAcousticTextures {
  if (cachedSharedTextures) return cachedSharedTextures;

  const makeTex = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
    clamp = false,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  };

  // 1. Golden Honey Pine Wood (Resonance Box, Fork Rack & Mallet Handle)
  const pineCanvas = document.createElement('canvas');
  pineCanvas.width = 512;
  pineCanvas.height = 512;
  const pCtx = pineCanvas.getContext('2d')!;
  const pineBumpCanvas = document.createElement('canvas');
  pineBumpCanvas.width = 512;
  pineBumpCanvas.height = 512;
  const pbCtx = pineBumpCanvas.getContext('2d')!;

  pCtx.fillStyle = '#cf8f37';
  pCtx.fillRect(0, 0, 512, 512);
  pbCtx.fillStyle = '#808080';
  pbCtx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y++) {
    const grain =
      Math.sin(y * 0.08 + Math.sin(y * 0.02) * 3.0) * 0.65 +
      Math.sin(y * 0.27) * 0.35;
    const r = Math.round(208 + grain * 24);
    const g = Math.round(145 + grain * 22);
    const b = Math.round(58 + grain * 14);
    pCtx.fillStyle = `rgb(${r},${g},${b})`;
    pCtx.fillRect(0, y, 512, 1);

    const bv = Math.round(128 + grain * 28);
    pbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    pbCtx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 320; i++) {
    const sx = seededNoise(i, 31) * 512;
    const sy = seededNoise(i, 37) * 512;
    const len = 50 + seededNoise(i, 41) * 200;
    pCtx.strokeStyle =
      i % 3 === 0 ? 'rgba(130, 74, 18, 0.25)' : 'rgba(245, 198, 118, 0.18)';
    pCtx.lineWidth = 1 + seededNoise(i, 43) * 1.5;
    pCtx.beginPath();
    pCtx.moveTo(sx, sy);
    pCtx.lineTo(sx + len, sy + (seededNoise(i, 47) - 0.5) * 4);
    pCtx.stroke();
  }
  const pineMap = makeTex(pineCanvas, true, 1, 1);
  const pineBump = makeTex(pineBumpCanvas, false, 1, 1);

  // 2. Brushed Stainless Steel Bump Map (Tuning Forks)
  const steelCanvas = document.createElement('canvas');
  steelCanvas.width = 256;
  steelCanvas.height = 256;
  const sCtx = steelCanvas.getContext('2d')!;
  sCtx.fillStyle = '#808080';
  sCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x++) {
    const v = Math.round(115 + seededNoise(x, 53) * 30);
    sCtx.fillStyle = `rgb(${v},${v},${v})`;
    sCtx.fillRect(x, 0, 1, 256);
  }
  const brushedSteelBump = makeTex(steelCanvas, false, 2, 2);

  // 3. Micro-Porous Charcoal Acoustic Foam (Microphone Windscreen)
  const foamCanvas = document.createElement('canvas');
  foamCanvas.width = 256;
  foamCanvas.height = 256;
  const fCtx = foamCanvas.getContext('2d')!;
  const foamBumpCanvas = document.createElement('canvas');
  foamBumpCanvas.width = 256;
  foamBumpCanvas.height = 256;
  const fbCtx = foamBumpCanvas.getContext('2d')!;

  fCtx.fillStyle = '#12151b';
  fCtx.fillRect(0, 0, 256, 256);
  fbCtx.fillStyle = '#808080';
  fbCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const px = seededNoise(i, 61) * 256;
    const py = seededNoise(i, 67) * 256;
    const rad = 0.7 + seededNoise(i, 71) * 1.4;
    const shade = seededNoise(i, 73) > 0.5 ? '#07080b' : '#1d222c';
    fCtx.fillStyle = shade;
    fCtx.beginPath();
    fCtx.arc(px, py, rad, 0, Math.PI * 2);
    fCtx.fill();

    const bv = seededNoise(i, 73) > 0.5 ? 45 : 205;
    fbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    fbCtx.beginPath();
    fbCtx.arc(px, py, rad, 0, Math.PI * 2);
    fbCtx.fill();
  }
  const foamMap = makeTex(foamCanvas, true, 3, 3);
  const foamBump = makeTex(foamBumpCanvas, false, 3, 3);

  // 4. Microphone Column Branding Decal ("SHURE LAB")
  const micColCanvas = document.createElement('canvas');
  micColCanvas.width = 256;
  micColCanvas.height = 512;
  const mcCtx = micColCanvas.getContext('2d')!;
  mcCtx.fillStyle = '#14171f';
  mcCtx.fillRect(0, 0, 256, 512);
  mcCtx.save();
  mcCtx.translate(128, 256);
  mcCtx.rotate(Math.PI * 0.5);
  mcCtx.font = 'bold 34px "Outfit", sans-serif';
  mcCtx.fillStyle = '#cbd5e1';
  mcCtx.textAlign = 'center';
  mcCtx.textBaseline = 'middle';
  mcCtx.fillText('SHURE LAB', 0, 0);
  mcCtx.restore();
  const micColumnMap = makeTex(micColCanvas, true, 1, 1, true);

  // 5. High-DPI Benchtop Oscilloscope Silkscreen Front Panel (1400x900)
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 1400;
  panelCanvas.height = 900;
  const fp = panelCanvas.getContext('2d')!;

  const panelGrad = fp.createLinearGradient(0, 0, 0, 900);
  panelGrad.addColorStop(0, '#cfd6df');
  panelGrad.addColorStop(1, '#b6c0cc');
  fp.fillStyle = panelGrad;
  fp.fillRect(0, 0, 1400, 900);

  for (let y = 0; y < 900; y += 2) {
    fp.fillStyle =
      y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.04)';
    fp.fillRect(0, y, 1400, 1);
  }

  fp.fillStyle = '#1e293b';
  fp.fillRect(28, 22, 1344, 56);
  fp.fillStyle = '#0284c7';
  fp.fillRect(28, 74, 1344, 4);

  fp.font = '800 26px "Outfit", sans-serif';
  fp.fillStyle = '#38bdf8';
  fp.fillText('TEK-LAB', 48, 58);
  fp.font = '700 24px "IBM Plex Mono", monospace';
  fp.fillStyle = '#f8fafc';
  fp.fillText('2235 · 100MHz DUAL-TRACE OSCILLOSCOPE', 180, 58);
  fp.font = '600 18px "IBM Plex Mono", monospace';
  fp.fillStyle = '#94a3b8';
  fp.fillText('VẬT LÍ ÂM HỌC · HÌNH 13.4', 1070, 57);

  fp.fillStyle = '#334155';
  fp.beginPath();
  fp.roundRect(32, 96, 756, 624, 16);
  fp.fill();

  fp.fillStyle = '#cbd5e1';
  fp.strokeStyle = '#475569';
  fp.lineWidth = 3;
  fp.beginPath();
  fp.roundRect(32, 738, 756, 136, 12);
  fp.fill();
  fp.stroke();

  fp.fillStyle = '#0f172a';
  fp.font = '700 20px "IBM Plex Mono", monospace';
  fp.fillText('ILLUM', 82, 770);
  fp.fillText('FOCUS', 228, 770);
  fp.fillText('INTEN', 376, 770);
  fp.fillText('POWER', 640, 770);

  const drawSectionBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    header: string,
    headerBg = '#1e293b',
  ) => {
    fp.fillStyle = '#dce2ea';
    fp.strokeStyle = '#334155';
    fp.lineWidth = 3;
    fp.beginPath();
    fp.roundRect(x, y, w, h, 10);
    fp.fill();
    fp.stroke();

    fp.fillStyle = headerBg;
    fp.beginPath();
    fp.roundRect(x, y, w, 34, [10, 10, 0, 0]);
    fp.fill();

    fp.fillStyle = '#f8fafc';
    fp.font = '700 18px "IBM Plex Mono", monospace';
    fp.textAlign = 'center';
    fp.fillText(header, x + w * 0.5, y + 23);
    fp.textAlign = 'left';
  };

  drawSectionBox(812, 96, 276, 560, 'VERTICAL · CH1 / CH2', '#1e293b');
  drawSectionBox(1104, 96, 268, 355, 'HORIZONTAL · TIMEBASE', '#0f4c81');
  drawSectionBox(1104, 468, 268, 188, 'TRIGGER · MODE', '#1e293b');
  drawSectionBox(
    812,
    672,
    560,
    202,
    'SIGNAL INPUTS (1MΩ 25pF 400V MAX)',
    '#0f172a',
  );

  const drawDialTicks = (
    cx: number,
    cy: number,
    radius: number,
    labels: string[],
    accentColor = '#0f172a',
  ) => {
    const count = labels.length;
    const startAngle = -Math.PI * 0.78;
    const endAngle = Math.PI * 0.78;
    fp.strokeStyle = accentColor;
    fp.fillStyle = '#0f172a';
    fp.font = '700 15px "IBM Plex Mono", monospace';
    fp.textAlign = 'center';
    fp.textBaseline = 'middle';
    for (let i = 0; i < count; i++) {
      const a =
        startAngle + (i / (count - 1)) * (endAngle - startAngle) - Math.PI * 0.5;
      const x1 = cx + Math.cos(a) * (radius + 4);
      const y1 = cy + Math.sin(a) * (radius + 4);
      const x2 = cx + Math.cos(a) * (radius + 14);
      const y2 = cy + Math.sin(a) * (radius + 14);
      fp.lineWidth = 3;
      fp.beginPath();
      fp.moveTo(x1, y1);
      fp.lineTo(x2, y2);
      fp.stroke();

      const lx = cx + Math.cos(a) * (radius + 29);
      const ly = cy + Math.sin(a) * (radius + 29);
      fp.fillText(labels[i], lx, ly);
    }
    fp.textAlign = 'left';
    fp.textBaseline = 'alphabetic';
  };

  fp.fillStyle = '#0f172a';
  fp.font = '700 17px "IBM Plex Mono", monospace';
  fp.textAlign = 'center';
  fp.fillText('CH1 VOLTS/DIV', 950, 260);
  fp.fillText('POSITION', 882, 165);
  fp.fillText('POSITION', 1018, 165);
  fp.fillText('CH2 VOLTS/DIV', 950, 500);
  fp.textAlign = 'left';

  drawDialTicks(950, 360, 54, ['5V', '2V', '1V', '.5', '.2', '.1'], '#059669');
  drawDialTicks(950, 575, 42, ['5V', '2V', '1V', '.5', '.2'], '#334155');

  fp.fillStyle = '#0f4c81';
  fp.font = '700 18px "IBM Plex Mono", monospace';
  fp.textAlign = 'center';
  fp.fillText('TIME / DIV', 1238, 224);
  fp.fillStyle = '#0f172a';
  fp.font = '700 16px "IBM Plex Mono", monospace';
  fp.fillText('H-POS', 1238, 152);
  fp.fillText('LEVEL', 1238, 526);
  fp.textAlign = 'left';

  drawDialTicks(
    1238,
    325,
    56,
    ['10m', '5m', '2m', '1m', '.5m', '.2m'],
    '#0284c7',
  );

  fp.fillStyle = '#0f172a';
  fp.font = '700 15px "IBM Plex Mono", monospace';
  fp.fillText('AUTO', 1130, 628);
  fp.fillText('NORM', 1210, 628);
  fp.fillText('CH1', 1298, 628);

  fp.fillStyle = '#0f172a';
  fp.font = '800 19px "IBM Plex Mono", monospace';
  fp.textAlign = 'center';
  fp.fillText('CH1 INPUT', 908, 742);
  fp.fillText('CH2 INPUT', 1094, 742);
  fp.fillText('EXT TRIG', 1280, 742);
  fp.font = '600 14px "IBM Plex Mono", monospace';
  fp.fillStyle = '#334155';
  fp.fillText('MICRO INPUT', 908, 855);
  fp.fillText('GND', 1188, 855);
  fp.textAlign = 'left';

  const scopeFrontPanelMap = makeTex(panelCanvas, true, 1, 1, true);

  // 6. Wooden Tuning Fork Rack Front Frequency Strip (2048x128)
  const rackCanvas = document.createElement('canvas');
  rackCanvas.width = 2048;
  rackCanvas.height = 128;
  const rkCtx = rackCanvas.getContext('2d')!;
  rkCtx.fillStyle = '#0f172a';
  rkCtx.fillRect(0, 0, 2048, 128);
  rkCtx.strokeStyle = '#64748b';
  rkCtx.lineWidth = 4;
  rkCtx.strokeRect(4, 4, 2040, 120);

  const rackSlotSpecs = [
    { code: 'C3', hz: '128 Hz', color: '#818cf8' },
    { code: 'C4', hz: '256 Hz', color: '#38bdf8' },
    { code: 'C5', hz: '512 Hz', color: '#34d399' },
    { code: 'C6', hz: '1024 Hz', color: '#fbbf24' },
  ];
  rackSlotSpecs.forEach((slot, idx) => {
    const cx = idx * 512 + 256;
    if (idx > 0) {
      rkCtx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      rkCtx.lineWidth = 2;
      rkCtx.beginPath();
      rkCtx.moveTo(idx * 512, 12);
      rkCtx.lineTo(idx * 512, 116);
      rkCtx.stroke();
    }
    rkCtx.textAlign = 'center';
    rkCtx.font = '800 32px "IBM Plex Mono", monospace';
    rkCtx.fillStyle = slot.color;
    rkCtx.fillText(slot.code, cx, 48);

    rkCtx.font = '700 38px "IBM Plex Mono", monospace';
    rkCtx.fillStyle = '#f8fafc';
    rkCtx.fillText(slot.hz, cx, 98);
  });
  rkCtx.textAlign = 'left';
  const rackLabelsMap = makeTex(rackCanvas, true, 1, 1, true);

  cachedSharedTextures = {
    pineMap,
    pineBump,
    brushedSteelBump,
    foamMap,
    foamBump,
    micColumnMap,
    scopeFrontPanelMap,
    rackLabelsMap,
  };
  return cachedSharedTextures;
}

function tagSubPart(
  obj: THREE.Object3D,
  part: AcousticSubPartKind,
  extra?: { forkId?: AcousticForkId },
): void {
  obj.traverse((child) => {
    child.userData.acousticSubPart = part;
    if (extra?.forkId) {
      child.userData.acousticForkId = extra.forkId;
    }
  });
}

// ============================================================================
// 3. RUNTIME INTERFACES & TELEMETRY REGISTRY
// ============================================================================

export interface ForkHandle {
  id: AcousticForkId;
  forkGroup: THREE.Group;
  leftTinePivot: THREE.Group;
  rightTinePivot: THREE.Group;
  slotLocalPos: THREE.Vector3;
}

export interface AcousticForkRackRuntime {
  kind: 'fork-rack';
  scaledRoot: THREE.Group;
  forks: Record<AcousticForkId, ForkHandle>;
  rackSlotTargetRing: THREE.Mesh;
  rackSlotTargetMat: THREE.MeshBasicMaterial;
  /** Currently mounted fork on a ResonanceBox instance (null if all 4 on rack) */
  mountedForkId: AcousticForkId | null;
  mountedBoxInstanceId: string | null;
  /** Currently dragged fork by mouse */
  draggingForkId: AcousticForkId | null;
  dragWorldPos: THREE.Vector3;
  /** Last vibration timestamp & active vibration envelope (0..1) */
  vibrationActive: boolean;
  vibrationStartSec: number;
  vibrationEnvelope: number;
  decayEnabled: boolean;
  muted: boolean;
}

export interface AcousticResonanceBoxRuntime {
  kind: 'resonance-box';
  scaledRoot: THREE.Group;
  socketAnchor: THREE.Object3D;
  socketTargetRing: THREE.Mesh;
  socketTargetMat: THREE.MeshBasicMaterial;
  stickerCanvas: HTMLCanvasElement;
  stickerCtx: CanvasRenderingContext2D;
  stickerMap: THREE.CanvasTexture;
  lastStickerKey: string;
  soundWaveGroup: THREE.Group;
  waveRings: THREE.Mesh[];
  soundWaveVisible: boolean;
}

export interface AcousticRubberMalletRuntime {
  kind: 'rubber-mallet';
  scaledRoot: THREE.Group;
  malletPivot: THREE.Group;
  malletHead: THREE.Mesh;
  restPos: THREE.Vector3;
  restRotY: number;
  /** Click-triggered animated swing strike */
  isAutoStriking: boolean;
  strikeStartSec: number;
  strikeImpactFired: boolean;
  targetBoxInstanceId: string | null;
  /** Mouse drag of the striker mallet */
  isManualDrag: boolean;
  manualWorldTarget: THREE.Vector3;
  manualStrikeCooldownSec: number;
}

export interface AcousticMicrophoneRuntime {
  kind: 'microphone';
  scaledRoot: THREE.Group;
  headGroup: THREE.Group;
  ledRingMat: THREE.MeshStandardMaterial;
  cableAnchor: THREE.Object3D;
  isMountedOnStand: boolean;
}

export interface AcousticMicStandRuntime {
  kind: 'mic-stand';
  scaledRoot: THREE.Group;
  yokeAnchor: THREE.Object3D;
}

export interface AcousticOscilloscopeRuntime {
  kind: 'oscilloscope';
  scaledRoot: THREE.Group;
  tiltGroup: THREE.Group;
  crtCanvas: HTMLCanvasElement;
  crtCtx: CanvasRenderingContext2D;
  crtTexture: THREE.CanvasTexture;
  gainKnobPivot: THREE.Group;
  timebaseKnobPivot: THREE.Group;
  powerLedMat: THREE.MeshStandardMaterial;
  ch1CableAnchor: THREE.Object3D;
  ch1CableLead: THREE.Object3D;
  ch1PlugGroup: THREE.Group;
  powerOn: boolean;
  timebaseMs: number;
  timebaseLocked: boolean;
  verticalGainV: number;
  frozen: boolean;
  frozenSimTimeSec: number;
  frozenEnvelope: number;
  frozenFreqHz: number;
  simTimeSec: number;
  lastCrtDrawMs: number;
}

export interface AcousticBncCableRuntime {
  kind: 'bnc-cable';
  outerRoot: THREE.Group;
  cableMesh: THREE.Mesh;
  micPlugGroup: THREE.Group;
  scopePlugGroup: THREE.Group;
  connectedMicInstanceId: string | null;
  connectedScopeInstanceId: string | null;
  micManuallyUnplugged: boolean;
  scopeManuallyUnplugged: boolean;
  draggingEnd: 'mic' | 'scope' | null;
  dragPlugWorldPos: THREE.Vector3;
  lastCurveHash: string;
}

export interface AcousticLiveTelemetry {
  mountedForkId: AcousticForkId | null;
  frequencyHz: number;
  periodMs: number;
  envelope: number;
  isVibrating: boolean;
  cableConnected: boolean;
  micDistanceCm: number;
  signalStrengthPct: number;
  timebaseMs: number;
  timebaseLocked: boolean;
  verticalGainV: number;
  cyclesVisible: number;
  powerOn: boolean;
  frozen: boolean;
  decayEnabled: boolean;
  muted: boolean;
  soundWaveVisible: boolean;
}

const acousticTelemetryMap = new Map<string, AcousticLiveTelemetry>();

export function getAcousticLiveTelemetry(
  instanceId: string,
): AcousticLiveTelemetry | undefined {
  return acousticTelemetryMap.get(instanceId);
}

// ============================================================================
// 4. BUILDER 1 — GIÁ 4 ÂM THOA (C3 → C6) (`acoustic-fork-rack`)
// ============================================================================

function createTuningForkGroup(
  spec: AcousticForkSpec,
  steelMat: THREE.Material,
): ForkHandle {
  const forkGroup = new THREE.Group();
  forkGroup.name = `TuningFork_${spec.id}`;

  const stemPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.052, 0.04),
    new THREE.Vector2(0.052, 0.42),
    new THREE.Vector2(0.068, 0.48),
    new THREE.Vector2(0.085, 0.53),
    new THREE.Vector2(0.0, 0.53),
  ];
  const stemMesh = new THREE.Mesh(
    new THREE.LatheGeometry(stemPoints, 24),
    steelMat,
  );
  stemMesh.castShadow = true;
  forkGroup.add(stemMesh);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.066, 0.06, 24),
    new THREE.MeshStandardMaterial({
      color: spec.collarHex,
      roughness: 0.28,
      metalness: 0.72,
    }),
  );
  collar.position.set(0, 0.34, 0);
  forkGroup.add(collar);

  const innerR = spec.uSpread - spec.tineWidth * 0.5;
  const outerR = spec.uSpread + spec.tineWidth * 0.5;
  const uShape = new THREE.Shape();
  uShape.absarc(0, 0, outerR, Math.PI, Math.PI * 2, false);
  uShape.absarc(0, 0, innerR, Math.PI * 2, Math.PI, true);
  uShape.closePath();

  const uDepth = spec.tineWidth * 1.12;
  const uGeo = new THREE.ExtrudeGeometry(uShape, {
    depth: uDepth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 3,
    curveSegments: 28,
  });
  uGeo.translate(0, 0, -uDepth * 0.5);
  const uBendMesh = new THREE.Mesh(uGeo, steelMat);
  uBendMesh.position.set(0, 0.74, 0);
  uBendMesh.castShadow = true;
  forkGroup.add(uBendMesh);

  const tineShape = new THREE.Shape();
  tineShape.moveTo(-spec.tineWidth * 0.5, 0);
  tineShape.lineTo(spec.tineWidth * 0.5, 0);
  tineShape.lineTo(spec.tineWidth * 0.5, spec.tineHeight);
  tineShape.lineTo(-spec.tineWidth * 0.5, spec.tineHeight);
  tineShape.closePath();

  const tineGeo = new THREE.ExtrudeGeometry(tineShape, {
    depth: uDepth,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  tineGeo.translate(0, 0, -uDepth * 0.5);

  const leftTinePivot = new THREE.Group();
  leftTinePivot.position.set(-spec.uSpread, 0.74, 0);
  forkGroup.add(leftTinePivot);

  const leftTine = new THREE.Mesh(tineGeo, steelMat);
  leftTine.castShadow = true;
  leftTinePivot.add(leftTine);

  const rightTinePivot = new THREE.Group();
  rightTinePivot.position.set(spec.uSpread, 0.74, 0);
  forkGroup.add(rightTinePivot);

  const rightTine = new THREE.Mesh(tineGeo, steelMat);
  rightTine.castShadow = true;
  rightTinePivot.add(rightTine);

  // Invisible generous grab cylinder for effortless mouse pick & drag
  const grabTotalH = 0.74 + spec.tineHeight + 0.12;
  const grabCollider = new THREE.Mesh(
    new THREE.CylinderGeometry(
      spec.uSpread + spec.tineWidth * 1.15,
      spec.uSpread * 0.85,
      grabTotalH,
      12,
    ),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  grabCollider.position.set(0, grabTotalH * 0.5, 0);
  forkGroup.add(grabCollider);

  tagSubPart(forkGroup, 'fork', { forkId: spec.id });

  return {
    id: spec.id,
    forkGroup,
    leftTinePivot,
    rightTinePivot,
    slotLocalPos: new THREE.Vector3(spec.rackSlotX, 0.17, -0.02),
  };
}

export function buildAcousticForkRackModel(): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_fork_rack_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'ForkDisplayRack';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const pineWoodMat = new THREE.MeshStandardMaterial({
    map: tex.pineMap,
    bumpMap: tex.pineBump,
    bumpScale: 0.014,
    roughness: 0.44,
    metalness: 0.03,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.88,
    metalness: 0.06,
  });
  const brassRimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.35,
    metalness: 0.78,
  });
  const steelMat = new THREE.MeshPhysicalMaterial({
    color: 0xdce3ec,
    metalness: 0.94,
    roughness: 0.16,
    bumpMap: tex.brushedSteelBump,
    bumpScale: 0.0025,
    anisotropy: 0.85,
    clearcoat: 0.32,
    clearcoatRoughness: 0.15,
  });

  const rackBaseGroup = new THREE.Group();
  rackBaseGroup.name = 'RackWoodBody';
  scaledRoot.add(rackBaseGroup);

  const rackFootGeo = new THREE.CylinderGeometry(0.04, 0.046, 0.03, 14);
  [
    [-1.36, 0.015, -0.18],
    [1.36, 0.015, -0.18],
    [-1.36, 0.015, 0.18],
    [1.36, 0.015, 0.18],
  ].forEach(([rx, ry, rz]) => {
    const rf = new THREE.Mesh(rackFootGeo, rubberMat);
    rf.position.set(rx, ry, rz);
    rackBaseGroup.add(rf);
  });

  const rackDeck = new THREE.Mesh(
    new THREE.BoxGeometry(3.12, 0.16, 0.52),
    pineWoodMat,
  );
  rackDeck.position.set(0, 0.11, 0);
  rackDeck.castShadow = true;
  rackDeck.receiveShadow = true;
  rackBaseGroup.add(rackDeck);

  const rackBackRail = new THREE.Mesh(
    new THREE.BoxGeometry(3.12, 0.11, 0.1),
    pineWoodMat,
  );
  rackBackRail.position.set(0, 0.245, -0.2);
  rackBackRail.castShadow = true;
  rackBackRail.receiveShadow = true;
  rackBaseGroup.add(rackBackRail);

  const rackLabelPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(2.96, 0.145),
    new THREE.MeshStandardMaterial({
      map: tex.rackLabelsMap,
      roughness: 0.35,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  rackLabelPlate.position.set(0, 0.11, 0.266);
  rackBaseGroup.add(rackLabelPlate);

  STANDARD_FORK_IDS.forEach((fid) => {
    const sx = ACOUSTIC_FORK_SPECS[fid].rackSlotX;
    const collarRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.094, 0.032, 24),
      brassRimMat,
    );
    collarRing.position.set(sx, 0.205, -0.02);
    collarRing.castShadow = true;
    rackBaseGroup.add(collarRing);

    const holeBore = new THREE.Mesh(
      new THREE.CircleGeometry(0.058, 22),
      new THREE.MeshStandardMaterial({
        color: 0x160d05,
        roughness: 0.92,
      }),
    );
    holeBore.rotation.x = -Math.PI * 0.5;
    holeBore.position.set(sx, 0.222, -0.02);
    rackBaseGroup.add(holeBore);
  });

  tagSubPart(rackBaseGroup, 'fork-rack-base');

  const rackSlotTargetMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rackSlotTargetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.1, 0.21, 32),
    rackSlotTargetMat,
  );
  rackSlotTargetRing.rotation.x = -Math.PI * 0.5;
  rackSlotTargetRing.position.set(0, 0.24, -0.02);
  scaledRoot.add(rackSlotTargetRing);

  const forks = {} as Record<AcousticForkId, ForkHandle>;
  STANDARD_FORK_IDS.forEach((fid) => {
    const handle = createTuningForkGroup(ACOUSTIC_FORK_SPECS[fid], steelMat);
    handle.forkGroup.position.copy(handle.slotLocalPos);
    scaledRoot.add(handle.forkGroup);
    forks[fid] = handle;
  });

  const runtime: AcousticForkRackRuntime = {
    kind: 'fork-rack',
    scaledRoot,
    forks,
    rackSlotTargetRing,
    rackSlotTargetMat,
    mountedForkId: null,
    mountedBoxInstanceId: null,
    draggingForkId: null,
    dragWorldPos: new THREE.Vector3(),
    vibrationActive: false,
    vibrationStartSec: 0,
    vibrationEnvelope: 0,
    decayEnabled: true,
    muted: false,
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 5. BUILDER 2 — HỘP CỘNG HƯỞNG (1 LỖ) (`acoustic-resonance-box`)
// ============================================================================

function drawResonanceSticker(
  ctx: CanvasRenderingContext2D,
  tex: THREE.CanvasTexture,
  forkId: AcousticForkId | null,
): void {
  ctx.clearRect(0, 0, 512, 280);
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 264, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(forkId ? 'ÂM THOA' : 'HỘP CỘNG HƯỞNG', 256, 82);

  if (forkId) {
    const spec = ACOUSTIC_FORK_SPECS[forkId];
    ctx.font = '800 76px "IBM Plex Mono", monospace';
    ctx.fillStyle =
      spec.frequencyHz <= 200
        ? '#3730a3'
        : spec.frequencyHz <= 350
          ? '#0369a1'
          : spec.frequencyHz <= 700
            ? '#047857'
            : '#b45309';
    ctx.fillText(`${spec.frequencyHz}Hz`, 256, 178);

    ctx.font = '700 26px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#334155';
    ctx.fillText(`${spec.code} (${spec.frequencyHz} Hz)`, 256, 236);
  } else {
    ctx.font = '800 50px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#64748b';
    ctx.fillText('CHỜ LẮP', 256, 168);

    ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#0284c7';
    ctx.fillText('Kéo âm thoa từ giá đỡ vào', 256, 232);
  }
  tex.needsUpdate = true;
}

export function buildAcousticResonanceBoxModel(): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_resonance_box_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'ResonanceBase';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const pineWoodMat = new THREE.MeshStandardMaterial({
    map: tex.pineMap,
    bumpMap: tex.pineBump,
    bumpScale: 0.014,
    roughness: 0.44,
    metalness: 0.03,
  });
  const darkInteriorWoodMat = new THREE.MeshStandardMaterial({
    map: tex.pineMap,
    color: 0x5c3712,
    roughness: 0.78,
    metalness: 0.02,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.88,
    metalness: 0.06,
  });

  const footGeo = new THREE.CylinderGeometry(0.065, 0.075, 0.036, 18);
  [
    [-0.58, 0.018, -0.34],
    [0.58, 0.018, -0.34],
    [-0.58, 0.018, 0.34],
    [0.58, 0.018, 0.34],
  ].forEach(([fx, fy, fz]) => {
    const foot = new THREE.Mesh(footGeo, rubberMat);
    foot.position.set(fx, fy, fz);
    foot.castShadow = true;
    scaledRoot.add(foot);
  });

  const plankT = 0.065;
  const boxW = 1.46;
  const boxH = 0.54;
  const boxD = 0.88;
  const boxBaseY = 0.035;

  const bottomPlank = new THREE.Mesh(
    new THREE.BoxGeometry(boxW, plankT, boxD),
    pineWoodMat,
  );
  bottomPlank.position.set(0, boxBaseY + plankT * 0.5, 0);
  bottomPlank.castShadow = true;
  bottomPlank.receiveShadow = true;
  scaledRoot.add(bottomPlank);

  const topPlank = new THREE.Mesh(
    new THREE.BoxGeometry(boxW, plankT, boxD),
    pineWoodMat,
  );
  topPlank.position.set(0, boxBaseY + boxH - plankT * 0.5, 0);
  topPlank.castShadow = true;
  topPlank.receiveShadow = true;
  scaledRoot.add(topPlank);

  const sideWallH = boxH - plankT * 2;
  const frontPlank = new THREE.Mesh(
    new THREE.BoxGeometry(boxW, sideWallH, plankT),
    pineWoodMat,
  );
  frontPlank.position.set(0, boxBaseY + boxH * 0.5, boxD * 0.5 - plankT * 0.5);
  frontPlank.castShadow = true;
  frontPlank.receiveShadow = true;
  scaledRoot.add(frontPlank);

  const backPlank = new THREE.Mesh(
    new THREE.BoxGeometry(boxW, sideWallH, plankT),
    pineWoodMat,
  );
  backPlank.position.set(0, boxBaseY + boxH * 0.5, -(boxD * 0.5 - plankT * 0.5));
  backPlank.castShadow = true;
  backPlank.receiveShadow = true;
  scaledRoot.add(backPlank);

  const innerLiner = new THREE.Mesh(
    new THREE.BoxGeometry(
      boxW - 0.14,
      sideWallH - 0.015,
      boxD - plankT * 2 - 0.015,
    ),
    new THREE.MeshStandardMaterial({
      color: 0x261507,
      roughness: 0.9,
      side: THREE.BackSide,
    }),
  );
  innerLiner.position.set(0, boxBaseY + boxH * 0.5, 0);
  scaledRoot.add(innerLiner);

  const boxTopSurfaceY = boxBaseY + boxH; // 0.575
  const bellPoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.175, 0.03),
    new THREE.Vector2(0.145, 0.075),
    new THREE.Vector2(0.125, 0.16),
    new THREE.Vector2(0.115, 0.22),
    new THREE.Vector2(0.095, 0.245),
    new THREE.Vector2(0.06, 0.245),
    new THREE.Vector2(0.06, 0.18),
  ];
  const bellSocket = new THREE.Mesh(
    new THREE.LatheGeometry(bellPoints, 32),
    pineWoodMat,
  );
  bellSocket.position.set(0, boxTopSurfaceY, 0);
  bellSocket.castShadow = true;
  bellSocket.receiveShadow = true;
  scaledRoot.add(bellSocket);

  const socketBushing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.078, 0.078, 0.025, 24),
    darkInteriorWoodMat,
  );
  socketBushing.position.set(0, boxTopSurfaceY + 0.24, 0);
  scaledRoot.add(socketBushing);

  const socketHoleRim = new THREE.Mesh(
    new THREE.RingGeometry(0.052, 0.082, 24),
    new THREE.MeshStandardMaterial({
      color: 0x1a0f06,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  );
  socketHoleRim.rotation.x = -Math.PI * 0.5;
  socketHoleRim.position.set(0, boxTopSurfaceY + 0.254, 0);
  scaledRoot.add(socketHoleRim);

  const socketTargetMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const socketTargetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.24, 32),
    socketTargetMat,
  );
  socketTargetRing.rotation.x = -Math.PI * 0.5;
  socketTargetRing.position.set(0, boxTopSurfaceY + 0.258, 0);
  scaledRoot.add(socketTargetRing);

  const socketAnchor = new THREE.Object3D();
  socketAnchor.position.set(0, FORK_MOUNT_LOCAL_Y, 0);
  scaledRoot.add(socketAnchor);

  // Per-instance dynamic frequency paper stickers (top + front)
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = 512;
  stickerCanvas.height = 280;
  const stickerCtx = stickerCanvas.getContext('2d')!;
  const stickerMap = new THREE.CanvasTexture(stickerCanvas);
  stickerMap.colorSpace = THREE.SRGBColorSpace;
  stickerMap.anisotropy = 4;
  drawResonanceSticker(stickerCtx, stickerMap, null);

  const stickerMat = new THREE.MeshStandardMaterial({
    map: stickerMap,
    roughness: 0.35,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const topSticker = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, 0.25),
    stickerMat,
  );
  topSticker.rotation.x = -Math.PI * 0.5;
  topSticker.position.set(0.44, boxTopSurfaceY + 0.008, 0.24);
  scaledRoot.add(topSticker);

  const frontSticker = new THREE.Mesh(
    new THREE.PlaneGeometry(0.45, 0.25),
    stickerMat,
  );
  frontSticker.position.set(0.44, boxBaseY + boxH * 0.52, boxD * 0.5 + 0.008);
  scaledRoot.add(frontSticker);

  // Expanding 3D Sound Wave Visualization Rings
  const soundWaveGroup = new THREE.Group();
  soundWaveGroup.name = 'SoundWaveVisualization';
  soundWaveGroup.position.set(0.35, 1.62, 0);
  scaledRoot.add(soundWaveGroup);

  const waveRings: THREE.Mesh[] = [];
  const ringGeo = new THREE.TorusGeometry(0.26, 0.014, 12, 36);
  for (let i = 0; i < 6; i++) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.y = Math.PI * 0.5;
    soundWaveGroup.add(ring);
    waveRings.push(ring);
  }

  tagSubPart(scaledRoot, 'resonance-box');

  const runtime: AcousticResonanceBoxRuntime = {
    kind: 'resonance-box',
    scaledRoot,
    socketAnchor,
    socketTargetRing,
    socketTargetMat,
    stickerCanvas,
    stickerCtx,
    stickerMap,
    lastStickerKey: 'none',
    soundWaveGroup,
    waveRings,
    soundWaveVisible: true,
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 6. BUILDER 3 — BÚA CAO SU (`acoustic-rubber-mallet`)
// ============================================================================

export function buildAcousticRubberMalletModel(): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_rubber_mallet_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'RubberMalletAssembly';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const pineWoodMat = new THREE.MeshStandardMaterial({
    map: tex.pineMap,
    bumpMap: tex.pineBump,
    bumpScale: 0.014,
    roughness: 0.44,
    metalness: 0.03,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.88,
    metalness: 0.06,
  });

  // Low Felt Rest Cradle
  const malletCradle = new THREE.Group();
  malletCradle.name = 'MalletRestCradle';
  scaledRoot.add(malletCradle);

  const cradleWood = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.09, 0.16),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.2,
    }),
  );
  cradleWood.position.set(0, 0.045, 0);
  cradleWood.castShadow = true;
  cradleWood.receiveShadow = true;
  malletCradle.add(cradleWood);

  const cradleGroove = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.025, 0.065),
    rubberMat,
  );
  cradleGroove.position.set(0, 0.098, 0);
  malletCradle.add(cradleGroove);
  tagSubPart(malletCradle, 'mallet-cradle');

  // Striker Mallet (pivot at grip end, extends +X to rubber head at x = 0.94)
  const restPos = new THREE.Vector3(-0.47, 0.132, 0.02);
  const restRotY = 0.0;

  const malletPivot = new THREE.Group();
  malletPivot.name = 'RubberMallet';
  malletPivot.position.copy(restPos);
  malletPivot.rotation.set(0, restRotY, 0);
  scaledRoot.add(malletPivot);

  const malletHandlePoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.025, 0.02),
    new THREE.Vector2(0.026, 0.48),
    new THREE.Vector2(0.021, 0.9),
    new THREE.Vector2(0.0, 0.93),
  ];
  const malletHandle = new THREE.Mesh(
    new THREE.LatheGeometry(malletHandlePoints, 18),
    pineWoodMat,
  );
  malletHandle.rotation.z = -Math.PI * 0.5;
  malletHandle.castShadow = true;
  malletPivot.add(malletHandle);

  const malletHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 28, 24),
    new THREE.MeshStandardMaterial({
      color: 0x161c28,
      roughness: 0.84,
      metalness: 0.05,
    }),
  );
  malletHead.scale.set(0.95, 1.04, 1.04);
  malletHead.position.set(0.94, 0, 0);
  malletHead.castShadow = true;
  malletPivot.add(malletHead);

  // Invisible generous grab collider around mallet for easy mouse dragging
  const grabBox = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.34, 0.34),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  grabBox.position.set(0.52, 0, 0);
  malletPivot.add(grabBox);

  tagSubPart(malletPivot, 'mallet-striker');

  const runtime: AcousticRubberMalletRuntime = {
    kind: 'rubber-mallet',
    scaledRoot,
    malletPivot,
    malletHead,
    restPos,
    restRotY,
    isAutoStriking: false,
    strikeStartSec: 0,
    strikeImpactFired: false,
    targetBoxInstanceId: null,
    isManualDrag: false,
    manualWorldTarget: new THREE.Vector3(),
    manualStrikeCooldownSec: 0,
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 7. BUILDER 4 — MICRO THU ÂM (`acoustic-microphone`)
// ============================================================================

export function buildAcousticMicrophoneModel(): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_microphone_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'MicrophoneHeadRoot';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const headGroup = new THREE.Group();
  headGroup.name = 'MicrophoneHead';
  // Rests cleanly on bench at y = 0.14; switches to y = 0 & tilted -0.22 when docked on MicStand yoke
  headGroup.position.set(0, 0.14, 0);
  scaledRoot.add(headGroup);

  const micBarrelMat = new THREE.MeshPhysicalMaterial({
    color: 0x181d27,
    roughness: 0.28,
    metalness: 0.8,
    clearcoat: 0.25,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    map: tex.foamMap,
    bumpMap: tex.foamBump,
    bumpScale: 0.015,
    color: 0x161920,
    roughness: 0.94,
    metalness: 0.02,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
    clearcoat: 0.2,
  });

  const micRearBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.105, 0.34, 28),
    micBarrelMat,
  );
  micRearBarrel.rotation.z = Math.PI * 0.5;
  micRearBarrel.position.set(0.12, 0, 0);
  micRearBarrel.castShadow = true;
  headGroup.add(micRearBarrel);

  const ledRingMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x10b981,
    emissiveIntensity: 0.65,
    roughness: 0.2,
  });
  const micLedRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.121, 0.121, 0.024, 28),
    ledRingMat,
  );
  micLedRing.rotation.z = Math.PI * 0.5;
  micLedRing.position.set(-0.06, 0, 0);
  headGroup.add(micLedRing);

  const foamProfile = [
    new THREE.Vector2(0.0, -0.02),
    new THREE.Vector2(0.124, -0.02),
    new THREE.Vector2(0.128, 0.26),
    new THREE.Vector2(0.115, 0.34),
    new THREE.Vector2(0.08, 0.385),
    new THREE.Vector2(0.0, 0.4),
  ];
  const foamMesh = new THREE.Mesh(
    new THREE.LatheGeometry(foamProfile, 28),
    foamMat,
  );
  foamMesh.rotation.z = Math.PI * 0.5;
  foamMesh.position.set(-0.08, 0, 0);
  foamMesh.castShadow = true;
  headGroup.add(foamMesh);

  const xlrTail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.048, 0.16, 16),
    chromeMat,
  );
  xlrTail.rotation.z = Math.PI * 0.5;
  xlrTail.position.set(0.36, 0, 0);
  headGroup.add(xlrTail);

  const cableAnchor = new THREE.Object3D();
  cableAnchor.position.set(0.44, 0, 0);
  headGroup.add(cableAnchor);

  const runtime: AcousticMicrophoneRuntime = {
    kind: 'microphone',
    scaledRoot,
    headGroup,
    ledRingMat,
    cableAnchor,
    isMountedOnStand: false,
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 8. BUILDER 5 — GIÁ ĐỠ MICRO (`acoustic-mic-stand`)
// ============================================================================

export function buildAcousticMicStandModel(): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_mic_stand_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'MicrophoneStand';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const anodizedBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x131720,
    roughness: 0.34,
    metalness: 0.65,
    clearcoat: 0.15,
  });
  const standColumnBrandedMat = new THREE.MeshStandardMaterial({
    map: tex.micColumnMap,
    roughness: 0.36,
    metalness: 0.58,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.88,
    metalness: 0.06,
  });

  const micBasePoints = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.47, 0.0),
    new THREE.Vector2(0.46, 0.035),
    new THREE.Vector2(0.39, 0.095),
    new THREE.Vector2(0.16, 0.12),
    new THREE.Vector2(0.075, 0.13),
    new THREE.Vector2(0.0, 0.13),
  ];
  const micBase = new THREE.Mesh(
    new THREE.LatheGeometry(micBasePoints, 36),
    anodizedBlackMat,
  );
  micBase.castShadow = true;
  micBase.receiveShadow = true;
  scaledRoot.add(micBase);

  const micLowerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.058, 0.78, 24),
    standColumnBrandedMat,
  );
  micLowerShaft.position.set(0, 0.51, 0);
  micLowerShaft.castShadow = true;
  scaledRoot.add(micLowerShaft);

  const micClutch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, 0.16, 20),
    rubberMat,
  );
  micClutch.position.set(0, 0.94, 0);
  micClutch.castShadow = true;
  scaledRoot.add(micClutch);

  for (let r = 0; r < 8; r++) {
    const ang = (r / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, 0.14, 0.015),
      anodizedBlackMat,
    );
    rib.position.set(Math.cos(ang) * 0.086, 0.94, Math.sin(ang) * 0.086);
    rib.rotation.y = -ang;
    scaledRoot.add(rib);
  }

  const micUpperShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.62, 20),
    anodizedBlackMat,
  );
  micUpperShaft.position.set(0, 1.31, 0);
  micUpperShaft.castShadow = true;
  scaledRoot.add(micUpperShaft);

  const yokeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 1.84, -0.175),
    new THREE.Vector3(0, 1.62, -0.155),
    new THREE.Vector3(0, 1.56, 0),
    new THREE.Vector3(0, 1.62, 0.155),
    new THREE.Vector3(0, 1.84, 0.175),
  ]);
  const yokeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(yokeCurve, 32, 0.026, 12, false),
    anodizedBlackMat,
  );
  yokeMesh.castShadow = true;
  scaledRoot.add(yokeMesh);

  [-0.19, 0.19].forEach((tz) => {
    const thumbKnob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.04, 20),
      anodizedBlackMat,
    );
    thumbKnob.rotation.x = Math.PI * 0.5;
    thumbKnob.position.set(0, 1.84, tz);
    scaledRoot.add(thumbKnob);
  });

  const yokeAnchor = new THREE.Object3D();
  yokeAnchor.position.set(0, 1.84, 0);
  scaledRoot.add(yokeAnchor);

  const runtime: AcousticMicStandRuntime = {
    kind: 'mic-stand',
    scaledRoot,
    yokeAnchor,
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 9. BUILDER 6 — DAO ĐỘNG KÍ (`acoustic-oscilloscope`)
// ============================================================================

function drawOscilloscopeCRT(
  rt: AcousticOscilloscopeRuntime,
  signal: {
    hasMountedFork: boolean;
    forkCode: string;
    freqHz: number;
    amplitudeV: number;
    envelope: number;
    cableConnected: boolean;
    isVibrating: boolean;
  },
): void {
  const ctx = rt.crtCtx;
  const w = rt.crtCanvas.width;
  const h = rt.crtCanvas.height;

  if (!rt.powerOn) {
    ctx.fillStyle = '#041218';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(52, 66, w - 80, h - 126);
    ctx.font = 'bold 28px "IBM Plex Mono", monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.textAlign = 'center';
    ctx.fillText('NGUỒN TẮT (Bấm nút POWER đỏ để bật)', w * 0.5, h * 0.5);
    ctx.textAlign = 'left';
    rt.crtTexture.needsUpdate = true;
    return;
  }

  const bgGrad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    30,
    w * 0.5,
    h * 0.5,
    w * 0.62,
  );
  bgGrad.addColorStop(0, '#0a4a5e');
  bgGrad.addColorStop(0.65, '#073545');
  bgGrad.addColorStop(1, '#04222e');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const padLeft = 52;
  const padRight = 28;
  const padTop = 66;
  const padBottom = 60;
  const gridW = w - padLeft - padRight;
  const gridH = h - padTop - padBottom;
  const cellW = gridW / HORIZONTAL_DIVISIONS;
  const cellH = gridH / VERTICAL_DIVISIONS;
  const centerX = padLeft + gridW * 0.5;
  const centerY = padTop + gridH * 0.5;

  // Graticule border & lines
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(padLeft, padTop, gridW, gridH);

  ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
  ctx.lineWidth = 1.2;
  for (let i = 1; i < HORIZONTAL_DIVISIONS; i++) {
    const x = padLeft + i * cellW;
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + gridH);
    ctx.stroke();
  }
  for (let j = 1; j < VERTICAL_DIVISIONS; j++) {
    const y = padTop + j * cellH;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + gridW, y);
    ctx.stroke();
  }

  // Center axes
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.72)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padLeft, centerY);
  ctx.lineTo(padLeft + gridW, centerY);
  ctx.moveTo(centerX, padTop);
  ctx.lineTo(centerX, padTop + gridH);
  ctx.stroke();

  // Sub-ticks
  ctx.strokeStyle = 'rgba(165, 243, 252, 0.58)';
  ctx.lineWidth = 1.4;
  const totalSubX = HORIZONTAL_DIVISIONS * 5;
  for (let k = 1; k < totalSubX; k++) {
    const sx = padLeft + (k / totalSubX) * gridW;
    ctx.beginPath();
    ctx.moveTo(sx, centerY - 5);
    ctx.lineTo(sx, centerY + 5);
    ctx.stroke();
  }
  const totalSubY = VERTICAL_DIVISIONS * 5;
  for (let k = 1; k < totalSubY; k++) {
    const sy = padTop + (k / totalSubY) * gridH;
    ctx.beginPath();
    ctx.moveTo(centerX - 5, sy);
    ctx.lineTo(centerX + 5, sy);
    ctx.stroke();
  }

  const displayFreq = rt.frozen ? rt.frozenFreqHz : signal.freqHz;
  const displayEnv = rt.frozen ? rt.frozenEnvelope : signal.envelope;
  const displaySimT = rt.frozen ? rt.frozenSimTimeSec : rt.simTimeSec;
  const periodMs = displayFreq > 0 ? 1000 / displayFreq : 0;

  // Top-left scale settings
  ctx.font = 'bold 21px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#a7f3d0';
  ctx.fillText(
    `CH1: ${rt.verticalGainV.toFixed(1)} V/div  |  TIME: ${rt.timebaseMs.toFixed(2)} ms/div${
      rt.timebaseLocked ? ' (KHÓA)' : ''
    }`,
    padLeft,
    42,
  );

  // Top-right frequency & period readout
  ctx.save();
  ctx.font = 'bold 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  if (!signal.cableConnected && !rt.frozen) {
    ctx.fillStyle = '#fbbf24';
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = 8;
    ctx.fillText('CHƯA NỐI CÁP BNC', w - padRight, 42);
  } else if (signal.hasMountedFork || (rt.frozen && displayFreq > 0)) {
    ctx.fillStyle = rt.frozen ? '#fde047' : '#4ade80';
    ctx.shadowColor = rt.frozen ? '#eab308' : '#22c55e';
    ctx.shadowBlur = 10;
    ctx.fillText(
      `f = ${Math.round(displayFreq)} Hz | T = ${periodMs.toFixed(2)} ms`,
      w - padRight,
      42,
    );
  } else {
    ctx.fillStyle = '#67e8f9';
    ctx.shadowColor = '#06b6d4';
    ctx.shadowBlur = 8;
    ctx.fillText('CHỜ LẮP ÂM THOA', w - padRight, 42);
  }
  ctx.restore();
  ctx.textAlign = 'left';

  const windowTimeSec = (HORIZONTAL_DIVISIONS * rt.timebaseMs) / 1000;
  const isSignalActive =
    (rt.frozen && displayEnv > 0.015 && displayFreq > 0) ||
    (signal.cableConnected &&
      signal.hasMountedFork &&
      signal.isVibrating &&
      displayEnv > 0.015);
  const effectiveAmpV = isSignalActive ? signal.amplitudeV * displayEnv : 0;

  const sweepSpeed = 0.72;
  const sweepU = isSignalActive ? (displaySimT * sweepSpeed) % 1.0 : 0.0;
  const samples = 960;
  const sweepSampleIndex = rt.frozen ? samples : Math.floor(sweepU * samples);

  const evalWaveY = (u: number) => {
    const t = u * windowTimeSec;
    const v = effectiveAmpV * Math.sin(2 * Math.PI * displayFreq * t);
    const divY = v / rt.verticalGainV;
    return centerY - divY * cellH;
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(padLeft, padTop, gridW, gridH);
  ctx.clip();

  if (isSignalActive && effectiveAmpV > 0.015) {
    // Phosphor persistence behind beam
    if (!rt.frozen) {
      ctx.strokeStyle = 'rgba(94, 255, 200, 0.48)';
      ctx.lineWidth = 3.2;
      ctx.shadowColor = '#00f5d4';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = sweepSampleIndex; i <= samples; i++) {
        const u = i / samples;
        const px = padLeft + u * gridW;
        const py = evalWaveY(u);
        if (i === sweepSampleIndex) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Active bright green trace
    ctx.strokeStyle = '#34ffaa';
    ctx.lineWidth = 4.6;
    ctx.shadowColor = '#22ff88';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    for (let i = 0; i <= sweepSampleIndex; i++) {
      const u = i / samples;
      const px = padLeft + u * gridW;
      const py = evalWaveY(u);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Crisp bright white-cyan core
    ctx.strokeStyle = '#ecfeff';
    ctx.lineWidth = 1.6;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    for (let i = 0; i <= sweepSampleIndex; i++) {
      const u = i / samples;
      const px = padLeft + u * gridW;
      const py = evalWaveY(u);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    if (!rt.frozen) {
      const beamX = padLeft + sweepU * gridW;
      const beamY = evalWaveY(sweepU);

      const scanGrad = ctx.createLinearGradient(beamX - 42, 0, beamX + 4, 0);
      scanGrad.addColorStop(0, 'rgba(0, 245, 212, 0.0)');
      scanGrad.addColorStop(0.85, 'rgba(94, 255, 200, 0.16)');
      scanGrad.addColorStop(1, 'rgba(207, 250, 254, 0.45)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(beamX - 42, padTop, 46, gridH);

      const spotHalo = ctx.createRadialGradient(
        beamX,
        beamY,
        1,
        beamX,
        beamY,
        20,
      );
      spotHalo.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      spotHalo.addColorStop(0.35, 'rgba(52, 255, 170, 0.9)');
      spotHalo.addColorStop(1, 'rgba(0, 245, 212, 0.0)');
      ctx.fillStyle = spotHalo;
      ctx.beginPath();
      ctx.arc(beamX, beamY, 20, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(beamX, beamY, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Yellow period measurement cursors when CRT is clicked to FREEZE
    if (rt.frozen && displayFreq > 0) {
      const periodSec = 1 / displayFreq;
      const divisionsPerCycle = (periodSec * 1000) / rt.timebaseMs;
      if (divisionsPerCycle <= HORIZONTAL_DIVISIONS * 0.9) {
        const firstPeakTime = 0.25 * periodSec;
        const secondPeakTime = firstPeakTime + periodSec;
        if (secondPeakTime <= windowTimeSec) {
          const x1 = padLeft + (firstPeakTime / windowTimeSec) * gridW;
          const x2 = padLeft + (secondPeakTime / windowTimeSec) * gridW;
          const peakY = centerY - (effectiveAmpV / rt.verticalGainV) * cellH;

          ctx.shadowBlur = 0;
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.moveTo(x1, padTop + 14);
          ctx.lineTo(x1, padTop + gridH - 14);
          ctx.moveTo(x2, padTop + 14);
          ctx.lineTo(x2, padTop + gridH - 14);
          ctx.stroke();
          ctx.setLineDash([]);

          const arrowY = Math.max(padTop + 40, peakY - 26);
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(x1, arrowY);
          ctx.lineTo(x2, arrowY);
          ctx.stroke();
          ctx.font = 'bold 21px "IBM Plex Mono", monospace';
          ctx.fillText(
            `T = ${(periodSec * 1000).toFixed(2)} ms (${divisionsPerCycle.toFixed(2)} ô)`,
            Math.min(x1 + 8, padLeft + gridW - 300),
            arrowY - 10,
          );
        }
      }
    }
  } else {
    // Flat 0V horizontal line across center
    ctx.strokeStyle = '#34ffaa';
    ctx.lineWidth = 3.4;
    ctx.shadowColor = '#10b981';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(padLeft, centerY);
    ctx.lineTo(padLeft + gridW, centerY);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ecfeff';
    ctx.beginPath();
    ctx.arc(padLeft + 10, centerY, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const cyclesVisible = displayFreq * windowTimeSec;
  const cycleLabel =
    Math.abs(cyclesVisible - Math.round(cyclesVisible)) < 0.05
      ? `${Math.round(cyclesVisible)}`
      : cyclesVisible.toFixed(1);
  ctx.font = '600 21px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(
    !signal.cableConnected && !rt.frozen
      ? 'Nối Cáp BNC → CH1 INPUT giữa Micro và Dao động kí'
      : !signal.hasMountedFork && !rt.frozen
        ? 'Kéo 1 âm thoa vào Hộp cộng hưởng rồi gõ Búa cao su'
        : `${signal.forkCode} · Biên độ: ${
            isSignalActive
              ? `${Math.round(displayEnv * 100)}%${rt.frozen ? ' [GIỮ SÓNG]' : ''}`
              : '0% (Gõ búa cao su)'
          }  |  ${cycleLabel} chu kỳ/màn`,
    padLeft,
    h - 22,
  );

  rt.crtTexture.needsUpdate = true;
}

export function buildAcousticOscilloscopeModel(
  isSoftwareGl = false,
): THREE.Group {
  const tex = getSharedAcousticTextures();
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_oscilloscope_outer_root';

  const scaledRoot = new THREE.Group();
  scaledRoot.name = 'OscilloscopeAssembly';
  scaledRoot.scale.setScalar(ACOUSTIC_WORLD_SCALE);
  outerRoot.add(scaledRoot);

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x151821,
    roughness: 0.88,
    metalness: 0.06,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
    clearcoat: 0.2,
  });
  const bailMat = new THREE.MeshStandardMaterial({
    color: 0x7a8696,
    roughness: 0.42,
    metalness: 0.45,
  });

  // Carrying bail + rubber grip
  const bailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.82, 1.02, 0.25),
    new THREE.Vector3(-1.84, 0.12, 1.28),
    new THREE.Vector3(-1.55, 0.06, 1.48),
    new THREE.Vector3(1.55, 0.06, 1.48),
    new THREE.Vector3(1.84, 0.12, 1.28),
    new THREE.Vector3(1.82, 1.02, 0.25),
  ]);
  const bailMesh = new THREE.Mesh(
    new THREE.TubeGeometry(bailCurve, 48, 0.055, 12, false),
    bailMat,
  );
  bailMesh.castShadow = true;
  scaledRoot.add(bailMesh);

  const bailGrip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.072, 1.15, 20),
    rubberMat,
  );
  bailGrip.rotation.z = Math.PI * 0.5;
  bailGrip.position.set(0, 0.06, 1.48);
  scaledRoot.add(bailGrip);

  const tiltGroup = new THREE.Group();
  tiltGroup.position.set(0, 0.18, 0);
  tiltGroup.rotation.x = -0.16;
  scaledRoot.add(tiltGroup);

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'OscilloscopeBody';
  tiltGroup.add(bodyGroup);

  const scopeShellMat = new THREE.MeshPhysicalMaterial({
    color: 0x8d9aa8,
    roughness: 0.42,
    metalness: 0.26,
    clearcoat: 0.12,
  });
  const darkBezelMat = new THREE.MeshStandardMaterial({
    color: 0x161e2b,
    roughness: 0.4,
    metalness: 0.35,
  });
  const crtHoodMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.3,
  });

  const mainChassis = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 2.34, 2.16),
    scopeShellMat,
  );
  mainChassis.position.set(0, 1.25, -0.05);
  mainChassis.castShadow = true;
  mainChassis.receiveShadow = true;
  bodyGroup.add(mainChassis);

  const frontRim = new THREE.Mesh(
    new THREE.BoxGeometry(3.64, 2.38, 0.09),
    darkBezelMat,
  );
  frontRim.position.set(0, 1.25, 1.075);
  bodyGroup.add(frontRim);

  const frontFaceplate = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 2.25),
    new THREE.MeshStandardMaterial({
      map: tex.scopeFrontPanelMap,
      roughness: 0.46,
      metalness: 0.15,
    }),
  );
  frontFaceplate.position.set(0, 1.25, 1.148);
  bodyGroup.add(frontFaceplate);

  [-1.83, 1.83].forEach((hx) => {
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.08, 24),
      bailMat,
    );
    hub.rotation.z = Math.PI * 0.5;
    hub.position.set(hx, 0.96, 0.28);
    bodyGroup.add(hub);
  });

  for (let i = 0; i < 8; i++) {
    const vent = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.048, 1.42),
      darkBezelMat,
    );
    vent.position.set(-1.81, 0.9 + i * 0.13, -0.06);
    bodyGroup.add(vent);
  }

  [
    [-1.45, 0.04, -0.92],
    [1.45, 0.04, -0.92],
  ].forEach(([fx, fy, fz]) => {
    const foot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 0.08, 18),
      rubberMat,
    );
    foot.position.set(fx, fy, fz);
    bodyGroup.add(foot);
  });

  // 4-Bar Perimeter Bezel around CRT Screen
  const screenCx = -0.725;
  const screenCy = 1.355;
  const screenW = 1.66;
  const screenH = 1.32;
  const barT = 0.09;
  const bezelDepth = 0.062;
  const bezelCenterZ = 1.182;

  const topBezelBar = new THREE.Mesh(
    new THREE.BoxGeometry(screenW + barT * 2, barT, bezelDepth),
    crtHoodMat,
  );
  topBezelBar.position.set(
    screenCx,
    screenCy + screenH * 0.5 + barT * 0.5,
    bezelCenterZ,
  );
  bodyGroup.add(topBezelBar);

  const bottomBezelBar = new THREE.Mesh(
    new THREE.BoxGeometry(screenW + barT * 2, barT, bezelDepth),
    crtHoodMat,
  );
  bottomBezelBar.position.set(
    screenCx,
    screenCy - screenH * 0.5 - barT * 0.5,
    bezelCenterZ,
  );
  bodyGroup.add(bottomBezelBar);

  const leftBezelBar = new THREE.Mesh(
    new THREE.BoxGeometry(barT, screenH, bezelDepth),
    crtHoodMat,
  );
  leftBezelBar.position.set(
    screenCx - screenW * 0.5 - barT * 0.5,
    screenCy,
    bezelCenterZ,
  );
  bodyGroup.add(leftBezelBar);

  const rightBezelBar = new THREE.Mesh(
    new THREE.BoxGeometry(barT, screenH, bezelDepth),
    crtHoodMat,
  );
  rightBezelBar.position.set(
    screenCx + screenW * 0.5 + barT * 0.5,
    screenCy,
    bezelCenterZ,
  );
  bodyGroup.add(rightBezelBar);

  tagSubPart(bodyGroup, 'scope-body');
  tagSubPart(bailMesh, 'scope-body');
  tagSubPart(bailGrip, 'scope-body');

  // CRT Screen (clickable to Freeze / Measure T)
  const screenGroup = new THREE.Group();
  screenGroup.name = 'Screen';
  screenGroup.position.set(screenCx, screenCy, 1.174);
  tiltGroup.add(screenGroup);

  const crtCanvas = document.createElement('canvas');
  crtCanvas.width = 1024;
  crtCanvas.height = 800;
  const crtCtx = crtCanvas.getContext('2d')!;
  const crtTexture = new THREE.CanvasTexture(crtCanvas);
  crtTexture.colorSpace = THREE.SRGBColorSpace;
  crtTexture.anisotropy = 4;

  const screenPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(screenW, screenH),
    new THREE.MeshBasicMaterial({ map: crtTexture }),
  );
  screenPlane.name = 'WaveTrace';
  screenGroup.add(screenPlane);

  const glassCover = new THREE.Mesh(
    new THREE.PlaneGeometry(screenW, screenH),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: isSoftwareGl ? 0.05 : 0.1,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      depthWrite: false,
    }),
  );
  glassCover.position.z = 0.024;
  glassCover.renderOrder = 2;
  screenGroup.add(glassCover);
  tagSubPart(screenGroup, 'scope-screen');

  // Interactive 3D Knobs, Switches, LEDs & BNC Jacks
  const controlKnobs = new THREE.Group();
  controlKnobs.name = 'ControlKnobs';
  tiltGroup.add(controlKnobs);

  const knobSkirtMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.38,
    metalness: 0.45,
  });
  const knobLightGreyMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.32,
    metalness: 0.4,
  });
  const redVarCapMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.3,
    metalness: 0.18,
  });
  const blueTimeCapMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.3,
    metalness: 0.35,
  });
  const whitePointerMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

  const createMainDialKnob = (
    x: number,
    y: number,
    radius: number,
    capMat: THREE.Material,
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 1.185);

    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.08, 0.08, 24),
      knobSkirtMat,
    );
    skirt.rotation.x = Math.PI * 0.5;
    skirt.castShadow = true;
    pivot.add(skirt);

    const centerCap = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.56, radius * 0.6, 0.11, 20),
      capMat,
    );
    centerCap.rotation.x = Math.PI * 0.5;
    centerCap.position.z = 0.035;
    pivot.add(centerCap);

    const pointer = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, radius * 0.72, 0.024),
      whitePointerMat,
    );
    pointer.position.set(0, radius * 0.42, 0.095);
    pivot.add(pointer);

    // Subtle larger invisible hit cylinder for effortless mouse knob turning
    const hitCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 1.35, radius * 1.35, 0.18, 16),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    hitCyl.rotation.x = Math.PI * 0.5;
    hitCyl.position.z = 0.05;
    pivot.add(hitCyl);

    controlKnobs.add(pivot);
    return pivot;
  };

  const createTrimKnob = (x: number, y: number, radius = 0.062) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 1.182);
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 1.06, 0.07, 18),
      knobLightGreyMat,
    );
    body.rotation.x = Math.PI * 0.5;
    pivot.add(body);

    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, radius * 0.65, 0.02),
      darkBezelMat,
    );
    tick.position.set(0, radius * 0.35, 0.042);
    pivot.add(tick);
    controlKnobs.add(pivot);
    return pivot;
  };

  const gainKnobPivot = createMainDialKnob(0.625, 1.475, 0.125, redVarCapMat);
  tagSubPart(gainKnobPivot, 'scope-gain-knob');

  const ch2Knob = createMainDialKnob(0.625, 0.938, 0.105, redVarCapMat);
  tagSubPart(ch2Knob, 'scope-body');

  const timebaseKnobPivot = createMainDialKnob(
    1.345,
    1.563,
    0.132,
    blueTimeCapMat,
  );
  tagSubPart(timebaseKnobPivot, 'scope-timebase-knob');

  [
    createTrimKnob(0.455, 1.863, 0.062),
    createTrimKnob(0.795, 1.863, 0.062),
    createTrimKnob(1.345, 1.91, 0.062),
    createTrimKnob(1.345, 0.97, 0.066),
    createTrimKnob(-1.462, 0.45, 0.058),
    createTrimKnob(-1.1, 0.45, 0.058),
    createTrimKnob(-0.73, 0.45, 0.058),
  ].forEach((k) => tagSubPart(k, 'scope-body'));

  const powerBtn = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.095, 0.085),
    redVarCapMat,
  );
  powerBtn.position.set(-0.07, 0.45, 1.182);
  tiltGroup.add(powerBtn);
  tagSubPart(powerBtn, 'scope-power-btn');

  const powerLedMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x10b981,
    emissiveIntensity: 2.2,
  });
  const powerLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 12, 12),
    powerLedMat,
  );
  powerLed.position.set(-0.275, 0.45, 1.168);
  tiltGroup.add(powerLed);

  [1.12, 1.32, 1.53].forEach((lx, idx) => {
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 10, 10),
      idx === 0 || idx === 2 ? powerLedMat : darkBezelMat,
    );
    led.position.set(lx, 0.87, 1.168);
    tiltGroup.add(led);
  });

  // BNC Input Ports
  const inputPort = new THREE.Group();
  inputPort.name = 'InputPort';
  tiltGroup.add(inputPort);

  const createBncJack = (x: number, y: number) => {
    const bncGroup = new THREE.Group();
    bncGroup.position.set(x, y, 1.165);

    const hexNut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.036, 6),
      chromeMat,
    );
    hexNut.rotation.x = Math.PI * 0.5;
    bncGroup.add(hexNut);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.13, 20),
      chromeMat,
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.z = 0.06;
    bncGroup.add(barrel);

    const dielectric = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.135, 16),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
    );
    dielectric.rotation.x = Math.PI * 0.5;
    dielectric.position.z = 0.062;
    bncGroup.add(dielectric);

    inputPort.add(bncGroup);
    return bncGroup;
  };

  const ch1BncGroup = createBncJack(0.52, 0.39);
  createBncJack(0.985, 0.39);
  createBncJack(1.45, 0.39);

  // Removable plug visual on CH1 INPUT (shown only when BNC cable is plugged in!)
  const ch1PlugGroup = new THREE.Group();
  ch1PlugGroup.visible = false;
  const plugBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.064, 0.064, 0.14, 20),
    chromeMat,
  );
  plugBody.rotation.x = Math.PI * 0.5;
  plugBody.position.z = 0.14;
  ch1PlugGroup.add(plugBody);

  const strainBoot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.056, 0.14, 16),
    new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.45,
      metalness: 0.2,
    }),
  );
  strainBoot.rotation.x = Math.PI * 0.5;
  strainBoot.position.z = 0.25;
  ch1PlugGroup.add(strainBoot);
  ch1BncGroup.add(ch1PlugGroup);
  tagSubPart(ch1BncGroup, 'scope-ch1-bnc');

  const gndPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.08, 16),
    rubberMat,
  );
  gndPost.rotation.x = Math.PI * 0.5;
  gndPost.position.set(1.22, 0.32, 1.18);
  inputPort.add(gndPost);

  const ch1CableAnchor = new THREE.Object3D();
  ch1CableAnchor.position.set(0, 0, 0.31);
  ch1BncGroup.add(ch1CableAnchor);

  const ch1CableLead = new THREE.Object3D();
  ch1CableLead.position.set(0, 0, 0.56);
  ch1BncGroup.add(ch1CableLead);

  const runtime: AcousticOscilloscopeRuntime = {
    kind: 'oscilloscope',
    scaledRoot,
    tiltGroup,
    crtCanvas,
    crtCtx,
    crtTexture,
    gainKnobPivot,
    timebaseKnobPivot,
    powerLedMat,
    ch1CableAnchor,
    ch1CableLead,
    ch1PlugGroup,
    powerOn: true,
    timebaseMs: LOCKED_TIMEBASE_MS,
    timebaseLocked: true,
    verticalGainV: 1.0,
    frozen: false,
    frozenSimTimeSec: 0,
    frozenEnvelope: 0,
    frozenFreqHz: 256,
    simTimeSec: 0,
    lastCrtDrawMs: 0,
  };

  drawOscilloscopeCRT(runtime, {
    hasMountedFork: false,
    forkCode: 'C4',
    freqHz: 256,
    amplitudeV: 2.0,
    envelope: 0,
    cableConnected: false,
    isVibrating: false,
  });

  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 10. BUILDER 7 — CÁP BNC → CH1 INPUT (`acoustic-bnc-cable`)
// ============================================================================

function buildCoiledRestCableGeo(): THREE.TubeGeometry {
  // Neat resting coaxial loop on workbench (in meters)
  const pts: THREE.Vector3[] = [];
  const R = 0.068;
  pts.push(new THREE.Vector3(-0.095, 0.006, 0.045));
  for (let i = 0; i <= 24; i++) {
    const a = -Math.PI * 0.75 + (i / 24) * Math.PI * 1.85;
    pts.push(
      new THREE.Vector3(
        Math.cos(a) * R,
        0.005 + (i > 12 ? 0.004 : 0),
        Math.sin(a) * R * 0.75,
      ),
    );
  }
  pts.push(new THREE.Vector3(0.095, 0.006, 0.045));
  return new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(pts),
    56,
    0.0034,
    10,
    false,
  );
}

export function buildAcousticBncCableModel(): THREE.Group {
  const outerRoot = new THREE.Group();
  outerRoot.name = 'acoustic_bnc_cable_outer_root';

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.92,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f17,
    roughness: 0.45,
    metalness: 0.18,
  });
  const blueBootMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.4,
    metalness: 0.22,
  });
  const emeraldBootMat = new THREE.MeshStandardMaterial({
    color: 0x059669,
    roughness: 0.4,
    metalness: 0.22,
  });

  const cableMesh = new THREE.Mesh(buildCoiledRestCableGeo(), cableMat);
  cableMesh.castShadow = true;
  outerRoot.add(cableMesh);
  tagSubPart(cableMesh, 'bnc-cable-body');

  // Mic XLR Connector Plug (draggable end 1)
  const micPlugGroup = new THREE.Group();
  micPlugGroup.name = 'BncCableMicPlug';
  const micPlugMetal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0056, 0.0056, 0.018, 16),
    chromeMat,
  );
  micPlugMetal.rotation.z = Math.PI * 0.5;
  micPlugGroup.add(micPlugMetal);
  const micPlugBoot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0044, 0.0058, 0.015, 14),
    emeraldBootMat,
  );
  micPlugBoot.rotation.z = Math.PI * 0.5;
  micPlugBoot.position.x = 0.014;
  micPlugGroup.add(micPlugBoot);
  const micHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 12, 12),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  micPlugGroup.add(micHit);
  micPlugGroup.position.set(-0.095, 0.007, 0.045);
  outerRoot.add(micPlugGroup);
  tagSubPart(micPlugGroup, 'bnc-plug-mic');

  // Scope CH1 BNC Connector Plug (draggable end 2)
  const scopePlugGroup = new THREE.Group();
  scopePlugGroup.name = 'BncCableScopePlug';
  const bncMetal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0066, 0.0066, 0.016, 18),
    chromeMat,
  );
  bncMetal.rotation.z = Math.PI * 0.5;
  scopePlugGroup.add(bncMetal);
  const bncBoot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0046, 0.006, 0.016, 14),
    blueBootMat,
  );
  bncBoot.rotation.z = Math.PI * 0.5;
  bncBoot.position.x = -0.014;
  scopePlugGroup.add(bncBoot);
  const bncHit = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 12, 12),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  scopePlugGroup.add(bncHit);
  scopePlugGroup.position.set(0.095, 0.007, 0.045);
  outerRoot.add(scopePlugGroup);
  tagSubPart(scopePlugGroup, 'bnc-plug-scope');

  const runtime: AcousticBncCableRuntime = {
    kind: 'bnc-cable',
    outerRoot,
    cableMesh,
    micPlugGroup,
    scopePlugGroup,
    connectedMicInstanceId: null,
    connectedScopeInstanceId: null,
    micManuallyUnplugged: false,
    scopeManuallyUnplugged: false,
    draggingEnd: null,
    dragPlugWorldPos: new THREE.Vector3(),
    lastCurveHash: 'rest',
  };
  outerRoot.userData.acousticRuntime = runtime;
  return outerRoot;
}

// ============================================================================
// 11. RUNTIME GETTERS & STATE SYNC
// ============================================================================

export type AnyAcousticRuntime =
  | AcousticForkRackRuntime
  | AcousticResonanceBoxRuntime
  | AcousticRubberMalletRuntime
  | AcousticMicrophoneRuntime
  | AcousticMicStandRuntime
  | AcousticOscilloscopeRuntime
  | AcousticBncCableRuntime;

export function getAcousticRuntime(
  root: THREE.Object3D | null | undefined,
): AnyAcousticRuntime | null {
  if (!root) return null;
  const direct = root.userData?.acousticRuntime as
    | AnyAcousticRuntime
    | undefined;
  if (direct) return direct;
  let found: AnyAcousticRuntime | null = null;
  root.traverse((obj) => {
    if (!found && obj.userData?.acousticRuntime) {
      found = obj.userData.acousticRuntime as AnyAcousticRuntime;
    }
  });
  return found;
}

export function applyAcousticEquipmentState(
  instanceRoot: THREE.Object3D,
  instance: SceneInstance,
): void {
  const rt = getAcousticRuntime(instanceRoot);
  if (!rt) return;
  const st = instance.instanceState;

  if (rt.kind === 'fork-rack') {
    if (typeof st.acousticDecayEnabled === 'boolean') {
      rt.decayEnabled = st.acousticDecayEnabled;
    }
    if (typeof st.acousticMuted === 'boolean') {
      rt.muted = st.acousticMuted;
    }
  } else if (rt.kind === 'resonance-box') {
    if (typeof st.acousticShowSoundWaves === 'boolean') {
      rt.soundWaveVisible = st.acousticShowSoundWaves;
    }
  } else if (rt.kind === 'microphone') {
    const onStand = st.attachmentSlot === 'mic-stand-yoke';
    rt.isMountedOnStand = onStand;
    if (onStand) {
      rt.headGroup.position.set(0, 0, 0);
      rt.headGroup.rotation.set(0, 0, -0.22);
    } else {
      rt.headGroup.position.set(0, 0.14, 0);
      rt.headGroup.rotation.set(0, 0, 0);
    }
  } else if (rt.kind === 'oscilloscope') {
    if (typeof st.acousticScopePowerOn === 'boolean') {
      rt.powerOn = st.acousticScopePowerOn;
    }
    if (typeof st.acousticTimebaseLocked === 'boolean') {
      rt.timebaseLocked = st.acousticTimebaseLocked;
      if (rt.timebaseLocked) {
        rt.timebaseMs = LOCKED_TIMEBASE_MS;
      }
    }
    if (typeof st.acousticTimebaseMs === 'number' && !rt.timebaseLocked) {
      rt.timebaseMs = st.acousticTimebaseMs;
    }
    if (typeof st.acousticVerticalGainV === 'number') {
      rt.verticalGainV = st.acousticVerticalGainV;
    }
    if (typeof st.acousticScopeFrozen === 'boolean') {
      if (st.acousticScopeFrozen && !rt.frozen) {
        rt.frozen = true;
        rt.frozenSimTimeSec = rt.simTimeSec;
      } else if (!st.acousticScopeFrozen) {
        rt.frozen = false;
      }
    }
  } else if (rt.kind === 'bnc-cable') {
    if (typeof st.acousticCableUnplugged === 'boolean') {
      rt.scopeManuallyUnplugged = st.acousticCableUnplugged;
      rt.micManuallyUnplugged = st.acousticCableUnplugged;
    }
  }
}

// ============================================================================
// 12. DIRECT ACTIONS TRIGGERED BY MOUSE DRAG & DROP
// ============================================================================

export function strikeAcousticFork(
  rackRt: AcousticForkRackRuntime,
  nowSec: number,
  intensity = 1.0,
): boolean {
  if (!rackRt.mountedForkId) return false;
  const spec = ACOUSTIC_FORK_SPECS[rackRt.mountedForkId];
  rackRt.vibrationActive = true;
  rackRt.vibrationStartSec = nowSec;
  rackRt.vibrationEnvelope = Math.min(1.25, Math.max(0.4, intensity));
  acousticLabAudio.startTone(
    spec.frequencyHz,
    rackRt.muted,
    0.28,
    rackRt.vibrationEnvelope,
  );
  return true;
}

export function triggerMalletAutoStrike(
  malletRt: AcousticRubberMalletRuntime,
  targetBoxInstanceId: string,
  nowSec: number,
): void {
  malletRt.isAutoStriking = true;
  malletRt.strikeStartSec = nowSec;
  malletRt.strikeImpactFired = false;
  malletRt.targetBoxInstanceId = targetBoxInstanceId;
}

export function mountForkOnResonanceBox(
  rackRt: AcousticForkRackRuntime,
  forkId: AcousticForkId | null,
  boxInstanceId: string | null,
): void {
  const prevFork = rackRt.mountedForkId;
  rackRt.mountedForkId = forkId;
  rackRt.mountedBoxInstanceId = forkId ? boxInstanceId : null;
  if (prevFork !== forkId) {
    // Switching or removing fork resets vibration to 0 V flat baseline (just like original!)
    rackRt.vibrationActive = false;
    rackRt.vibrationEnvelope = 0;
    acousticLabAudio.stopTone();
  }
}

// ============================================================================
// 13. UNIFIED 60FPS WORLD COUPLING LOOP (All 7 Independent Devices!)
// ============================================================================

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpV3 = new THREE.Vector3();
const _tmpV4 = new THREE.Vector3();
const _tmpQ1 = new THREE.Quaternion();
const _tmpQ2 = new THREE.Quaternion();
const _tmpMat1 = new THREE.Matrix4();

export interface AcousticWorldInstanceEntry {
  instance: SceneInstance;
  archetype: string;
  object: THREE.Object3D;
}

export function stepAcousticLabWorld(
  entries: AcousticWorldInstanceEntry[],
  dtRaw: number,
  nowSec: number,
  benchSurfaceY: number,
  onStrikeCallback?: (forkLabel: string, freqHz: number) => void,
): boolean {
  if (entries.length === 0) {
    if (acousticLabAudio.isActive()) {
      acousticLabAudio.stopTone();
    }
    return false;
  }

  const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);

  const racks: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticForkRackRuntime }> = [];
  const boxes: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticResonanceBoxRuntime }> = [];
  const mallets: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticRubberMalletRuntime }> = [];
  const mics: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticMicrophoneRuntime }> = [];
  const scopes: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticOscilloscopeRuntime }> = [];
  const cables: Array<{ inst: SceneInstance; obj: THREE.Object3D; rt: AcousticBncCableRuntime }> = [];

  for (const e of entries) {
    if (!e.instance.visible) continue;
    const rt = getAcousticRuntime(e.object);
    if (!rt) continue;
    if (rt.kind === 'fork-rack') racks.push({ inst: e.instance, obj: e.object, rt });
    else if (rt.kind === 'resonance-box') boxes.push({ inst: e.instance, obj: e.object, rt });
    else if (rt.kind === 'rubber-mallet') mallets.push({ inst: e.instance, obj: e.object, rt });
    else if (rt.kind === 'microphone') mics.push({ inst: e.instance, obj: e.object, rt });
    else if (rt.kind === 'oscilloscope') scopes.push({ inst: e.instance, obj: e.object, rt });
    else if (rt.kind === 'bnc-cable') cables.push({ inst: e.instance, obj: e.object, rt });
  }

  const boxMap = new Map(boxes.map((b) => [b.inst.instanceId, b]));
  const micMap = new Map(mics.map((m) => [m.inst.instanceId, m]));
  const scopeMap = new Map(scopes.map((s) => [s.inst.instanceId, s]));

  // Map each box to the rack+fork mounted in it
  const boxMountedMap = new Map<
    string,
    {
      rackEntry: (typeof racks)[number];
      forkId: AcousticForkId;
    }
  >();

  // -------------------------------------------------------------------------
  // A. Update Tuning Fork Racks & Mounted Fork Positions + Vibration Physics
  // -------------------------------------------------------------------------
  let anyForkVibrating = false;
  let globalActiveRack: (typeof racks)[number] | null = null;

  for (const r of racks) {
    r.obj.updateMatrixWorld(true);
    r.rt.scaledRoot.updateMatrixWorld(true);

    // Clear mount if box was deleted
    if (r.rt.mountedBoxInstanceId && !boxMap.has(r.rt.mountedBoxInstanceId)) {
      mountForkOnResonanceBox(r.rt, null, null);
    }

    if (r.rt.mountedForkId && r.rt.mountedBoxInstanceId) {
      boxMountedMap.set(r.rt.mountedBoxInstanceId, {
        rackEntry: r,
        forkId: r.rt.mountedForkId,
      });
    }

    // Visual return-to-rack target ring when dragging a mounted fork
    const showRackRing =
      r.rt.draggingForkId !== null && r.rt.draggingForkId === r.rt.mountedForkId;
    if (showRackRing && r.rt.draggingForkId) {
      const slotPos = r.rt.forks[r.rt.draggingForkId].slotLocalPos;
      r.rt.rackSlotTargetRing.position.set(slotPos.x, 0.24, slotPos.z);
      r.rt.rackSlotTargetMat.opacity = 0.55 + Math.sin(nowSec * 9) * 0.2;
    } else {
      r.rt.rackSlotTargetMat.opacity = THREE.MathUtils.damp(
        r.rt.rackSlotTargetMat.opacity,
        0,
        12,
        dt,
      );
    }

    // Vibration envelope decay & Web Audio synchronization
    if (r.rt.vibrationActive && r.rt.mountedForkId) {
      const elapsed = Math.max(0, nowSec - r.rt.vibrationStartSec);
      const env = r.rt.decayEnabled ? Math.exp(-elapsed * 0.22) : 1.0;
      r.rt.vibrationEnvelope = env;
      if (env < 0.012) {
        r.rt.vibrationActive = false;
        r.rt.vibrationEnvelope = 0;
        acousticLabAudio.stopTone();
      } else {
        anyForkVibrating = true;
        globalActiveRack = r;
        const spec = ACOUSTIC_FORK_SPECS[r.rt.mountedForkId];
        acousticLabAudio.updateParameters(spec.frequencyHz, r.rt.muted, env);
      }
    } else {
      r.rt.vibrationEnvelope = 0;
    }

    // Position every fork smoothly (dragged, mounted on box, or parked on rack)
    _tmpMat1.copy(r.rt.scaledRoot.matrixWorld).invert();
    r.rt.scaledRoot.getWorldQuaternion(_tmpQ1);
    const invRackQuat = _tmpQ1.clone().invert();

    for (const fid of STANDARD_FORK_IDS) {
      const handle = r.rt.forks[fid];
      const fg = handle.forkGroup;

      if (r.rt.draggingForkId === fid) {
        _tmpV1.copy(r.rt.dragWorldPos).applyMatrix4(_tmpMat1);
        fg.position.x = THREE.MathUtils.damp(fg.position.x, _tmpV1.x, 24, dt);
        fg.position.y = THREE.MathUtils.damp(fg.position.y, _tmpV1.y, 24, dt);
        fg.position.z = THREE.MathUtils.damp(fg.position.z, _tmpV1.z, 24, dt);
        fg.quaternion.slerp(new THREE.Quaternion(), 1 - Math.exp(-12 * dt));
        handle.leftTinePivot.rotation.z = 0;
        handle.rightTinePivot.rotation.z = 0;
      } else if (
        r.rt.mountedForkId === fid &&
        r.rt.mountedBoxInstanceId &&
        boxMap.has(r.rt.mountedBoxInstanceId)
      ) {
        const boxEntry = boxMap.get(r.rt.mountedBoxInstanceId)!;
        boxEntry.obj.updateMatrixWorld(true);
        boxEntry.rt.socketAnchor.getWorldPosition(_tmpV1);
        _tmpV1.applyMatrix4(_tmpMat1);

        boxEntry.rt.scaledRoot.getWorldQuaternion(_tmpQ2);
        const relQuat = invRackQuat.clone().multiply(_tmpQ2);

        fg.position.x = THREE.MathUtils.damp(fg.position.x, _tmpV1.x, 18, dt);
        fg.position.y = THREE.MathUtils.damp(fg.position.y, _tmpV1.y, 18, dt);
        fg.position.z = THREE.MathUtils.damp(fg.position.z, _tmpV1.z, 18, dt);
        fg.quaternion.slerp(relQuat, 1 - Math.exp(-18 * dt));

        // Symmetric Anti-Phase Tine Vibration
        if (r.rt.vibrationActive && r.rt.vibrationEnvelope > 0.015) {
          const spec = ACOUSTIC_FORK_SPECS[fid];
          const visualOmega = (Math.min(spec.frequencyHz, 1024) / 256) * 26;
          const visualOscAngle =
            Math.sin(nowSec * visualOmega) * 0.038 * r.rt.vibrationEnvelope;
          handle.leftTinePivot.rotation.z = visualOscAngle;
          handle.rightTinePivot.rotation.z = -visualOscAngle;
        } else {
          handle.leftTinePivot.rotation.z = 0;
          handle.rightTinePivot.rotation.z = 0;
        }
      } else {
        fg.position.x = THREE.MathUtils.damp(
          fg.position.x,
          handle.slotLocalPos.x,
          16,
          dt,
        );
        fg.position.y = THREE.MathUtils.damp(
          fg.position.y,
          handle.slotLocalPos.y,
          16,
          dt,
        );
        fg.position.z = THREE.MathUtils.damp(
          fg.position.z,
          handle.slotLocalPos.z,
          16,
          dt,
        );
        fg.quaternion.slerp(new THREE.Quaternion(), 1 - Math.exp(-16 * dt));
        handle.leftTinePivot.rotation.z = 0;
        handle.rightTinePivot.rotation.z = 0;
      }
    }
  }

  if (!anyForkVibrating && acousticLabAudio.isActive()) {
    acousticLabAudio.stopTone();
  }

  // -------------------------------------------------------------------------
  // B. Update Rubber Mallets (Click Auto-Strike + Drag-Into-Fork Contact!)
  // -------------------------------------------------------------------------
  for (const m of mallets) {
    m.obj.updateMatrixWorld(true);
    m.rt.scaledRoot.updateMatrixWorld(true);
    if (m.rt.manualStrikeCooldownSec > 0) {
      m.rt.manualStrikeCooldownSec = Math.max(
        0,
        m.rt.manualStrikeCooldownSec - dt,
      );
    }

    if (m.rt.isManualDrag) {
      // Position rubber head near dragged world point so user physically swings mallet into fork!
      _tmpMat1.copy(m.rt.scaledRoot.matrixWorld).invert();
      _tmpV1.copy(m.rt.manualWorldTarget).applyMatrix4(_tmpMat1);
      // Offset pivot by -0.94 on X so the rubber ball tracks the cursor
      const goalX = _tmpV1.x - 0.94;
      const goalY = Math.max(0.22, _tmpV1.y);
      const goalZ = _tmpV1.z;
      m.rt.malletPivot.position.x = THREE.MathUtils.damp(
        m.rt.malletPivot.position.x,
        goalX,
        24,
        dt,
      );
      m.rt.malletPivot.position.y = THREE.MathUtils.damp(
        m.rt.malletPivot.position.y,
        goalY,
        24,
        dt,
      );
      m.rt.malletPivot.position.z = THREE.MathUtils.damp(
        m.rt.malletPivot.position.z,
        goalZ,
        24,
        dt,
      );
      m.rt.malletPivot.rotation.y = THREE.MathUtils.damp(
        m.rt.malletPivot.rotation.y,
        -0.18,
        14,
        dt,
      );
      m.rt.malletPivot.rotation.z = THREE.MathUtils.damp(
        m.rt.malletPivot.rotation.z,
        0.08,
        14,
        dt,
      );

      // Contact detection against every mounted fork on any Resonance Box!
      if (m.rt.manualStrikeCooldownSec <= 0) {
        m.rt.malletHead.getWorldPosition(_tmpV2);
        for (const [boxId, mounted] of boxMountedMap.entries()) {
          const boxEntry = boxMap.get(boxId);
          if (!boxEntry) continue;
          const spec = ACOUSTIC_FORK_SPECS[mounted.forkId];
          boxEntry.rt.socketAnchor.getWorldPosition(_tmpV3);
          const tineMidY =
            _tmpV3.y + (0.74 + spec.tineHeight * 0.55) * ACOUSTIC_WORLD_SCALE;
          const distXZ = Math.hypot(_tmpV2.x - _tmpV3.x, _tmpV2.z - _tmpV3.z);
          const distY = Math.abs(_tmpV2.y - tineMidY);
          if (distXZ <= 0.085 && distY <= 0.14) {
            strikeAcousticFork(mounted.rackEntry.rt, nowSec, 1.0);
            m.rt.manualStrikeCooldownSec = 0.55;
            onStrikeCallback?.(spec.label, spec.frequencyHz);
            break;
          }
        }
      }
    } else if (m.rt.isAutoStriking) {
      const boxEntry = m.rt.targetBoxInstanceId
        ? boxMap.get(m.rt.targetBoxInstanceId)
        : boxes[0];
      const mounted = boxEntry
        ? boxMountedMap.get(boxEntry.inst.instanceId)
        : undefined;

      if (!boxEntry || !mounted) {
        m.rt.isAutoStriking = false;
      } else {
        const spec = ACOUSTIC_FORK_SPECS[mounted.forkId];
        const elapsed = nowSec - m.rt.strikeStartSec;

        // Compute strike target position in mallet's scaledRoot local space
        boxEntry.rt.scaledRoot.updateMatrixWorld(true);
        const leftTineOuterX = -(spec.uSpread + spec.tineWidth * 0.5);
        const strikeLocalBoxY = FORK_MOUNT_LOCAL_Y + 0.74 + spec.tineHeight * 0.62;
        _tmpV1
          .set(leftTineOuterX - 0.11, strikeLocalBoxY, 0)
          .applyMatrix4(boxEntry.rt.scaledRoot.matrixWorld);
        _tmpMat1.copy(m.rt.scaledRoot.matrixWorld).invert();
        _tmpV1.applyMatrix4(_tmpMat1);

        const strikePivotX = _tmpV1.x - 0.94;
        const strikePivotY = _tmpV1.y;
        const strikePivotZ = _tmpV1.z;

        if (elapsed >= 0.24 && !m.rt.strikeImpactFired) {
          m.rt.strikeImpactFired = true;
          strikeAcousticFork(mounted.rackEntry.rt, nowSec, 1.0);
          onStrikeCallback?.(spec.label, spec.frequencyHz);
        }

        if (elapsed < 0.16) {
          const t = elapsed / 0.16;
          const ease = t * t * (3 - 2 * t);
          m.rt.malletPivot.position.set(
            THREE.MathUtils.lerp(m.rt.restPos.x, strikePivotX, ease),
            THREE.MathUtils.lerp(m.rt.restPos.y, strikePivotY, ease),
            THREE.MathUtils.lerp(m.rt.restPos.z, strikePivotZ, ease),
          );
          m.rt.malletPivot.rotation.y = THREE.MathUtils.lerp(
            m.rt.restRotY,
            -0.58,
            ease,
          );
          m.rt.malletPivot.rotation.z = THREE.MathUtils.lerp(0, 0.06, ease);
        } else if (elapsed < 0.25) {
          const t = (elapsed - 0.16) / 0.09;
          const ease = t * t;
          m.rt.malletPivot.position.set(strikePivotX, strikePivotY, strikePivotZ);
          m.rt.malletPivot.rotation.y = THREE.MathUtils.lerp(-0.58, 0.0, ease);
          m.rt.malletPivot.rotation.z = 0.06;
        } else if (elapsed < 0.36) {
          const t = (elapsed - 0.25) / 0.11;
          const ease = 1 - (1 - t) * (1 - t);
          m.rt.malletPivot.position.set(
            THREE.MathUtils.lerp(strikePivotX, strikePivotX - 0.14, ease),
            strikePivotY,
            strikePivotZ,
          );
          m.rt.malletPivot.rotation.y = THREE.MathUtils.lerp(0.0, -0.56, ease);
          m.rt.malletPivot.rotation.z = 0.06;
        } else if (elapsed < 0.58) {
          const t = (elapsed - 0.36) / 0.22;
          const ease = t * t * (3 - 2 * t);
          m.rt.malletPivot.position.set(
            THREE.MathUtils.lerp(strikePivotX - 0.14, m.rt.restPos.x, ease),
            THREE.MathUtils.lerp(strikePivotY, m.rt.restPos.y, ease),
            THREE.MathUtils.lerp(strikePivotZ, m.rt.restPos.z, ease),
          );
          m.rt.malletPivot.rotation.y = THREE.MathUtils.lerp(
            -0.56,
            m.rt.restRotY,
            ease,
          );
          m.rt.malletPivot.rotation.z = THREE.MathUtils.lerp(0.06, 0, ease);
        } else {
          m.rt.malletPivot.position.copy(m.rt.restPos);
          m.rt.malletPivot.rotation.set(0, m.rt.restRotY, 0);
          m.rt.isAutoStriking = false;
        }
      }
    } else {
      m.rt.malletPivot.position.x = THREE.MathUtils.damp(
        m.rt.malletPivot.position.x,
        m.rt.restPos.x,
        10,
        dt,
      );
      m.rt.malletPivot.position.y = THREE.MathUtils.damp(
        m.rt.malletPivot.position.y,
        m.rt.restPos.y,
        10,
        dt,
      );
      m.rt.malletPivot.position.z = THREE.MathUtils.damp(
        m.rt.malletPivot.position.z,
        m.rt.restPos.z,
        10,
        dt,
      );
      m.rt.malletPivot.rotation.y = THREE.MathUtils.damp(
        m.rt.malletPivot.rotation.y,
        m.rt.restRotY,
        10,
        dt,
      );
      m.rt.malletPivot.rotation.z = THREE.MathUtils.damp(
        m.rt.malletPivot.rotation.z,
        0,
        10,
        dt,
      );
    }
  }

  // -------------------------------------------------------------------------
  // C. Update Resonance Boxes (Stickers, Drop-Target Halo, Sound Wave Rings)
  // -------------------------------------------------------------------------
  const anyDraggingFork = racks.some((r) => r.rt.draggingForkId !== null);

  for (const b of boxes) {
    const mounted = boxMountedMap.get(b.inst.instanceId);
    const mountedForkId = mounted?.forkId ?? null;
    const stickerKey = mountedForkId ?? 'none';
    if (b.rt.lastStickerKey !== stickerKey) {
      b.rt.lastStickerKey = stickerKey;
      drawResonanceSticker(b.rt.stickerCtx, b.rt.stickerMap, mountedForkId);
    }

    // Highlight emerald socket halo when user drags any tuning fork
    if (anyDraggingFork) {
      b.rt.socketTargetMat.opacity = 0.55 + Math.sin(nowSec * 9) * 0.25;
      const pulse = 1 + Math.sin(nowSec * 9) * 0.08;
      b.rt.socketTargetRing.scale.set(pulse, pulse, 1);
    } else {
      b.rt.socketTargetMat.opacity = THREE.MathUtils.damp(
        b.rt.socketTargetMat.opacity,
        0,
        12,
        dt,
      );
    }

    // Orient SoundWaveVisualization toward nearest Microphone (or default +X)
    const isVib = Boolean(
      mounted &&
        mounted.rackEntry.rt.vibrationActive &&
        mounted.rackEntry.rt.vibrationEnvelope > 0.03,
    );
    const freqHz = mountedForkId
      ? ACOUSTIC_FORK_SPECS[mountedForkId].frequencyHz
      : 256;
    const env = mounted?.rackEntry.rt.vibrationEnvelope ?? 0;

    if (mics.length > 0 && isVib) {
      b.rt.scaledRoot.updateMatrixWorld(true);
      b.rt.socketAnchor.getWorldPosition(_tmpV1);
      mics[0].obj.getWorldPosition(_tmpV2);
      const worldYawToMic = Math.atan2(_tmpV1.z - _tmpV2.z, _tmpV2.x - _tmpV1.x);
      const boxYaw = b.inst.transform.rotationRad[1] ?? 0;
      b.rt.soundWaveGroup.rotation.y = worldYawToMic - boxYaw;
    } else {
      b.rt.soundWaveGroup.rotation.y = 0;
    }

    b.rt.soundWaveGroup.visible = b.rt.soundWaveVisible;
    const waveSpeed = 1.15 * Math.min(3.2, freqHz / 256);
    for (let i = 0; i < b.rt.waveRings.length; i++) {
      const ring = b.rt.waveRings[i];
      const mat = ring.material as THREE.MeshBasicMaterial;
      if (!isVib || !b.rt.soundWaveVisible) {
        mat.opacity = 0;
      } else {
        const cyclePhase =
          (nowSec * waveSpeed + i / b.rt.waveRings.length) % 1.0;
        ring.position.x = cyclePhase * 1.45;
        const sc = 0.5 + cyclePhase * 0.9;
        ring.scale.set(sc, sc, 1);
        mat.opacity = Math.sin(cyclePhase * Math.PI) * 0.62 * env;
        mat.color.setHex(freqHz >= 512 ? 0xfbbf24 : 0x38bdf8);
      }
    }
  }

  // -------------------------------------------------------------------------
  // D. Update Microphones (Acoustic Pickup Distance & LED Ring Glow)
  // -------------------------------------------------------------------------
  const micPickupMap = new Map<
    string,
    {
      hasMountedFork: boolean;
      forkId: AcousticForkId | null;
      forkCode: string;
      freqHz: number;
      isVibrating: boolean;
      envelope: number;
      amplitudeV: number;
      distanceM: number;
    }
  >();

  for (const m of mics) {
    m.obj.updateMatrixWorld(true);
    m.rt.headGroup.getWorldPosition(_tmpV1);

    let bestDist = 999;
    let bestBoxId: string | null = null;
    for (const [boxId] of boxMountedMap.entries()) {
      const b = boxMap.get(boxId);
      if (!b) continue;
      b.rt.socketAnchor.getWorldPosition(_tmpV2);
      const d = _tmpV1.distanceTo(_tmpV2);
      if (d < bestDist) {
        bestDist = d;
        bestBoxId = boxId;
      }
    }

    const mounted = bestBoxId ? boxMountedMap.get(bestBoxId) : undefined;
    const hasFork = Boolean(mounted);
    const forkId = mounted?.forkId ?? null;
    const spec = forkId ? ACOUSTIC_FORK_SPECS[forkId] : null;
    const isVib = Boolean(mounted && mounted.rackEntry.rt.vibrationActive);
    const rawEnv = mounted?.rackEntry.rt.vibrationEnvelope ?? 0;

    // Realistic distance attenuation: full 2.0V within 0.35m, tapering smoothly up to 1.4m
    const distAtten =
      bestDist < 0.35
        ? 1.0
        : THREE.MathUtils.clamp(1.0 / (1 + (bestDist - 0.35) * 2.2), 0.12, 1.0);
    const effectiveAmpV = 2.0 * distAtten;

    micPickupMap.set(m.inst.instanceId, {
      hasMountedFork: hasFork,
      forkId,
      forkCode: spec?.code ?? 'C4',
      freqHz: spec?.frequencyHz ?? 256,
      isVibrating: isVib,
      envelope: rawEnv,
      amplitudeV: effectiveAmpV,
      distanceM: bestDist < 900 ? bestDist : 0,
    });

    if (isVib && rawEnv > 0.02) {
      m.rt.ledRingMat.emissive.setHex(0x10b981);
      m.rt.ledRingMat.emissiveIntensity = 1.1 + 1.2 * rawEnv * distAtten;
    } else {
      m.rt.ledRingMat.emissive.setHex(0x10b981);
      m.rt.ledRingMat.emissiveIntensity = 0.55;
    }
  }

  // -------------------------------------------------------------------------
  // E. Update Coaxial BNC Cables (Auto-Connect & Live 60FPS Dynamic Routing!)
  // -------------------------------------------------------------------------
  // Track which scope receives signal from which mic
  const scopeSignalSourceMap = new Map<string, string>(); // scopeId -> micId

  for (const s of scopes) {
    s.rt.ch1PlugGroup.visible = false;
  }

  for (const c of cables) {
    c.obj.updateMatrixWorld(true);

    // Clear deleted endpoints
    if (c.rt.connectedMicInstanceId && !micMap.has(c.rt.connectedMicInstanceId)) {
      c.rt.connectedMicInstanceId = null;
    }
    if (
      c.rt.connectedScopeInstanceId &&
      !scopeMap.has(c.rt.connectedScopeInstanceId)
    ) {
      c.rt.connectedScopeInstanceId = null;
    }

    // Auto-connect seamlessly when Mic & Scope are present and user didn't unplug
    if (!c.rt.connectedMicInstanceId && !c.rt.micManuallyUnplugged && mics.length > 0) {
      c.rt.connectedMicInstanceId = mics[0].inst.instanceId;
    }
    if (
      !c.rt.connectedScopeInstanceId &&
      !c.rt.scopeManuallyUnplugged &&
      scopes.length > 0
    ) {
      c.rt.connectedScopeInstanceId = scopes[0].inst.instanceId;
    }

    const micEntry = c.rt.connectedMicInstanceId
      ? micMap.get(c.rt.connectedMicInstanceId)
      : undefined;
    const scopeEntry = c.rt.connectedScopeInstanceId
      ? scopeMap.get(c.rt.connectedScopeInstanceId)
      : undefined;

    const isDraggingPlug = c.rt.draggingEnd !== null;
    const hasActiveLink = Boolean(micEntry || scopeEntry || isDraggingPlug);

    if (micEntry && scopeEntry) {
      scopeSignalSourceMap.set(scopeEntry.inst.instanceId, micEntry.inst.instanceId);
      scopeEntry.rt.ch1PlugGroup.visible = true;
    } else if (scopeEntry) {
      scopeEntry.rt.ch1PlugGroup.visible = true;
    }

    if (hasActiveLink) {
      _tmpMat1.copy(c.obj.matrixWorld).invert();

      // Determine Mic end world pos
      if (c.rt.draggingEnd === 'mic') {
        _tmpV1.copy(c.rt.dragPlugWorldPos);
      } else if (micEntry) {
        micEntry.obj.updateMatrixWorld(true);
        micEntry.rt.cableAnchor.getWorldPosition(_tmpV1);
      } else {
        _tmpV1.set(-0.095, 0.008, 0.045).applyMatrix4(c.obj.matrixWorld);
      }

      // Determine Scope CH1 end world pos & lead
      if (c.rt.draggingEnd === 'scope') {
        _tmpV2.copy(c.rt.dragPlugWorldPos);
        _tmpV3.copy(_tmpV2).add(new THREE.Vector3(0, 0, 0.03));
      } else if (scopeEntry) {
        scopeEntry.obj.updateMatrixWorld(true);
        scopeEntry.rt.ch1CableAnchor.getWorldPosition(_tmpV2);
        scopeEntry.rt.ch1CableLead.getWorldPosition(_tmpV3);
      } else {
        _tmpV2.set(0.095, 0.008, 0.045).applyMatrix4(c.obj.matrixWorld);
        _tmpV3.copy(_tmpV2).add(new THREE.Vector3(0, 0, 0.03));
      }

      const hash = `${_tmpV1.x.toFixed(3)},${_tmpV1.y.toFixed(3)},${_tmpV1.z.toFixed(3)}|${_tmpV2.x.toFixed(3)},${_tmpV2.y.toFixed(3)},${_tmpV2.z.toFixed(3)}|${c.obj.position.x.toFixed(3)},${c.obj.position.z.toFixed(3)}`;

      if (c.rt.lastCurveHash !== hash) {
        c.rt.lastCurveHash = hash;
        const pStart = _tmpV1.clone().applyMatrix4(_tmpMat1);
        const pEnd = _tmpV2.clone().applyMatrix4(_tmpMat1);
        const pLead = _tmpV3.clone().applyMatrix4(_tmpMat1);

        // Compute natural bench-resting midpoint curve in local space
        const benchLocalY = benchSurfaceY - c.obj.position.y + 0.004;
        const mid1 = new THREE.Vector3(
          THREE.MathUtils.lerp(pStart.x, pEnd.x, 0.22),
          Math.max(benchLocalY, pStart.y * 0.45),
          THREE.MathUtils.lerp(pStart.z, pEnd.z, 0.25) + 0.075,
        );
        const mid2 = new THREE.Vector3(
          THREE.MathUtils.lerp(pStart.x, pEnd.x, 0.52),
          benchLocalY,
          Math.max(pStart.z, pEnd.z) + 0.125,
        );
        const mid3 = new THREE.Vector3(
          THREE.MathUtils.lerp(pStart.x, pEnd.x, 0.78),
          benchLocalY,
          Math.max(pStart.z, pEnd.z) + 0.115,
        );

        const curve = new THREE.CatmullRomCurve3([
          pStart,
          mid1,
          mid2,
          mid3,
          pLead,
          pEnd,
        ]);
        const newGeo = new THREE.TubeGeometry(curve, 64, 0.0034, 10, false);
        c.rt.cableMesh.geometry.dispose();
        c.rt.cableMesh.geometry = newGeo;

        c.rt.micPlugGroup.position.copy(pStart);
        c.rt.scopePlugGroup.position.copy(pEnd);
        c.rt.scopePlugGroup.visible = !scopeEntry || c.rt.draggingEnd === 'scope';
        c.rt.micPlugGroup.visible = true;
      }
    } else if (c.rt.lastCurveHash !== 'rest') {
      c.rt.lastCurveHash = 'rest';
      c.rt.cableMesh.geometry.dispose();
      c.rt.cableMesh.geometry = buildCoiledRestCableGeo();
      c.rt.micPlugGroup.position.set(-0.095, 0.007, 0.045);
      c.rt.scopePlugGroup.position.set(0.095, 0.007, 0.045);
      c.rt.micPlugGroup.visible = true;
      c.rt.scopePlugGroup.visible = true;
    }
  }

  // -------------------------------------------------------------------------
  // F. Update Oscilloscopes (Knobs, Power LED, 1024x800 Phosphor CRT Screen)
  // -------------------------------------------------------------------------
  const nowMs = nowSec * 1000;
  for (const s of scopes) {
    const connectedMicId = scopeSignalSourceMap.get(s.inst.instanceId);
    const pickup = connectedMicId ? micPickupMap.get(connectedMicId) : undefined;
    const cableConnected = Boolean(connectedMicId);

    if (!s.rt.frozen && s.rt.powerOn) {
      s.rt.simTimeSec += dt;
      if (pickup && pickup.hasMountedFork) {
        s.rt.frozenFreqHz = pickup.freqHz;
        s.rt.frozenEnvelope = pickup.isVibrating ? pickup.envelope : 0;
      }
    }

    // Smooth rotary knob damping
    const targetTimeKnobRot = -((s.rt.timebaseMs - LOCKED_TIMEBASE_MS) * 0.35);
    const targetGainKnobRot = -((s.rt.verticalGainV - 1.0) * 0.45);
    s.rt.timebaseKnobPivot.rotation.z = THREE.MathUtils.damp(
      s.rt.timebaseKnobPivot.rotation.z,
      targetTimeKnobRot,
      10,
      dt,
    );
    s.rt.gainKnobPivot.rotation.z = THREE.MathUtils.damp(
      s.rt.gainKnobPivot.rotation.z,
      targetGainKnobRot,
      10,
      dt,
    );

    s.rt.powerLedMat.emissiveIntensity = s.rt.powerOn ? 2.2 : 0.05;
    s.rt.powerLedMat.color.setHex(s.rt.powerOn ? 0x22c55e : 0x334155);

    // Redraw CRT canvas smoothly (~30Hz when live, or immediately when needed)
    if (nowMs - s.rt.lastCrtDrawMs >= 30) {
      s.rt.lastCrtDrawMs = nowMs;
      drawOscilloscopeCRT(s.rt, {
        hasMountedFork: pickup?.hasMountedFork ?? false,
        forkCode: pickup?.forkCode ?? 'C4',
        freqHz: pickup?.freqHz ?? 256,
        amplitudeV: pickup?.amplitudeV ?? 2.0,
        envelope: pickup?.envelope ?? 0,
        cableConnected,
        isVibrating: pickup?.isVibrating ?? false,
      });
    }

    const freqHz = pickup?.freqHz ?? 256;
    const windowSec = (HORIZONTAL_DIVISIONS * s.rt.timebaseMs) / 1000;
    acousticTelemetryMap.set(s.inst.instanceId, {
      mountedForkId: pickup?.forkId ?? null,
      frequencyHz: freqHz,
      periodMs: freqHz > 0 ? 1000 / freqHz : 0,
      envelope: s.rt.frozen ? s.rt.frozenEnvelope : (pickup?.envelope ?? 0),
      isVibrating: pickup?.isVibrating ?? false,
      cableConnected,
      micDistanceCm: Math.round((pickup?.distanceM ?? 0) * 100),
      signalStrengthPct: Math.round(((pickup?.amplitudeV ?? 0) / 2.0) * 100),
      timebaseMs: s.rt.timebaseMs,
      timebaseLocked: s.rt.timebaseLocked,
      verticalGainV: s.rt.verticalGainV,
      cyclesVisible: freqHz * windowSec,
      powerOn: s.rt.powerOn,
      frozen: s.rt.frozen,
      decayEnabled: globalActiveRack?.rt.decayEnabled ?? racks[0]?.rt.decayEnabled ?? true,
      muted: globalActiveRack?.rt.muted ?? racks[0]?.rt.muted ?? false,
      soundWaveVisible: boxes[0]?.rt.soundWaveVisible ?? true,
    });
  }

  // Publish live telemetry for Racks, Boxes, Mallets, Mics, Cables
  const primaryScope = scopes[0];
  const primaryBox = boxes[0];
  const primaryRack = racks[0];
  const sharedCableConnected = scopeSignalSourceMap.size > 0;

  for (const r of racks) {
    const fId = r.rt.mountedForkId;
    const freqHz = fId ? ACOUSTIC_FORK_SPECS[fId].frequencyHz : 0;
    const tb = primaryScope?.rt.timebaseMs ?? LOCKED_TIMEBASE_MS;
    acousticTelemetryMap.set(r.inst.instanceId, {
      mountedForkId: fId,
      frequencyHz: freqHz,
      periodMs: freqHz > 0 ? 1000 / freqHz : 0,
      envelope: r.rt.vibrationEnvelope,
      isVibrating: r.rt.vibrationActive,
      cableConnected: sharedCableConnected,
      micDistanceCm: 0,
      signalStrengthPct: 100,
      timebaseMs: tb,
      timebaseLocked: primaryScope?.rt.timebaseLocked ?? true,
      verticalGainV: primaryScope?.rt.verticalGainV ?? 1.0,
      cyclesVisible: (freqHz * HORIZONTAL_DIVISIONS * tb) / 1000,
      powerOn: primaryScope?.rt.powerOn ?? true,
      frozen: primaryScope?.rt.frozen ?? false,
      decayEnabled: r.rt.decayEnabled,
      muted: r.rt.muted,
      soundWaveVisible: primaryBox?.rt.soundWaveVisible ?? true,
    });
  }

  for (const b of boxes) {
    const mounted = boxMountedMap.get(b.inst.instanceId);
    const fId = mounted?.forkId ?? null;
    const freqHz = fId ? ACOUSTIC_FORK_SPECS[fId].frequencyHz : 0;
    const tb = primaryScope?.rt.timebaseMs ?? LOCKED_TIMEBASE_MS;
    acousticTelemetryMap.set(b.inst.instanceId, {
      mountedForkId: fId,
      frequencyHz: freqHz,
      periodMs: freqHz > 0 ? 1000 / freqHz : 0,
      envelope: mounted?.rackEntry.rt.vibrationEnvelope ?? 0,
      isVibrating: mounted?.rackEntry.rt.vibrationActive ?? false,
      cableConnected: sharedCableConnected,
      micDistanceCm: 0,
      signalStrengthPct: 100,
      timebaseMs: tb,
      timebaseLocked: primaryScope?.rt.timebaseLocked ?? true,
      verticalGainV: primaryScope?.rt.verticalGainV ?? 1.0,
      cyclesVisible: (freqHz * HORIZONTAL_DIVISIONS * tb) / 1000,
      powerOn: primaryScope?.rt.powerOn ?? true,
      frozen: primaryScope?.rt.frozen ?? false,
      decayEnabled: mounted?.rackEntry.rt.decayEnabled ?? true,
      muted: mounted?.rackEntry.rt.muted ?? false,
      soundWaveVisible: b.rt.soundWaveVisible,
    });
  }

  for (const m of mics) {
    const pickup = micPickupMap.get(m.inst.instanceId);
    const freqHz = pickup?.freqHz ?? 0;
    acousticTelemetryMap.set(m.inst.instanceId, {
      mountedForkId: pickup?.forkId ?? null,
      frequencyHz: freqHz,
      periodMs: freqHz > 0 ? 1000 / freqHz : 0,
      envelope: pickup?.envelope ?? 0,
      isVibrating: pickup?.isVibrating ?? false,
      cableConnected: Array.from(scopeSignalSourceMap.values()).includes(
        m.inst.instanceId,
      ),
      micDistanceCm: Math.round((pickup?.distanceM ?? 0) * 100),
      signalStrengthPct: Math.round(((pickup?.amplitudeV ?? 0) / 2.0) * 100),
      timebaseMs: primaryScope?.rt.timebaseMs ?? LOCKED_TIMEBASE_MS,
      timebaseLocked: primaryScope?.rt.timebaseLocked ?? true,
      verticalGainV: primaryScope?.rt.verticalGainV ?? 1.0,
      cyclesVisible: 0,
      powerOn: true,
      frozen: false,
      decayEnabled: primaryRack?.rt.decayEnabled ?? true,
      muted: primaryRack?.rt.muted ?? false,
      soundWaveVisible: primaryBox?.rt.soundWaveVisible ?? true,
    });
  }

  for (const c of cables) {
    const connected = Boolean(
      c.rt.connectedMicInstanceId && c.rt.connectedScopeInstanceId,
    );
    acousticTelemetryMap.set(c.inst.instanceId, {
      mountedForkId: primaryRack?.rt.mountedForkId ?? null,
      frequencyHz: primaryRack?.rt.mountedForkId
        ? ACOUSTIC_FORK_SPECS[primaryRack.rt.mountedForkId].frequencyHz
        : 0,
      periodMs: 0,
      envelope: primaryRack?.rt.vibrationEnvelope ?? 0,
      isVibrating: primaryRack?.rt.vibrationActive ?? false,
      cableConnected: connected,
      micDistanceCm: 0,
      signalStrengthPct: connected ? 100 : 0,
      timebaseMs: LOCKED_TIMEBASE_MS,
      timebaseLocked: true,
      verticalGainV: 1.0,
      cyclesVisible: 0,
      powerOn: true,
      frozen: false,
      decayEnabled: true,
      muted: false,
      soundWaveVisible: true,
    });
  }

  return true;
}

// ============================================================================
// 14. FLOATING 3D LABEL BADGE HELPER
// ============================================================================

export function getAcousticEquipmentLabelInfo(
  inst: SceneInstance,
  arch: string,
): {
  readoutBadge: string;
  isDigitalScale: boolean;
  interactionHint: string;
} {
  const live = acousticTelemetryMap.get(inst.instanceId);

  switch (arch) {
    case 'acoustic-fork-rack': {
      const fId = live?.mountedForkId;
      const mountedTxt = fId
        ? `Đang lắp: ${ACOUSTIC_FORK_SPECS[fId].code} (${ACOUSTIC_FORK_SPECS[fId].frequencyHz} Hz)`
        : '4 âm thoa trên giá';
      return {
        readoutBadge: `Giá 4 âm thoa · ${mountedTxt}`,
        isDigitalScale: true,
        interactionHint:
          'Kéo trực tiếp 1 thanh âm thoa (C3/C4/C5/C6) sang lỗ giữa Hộp cộng hưởng · Kéo phần giá gỗ để di chuyển giá.',
      };
    }
    case 'acoustic-resonance-box': {
      const fId = live?.mountedForkId;
      const txt = fId
        ? `${ACOUSTIC_FORK_SPECS[fId].code} · ${ACOUSTIC_FORK_SPECS[fId].frequencyHz} Hz${live?.isVibrating ? ` · ${Math.round((live.envelope ?? 0) * 100)}%` : ''}`
        : 'Trống (Chờ lắp âm thoa)';
      return {
        readoutBadge: `Hộp cộng hưởng · ${txt}`,
        isDigitalScale: true,
        interactionHint:
          'Kéo âm thoa từ Giá 4 âm thoa thả vào lỗ giữa hộp · Dùng Búa cao su gõ vào nhánh âm thoa.',
      };
    }
    case 'acoustic-rubber-mallet':
      return {
        readoutBadge: 'Búa cao su · Kéo gõ âm thoa',
        isDigitalScale: false,
        interactionHint:
          'Kéo đầu búa cao su chạm vào nhánh âm thoa đang lắp (hoặc nhấp vào búa để vung gõ) · Kéo đế đen để dời giá búa.',
      };
    case 'acoustic-microphone':
      return {
        readoutBadge: `Micro thu âm · ${live?.cableConnected ? 'Đã nối BNC' : 'Chưa nối cáp'}${live && live.micDistanceCm > 0 ? ` · ${live.micDistanceCm} cm` : ''}`,
        isDigitalScale: true,
        interactionHint:
          'Kéo Micro đặt vào ngàm chữ U của Giá đỡ micro hoặc dời gần/xa Hộp cộng hưởng để khảo sát biên độ thu âm.',
      };
    case 'acoustic-mic-stand':
      return {
        readoutBadge: 'Giá đỡ micro · Ngàm chữ U',
        isDigitalScale: false,
        interactionHint:
          'Kéo Micro thu âm đặt lên đỉnh ngàm chữ U để cố định hướng thu · Kéo chân đế để dời cả bộ.',
      };
    case 'acoustic-oscilloscope': {
      const fTxt =
        live && live.cableConnected && live.mountedForkId
          ? `f=${live.frequencyHz}Hz · T=${live.periodMs.toFixed(2)}ms`
          : live?.powerOn === false
            ? 'NGUỒN TẮT'
            : live?.cableConnected
              ? '0 V · Chờ gõ búa'
              : 'CH1: Chưa nối cáp';
      return {
        readoutBadge: `Dao động kí · ${fTxt}`,
        isDigitalScale: true,
        interactionHint:
          'Kéo xoay núm đỏ VOLTS/DIV & núm xanh TIME/DIV ngay trên máy · Nhấp màn hình CRT để Giữ sóng/Đo T · Nhấp nút POWER đỏ để bật/tắt.',
      };
    }
    case 'acoustic-bnc-cable':
      return {
        readoutBadge: live?.cableConnected
          ? 'Cáp BNC → CH1 INPUT · ĐÃ NỐI'
          : 'Cáp BNC → CH1 INPUT · CHƯA NỐI',
        isDigitalScale: true,
        interactionHint:
          'Tự động nối giữa Micro thu âm và cổng CH1 INPUT · Kéo đầu giắc xanh/lục để rút ra hoặc cắm lại.',
      };
    default:
      return {
        readoutBadge: 'Thiết bị âm học',
        isDigitalScale: false,
        interactionHint: '',
      };
  }
}
