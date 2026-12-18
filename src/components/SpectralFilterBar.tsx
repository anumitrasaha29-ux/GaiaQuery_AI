import { useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, RotateCcw, Waves } from 'lucide-react';
import { SPECTRAL_CLASSES, SPECTRAL_META } from '../constants.ts';
import type { SpectralClass, SpectralFilterMode, StarRecord } from '../types.ts';
import { estimateStarTemperatureK } from '../utils/starSonification.ts';

export type AgeFilterBound = 'max' | 'min';
export type FehFilterBound = 'min' | 'max';

interface SpectralFilterBarProps {
  selectedClasses: SpectralClass[];
  filterMode: SpectralFilterMode;
  counts: Record<SpectralClass, number>;
  maxApparentMag: number;
  magDomain: { min: number; max: number };
  ageFilter?: number;
  ageBound?: AgeFilterBound;
  fehFilter?: number;
  fehBound?: FehFilterBound;
  onChangeAgeFilter?: (ageGyr: number) => void;
  onChangeAgeBound?: (bound: AgeFilterBound) => void;
  onChangeFehFilter?: (feh: number) => void;
  onChangeFehBound?: (bound: FehFilterBound) => void;
  activeStar?: StarRecord | null;
  spectroShiftZ?: number;
  onChangeSpectroShiftZ?: (z: number) => void;
  onToggleClass: (cls: SpectralClass) => void;
  onClearClasses: () => void;
  onChangeFilterMode: (mode: SpectralFilterMode) => void;
  onChangeMaxMag: (mag: number) => void;
}

const SPEED_OF_LIGHT_KMS = 299792.458;
const HC_EV_NM = 1239.84198;
const WIEN_NM_K = 2897771.955;

const SPECTRAL_CLASS_TEMP_K: Record<SpectralClass, number> = {
  O: 34000,
  B: 16500,
  A: 8800,
  F: 6600,
  G: 5778,
  K: 4550,
  M: 3250,
};

const ABSORPTION_LINES = [
  { id: 'CaK', label: 'Ca K', restNm: 393.37 },
  { id: 'Hb', label: 'Hβ', restNm: 486.13 },
  { id: 'NaD', label: 'Na D', restNm: 589.29 },
  { id: 'Ha', label: 'Hα', restNm: 656.28 },
] as const;

function wavelengthNmToDisplayColor(nm: number): string {
  if (nm < 380) return '#818CF8'; // UV
  if (nm < 440) return '#6366F1'; // Violet
  if (nm < 490) return '#38BDF8'; // Blue-Cyan
  if (nm < 530) return '#2DD4BF'; // Cyan-Green
  if (nm < 570) return '#4ADE80'; // Green
  if (nm < 595) return '#FACC15'; // Yellow
  if (nm < 625) return '#FB923C'; // Orange
  if (nm < 700) return '#F87171'; // Red
  if (nm < 850) return '#EF4444'; // Deep Red
  return '#BE123C'; // Near-IR
}

function wavelengthToBandName(nm: number): string {
  if (nm < 380) return 'Ultraviolet';
  if (nm < 450) return 'Violet-Blue';
  if (nm < 500) return 'Blue-Cyan';
  if (nm < 570) return 'Green-Optical';
  if (nm < 610) return 'Amber-Yellow';
  if (nm < 700) return 'Red-Optical';
  return 'Near-Infrared';
}

function buildTravelingSinePath(
  width: number,
  height: number,
  periodPx: number,
  amplitude: number
): string {
  const cy = height / 2;
  const totalW = width + 64;
  const pts: string[] = [];
  const step = 3;
  for (let x = 0; x <= totalW; x += step) {
    const y = cy + Math.sin((x / periodPx) * Math.PI * 2) * amplitude;
    pts.push(`${x === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function SpectralFilterBar({
  selectedClasses,
  filterMode,
  counts,
  maxApparentMag,
  magDomain,
  ageFilter = 13.5,
  ageBound = 'max',
  fehFilter = -2.2,
  fehBound = 'min',
  onChangeAgeFilter,
  onChangeAgeBound,
  onChangeFehFilter,
  onChangeFehBound,
  activeStar = null,
  spectroShiftZ = 0,
  onChangeSpectroShiftZ,
  onToggleClass,
  onClearClasses,
  onChangeFilterMode,
  onChangeMaxMag,
}: SpectralFilterBarProps) {
  const [photonExpanded, setPhotonExpanded] = useState(true);
  const isAllClasses = selectedClasses.length === 0;
  const isAllMag = maxApparentMag >= magDomain.max - 0.1;
  const isAllAge = ageBound === 'max' ? ageFilter >= 13.45 : ageFilter <= 0.15;
  const isAllFeH = fehBound === 'min' ? fehFilter <= -2.18 : fehFilter >= 0.42;

  // Compute live photon emission wave & relativistic SpectroShift Redshift telemetry
  const photonTelemetry = useMemo(() => {
    let baseTempK = 5778;
    let sourceLabel = 'Sun (G2V) Baseline';

    if (selectedClasses.length > 0) {
      const avgT =
        selectedClasses.reduce((sum, c) => sum + SPECTRAL_CLASS_TEMP_K[c], 0) /
        selectedClasses.length;
      baseTempK = Math.round(avgT);
      sourceLabel = `${selectedClasses.join('/')} Spectral Filter`;
    } else if (activeStar) {
      baseTempK = estimateStarTemperatureK(activeStar);
      sourceLabel = 'Selected Star';
    }

    const catalogRvKms =
      activeStar && typeof activeStar.radial_velocity === 'number' && Number.isFinite(activeStar.radial_velocity)
        ? activeStar.radial_velocity
        : 0;
    const catalogZ = catalogRvKms / SPEED_OF_LIGHT_KMS;
    const effectiveZ = catalogZ + spectroShiftZ;

    // Wien's displacement peak rest wavelength -> Doppler/Cosmological shifted observed wavelength
    const restPeakNm = Math.max(95, Math.min(1800, WIEN_NM_K / Math.max(2200, baseTempK)));
    const obsPeakNm = Math.max(80, restPeakNm * Math.max(0.45, 1 + effectiveZ));
    const photonEnergyEv = HC_EV_NM / obsPeakNm;
    const freqThz = SPEED_OF_LIGHT_KMS / obsPeakNm; // c (km/s) / nm == THz! (299792.458 / 500 = 599.6 THz)

    // Relativistic recession velocity from redshift z: v/c = ((1+z)^2 - 1) / ((1+z)^2 + 1)
    const zp1Sq = Math.pow(Math.max(0.35, 1 + effectiveZ), 2);
    const beta = (zp1Sq - 1) / (zp1Sq + 1);
    const relVelocityKms = beta * SPEED_OF_LIGHT_KMS;

    const haObservedNm = 656.28 * Math.max(0.45, 1 + effectiveZ);
    const haDeltaNm = haObservedNm - 656.28;

    const waveColor = wavelengthNmToDisplayColor(obsPeakNm);
    const bandName = wavelengthToBandName(obsPeakNm);

    // Spatial period in pixels for animated photon wave (shorter period for high-energy UV/blue, longer stretched wave for redshifted IR)
    const wavePeriodPx = Math.max(16, Math.min(64, (obsPeakNm / 540) * 32));

    let shiftRegime = 'Rest Frame';
    let shiftTone: 'sky' | 'amber' | 'rose' | 'slate' = 'slate';
    if (effectiveZ > 0.08) {
      shiftRegime = 'Deep Cosmological Redshift';
      shiftTone = 'rose';
    } else if (effectiveZ > 0.00025) {
      shiftRegime = 'Redshift (Receding)';
      shiftTone = 'amber';
    } else if (effectiveZ < -0.00025) {
      shiftRegime = 'Blueshift (Approaching)';
      shiftTone = 'sky';
    }

    return {
      sourceLabel,
      baseTempK,
      catalogZ,
      effectiveZ,
      restPeakNm,
      obsPeakNm,
      photonEnergyEv,
      freqThz,
      beta,
      relVelocityKms,
      haObservedNm,
      haDeltaNm,
      waveColor,
      bandName,
      wavePeriodPx,
      shiftRegime,
      shiftTone,
    };
  }, [activeStar, selectedClasses, spectroShiftZ]);

  const primaryWavePath = useMemo(
    () => buildTravelingSinePath(240, 32, photonTelemetry.wavePeriodPx, 10.5),
    [photonTelemetry.wavePeriodPx]
  );

  const restWavePath = useMemo(() => {
    const restPeriod = Math.max(16, Math.min(64, (photonTelemetry.restPeakNm / 540) * 32));
    return buildTravelingSinePath(240, 32, restPeriod, 7.5);
  }, [photonTelemetry.restPeakNm]);

  return (
    <div
      aria-label="Spectral Classification, Photon Emission Wave, and SpectroShift Filter Bar"
      className="rounded-xl border border-slate-800/90 bg-[#080B16] px-3 py-2 space-y-2"
    >
      {/* Top Row: Title + Isolate / Highlight Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-slate-200">
            Spectral &amp; Photon Filter
          </span>
          <button
            type="button"
            onClick={() => setPhotonExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#04060D] px-1.5 py-0.5 text-[10px] text-sky-300 hover:border-sky-400/60 whitespace-nowrap"
            title="Toggle Photon Emission Wave & SpectroShift Redshift telemetry"
          >
            <Waves className="h-3 w-3" />
            <span>Wave &amp; z</span>
            {photonExpanded ? (
              <ChevronUp className="h-2.5 w-2.5" />
            ) : (
              <ChevronDown className="h-2.5 w-2.5" />
            )}
          </button>
        </div>

        <div className="flex items-center rounded-md border border-slate-800 bg-[#04060D] p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => onChangeFilterMode('isolate')}
            className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
              filterMode === 'isolate'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Isolate
          </button>
          <button
            type="button"
            onClick={() => onChangeFilterMode('highlight')}
            className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
              filterMode === 'highlight'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Highlight
          </button>
        </div>
      </div>

      {/* Smooth Pulsing Spectral Continuum Strip (O → B → A → F → G → K → M) */}
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#04060D]">
        <div
          className="spectral-continuum-pulse h-full w-full rounded-full"
          style={{
            background:
              'linear-gradient(90deg, #9BB0FF 0%, #AABFFF 16%, #CAD7FF 33%, #F8F7FF 50%, #FFF4EA 66%, #FFD2A1 82%, #FFCC6F 100%)',
          }}
        />
      </div>

      {/* Spectral Class Isolate Buttons with Staggered Smooth Pulse Animation */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={onClearClasses}
          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
            isAllClasses
              ? 'spectral-chip-pulse border-sky-400/70 bg-sky-500/20 text-[#FFF4E0]'
              : 'border-slate-800 bg-[#04060D] text-slate-400 hover:border-slate-600 hover:text-[#FFF4E0]'
          }`}
        >
          All
        </button>

        {SPECTRAL_CLASSES.map((cls, idx) => {
          const meta = SPECTRAL_META[cls];
          const active = selectedClasses.includes(cls);
          const count = counts[cls] ?? 0;

          return (
            <button
              key={cls}
              type="button"
              onClick={() => onToggleClass(cls)}
              title={`${meta.name} (${meta.tempRange})`}
              aria-pressed={active}
              style={
                {
                  '--spectral-glow': `${meta.color}66`,
                  animationDelay: `${idx * 180}ms`,
                } as React.CSSProperties
              }
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] transition-colors whitespace-nowrap ${
                active
                  ? 'spectral-chip-pulse border-sky-400 bg-sky-500/20 text-[#FFF4E0]'
                  : count > 0
                    ? 'spectral-chip-pulse border-slate-800 bg-[#04060D] text-slate-200 hover:border-slate-600'
                    : 'border-slate-800/60 bg-[#04060D]/60 text-slate-500 hover:border-slate-700'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{
                  backgroundColor: meta.color,
                  boxShadow: count > 0 || active ? `0 0 6px ${meta.color}` : 'none',
                }}
                aria-hidden="true"
              />
              <span className="font-semibold">{cls}</span>
              <span className="font-mono text-[10px] tabular-nums text-slate-400">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Photon Emission Wave Readings & SpectroShift Redshift Module */}
      {photonExpanded && (
        <div className="space-y-1.5 rounded-lg border border-slate-800/90 bg-[#04060D] p-2">
          {/* Photon Emission Wave Header + Live Wave SVG */}
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
              <Waves
                className="h-3 w-3 shrink-0"
                style={{ color: photonTelemetry.waveColor }}
              />
              <span>Photon Emission Wave</span>
            </span>
            <span className="font-mono tabular-nums text-slate-400 truncate">
              {photonTelemetry.baseTempK.toLocaleString()} K · {photonTelemetry.bandName}
            </span>
          </div>

          <div className="relative h-8 w-full overflow-hidden rounded border border-slate-800/80 bg-[#060913]">
            <svg
              viewBox="0 0 240 32"
              preserveAspectRatio="none"
              className="h-full w-full"
              role="img"
              aria-label={`Animated photon emission wave at ${photonTelemetry.obsPeakNm.toFixed(0)} nanometers`}
            >
              {/* Rest-frame reference wave when SpectroShift Redshift is active */}
              {Math.abs(photonTelemetry.effectiveZ) > 0.002 && (
                <g className="photon-wave-travel" style={{ opacity: 0.3 }}>
                  <path
                    d={restWavePath}
                    fill="none"
                    stroke="#94A3B8"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                </g>
              )}
              {/* Primary live traveling photon emission wave */}
              <g className="photon-wave-travel">
                <path
                  d={primaryWavePath}
                  fill="none"
                  stroke={photonTelemetry.waveColor}
                  strokeWidth="2.8"
                  strokeOpacity="0.24"
                  className="photon-crest-pulse"
                />
                <path
                  d={primaryWavePath}
                  fill="none"
                  stroke={photonTelemetry.waveColor}
                  strokeWidth="1.5"
                />
              </g>
            </svg>
            <div className="pointer-events-none absolute right-1.5 top-0.5 font-mono text-[9px] tabular-nums text-slate-300">
              λ {photonTelemetry.obsPeakNm.toFixed(0)} nm
            </div>
          </div>

          {/* Numeric Photon Wave Telemetry Strip */}
          <div className="grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums">
            <div className="rounded border border-slate-800/70 bg-[#070A14] px-1.5 py-1">
              <div className="text-[9px] text-slate-400">λ Peak</div>
              <div className="font-semibold" style={{ color: photonTelemetry.waveColor }}>
                {photonTelemetry.obsPeakNm.toFixed(1)} nm
              </div>
            </div>
            <div className="rounded border border-slate-800/70 bg-[#070A14] px-1.5 py-1">
              <div className="text-[9px] text-slate-400">Energy Eγ</div>
              <div className="font-semibold text-sky-300">
                {photonTelemetry.photonEnergyEv.toFixed(2)} eV
              </div>
            </div>
            <div className="rounded border border-slate-800/70 bg-[#070A14] px-1.5 py-1">
              <div className="text-[9px] text-slate-400">Freq ν</div>
              <div className="font-semibold text-amber-300">
                {photonTelemetry.freqThz.toFixed(0)} THz
              </div>
            </div>
          </div>

          {/* SpectroShift Redshift (z) Bar & Interactive Slider */}
          <div className="border-t border-slate-800/80 pt-1.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
              <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                <Activity
                  className={`h-3 w-3 ${
                    photonTelemetry.shiftTone === 'rose'
                      ? 'text-rose-400'
                      : photonTelemetry.shiftTone === 'amber'
                        ? 'text-amber-300'
                        : photonTelemetry.shiftTone === 'sky'
                          ? 'text-sky-300'
                          : 'text-slate-400'
                  }`}
                />
                <span>SpectroShift Redshift</span>
              </span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  photonTelemetry.shiftTone === 'rose'
                    ? 'text-rose-400'
                    : photonTelemetry.shiftTone === 'amber'
                      ? 'text-amber-300'
                      : photonTelemetry.shiftTone === 'sky'
                        ? 'text-sky-300'
                        : 'text-slate-300'
                }`}
              >
                z = {photonTelemetry.effectiveZ >= 0 ? '+' : ''}
                {photonTelemetry.effectiveZ.toFixed(4)}
              </span>
            </div>

            {/* Live Shifted Optical-to-IR Absorption Line Strip (370nm – 950nm) */}
            <div className="relative h-4 w-full overflow-hidden rounded border border-slate-800">
              <div
                className="h-full w-full"
                style={{
                  background:
                    'linear-gradient(90deg, #3B0764 0%, #4F46E5 12%, #0284C7 24%, #16A34A 38%, #EAB308 50%, #EA580C 62%, #B91C1C 76%, #450A0A 100%)',
                }}
              />
              {ABSORPTION_LINES.map((line) => {
                const minNm = 360;
                const maxNm = 960;
                const restPct = ((line.restNm - minNm) / (maxNm - minNm)) * 100;
                const obsNm = line.restNm * Math.max(0.45, 1 + photonTelemetry.effectiveZ);
                const obsPct = Math.max(1, Math.min(99, ((obsNm - minNm) / (maxNm - minNm)) * 100));
                return (
                  <div key={line.id}>
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed border-[#FFF4E0]/60"
                      style={{ left: `${restPct}%` }}
                      title={`${line.label} Rest ${line.restNm} nm`}
                    />
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-[2.5px] bg-[#04040A] shadow-[0_0_4px_rgba(255,244,224,0.85)]"
                      style={{ left: `${obsPct}%` }}
                      title={`${line.label} Shifted ${obsNm.toFixed(1)} nm`}
                    />
                  </div>
                );
              })}
            </div>

            {/* SpectroShift Interactive Slider + Quick Presets */}
            {onChangeSpectroShiftZ && (
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={-0.18}
                  max={0.55}
                  step={0.005}
                  value={spectroShiftZ}
                  onChange={(e) => onChangeSpectroShiftZ(Number(e.target.value))}
                  aria-label="Simulate SpectroShift Redshift z offset"
                  className="flex-1 accent-rose-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => onChangeSpectroShiftZ(0)}
                  title="Reset to star catalog rest/radial redshift"
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9px] whitespace-nowrap ${
                    Math.abs(spectroShiftZ) < 0.001
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                      : 'border-slate-800 bg-[#070A14] text-slate-400 hover:text-[#FFF4E0]'
                  }`}
                >
                  <RotateCcw className="inline h-2.5 w-2.5 mr-0.5" />
                  Catalog
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSpectroShiftZ(0.25)}
                  title="Preview cosmological redshift z = +0.25"
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9px] whitespace-nowrap ${
                    Math.abs(spectroShiftZ - 0.25) < 0.01
                      ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                      : 'border-slate-800 bg-[#070A14] text-slate-400 hover:text-[#FFF4E0]'
                  }`}
                >
                  z+0.25
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9px] tabular-nums text-slate-400">
              <span>
                Hα {photonTelemetry.haObservedNm.toFixed(1)} nm (
                {photonTelemetry.haDeltaNm >= 0 ? '+' : ''}
                {photonTelemetry.haDeltaNm.toFixed(1)})
              </span>
              <span>
                {Math.abs(photonTelemetry.beta) >= 0.01
                  ? `${(photonTelemetry.beta * 100).toFixed(1)}% c · ${photonTelemetry.shiftRegime}`
                  : `${photonTelemetry.relVelocityKms >= 0 ? '+' : ''}${photonTelemetry.relVelocityKms.toFixed(1)} km/s · ${photonTelemetry.shiftRegime}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Apparent Visual Magnitude Slider Filter */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-1.5">
        <label className="flex flex-1 min-w-[155px] items-center gap-2">
          <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
            Apparent Mag (G)
          </span>
          <input
            type="range"
            min={magDomain.min}
            max={magDomain.max}
            step={0.25}
            value={Math.min(magDomain.max, Math.max(magDomain.min, maxApparentMag))}
            onChange={(e) => onChangeMaxMag(Number(e.target.value))}
            aria-label="Filter stars by maximum apparent visual magnitude"
            className="flex-1 accent-amber-400 cursor-pointer"
          />
          <span className="font-mono text-[10px] tabular-nums text-amber-300 whitespace-nowrap">
            {isAllMag ? 'All' : `≤ ${maxApparentMag.toFixed(1)}`}
          </span>
        </label>

        <div className="flex items-center gap-1 text-[10px]">
          <button
            type="button"
            onClick={() => onChangeMaxMag(6.5)}
            className={`rounded border px-1.5 py-0.5 transition-colors whitespace-nowrap ${
              !isAllMag && maxApparentMag <= 6.6
                ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-slate-200'
            }`}
            title="Bright naked-eye stars (G ≤ 6.5)"
          >
            Naked Eye
          </button>
          <button
            type="button"
            onClick={() => onChangeMaxMag(magDomain.max)}
            className={`rounded border px-1.5 py-0.5 transition-colors whitespace-nowrap ${
              isAllMag
                ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-slate-200'
            }`}
          >
            All Brightnesses
          </button>
        </div>
      </div>

      {/* Estimated Stellar Age (Gyr) & Metallicity [Fe/H] (dex) Range Sliders */}
      {onChangeAgeFilter && onChangeFehFilter && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-slate-800/70 pt-1.5">
          {/* Est. Stellar Age Slider */}
          <div className="space-y-1 rounded-md border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <div className="flex items-center gap-1 min-w-0">
                <span className="font-medium text-slate-300 truncate">Est. Age</span>
                {onChangeAgeBound && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = ageBound === 'max' ? 'min' : 'max';
                      onChangeAgeBound(next);
                      if (next === 'max' && isAllAge) onChangeAgeFilter(13.5);
                      if (next === 'min' && isAllAge) onChangeAgeFilter(0.1);
                    }}
                    title="Switch between younger than (≤) and older than (≥)"
                    className="rounded border border-slate-700/80 bg-[#080B16] px-1 py-0 text-[9px] font-mono text-sky-300 hover:border-sky-400"
                  >
                    {ageBound === 'max' ? '≤ Max' : '≥ Min'}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 font-mono tabular-nums">
                <span className={isAllAge ? 'text-slate-400' : 'text-sky-300 font-semibold'}>
                  {isAllAge ? 'All Gyr' : `${ageBound === 'max' ? '≤' : '≥'} ${ageFilter.toFixed(1)} Gyr`}
                </span>
                {!isAllAge && (
                  <button
                    type="button"
                    onClick={() => onChangeAgeFilter(ageBound === 'max' ? 13.5 : 0.1)}
                    title="Reset age filter"
                    className="rounded px-1 text-[9px] text-slate-400 hover:text-[#FFF4E0]"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={0.1}
              max={13.5}
              step={0.1}
              value={ageFilter}
              onChange={(e) => onChangeAgeFilter(Number(e.target.value))}
              aria-label="Filter stars by estimated stellar age in billion years"
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* Metallicity [Fe/H] Slider */}
          <div className="space-y-1 rounded-md border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
            <div className="flex items-center justify-between gap-1 text-[10px]">
              <div className="flex items-center gap-1 min-w-0">
                <span className="font-medium text-slate-300 truncate">[Fe/H]</span>
                {onChangeFehBound && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = fehBound === 'min' ? 'max' : 'min';
                      onChangeFehBound(next);
                      if (next === 'min' && isAllFeH) onChangeFehFilter(-2.2);
                      if (next === 'max' && isAllFeH) onChangeFehFilter(0.45);
                    }}
                    title="Switch between metal-rich (≥) and metal-poor (≤)"
                    className="rounded border border-slate-700/80 bg-[#080B16] px-1 py-0 text-[9px] font-mono text-purple-300 hover:border-purple-400"
                  >
                    {fehBound === 'min' ? '≥ Min' : '≤ Max'}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 font-mono tabular-nums">
                <span className={isAllFeH ? 'text-slate-400' : 'text-purple-300 font-semibold'}>
                  {isAllFeH
                    ? 'All dex'
                    : `${fehBound === 'min' ? '≥' : '≤'} ${fehFilter >= 0 ? '+' : ''}${fehFilter.toFixed(2)}`}
                </span>
                {!isAllFeH && (
                  <button
                    type="button"
                    onClick={() => onChangeFehFilter(fehBound === 'min' ? -2.2 : 0.45)}
                    title="Reset metallicity filter"
                    className="rounded px-1 text-[9px] text-slate-400 hover:text-[#FFF4E0]"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            </div>
            <input
              type="range"
              min={-2.2}
              max={0.45}
              step={0.05}
              value={fehFilter}
              onChange={(e) => onChangeFehFilter(Number(e.target.value))}
              aria-label="Filter stars by metallicity [Fe/H] in dex"
              className="w-full accent-purple-400 cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );
}
