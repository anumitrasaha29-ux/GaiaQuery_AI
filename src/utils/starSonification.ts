import { bpRpToStarColor, enrichStarSpectralClass } from '../constants.ts';
import type { CelestialFormation } from '../data/constellations.ts';
import type { SpectralClass, StarRecord } from '../types.ts';

/**
 * Estimates stellar effective surface temperature in Kelvin (2,400 K - 35,000 K)
 * using Gaia's measured teff_gspphot or Ballesteros' blackbody approximation from BP-RP.
 */
export function estimateStarTemperatureK(star: StarRecord): number {
  if (
    typeof star.teff_gspphot === 'number' &&
    Number.isFinite(star.teff_gspphot) &&
    star.teff_gspphot > 1500
  ) {
    return Math.round(star.teff_gspphot);
  }
  const bpRp = typeof star.bp_rp === 'number' && Number.isFinite(star.bp_rp) ? star.bp_rp : 0.82;
  const bv = Math.max(-0.35, Math.min(2.2, bpRp * 0.78 - 0.05));
  const tEff = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  return Math.round(Math.max(2400, Math.min(35000, tEff)));
}

/**
 * Estimates bolometric-like luminosity relative to our Sun (L_sun) from Absolute Magnitude M_G.
 * Sun M_G ≈ 4.67 -> L = 1.0 L_sun.
 */
export function estimateStarLuminositySolar(star: StarRecord): number {
  const mG = typeof star.abs_mag === 'number' && Number.isFinite(star.abs_mag) ? star.abs_mag : 4.67;
  const lum = Math.pow(10, 0.4 * (4.67 - mG));
  return Math.max(0.0001, Math.min(500000, lum));
}

export function formatLuminositySolar(lum: number): string {
  if (lum >= 100) return `${Math.round(lum).toLocaleString()} L☉`;
  if (lum >= 10) return `${lum.toFixed(1)} L☉`;
  if (lum >= 0.1) return `${lum.toFixed(2)} L☉`;
  return `${lum.toFixed(4)} L☉`;
}

/**
 * Estimates surface metallicity [Fe/H] in dex (-2.20 to +0.45) using Gaia DR3 mh_gspphot
 * when present, or stellar population kinematics (pm, radial_velocity) and HR locus.
 */
export function estimateStarMetallicityFeH(star: StarRecord): number {
  if (typeof star.mh_gspphot === 'number' && Number.isFinite(star.mh_gspphot)) {
    return Number(Math.max(-2.4, Math.min(0.5, star.mh_gspphot)).toFixed(2));
  }

  const seed = Number(star.source_id.slice(-4)) || 1337;
  const bpRp = typeof star.bp_rp === 'number' && Number.isFinite(star.bp_rp) ? star.bp_rp : 0.82;
  const mG = typeof star.abs_mag === 'number' && Number.isFinite(star.abs_mag) ? star.abs_mag : 4.67;
  const pmTotal =
    typeof star.pm === 'number' && Number.isFinite(star.pm)
      ? star.pm
      : Math.hypot(star.pmra ?? 0, star.pmdec ?? 0);
  const absRv =
    typeof star.radial_velocity === 'number' && Number.isFinite(star.radial_velocity)
      ? Math.abs(star.radial_velocity)
      : 0;

  const isWhiteDwarf = mG > 9.5 && bpRp < 1.1;
  const isHotYoung = bpRp < 0.35 && mG < 3.2;

  // High-proper-motion or high-RV stars sample thicker disk & halo metal-poor populations
  const kinematicDrop = Math.min(1.85, pmTotal / 170 + absRv / 90);
  const scatter = (((seed % 29) - 14) / 14) * 0.16;

  let baseFeH = 0.04;
  if (isHotYoung) {
    baseFeH = 0.14;
  } else if (isWhiteDwarf) {
    baseFeH = -0.28;
  } else if (bpRp > 1.6) {
    baseFeH = -0.06;
  }

  const estimated = baseFeH - kinematicDrop * 0.72 + scatter;
  return Number(Math.max(-2.2, Math.min(0.45, estimated)).toFixed(2));
}

/**
 * Estimates stellar age in Gyr (0.02 - 13.50 Gyr) using Gaia FLAME age when available,
 * or main-sequence turnoff lifetime, evolved HR stage, kinematics, and metallicity.
 */
export function estimateStarAgeGyr(star: StarRecord): number {
  if (
    typeof star.age_flame === 'number' &&
    Number.isFinite(star.age_flame) &&
    star.age_flame > 0
  ) {
    return Number(Math.max(0.02, Math.min(13.5, star.age_flame)).toFixed(2));
  }

  const seed = Number(star.source_id.slice(-4)) || 4242;
  const tempK = estimateStarTemperatureK(star);
  const bpRp = typeof star.bp_rp === 'number' && Number.isFinite(star.bp_rp) ? star.bp_rp : 0.82;
  const mG = typeof star.abs_mag === 'number' && Number.isFinite(star.abs_mag) ? star.abs_mag : 4.67;
  const feh = estimateStarMetallicityFeH(star);
  const pmTotal =
    typeof star.pm === 'number' && Number.isFinite(star.pm)
      ? star.pm
      : Math.hypot(star.pmra ?? 0, star.pmdec ?? 0);
  const absRv =
    typeof star.radial_velocity === 'number' && Number.isFinite(star.radial_velocity)
      ? Math.abs(star.radial_velocity)
      : 0;

  const isWhiteDwarf = mG > 9.5 && bpRp < 1.1;
  const isGiant = mG < 2.3 && bpRp >= 0.9;
  const jitter = ((seed % 37) / 36 - 0.5) * 1.4;
  const metalOldBoost = Math.max(0, -feh) * 3.8;
  const kinematicBoost = Math.min(4.5, pmTotal / 65 + absRv / 32);

  let ageGyr: number;
  if (isWhiteDwarf) {
    // Remnant cooling + progenitor MS lifetime
    ageGyr = 4.6 + Math.min(4.2, (mG - 9.5) * 0.85) + metalOldBoost * 0.45 + jitter * 0.8;
  } else if (tempK >= 10500 || (bpRp < 0.15 && mG < 2.5)) {
    // Short-lived O / B supergiants & MS stars
    ageGyr = 0.04 + Math.max(0, (18000 - Math.min(18000, tempK)) / 18000) * 0.48 + ((seed % 11) / 11) * 0.18;
  } else if (tempK >= 7300 && !isGiant) {
    // A-type main sequence
    ageGyr = 0.35 + ((10500 - tempK) / 3200) * 1.35 + ((seed % 13) / 13) * 0.55;
  } else if (isGiant) {
    // Evolved K/M/G giants
    ageGyr = 3.4 + metalOldBoost * 0.85 + kinematicBoost * 0.5 + jitter;
  } else if (tempK >= 5950) {
    // F-type
    ageGyr = 1.4 + ((7300 - tempK) / 1350) * 2.2 + metalOldBoost * 0.65 + kinematicBoost * 0.35 + jitter * 0.6;
  } else if (tempK >= 5150) {
    // G-type solar analogs (Sun ≈ 4.6 Gyr)
    ageGyr = 3.8 + metalOldBoost * 0.8 + kinematicBoost * 0.45 + jitter * 0.9;
  } else {
    // Long-lived K & M dwarfs
    ageGyr = 4.2 + metalOldBoost * 1.05 + kinematicBoost * 0.65 + jitter * 1.3;
  }

  return Number(Math.max(0.02, Math.min(13.5, ageGyr)).toFixed(2));
}

export function formatMetallicityFeH(feh: number): string {
  return `${feh >= 0 ? '+' : ''}${feh.toFixed(2)} dex`;
}

export type DopplerRectifierMode = 'rest_frame' | 'full_wave' | 'half_wave';
export type HumNotchHz = 'off' | 50 | 60;

export interface AudioDspSettings {
  dopplerRectifierOn: boolean;
  rectifierMode: DopplerRectifierMode;
  rectifierStrength: number; // 0..100 (% of Doppler pitch shift rectified back to rest frame)
  noiseCancellerOn: boolean;
  noiseSuppressionStrength: number; // 0..100 (% active noise cancellation depth)
  humNotchHz: HumNotchHz;
}

export const DEFAULT_AUDIO_DSP_SETTINGS: AudioDspSettings = {
  dopplerRectifierOn: true,
  rectifierMode: 'rest_frame',
  rectifierStrength: 100,
  noiseCancellerOn: true,
  noiseSuppressionStrength: 70,
  humNotchHz: 60,
};

export interface SoundEnvelopeProfile {
  spectralClass: SpectralClass;
  isWhiteDwarf: boolean;
  label: string;
  instrumentTag: string;
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
  waveform: OscillatorType;
  harmonicWave: OscillatorType;
  intervalRatioA: number;
  intervalRatioB: number;
  fmRatio: number;
  fmDepthHz: number;
  filterQ: number;
  lfoRateHz: number;
  echoMix: number;
}

interface VoiceArchetype {
  label: string;
  instrumentTag: string;
  minHz: number;
  maxHz: number;
  tLow: number;
  tHigh: number;
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
  waveform: OscillatorType;
  harmonicWave: OscillatorType;
  intervalRatioA: number;
  intervalRatioB: number;
  fmRatio: number;
  fmDepthHz: number;
  cutoffMin: number;
  cutoffMax: number;
  filterQ: number;
  lfoRateHz: number;
  echoMix: number;
}

const WHITE_DWARF_VOICE: VoiceArchetype = {
  label: 'Diamond Pulsar Chime',
  instrumentTag: 'Crystalline Bell · Rapid Spin',
  minHz: 740,
  maxHz: 1380,
  tLow: 6000,
  tHigh: 35000,
  attackSec: 0.015,
  decaySec: 0.35,
  sustainLevel: 0.38,
  releaseSec: 1.5,
  waveform: 'sine',
  harmonicWave: 'sine',
  intervalRatioA: 2.756,
  intervalRatioB: 4.07,
  fmRatio: 1.414,
  fmDepthHz: 95,
  cutoffMin: 2400,
  cutoffMax: 4800,
  filterQ: 4.2,
  lfoRateHz: 4.4,
  echoMix: 0.38,
};

const CLASS_VOICES: Record<SpectralClass, VoiceArchetype> = {
  O: {
    label: 'Blue Supergiant Plasma Choir',
    instrumentTag: 'Solar-Wind Choir · Turbulent FM',
    minHz: 680,
    maxHz: 1180,
    tLow: 25000,
    tHigh: 45000,
    attackSec: 0.05,
    decaySec: 0.32,
    sustainLevel: 0.85,
    releaseSec: 1.4,
    waveform: 'sawtooth',
    harmonicWave: 'triangle',
    intervalRatioA: 1.5,
    intervalRatioB: 2.25,
    fmRatio: 2.0,
    fmDepthHz: 65,
    cutoffMin: 2200,
    cutoffMax: 4200,
    filterQ: 3.1,
    lfoRateHz: 3.8,
    echoMix: 0.34,
  },
  B: {
    label: 'Sapphire Glass Resonance',
    instrumentTag: 'High Choir Pad · Airy Shimmer',
    minHz: 490,
    maxHz: 780,
    tLow: 10000,
    tHigh: 25000,
    attackSec: 0.08,
    decaySec: 0.45,
    sustainLevel: 0.78,
    releaseSec: 1.35,
    waveform: 'triangle',
    harmonicWave: 'sine',
    intervalRatioA: 1.5,
    intervalRatioB: 2.0,
    fmRatio: 3.0,
    fmDepthHz: 32,
    cutoffMin: 1700,
    cutoffMax: 3400,
    filterQ: 2.4,
    lfoRateHz: 1.65,
    echoMix: 0.3,
  },
  A: {
    label: 'Crystalline Celestial Harp',
    instrumentTag: 'Plucked Harp Overtones · Bright Bell',
    minHz: 360,
    maxHz: 540,
    tLow: 7500,
    tHigh: 10000,
    attackSec: 0.025,
    decaySec: 0.65,
    sustainLevel: 0.54,
    releaseSec: 1.45,
    waveform: 'sine',
    harmonicWave: 'triangle',
    intervalRatioA: 2.0,
    intervalRatioB: 3.0,
    fmRatio: 2.0,
    fmDepthHz: 24,
    cutoffMin: 1500,
    cutoffMax: 3100,
    filterQ: 2.0,
    lfoRateHz: 0.85,
    echoMix: 0.28,
  },
  F: {
    label: 'Amber Woodwind Triad',
    instrumentTag: 'Warm Flute/Reed · Harmonic Swell',
    minHz: 265,
    maxHz: 365,
    tLow: 6000,
    tHigh: 7500,
    attackSec: 0.14,
    decaySec: 0.55,
    sustainLevel: 0.68,
    releaseSec: 1.2,
    waveform: 'triangle',
    harmonicWave: 'sine',
    intervalRatioA: 1.25,
    intervalRatioB: 1.5,
    fmRatio: 1.0,
    fmDepthHz: 12,
    cutoffMin: 1100,
    cutoffMax: 2200,
    filterQ: 1.5,
    lfoRateHz: 0.58,
    echoMix: 0.22,
  },
  G: {
    label: 'Helioseismic Solar Organ',
    instrumentTag: 'Balanced Organ · 5-Min Acoustic Pulse',
    minHz: 185,
    maxHz: 255,
    tLow: 5200,
    tHigh: 6000,
    attackSec: 0.22,
    decaySec: 0.68,
    sustainLevel: 0.64,
    releaseSec: 1.25,
    waveform: 'sine',
    harmonicWave: 'triangle',
    intervalRatioA: 1.5,
    intervalRatioB: 0.5,
    fmRatio: 0.5,
    fmDepthHz: 6,
    cutoffMin: 780,
    cutoffMax: 1650,
    filterQ: 1.2,
    lfoRateHz: 0.34,
    echoMix: 0.16,
  },
  K: {
    label: 'Orange Giant Brass Horn',
    instrumentTag: 'Deep Brass Baritone · Slow Convection',
    minHz: 118,
    maxHz: 182,
    tLow: 3700,
    tHigh: 5200,
    attackSec: 0.32,
    decaySec: 0.8,
    sustainLevel: 0.62,
    releaseSec: 1.45,
    waveform: 'sawtooth',
    harmonicWave: 'sine',
    intervalRatioA: 0.5,
    intervalRatioB: 1.5,
    fmRatio: 0.5,
    fmDepthHz: 8,
    cutoffMin: 460,
    cutoffMax: 1050,
    filterQ: 1.8,
    lfoRateHz: 0.22,
    echoMix: 0.18,
  },
  M: {
    label: 'Red Dwarf Sub-Bass Cello',
    instrumentTag: 'Deep Cello/Bass · Convective Rumble',
    minHz: 64,
    maxHz: 112,
    tLow: 2200,
    tHigh: 3700,
    attackSec: 0.42,
    decaySec: 0.95,
    sustainLevel: 0.58,
    releaseSec: 1.8,
    waveform: 'triangle',
    harmonicWave: 'sine',
    intervalRatioA: 0.5,
    intervalRatioB: 1.2,
    fmRatio: 0.25,
    fmDepthHz: 4.5,
    cutoffMin: 260,
    cutoffMax: 620,
    filterQ: 2.2,
    lfoRateHz: 0.13,
    echoMix: 0.24,
  },
};

export interface EnvelopeTuning {
  attackSec?: number;
  decaySec?: number;
  sustainLevel?: number;
  releaseSec?: number;
  waveform?: OscillatorType;
}

function selectVoiceArchetype(
  star: StarRecord,
  spectralClass: SpectralClass
): { archetype: VoiceArchetype; isWhiteDwarf: boolean } {
  const bpRp = typeof star.bp_rp === 'number' && Number.isFinite(star.bp_rp) ? star.bp_rp : 0.8;
  const isWhiteDwarf = star.abs_mag !== null && star.abs_mag > 9.5 && bpRp < 1.1;
  if (isWhiteDwarf) {
    return { archetype: WHITE_DWARF_VOICE, isWhiteDwarf: true };
  }
  return { archetype: CLASS_VOICES[spectralClass], isWhiteDwarf: false };
}

export function computeSoundEnvelope(
  star: StarRecord,
  tempK = estimateStarTemperatureK(star),
  luminositySolar = estimateStarLuminositySolar(star),
  tuning?: EnvelopeTuning | null
): SoundEnvelopeProfile {
  const spectralClass = enrichStarSpectralClass(star);
  const { archetype, isWhiteDwarf } = selectVoiceArchetype(star, spectralClass);

  const lNorm = Math.max(0, Math.min(1, (Math.log10(luminositySolar) + 4) / 8));
  const distPc = star.distance_pc ?? 40;
  const distNorm = Math.max(0, Math.min(1, Math.log10(Math.max(1, distPc)) / 3));
  const rv =
    typeof star.radial_velocity === 'number' && Number.isFinite(star.radial_velocity)
      ? star.radial_velocity
      : 0;

  return {
    spectralClass,
    isWhiteDwarf,
    label: tuning && Object.keys(tuning).length > 0 ? `${archetype.label} (Tuned)` : archetype.label,
    instrumentTag: archetype.instrumentTag,
    attackSec: tuning?.attackSec ?? archetype.attackSec,
    decaySec: tuning?.decaySec ?? archetype.decaySec,
    sustainLevel: tuning?.sustainLevel ?? archetype.sustainLevel,
    releaseSec:
      tuning?.releaseSec ?? Number((archetype.releaseSec * (0.9 + distNorm * 0.35)).toFixed(2)),
    waveform: tuning?.waveform ?? archetype.waveform,
    harmonicWave: archetype.harmonicWave,
    intervalRatioA: archetype.intervalRatioA,
    intervalRatioB: archetype.intervalRatioB,
    fmRatio: archetype.fmRatio,
    fmDepthHz: Number((archetype.fmDepthHz * (0.75 + lNorm * 0.65)).toFixed(1)),
    filterQ: archetype.filterQ,
    lfoRateHz: Number(
      (archetype.lfoRateHz * (1 + Math.max(-0.35, Math.min(0.45, -rv / 120)))).toFixed(2)
    ),
    echoMix: Number(Math.min(0.48, archetype.echoMix * (0.7 + distNorm * 0.65)).toFixed(2)),
  };
}

export interface SonificationTelemetry {
  tempK: number;
  luminositySolar: number;
  frequencyHz: number;
  observedFrequencyHz: number;
  restFrameFrequencyHz: number;
  dopplerDeltaHz: number;
  radialVelocityKms: number;
  noiseReductionDb: number;
  cutoffHz: number;
  color: string;
  envelope: SoundEnvelopeProfile;
}

export function computeSonificationParams(
  star: StarRecord,
  tuning?: EnvelopeTuning | null,
  dsp?: AudioDspSettings | null
): SonificationTelemetry {
  const tempK = estimateStarTemperatureK(star);
  const luminositySolar = estimateStarLuminositySolar(star);
  const spectralClass = enrichStarSpectralClass(star);
  const { archetype } = selectVoiceArchetype(star, spectralClass);

  const localNorm = Math.max(
    0,
    Math.min(1, (tempK - archetype.tLow) / Math.max(200, archetype.tHigh - archetype.tLow))
  );
  const seed = Number(star.source_id.slice(-3)) || 123;
  const microDetune = 0.96 + ((seed % 17) / 16) * 0.08;
  const rv =
    typeof star.radial_velocity === 'number' && Number.isFinite(star.radial_velocity)
      ? star.radial_velocity
      : ((seed % 60) - 30) * 0.4;

  // Classical audible Doppler pitch factor: blueshift (rv < 0) raises pitch, redshift (rv > 0) lowers pitch
  const dopplerFactor = Math.max(0.84, Math.min(1.18, 1 - rv / 380));
  const restFrameRaw =
    archetype.minHz * Math.pow(archetype.maxHz / archetype.minHz, localNorm) * microDetune;
  const restFrameFrequencyHz = Number(Math.max(55, Math.min(1480, restFrameRaw)).toFixed(1));
  const observedFrequencyHz = Number(
    Math.max(55, Math.min(1480, restFrameRaw * dopplerFactor)).toFixed(1)
  );

  // Doppler Shift Audio Rectifier blends observed shifted pitch back toward the star's intrinsic rest-frame frequency
  const rectFraction = dsp?.dopplerRectifierOn
    ? Math.max(0, Math.min(1, dsp.rectifierStrength / 100))
    : 0;
  const effectiveFreq =
    observedFrequencyHz + (restFrameFrequencyHz - observedFrequencyHz) * rectFraction;
  const frequencyHz = Number(Math.max(55, Math.min(1480, effectiveFreq)).toFixed(1));
  const dopplerDeltaHz = Number((frequencyHz - observedFrequencyHz).toFixed(1));

  const noiseReductionDb = dsp?.noiseCancellerOn
    ? Number(((dsp.noiseSuppressionStrength / 100) * 18 + (dsp.humNotchHz !== 'off' ? 6 : 0)).toFixed(1))
    : 0;

  const lNorm = Math.max(0, Math.min(1, (Math.log10(luminositySolar) + 4) / 8));
  const cutoffHz = Math.round(
    archetype.cutoffMin + lNorm * (archetype.cutoffMax - archetype.cutoffMin)
  );

  return {
    tempK,
    luminositySolar,
    frequencyHz,
    observedFrequencyHz,
    restFrameFrequencyHz,
    dopplerDeltaHz,
    radialVelocityKms: Number(rv.toFixed(1)),
    noiseReductionDb,
    cutoffHz,
    color: bpRpToStarColor(star.bp_rp),
    envelope: computeSoundEnvelope(star, tempK, luminositySolar, tuning),
  };
}

function buildRectifierCurve(mode: DopplerRectifierMode): Float32Array<ArrayBuffer> {
  const samples = 2048;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    if (mode === 'full_wave') {
      // Smooth full-wave rectifier |x| centered to zero-mean for clean harmonic doubling
      curve[i] = Math.abs(x) * 1.15 - 0.32;
    } else if (mode === 'half_wave') {
      // Smooth half-wave diode rectifier
      curve[i] = x > 0 ? x * 1.25 - 0.16 : -0.16;
    } else {
      // Clean rest-frame linear pass-through
      curve[i] = x;
    }
  }
  return curve;
}

/**
 * Multi-Timbre Web Audio Stellar Voice Synthesizer with:
 * - Real-time Doppler Shift Audio Rectifier (Rest-Frame de-shifting + WaveShaper full/half-wave rectification)
 * - Multi-Stage Adaptive Noise Canceller (Rumble HPF, 50/60 Hz Notch Hum Filter, HF Static LPF, FM/Echo Denoising, Dynamics Compressor)
 * - Live AnalyserNode telemetry for oscilloscope rendering
 */
// Cosmic Lydian / Pentatonic scale frequencies (Hz) for multi-star constellation harmonies
const CONSTELLATION_SCALE_HZ = [
  146.83, // D3
  164.81, // E3
  196.0,  // G3
  220.0,  // A3
  246.94, // B3
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  392.0,  // G4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
];

function hexColorWarmth(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  // 0 = hot blue, 1 = cool red/orange
  return Math.max(0, Math.min(1, (r - b + 1) * 0.5));
}

function buildConstellationVoiceNotes(formation: CelestialFormation): number[] {
  if (formation.nodes.length === 0) {
    // Celestial entities (e.g. Aetheris Voyager, Astral Nebula Spirit): ethereal cosmic chord
    const baseIdx = Math.round((1 - hexColorWarmth(formation.colorHex)) * 4) + 1;
    return [
      CONSTELLATION_SCALE_HZ[baseIdx],
      CONSTELLATION_SCALE_HZ[baseIdx + 2],
      CONSTELLATION_SCALE_HZ[baseIdx + 4],
      CONSTELLATION_SCALE_HZ[baseIdx + 6],
    ];
  }

  return formation.nodes.map((node, idx) => {
    const warmth = hexColorWarmth(node.color); // 0 = blue (high), 1 = red (low)
    const brightBoost = Math.max(-0.2, Math.min(0.25, (2.2 - node.mag) * 0.08));
    const norm = Math.max(0, Math.min(1, 1 - warmth * 0.72 + brightBoost));
    const scaleIdx = Math.min(
      CONSTELLATION_SCALE_HZ.length - 1,
      Math.max(0, Math.round(norm * (CONSTELLATION_SCALE_HZ.length - 1)))
    );
    // Avoid consecutive duplicate pitches for richer constellation melodies
    const nudge = idx % 2 === 1 && scaleIdx > 0 && scaleIdx < CONSTELLATION_SCALE_HZ.length - 1 ? 1 : 0;
    return CONSTELLATION_SCALE_HZ[Math.min(CONSTELLATION_SCALE_HZ.length - 1, scaleIdx + nudge)];
  });
}

export function computeConstellationSonificationParams(
  formation: CelestialFormation,
  dsp?: AudioDspSettings | null
): SonificationTelemetry {
  const notes = buildConstellationVoiceNotes(formation);
  const meanHz =
    notes.reduce((sum, f) => sum + f, 0) / Math.max(1, notes.length);
  const warmth = hexColorWarmth(formation.colorHex);
  const tempK = Math.round(3600 + (1 - warmth) * 14500);
  const rv = ((formation.raDeg % 60) - 30) * 0.5;
  const dopplerFactor = Math.max(0.86, Math.min(1.15, 1 - rv / 380));
  const restFrameFrequencyHz = Number(meanHz.toFixed(1));
  const observedFrequencyHz = Number((meanHz * dopplerFactor).toFixed(1));
  const rectFraction = dsp?.dopplerRectifierOn
    ? Math.max(0, Math.min(1, dsp.rectifierStrength / 100))
    : 0;
  const frequencyHz = Number(
    (observedFrequencyHz + (restFrameFrequencyHz - observedFrequencyHz) * rectFraction).toFixed(1)
  );
  const noiseReductionDb = dsp?.noiseCancellerOn
    ? Number(((dsp.noiseSuppressionStrength / 100) * 18 + (dsp.humNotchHz !== 'off' ? 6 : 0)).toFixed(1))
    : 0;

  return {
    tempK,
    luminositySolar: Number((12 + Math.max(1, formation.nodes.length) * 18).toFixed(1)),
    frequencyHz,
    observedFrequencyHz,
    restFrameFrequencyHz,
    dopplerDeltaHz: Number((frequencyHz - observedFrequencyHz).toFixed(1)),
    radialVelocityKms: Number(rv.toFixed(1)),
    noiseReductionDb,
    cutoffHz: 1850,
    color: formation.colorHex,
    envelope: {
      spectralClass: warmth < 0.42 ? 'B' : warmth < 0.65 ? 'A' : 'K',
      isWhiteDwarf: false,
      label: `${formation.name} Constellation Choir`,
      instrumentTag:
        formation.nodes.length > 0
          ? `${formation.nodes.length}-Star Celestial Arpeggio`
          : 'Deep Space Harmonic Pad',
      attackSec: 0.16,
      decaySec: 0.55,
      sustainLevel: 0.66,
      releaseSec: 1.5,
      waveform: 'triangle',
      harmonicWave: 'sine',
      intervalRatioA: 1.5,
      intervalRatioB: 2.0,
      fmRatio: 1.0,
      fmDepthHz: 9,
      filterQ: 1.4,
      lfoRateHz: 0.28,
      echoMix: 0.34,
    },
  };
}

export class StarSonificationEngine {
  private ctx: AudioContext | null = null;
  private envGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private oscCarrier: OscillatorNode | null = null;
  private oscHarmA: OscillatorNode | null = null;
  private oscHarmB: OscillatorNode | null = null;
  private fmModOsc: OscillatorNode | null = null;
  private fmModGain: GainNode | null = null;
  private harmAGain: GainNode | null = null;
  private harmBGain: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private lfoFilterGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delayWet: GainNode | null = null;

  // DSP Stage: Doppler Rectifier + Noise Canceller + Analyser
  private rectifierShaper: WaveShaperNode | null = null;
  private dcBlockerHpf: BiquadFilterNode | null = null;
  private rumbleHpf: BiquadFilterNode | null = null;
  private humNotchFilter: BiquadFilterNode | null = null;
  private hissLpf: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private waveformScratch: Float32Array<ArrayBuffer> | null = null;

  private dspSettings: AudioDspSettings = { ...DEFAULT_AUDIO_DSP_SETTINGS };
  private lastStar: StarRecord | null = null;
  private lastConstellation: CelestialFormation | null = null;
  private constellationTimer: number | null = null;
  private constellationStepIdx = 0;
  private lastTuning: EnvelopeTuning | null = null;
  private lastReleaseSec = 1.25;
  private isPlaying = false;
  private unlockBound = false;

  constructor() {
    if (typeof window !== 'undefined' && !this.unlockBound) {
      this.unlockBound = true;
      const unlock = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => undefined);
        }
        window.removeEventListener('touchstart', unlock);
        window.removeEventListener('pointerdown', unlock);
      };
      window.addEventListener('touchstart', unlock, { passive: true });
      window.addEventListener('pointerdown', unlock, { passive: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      this.envGain = this.ctx.createGain();
      this.envGain.gain.value = 0.001;

      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 1100;
      this.filter.Q.value = 1.8;

      this.oscCarrier = this.ctx.createOscillator();
      this.oscCarrier.type = 'sine';
      this.oscCarrier.frequency.value = 220;

      this.fmModOsc = this.ctx.createOscillator();
      this.fmModOsc.type = 'sine';
      this.fmModOsc.frequency.value = 440;
      this.fmModGain = this.ctx.createGain();
      this.fmModGain.gain.value = 12;
      this.fmModOsc.connect(this.fmModGain);
      this.fmModGain.connect(this.oscCarrier.frequency);

      this.oscHarmA = this.ctx.createOscillator();
      this.oscHarmA.type = 'triangle';
      this.oscHarmA.frequency.value = 330;
      this.harmAGain = this.ctx.createGain();
      this.harmAGain.gain.value = 0.3;

      this.oscHarmB = this.ctx.createOscillator();
      this.oscHarmB.type = 'sine';
      this.oscHarmB.frequency.value = 110;
      this.harmBGain = this.ctx.createGain();
      this.harmBGain.gain.value = 0.25;

      this.lfo = this.ctx.createOscillator();
      this.lfo.type = 'sine';
      this.lfo.frequency.value = 0.34;
      this.lfoFilterGain = this.ctx.createGain();
      this.lfoFilterGain.gain.value = 240;
      this.lfo.connect(this.lfoFilterGain);
      this.lfoFilterGain.connect(this.filter.frequency);

      this.delayNode = this.ctx.createDelay(1.0);
      this.delayNode.delayTime.value = 0.28;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.34;
      this.delayWet = this.ctx.createGain();
      this.delayWet.gain.value = 0.22;

      // DSP Stage: Doppler Rectifier WaveShaper -> DC Blocker -> Noise Canceller Chain -> Compressor -> Analyser
      this.rectifierShaper = this.ctx.createWaveShaper();
      this.rectifierShaper.oversample = '4x';
      this.rectifierShaper.curve = buildRectifierCurve(
        this.dspSettings.dopplerRectifierOn ? this.dspSettings.rectifierMode : 'rest_frame'
      );

      this.dcBlockerHpf = this.ctx.createBiquadFilter();
      this.dcBlockerHpf.type = 'highpass';
      this.dcBlockerHpf.frequency.value = 22;
      this.dcBlockerHpf.Q.value = 0.7;

      this.rumbleHpf = this.ctx.createBiquadFilter();
      this.rumbleHpf.type = 'highpass';
      this.rumbleHpf.frequency.value = 55;
      this.rumbleHpf.Q.value = 0.75;

      this.humNotchFilter = this.ctx.createBiquadFilter();
      this.humNotchFilter.type = 'notch';
      this.humNotchFilter.frequency.value = 60;
      this.humNotchFilter.Q.value = 18;

      this.hissLpf = this.ctx.createBiquadFilter();
      this.hissLpf.type = 'lowpass';
      this.hissLpf.frequency.value = 3400;
      this.hissLpf.Q.value = 0.85;

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -24;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4;
      this.compressor.attack.value = 0.006;
      this.compressor.release.value = 0.14;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.waveformScratch = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

      // Connect synth oscillators -> formant filter -> ADSR envelope
      this.oscCarrier.connect(this.filter);
      this.oscHarmA.connect(this.harmAGain);
      this.harmAGain.connect(this.filter);
      this.oscHarmB.connect(this.harmBGain);
      this.harmBGain.connect(this.filter);
      this.filter.connect(this.envGain);

      // Dry + cosmic echo combine into DSP Rectifier & Noise Canceller pipeline
      this.envGain.connect(this.rectifierShaper);
      this.envGain.connect(this.delayNode);
      this.delayNode.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      this.delayNode.connect(this.delayWet);
      this.delayWet.connect(this.rectifierShaper);

      this.rectifierShaper.connect(this.dcBlockerHpf);
      this.dcBlockerHpf.connect(this.rumbleHpf);
      this.rumbleHpf.connect(this.humNotchFilter);
      this.humNotchFilter.connect(this.hissLpf);
      this.hissLpf.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.oscCarrier.start();
      this.fmModOsc.start();
      this.oscHarmA.start();
      this.oscHarmB.start();
      this.lfo.start();
      this.applyDspNodes();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private applyDspNodes(): void {
    if (
      !this.ctx ||
      !this.rectifierShaper ||
      !this.rumbleHpf ||
      !this.humNotchFilter ||
      !this.hissLpf ||
      !this.compressor
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const dsp = this.dspSettings;

    // 1. Doppler Audio Rectifier WaveShaper curve
    this.rectifierShaper.curve = buildRectifierCurve(
      dsp.dopplerRectifierOn ? dsp.rectifierMode : 'rest_frame'
    );

    // 2. Adaptive Noise Canceller filter bank
    const ncFactor = dsp.noiseCancellerOn ? Math.max(0, Math.min(1, dsp.noiseSuppressionStrength / 100)) : 0;

    // Subsonic rumble high-pass (20 Hz when off -> up to 95 Hz when max suppression)
    const rumbleCutoff = dsp.noiseCancellerOn ? 35 + ncFactor * 60 : 18;
    this.rumbleHpf.frequency.setTargetAtTime(rumbleCutoff, now, 0.05);

    // Mains 50/60 Hz notch hum canceller
    if (dsp.noiseCancellerOn && dsp.humNotchHz !== 'off') {
      this.humNotchFilter.type = 'notch';
      this.humNotchFilter.frequency.setTargetAtTime(dsp.humNotchHz, now, 0.04);
      this.humNotchFilter.Q.setTargetAtTime(14 + ncFactor * 12, now, 0.05);
    } else {
      this.humNotchFilter.type = 'allpass';
      this.humNotchFilter.frequency.setTargetAtTime(1000, now, 0.04);
    }

    // High-frequency hiss / static suppressor
    const hissCutoff = dsp.noiseCancellerOn ? 9500 - ncFactor * 7200 : 18000;
    this.hissLpf.frequency.setTargetAtTime(hissCutoff, now, 0.05);

    // Smooth noise-floor compression
    this.compressor.threshold.setTargetAtTime(dsp.noiseCancellerOn ? -20 - ncFactor * 10 : -6, now, 0.05);
    this.compressor.ratio.setTargetAtTime(dsp.noiseCancellerOn ? 3 + ncFactor * 4 : 1.2, now, 0.05);
  }

  private clearConstellationTimer(): void {
    if (this.constellationTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.constellationTimer);
      this.constellationTimer = null;
    }
  }

  public updateDspSettings(next: AudioDspSettings): SonificationTelemetry | null {
    this.dspSettings = { ...next };
    this.applyDspNodes();
    if (this.isPlaying && this.lastConstellation) {
      return this.playConstellation(this.lastConstellation, false);
    }
    if (this.isPlaying && this.lastStar) {
      return this.playStar(this.lastStar, false, this.lastTuning);
    }
    if (this.lastConstellation) {
      return computeConstellationSonificationParams(this.lastConstellation, this.dspSettings);
    }
    return this.lastStar
      ? computeSonificationParams(this.lastStar, this.lastTuning, this.dspSettings)
      : null;
  }

  public getWaveformSamples(): Float32Array | null {
    if (!this.analyser || !this.waveformScratch || !this.isPlaying) return null;
    this.analyser.getFloatTimeDomainData(this.waveformScratch);
    return this.waveformScratch;
  }

  public playStar(
    star: StarRecord,
    chime = true,
    tuning?: EnvelopeTuning | null
  ): SonificationTelemetry | null {
    this.clearConstellationTimer();
    this.lastConstellation = null;
    this.lastStar = star;
    this.lastTuning = tuning ?? null;
    const telemetry = computeSonificationParams(star, tuning, this.dspSettings);
    const ctx = this.ensureContext();
    if (!ctx) {
      return telemetry;
    }

    const scheduleVoice = () => {
      if (
        !this.ctx ||
        !this.masterGain ||
        !this.envGain ||
        !this.filter ||
        !this.oscCarrier ||
        !this.oscHarmA ||
        !this.oscHarmB ||
        !this.fmModOsc ||
        !this.fmModGain ||
        !this.harmAGain ||
        !this.harmBGain ||
        !this.lfo ||
        !this.lfoFilterGain ||
        !this.delayWet
      ) {
        return;
      }

      this.applyDspNodes();

      const now = this.ctx.currentTime;
      const env = telemetry.envelope;
      this.lastReleaseSec = env.releaseSec;

      const ncFactor = this.dspSettings.noiseCancellerOn
        ? Math.max(0, Math.min(1, this.dspSettings.noiseSuppressionStrength / 100))
        : 0;

      const lNorm = Math.max(0, Math.min(1, (Math.log10(telemetry.luminositySolar) + 4) / 8));
      const loudnessBoost =
        telemetry.frequencyHz < 130 ? 1.32 : telemetry.frequencyHz > 750 ? 0.72 : 1.0;
      const targetGain = (0.075 + lNorm * 0.11) * loudnessBoost;

      this.oscCarrier.type = env.waveform;
      this.oscHarmA.type = env.harmonicWave;
      this.oscHarmB.type = env.isWhiteDwarf ? 'sine' : env.harmonicWave;

      this.oscCarrier.frequency.cancelScheduledValues(now);
      this.oscCarrier.frequency.setTargetAtTime(telemetry.frequencyHz, now, 0.08);

      this.oscHarmA.frequency.cancelScheduledValues(now);
      this.oscHarmA.frequency.setTargetAtTime(
        Math.min(3800, telemetry.frequencyHz * env.intervalRatioA),
        now,
        0.08
      );

      this.oscHarmB.frequency.cancelScheduledValues(now);
      this.oscHarmB.frequency.setTargetAtTime(
        Math.min(4200, telemetry.frequencyHz * env.intervalRatioB),
        now,
        0.08
      );

      this.fmModOsc.frequency.cancelScheduledValues(now);
      this.fmModOsc.frequency.setTargetAtTime(
        Math.min(3500, telemetry.frequencyHz * env.fmRatio),
        now,
        0.08
      );
      // Noise Canceller tames harsh FM sideband turbulence & delay bleed for crystal clarity
      const denoisedFmDepth = env.fmDepthHz * (1 - ncFactor * 0.72);
      this.fmModGain.gain.cancelScheduledValues(now);
      this.fmModGain.gain.setTargetAtTime(denoisedFmDepth, now, 0.1);

      this.filter.frequency.cancelScheduledValues(now);
      this.filter.frequency.setTargetAtTime(telemetry.cutoffHz, now, 0.1);
      this.filter.Q.setTargetAtTime(env.filterQ * (1 - ncFactor * 0.35), now, 0.1);

      this.lfo.frequency.setTargetAtTime(env.lfoRateHz, now, 0.1);
      this.lfoFilterGain.gain.setTargetAtTime(
        Math.round(telemetry.cutoffHz * 0.28 * (1 - ncFactor * 0.5)),
        now,
        0.12
      );

      this.harmAGain.gain.setTargetAtTime(env.isWhiteDwarf ? 0.38 : 0.28 + lNorm * 0.14, now, 0.1);
      this.harmBGain.gain.setTargetAtTime(env.isWhiteDwarf ? 0.26 : 0.22 + lNorm * 0.16, now, 0.1);
      this.delayWet.gain.setTargetAtTime(env.echoMix * (1 - ncFactor * 0.65), now, 0.12);

      this.envGain.gain.cancelScheduledValues(now);
      this.envGain.gain.setValueAtTime(0.05, now);
      this.envGain.gain.linearRampToValueAtTime(1.0, now + env.attackSec);
      this.envGain.gain.exponentialRampToValueAtTime(
        Math.max(0.24, env.sustainLevel),
        now + env.attackSec + env.decaySec
      );

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(targetGain, now, Math.max(0.03, env.attackSec * 0.45));
      this.isPlaying = true;

      if (chime) {
        this.triggerSignatureMotif(telemetry.frequencyHz, 0.05 + lNorm * 0.045, env);
      }
    };

    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(scheduleVoice)
        .catch(() => undefined);
    } else {
      scheduleVoice();
    }

    return telemetry;
  }

  private triggerSignatureMotif(baseHz: number, peakGain: number, env: SoundEnvelopeProfile) {
    if (!this.ctx || !this.rectifierShaper) return;
    const ratios = env.isWhiteDwarf
      ? [1.0, 2.756, 4.07]
      : env.spectralClass === 'M' || env.spectralClass === 'K'
        ? [0.5, 1.0, env.intervalRatioB]
        : [1.0, env.intervalRatioA, env.intervalRatioB];

    ratios.forEach((ratio, idx) => {
      if (!this.ctx || !this.rectifierShaper) return;
      const startAt = this.ctx.currentTime + idx * (env.isWhiteDwarf ? 0.065 : 0.11);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = env.harmonicWave;
      osc.frequency.setValueAtTime(Math.max(55, Math.min(2800, baseHz * ratio)), startAt);

      const atk = Math.max(0.012, env.attackSec * 0.28);
      const dur = Math.max(0.45, env.decaySec * 0.75 + env.releaseSec * 0.45);
      const noteGain = peakGain * (1 - idx * 0.18);

      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(noteGain, startAt + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

      osc.connect(g);
      g.connect(this.rectifierShaper);
      osc.start(startAt);
      osc.stop(startAt + dur + 0.04);
    });
  }

  private triggerConstellationNodeChime(freqHz: number, peakGain: number): void {
    if (!this.ctx || !this.rectifierShaper || !this.delayNode) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const oscOct = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const octGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(80, Math.min(2400, freqHz)), now);

    oscOct.type = 'triangle';
    oscOct.frequency.setValueAtTime(Math.max(80, Math.min(3600, freqHz * 1.5)), now);
    octGain.gain.setValueAtTime(0.26, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    osc.connect(g);
    oscOct.connect(octGain);
    octGain.connect(g);
    g.connect(this.rectifierShaper);
    g.connect(this.delayNode);

    osc.start(now);
    oscOct.start(now);
    osc.stop(now + 1.0);
    oscOct.stop(now + 1.0);
  }

  public playConstellation(
    formation: CelestialFormation,
    restartArpeggio = true
  ): SonificationTelemetry {
    this.lastConstellation = formation;
    const telemetry = computeConstellationSonificationParams(formation, this.dspSettings);
    const ctx = this.ensureContext();
    if (!ctx) {
      return telemetry;
    }

    const notes = buildConstellationVoiceNotes(formation);
    const rootHz = notes[0] ?? telemetry.frequencyHz;

    const scheduleConstellation = () => {
      if (
        !this.ctx ||
        !this.masterGain ||
        !this.envGain ||
        !this.filter ||
        !this.oscCarrier ||
        !this.oscHarmA ||
        !this.oscHarmB ||
        !this.fmModOsc ||
        !this.fmModGain ||
        !this.harmAGain ||
        !this.harmBGain ||
        !this.lfo ||
        !this.lfoFilterGain ||
        !this.delayWet
      ) {
        return;
      }

      this.applyDspNodes();
      const now = this.ctx.currentTime;
      const env = telemetry.envelope;
      this.lastReleaseSec = env.releaseSec;

      const ncFactor = this.dspSettings.noiseCancellerOn
        ? Math.max(0, Math.min(1, this.dspSettings.noiseSuppressionStrength / 100))
        : 0;

      const rectScale = telemetry.frequencyHz / Math.max(55, telemetry.restFrameFrequencyHz);
      const adjRoot = Math.max(65, Math.min(1200, rootHz * rectScale));

      this.oscCarrier.type = 'triangle';
      this.oscHarmA.type = 'sine';
      this.oscHarmB.type = 'sine';

      this.oscCarrier.frequency.cancelScheduledValues(now);
      this.oscCarrier.frequency.setTargetAtTime(adjRoot, now, 0.12);
      this.oscHarmA.frequency.cancelScheduledValues(now);
      this.oscHarmA.frequency.setTargetAtTime(adjRoot * 1.5, now, 0.12);
      this.oscHarmB.frequency.cancelScheduledValues(now);
      this.oscHarmB.frequency.setTargetAtTime(adjRoot * 0.5, now, 0.12);

      this.fmModOsc.frequency.setTargetAtTime(adjRoot, now, 0.1);
      this.fmModGain.gain.setTargetAtTime(env.fmDepthHz * (1 - ncFactor * 0.65), now, 0.1);
      this.filter.frequency.setTargetAtTime(telemetry.cutoffHz, now, 0.12);
      this.filter.Q.setTargetAtTime(1.4, now, 0.1);
      this.lfo.frequency.setTargetAtTime(0.28, now, 0.1);
      this.lfoFilterGain.gain.setTargetAtTime(320 * (1 - ncFactor * 0.45), now, 0.12);
      this.harmAGain.gain.setTargetAtTime(0.32, now, 0.1);
      this.harmBGain.gain.setTargetAtTime(0.28, now, 0.1);
      this.delayWet.gain.setTargetAtTime(0.34 * (1 - ncFactor * 0.55), now, 0.12);

      this.envGain.gain.cancelScheduledValues(now);
      this.envGain.gain.setValueAtTime(0.05, now);
      this.envGain.gain.linearRampToValueAtTime(0.92, now + 0.16);
      this.envGain.gain.exponentialRampToValueAtTime(0.58, now + 0.72);

      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.11, now, 0.08);
      this.isPlaying = true;

      if (restartArpeggio && typeof window !== 'undefined') {
        this.clearConstellationTimer();
        this.constellationStepIdx = 0;
        const playNextNode = () => {
          if (!this.isPlaying || !this.lastConstellation) {
            this.clearConstellationTimer();
            return;
          }
          const rawHz = notes[this.constellationStepIdx % notes.length] ?? 329.63;
          const shiftedHz = rawHz * (telemetry.frequencyHz / Math.max(55, telemetry.restFrameFrequencyHz));
          this.triggerConstellationNodeChime(shiftedHz, 0.075);
          this.constellationStepIdx = (this.constellationStepIdx + 1) % notes.length;
        };
        playNextNode();
        this.constellationTimer = window.setInterval(playNextNode, 440);
      }
    };

    if (ctx.state === 'suspended') {
      void ctx.resume().then(scheduleConstellation).catch(() => undefined);
    } else {
      scheduleConstellation();
    }

    return telemetry;
  }

  public stop(): void {
    this.clearConstellationTimer();
    this.lastConstellation = null;
    if (!this.ctx || !this.masterGain || !this.envGain) return;
    const now = this.ctx.currentTime;
    const relConstant = Math.max(0.08, this.lastReleaseSec / 3.5);
    this.envGain.gain.cancelScheduledValues(now);
    this.envGain.gain.setTargetAtTime(0.0001, now, relConstant);
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, relConstant);
    this.isPlaying = false;
  }

  public get active(): boolean {
    return this.isPlaying;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
