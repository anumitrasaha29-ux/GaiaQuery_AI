import { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  Gauge,
  GitCompareArrows,
  Layers,
  Play,
  RotateCcw,
  Scale,
  Wind,
} from 'lucide-react';
import {
  buildGravityWellProfileForStar,
  type CelestialBodyInfo,
  SOLAR_SYSTEM_BODIES,
} from '../data/solarSystem.ts';
import type { StarRecord } from '../types.ts';
import {
  computeLocalOrbitThresholds,
  GravityWellScene3D,
  type ProbeOutcome,
  type ProbeTelemetry,
} from './GravityWellScene3D.tsx';

interface GravityWellExplorerProps {
  selectedCatalogStar: StarRecord | null;
  fallbackCatalogStar: StarRecord | null;
  initialBodyId?: string;
}

const EARTH_BODY = SOLAR_SYSTEM_BODIES.find((b) => b.id === 'earth')!;
const SUN_BODY = SOLAR_SYSTEM_BODIES.find((b) => b.id === 'sun')!;
const G_CONST = 6.6743e-11; // m^3 kg^-1 s^-2
const C_KMS = 299792.458; // km/s

function splitSci(val: number): { mantissa: number; exponent: number } {
  if (!Number.isFinite(val) || val <= 0) return { mantissa: 5.972, exponent: 24 };
  const exp = Math.floor(Math.log10(val));
  const mant = Number((val / Math.pow(10, exp)).toFixed(3));
  return { mantissa: mant, exponent: exp };
}

function formatSciValue(val: number, digits = 3): string {
  if (!Number.isFinite(val) || val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 0.01 && abs < 100000) {
    return val.toLocaleString(undefined, { maximumFractionDigits: digits });
  }
  const exp = Math.floor(Math.log10(abs));
  const mant = val / Math.pow(10, exp);
  return `${mant.toFixed(digits)} × 10^${exp}`;
}

function formatSchwarzschild(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  if (meters >= 1) return `${meters.toFixed(2)} m`;
  return `${(meters * 1000).toFixed(2)} mm`;
}

const OUTCOME_STYLE: Record<
  ProbeOutcome,
  { badge: string; label: string; colorClass: string }
> = {
  ready: { badge: '◎', label: 'Ready at Launchpad', colorClass: 'text-slate-300' },
  orbiting: { badge: '●', label: 'Stable Circular Orbit', colorClass: 'text-emerald-300' },
  elliptical: { badge: '◆', label: 'Bound Elliptical Orbit', colorClass: 'text-sky-300' },
  escaped: { badge: '▲', label: 'Escaped Gravity Well', colorClass: 'text-amber-300' },
  impacted: { badge: '✖', label: 'Surface Impact', colorClass: 'text-rose-300' },
};

function GravityDepthComparisonSvg({ activeBody }: { activeBody: CelestialBodyInfo }) {
  const width = 320;
  const height = 112;
  const cx = width / 2;

  const logDepth = (vEsc: number) =>
    Math.min(1.0, Math.max(0.08, Math.log10(Math.max(2, vEsc) / 2.2) / Math.log10(5500 / 2.2)));

  const buildPath = (normDepth: number) => {
    const pts: string[] = [];
    const maxDrop = 16 + normDepth * 78;
    const steps = 40;
    for (let i = 0; i <= steps; i++) {
      const xFrac = (i / steps) * 2 - 1; // -1 .. +1
      const xAbs = Math.abs(xFrac) * 144;
      const y = 14 + maxDrop * (14 / Math.sqrt(xAbs * xAbs + 196) - 14 / Math.sqrt(144 * 144 + 196));
      pts.push(`${i === 0 ? 'M' : 'L'} ${(cx + xFrac * 144).toFixed(1)} ${y.toFixed(1)}`);
    }
    return pts.join(' ');
  };

  const earthDepth = logDepth(EARTH_BODY.escapeVelocityKms);
  const sunDepth = logDepth(SUN_BODY.escapeVelocityKms);
  const activeDepth = logDepth(activeBody.escapeVelocityKms);

  return (
    <div className="space-y-1.5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full rounded-lg border border-slate-800/80 bg-[#04060D]"
        role="img"
        aria-label={`Gravity well depth comparison of ${activeBody.name} against Earth and the Sun`}
      >
        <line x1="16" y1="14" x2={width - 16} y2="14" stroke="#1E293B" strokeDasharray="3 4" />
        {/* Sun well curve */}
        <path
          d={buildPath(sunDepth)}
          fill="none"
          stroke="#F59E0B"
          strokeOpacity="0.45"
          strokeWidth="1.4"
          strokeDasharray="4 3"
        />
        {/* Earth reference curve */}
        <path
          d={buildPath(earthDepth)}
          fill="none"
          stroke="#38BDF8"
          strokeOpacity="0.55"
          strokeWidth="1.4"
          strokeDasharray="3 3"
        />
        {/* Active selected body curve */}
        <path
          d={buildPath(activeDepth)}
          fill="none"
          stroke={activeBody.colorHex}
          strokeWidth="2.3"
        />
      </svg>

      <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
        <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
          <div className="text-sky-300">Earth Well</div>
          <div className="text-[#FFF4E0]">{EARTH_BODY.escapeVelocityKms.toFixed(1)} km/s</div>
        </div>
        <div className="rounded border border-slate-700 bg-[#04060D] px-2 py-1">
          <div className="truncate" style={{ color: activeBody.colorHex }}>
            {activeBody.name.replace('The Sun (Sol)', 'Sun')}
          </div>
          <div className="text-[#FFF4E0] font-semibold">
            {activeBody.escapeVelocityKms.toLocaleString()} km/s
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
          <div className="text-amber-300">Sun Well</div>
          <div className="text-[#FFF4E0]">{SUN_BODY.escapeVelocityKms.toFixed(1)} km/s</div>
        </div>
      </div>
    </div>
  );
}

export function GravityWellExplorer({
  selectedCatalogStar,
  fallbackCatalogStar,
  initialBodyId = 'earth',
}: GravityWellExplorerProps) {
  const catalogStar = selectedCatalogStar ?? fallbackCatalogStar;
  const catalogStarProfile = useMemo(
    () => (catalogStar ? buildGravityWellProfileForStar(catalogStar) : null),
    [catalogStar]
  );

  const [selectedSource, setSelectedSource] = useState<'solar' | 'catalog_star'>(
    selectedCatalogStar ? 'catalog_star' : 'solar'
  );
  const [selectedSolarId, setSelectedSolarId] = useState<string>(initialBodyId);

  // Sync automatically if user clicks a new star in the Star Catalog table while in Gravity Well
  useEffect(() => {
    if (selectedCatalogStar) {
      setSelectedSource('catalog_star');
    }
  }, [selectedCatalogStar]);

  // Sync automatically if user inspects a Solar System planet from 3D Space
  useEffect(() => {
    if (initialBodyId) {
      setSelectedSolarId(initialBodyId);
      if (!selectedCatalogStar) {
        setSelectedSource('solar');
      }
    }
  }, [initialBodyId, selectedCatalogStar]);

  const activeBody: CelestialBodyInfo = useMemo(() => {
    if (selectedSource === 'catalog_star' && catalogStarProfile) {
      return catalogStarProfile;
    }
    return SOLAR_SYSTEM_BODIES.find((b) => b.id === selectedSolarId) ?? EARTH_BODY;
  }, [selectedSource, selectedSolarId, catalogStarProfile]);

  const [startRadiusMultiple, setStartRadiusMultiple] = useState<number>(2.5);
  const [launchAngleDeg, setLaunchAngleDeg] = useState<number>(90);

  const thresholds = useMemo(
    () => computeLocalOrbitThresholds(activeBody, startRadiusMultiple),
    [activeBody, startRadiusMultiple]
  );

  const maxSpeedSlider = useMemo(
    () => Number((thresholds.localEscapeKms * 1.45).toFixed(2)),
    [thresholds.localEscapeKms]
  );
  const minSpeedSlider = useMemo(
    () => Number(Math.max(0.2, thresholds.localEscapeKms * 0.15).toFixed(2)),
    [thresholds.localEscapeKms]
  );

  const [launchSpeedKms, setLaunchSpeedKms] = useState<number>(() =>
    Number(thresholds.circularKms.toFixed(2))
  );
  const [launchSeq, setLaunchSeq] = useState<number>(0);
  const [compareSeq, setCompareSeq] = useState<number>(0);
  const [resetSeq, setResetSeq] = useState<number>(0);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [explorerMassKg, setExplorerMassKg] = useState<number>(70);
  const [inspectorSection, setInspectorSection] = useState<'gravity' | 'calculator' | 'anatomy'>(
    'gravity'
  );

  // Interactive Escape Velocity Calculator variables: v_e = sqrt(2GM / r), r = R + h
  const initSci = splitSci(activeBody.massKg);
  const [calcMantissa, setCalcMantissa] = useState<number>(initSci.mantissa);
  const [calcExponent, setCalcExponent] = useState<number>(initSci.exponent);
  const [calcRadiusKm, setCalcRadiusKm] = useState<number>(activeBody.meanRadiusKm);
  const [calcAltitudeKm, setCalcAltitudeKm] = useState<number>(0);

  const [telemetry, setTelemetry] = useState<ProbeTelemetry>({
    outcome: 'ready',
    speedKms: thresholds.circularKms,
    distanceR: startRadiusMultiple,
    localEscapeKms: thresholds.localEscapeKms,
    circularKms: thresholds.circularKms,
    elapsedSimSec: 0,
  });

  // Reset launch velocity smoothly to circular velocity when changing body and sync calculator
  useEffect(() => {
    const next = computeLocalOrbitThresholds(activeBody, startRadiusMultiple);
    setLaunchSpeedKms(Number(next.circularKms.toFixed(2)));
    setLaunchAngleDeg(90);
    setResetSeq((n) => n + 1);
    const bodySci = splitSci(activeBody.massKg);
    setCalcMantissa(bodySci.mantissa);
    setCalcExponent(bodySci.exponent);
    setCalcRadiusKm(activeBody.meanRadiusKm);
    setCalcAltitudeKm(0);
  }, [activeBody.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const escapeCalc = useMemo(() => {
    const safeMant = Math.max(0.01, Number.isFinite(calcMantissa) ? calcMantissa : 1);
    const safeExp = Math.max(15, Math.min(36, Math.round(calcExponent)));
    const massKg = safeMant * Math.pow(10, safeExp);
    const radiusKm = Math.max(1, Number.isFinite(calcRadiusKm) ? calcRadiusKm : 1);
    const altitudeKm = Math.max(0, Number.isFinite(calcAltitudeKm) ? calcAltitudeKm : 0);
    const totalRadiusKm = radiusKm + altitudeKm;
    const totalRadiusM = totalRadiusKm * 1000;

    const mu = G_CONST * massKg; // GM (m^3/s^2)
    const twoMu = 2 * mu; // 2GM (m^3/s^2)
    const potentialRatio = twoMu / totalRadiusM; // 2GM/r (m^2/s^2)
    const vEscMs = Math.sqrt(potentialRatio);
    const vEscKms = vEscMs / 1000;
    const vEscKmh = vEscKms * 3600;
    const vEscMph = vEscKms * 2236.93629;
    const vEscPctC = (vEscKms / C_KMS) * 100;
    const vCircKms = vEscKms / Math.SQRT2;
    const localGravityMs2 = mu / (totalRadiusM * totalRadiusM);
    const localGEarthRatio = localGravityMs2 / 9.80665;
    const specificEnergyMJkg = (0.5 * vEscMs * vEscMs) / 1e6;
    const schwarzschildM = twoMu / ((C_KMS * 1000) * (C_KMS * 1000));

    return {
      massKg,
      radiusKm,
      altitudeKm,
      totalRadiusKm,
      totalRadiusM,
      mu,
      twoMu,
      potentialRatio,
      vEscMs,
      vEscKms,
      vEscKmh,
      vEscMph,
      vEscPctC,
      vCircKms,
      localGravityMs2,
      localGEarthRatio,
      specificEnergyMJkg,
      schwarzschildM,
    };
  }, [calcMantissa, calcExponent, calcRadiusKm, calcAltitudeKm]);

  const gravityEarthRatio = activeBody.surfaceGravityMs2 / EARTH_BODY.surfaceGravityMs2;
  const explorerWeightEarthEquivalentKg = explorerMassKg * gravityEarthRatio;
  const explorerWeightNewtons = explorerMassKg * activeBody.surfaceGravityMs2;
  const speedStep = Math.max(0.05, Number(((maxSpeedSlider - minSpeedSlider) / 140).toFixed(2)));
  const outcomeMeta = OUTCOME_STYLE[telemetry.outcome];

  return (
    <div className="flex flex-1 min-h-0 flex-col bg-[#04040A]">
      {/* Solar System & Active Star Selector Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#070A14] px-3 py-2">
        {SOLAR_SYSTEM_BODIES.map((body) => {
          const isActive = selectedSource === 'solar' && body.id === activeBody.id;
          return (
            <button
              key={body.id}
              type="button"
              onClick={() => {
                setSelectedSource('solar');
                setSelectedSolarId(body.id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border-sky-400/80 bg-sky-500/20 text-[#FFF4E0] font-semibold'
                  : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600 hover:text-[#FFF4E0]'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: body.colorHex }}
              />
              <span>{body.id === 'sun' ? 'Sun (Sol)' : body.name}</span>
            </button>
          );
        })}

        {catalogStarProfile && (
          <button
            type="button"
            onClick={() => setSelectedSource('catalog_star')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              selectedSource === 'catalog_star'
                ? 'border-amber-400/80 bg-amber-400/20 text-[#FFF4E0] font-semibold'
                : 'border-slate-800 bg-[#04060D] text-amber-200 hover:border-amber-400/60'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: catalogStarProfile.colorHex }}
            />
            <span>Star: {catalogStarProfile.name}</span>
          </button>
        )}
      </div>

      {/* Main Split: 3D Gravity Well Viewport + Telemetry/Anatomy Console */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* 3D Well Canvas + Probe HUD */}
        <div className="relative flex flex-1 min-h-0 flex-col min-w-0">
          <div className="relative h-[330px] sm:h-[390px] w-full shrink-0 md:h-auto md:flex-1 min-w-0">
            <GravityWellScene3D
              body={activeBody}
              launchSpeedKms={launchSpeedKms}
              launchAngleDeg={launchAngleDeg}
              startRadiusMultiple={startRadiusMultiple}
              launchSeq={launchSeq}
              compareSeq={compareSeq}
              resetSeq={resetSeq}
              onTelemetry={setTelemetry}
            />

            {/* Top-Left Compact Live Telemetry Readout (No Backdrop Blur Over WebGL) */}
            <div className="pointer-events-none absolute top-12 left-2 sm:top-3 sm:left-3 z-20 max-w-[calc(100%-16px)] rounded-lg border border-slate-700/85 bg-[#080B16]/94 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs shadow-lg">
              {telemetry.compareModeActive ? (
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#FFF4E0]">
                    Capture vs. Escape Demo
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:gap-3 font-mono text-[10px] sm:text-[11px] tabular-nums">
                    <div className="rounded border border-emerald-400/35 bg-emerald-500/8 px-2 py-1">
                      <div className="text-[10px] text-emerald-300">Capture (v_circ)</div>
                      <div className="text-[#FFF4E0] font-semibold">
                        {telemetry.speedKms.toFixed(2)} km/s · {telemetry.distanceR.toFixed(1)}R
                      </div>
                    </div>
                    <div className="rounded border border-amber-400/35 bg-amber-500/8 px-2 py-1">
                      <div className="text-[10px] text-amber-300">Escape (&gt; v_esc)</div>
                      <div className="text-[#FFF4E0] font-semibold">
                        {(telemetry.escapeProbeSpeedKms ?? telemetry.localEscapeKms).toFixed(2)} km/s ·{' '}
                        {(telemetry.escapeProbeDistanceR ?? telemetry.distanceR).toFixed(1)}R
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className={`font-semibold ${outcomeMeta.colorClass}`}>
                      {outcomeMeta.badge} {outcomeMeta.label}
                    </span>
                  </div>
                  <div className="mt-1 grid grid-cols-3 gap-2 sm:gap-3 font-mono text-[10px] sm:text-[11px] tabular-nums">
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-slate-400">Probe Speed</div>
                      <div className="text-[#FFF4E0] font-semibold">
                        {telemetry.speedKms.toFixed(2)} km/s
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-slate-400">Local Escape</div>
                      <div className="text-amber-300 font-semibold">
                        {telemetry.localEscapeKms.toFixed(2)} km/s
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] sm:text-[10px] text-slate-400">Radius Dist</div>
                      <div className="text-sky-300 font-semibold">
                        {telemetry.distanceR.toFixed(2)} R
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Unified Bottom Probe Launch Sandbox Dock (below scene on mobile, overlay dock on md+) */}
          <div
            data-ui-dock="true"
            className="pointer-events-auto relative z-20 w-full border-t border-slate-800/85 bg-[#070A14] px-2 py-2 md:border-t-0 md:bg-transparent md:p-0 md:absolute md:bottom-2 md:left-1/2 md:w-[min(660px,95%)] md:-translate-x-1/2"
          >
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setDockOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-700/85 bg-[#080B16]/95 px-3 py-1 text-[11px] font-medium text-slate-200 hover:text-[#FFF4E0]"
              >
                {dockOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
                <span>{dockOpen ? 'Hide Probe Launcher' : 'Open Probe Launcher'}</span>
              </button>
            </div>

            {dockOpen && (
              <div className="space-y-2 rounded-xl border border-slate-700/85 bg-[#080B16]/95 px-3 py-2.5 text-xs shadow-xl">
                {/* Action Row + Trajectory Presets */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLaunchSeq((n) => n + 1)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Launch Probe</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchAngleDeg(90);
                        setCompareSeq((n) => n + 1);
                      }}
                      title="Launch Capture (emerald) vs Escape (amber) probes side-by-side"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-400/18 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/28 whitespace-nowrap"
                    >
                      <GitCompareArrows className="h-3.5 w-3.5 text-amber-300" />
                      <span>Compare Escape vs Capture</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetSeq((n) => n + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#04060D] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchSpeedKms(Number((thresholds.circularKms * 0.42).toFixed(2)));
                        setLaunchAngleDeg(52);
                        setResetSeq((n) => n + 1);
                      }}
                      className="rounded border border-slate-800 bg-[#04060D] px-2 py-1 text-rose-200 hover:border-rose-400/60 whitespace-nowrap"
                    >
                      Suborbital Fall
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchSpeedKms(Number(thresholds.circularKms.toFixed(2)));
                        setLaunchAngleDeg(90);
                        setResetSeq((n) => n + 1);
                      }}
                      className="rounded border border-slate-800 bg-[#04060D] px-2 py-1 text-emerald-200 hover:border-emerald-400/60 whitespace-nowrap"
                    >
                      Circular Orbit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchSpeedKms(Number((thresholds.circularKms * 1.24).toFixed(2)));
                        setLaunchAngleDeg(90);
                        setResetSeq((n) => n + 1);
                      }}
                      className="rounded border border-slate-800 bg-[#04060D] px-2 py-1 text-sky-200 hover:border-sky-400/60 whitespace-nowrap"
                    >
                      Elliptical
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLaunchSpeedKms(Number((thresholds.localEscapeKms * 1.12).toFixed(2)));
                        setLaunchAngleDeg(96);
                        setResetSeq((n) => n + 1);
                      }}
                      className="rounded border border-slate-800 bg-[#04060D] px-2 py-1 text-amber-200 hover:border-amber-400/60 whitespace-nowrap"
                    >
                      Escape Well
                    </button>
                  </div>
                </div>

                {/* Speed / Angle / Start Radius Sliders */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-400">Launch Speed</span>
                      <span className="font-mono tabular-nums text-sky-300">
                        {launchSpeedKms.toFixed(2)} km/s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={minSpeedSlider}
                      max={maxSpeedSlider}
                      step={speedStep}
                      value={Math.min(maxSpeedSlider, Math.max(minSpeedSlider, launchSpeedKms))}
                      onChange={(e) => {
                        setLaunchSpeedKms(Number(e.target.value));
                        setResetSeq((n) => n + 1);
                      }}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-400">Launch Angle</span>
                      <span className="font-mono tabular-nums text-emerald-300">
                        {launchAngleDeg}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={150}
                      step={1}
                      value={launchAngleDeg}
                      onChange={(e) => {
                        setLaunchAngleDeg(Number(e.target.value));
                        setResetSeq((n) => n + 1);
                      }}
                      className="w-full accent-emerald-400 cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-slate-400">Altitude Radius</span>
                      <span className="font-mono tabular-nums text-amber-300">
                        {startRadiusMultiple.toFixed(1)}× R
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.4}
                      max={6.2}
                      step={0.1}
                      value={startRadiusMultiple}
                      onChange={(e) => {
                        const rMult = Number(e.target.value);
                        setStartRadiusMultiple(rMult);
                        const nextT = computeLocalOrbitThresholds(activeBody, rMult);
                        setLaunchSpeedKms(Number(nextT.circularKms.toFixed(2)));
                        setResetSeq((n) => n + 1);
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>
                </div>
                {/* Escape vs Capture Threshold Speed Gauge */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                    <span>Fall</span>
                    <span className="text-emerald-300">
                      Circular {thresholds.circularKms.toFixed(1)} km/s
                    </span>
                    <span className="text-amber-300">
                      Escape {thresholds.localEscapeKms.toFixed(1)} km/s
                    </span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            4,
                            ((launchSpeedKms - minSpeedSlider) /
                              Math.max(0.1, maxSpeedSlider - minSpeedSlider)) *
                              100
                          )
                        )}%`,
                        backgroundColor:
                          launchSpeedKms >= thresholds.localEscapeKms
                            ? '#F59E0B'
                            : launchSpeedKms >= thresholds.circularKms * 0.9
                              ? '#34D399'
                              : '#38BDF8',
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right / Bottom Physical Inspector Panel */}
        <aside
          aria-label="Planet and Star Gravity Inspector"
          className="flex w-full shrink-0 flex-col border-t border-slate-800/90 bg-[#080B16] lg:w-[355px] lg:border-t-0 lg:border-l lg:overflow-y-auto"
        >
          {/* Body Headline + Section Switcher */}
          <div className="border-b border-slate-800/80 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">
                  {activeBody.category} · {activeBody.surfaceTemp}
                </div>
                <h3 className="font-display text-base font-semibold text-[#FFF4E0] truncate">
                  {activeBody.name}
                </h3>
              </div>
              <span
                className="mt-1 h-4 w-4 shrink-0 rounded-full border border-slate-600"
                style={{ backgroundColor: activeBody.colorHex }}
              />
            </div>

            <p className="text-[11px] leading-relaxed text-slate-300">{activeBody.summary}</p>

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setInspectorSection('gravity')}
                className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 font-medium transition-colors whitespace-nowrap ${
                  inspectorSection === 'gravity'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                <Gauge className="h-3 w-3" />
                <span>Gravity Well</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorSection('calculator')}
                className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 font-medium transition-colors whitespace-nowrap ${
                  inspectorSection === 'calculator'
                    ? 'bg-emerald-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                <Calculator className="h-3 w-3" />
                <span>v_esc Calculator</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorSection('anatomy')}
                className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 font-medium transition-colors whitespace-nowrap ${
                  inspectorSection === 'anatomy'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                <Layers className="h-3 w-3" />
                <span>Core &amp; Atmo</span>
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 p-3 text-xs">
            {inspectorSection === 'gravity' ? (
              <>
                {/* Escape Speed, Surface Gravity & Mass Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5">
                    <div className="text-[10px] text-slate-400">Surface Escape Speed</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-300">
                      {activeBody.escapeVelocityKms.toLocaleString()}{' '}
                      <span className="text-[10px] font-normal text-slate-400">km/s</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5">
                    <div className="text-[10px] text-slate-400">Surface Gravity</div>
                    <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-sky-300">
                      {activeBody.surfaceGravityMs2.toLocaleString()}{' '}
                      <span className="text-[10px] font-normal text-slate-400">m/s²</span>
                    </div>
                    <div className="font-mono text-[10px] tabular-nums text-slate-400">
                      {gravityEarthRatio >= 10
                        ? `${gravityEarthRatio.toFixed(0)}× Earth g`
                        : `${gravityEarthRatio.toFixed(2)}× Earth g`}
                    </div>
                  </div>
                </div>

                {/* Weight Ratio Calculator */}
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FFF4E0]">
                      <Scale className="h-3.5 w-3.5 text-emerald-300" />
                      <span>Weight Ratio Check</span>
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px]">
                      {[70, 100, 1000].map((mass) => (
                        <button
                          key={mass}
                          type="button"
                          onClick={() => setExplorerMassKg(mass)}
                          className={`rounded border px-1.5 py-0.5 ${
                            explorerMassKg === mass
                              ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                              : 'border-slate-800 text-slate-400 hover:text-[#FFF4E0]'
                          }`}
                        >
                          {mass} kg
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between font-mono tabular-nums">
                    <span className="text-[11px] text-slate-400">
                      On {activeBody.name.replace('The Sun (Sol)', 'Sun')}:
                    </span>
                    <span className="text-sm font-semibold text-emerald-300">
                      {explorerWeightEarthEquivalentKg >= 1000
                        ? `${Math.round(explorerWeightEarthEquivalentKg).toLocaleString()} kg-eq`
                        : `${explorerWeightEarthEquivalentKg.toFixed(1)} kg-eq`}
                      <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                        ({Math.round(explorerWeightNewtons).toLocaleString()} N)
                      </span>
                    </span>
                  </div>
                </div>

                {/* Earth & Sun Gravity Depth Comparison */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#FFF4E0]">
                    <span>Earth &amp; Sun Gravity Well Comparison</span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {(activeBody.escapeVelocityKms / EARTH_BODY.escapeVelocityKms).toFixed(2)}× Earth v_esc
                    </span>
                  </div>
                  <GravityDepthComparisonSvg activeBody={activeBody} />
                </div>

                <div className="rounded-lg border border-slate-800/80 bg-[#04060D] p-2.5 text-[11px] leading-relaxed text-slate-300">
                  <span className="font-semibold text-amber-300">Orbit Insight: </span>
                  {activeBody.funFact}
                </div>
              </>
            ) : inspectorSection === 'calculator' ? (
              <>
                {/* Escape Velocity Formula Header + Body Sync */}
                <div className="rounded-lg border border-emerald-500/35 bg-[#04060D] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[10px] text-slate-400">Universal Formula</div>
                      <div className="font-mono text-sm font-semibold text-emerald-300">
                        v_e = √(2 · G · M / (R + h))
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const s = splitSci(activeBody.massKg);
                        setCalcMantissa(s.mantissa);
                        setCalcExponent(s.exponent);
                        setCalcRadiusKm(activeBody.meanRadiusKm);
                        setCalcAltitudeKm(0);
                      }}
                      className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-1 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                    >
                      Sync {activeBody.name.replace('The Sun (Sol)', 'Sun')}
                    </button>
                  </div>

                  {/* Quick Altitude Presets */}
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {[
                      { label: 'Surface (h=0)', alt: 0 },
                      { label: 'LEO (+400 km)', alt: 400 },
                      { label: 'GEO (+35,786 km)', alt: 35786 },
                      {
                        label: `Sandbox (${startRadiusMultiple.toFixed(1)}×R)`,
                        alt: Math.round(calcRadiusKm * (startRadiusMultiple - 1)),
                      },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setCalcAltitudeKm(Math.max(0, opt.alt))}
                        className={`rounded border px-1.5 py-0.5 font-mono transition-colors ${
                          Math.abs(calcAltitudeKm - opt.alt) < 1
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-800 bg-[#080B16] text-slate-400 hover:text-[#FFF4E0]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Editable Input Variables (M, R, h) */}
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 space-y-2">
                  <div className="text-[11px] font-medium text-[#FFF4E0]">
                    Input Variables (SI Physics)
                  </div>

                  <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-400">
                        Mass Mantissa (× 10^Exp kg)
                      </span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.1"
                        max="9.999"
                        value={calcMantissa}
                        onChange={(e) => setCalcMantissa(Number(e.target.value) || 1)}
                        className="w-full rounded border border-slate-700 bg-[#080B16] px-2 py-1.5 font-mono text-xs tabular-nums text-[#FFF4E0] focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="w-24 space-y-1">
                      <span className="block text-[10px] text-slate-400">Exp (10^n)</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="15"
                        max="36"
                        value={calcExponent}
                        onChange={(e) => setCalcExponent(Number(e.target.value) || 24)}
                        className="w-full rounded border border-slate-700 bg-[#080B16] px-2 py-1.5 font-mono text-xs tabular-nums text-amber-300 focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-400">Body Radius R (km)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="10"
                        min="1"
                        value={calcRadiusKm}
                        onChange={(e) => setCalcRadiusKm(Math.max(1, Number(e.target.value) || 1))}
                        className="w-full rounded border border-slate-700 bg-[#080B16] px-2 py-1.5 font-mono text-xs tabular-nums text-[#FFF4E0] focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[10px] text-slate-400">Altitude h (km)</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="10"
                        min="0"
                        value={calcAltitudeKm}
                        onChange={(e) => setCalcAltitudeKm(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full rounded border border-slate-700 bg-[#080B16] px-2 py-1.5 font-mono text-xs tabular-nums text-emerald-300 focus:border-sky-400 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>

                {/* Primary Results */}
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums">
                  <div className="rounded-lg border border-amber-400/40 bg-[#04060D] p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">Escape Velocity v_e</div>
                    <div className="mt-0.5 text-lg font-semibold text-amber-300">
                      {escapeCalc.vEscKms >= 100
                        ? escapeCalc.vEscKms.toLocaleString(undefined, { maximumFractionDigits: 2 })
                        : escapeCalc.vEscKms.toFixed(3)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">km/s</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {Math.round(escapeCalc.vEscMs).toLocaleString()} m/s
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-400/35 bg-[#04060D] p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">Circular Orbit v_c</div>
                    <div className="mt-0.5 text-lg font-semibold text-emerald-300">
                      {escapeCalc.vCircKms >= 100
                        ? escapeCalc.vCircKms.toLocaleString(undefined, { maximumFractionDigits: 2 })
                        : escapeCalc.vCircKms.toFixed(3)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">km/s</span>
                    </div>
                    <div className="text-[10px] text-slate-400">v_e / √2</div>
                  </div>
                </div>

                {/* Complete All-Variable Physics Breakdown Table */}
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-[#FFF4E0]">
                    Complete Variable Breakdown
                  </div>
                  <div className="divide-y divide-slate-800/80 font-mono text-[11px] tabular-nums">
                    {[
                      {
                        label: 'G (Gravitational Const)',
                        val: '6.67430 × 10^-11 m³/kg·s²',
                        cls: 'text-slate-300',
                      },
                      {
                        label: 'M (Mass)',
                        val: `${formatSciValue(escapeCalc.massKg, 3)} kg`,
                        cls: 'text-[#FFF4E0]',
                      },
                      {
                        label: 'R (Mean Radius)',
                        val: `${escapeCalc.radiusKm.toLocaleString()} km`,
                        cls: 'text-slate-200',
                      },
                      {
                        label: 'h (Launch Altitude)',
                        val: `${escapeCalc.altitudeKm.toLocaleString()} km`,
                        cls: 'text-emerald-300',
                      },
                      {
                        label: 'r = R + h (Total Dist)',
                        val: `${escapeCalc.totalRadiusKm.toLocaleString()} km (${formatSciValue(escapeCalc.totalRadiusM, 3)} m)`,
                        cls: 'text-sky-300',
                      },
                      {
                        label: 'μ = G · M (Std Grav Param)',
                        val: `${formatSciValue(escapeCalc.mu, 4)} m³/s²`,
                        cls: 'text-[#FFF4E0]',
                      },
                      {
                        label: '2 · G · M (Numerator)',
                        val: `${formatSciValue(escapeCalc.twoMu, 4)} m³/s²`,
                        cls: 'text-purple-300',
                      },
                      {
                        label: '2GM / r (= v_e²)',
                        val: `${formatSciValue(escapeCalc.potentialRatio, 4)} m²/s²`,
                        cls: 'text-amber-200',
                      },
                      {
                        label: 'v_e in km/h & mph',
                        val: `${Math.round(escapeCalc.vEscKmh).toLocaleString()} km/h (${Math.round(escapeCalc.vEscMph).toLocaleString()} mph)`,
                        cls: 'text-amber-300',
                      },
                      {
                        label: 'Relativistic Fraction (v_e / c)',
                        val: `${escapeCalc.vEscPctC.toFixed(4)} % c`,
                        cls: escapeCalc.vEscPctC >= 1 ? 'text-rose-300' : 'text-slate-300',
                      },
                      {
                        label: 'Local Gravity g(r) = GM/r²',
                        val: `${escapeCalc.localGravityMs2.toFixed(3)} m/s² (${escapeCalc.localGEarthRatio.toFixed(2)}× g₀)`,
                        cls: 'text-sky-300',
                      },
                      {
                        label: 'Specific Energy (½ v_e²)',
                        val: `${formatSciValue(escapeCalc.specificEnergyMJkg, 3)} MJ/kg`,
                        cls: 'text-emerald-300',
                      },
                      {
                        label: 'Schwarzschild R_s = 2GM/c²',
                        val: formatSchwarzschild(escapeCalc.schwarzschildM),
                        cls: 'text-rose-300',
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="flex items-center justify-between gap-2 py-1"
                      >
                        <span className="font-sans text-[10px] text-slate-400">{row.label}</span>
                        <span className={`text-right ${row.cls}`}>{row.val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                {/* Interior Structure Cross-Section */}
                <div className="space-y-2 rounded-lg border border-slate-800 bg-[#04060D] p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#FFF4E0]">
                    <span>Interior Core Structure</span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      Ø {activeBody.diameterKm}
                    </span>
                  </div>

                  {/* Proportional concentric radial slice bar */}
                  <div className="flex h-4 w-full overflow-hidden rounded border border-slate-700/80">
                    {activeBody.interiorLayers.map((layer) => (
                      <div
                        key={layer.name}
                        title={`${layer.name} (${layer.radiusPct}%)`}
                        style={{
                          width: `${Math.max(4, layer.radiusPct)}%`,
                          backgroundColor: layer.colorHex,
                        }}
                      />
                    ))}
                  </div>

                  <div className="space-y-1.5">
                    {activeBody.interiorLayers.map((layer) => (
                      <div
                        key={layer.name}
                        className="flex items-start justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className="mt-1 h-2.5 w-2.5 shrink-0 rounded-sm"
                            style={{ backgroundColor: layer.colorHex }}
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-[#FFF4E0] truncate">
                              {layer.name}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {layer.state} · {layer.composition}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] tabular-nums text-sky-300 shrink-0">
                          {layer.radiusPct}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Atmosphere & Gas Composition Breakdown */}
                <div className="space-y-2 rounded-lg border border-slate-800 bg-[#04060D] p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FFF4E0]">
                    <Wind className="h-3.5 w-3.5 text-sky-300" />
                    <span>Atmosphere / Envelope Breakdown</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {activeBody.atmosphereSummary}
                  </p>

                  <div className="flex h-3 w-full overflow-hidden rounded border border-slate-700/80">
                    {activeBody.atmosphereGases.map((g) => (
                      <div
                        key={g.gas}
                        title={`${g.gas}: ${g.percent}%`}
                        style={{
                          width: `${Math.max(2, g.percent)}%`,
                          backgroundColor: g.colorHex,
                        }}
                      />
                    ))}
                  </div>

                  <div className="space-y-1">
                    {activeBody.atmosphereGases.map((g) => (
                      <div
                        key={g.gas}
                        className="flex items-center justify-between text-[11px] font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: g.colorHex }}
                          />
                          <span className="font-sans text-slate-200">{g.gas}</span>
                        </div>
                        <span className="text-sky-300">{g.percent.toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
