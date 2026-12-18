import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Clock, Globe, Layers, Pause, Play, Shuffle, Target } from 'lucide-react';
import { bpRpToStarColor, EXOPLANET_PRESETS, formatLightYears } from '../constants.ts';
import type { StarRecord, TransitConfig } from '../types.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import {
  estimateStarLuminositySolar,
  estimateStarTemperatureK,
} from '../utils/starSonification.ts';

export { EXOPLANET_PRESETS };

interface ExoplanetTransitChartProps {
  hostStar: StarRecord | null;
  config: TransitConfig;
  onConfigChange: (next: TransitConfig) => void;
  phaseRef: React.MutableRefObject<number>;
  playing: boolean;
  onTogglePlay: () => void;
  onPickRandomStar: () => void;
  compareMode: boolean;
  onToggleCompareMode: () => void;
  compareLabels: string[];
  onToggleCompareLabel: (label: string) => void;
}

/**
 * Computes normalized star brightness (1.0 = full light, <1.0 = dimmed during planet transit).
 * Phase 0 = planet directly in front of star center.
 */
export function computeTransitFlux(
  phaseRad: number,
  radiusRatio: number,
  inclinationOffset: number
): number {
  // Normalize wrapped angle into [-PI, PI]
  const a = (((phaseRad % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  // Planet is in front of the star when |a| < PI/2
  if (Math.abs(a) > Math.PI * 0.5) return 1.0;

  const orbitScale = 3.1; // orbit radius in stellar radii
  const xProj = orbitScale * Math.sin(a);
  const yProj = inclinationOffset; // impact parameter in stellar radii
  const d = Math.hypot(xProj, yProj);

  const r = radiusRatio;
  if (d >= 1 + r) return 1.0;

  // Limb darkening + smooth disk overlap fraction
  const limb = 1 - 0.35 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(1, d * d))));
  let overlapFraction = 1.0;
  if (d > 1 - r) {
    overlapFraction = Math.max(0, Math.min(1, (1 + r - d) / (2 * r)));
    // Smooth cosine edge
    overlapFraction = 0.5 - 0.5 * Math.cos(overlapFraction * Math.PI);
  }

  const maxDepth = r * r * 1.18;
  return 1.0 - maxDepth * overlapFraction * limb;
}

interface HabitabilityTelemetry {
  planetRadiusEarth: number;
  planetMassEarth: number;
  densityEarth: number;
  escapeVelEarth: number;
  insolationEarth: number;
  eqTempK: number;
  surfaceTempK: number;
  hzInnerConAu: number;
  hzOuterConAu: number;
  hzInnerOptAu: number;
  hzOuterOptAu: number;
  esiInterior: number;
  esiSurface: number;
  esi: number;
  habitabilityPct: number;
  zoneLabel: string;
  zoneTone: 'emerald' | 'sky' | 'amber' | 'rose' | 'purple';
  rvSemiAmpMs: number;
}

function computeKopparapuHzFluxes(teff: number): {
  recentVenus: number;
  runawayGreenhouse: number;
  maxGreenhouse: number;
  earlyMars: number;
} {
  const tClamped = Math.max(2600, Math.min(7200, teff));
  const tStar = tClamped - 5780;
  const evalSeff = (s0: number, a: number, b: number, c: number, d: number) =>
    s0 + a * tStar + b * tStar ** 2 + c * tStar ** 3 + d * tStar ** 4;
  return {
    recentVenus: evalSeff(1.776, 2.136e-4, 2.533e-8, -1.332e-11, -3.097e-15),
    runawayGreenhouse: evalSeff(1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15),
    maxGreenhouse: evalSeff(0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16),
    earlyMars: evalSeff(0.32, 5.547e-5, 1.526e-9, -2.874e-12, -5.011e-16),
  };
}

function computePlanetHabitabilityMetrics(params: {
  planetConfig: TransitConfig;
  teff: number;
  lumSolar: number;
  stellarMassSolar: number;
  starRadiusSolar: number;
  isWhiteDwarf: boolean;
  seed: number;
}): HabitabilityTelemetry {
  const { planetConfig, teff, lumSolar, stellarMassSolar, starRadiusSolar, isWhiteDwarf, seed } =
    params;
  const rRatio = planetConfig.planetRadiusRatio;

  // Map transit visual radius ratio (0.04..0.22) cleanly onto true terrestrial-to-gas-giant radii (R_earth)
  let baseRadiusEarth: number;
  if (rRatio <= 0.055) {
    baseRadiusEarth = 0.85 + ((rRatio - 0.04) / 0.015) * 0.45; // 0.85 .. 1.30 R_earth
  } else if (rRatio <= 0.09) {
    baseRadiusEarth = 1.3 + ((rRatio - 0.055) / 0.035) * 1.1; // 1.30 .. 2.40 R_earth (Super-Earth)
  } else if (rRatio <= 0.12) {
    baseRadiusEarth = 2.4 + ((rRatio - 0.09) / 0.03) * 5.8; // 2.40 .. 8.20 R_earth (Sub-Neptune -> Saturn)
  } else {
    baseRadiusEarth = 8.2 + ((rRatio - 0.12) / 0.1) * 9.5; // 8.2 .. 17.7 R_earth (Gas Giant)
  }
  const hostRadiusFactor = Math.pow(Math.max(0.28, Math.min(2.2, starRadiusSolar)), 0.25);
  const planetRadiusEarth = Number(Math.max(0.45, baseRadiusEarth * hostRadiusFactor).toFixed(2));

  // Chen & Kipping piecewise mass-radius relation
  let planetMassEarth: number;
  if (planetRadiusEarth < 1.25) {
    planetMassEarth = Math.pow(planetRadiusEarth, 3.55);
  } else if (planetRadiusEarth < 2.2) {
    planetMassEarth = 2.1 * Math.pow(planetRadiusEarth / 1.25, 2.35);
  } else if (planetRadiusEarth < 10.0) {
    planetMassEarth = 7.1 * Math.pow(planetRadiusEarth / 2.2, 1.72);
  } else {
    planetMassEarth = 318 * Math.pow(planetRadiusEarth / 11.2, 0.78);
  }
  planetMassEarth = Number(Math.max(0.15, planetMassEarth).toFixed(2));

  const densityEarth = Math.max(
    0.08,
    Math.min(2.4, planetMassEarth / Math.pow(planetRadiusEarth, 3))
  );
  const escapeVelEarth = Math.max(0.35, Math.sqrt(planetMassEarth / planetRadiusEarth));

  const presetBaseAu = planetConfig.planetLabel.includes('Hot Jupiter')
    ? 0.048
    : planetConfig.planetLabel.includes('TRAPPIST')
      ? 0.029
      : planetConfig.planetLabel.includes('Kepler-186f')
        ? 0.432
        : planetConfig.planetLabel.includes('Super-Earth')
          ? 0.145
          : planetConfig.planetLabel.includes('Ringed')
            ? 1.42
            : 0.96;

  // Scale semi-major axis gently by host luminosity sqrt for habitable/temperate archetypes
  const isTemperatePreset =
    planetConfig.planetLabel.includes('Earth-Like') ||
    planetConfig.planetLabel.includes('Kepler-186f') ||
    planetConfig.planetLabel.includes('TRAPPIST');
  const lumAnchor = planetConfig.planetLabel.includes('TRAPPIST')
    ? 0.0012
    : planetConfig.planetLabel.includes('Kepler-186f')
      ? 0.16
      : 1.0;
  const lumAdapt = isTemperatePreset
    ? Math.pow(Math.max(0.001, lumSolar) / lumAnchor, 0.42)
    : Math.pow(Math.max(0.05, lumSolar), 0.18);
  const semiMajorAu = Math.max(0.015, presetBaseAu * lumAdapt * (0.92 + (seed % 7) * 0.025));

  const ecc = Math.min(
    0.32,
    (planetConfig.planetLabel.includes('Super-Earth') ? 0.16 : 0.04) + (seed % 17) * 0.007
  );
  const periodDays = Math.max(
    0.4,
    (365.25 * Math.sqrt(Math.pow(semiMajorAu, 3) / stellarMassSolar)) /
      Math.max(0.3, planetConfig.orbitSpeed)
  );

  const insolationEarth = Math.max(0.01, lumSolar / (semiMajorAu * semiMajorAu));
  const bondAlbedo = planetRadiusEarth > 3.2 ? 0.34 : 0.29;
  const eqTempK = Math.round(278.5 * Math.pow(insolationEarth * (1 - bondAlbedo), 0.25));
  const greenhouseK =
    planetRadiusEarth <= 2.3 ? Math.round(33 * Math.min(1.8, Math.pow(insolationEarth, 0.18))) : 12;
  const surfaceTempK = eqTempK + greenhouseK;

  // Kopparapu et al. (2013) Habitable Zone boundaries
  const hz = computeKopparapuHzFluxes(teff);
  const hzInnerConAu = Math.sqrt(lumSolar / Math.max(0.1, hz.runawayGreenhouse));
  const hzOuterConAu = Math.sqrt(lumSolar / Math.max(0.05, hz.maxGreenhouse));
  const hzInnerOptAu = Math.sqrt(lumSolar / Math.max(0.1, hz.recentVenus));
  const hzOuterOptAu = Math.sqrt(lumSolar / Math.max(0.05, hz.earlyMars));

  // Schulze-Makuch (2011) Earth Similarity Index (ESI)
  const esiTerm = (x: number, x0: number, weight: number) => {
    const frac = Math.abs(x - x0) / Math.max(1e-6, x + x0);
    return Math.pow(Math.max(0.001, 1 - frac), weight / 4);
  };
  const esiR = esiTerm(planetRadiusEarth, 1.0, 0.57);
  const esiRho = esiTerm(densityEarth, 1.0, 1.07);
  const esiVe = esiTerm(escapeVelEarth, 1.0, 0.7);
  const esiT = esiTerm(surfaceTempK, 288, 5.58);

  const esiInterior = Math.pow(esiR * esiRho, 0.5);
  const esiSurface = Math.pow(esiVe * esiT, 0.5);
  const esi = Number(Math.max(0.01, Math.min(0.99, esiR * esiRho * esiVe * esiT)).toFixed(2));

  // Habitability Score (0 - 100%)
  let hzFluxScore: number;
  if (insolationEarth >= hz.maxGreenhouse && insolationEarth <= hz.runawayGreenhouse) {
    hzFluxScore = 1.0;
  } else if (insolationEarth >= hz.earlyMars && insolationEarth <= hz.recentVenus) {
    hzFluxScore = 0.78;
  } else {
    const targetBound =
      insolationEarth > hz.recentVenus ? hz.recentVenus : hz.earlyMars;
    const logRatio = Math.abs(Math.log10(Math.max(0.001, insolationEarth) / targetBound));
    hzFluxScore = Math.max(0.04, Math.exp(-logRatio * 1.45));
  }

  let compositionScore: number;
  if (planetRadiusEarth <= 1.65) {
    compositionScore = 1.0;
  } else if (planetRadiusEarth <= 2.4) {
    compositionScore = 1.0 - ((planetRadiusEarth - 1.65) / 0.75) * 0.35;
  } else if (planetRadiusEarth <= 4.5) {
    compositionScore = 0.65 - ((planetRadiusEarth - 2.4) / 2.1) * 0.38;
  } else {
    compositionScore = 0.22; // Gas giant (exomoon potential)
  }

  const eccScore = Math.max(0.4, 1 - 1.4 * ecc * ecc);
  const stellarStability = isWhiteDwarf
    ? 0.42
    : teff > 9000
      ? 0.48
      : teff > 7200
        ? 0.78
        : 1.0;

  const habitabilityPct = Math.round(
    Math.max(
      2,
      Math.min(
        99,
        (0.52 * hzFluxScore + 0.33 * compositionScore + 0.15 * eccScore) *
          stellarStability *
          100
      )
    )
  );

  let zoneLabel = 'Conservative HZ';
  let zoneTone: HabitabilityTelemetry['zoneTone'] = 'emerald';
  if (planetRadiusEarth > 4.5) {
    zoneLabel =
      insolationEarth >= hz.earlyMars && insolationEarth <= hz.recentVenus
        ? 'HZ Gas Giant (Exomoon)'
        : insolationEarth > hz.recentVenus
          ? 'Scorched Gas Giant'
          : 'Outer Gas Giant';
    zoneTone = 'purple';
  } else if (insolationEarth > hz.recentVenus) {
    zoneLabel = 'Hot Inner Zone';
    zoneTone = 'rose';
  } else if (insolationEarth > hz.runawayGreenhouse) {
    zoneLabel = 'Optimistic Inner HZ';
    zoneTone = 'amber';
  } else if (insolationEarth >= hz.maxGreenhouse) {
    zoneLabel = planetRadiusEarth > 1.7 ? 'Conservative HZ · Super-Earth' : 'Conservative HZ · Earth-Like';
    zoneTone = 'emerald';
  } else if (insolationEarth >= hz.earlyMars) {
    zoneLabel = 'Optimistic Outer HZ';
    zoneTone = 'sky';
  } else {
    zoneLabel = 'Cold Outer Zone';
    zoneTone = 'sky';
  }

  // Stellar reflex radial velocity semi-amplitude K (m/s)
  const massJup = planetMassEarth / 317.8;
  const sinI = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, planetConfig.inclinationOffset * 0.45) ** 2));
  const rvSemiAmpMs =
    (28.43 * massJup * sinI) /
    (Math.pow(stellarMassSolar, 2 / 3) *
      Math.pow(Math.max(0.001, periodDays / 365.25), 1 / 3) *
      Math.sqrt(Math.max(0.2, 1 - ecc * ecc)));

  return {
    planetRadiusEarth,
    planetMassEarth,
    densityEarth: Number(densityEarth.toFixed(2)),
    escapeVelEarth: Number(escapeVelEarth.toFixed(2)),
    insolationEarth: Number(insolationEarth.toFixed(insolationEarth >= 10 ? 1 : 2)),
    eqTempK,
    surfaceTempK,
    hzInnerConAu: Number(hzInnerConAu.toFixed(3)),
    hzOuterConAu: Number(hzOuterConAu.toFixed(3)),
    hzInnerOptAu: Number(hzInnerOptAu.toFixed(3)),
    hzOuterOptAu: Number(hzOuterOptAu.toFixed(3)),
    esiInterior: Number(esiInterior.toFixed(2)),
    esiSurface: Number(esiSurface.toFixed(2)),
    esi,
    habitabilityPct,
    zoneLabel,
    zoneTone,
    rvSemiAmpMs: Number(rvSemiAmpMs.toFixed(rvSemiAmpMs >= 10 ? 1 : 2)),
  };
}

interface OverlaySeries {
  label: string;
  config: TransitConfig;
  isPrimary: boolean;
  color: string;
  dash: number[];
  maxDipPct: number;
  depthPpm: number;
  habitability: HabitabilityTelemetry;
}

interface TransitContactGeometry {
  alpha14Rad: number;
  alpha23Rad: number;
  missesDisk: boolean;
  isGrazing: boolean;
  t14Hours: number;
  t23Hours: number;
  tauHours: number;
}

interface LiveTransitClock {
  wrappedAngleRad: number;
  orbitalPhase01: number;
  liveFluxPct: number;
  stateLabel: string;
  stateTone: 'amber' | 'sky' | 'emerald' | 'slate' | 'orange';
  countdownPrefix: 'T-' | 'T+' | 'T0';
  orbitalClockStr: string;
  realTimeToMidSec: number;
  nextEventLabel: string;
  nextEventClockStr: string;
  transitProgressPct: number | null;
}

function computeTransitContacts(
  radiusRatio: number,
  inclinationOffset: number,
  periodDays: number
): TransitContactGeometry {
  const orbitScale = 3.1;
  const r = radiusRatio;
  const b = Math.abs(inclinationOffset);

  if (b >= 1 + r) {
    return {
      alpha14Rad: 0,
      alpha23Rad: 0,
      missesDisk: true,
      isGrazing: false,
      t14Hours: 0,
      t23Hours: 0,
      tauHours: 0,
    };
  }

  const x14 = Math.sqrt(Math.max(0, (1 + r) * (1 + r) - b * b));
  const alpha14Rad = Math.asin(Math.min(1, x14 / orbitScale));

  const isGrazing = b >= Math.max(0, 1 - r);
  const x23 = isGrazing ? 0 : Math.sqrt(Math.max(0, (1 - r) * (1 - r) - b * b));
  const alpha23Rad = isGrazing ? 0 : Math.asin(Math.min(1, x23 / orbitScale));

  const radToHours = (periodDays * 24) / (Math.PI * 2);
  const t14Hours = 2 * alpha14Rad * radToHours;
  const t23Hours = 2 * alpha23Rad * radToHours;
  const tauHours = Math.max(0, (t14Hours - t23Hours) * 0.5);

  return {
    alpha14Rad,
    alpha23Rad,
    missesDisk: false,
    isGrazing,
    t14Hours,
    t23Hours,
    tauHours,
  };
}

function formatOrbitalClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

function formatDurationHours(hours: number): string {
  if (hours <= 0.001) return '0m';
  const totalMin = Math.round(hours * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h ${m}m`;
  }
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

export function ExoplanetTransitChart({
  hostStar,
  config,
  onConfigChange,
  phaseRef,
  playing,
  onTogglePlay,
  onPickRandomStar,
  compareMode,
  onToggleCompareMode,
  compareLabels,
  onToggleCompareLabel,
}: ExoplanetTransitChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dopplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [depthScaleMode, setDepthScaleMode] = useState<'linear' | 'sqrt'>('linear');
  const [dopplerWaveGain, setDopplerWaveGain] = useState<1 | 100 | 1000>(100);

  const starColor = hostStar ? bpRpToStarColor(hostStar.bp_rp) : '#FDE047';
  const hostIdentity = useMemo(
    () => (hostStar ? resolveStarIdentity(hostStar) : null),
    [hostStar]
  );
  const starName = hostIdentity ? hostIdentity.properName : 'Sun (G2V)';
  const starAgency = hostIdentity ? hostIdentity.primaryAgency : 'IAU / NASA';
  const starDist = hostStar ? formatLightYears(hostStar.distance_pc) : 'Solar Neighborhood';

  const systemTelemetry = useMemo(() => {
    const seed = hostStar ? Number(hostStar.source_id.slice(-4)) || 1337 : 1337;
    const teff = hostStar ? estimateStarTemperatureK(hostStar) : 5778;
    const lumSolar = hostStar ? estimateStarLuminositySolar(hostStar) : 1;
    const stellarMassSolar = Math.max(0.18, Math.min(8.5, Math.pow(Math.max(0.02, lumSolar), 0.28)));
    const bpRp = hostStar?.bp_rp ?? 0.8;
    const isWd =
      hostStar !== null && hostStar.abs_mag !== null && hostStar.abs_mag > 9.5 && bpRp < 1.1;
    const starRadiusSolar = isWd
      ? 0.018
      : Math.max(0.14, Math.sqrt(Math.max(0.001, lumSolar)) * Math.pow(5778 / teff, 2));

    const habitability = computePlanetHabitabilityMetrics({
      planetConfig: config,
      teff,
      lumSolar,
      stellarMassSolar,
      starRadiusSolar,
      isWhiteDwarf: isWd,
      seed,
    });

    const baseAu = config.planetLabel.includes('Hot Jupiter')
      ? 0.048
      : config.planetLabel.includes('TRAPPIST')
        ? 0.029
        : config.planetLabel.includes('Kepler-186f')
          ? 0.432
          : config.planetLabel.includes('Super-Earth')
            ? 0.145
            : config.planetLabel.includes('Ringed')
              ? 1.42
              : 0.96;
    const semiMajorAu = Number((baseAu * (0.85 + (seed % 7) * 0.06)).toFixed(3));
    const ecc = Number(
      Math.min(
        0.32,
        (config.planetLabel.includes('Super-Earth') ? 0.18 : 0.04) + (seed % 17) * 0.008
      ).toFixed(3)
    );
    const periodDays = Number(
      (
        (365.25 * Math.sqrt(Math.pow(semiMajorAu, 3) / stellarMassSolar)) /
        Math.max(0.3, config.orbitSpeed)
      ).toFixed(1)
    );
    const starPhysScale = isWd
      ? 0.52
      : teff < 3900
        ? 0.68
        : teff < 6500
          ? 0.96 + (seed % 12) * 0.01
          : Math.max(1.05, Math.min(1.48, 1.06 + Math.log10(Math.max(1, lumSolar)) * 0.12));
    const starSpeedMultiplier = Math.max(
      0.62,
      Math.min(
        1.75,
        (isWd ? 1.55 : teff < 4000 ? 1.32 : 1.0 / Math.sqrt(starPhysScale)) *
          (0.86 + (seed % 7) * 0.045)
      )
    );
    const simAngularSpeedRadSec = 0.78 * config.orbitSpeed * starSpeedMultiplier;
    return {
      seed,
      spectralClass: hostIdentity?.spectralClass ?? 'G',
      teff,
      lumSolar,
      stellarMassSolar,
      starRadiusSolar,
      isWd,
      semiMajorAu,
      ecc,
      periodDays,
      simAngularSpeedRadSec,
      habitability,
    };
  }, [hostStar, hostIdentity, config]);

  const contacts = useMemo(
    () =>
      computeTransitContacts(
        config.planetRadiusRatio,
        config.inclinationOffset,
        systemTelemetry.periodDays
      ),
    [config.planetRadiusRatio, config.inclinationOffset, systemTelemetry.periodDays]
  );

  const [liveClock, setLiveClock] = useState<LiveTransitClock>({
    wrappedAngleRad: -0.75,
    orbitalPhase01: 0.88,
    liveFluxPct: 100,
    stateLabel: 'Approaching Ingress (T₁)',
    stateTone: 'sky',
    countdownPrefix: 'T-',
    orbitalClockStr: '00:00:00',
    realTimeToMidSec: 1.0,
    nextEventLabel: 'Ingress T₁',
    nextEventClockStr: '00:00:00',
    transitProgressPct: null,
  });

  const activeSeries = useMemo<OverlaySeries[]>(() => {
    const primaryMin = computeTransitFlux(0, config.planetRadiusRatio, config.inclinationOffset);
    const primaryDip = (1 - primaryMin) * 100;
    const list: OverlaySeries[] = [
      {
        label: config.planetLabel,
        config,
        isPrimary: true,
        color: compareMode ? config.planetColor : '#38BDF8',
        dash: [],
        maxDipPct: primaryDip,
        depthPpm: Math.round(primaryDip * 10000),
        habitability: systemTelemetry.habitability,
      },
    ];

    if (compareMode) {
      const dashPatterns = [[], [6, 3], [3, 3], [8, 3, 2, 3]];
      let compIdx = 0;
      for (const preset of EXOPLANET_PRESETS) {
        if (!compareLabels.includes(preset.label)) continue;
        if (preset.config.planetLabel === config.planetLabel) continue;
        const minF = computeTransitFlux(
          0,
          preset.config.planetRadiusRatio,
          preset.config.inclinationOffset
        );
        const dip = (1 - minF) * 100;
        const compHab = computePlanetHabitabilityMetrics({
          planetConfig: preset.config,
          teff: systemTelemetry.teff,
          lumSolar: systemTelemetry.lumSolar,
          stellarMassSolar: systemTelemetry.stellarMassSolar,
          starRadiusSolar: systemTelemetry.starRadiusSolar,
          isWhiteDwarf: systemTelemetry.isWd,
          seed: systemTelemetry.seed,
        });
        compIdx++;
        list.push({
          label: preset.label,
          config: preset.config,
          isPrimary: false,
          color: preset.config.planetColor,
          dash: dashPatterns[compIdx % dashPatterns.length],
          maxDipPct: dip,
          depthPpm: Math.round(dip * 10000),
          habitability: compHab,
        });
      }
    }
    return list;
  }, [config, compareMode, compareLabels, systemTelemetry]);

  const maxDipPct = activeSeries[0]?.maxDipPct.toFixed(2) ?? '0.00';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const width = 560;
    const height = compareMode ? 162 : 135;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const pad = { left: 50, right: 16, top: 14, bottom: 24 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const angleSpan = 1.1;
      const samples = 150;
      let globalMinFlux = 1.0;

      const sampledSeries = activeSeries.map((series) => {
        const pts: Array<{ angle: number; flux: number }> = [];
        for (let i = 0; i <= samples; i++) {
          const ang = -angleSpan + (i / samples) * (angleSpan * 2);
          const f = computeTransitFlux(
            ang,
            series.config.planetRadiusRatio,
            series.config.inclinationOffset
          );
          if (f < globalMinFlux) globalMinFlux = f;
          pts.push({ angle: ang, flux: f });
        }
        return { series, pts };
      });

      const maxDrop = Math.max(0.006, 1.0 - globalMinFlux + 0.003);
      const yFloor = 1.0 - maxDrop;

      const xToPx = (ang: number) =>
        pad.left + ((ang + angleSpan) / (angleSpan * 2)) * plotW;

      const yToPx = (flux: number) => {
        const drop = Math.max(0, 1.0 - flux);
        const norm =
          depthScaleMode === 'sqrt'
            ? Math.sqrt(drop / maxDrop)
            : drop / maxDrop;
        return pad.top + 8 + norm * (plotH - 12);
      };

      // Baseline 100% brightness line
      const y100 = yToPx(1.0);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, y100);
      ctx.lineTo(width - pad.right, y100);
      ctx.stroke();

      // Mid-transit vertical reference line (T0 at phase 0)
      const xZero = xToPx(0);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
      ctx.beginPath();
      ctx.moveTo(xZero, pad.top);
      ctx.lineTo(xZero, height - pad.bottom);
      ctx.stroke();

      // T1 / T2 / T3 / T4 contact timing vertical ticks
      if (!contacts.missesDisk && contacts.alpha14Rad > 0.01) {
        const contactMarkers: Array<{ ang: number; tag: string; color: string }> = [
          { ang: -contacts.alpha14Rad, tag: 'T₁', color: 'rgba(56, 189, 248, 0.55)' },
          { ang: contacts.alpha14Rad, tag: 'T₄', color: 'rgba(56, 189, 248, 0.55)' },
        ];
        if (!contacts.isGrazing && contacts.alpha23Rad > 0.01) {
          contactMarkers.push(
            { ang: -contacts.alpha23Rad, tag: 'T₂', color: 'rgba(168, 85, 247, 0.52)' },
            { ang: contacts.alpha23Rad, tag: 'T₃', color: 'rgba(168, 85, 247, 0.52)' }
          );
        }
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (const cm of contactMarkers) {
          if (Math.abs(cm.ang) <= angleSpan) {
            const cx = xToPx(cm.ang);
            ctx.strokeStyle = cm.color;
            ctx.setLineDash([2, 3]);
            ctx.beginPath();
            ctx.moveTo(cx, pad.top + 8);
            ctx.lineTo(cx, height - pad.bottom);
            ctx.stroke();
            ctx.fillStyle = cm.color;
            ctx.fillText(cm.tag, cx, 2);
          }
        }
        ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
        ctx.fillText('T₀', xZero, 2);
      }
      ctx.setLineDash([]);

      // Y-axis labels
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText('100.0%', pad.left - 6, y100);
      ctx.fillText(`${(yFloor * 100).toFixed(2)}%`, pad.left - 6, height - pad.bottom);

      // X-axis label
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255, 244, 224, 0.72)';
      ctx.fillText(
        compareMode
          ? `Comparative Multi-Planet Transit Overlay (${activeSeries.length} curves · ${depthScaleMode === 'sqrt' ? '√Depth Scale' : 'Linear Scale'})`
          : 'Planet crosses in front of star → Brightness dips',
        pad.left + plotW / 2,
        height - 3
      );

      // Draw comparison curves back-to-front so primary stays crisp on top
      const drawOrder = [...sampledSeries].reverse();
      for (const { series, pts } of drawOrder) {
        ctx.save();
        ctx.beginPath();
        pts.forEach((p, idx) => {
          const px = xToPx(p.angle);
          const py = yToPx(p.flux);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });

        ctx.strokeStyle = series.color;
        ctx.lineWidth = series.isPrimary ? 2.4 : 1.75;
        ctx.setLineDash(series.dash);
        ctx.stroke();
        ctx.setLineDash([]);

        if (series.isPrimary) {
          const grad = ctx.createLinearGradient(0, pad.top, 0, height - pad.bottom);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
          grad.addColorStop(1, 'rgba(168, 85, 247, 0.02)');
          ctx.lineTo(xToPx(angleSpan), y100);
          ctx.lineTo(xToPx(-angleSpan), y100);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
        ctx.restore();
      }

      // Synced live playhead dot(s) on the light curves matching 3D orbital phase
      const basePhase = phaseRef.current;
      for (const { series } of drawOrder) {
        const speedRatio = series.isPrimary
          ? 1
          : series.config.orbitSpeed / Math.max(0.2, config.orbitSpeed);
        const curAng =
          ((((basePhase * speedRatio) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        if (Math.abs(curAng) <= angleSpan) {
          const curFlux = computeTransitFlux(
            curAng,
            series.config.planetRadiusRatio,
            series.config.inclinationOffset
          );
          const dotX = xToPx(curAng);
          const dotY = yToPx(curFlux);

          ctx.fillStyle = `${series.color}55`;
          ctx.beginPath();
          ctx.arc(dotX, dotY, series.isPrimary ? 7.5 : 5.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = series.isPrimary ? '#FB923C' : series.color;
          ctx.beginPath();
          ctx.arc(dotX, dotY, series.isPrimary ? 3.8 : 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeSeries, compareMode, config.orbitSpeed, contacts, depthScaleMode, phaseRef]);

  // Live Transit Timing & Mid-Eclipse Countdown Clock synced to 3D orbital phaseRef
  useEffect(() => {
    let rafId = 0;
    let lastUpdateMs = 0;
    const TWO_PI = Math.PI * 2;
    const radToOrbitalSec = (systemTelemetry.periodDays * 86400) / TWO_PI;

    const tickClock = (now: number) => {
      if (now - lastUpdateMs >= 70) {
        lastUpdateMs = now;
        const raw = phaseRef.current;
        const wrapped = (((raw % TWO_PI) + Math.PI * 3) % TWO_PI) - Math.PI; // [-PI, PI], 0 = Mid-Eclipse T0
        const phase01 = ((raw % TWO_PI) + TWO_PI) % TWO_PI / TWO_PI;
        const flux = computeTransitFlux(
          wrapped,
          config.planetRadiusRatio,
          config.inclinationOffset
        );

        // Angle forward along orbit until next T0 mid-eclipse (always in [0, 2*PI))
        const forwardRadToT0 = wrapped <= 0 ? -wrapped : TWO_PI - wrapped;
        const realTimeToMidSec =
          forwardRadToT0 / Math.max(0.05, systemTelemetry.simAngularSpeedRadSec);

        let stateLabel = 'Orbiting · Next Eclipse';
        let stateTone: LiveTransitClock['stateTone'] = 'slate';
        let countdownPrefix: LiveTransitClock['countdownPrefix'] = 'T-';
        let orbitalCountdownSec = forwardRadToT0 * radToOrbitalSec;
        let nextEventLabel = 'Ingress T₁';
        let nextEventSec = 0;
        let transitProgressPct: number | null = null;

        if (contacts.missesDisk) {
          stateLabel = 'No Eclipse (High Orbit Tilt)';
          stateTone = 'slate';
          countdownPrefix = 'T-';
          nextEventLabel = 'Closest Conjunction';
          nextEventSec = forwardRadToT0 * radToOrbitalSec;
        } else {
          const a14 = contacts.alpha14Rad;
          const a23 = contacts.alpha23Rad;
          const midBand = Math.max(0.022, a14 * 0.08);

          // Forward angle to next T1 (-a14)
          const rawToT1 = ((-a14 - wrapped) % TWO_PI + TWO_PI) % TWO_PI;

          if (wrapped >= -a14 && wrapped <= a14) {
            transitProgressPct = Math.max(
              0,
              Math.min(100, ((wrapped + a14) / (2 * a14)) * 100)
            );
          }

          if (Math.abs(wrapped) <= midBand) {
            stateLabel = 'Mid-Eclipse (T₀ Peak Depth)';
            stateTone = 'amber';
            countdownPrefix = 'T0';
            orbitalCountdownSec = 0;
            nextEventLabel = contacts.isGrazing ? 'Egress End T₄' : 'Egress Start T₃';
            nextEventSec = (contacts.isGrazing ? a14 - wrapped : Math.max(0, a23 - wrapped)) * radToOrbitalSec;
          } else if (wrapped < -a14) {
            stateLabel = wrapped > -a14 * 2.6 ? 'Approaching Ingress (T₁)' : 'Orbiting · Pre-Transit';
            stateTone = wrapped > -a14 * 2.6 ? 'sky' : 'slate';
            countdownPrefix = 'T-';
            orbitalCountdownSec = -wrapped * radToOrbitalSec;
            nextEventLabel = 'Ingress T₁';
            nextEventSec = (-a14 - wrapped) * radToOrbitalSec;
          } else if (wrapped >= -a14 && wrapped < -a23 && !contacts.isGrazing) {
            stateLabel = 'Ingress (T₁ → T₂)';
            stateTone = 'sky';
            countdownPrefix = 'T-';
            orbitalCountdownSec = -wrapped * radToOrbitalSec;
            nextEventLabel = 'Full Eclipse T₂';
            nextEventSec = (-a23 - wrapped) * radToOrbitalSec;
          } else if (wrapped >= -a23 && wrapped < 0 && !contacts.isGrazing) {
            stateLabel = 'Full Eclipse · Totality (T₂ → T₀)';
            stateTone = 'amber';
            countdownPrefix = 'T-';
            orbitalCountdownSec = -wrapped * radToOrbitalSec;
            nextEventLabel = 'Mid-Eclipse T₀';
            nextEventSec = -wrapped * radToOrbitalSec;
          } else if (wrapped > 0 && wrapped <= a23 && !contacts.isGrazing) {
            stateLabel = 'Full Eclipse · Totality (T₀ → T₃)';
            stateTone = 'amber';
            countdownPrefix = 'T+';
            orbitalCountdownSec = wrapped * radToOrbitalSec;
            nextEventLabel = 'Egress Start T₃';
            nextEventSec = (a23 - wrapped) * radToOrbitalSec;
          } else if (wrapped > 0 && wrapped <= a14) {
            stateLabel = contacts.isGrazing ? 'Grazing Egress (T₀ → T₄)' : 'Egress (T₃ → T₄)';
            stateTone = 'orange';
            countdownPrefix = 'T+';
            orbitalCountdownSec = wrapped * radToOrbitalSec;
            nextEventLabel = 'Egress End T₄';
            nextEventSec = (a14 - wrapped) * radToOrbitalSec;
          } else if (contacts.isGrazing && wrapped >= -a14 && wrapped < 0) {
            stateLabel = 'Grazing Ingress (T₁ → T₀)';
            stateTone = 'sky';
            countdownPrefix = 'T-';
            orbitalCountdownSec = -wrapped * radToOrbitalSec;
            nextEventLabel = 'Mid-Eclipse T₀';
            nextEventSec = -wrapped * radToOrbitalSec;
          } else {
            stateLabel = 'Post-Transit · Next Orbit';
            stateTone = 'emerald';
            countdownPrefix = 'T-';
            orbitalCountdownSec = forwardRadToT0 * radToOrbitalSec;
            nextEventLabel = 'Next Ingress T₁';
            nextEventSec = rawToT1 * radToOrbitalSec;
          }
        }

        setLiveClock({
          wrappedAngleRad: wrapped,
          orbitalPhase01: phase01,
          liveFluxPct: flux * 100,
          stateLabel,
          stateTone,
          countdownPrefix,
          orbitalClockStr: formatOrbitalClock(orbitalCountdownSec),
          realTimeToMidSec,
          nextEventLabel,
          nextEventClockStr: formatOrbitalClock(nextEventSec),
          transitProgressPct,
        });
      }
      rafId = requestAnimationFrame(tickClock);
    };

    rafId = requestAnimationFrame(tickClock);
    return () => cancelAnimationFrame(rafId);
  }, [
    config.inclinationOffset,
    config.planetRadiusRatio,
    contacts,
    phaseRef,
    systemTelemetry.periodDays,
    systemTelemetry.simAngularSpeedRadSec,
  ]);

  // Animated Exoplanet Radial-Velocity Doppler Shift Visualizer Canvas synced to phaseRef
  useEffect(() => {
    const canvas = dopplerCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const width = 560;
    const height = 148;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const spectralLines = [
      { label: 'Hβ', nm: 486.13 },
      { label: 'Na D', nm: 589.29 },
      { label: 'Hα', nm: 656.28 },
    ];
    const rvSemi = systemTelemetry.habitability.rvSemiAmpMs;

    const renderDoppler = (nowMs: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const rawPhase = phaseRef.current;
      // Reflex RV: star approaches observer before T0 (sin < 0 => blueshift), recedes after T0 (sin > 0 => redshift)
      const rvMs = rvSemi * Math.sin(rawPhase);
      const normShift = Math.max(-1, Math.min(1, rvMs / Math.max(12, rvSemi)));
      const visualCompress = Math.max(-0.55, Math.min(0.65, normShift * (0.28 + Math.log10(dopplerWaveGain + 1) * 0.14)));

      const isBlue = normShift < -0.06;
      const isRed = normShift > 0.06;
      const accent = isBlue ? '#38BDF8' : isRed ? '#FB7185' : '#FDE047';

      // Left Panel (0..285): Animated Wavefront Compression + Star Reflex Wobble
      const waveW = 282;
      const emitterX = 76 + normShift * 18;
      const emitterY = 66;
      const obsX = waveW - 22;
      const obsY = 66;

      ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, waveW - 1, height - 1);

      // Sightline dashed beam toward Earth observer
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.moveTo(emitterX, emitterY);
      ctx.lineTo(obsX, obsY);
      ctx.stroke();
      ctx.restore();

      // Concentric propagating wavefronts (compressed toward Earth during blueshift, stretched during redshift)
      const ringCount = 6;
      const driftShift = -normShift * 14;
      for (let i = 0; i < ringCount; i++) {
        const frac = ((nowMs * 0.00055) + i / ringCount) % 1;
        const r = 10 + frac * 112;
        const cx = emitterX + frac * driftShift * (1.2 + Math.abs(visualCompress));
        ctx.strokeStyle = accent;
        ctx.globalAlpha = Math.max(0.08, (1 - frac) * 0.65);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, emitterY, r, -0.78, 0.78);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Animated traveling sinusoidal photon wave strip along bottom of left panel
      ctx.beginPath();
      const waveLambdaPx = Math.max(8, 22 * (1 + visualCompress));
      for (let x = 14; x <= waveW - 18; x += 2) {
        const y = 120 + Math.sin(((x - nowMs * 0.07) / waveLambdaPx) * Math.PI * 2) * 8;
        if (x === 14) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Wobbling host star emitter
      ctx.fillStyle = starColor;
      ctx.beginPath();
      ctx.arc(emitterX, emitterY, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFF4E0';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Earth Observer reticle on right edge of left panel
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(obsX, obsY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Earth', obsX, obsY + 15);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText('Star Wobble & Wavefront Shift', 8, 14);
      ctx.fillStyle = accent;
      ctx.font = 'bold 10px "JetBrains Mono", monospace';
      ctx.fillText(
        isBlue ? '◀ BLUESHIFT (λ compressed)' : isRed ? '▶ REDSHIFT (λ stretched)' : '● ZERO RADIAL VELOCITY',
        8,
        140
      );

      // Right Panel (294..560): Radial Velocity Sinusoid + Shifted Absorption Spectrum Bar
      const rx0 = 294;
      const rw = width - rx0;
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.strokeRect(rx0 + 0.5, 0.5, rw - 1, height - 1);

      // RV Curve (top half of right panel)
      const rvPadX = rx0 + 12;
      const rvW = rw - 24;
      const rvMidY = 46;
      const rvAmpPx = 22;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
      ctx.beginPath();
      ctx.moveTo(rvPadX, rvMidY);
      ctx.lineTo(rvPadX + rvW, rvMidY);
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i <= 80; i++) {
        const ang = -Math.PI + (i / 80) * Math.PI * 2;
        const px = rvPadX + (i / 80) * rvW;
        const py = rvMidY - Math.sin(ang) * rvAmpPx;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const wrapped = (((rawPhase % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const dotX = rvPadX + ((wrapped + Math.PI) / (Math.PI * 2)) * rvW;
      const dotY = rvMidY - Math.sin(wrapped) * rvAmpPx;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillText(
        `RV: ${rvMs >= 0 ? '+' : ''}${Math.abs(rvMs) >= 1000 ? `${(rvMs / 1000).toFixed(2)} km/s` : `${rvMs.toFixed(1)} m/s`}`,
        rvPadX,
        15
      );
      ctx.textAlign = 'right';
      ctx.fillStyle = '#94A3B8';
      ctx.fillText(`K=${rvSemi >= 1000 ? `${(rvSemi / 1000).toFixed(2)} km/s` : `${rvSemi.toFixed(1)} m/s`}`, rx0 + rw - 10, 15);
      ctx.textAlign = 'left';

      // Optical Absorption Line Shift Bar (bottom half of right panel)
      const barX = rvPadX;
      const barY = 92;
      const barW = rvW;
      const barH = 26;
      const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      grad.addColorStop(0, '#3B0764');
      grad.addColorStop(0.22, '#0284C7');
      grad.addColorStop(0.5, '#16A34A');
      grad.addColorStop(0.75, '#EAB308');
      grad.addColorStop(1, '#991B1B');
      ctx.fillStyle = grad;
      ctx.fillRect(barX, barY, barW, barH);

      const mapNm = (nm: number) => barX + Math.max(0.03, Math.min(0.97, (nm - 430) / 280)) * barW;
      // Visually scale RV shift by gain so planetary m/s wobble clearly displaces absorption lines
      const zShiftVisual = (rvMs / 299792458) * dopplerWaveGain * 12000;
      for (const ln of spectralLines) {
        const restX = mapNm(ln.nm);
        const shiftX = mapNm(ln.nm * (1 + zShiftVisual));

        ctx.save();
        ctx.setLineDash([2, 2]);
        ctx.strokeStyle = 'rgba(255, 244, 224, 0.7)';
        ctx.beginPath();
        ctx.moveTo(restX, barY - 4);
        ctx.lineTo(restX, barY + barH + 3);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#04040A';
        ctx.fillRect(shiftX - 2, barY, 4, barH);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(ln.label, shiftX, barY + barH + 14);
      }
      ctx.textAlign = 'left';

      rafId = requestAnimationFrame(renderDoppler);
    };

    rafId = requestAnimationFrame(renderDoppler);
    return () => cancelAnimationFrame(rafId);
  }, [dopplerWaveGain, phaseRef, starColor, systemTelemetry.habitability.rvSemiAmpMs]);

  return (
    <div className="border-t border-slate-800/80 bg-[#080B16] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="h-7 w-7 shrink-0 rounded-full"
            style={{
              background: `radial-gradient(circle at 30% 30%, #FFF4E0, ${starColor} 70%)`,
              boxShadow: `0 0 12px ${starColor}`,
            }}
          />
          <div>
            <h3 className="font-display text-sm font-semibold text-[#FFF4E0]">
              Exoplanet Transit · <span className="text-orange-300">{starName}</span>{' '}
              <span className="text-xs font-normal text-slate-400">
                ({starAgency} · {starDist})
              </span>
            </h3>
            <p className="text-[11px] text-slate-300 font-mono tabular-nums">
              <span>Dip </span>
              <span className="font-semibold text-sky-300">{maxDipPct}%</span>
              <span className="text-slate-500"> · </span>
              <span>
                {systemTelemetry.spectralClass}-Class ({systemTelemetry.teff.toLocaleString()} K)
              </span>
              <span className="text-slate-500"> · </span>
              <span className="text-amber-300">a={systemTelemetry.semiMajorAu} AU</span>
              <span className="text-slate-500"> · </span>
              <span>e={systemTelemetry.ecc}</span>
              <span className="text-slate-500"> · </span>
              <span className="text-emerald-300">P={systemTelemetry.periodDays}d</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCompareMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              compareMode
                ? 'border-sky-400/75 bg-sky-500/20 text-[#FFF4E0]'
                : 'border-slate-700 bg-[#04060D] text-slate-300 hover:border-sky-400/60 hover:text-[#FFF4E0]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-sky-300" />
            <span>{compareMode ? 'Compare Overlay On' : 'Compare Planets'}</span>
          </button>

          {compareMode && (
            <button
              type="button"
              onClick={() => setDepthScaleMode((m) => (m === 'linear' ? 'sqrt' : 'linear'))}
              title="Toggle √Depth scale to inspect tiny Earth-like dips alongside giant planets"
              className="rounded-lg border border-slate-700 bg-[#04060D] px-2.5 py-1 font-mono text-[11px] text-slate-200 hover:border-amber-400/60 whitespace-nowrap"
            >
              Scale: {depthScaleMode === 'linear' ? 'Linear' : '√Amplified'}
            </button>
          )}

          <button
            type="button"
            onClick={onPickRandomStar}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#04060D] px-2.5 py-1 text-[11px] text-[#FFF4E0] hover:border-sky-400 whitespace-nowrap"
          >
            <Shuffle className="h-3 w-3 text-sky-300" />
            <span>Try Another Star</span>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
          >
            {playing ? (
              <>
                <Pause className="h-3 w-3 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Transit Timing & Mid-Eclipse Countdown Timer Ribbon */}
      <div className="mt-3 rounded-xl border border-slate-800 bg-[#04060D] px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Primary Mid-Eclipse Countdown Display */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Clock
                className={`h-4 w-4 shrink-0 ${
                  liveClock.stateTone === 'amber'
                    ? 'text-amber-300'
                    : liveClock.stateTone === 'sky'
                      ? 'text-sky-300'
                      : liveClock.stateTone === 'orange'
                        ? 'text-orange-300'
                        : liveClock.stateTone === 'emerald'
                          ? 'text-emerald-300'
                          : 'text-slate-400'
                }`}
              />
              <div>
                <div className="text-[10px] text-slate-400 leading-tight">
                  Mid-Eclipse Countdown (T₀) ·{' '}
                  <span
                    className={
                      liveClock.stateTone === 'amber'
                        ? 'font-medium text-amber-300'
                        : liveClock.stateTone === 'sky'
                          ? 'font-medium text-sky-300'
                          : liveClock.stateTone === 'orange'
                            ? 'font-medium text-orange-300'
                            : liveClock.stateTone === 'emerald'
                              ? 'font-medium text-emerald-300'
                              : 'text-slate-300'
                    }
                  >
                    {liveClock.stateLabel}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span
                    className={`text-base font-semibold tracking-tight ${
                      liveClock.countdownPrefix === 'T0'
                        ? 'text-amber-300'
                        : liveClock.countdownPrefix === 'T+'
                          ? 'text-orange-300'
                          : 'text-[#FFF4E0]'
                    }`}
                  >
                    {liveClock.countdownPrefix === 'T0'
                      ? 'T0 00:00:00'
                      : `${liveClock.countdownPrefix}${liveClock.orbitalClockStr}`}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {playing
                      ? `Live 3D: ${liveClock.realTimeToMidSec.toFixed(1)}s`
                      : 'Paused'}
                  </span>
                </div>
              </div>
            </div>

            <div className="hidden h-7 w-px bg-slate-800 sm:block" />

            {/* Next Contact + Durations Telemetry */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-300">
              <span>
                <span className="text-slate-400">{liveClock.nextEventLabel}: </span>
                <span className="text-sky-300">{liveClock.nextEventClockStr}</span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">T₁₄ </span>
                <span className="text-[#FFF4E0]">{formatDurationHours(contacts.t14Hours)}</span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">T₂₃ </span>
                <span className="text-purple-300">
                  {contacts.missesDisk
                    ? '—'
                    : contacts.isGrazing
                      ? 'Grazing'
                      : formatDurationHours(contacts.t23Hours)}
                </span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">τ </span>
                <span className="text-slate-200">{formatDurationHours(contacts.tauHours)}</span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">Flux </span>
                <span className="text-amber-300">{liveClock.liveFluxPct.toFixed(3)}%</span>
              </span>
            </div>
          </div>

          {/* Quick-Seek Timing Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={contacts.missesDisk}
              onClick={() => {
                phaseRef.current = -(contacts.alpha14Rad + 0.14);
              }}
              title="Jump orbit just ahead of First Contact (T₁) ingress"
              className="rounded border border-slate-700 bg-[#080B16] px-2 py-0.5 font-mono text-[10px] text-sky-300 hover:border-sky-400 disabled:opacity-40 whitespace-nowrap"
            >
              Seek T₁
            </button>
            <button
              type="button"
              disabled={contacts.missesDisk}
              onClick={() => {
                phaseRef.current = 0;
              }}
              title="Jump directly to Mid-Eclipse (T₀) peak transit depth"
              className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-amber-400/10 px-2 py-0.5 font-mono text-[10px] text-amber-200 hover:border-amber-400 disabled:opacity-40 whitespace-nowrap"
            >
              <Target className="h-3 w-3" />
              <span>Mid T₀</span>
            </button>
          </div>
        </div>

        {/* Contact Progress Track (T1 -> T2 -> T0 -> T3 -> T4) */}
        {!contacts.missesDisk && (
          <div className="mt-2">
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
              {/* Totality Flat-Bottom Zone (T2 -> T3) */}
              {!contacts.isGrazing && contacts.alpha14Rad > 0 && (
                <div
                  className="absolute top-0 bottom-0 bg-amber-400/35"
                  style={{
                    left: `${50 - (contacts.alpha23Rad / contacts.alpha14Rad) * 50}%`,
                    width: `${(contacts.alpha23Rad / contacts.alpha14Rad) * 100}%`,
                  }}
                />
              )}
              {/* Mid-Eclipse Center Hairline */}
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-amber-300" />
              {/* Live Planet Position Bar inside Eclipse Window */}
              {liveClock.transitProgressPct !== null && (
                <div
                  className="absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-full bg-sky-400"
                  style={{ left: `${liveClock.transitProgressPct}%` }}
                />
              )}
            </div>
            <div className="mt-1 flex items-center justify-between font-mono text-[9px] tabular-nums text-slate-400">
              <span>T₁ Ingress (-{formatDurationHours(contacts.t14Hours * 0.5)})</span>
              <span>T₀ Mid-Eclipse · φ={liveClock.orbitalPhase01.toFixed(3)}</span>
              <span>T₄ Egress (+{formatDurationHours(contacts.t14Hours * 0.5)})</span>
            </div>
          </div>
        )}
      </div>

      {/* Earth-Similarity Index (ESI) & Habitability Score Strip */}
      <div className="mt-2.5 rounded-xl border border-slate-800 bg-[#04060D] px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            {/* ESI Score Readout */}
            <div className="flex items-center gap-2">
              <Globe
                className={`h-4 w-4 shrink-0 ${
                  systemTelemetry.habitability.esi >= 0.8
                    ? 'text-emerald-300'
                    : systemTelemetry.habitability.esi >= 0.55
                      ? 'text-sky-300'
                      : 'text-amber-300'
                }`}
              />
              <div>
                <div className="text-[10px] tracking-wider uppercase text-slate-400">
                  Earth Similarity (ESI)
                </div>
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span
                    className={`text-lg font-semibold ${
                      systemTelemetry.habitability.esi >= 0.8
                        ? 'text-emerald-300'
                        : systemTelemetry.habitability.esi >= 0.55
                          ? 'text-sky-300'
                          : 'text-amber-300'
                    }`}
                  >
                    {systemTelemetry.habitability.esi.toFixed(2)}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Int {systemTelemetry.habitability.esiInterior.toFixed(2)} · Surf{' '}
                    {systemTelemetry.habitability.esiSurface.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="hidden h-7 w-px bg-slate-800 sm:block" />

            {/* Habitability Index Readout */}
            <div>
              <div className="text-[10px] tracking-wider uppercase text-slate-400">
                Habitability Index
              </div>
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span
                  className={`text-lg font-semibold ${
                    systemTelemetry.habitability.habitabilityPct >= 75
                      ? 'text-emerald-300'
                      : systemTelemetry.habitability.habitabilityPct >= 45
                        ? 'text-sky-300'
                        : 'text-orange-300'
                  }`}
                >
                  {systemTelemetry.habitability.habitabilityPct}%
                </span>
                <span
                  className={`text-[11px] font-sans font-medium ${
                    systemTelemetry.habitability.zoneTone === 'emerald'
                      ? 'text-emerald-300'
                      : systemTelemetry.habitability.zoneTone === 'sky'
                        ? 'text-sky-300'
                        : systemTelemetry.habitability.zoneTone === 'amber'
                          ? 'text-amber-300'
                          : systemTelemetry.habitability.zoneTone === 'purple'
                            ? 'text-purple-300'
                            : 'text-rose-300'
                  }`}
                >
                  {systemTelemetry.habitability.zoneLabel}
                </span>
              </div>
            </div>

            <div className="hidden h-7 w-px bg-slate-800 md:block" />

            {/* Physical & Kopparapu HZ Telemetry */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-300">
              <span>
                <span className="text-slate-400">Rp </span>
                <span className="text-[#FFF4E0]">
                  {systemTelemetry.habitability.planetRadiusEarth} R⊕
                </span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">S </span>
                <span className="text-sky-300">
                  {systemTelemetry.habitability.insolationEarth} S⊕
                </span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">Teq </span>
                <span className="text-amber-300">{systemTelemetry.habitability.eqTempK} K</span>
              </span>
              <span className="text-slate-600">·</span>
              <span>
                <span className="text-slate-400">HZ </span>
                <span className="text-emerald-300">
                  {systemTelemetry.habitability.hzInnerConAu}–{systemTelemetry.habitability.hzOuterConAu} AU
                </span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Synced Light-Curve & Doppler Shift Visualizer + Controls */}
      <div className="mt-3 grid grid-cols-1 items-start gap-4 md:grid-cols-[1.4fr_1fr]">
        <div className="space-y-2.5">
          <div className="rounded-xl border border-slate-800 bg-[#04060D] p-2">
            <canvas
              ref={canvasRef}
              className={compareMode ? 'h-[162px] w-full' : 'h-[135px] w-full'}
            />
          </div>

          {/* Exoplanet Radial-Velocity Doppler Shift Visualizer */}
          <div className="rounded-xl border border-slate-800 bg-[#04060D] p-2">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FFF4E0]">
                <Activity className="h-3.5 w-3.5 text-sky-300" />
                <span>Doppler Shift Visualizer · Reflex Wobble &amp; Line Shift</span>
              </div>
              <div className="flex items-center gap-1 rounded border border-slate-800 bg-[#080B16] p-0.5 font-mono text-[9px]">
                <span className="px-1 text-slate-400">Gain:</span>
                {([1, 100, 1000] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setDopplerWaveGain(g)}
                    className={`rounded px-1.5 py-0.5 transition-colors ${
                      dopplerWaveGain === g
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-[#FFF4E0]'
                    }`}
                  >
                    {g}×
                  </button>
                ))}
              </div>
            </div>
            <canvas ref={dopplerCanvasRef} className="h-[148px] w-full" />
          </div>

          {/* Comparative Multi-Planet Metrics Strip */}
          {compareMode && (
            <div className="overflow-x-auto rounded-lg border border-slate-800/90 bg-[#04060D]">
              <table className="w-full border-collapse text-left font-mono text-[10px] tabular-nums">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="px-2.5 py-1.5 font-sans font-medium">Planet Curve</th>
                    <th className="px-2 py-1.5 text-right">Rp/R★</th>
                    <th className="px-2 py-1.5 text-right">Dip %</th>
                    <th className="px-2 py-1.5 text-right">Teq</th>
                    <th className="px-2 py-1.5 text-right">ESI</th>
                    <th className="px-2.5 py-1.5 text-right">Habit.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {activeSeries.map((s) => (
                    <tr key={s.label} className="text-slate-200">
                      <td className="px-2.5 py-1 font-sans">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className={s.isPrimary ? 'font-semibold text-[#FFF4E0]' : 'text-slate-300'}>
                            {s.label}
                            {s.isPrimary ? ' (Primary)' : ''}
                          </span>
                        </span>
                      </td>
                      <td className="px-2 py-1 text-right text-slate-300">
                        {s.config.planetRadiusRatio.toFixed(3)}
                      </td>
                      <td className="px-2 py-1 text-right text-sky-300">
                        {s.maxDipPct.toFixed(2)}%
                      </td>
                      <td className="px-2 py-1 text-right text-amber-300">
                        {s.habitability.eqTempK} K
                      </td>
                      <td className="px-2 py-1 text-right text-emerald-300">
                        {s.habitability.esi.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-1 text-right text-slate-200">
                        {s.habitability.habitabilityPct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-2.5 text-xs">
          {/* Primary Planet Presets */}
          <div>
            <div className="mb-1 text-[11px] text-slate-400">
              {compareMode ? 'Primary Planet (Live Sliders):' : 'Exoplanet Archetype:'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXOPLANET_PRESETS.map((p) => {
                const active = config.planetLabel === p.config.planetLabel;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => onConfigChange(p.config)}
                    className={`rounded-md border px-2.5 py-0.5 text-[11px] transition-colors ${
                      active
                        ? 'border-orange-400 bg-orange-400/20 text-[#FFF4E0]'
                        : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Overlay Comparison Planet Check-Toggles */}
          {compareMode && (
            <div className="border-t border-slate-800/80 pt-2">
              <div className="mb-1 text-[11px] text-sky-300">
                Overlay Comparison Curves (click to toggle):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXOPLANET_PRESETS.map((p) => {
                  const isPrimary = p.config.planetLabel === config.planetLabel;
                  const isCompared = compareLabels.includes(p.label);
                  return (
                    <button
                      key={`cmp-${p.label}`}
                      type="button"
                      disabled={isPrimary}
                      onClick={() => onToggleCompareLabel(p.label)}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
                        isPrimary
                          ? 'border-slate-700 bg-slate-800/60 text-slate-400 cursor-default'
                          : isCompared
                            ? 'border-sky-400/80 bg-sky-500/18 text-[#FFF4E0]'
                            : 'border-slate-800 bg-[#04060D] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: p.config.planetColor }}
                      />
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-slate-300">Planet Size</span>
            <input
              type="range"
              min={0.04}
              max={0.22}
              step={0.005}
              value={config.planetRadiusRatio}
              onChange={(e) =>
                onConfigChange({ ...config, planetRadiusRatio: Number(e.target.value) })
              }
              className="flex-1 accent-orange-400 cursor-pointer"
            />
            <span className="w-11 text-right font-mono text-[10px] tabular-nums text-slate-400">
              {config.planetRadiusRatio.toFixed(3)}
            </span>
          </label>

          <label className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-slate-300">Orbit Tilt</span>
            <input
              type="range"
              min={0}
              max={0.95}
              step={0.05}
              value={config.inclinationOffset}
              onChange={(e) =>
                onConfigChange({ ...config, inclinationOffset: Number(e.target.value) })
              }
              className="flex-1 accent-purple-400 cursor-pointer"
            />
            <span className="w-11 text-right font-mono text-[10px] tabular-nums text-slate-400">
              {config.inclinationOffset.toFixed(2)}
            </span>
          </label>

          <label className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-slate-300">Orbit Speed</span>
            <input
              type="range"
              min={0.3}
              max={2.2}
              step={0.1}
              value={config.orbitSpeed}
              onChange={(e) =>
                onConfigChange({ ...config, orbitSpeed: Number(e.target.value) })
              }
              className="flex-1 accent-sky-400 cursor-pointer"
            />
            <span className="w-11 text-right font-mono text-[10px] tabular-nums text-slate-400">
              {config.orbitSpeed.toFixed(1)}×
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
