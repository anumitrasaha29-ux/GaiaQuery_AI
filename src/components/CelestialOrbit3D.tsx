import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { StereoEffect } from 'three/examples/jsm/effects/StereoEffect.js';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Gauge,
  Minus,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Rotate3d,
  RotateCcw,
  Satellite,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  bpRpToStarColor,
  enrichStarSpectralClass,
  formatLightYears,
} from '../constants.ts';
import { CELESTIAL_FORMATIONS, type CelestialFormation } from '../data/constellations.ts';
import {
  AGENCY_COLORS,
  SPACE_AGENCIES,
  SPACE_SATELLITES,
  type SpaceAgency,
  type SpaceSatelliteInfo,
} from '../data/satellites.ts';
import { SOLAR_SYSTEM_BODIES, type CelestialBodyInfo } from '../data/solarSystem.ts';
import {
  createGlowSpriteTexture,
  createPlanetTexture,
  createSaturnRingTexture,
} from '../three/proceduralTextures.ts';
import { createProceduralSatelliteMesh } from '../three/satelliteModels.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import {
  estimateStarLuminositySolar,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from '../utils/starSonification.ts';
import { computeTransitFlux } from './ExoplanetTransitChart.tsx';
import type {
  ObservationBand,
  SpectralClass,
  SpectralFilterMode,
  StarRecord,
  TransitConfig,
  VrPerspective,
  XrVisionLayers,
} from '../types.ts';

interface CelestialOrbit3DProps {
  mode: 'universe' | 'transit';
  stars: StarRecord[];
  selectedClasses: SpectralClass[];
  filterMode: SpectralFilterMode;
  observationBand?: ObservationBand;
  spectroShiftZ?: number;
  telescopeRangePc: number;
  onRangeChange: (rangePc: number) => void;
  selectedStar: StarRecord | null;
  onSelectStar: (star: StarRecord | null) => void;
  focusRequest?: { star: StarRecord; seq: number } | null;
  selectedFormation: CelestialFormation | null;
  onSelectFormation: (formation: CelestialFormation | null) => void;
  onPlayConstellation?: (formation: CelestialFormation) => void;
  activeAudioFormationId?: string | null;
  onInspectInGravityWell?: (planetId: string) => void;
  interactiveMode?: boolean;
  hostStar: StarRecord | null;
  transitConfig: TransitConfig;
  transitCompareConfigs?: TransitConfig[];
  transitPlaying: boolean;
  transitPhaseRef: React.MutableRefObject<number>;
  telescopeZoom?: 1 | 2 | 4;
  telescopeBaseFov?: number;
  telescopeMinDistance?: number;
  catalogMaxDistPc?: number;
  telescopeMagCutoff?: number | null;
  forceResizeSeq?: number;
  suppressBottomDock?: boolean;
  vrGalaxyActive?: boolean;
  vrStereoEnabled?: boolean;
  vrIpdMm?: number;
  vrHeadTracking?: boolean;
  vrPerspective?: VrPerspective;
  vrResetSeq?: number;
  xrVisionActive?: boolean;
  xrLayers?: XrVisionLayers;
  xrTransparentBg?: boolean;
  xrSessionRequest?: { mode: 'immersive-vr' | 'immersive-ar'; seq: number } | null;
  onXrStatusChange?: (status: {
    vrSupported: boolean;
    arSupported: boolean;
    activeMode: 'immersive-vr' | 'immersive-ar' | null;
    message: string | null;
  }) => void;
}

interface SimStar {
  record: StarRecord;
  basePos: THREE.Vector3;
  velocityPerKyr: THREE.Vector3;
  radialVelocityKms: number;
  pmRaMasYr: number;
  pmDecMasYr: number;
  pmTotalMasYr: number;
  pmPositionAngleDeg: number;
  eRa: THREE.Vector3;
  eDec: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  highlighted: boolean;
}

type LoreSelection =
  | { kind: 'formation'; formation: CelestialFormation }
  | { kind: 'planet'; planet: CelestialBodyInfo }
  | { kind: 'satellite'; satellite: SpaceSatelliteInfo };

interface TrackedTrailTarget {
  key: string;
  kind: 'planet' | 'satellite' | 'star';
  id: string;
  label: string;
  colorHex: string;
}

type SpaceDockTab = 'orbit' | 'mass' | 'satellites' | 'lore';

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _vecF = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _quatTmp = new THREE.Quaternion();
const _colorTmp = new THREE.Color();
const _colorBlueShift = new THREE.Color('#38BDF8');
const _colorDeepBlue = new THREE.Color('#2563EB');
const _colorRest = new THREE.Color('#FFF4E0');
const _colorRedShift = new THREE.Color('#FB923C');
const _colorDeepRed = new THREE.Color('#EF4444');

const SPEED_OF_LIGHT_KMS = 299792.458;
const SPECTRAL_LINES = [
  { id: 'CaK', label: 'Ca II K', restNm: 393.37, color: '#818CF8' },
  { id: 'Hb', label: 'Hβ', restNm: 486.13, color: '#38BDF8' },
  { id: 'NaD', label: 'Na I D', restNm: 589.29, color: '#FACC15' },
  { id: 'Ha', label: 'Hα', restNm: 656.28, color: '#F87171' },
] as const;

function getStarRadialVelocityKms(star: StarRecord): number {
  if (typeof star.radial_velocity === 'number' && Number.isFinite(star.radial_velocity)) {
    return star.radial_velocity;
  }
  const seed = Number(star.source_id.slice(-4)) || 1337;
  return ((seed % 60) - 30) * 0.4;
}

function getStarProperMotionMetrics(star: StarRecord): {
  pmRa: number;
  pmDec: number;
  pmTotal: number;
  paDeg: number;
  estimated: boolean;
} {
  const seed = Number(star.source_id.slice(-4)) || 1337;
  const hasRa = typeof star.pmra === 'number' && Number.isFinite(star.pmra);
  const hasDec = typeof star.pmdec === 'number' && Number.isFinite(star.pmdec);
  const pmRa = hasRa ? (star.pmra as number) : ((seed % 90) - 45) * 0.8;
  const pmDec = hasDec ? (star.pmdec as number) : (((seed * 7) % 90) - 45) * 0.8;
  const pmTotal = Math.hypot(pmRa, pmDec);
  // Astronomical Position Angle: 0° = North (+Dec), 90° = East (+RA)
  const paDeg = ((Math.atan2(pmRa, pmDec) * 180) / Math.PI + 360) % 360;
  return { pmRa, pmDec, pmTotal, paDeg, estimated: !(hasRa && hasDec) };
}

function formatAngularShiftForMillennia(pmTotalMasYr: number, horizonKyr: number): string {
  // 1 kyr = 1,000 yr -> total shift in arcsec = (mas/yr * 1000 * kyr) / 1000 = pmTotalMasYr * horizonKyr arcsec
  const arcsec = pmTotalMasYr * horizonKyr;
  if (arcsec >= 3600) {
    return `${(arcsec / 3600).toFixed(2)}°`;
  }
  if (arcsec >= 60) {
    return `${(arcsec / 60).toFixed(1)}′`;
  }
  return `${arcsec.toFixed(0)}″`;
}

function paintDopplerSpectrogramCanvas(
  canvas: HTMLCanvasElement,
  starName: string,
  rvKms: number,
  visualGain: number,
  spectroShiftZ = 0
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const zTotal = rvKms / SPEED_OF_LIGHT_KMS + spectroShiftZ;
  const isBlue = Math.abs(spectroShiftZ) > 0.002 ? zTotal < -0.002 : rvKms < -5;
  const isRed = Math.abs(spectroShiftZ) > 0.002 ? zTotal > 0.002 : rvKms > 5;

  // Dark obsidian plate frame
  ctx.fillStyle = '#070A14';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = isBlue ? '#38BDF8' : isRed ? '#FB7185' : '#94A3B8';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Header strip
  ctx.fillStyle = '#FFF4E0';
  ctx.font = 'bold 20px monospace';
  const dirLabel = isBlue
    ? 'SPECTROSHIFT BLUESHIFT'
    : isRed
      ? 'SPECTROSHIFT REDSHIFT'
      : 'REST FRAME';
  const headerMetrics =
    Math.abs(spectroShiftZ) > 0.002
      ? `z = ${zTotal >= 0 ? '+' : ''}${zTotal.toFixed(3)}`
      : `Vr ${rvKms >= 0 ? '+' : ''}${rvKms.toFixed(1)} km/s`;
  ctx.fillText(`${starName} · ${headerMetrics}`, 16, 28);

  ctx.fillStyle = isBlue ? '#38BDF8' : isRed ? '#FB7185' : '#CBD5E1';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(dirLabel, 16, 52);

  // Visible continuum band (380 nm - 720 nm)
  const barX = 16;
  const barY = 66;
  const barW = w - 32;
  const barH = 68;
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  grad.addColorStop(0.0, '#3B0764');
  grad.addColorStop(0.14, '#4F46E5');
  grad.addColorStop(0.32, '#0284C7');
  grad.addColorStop(0.5, '#16A34A');
  grad.addColorStop(0.68, '#EAB308');
  grad.addColorStop(0.84, '#EA580C');
  grad.addColorStop(1.0, '#991B1B');
  ctx.fillStyle = grad;
  ctx.fillRect(barX, barY, barW, barH);

  const minNm = 370;
  const maxNm = Math.abs(spectroShiftZ) > 0.002 ? 960 : 710;
  const nmToX = (nm: number) =>
    barX + Math.max(0.02, Math.min(0.98, (nm - minNm) / (maxNm - minNm))) * barW;

  for (const line of SPECTRAL_LINES) {
    const rx = nmToX(line.restNm);
    const shiftedNm =
      Math.abs(spectroShiftZ) > 0.002
        ? line.restNm * (1 + zTotal)
        : line.restNm * (1 + zTotal * visualGain);
    const sx = nmToX(shiftedNm);

    // Rest marker (white dashed)
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255,244,224,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(rx, barY - 4);
    ctx.lineTo(rx, barY + barH + 4);
    ctx.stroke();
    ctx.restore();

    // Shifted absorption trough (dark band + edge highlight)
    ctx.fillStyle = '#04040A';
    ctx.fillRect(sx - 3, barY, 6, barH);
    ctx.strokeStyle = isBlue ? '#7DD3FC' : isRed ? '#FDA4AF' : '#FFF4E0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx - 3, barY, 6, barH);

    // Label below bar
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '14px monospace';
    ctx.fillText(line.label, Math.max(barX, Math.min(w - 64, sx - 16)), barY + barH + 18);
  }
}

function getPlanetTextureType(planetLabel: string): string {
  const lower = planetLabel.toLowerCase();
  if (lower.includes('kepler-186f') || lower.includes('earth-like')) return 'earth';
  if (lower.includes('trappist') || lower.includes('neptune')) return 'neptune';
  if (lower.includes('ringed') || lower.includes('saturn')) return 'saturn';
  if (lower.includes('super-earth') || lower.includes('mars')) return 'mars';
  if (lower.includes('mercury')) return 'mercury';
  return 'jupiter';
}

function raDecToSceneVector(raDeg: number, decDeg: number, radius: number): THREE.Vector3 {
  const raRad = THREE.MathUtils.degToRad(raDeg);
  const decRad = THREE.MathUtils.degToRad(decDeg);
  const cosDec = Math.cos(decRad);
  return new THREE.Vector3(
    radius * cosDec * Math.cos(raRad),
    radius * Math.sin(decRad),
    radius * cosDec * Math.sin(raRad)
  );
}

function buildSimulationStars(
  stars: StarRecord[],
  selectedClasses: SpectralClass[],
  filterMode: SpectralFilterMode,
  catalogMaxDistPc?: number
): { simStars: SimStar[]; maxDistPc: number } {
  const valid = stars.filter(
    (s) =>
      Number.isFinite(s.ra) &&
      Number.isFinite(s.dec) &&
      (s.distance_pc === null || s.distance_pc > 0)
  );

  let maxDistPc = catalogMaxDistPc && catalogMaxDistPc > 60 ? catalogMaxDistPc : 60;
  for (const s of valid) {
    const d = s.distance_pc ?? 50;
    if (d > maxDistPc && d < 5000) maxDistPc = d;
  }

  const distToScene = (pc: number) => {
    const clamped = Math.max(2, Math.min(pc, 4000));
    return 19 + (Math.log10(clamped + 1) / Math.log10(maxDistPc + 10)) * 54;
  };

  const hasHighlight = selectedClasses.length > 0 && filterMode === 'highlight';
  const simStars: SimStar[] = [];

  for (const s of valid) {
    const cls = enrichStarSpectralClass(s);
    const isMatch = selectedClasses.length === 0 || selectedClasses.includes(cls);
    if (filterMode === 'isolate' && !isMatch) continue;

    const raRad = THREE.MathUtils.degToRad(s.ra);
    const decRad = THREE.MathUtils.degToRad(s.dec);
    const dPc = s.distance_pc ?? 50;
    const r = distToScene(dPc);

    const cosDec = Math.cos(decRad);
    const x = r * cosDec * Math.cos(raRad);
    const y = r * Math.sin(decRad);
    const z = r * cosDec * Math.sin(raRad);

    const eRaX = -Math.sin(raRad);
    const eRaZ = Math.cos(raRad);
    const eDecX = -Math.sin(decRad) * Math.cos(raRad);
    const eDecY = Math.cos(decRad);
    const eDecZ = -Math.sin(decRad) * Math.sin(raRad);

    const { pmRa, pmDec, pmTotal, paDeg } = getStarProperMotionMetrics(s);
    const rv = getStarRadialVelocityKms(s);

    const tangScale = 0.0018;
    const vx = (pmRa * eRaX + pmDec * eDecX) * tangScale + (x / r) * rv * 0.0012;
    const vy = pmDec * eDecY * tangScale + (y / r) * rv * 0.0012;
    const vz = (pmRa * eRaZ + pmDec * eDecZ) * tangScale + (z / r) * rv * 0.0012;

    const gMag = s.phot_g_mean_mag ?? 11;
    const baseScale = THREE.MathUtils.clamp(1.15 - (gMag - 2) * 0.055, 0.26, 1.25);
    const starColor = new THREE.Color(bpRpToStarColor(s.bp_rp));
    if (hasHighlight && !isMatch) {
      starColor.multiplyScalar(0.18);
    }

    simStars.push({
      record: s,
      basePos: new THREE.Vector3(x, y, z),
      velocityPerKyr: new THREE.Vector3(vx, vy, vz),
      radialVelocityKms: rv,
      pmRaMasYr: pmRa,
      pmDecMasYr: pmDec,
      pmTotalMasYr: pmTotal,
      pmPositionAngleDeg: paDeg,
      eRa: new THREE.Vector3(eRaX, 0, eRaZ),
      eDec: new THREE.Vector3(eDecX, eDecY, eDecZ),
      scale: hasHighlight && isMatch && selectedClasses.length > 0 ? baseScale * 1.45 : baseScale,
      color: starColor,
      highlighted: isMatch,
    });
  }

  return { simStars, maxDistPc };
}

export function CelestialOrbit3D({
  mode,
  stars,
  selectedClasses,
  filterMode,
  observationBand = 'natural',
  spectroShiftZ = 0,
  telescopeRangePc,
  onRangeChange,
  selectedStar,
  onSelectStar,
  focusRequest,
  selectedFormation,
  onSelectFormation,
  onPlayConstellation,
  activeAudioFormationId = null,
  onInspectInGravityWell,
  interactiveMode = true,
  hostStar,
  transitConfig,
  transitCompareConfigs = [],
  transitPlaying,
  transitPhaseRef,
  telescopeZoom = 1,
  telescopeBaseFov = 52,
  telescopeMinDistance = 2.5,
  catalogMaxDistPc,
  telescopeMagCutoff = null,
  forceResizeSeq = 0,
  suppressBottomDock = false,
  vrGalaxyActive = false,
  vrStereoEnabled = false,
  vrIpdMm = 64,
  vrHeadTracking = false,
  vrPerspective = 'orbit',
  vrResetSeq = 0,
  xrVisionActive = false,
  xrLayers = {
    velocityField: true,
    spatialGrid: true,
    dopplerAura: true,
    helicalRibbons: true,
  },
  xrTransparentBg = false,
  xrSessionRequest = null,
  onXrStatusChange,
}: CelestialOrbit3DProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [epochKyr, setEpochKyr] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [timeSpeed, setTimeSpeed] = useState(1);
  const [showTrajectories, setShowTrajectories] = useState(true);
  const [particleTrailsOn, setParticleTrailsOn] = useState(true);
  const [trackedTrails, setTrackedTrails] = useState<TrackedTrailTarget[]>([
    { key: 'planet:earth', kind: 'planet', id: 'earth', label: 'Earth', colorHex: '#38BDF8' },
  ]);
  const [sunMassMult, setSunMassMult] = useState(1.0);
  const [planetMassMults, setPlanetMassMults] = useState<Record<string, number>>({});
  const [massSliderBodyId, setMassSliderBodyId] = useState<string>('earth');
  const [showSatellites, setShowSatellites] = useState(true);
  const [satelliteAgencyFilter, setSatelliteAgencyFilter] = useState<SpaceAgency | 'ALL'>('ALL');
  const [satelliteSearch, setSatelliteSearch] = useState('');
  const [selectedSatellite, setSelectedSatellite] = useState<SpaceSatelliteInfo | null>(null);
  const [hoveredSatellite, setHoveredSatellite] = useState<SpaceSatelliteInfo | null>(null);
  const [showPmArrows, setShowPmArrows] = useState(true);
  const [pmHorizonKyr, setPmHorizonKyr] = useState<25 | 100 | 250 | 500>(100);
  const [dockTab, setDockTab] = useState<SpaceDockTab>('orbit');
  const [autoRotate360, setAutoRotate360] = useState(false);
  const [cursor360, setCursor360] = useState(true);
  const [dopplerMode, setDopplerMode] = useState(false);
  const [dopplerVisualGain, setDopplerVisualGain] = useState<1 | 250 | 1000>(250);
  const [dockOpen, setDockOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredStar, setHoveredStar] = useState<StarRecord | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [selectedPlanet, setSelectedPlanet] = useState<CelestialBodyInfo | null>(null);

  const modeRef = useRef<'universe' | 'transit'>(mode);
  const modeTransitionRef = useRef<'to_transit' | 'to_universe' | null>(null);
  const epochRef = useRef(0);
  const playingRef = useRef(true);
  const speedRef = useRef(1);
  const showTrajRef = useRef(true);
  const showPmArrowsRef = useRef(true);
  const pmHorizonKyrRef = useRef<25 | 100 | 250 | 500>(100);
  const hoveredStarRef = useRef<StarRecord | null>(null);
  const particleTrailsOnRef = useRef(true);
  const trackedTrailsRef = useRef<TrackedTrailTarget[]>(trackedTrails);
  const clearParticleTrailsRef = useRef<(() => void) | null>(null);
  const sunMassMultRef = useRef(1.0);
  const planetMassMultsRef = useRef<Record<string, number>>({});
  const showSatellitesRef = useRef(true);
  const satelliteAgencyFilterRef = useRef<SpaceAgency | 'ALL'>('ALL');
  const satelliteFlyIdRef = useRef<string | null>(null);
  const planetFlyIdRef = useRef<string | null>(null);
  const autoRotate360Ref = useRef(false);
  const cursor360Ref = useRef(true);
  const dopplerModeRef = useRef(false);
  const dopplerGainRef = useRef<1 | 250 | 1000>(250);
  const rangePcRef = useRef(telescopeRangePc);
  const onSelectStarRef = useRef(onSelectStar);
  const selectedStarRef = useRef(selectedStar);
  const onSelectFormationRef = useRef(onSelectFormation);

  const hostStarRef = useRef<StarRecord | null>(hostStar);
  const transitConfigRef = useRef<TransitConfig>(transitConfig);
  const transitCompareConfigsRef = useRef<TransitConfig[]>(transitCompareConfigs);
  const transitPlayingRef = useRef(transitPlaying);
  const telescopeZoomRef = useRef<1 | 2 | 4>(telescopeZoom);
  const telescopeBaseFovRef = useRef<number>(telescopeBaseFov);
  const telescopeMinDistanceRef = useRef<number>(telescopeMinDistance);
  const telescopeMagCutoffRef = useRef<number | null>(telescopeMagCutoff);
  const observationBandRef = useRef<ObservationBand>(observationBand);
  const spectroShiftZRef = useRef<number>(spectroShiftZ);
  const vrGalaxyActiveRef = useRef<boolean>(vrGalaxyActive);
  const vrStereoEnabledRef = useRef<boolean>(vrStereoEnabled);
  const vrIpdMmRef = useRef<number>(vrIpdMm);
  const vrHeadTrackingRef = useRef<boolean>(vrHeadTracking);
  const vrPerspectiveRef = useRef<VrPerspective>(vrPerspective);
  const xrVisionActiveRef = useRef<boolean>(xrVisionActive);
  const xrLayersRef = useRef<XrVisionLayers>(xrLayers);
  const xrTransparentBgRef = useRef<boolean>(xrTransparentBg);
  const onXrStatusChangeRef = useRef(onXrStatusChange);

  const gyroDeltaYawRef = useRef<number>(0);
  const gyroDeltaPitchRef = useRef<number>(0);
  const clearStereoRef = useRef<(() => void) | null>(null);
  const applyVrPerspectiveRef = useRef<((p: VrPerspective) => void) | null>(null);
  const applyXrBackdropRef = useRef<(() => void) | null>(null);
  const launchXrRef = useRef<((m: 'immersive-vr' | 'immersive-ar') => void) | null>(null);

  const forceResizeRef = useRef<(() => void) | null>(null);
  const zoomControlRef = useRef<((factor: number | 'reset') => void) | null>(null);
  const pinpointElRef = useRef<HTMLDivElement | null>(null);
  const pinpointNameRef = useRef<HTMLSpanElement | null>(null);
  const pinpointMetaRef = useRef<HTMLSpanElement | null>(null);
  const dopplerVizCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const registerTrailTarget = (target: TrackedTrailTarget) => {
    setTrackedTrails((prev) => {
      const existing = prev.filter((t) => t.key !== target.key);
      const next = [target, ...existing].slice(0, 6);
      return next;
    });
  };

  useEffect(() => {
    particleTrailsOnRef.current = particleTrailsOn;
  }, [particleTrailsOn]);

  useEffect(() => {
    trackedTrailsRef.current = trackedTrails;
  }, [trackedTrails]);

  useEffect(() => {
    sunMassMultRef.current = sunMassMult;
  }, [sunMassMult]);

  useEffect(() => {
    planetMassMultsRef.current = planetMassMults;
  }, [planetMassMults]);

  useEffect(() => {
    showSatellitesRef.current = showSatellites;
  }, [showSatellites]);

  useEffect(() => {
    satelliteAgencyFilterRef.current = satelliteAgencyFilter;
  }, [satelliteAgencyFilter]);

  useEffect(() => {
    transitCompareConfigsRef.current = transitCompareConfigs;
  }, [transitCompareConfigs]);

  useEffect(() => {
    if (selectedStar) {
      const id = resolveStarIdentity(selectedStar);
      registerTrailTarget({
        key: `star:${selectedStar.source_id}`,
        kind: 'star',
        id: selectedStar.source_id,
        label: id.properName,
        colorHex: bpRpToStarColor(selectedStar.bp_rp),
      });
    }
  }, [selectedStar]);

  useEffect(() => {
    if (selectedPlanet) {
      setMassSliderBodyId(selectedPlanet.id === 'sun' ? 'earth' : selectedPlanet.id);
      if (selectedPlanet.id !== 'sun') {
        registerTrailTarget({
          key: `planet:${selectedPlanet.id}`,
          kind: 'planet',
          id: selectedPlanet.id,
          label: selectedPlanet.name,
          colorHex: selectedPlanet.colorHex,
        });
      }
    }
  }, [selectedPlanet]);

  useEffect(() => {
    if (selectedSatellite) {
      registerTrailTarget({
        key: `satellite:${selectedSatellite.id}`,
        kind: 'satellite',
        id: selectedSatellite.id,
        label: selectedSatellite.name,
        colorHex: selectedSatellite.colorHex,
      });
    }
  }, [selectedSatellite]);

  useEffect(() => {
    showPmArrowsRef.current = showPmArrows;
  }, [showPmArrows]);

  useEffect(() => {
    pmHorizonKyrRef.current = pmHorizonKyr;
  }, [pmHorizonKyr]);

  useEffect(() => {
    if (modeRef.current !== mode) {
      modeRef.current = mode;
      modeTransitionRef.current = mode === 'transit' ? 'to_transit' : 'to_universe';
      hoveredStarRef.current = null;
      setHoveredStar(null);
      setHoveredLabel(null);
      setHoveredSatellite(null);
      if (mode === 'transit') {
        satelliteFlyIdRef.current = null;
        planetFlyIdRef.current = null;
        formationFlyRef.current = null;
        setSelectedPlanet(null);
        setSelectedSatellite(null);
      }
    }
  }, [mode]);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    speedRef.current = timeSpeed;
  }, [timeSpeed]);

  useEffect(() => {
    showTrajRef.current = showTrajectories;
    rebuildDataRef.current?.();
  }, [showTrajectories]);

  useEffect(() => {
    autoRotate360Ref.current = autoRotate360;
  }, [autoRotate360]);

  useEffect(() => {
    cursor360Ref.current = cursor360;
  }, [cursor360]);

  useEffect(() => {
    dopplerModeRef.current = dopplerMode;
    rebuildDataRef.current?.();
  }, [dopplerMode]);

  useEffect(() => {
    dopplerGainRef.current = dopplerVisualGain;
  }, [dopplerVisualGain]);

  useEffect(() => {
    spectroShiftZRef.current = spectroShiftZ;
    rebuildDataRef.current?.();
  }, [spectroShiftZ]);

  useEffect(() => {
    const active = interactiveMode && mode === 'universe' && (dopplerMode || Math.abs(spectroShiftZ) > 0.004);
    if (!active) return;
    const canvas = dopplerVizCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const target = selectedStar ?? hostStar ?? stars[0] ?? null;
    if (!target) return;

    const rv = getStarRadialVelocityKms(target);
    const hasCosmoShift = Math.abs(spectroShiftZ) > 0.004;
    const z = rv / SPEED_OF_LIGHT_KMS + spectroShiftZ;
    const isBlue = hasCosmoShift ? z < -0.004 : rv < -4;
    const isRed = hasCosmoShift ? z > 0.004 : rv > 4;
    const accent = isBlue ? '#38BDF8' : isRed ? '#FB7185' : '#FDE047';
    const starHex = bpRpToStarColor(target.bp_rp);
    const visualShift = hasCosmoShift
      ? THREE.MathUtils.clamp(z * 1.45, -0.58, 0.78)
      : THREE.MathUtils.clamp((rv / 55) * Math.log10(dopplerVisualGain + 1) * 0.32, -0.56, 0.68);

    const w = 300;
    const h = 76;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    let rafId = 0;
    const drawWave = (nowMs: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Background subtle grid line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(28, 25);
      ctx.lineTo(w - 28, 25);
      ctx.stroke();
      ctx.setLineDash([]);

      // Propagating concentric Doppler wavefronts from Star toward Earth Observer
      const emitterX = 30 + Math.sin(nowMs * 0.0022) * (isBlue || isRed ? 2.5 : 0.6);
      const emitterY = 25;
      const obsX = w - 24;
      const obsY = 25;
      const ringCount = 6;
      const drift = -visualShift * 18;
      for (let i = 0; i < ringCount; i++) {
        const frac = (nowMs * 0.0005 + i / ringCount) % 1;
        const r = 8 + frac * 116;
        const cx = emitterX + frac * drift;
        ctx.strokeStyle = accent;
        ctx.globalAlpha = Math.max(0.1, (1 - frac) * 0.65);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(cx, emitterY, r, -0.62, 0.62);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Star Emitter & Earth Observer
      ctx.fillStyle = starHex;
      ctx.beginPath();
      ctx.arc(emitterX, emitterY, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(obsX, obsY, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#94A3B8';
      ctx.font = '8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('Obs', obsX, obsY + 12);

      // Transverse propagating EM waveform showing wavelength stretch/compression
      const lambdaPx = Math.max(8, 22 * (1 + visualShift));
      ctx.beginPath();
      for (let x = 10; x <= w - 10; x += 2) {
        const y = 57 + Math.sin(((x - nowMs * 0.075) / lambdaPx) * Math.PI * 2) * 7.5;
        if (x === 10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Ratio tag
      const lamRatio = Math.max(0.25, 1 + z);
      ctx.textAlign = 'left';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '9px monospace';
      ctx.fillText(`λ/λ₀=${lamRatio.toFixed(4)}`, 8, 12);
      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.fillText(
        isBlue ? 'COMPRESSED (f > f₀)' : isRed ? 'STRETCHED (f < f₀)' : 'REST WAVELENGTH',
        w - 8,
        12
      );
      ctx.textAlign = 'left';

      rafId = requestAnimationFrame(drawWave);
    };

    rafId = requestAnimationFrame(drawWave);
    return () => cancelAnimationFrame(rafId);
  }, [dopplerMode, dopplerVisualGain, hostStar, interactiveMode, mode, selectedStar, spectroShiftZ, stars]);

  useEffect(() => {
    rangePcRef.current = telescopeRangePc;
  }, [telescopeRangePc]);

  useEffect(() => {
    onSelectStarRef.current = onSelectStar;
  }, [onSelectStar]);

  useEffect(() => {
    selectedStarRef.current = selectedStar;
    rebuildDataRef.current?.();
  }, [selectedStar]);

  useEffect(() => {
    onSelectFormationRef.current = onSelectFormation;
  }, [onSelectFormation]);

  useEffect(() => {
    hostStarRef.current = hostStar;
  }, [hostStar]);

  useEffect(() => {
    transitConfigRef.current = transitConfig;
  }, [transitConfig]);

  useEffect(() => {
    transitPlayingRef.current = transitPlaying;
  }, [transitPlaying]);

  useEffect(() => {
    telescopeZoomRef.current = telescopeZoom;
  }, [telescopeZoom]);

  useEffect(() => {
    telescopeBaseFovRef.current = telescopeBaseFov;
  }, [telescopeBaseFov]);

  useEffect(() => {
    telescopeMinDistanceRef.current = telescopeMinDistance;
  }, [telescopeMinDistance]);

  useEffect(() => {
    telescopeMagCutoffRef.current = telescopeMagCutoff;
    rebuildDataRef.current?.();
  }, [telescopeMagCutoff]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => forceResizeRef.current?.());
    return () => cancelAnimationFrame(raf);
  }, [forceResizeSeq]);

  useEffect(() => {
    vrGalaxyActiveRef.current = vrGalaxyActive;
    if (vrGalaxyActive) {
      applyVrPerspectiveRef.current?.(vrPerspectiveRef.current);
    } else {
      clearStereoRef.current?.();
    }
  }, [vrGalaxyActive]);

  useEffect(() => {
    vrStereoEnabledRef.current = vrStereoEnabled;
    if (!vrStereoEnabled) {
      clearStereoRef.current?.();
    }
  }, [vrStereoEnabled]);

  useEffect(() => {
    vrIpdMmRef.current = vrIpdMm;
  }, [vrIpdMm]);

  useEffect(() => {
    vrHeadTrackingRef.current = vrHeadTracking;
  }, [vrHeadTracking]);

  useEffect(() => {
    vrPerspectiveRef.current = vrPerspective;
    if (vrGalaxyActiveRef.current) {
      applyVrPerspectiveRef.current?.(vrPerspective);
    }
  }, [vrPerspective]);

  useEffect(() => {
    if (vrResetSeq > 0 && vrGalaxyActiveRef.current) {
      applyVrPerspectiveRef.current?.(vrPerspectiveRef.current);
    }
  }, [vrResetSeq]);

  useEffect(() => {
    onXrStatusChangeRef.current = onXrStatusChange;
  }, [onXrStatusChange]);

  useEffect(() => {
    xrVisionActiveRef.current = xrVisionActive;
    xrLayersRef.current = xrLayers;
    xrTransparentBgRef.current = xrTransparentBg;
    applyXrBackdropRef.current?.();
    rebuildDataRef.current?.();
  }, [xrVisionActive, xrLayers, xrTransparentBg]);

  useEffect(() => {
    if (xrSessionRequest) {
      launchXrRef.current?.(xrSessionRequest.mode);
    }
  }, [xrSessionRequest]);

  // DeviceOrientation gyroscope head-tracking for mobile VR headsets (Cardboard / JioDive / GearVR)
  useEffect(() => {
    if (!vrHeadTracking || !vrGalaxyActive || typeof window === 'undefined') {
      gyroDeltaYawRef.current = 0;
      gyroDeltaPitchRef.current = 0;
      return;
    }

    let lastAlpha: number | null = null;
    let lastBeta: number | null = null;

    const shortestAngleDeg = (prev: number, next: number) => {
      let diff = ((next - prev + 540) % 360) - 180;
      if (diff < -180) diff += 360;
      return diff;
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      if (e.alpha === null || e.beta === null) return;
      if (lastAlpha !== null && lastBeta !== null) {
        const dA = shortestAngleDeg(lastAlpha, e.alpha);
        const dB = shortestAngleDeg(lastBeta, e.beta);
        if (Math.abs(dA) < 45 && Math.abs(dB) < 45) {
          gyroDeltaYawRef.current += THREE.MathUtils.degToRad(dA);
          gyroDeltaPitchRef.current += THREE.MathUtils.degToRad(dB);
        }
      }
      lastAlpha = e.alpha;
      lastBeta = e.beta;
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
      gyroDeltaYawRef.current = 0;
      gyroDeltaPitchRef.current = 0;
    };
  }, [vrHeadTracking, vrGalaxyActive]);

  const { simStars, maxDistPc } = useMemo(
    () => buildSimulationStars(stars, selectedClasses, filterMode, catalogMaxDistPc),
    [stars, selectedClasses, filterMode, catalogMaxDistPc]
  );
  const simStarsRef = useRef<SimStar[]>(simStars);
  const maxDistPcRef = useRef(maxDistPc);
  useEffect(() => {
    simStarsRef.current = simStars;
    maxDistPcRef.current = maxDistPc;
  }, [simStars, maxDistPc]);

  const focusTriggerRef = useRef<{ star: StarRecord; seq: number } | null>(null);
  useEffect(() => {
    if (focusRequest) {
      focusTriggerRef.current = focusRequest;
    }
  }, [focusRequest]);

  const formationFlyRef = useRef<THREE.Vector3 | null>(null);
  useEffect(() => {
    if (selectedFormation) {
      setSelectedPlanet(null);
      setSelectedSatellite(null);
      const pos = raDecToSceneVector(selectedFormation.raDeg, selectedFormation.decDeg, 46);
      formationFlyRef.current = pos;
    }
  }, [selectedFormation]);

  const rebuildDataRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    observationBandRef.current = observationBand;
    rebuildDataRef.current?.();
  }, [observationBand]);

  useEffect(() => {
    rebuildDataRef.current?.();
  }, [simStars, telescopeRangePc]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 540);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Reloading viewport…');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04040A');
    scene.fog = new THREE.FogExp2('#04040A', 0.00075);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const initFov =
      (telescopeBaseFovRef.current || 52) / Math.max(1, telescopeZoomRef.current || 1);
    const camera = new THREE.PerspectiveCamera(
      initFov,
      (container.clientWidth || 800) / (container.clientHeight || 540),
      0.15,
      1400
    );

    const _introViewDir = new THREE.Vector3(0, 0.36, 0.933).normalize();
    const computeSphereAndSunRadii = () => {
      const fovDeg = THREE.MathUtils.clamp(
        (telescopeBaseFovRef.current || 52) / Math.max(1, telescopeZoomRef.current || 1),
        12,
        75
      );
      const aspect = Math.max(0.5, camera.aspect || 1.35);
      const halfV = THREE.MathUtils.degToRad(fovDeg * 0.5);
      const halfH = Math.atan(Math.tan(halfV) * aspect);
      const limitingTan = Math.max(0.14, Math.min(Math.tan(halfV), Math.tan(halfH)));

      // Stage 1: Frame full celestial sphere (R = 76) centered at (0, 0, 0)
      const sphereRadius = THREE.MathUtils.clamp((76 / limitingTan) * 1.08, 138, 290);
      // Stage 2: Fly inward to center Sun at (0, 0, 0) with surrounding star cluster
      const sunClusterRadius = THREE.MathUtils.clamp((36 / limitingTan) * 1.02, 74, 152);
      return { sphereRadius, sunClusterRadius };
    };

    const { sphereRadius: initialSphereRadius } = computeSphereAndSunRadii();
    camera.position.copy(_introViewDir).multiplyScalar(initialSphereRadius);

    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enableZoom = true;
    controls.rotateSpeed = isCoarsePointer ? 1.65 : 1.0;
    controls.zoomSpeed = isCoarsePointer ? 1.15 : 0.9;
    controls.enablePan = true;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.minDistance = 2.5;
    controls.maxDistance = 320;
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = Math.PI - 0.06;
    controls.autoRotateSpeed = 2.6;
    controls.target.set(0, 0, 0);

    let activeFocusStarId: string | null = null;
    let isUserDragging = false;
    let zoomTargetRadius: number | null = null;
    let presetFlyPos: THREE.Vector3 | null = null;
    let introSeqPhase: 'hold_sphere' | 'glide_sun' | null =
      modeRef.current === 'universe' && !selectedStarRef.current ? 'hold_sphere' : null;
    let introSeqElapsed = 0;
    let lastWheelAt = 0;
    let lastZoomInteractionAt = 0;
    let lastOrbitEndAt = 0;

    const beginSphereToSunSequence = (snapImmediate = false) => {
      activeFocusStarId = null;
      formationFlyRef.current = null;
      satelliteFlyIdRef.current = null;
      planetFlyIdRef.current = null;
      modeTransitionRef.current = null;
      zoomTargetRadius = null;
      presetFlyPos = null;
      if (snapImmediate) {
        const { sphereRadius } = computeSphereAndSunRadii();
        controls.target.set(0, 0, 0);
        camera.position.copy(_introViewDir).multiplyScalar(sphereRadius);
      }
      introSeqPhase = 'hold_sphere';
      introSeqElapsed = 0;
    };

    let cursorNormX = 0;
    let cursorNormY = 0;
    let cursorSteerActive = false;
    let prevSteerClientX: number | null = null;
    let prevSteerClientY: number | null = null;
    let cursorDeltaYaw = 0;
    let cursorDeltaPitch = 0;
    let yawRateRadSec = 0;
    let pitchRateRadSec = 0;

    const steerHost = viewportRef.current ?? container;
    const onSteerPointerMove = (e: PointerEvent) => {
      // Never inject cursor steering on touch (avoids fighting pinch-zoom/drag) or during wheel zoom cooldown
      if (e.pointerType === 'touch' || performance.now() - lastWheelAt < 340) {
        cursorSteerActive = false;
        cursorDeltaYaw = 0;
        cursorDeltaPitch = 0;
        prevSteerClientX = null;
        prevSteerClientY = null;
        return;
      }
      if (!cursor360Ref.current || isUserDragging) {
        cursorSteerActive = false;
        cursorDeltaYaw = 0;
        cursorDeltaPitch = 0;
        prevSteerClientX = e.clientX;
        prevSteerClientY = e.clientY;
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, input, a, select, [role="tab"], [data-ui-dock]')) {
        cursorSteerActive = false;
        prevSteerClientX = null;
        prevSteerClientY = null;
        return;
      }
      const rect = steerHost.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      cursorNormX = THREE.MathUtils.clamp(nx, -1, 1);
      cursorNormY = THREE.MathUtils.clamp(ny, -1, 1);
      cursorSteerActive = true;

      if (prevSteerClientX !== null && prevSteerClientY !== null) {
        const dx = (e.clientX - prevSteerClientX) / rect.width;
        const dy = (e.clientY - prevSteerClientY) / rect.height;
        if (Math.abs(dx) < 0.28 && Math.abs(dy) < 0.28) {
          cursorDeltaYaw += dx * 1.35;
          cursorDeltaPitch += dy * (1.35 * 0.62);
        }
      }
      prevSteerClientX = e.clientX;
      prevSteerClientY = e.clientY;
    };
    const onSteerPointerLeave = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      cursorSteerActive = false;
      cursorNormX = 0;
      cursorNormY = 0;
      prevSteerClientX = null;
      prevSteerClientY = null;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };
    const onSteerPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        cursorSteerActive = false;
        lastZoomInteractionAt = performance.now();
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, input, a, select, [role="tab"], [data-ui-dock]')) {
        return;
      }
      prevSteerClientX = e.clientX;
      prevSteerClientY = e.clientY;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };
    const onWindowPointerEnd = () => {
      if (isUserDragging) {
        isUserDragging = false;
        lastOrbitEndAt = performance.now();
      }
    };
    const onCanvasWheel = () => {
      const now = performance.now();
      lastWheelAt = now;
      lastZoomInteractionAt = now;
      // Immediately cancel any active camera fly-to so wheel/trackpad zoom never fights or snaps back
      introSeqPhase = null;
      activeFocusStarId = null;
      formationFlyRef.current = null;
      satelliteFlyIdRef.current = null;
      planetFlyIdRef.current = null;
      modeTransitionRef.current = null;
      zoomTargetRadius = null;
      presetFlyPos = null;
      cursorSteerActive = false;
      prevSteerClientX = null;
      prevSteerClientY = null;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };

    steerHost.addEventListener('pointerdown', onSteerPointerDown, { passive: true });
    steerHost.addEventListener('pointermove', onSteerPointerMove, { passive: true });
    steerHost.addEventListener('pointerleave', onSteerPointerLeave, { passive: true });
    renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: true });
    window.addEventListener('pointerup', onWindowPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onWindowPointerEnd, { passive: true });

    controls.addEventListener('start', () => {
      isUserDragging = true;
      introSeqPhase = null;
      activeFocusStarId = null;
      formationFlyRef.current = null;
      satelliteFlyIdRef.current = null;
      planetFlyIdRef.current = null;
      modeTransitionRef.current = null;
      zoomTargetRadius = null;
      presetFlyPos = null;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    });
    controls.addEventListener('end', () => {
      isUserDragging = false;
      lastOrbitEndAt = performance.now();
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
    });

    zoomControlRef.current = (factor: number | 'reset') => {
      activeFocusStarId = null;
      formationFlyRef.current = null;
      satelliteFlyIdRef.current = null;
      planetFlyIdRef.current = null;
      modeTransitionRef.current = null;
      lastZoomInteractionAt = performance.now();
      cursorSteerActive = false;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;

      // Flush any residual OrbitControls wheel/drag inertia so button zoom stays rock-steady
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;

      if (factor === 'reset') {
        if (modeRef.current === 'transit') {
          introSeqPhase = null;
          zoomTargetRadius = null;
          controls.target.set(0, 0, 0);
          presetFlyPos = new THREE.Vector3(0, 3.2, 26);
        } else {
          beginSphereToSunSequence(false);
        }
        return;
      }

      introSeqPhase = null;
      presetFlyPos = null;
      const minDist = Math.max(2.5, telescopeMinDistanceRef.current || 2.5);
      const liveDist = camera.position.distanceTo(controls.target);
      const currentDist = zoomTargetRadius ?? Math.max(minDist, liveDist);
      zoomTargetRadius = THREE.MathUtils.clamp(currentDist * factor, minDist, 295);
    };

    const hemiLight = new THREE.HemisphereLight('#A855F7', '#090714', 0.85);
    scene.add(hemiLight);
    const sunLight = new THREE.PointLight('#FFF4E0', 5.5, 160, 1.1);
    scene.add(sunLight);
    const rimLight = new THREE.DirectionalLight('#38BDF8', 0.9);
    rimLight.position.set(-34, 42, -26);
    scene.add(rimLight);

    // Enable WebXR + Stereoscopic Dual-Eye renderer for any VR/XR headset & Cardboard visor
    renderer.xr.enabled = true;
    const stereoEffect = new StereoEffect(renderer);
    stereoEffect.setEyeSeparation((vrIpdMmRef.current ?? 64) * 0.0018);

    let vrSupported = false;
    let arSupported = false;
    let currentXrSession: XRSession | null = null;
    type NavigatorWithXr = Navigator & {
      xr?: {
        isSessionSupported: (mode: string) => Promise<boolean>;
        requestSession: (mode: string, init?: { optionalFeatures?: string[] }) => Promise<XRSession>;
      };
    };
    const navXr = (typeof navigator !== 'undefined' ? (navigator as NavigatorWithXr).xr : undefined);
    if (navXr) {
      void Promise.all([
        navXr.isSessionSupported('immersive-vr').catch(() => false),
        navXr.isSessionSupported('immersive-ar').catch(() => false),
      ]).then(([vrOk, arOk]) => {
        vrSupported = Boolean(vrOk);
        arSupported = Boolean(arOk);
        onXrStatusChangeRef.current?.({
          vrSupported,
          arSupported,
          activeMode: null,
          message: null,
        });
      });
    } else {
      onXrStatusChangeRef.current?.({
        vrSupported: false,
        arSupported: false,
        activeMode: null,
        message: null,
      });
    }

    applyVrPerspectiveRef.current = (p: VrPerspective) => {
      activeFocusStarId = null;
      formationFlyRef.current = null;
      modeTransitionRef.current = null;
      zoomTargetRadius = null;
      if (p === 'inside') {
        introSeqPhase = null;
        controls.target.set(0, 0.8, 0);
        presetFlyPos = new THREE.Vector3(0, 2.2, 6.8);
      } else {
        beginSphereToSunSequence(false);
      }
    };

    clearStereoRef.current = () => {
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 540;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };

    applyXrBackdropRef.current = () => {
      if (currentXrSession || !xrTransparentBgRef.current) {
        if (!currentXrSession) {
          scene.background = new THREE.Color('#04040A');
          scene.fog = new THREE.FogExp2('#04040A', 0.0022);
          renderer.setClearAlpha(1);
        }
      } else {
        scene.background = null;
        scene.fog = null;
        renderer.setClearAlpha(0);
      }
    };
    applyXrBackdropRef.current();

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const glowTex = createGlowSpriteTexture();
    const disposables: Array<{ dispose: () => void }> = [glowTex];

    const universeRoot = new THREE.Group();
    scene.add(universeRoot);

    const transitRoot = new THREE.Group();
    transitRoot.visible = modeRef.current === 'transit';
    scene.add(transitRoot);

    const nebulaMats: THREE.SpriteMaterial[] = [];
    const nebulaSprites: THREE.Sprite[] = [];
    const nebulaSpecs = [
      { pos: [-55, 22, -62], color: '#A855F7', ir: '#FB923C', uv: '#C084FC', radio: '#2DD4BF', scale: 72, opacity: 0.22 },
      { pos: [60, -18, -50], color: '#FB923C', ir: '#F43F5E', uv: '#A855F7', radio: '#34D399', scale: 64, opacity: 0.18 },
      { pos: [28, 36, 58], color: '#38BDF8', ir: '#FBBF24', uv: '#E879F9', radio: '#F59E0B', scale: 68, opacity: 0.18 },
      { pos: [-52, -28, 48], color: '#F472B6', ir: '#FB7185', uv: '#38BDF8', radio: '#14B8A6', scale: 58, opacity: 0.15 },
    ];
    for (const n of nebulaSpecs) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: n.color,
        transparent: true,
        opacity: n.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(n.pos[0], n.pos[1], n.pos[2]);
      spr.scale.set(n.scale, n.scale, 1);
      universeRoot.add(spr);
      nebulaMats.push(mat);
      nebulaSprites.push(spr);
      disposables.push(mat);
    }

    const loreHitMeshes: THREE.Mesh[] = [];
    const solarGroup = new THREE.Group();
    universeRoot.add(solarGroup);

    // Galactic Solar-Apex Trajectory Vector & Helical Wake Axis through Sun
    const apexSpineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -19, 0),
      new THREE.Vector3(0, 8, 0),
    ]);
    const apexSpineMat = new THREE.LineBasicMaterial({
      color: '#FBBF24',
      transparent: true,
      opacity: 0.42,
    });
    const apexSpine = new THREE.Line(apexSpineGeo, apexSpineMat);
    const apexConeGeo = new THREE.ConeGeometry(0.45, 1.3, 12);
    const apexConeMat = new THREE.MeshBasicMaterial({
      color: '#FDE047',
      transparent: true,
      opacity: 0.72,
    });
    const apexCone = new THREE.Mesh(apexConeGeo, apexConeMat);
    apexCone.position.set(0, 8.2, 0);
    solarGroup.add(apexSpine, apexCone);
    disposables.push(apexSpineGeo, apexSpineMat, apexConeGeo, apexConeMat);

    const HELIX_PTS = 96;
    const HELIX_TURNS = 2.6 * Math.PI * 2;
    interface AnimatedPlanet {
      idx: number;
      body: CelestialBodyInfo;
      phase: number;
      planetGroup: THREE.Group;
      moonGroup?: THREE.Group;
      helixGeo: THREE.BufferGeometry;
      helixPositions: Float32Array;
    }
    const animatedPlanets: AnimatedPlanet[] = [];
    let sunMeshRef: THREE.Mesh | null = null;
    let sunCoronaRef: THREE.Sprite | null = null;

    SOLAR_SYSTEM_BODIES.forEach((body, idx) => {
      const tex = createPlanetTexture(body.id, body.colorHex, body.accentHex, maxAnisotropy);
      disposables.push(tex);

      if (body.id === 'sun') {
        const sunGeo = new THREE.SphereGeometry(body.radiusScene, 32, 32);
        const sunMat = new THREE.MeshBasicMaterial({ map: tex });
        const sunMesh = new THREE.Mesh(sunGeo, sunMat);
        sunMesh.userData = { lore: { kind: 'planet', planet: body } as LoreSelection, label: body.name };
        loreHitMeshes.push(sunMesh);

        const coronaMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: '#FB923C',
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const corona = new THREE.Sprite(coronaMat);
        corona.scale.set(7.8, 7.8, 1);
        sunMeshRef = sunMesh;
        sunCoronaRef = corona;
        solarGroup.add(sunMesh, corona);
        disposables.push(sunGeo, sunMat, coronaMat);
        return;
      }

      // Live 3D Helical Trail Wake (winding backward along galactic Solar-Apex axis)
      const helixPositions = new Float32Array(HELIX_PTS * 3);
      const helixColors = new Float32Array(HELIX_PTS * 3);
      const colHex = new THREE.Color(idx % 2 === 0 ? '#A855F7' : '#38BDF8');
      for (let k = 0; k < HELIX_PTS; k++) {
        const fade = 1 - k / (HELIX_PTS - 1);
        helixColors[k * 3] = colHex.r * (0.2 + fade * 0.8);
        helixColors[k * 3 + 1] = colHex.g * (0.2 + fade * 0.8);
        helixColors[k * 3 + 2] = colHex.b * (0.2 + fade * 0.8);
      }
      const helixGeo = new THREE.BufferGeometry();
      helixGeo.setAttribute('position', new THREE.BufferAttribute(helixPositions, 3));
      helixGeo.setAttribute('color', new THREE.BufferAttribute(helixColors, 3));
      const helixMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.56,
      });
      const helixLine = new THREE.Line(helixGeo, helixMat);
      helixLine.frustumCulled = false;
      solarGroup.add(helixLine);
      disposables.push(helixGeo, helixMat);

      const planetGroup = new THREE.Group();
      solarGroup.add(planetGroup);

      const pGeo = new THREE.SphereGeometry(body.radiusScene, 24, 24);
      const pMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.52,
        metalness: 0.1,
      });
      const pMesh = new THREE.Mesh(pGeo, pMat);
      planetGroup.add(pMesh);
      disposables.push(pGeo, pMat);

      const hitGeo = new THREE.SphereGeometry(Math.max(0.75, body.radiusScene * 2.2), 12, 12);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = { lore: { kind: 'planet', planet: body } as LoreSelection, label: body.name };
      planetGroup.add(hitMesh);
      loreHitMeshes.push(hitMesh);
      disposables.push(hitGeo, hitMat);

      if (body.hasRings) {
        const satTex = createSaturnRingTexture(maxAnisotropy);
        const sRingGeo = new THREE.RingGeometry(
          body.radiusScene * 1.4,
          body.radiusScene * 2.55,
          48
        );
        const sRingMat = new THREE.MeshStandardMaterial({
          map: satTex,
          side: THREE.DoubleSide,
          transparent: true,
          roughness: 0.65,
        });
        const sRing = new THREE.Mesh(sRingGeo, sRingMat);
        sRing.rotation.x = Math.PI / 2.3;
        planetGroup.add(sRing);
        disposables.push(satTex, sRingGeo, sRingMat);
      }

      let moonGroup: THREE.Group | undefined;
      if (body.hasMoon) {
        moonGroup = new THREE.Group();
        const mGeo = new THREE.SphereGeometry(body.radiusScene * 0.28, 12, 12);
        const mMat = new THREE.MeshStandardMaterial({ color: '#FFF4E0', roughness: 0.85 });
        const moon = new THREE.Mesh(mGeo, mMat);
        moon.position.set(body.radiusScene * 2.3, 0.12, 0);
        moonGroup.add(moon);
        planetGroup.add(moonGroup);
        disposables.push(mGeo, mMat);
      }

      animatedPlanets.push({
        idx,
        body,
        phase: idx * 0.85,
        planetGroup,
        moonGroup,
        helixGeo,
        helixPositions,
      });
    });

    // Procedural Space Satellites (NASA, ISRO, SpaceX, Tesla, ESA, JAXA, CNSA)
    interface AnimatedSatellite {
      info: SpaceSatelliteInfo;
      group: THREE.Group;
      orbitRing: THREE.LineLoop;
      phase: number;
    }
    const satellitesRoot = new THREE.Group();
    solarGroup.add(satellitesRoot);
    const animatedSatellites: AnimatedSatellite[] = [];

    SPACE_SATELLITES.forEach((sat) => {
      const satGroup = createProceduralSatelliteMesh(sat, disposables);
      const hitRadius = sat.parentBodyId === 'sun' ? 1.55 : 0.72;
      const hitGeo = new THREE.SphereGeometry(hitRadius, 10, 10);
      const hitMat = new THREE.MeshBasicMaterial({ visible: false });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData = {
        lore: { kind: 'satellite', satellite: sat } as LoreSelection,
        label: `${sat.name} (${sat.agency})`,
      };
      satGroup.add(hitMesh);
      loreHitMeshes.push(hitMesh);
      satellitesRoot.add(satGroup);
      disposables.push(hitGeo, hitMat);

      // Subtle agency-coded local orbital path ring
      const segs = 64;
      const ringPts: THREE.Vector3[] = [];
      const incRad = THREE.MathUtils.degToRad(sat.inclinationDeg);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const rx = Math.cos(a) * sat.orbitRadiusLocal;
        const rz = Math.sin(a) * sat.orbitRadiusLocal;
        const ry = Math.sin(a) * sat.orbitRadiusLocal * Math.sin(incRad) * 0.45;
        ringPts.push(new THREE.Vector3(rx, ry, rz));
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: AGENCY_COLORS[sat.agency] ?? sat.colorHex,
        transparent: true,
        opacity: sat.parentBodyId === 'sun' ? 0.24 : 0.3,
      });
      const orbitRing = new THREE.LineLoop(orbitGeo, orbitMat);
      orbitRing.frustumCulled = false;
      satellitesRoot.add(orbitRing);
      disposables.push(orbitGeo, orbitMat);

      animatedSatellites.push({
        info: sat,
        group: satGroup,
        orbitRing,
        phase: sat.initialPhaseRad,
      });
    });

    // Persistent Orbital Trajectory Particle Trails (up to 6 selected bodies simultaneously)
    const MAX_TRAIL_SLOTS = 6;
    const TRAIL_PARTICLES_PER_SLOT = 240;
    interface ParticleTrailSlot {
      key: string | null;
      color: THREE.Color;
      count: number;
      positions: Float32Array;
      colors: Float32Array;
      geo: THREE.BufferGeometry;
      points: THREE.Points;
      lastSamplePos: THREE.Vector3;
      hasLast: boolean;
    }
    const particleTrailsGroup = new THREE.Group();
    universeRoot.add(particleTrailsGroup);
    const particleTrailSlots: ParticleTrailSlot[] = [];

    for (let slotIdx = 0; slotIdx < MAX_TRAIL_SLOTS; slotIdx++) {
      const posArr = new Float32Array(TRAIL_PARTICLES_PER_SLOT * 3);
      const colArr = new Float32Array(TRAIL_PARTICLES_PER_SLOT * 3);
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      pGeo.setDrawRange(0, 0);
      const pMat = new THREE.PointsMaterial({
        size: 0.72,
        map: glowTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const pts = new THREE.Points(pGeo, pMat);
      pts.frustumCulled = false;
      particleTrailsGroup.add(pts);
      disposables.push(pGeo, pMat);
      particleTrailSlots.push({
        key: null,
        color: new THREE.Color('#38BDF8'),
        count: 0,
        positions: posArr,
        colors: colArr,
        geo: pGeo,
        points: pts,
        lastSamplePos: new THREE.Vector3(),
        hasLast: false,
      });
    }

    clearParticleTrailsRef.current = () => {
      for (const slot of particleTrailSlots) {
        slot.count = 0;
        slot.hasLast = false;
        slot.geo.setDrawRange(0, 0);
      }
    };

    const formationGroup = new THREE.Group();
    universeRoot.add(formationGroup);
    const starNodeGeo = new THREE.SphereGeometry(0.42, 14, 14);
    disposables.push(starNodeGeo);

    let voyagerGroup: THREE.Group | null = null;
    let nebulaSpiritGroup: THREE.Group | null = null;
    const spiritRings: THREE.Mesh[] = [];

    CELESTIAL_FORMATIONS.forEach((f) => {
      const center = raDecToSceneVector(f.raDeg, f.decDeg, 46);

      if (f.kind === 'constellation') {
        const fAnchor = new THREE.Group();
        fAnchor.position.copy(center);
        fAnchor.lookAt(0, 0, 0);
        formationGroup.add(fAnchor);

        const localPts = f.nodes.map(
          (n) => new THREE.Vector3(n.raOffsetDeg * 0.95, n.decOffsetDeg * 0.95, 0)
        );

        f.nodes.forEach((n, idx) => {
          const nMat = new THREE.MeshBasicMaterial({ color: n.color });
          const starMesh = new THREE.Mesh(starNodeGeo, nMat);
          const sScale = THREE.MathUtils.clamp(1.25 - n.mag * 0.14, 0.55, 1.35);
          starMesh.position.copy(localPts[idx]);
          starMesh.scale.setScalar(sScale);
          fAnchor.add(starMesh);
          disposables.push(nMat);
        });

        const edgeVerts: number[] = [];
        for (const [a, b] of f.edges) {
          if (localPts[a] && localPts[b]) {
            edgeVerts.push(
              localPts[a].x,
              localPts[a].y,
              localPts[a].z,
              localPts[b].x,
              localPts[b].y,
              localPts[b].z
            );
          }
        }
        const edgeGeo = new THREE.BufferGeometry();
        edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgeVerts, 3));
        const edgeMat = new THREE.LineBasicMaterial({
          color: f.colorHex,
          transparent: true,
          opacity: 0.72,
        });
        fAnchor.add(new THREE.LineSegments(edgeGeo, edgeMat));
        disposables.push(edgeGeo, edgeMat);

        const hitGeo = new THREE.SphereGeometry(7.2, 12, 12);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = {
          lore: { kind: 'formation', formation: f } as LoreSelection,
          label: `${f.name} · ${f.subtitle}`,
        };
        fAnchor.add(hitMesh);
        loreHitMeshes.push(hitMesh);
        disposables.push(hitGeo, hitMat);
      } else if (f.id === 'sentinel-being') {
        const g = new THREE.Group();
        g.position.copy(center);
        universeRoot.add(g);
        voyagerGroup = g;

        const hullMat = new THREE.MeshStandardMaterial({
          color: '#E2E8F0',
          metalness: 0.92,
          roughness: 0.18,
        });
        const goldMat = new THREE.MeshStandardMaterial({
          color: '#FB923C',
          metalness: 0.88,
          roughness: 0.24,
        });
        const panelMat = new THREE.MeshStandardMaterial({
          color: '#38BDF8',
          metalness: 0.65,
          roughness: 0.28,
          emissive: '#0C4A6E',
          emissiveIntensity: 0.6,
        });

        const dishGeo = new THREE.CylinderGeometry(1.9, 0.5, 0.7, 20);
        const dish = new THREE.Mesh(dishGeo, hullMat);
        dish.rotation.x = Math.PI / 2;

        const shieldGeo = new THREE.CylinderGeometry(2.8, 2.8, 0.16, 24);
        const shield = new THREE.Mesh(shieldGeo, goldMat);
        shield.rotation.x = Math.PI / 2;
        shield.position.z = -0.9;

        const busGeo = new THREE.OctahedronGeometry(0.95, 0);
        const bus = new THREE.Mesh(busGeo, hullMat);
        bus.position.z = -1.6;

        const wingGeo = new THREE.BoxGeometry(6.8, 0.08, 1.3);
        const wings = new THREE.Mesh(wingGeo, panelMat);
        wings.position.z = -1.5;

        const hitGeo = new THREE.SphereGeometry(4.2, 12, 12);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = {
          lore: { kind: 'formation', formation: f } as LoreSelection,
          label: `${f.name} · ${f.subtitle}`,
        };
        loreHitMeshes.push(hitMesh);

        g.add(dish, shield, bus, wings, hitMesh);
        disposables.push(hullMat, goldMat, panelMat, dishGeo, shieldGeo, busGeo, wingGeo, hitGeo, hitMat);
      } else {
        const g = new THREE.Group();
        g.position.copy(center);
        universeRoot.add(g);
        nebulaSpiritGroup = g;

        const coreGeo = new THREE.OctahedronGeometry(1.4, 1);
        const coreMat = new THREE.MeshStandardMaterial({
          color: '#FFF4E0',
          emissive: '#A855F7',
          emissiveIntensity: 0.9,
          roughness: 0.2,
          metalness: 0.3,
        });
        const core = new THREE.Mesh(coreGeo, coreMat);

        const ringColors = ['#A855F7', '#FB923C', '#38BDF8'];
        const ringRadii = [2.4, 3.2, 4.0];
        ringColors.forEach((col, i) => {
          const rGeo = new THREE.TorusGeometry(ringRadii[i], 0.09, 10, 40);
          const rMat = new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.85,
          });
          const ring = new THREE.Mesh(rGeo, rMat);
          ring.rotation.set(i * 0.7, i * 1.1, 0);
          spiritRings.push(ring);
          g.add(ring);
          disposables.push(rGeo, rMat);
        });

        const hitGeo = new THREE.SphereGeometry(4.5, 12, 12);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = {
          lore: { kind: 'formation', formation: f } as LoreSelection,
          label: `${f.name} · ${f.subtitle}`,
        };
        loreHitMeshes.push(hitMesh);

        g.add(core, hitMesh);
        disposables.push(coreGeo, coreMat, hitGeo, hitMat);
      }
    });

    const rangeRingGroup = new THREE.Group();
    universeRoot.add(rangeRingGroup);

    const rangeWireGeo = new THREE.SphereGeometry(1, 24, 16);
    const rangeWireMat = new THREE.MeshBasicMaterial({
      color: '#A855F7',
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const rangeWire = new THREE.Mesh(rangeWireGeo, rangeWireMat);
    const rangeEquatorPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      rangeEquatorPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    const rangeEqGeo = new THREE.BufferGeometry().setFromPoints(rangeEquatorPts);
    const rangeEqMat = new THREE.LineBasicMaterial({
      color: '#FB923C',
      transparent: true,
      opacity: 0.48,
    });
    const rangeEquator = new THREE.LineLoop(rangeEqGeo, rangeEqMat);
    rangeRingGroup.add(rangeWire, rangeEquator);
    disposables.push(rangeWireGeo, rangeWireMat, rangeEqGeo, rangeEqMat);

    const MAX_STARS = 5000;
    const starGeo = new THREE.SphereGeometry(0.32, 10, 10);
    const starMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const instancedStars = new THREE.InstancedMesh(starGeo, starMat, MAX_STARS);
    instancedStars.frustumCulled = false;
    instancedStars.count = 0;
    universeRoot.add(instancedStars);

    const trajPositions = new Float32Array(MAX_STARS * 2 * 3);
    const trajColors = new Float32Array(MAX_STARS * 2 * 3);
    const trajGeo = new THREE.BufferGeometry();
    trajGeo.setAttribute('position', new THREE.BufferAttribute(trajPositions, 3));
    trajGeo.setAttribute('color', new THREE.BufferAttribute(trajColors, 3));
    const trajMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
    });
    const trajLines = new THREE.LineSegments(trajGeo, trajMat);
    trajLines.frustumCulled = false;
    universeRoot.add(trajLines);

    // XR Extra-Vision 3D Analytical & Volumetric Animation Layers
    const xrLatticeGroup = new THREE.Group();
    xrLatticeGroup.visible = false;
    universeRoot.add(xrLatticeGroup);

    const xrSphereGeo = new THREE.SphereGeometry(52, 24, 14);
    const xrSphereMat = new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      wireframe: true,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
    });
    const xrCelestialSphere = new THREE.Mesh(xrSphereGeo, xrSphereMat);
    xrLatticeGroup.add(xrCelestialSphere);
    disposables.push(xrSphereGeo, xrSphereMat);

    const shellRadii = [14, 28, 46, 68];
    const shellColors = ['#38BDF8', '#22D3EE', '#818CF8', '#F59E0B'];
    const shellPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 96; k++) {
      const ang = (k / 96) * Math.PI * 2;
      shellPts.push(new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)));
    }
    const xrShellBaseGeo = new THREE.BufferGeometry().setFromPoints(shellPts);
    disposables.push(xrShellBaseGeo);
    shellRadii.forEach((rad, sIdx) => {
      const sMat = new THREE.LineBasicMaterial({
        color: shellColors[sIdx],
        transparent: true,
        opacity: 0.34,
      });
      const eq = new THREE.LineLoop(xrShellBaseGeo, sMat);
      eq.scale.setScalar(rad);
      const merid = new THREE.LineLoop(xrShellBaseGeo, sMat);
      merid.scale.setScalar(rad);
      merid.rotation.x = Math.PI / 2;
      xrLatticeGroup.add(eq, merid);
      disposables.push(sMat);
    });

    const MAX_XR_AURA = 260;
    const xrAuraGeo = new THREE.RingGeometry(0.72, 0.94, 18);
    const xrAuraMat = new THREE.MeshBasicMaterial({
      color: '#FFFFFF',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const xrDopplerAuras = new THREE.InstancedMesh(xrAuraGeo, xrAuraMat, MAX_XR_AURA);
    xrDopplerAuras.frustumCulled = false;
    xrDopplerAuras.count = 0;
    xrDopplerAuras.visible = false;
    universeRoot.add(xrDopplerAuras);
    disposables.push(xrAuraGeo, xrAuraMat);

    const xrHelixPulseGroup = new THREE.Group();
    xrHelixPulseGroup.visible = false;
    solarGroup.add(xrHelixPulseGroup);
    const xrHelixPulseGeo = new THREE.TorusGeometry(6.8, 0.08, 8, 48);
    const xrHelixPulses: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
    for (let hp = 0; hp < 4; hp++) {
      const hMat = new THREE.MeshBasicMaterial({
        color: hp % 2 === 0 ? '#22D3EE' : '#FBBF24',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const hMesh = new THREE.Mesh(xrHelixPulseGeo, hMat);
      hMesh.rotation.x = Math.PI / 2;
      xrHelixPulseGroup.add(hMesh);
      xrHelixPulses.push({ mesh: hMesh, mat: hMat });
      disposables.push(hMat);
    }
    disposables.push(xrHelixPulseGeo);

    // Exact Star Pinpoint Crosshair Group (double counter-rotating reticle + axial cross-ticks)
    const targetPinpointGroup = new THREE.Group();
    targetPinpointGroup.visible = false;
    universeRoot.add(targetPinpointGroup);

    const targetRingGeo = new THREE.TorusGeometry(1.55, 0.06, 8, 36);
    const targetRingMat = new THREE.MeshBasicMaterial({ color: '#38BDF8' });
    const targetOuterRing = new THREE.Mesh(targetRingGeo, targetRingMat);

    const targetInnerGeo = new THREE.TorusGeometry(0.88, 0.055, 8, 28);
    const targetInnerMat = new THREE.MeshBasicMaterial({ color: '#FACC15' });
    const targetInnerRing = new THREE.Mesh(targetInnerGeo, targetInnerMat);

    const crosshairPts = [
      new THREE.Vector3(-2.35, 0, 0),
      new THREE.Vector3(-1.12, 0, 0),
      new THREE.Vector3(1.12, 0, 0),
      new THREE.Vector3(2.35, 0, 0),
      new THREE.Vector3(0, -2.35, 0),
      new THREE.Vector3(0, -1.12, 0),
      new THREE.Vector3(0, 1.12, 0),
      new THREE.Vector3(0, 2.35, 0),
    ];
    const crosshairGeo = new THREE.BufferGeometry().setFromPoints(crosshairPts);
    const crosshairMat = new THREE.LineBasicMaterial({ color: '#FFF4E0' });
    const crosshairTicks = new THREE.LineSegments(crosshairGeo, crosshairMat);

    targetPinpointGroup.add(targetOuterRing, targetInnerRing, crosshairTicks);
    disposables.push(
      starGeo,
      starMat,
      trajGeo,
      trajMat,
      targetRingGeo,
      targetRingMat,
      targetInnerGeo,
      targetInnerMat,
      crosshairGeo,
      crosshairMat
    );

    // 3D Proper Motion Vector Arrow Rigs (pmra, pmdec + celestial-sphere millennia arc)
    const PM_FUTURE_SAMPLES = 28;
    const PM_PAST_SAMPLES = 10;
    const pmShaftGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 10);
    const pmTipGeo = new THREE.ConeGeometry(0.24, 0.72, 14);
    const pmCompShaftGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8);
    const pmCompTipGeo = new THREE.ConeGeometry(0.13, 0.4, 10);
    const pmBeadGeo = new THREE.SphereGeometry(0.12, 10, 10);
    disposables.push(pmShaftGeo, pmTipGeo, pmCompShaftGeo, pmCompTipGeo, pmBeadGeo);

    const createProperMotionArrowRig = (accentHex: string, isSelectedRig: boolean) => {
      const group = new THREE.Group();
      group.visible = false;
      universeRoot.add(group);

      // Curved future trajectory arc across the celestial sphere
      const futurePositions = new Float32Array(PM_FUTURE_SAMPLES * 3);
      const futureGeo = new THREE.BufferGeometry();
      futureGeo.setAttribute('position', new THREE.BufferAttribute(futurePositions, 3));
      const futureMat = new THREE.LineBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: isSelectedRig ? 0.95 : 0.88,
      });
      const futureLine = new THREE.Line(futureGeo, futureMat);
      futureLine.frustumCulled = false;
      group.add(futureLine);

      // Faint past trajectory arc showing millennia origin on the celestial sphere
      const pastPositions = new Float32Array(PM_PAST_SAMPLES * 3);
      const pastGeo = new THREE.BufferGeometry();
      pastGeo.setAttribute('position', new THREE.BufferAttribute(pastPositions, 3));
      const pastMat = new THREE.LineBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: isSelectedRig ? 0.34 : 0.28,
      });
      const pastLine = new THREE.Line(pastGeo, pastMat);
      pastLine.frustumCulled = false;
      group.add(pastLine);

      // Main resultant proper motion shaft (tangent near star) + 3D arrowhead cone at arc tip
      const mainMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: isSelectedRig ? 0.96 : 0.9,
      });
      const mainShaft = new THREE.Mesh(pmShaftGeo, mainMat);
      const mainTip = new THREE.Mesh(pmTipGeo, mainMat);
      group.add(mainShaft, mainTip);

      // Decomposed pmra (East-West RA tangent, Sky-Blue) vector arrow
      const raMat = new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: isSelectedRig ? 0.85 : 0.72,
      });
      const raShaft = new THREE.Mesh(pmCompShaftGeo, raMat);
      const raTip = new THREE.Mesh(pmCompTipGeo, raMat);
      group.add(raShaft, raTip);

      // Decomposed pmdec (North-South Dec tangent, Amber-Orange) vector arrow
      const decMat = new THREE.MeshBasicMaterial({
        color: '#FB923C',
        transparent: true,
        opacity: isSelectedRig ? 0.85 : 0.72,
      });
      const decShaft = new THREE.Mesh(pmCompShaftGeo, decMat);
      const decTip = new THREE.Mesh(pmCompTipGeo, decMat);
      group.add(decShaft, decTip);

      // 4 millennia epoch tick beads along the projected celestial-sphere arc
      const beadMat = new THREE.MeshBasicMaterial({
        color: '#FFF4E0',
        transparent: true,
        opacity: isSelectedRig ? 0.9 : 0.78,
      });
      const beads: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const bead = new THREE.Mesh(pmBeadGeo, beadMat);
        group.add(bead);
        beads.push(bead);
      }

      disposables.push(futureGeo, futureMat, pastGeo, pastMat, mainMat, raMat, decMat, beadMat);

      const orientComponentArrow = (
        shaft: THREE.Mesh,
        tip: THREE.Mesh,
        origin: THREE.Vector3,
        dir: THREE.Vector3,
        len: number
      ) => {
        if (len < 0.18) {
          shaft.visible = false;
          tip.visible = false;
          return;
        }
        shaft.visible = true;
        tip.visible = true;
        const shaftLen = Math.max(0.08, len - 0.36);
        _quatTmp.setFromUnitVectors(_upAxis, dir);
        shaft.position.copy(origin).addScaledVector(dir, shaftLen * 0.5);
        shaft.quaternion.copy(_quatTmp);
        shaft.scale.set(1, shaftLen, 1);

        tip.position.copy(origin).addScaledVector(dir, shaftLen + 0.18);
        tip.quaternion.copy(_quatTmp);
      };

      const updateRig = (star: SimStar, epochVal: number, horizonKyrVal: number, elapsedSec: number) => {
        // Current star position in 3D space
        _vecA.copy(star.basePos).addScaledVector(star.velocityPerKyr, epochVal);
        const radius = Math.max(8, _vecA.length());
        _vecB.copy(_vecA).divideScalar(radius); // unit radial outward normal on celestial sphere

        // Exact tangent proper motion vector in celestial sphere plane: pmra * eRa + pmdec * eDec
        _vecC
          .copy(star.eRa)
          .multiplyScalar(star.pmRaMasYr)
          .addScaledVector(star.eDec, star.pmDecMasYr);

        const pmMag = _vecC.length();
        if (pmMag < 0.001) {
          group.visible = false;
          return;
        }

        // Unit great-circle tangent direction of proper motion
        _vecD.copy(_vecC).divideScalar(pmMag);
        // Ensure orthogonality to current radial vector _vecB
        _vecD.addScaledVector(_vecB, -_vecD.dot(_vecB)).normalize();

        // Visually expressive, physically monotonic millennia arc angle across the celestial sphere
        // Scales smoothly with log(1 + pmTotal) and horizonKyr (25..500 kyr)
        const baseArcLen =
          Math.min(18, Math.max(2.6, Math.log10(1 + pmMag * 0.65) * 3.4 * Math.sqrt(horizonKyrVal / 100)));
        const totalAngleRad = Math.min(0.68, baseArcLen / radius);

        // Populate curved future celestial-sphere trajectory arc
        for (let i = 0; i < PM_FUTURE_SAMPLES; i++) {
          const f = i / (PM_FUTURE_SAMPLES - 1);
          const theta = totalAngleRad * f;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const px = (_vecB.x * cosT + _vecD.x * sinT) * radius;
          const py = (_vecB.y * cosT + _vecD.y * sinT) * radius;
          const pz = (_vecB.z * cosT + _vecD.z * sinT) * radius;
          futurePositions[i * 3] = px;
          futurePositions[i * 3 + 1] = py;
          futurePositions[i * 3 + 2] = pz;
        }
        (futureGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

        // Populate past origin celestial-sphere arc (-35% horizon)
        for (let i = 0; i < PM_PAST_SAMPLES; i++) {
          const f = i / (PM_PAST_SAMPLES - 1);
          const theta = -totalAngleRad * 0.35 * f;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          pastPositions[i * 3] = (_vecB.x * cosT + _vecD.x * sinT) * radius;
          pastPositions[i * 3 + 1] = (_vecB.y * cosT + _vecD.y * sinT) * radius;
          pastPositions[i * 3 + 2] = (_vecB.z * cosT + _vecD.z * sinT) * radius;
        }
        (pastGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

        // Place 4 millennia milestone beads along arc (25%, 50%, 75%, plus traveling pulse bead)
        const pulseFrac = (elapsedSec * 0.35) % 1;
        for (let i = 0; i < 4; i++) {
          const f = i < 3 ? (i + 1) * 0.25 : pulseFrac;
          const theta = totalAngleRad * f;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          beads[i].position.set(
            (_vecB.x * cosT + _vecD.x * sinT) * radius,
            (_vecB.y * cosT + _vecD.y * sinT) * radius,
            (_vecB.z * cosT + _vecD.z * sinT) * radius
          );
          const beadScale = i === 3 ? 1.35 : 0.85;
          beads[i].scale.setScalar(beadScale);
        }

        // Resultant 3D tangent shaft from star & 3D arrowhead cone at projected tip of the millennia arc
        const tipCos = Math.cos(totalAngleRad);
        const tipSin = Math.sin(totalAngleRad);
        // Tip position on sphere
        _vecE.set(
          (_vecB.x * tipCos + _vecD.x * tipSin) * radius,
          (_vecB.y * tipCos + _vecD.y * tipSin) * radius,
          (_vecB.z * tipCos + _vecD.z * tipSin) * radius
        );
        // Exact tangent direction at tip: d/dtheta(cos*B + sin*D) = -sin*B + cos*D
        _vecF
          .set(
            -_vecB.x * tipSin + _vecD.x * tipCos,
            -_vecB.y * tipSin + _vecD.y * tipCos,
            -_vecB.z * tipSin + _vecD.z * tipCos
          )
          .normalize();
        _quatTmp.setFromUnitVectors(_upAxis, _vecF);
        mainTip.position.copy(_vecE);
        mainTip.quaternion.copy(_quatTmp);
        mainTip.scale.setScalar(isSelectedRig ? 1.18 : 0.95);

        // Short bold resultant launch shaft tangent right off the star
        const launchLen = Math.min(baseArcLen * 0.42, 3.6);
        _quatTmp.setFromUnitVectors(_upAxis, _vecD);
        mainShaft.position.copy(_vecA).addScaledVector(_vecD, launchLen * 0.5);
        mainShaft.quaternion.copy(_quatTmp);
        mainShaft.scale.set(isSelectedRig ? 1.15 : 0.9, launchLen, isSelectedRig ? 1.15 : 0.9);

        // Decomposed orthogonal pmra (East-West) and pmdec (North-South) arrows at the star
        const compMaxLen = Math.min(baseArcLen * 0.62, 5.2);
        const raFrac = Math.abs(star.pmRaMasYr) / pmMag;
        const decFrac = Math.abs(star.pmDecMasYr) / pmMag;

        _vecE.copy(star.eRa).multiplyScalar(star.pmRaMasYr >= 0 ? 1 : -1).normalize();
        orientComponentArrow(raShaft, raTip, _vecA, _vecE, compMaxLen * raFrac);

        _vecF.copy(star.eDec).multiplyScalar(star.pmDecMasYr >= 0 ? 1 : -1).normalize();
        orientComponentArrow(decShaft, decTip, _vecA, _vecF, compMaxLen * decFrac);

        group.visible = true;
      };

      return { group, updateRig };
    };

    const selectedPmRig = createProperMotionArrowRig('#FACC15', true);
    const hoveredPmRig = createProperMotionArrowRig('#38BDF8', false);

    // 3D Doppler Spectral Line Shift Visualizer (Radial Beam, Wavefront Rings, 3D Spectrograph Plate)
    const dopplerGroup = new THREE.Group();
    dopplerGroup.visible = false;
    universeRoot.add(dopplerGroup);

    const dopplerLosPositions = new Float32Array(6);
    const dopplerLosGeo = new THREE.BufferGeometry();
    dopplerLosGeo.setAttribute('position', new THREE.BufferAttribute(dopplerLosPositions, 3));
    const dopplerLosMat = new THREE.LineBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.72,
    });
    const dopplerLosLine = new THREE.Line(dopplerLosGeo, dopplerLosMat);
    dopplerLosLine.frustumCulled = false;
    dopplerGroup.add(dopplerLosLine);

    const dopplerConeGeo = new THREE.ConeGeometry(0.45, 1.45, 14);
    const dopplerConeMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.9,
    });
    const dopplerCone = new THREE.Mesh(dopplerConeGeo, dopplerConeMat);
    dopplerGroup.add(dopplerCone);

    const dopplerWaveRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
    const waveRingGeo = new THREE.TorusGeometry(1.35, 0.055, 8, 32);
    for (let wIdx = 0; wIdx < 5; wIdx++) {
      const wMat = new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      const wMesh = new THREE.Mesh(waveRingGeo, wMat);
      dopplerGroup.add(wMesh);
      dopplerWaveRings.push({ mesh: wMesh, mat: wMat });
      disposables.push(wMat);
    }

    const specCanvas = document.createElement('canvas');
    specCanvas.width = 512;
    specCanvas.height = 176;
    const specTexture = new THREE.CanvasTexture(specCanvas);
    specTexture.colorSpace = THREE.SRGBColorSpace;
    specTexture.anisotropy = maxAnisotropy;
    const specPlaneGeo = new THREE.PlaneGeometry(8.6, 2.95);
    const specPlaneMat = new THREE.MeshBasicMaterial({
      map: specTexture,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const specPlateMesh = new THREE.Mesh(specPlaneGeo, specPlaneMat);
    dopplerGroup.add(specPlateMesh);

    let lastSpecPlateKey = '';

    disposables.push(
      dopplerLosGeo,
      dopplerLosMat,
      dopplerConeGeo,
      dopplerConeMat,
      waveRingGeo,
      specTexture,
      specPlaneGeo,
      specPlaneMat
    );

    // Exoplanet Transit Stage (per-star luminosity/size/wobble + multi-planet Keplerian orbits + surrounding stars)
    const transitRadius = 4.2;
    const transitStarTex = createPlanetTexture('sun', '#FFF4E0', '#FFFFFF', maxAnisotropy);
    const transitStarGeo = new THREE.SphereGeometry(transitRadius, 48, 48);
    const transitStarMat = new THREE.MeshBasicMaterial({
      map: transitStarTex,
      color: '#FDE047',
    });
    const transitStarMesh = new THREE.Mesh(transitStarGeo, transitStarMat);
    transitRoot.add(transitStarMesh);

    const transitCoronaMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#FB923C',
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const transitCorona = new THREE.Sprite(transitCoronaMat);
    transitCorona.scale.set(16.5, 16.5, 1);
    transitRoot.add(transitCorona);

    const transitLight = new THREE.PointLight('#FFF4E0', 4.8, 95, 1.0);
    transitRoot.add(transitLight);

    const ORBIT_SEGMENTS = 128;
    const transitOrbitPts = new Float32Array(ORBIT_SEGMENTS * 3);
    const transitOrbitGeo = new THREE.BufferGeometry();
    transitOrbitGeo.setAttribute('position', new THREE.BufferAttribute(transitOrbitPts, 3));
    const transitOrbitMat = new THREE.LineBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.56,
    });
    const transitOrbitRing = new THREE.LineLoop(transitOrbitGeo, transitOrbitMat);
    transitRoot.add(transitOrbitRing);

    let currentExoPlanetKey = getPlanetTextureType(transitConfigRef.current.planetLabel);
    let currentExoTex = createPlanetTexture(
      currentExoPlanetKey,
      transitConfigRef.current.planetColor,
      '#FFF4E0',
      maxAnisotropy
    );
    const exoplanetGroup = new THREE.Group();
    const exoSphereGeo = new THREE.SphereGeometry(transitRadius, 32, 32);
    const exoSphereMat = new THREE.MeshStandardMaterial({
      map: currentExoTex,
      roughness: 0.48,
      metalness: 0.1,
    });
    const exoSphere = new THREE.Mesh(exoSphereGeo, exoSphereMat);
    const exoAtmoGeo = new THREE.SphereGeometry(transitRadius * 1.13, 24, 24);
    const exoAtmoMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const exoAtmo = new THREE.Mesh(exoAtmoGeo, exoAtmoMat);

    const exoRingTex = createSaturnRingTexture(maxAnisotropy);
    const exoRingGeo = new THREE.RingGeometry(transitRadius * 1.38, transitRadius * 2.45, 48);
    const exoRingMat = new THREE.MeshStandardMaterial({
      map: exoRingTex,
      side: THREE.DoubleSide,
      transparent: true,
      roughness: 0.62,
    });
    const exoRings = new THREE.Mesh(exoRingGeo, exoRingMat);
    exoRings.rotation.x = Math.PI / 2.25;
    exoRings.visible = false;

    exoplanetGroup.add(exoSphere, exoAtmo, exoRings);
    transitRoot.add(exoplanetGroup);

    // Companion exoplanets orbiting the same host star (Keplerian multi-planet system)
    const companionPlanets: Array<{
      mesh: THREE.Mesh;
      mat: THREE.MeshStandardMaterial;
      orbitLine: THREE.LineLoop;
      orbitPositions: Float32Array;
      orbitGeo: THREE.BufferGeometry;
    }> = [];
    const compColors = ['#38BDF8', '#A855F7', '#F472B6'];
    const compGeo = new THREE.SphereGeometry(1, 20, 20);
    disposables.push(compGeo);

    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const cMat = new THREE.MeshStandardMaterial({
        color: compColors[cIdx],
        roughness: 0.55,
        metalness: 0.12,
      });
      const cMesh = new THREE.Mesh(compGeo, cMat);
      const cOrbitPos = new Float32Array(ORBIT_SEGMENTS * 3);
      const cOrbitGeo = new THREE.BufferGeometry();
      cOrbitGeo.setAttribute('position', new THREE.BufferAttribute(cOrbitPos, 3));
      const cOrbitMat = new THREE.LineBasicMaterial({
        color: compColors[cIdx],
        transparent: true,
        opacity: 0.26,
      });
      const cOrbitLine = new THREE.LineLoop(cOrbitGeo, cOrbitMat);
      transitRoot.add(cMesh, cOrbitLine);
      companionPlanets.push({
        mesh: cMesh,
        mat: cMat,
        orbitLine: cOrbitLine,
        orbitPositions: cOrbitPos,
        orbitGeo: cOrbitGeo,
      });
      disposables.push(cMat, cOrbitGeo, cOrbitMat);
    }

    // Surrounding catalog stars visible around the active transit host star
    const TRANSIT_NEIGHBORS = 220;
    const transitNeighborGeo = new THREE.SphereGeometry(0.28, 8, 8);
    const transitNeighborMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
    const transitNeighbors = new THREE.InstancedMesh(
      transitNeighborGeo,
      transitNeighborMat,
      TRANSIT_NEIGHBORS
    );
    transitNeighbors.frustumCulled = false;
    transitRoot.add(transitNeighbors);

    let lastTransitSysKey = '';

    disposables.push(
      transitStarTex,
      transitStarGeo,
      transitStarMat,
      transitCoronaMat,
      transitOrbitGeo,
      transitOrbitMat,
      exoSphereGeo,
      exoSphereMat,
      exoAtmoGeo,
      exoAtmoMat,
      exoRingTex,
      exoRingGeo,
      exoRingMat,
      transitNeighborGeo,
      transitNeighborMat
    );

    const dustCount = 950;
    const dustPos = new Float32Array(dustCount * 3);
    const dustCol = new Float32Array(dustCount * 3);
    const dustPalette = [
      new THREE.Color('#FFF4E0'),
      new THREE.Color('#A855F7'),
      new THREE.Color('#38BDF8'),
      new THREE.Color('#FB923C'),
      new THREE.Color('#F472B6'),
    ];
    for (let i = 0; i < dustCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const rad = 252 + Math.random() * 110;
      dustPos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
      dustPos[i * 3 + 1] = rad * Math.cos(phi);
      dustPos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
      const c = dustPalette[i % dustPalette.length];
      dustCol[i * 3] = c.r;
      dustCol[i * 3 + 1] = c.g;
      dustCol[i * 3 + 2] = c.b;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
    const dustMat = new THREE.PointsMaterial({
      size: 0.65,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
    });
    scene.add(new THREE.Points(dustGeo, dustMat));
    disposables.push(dustGeo, dustMat);

    const updateStarGeometryForEpoch = (epoch: number) => {
      const list = simStarsRef.current;
      const count = Math.min(list.length, MAX_STARS);
      instancedStars.count = count;

      const maxD = maxDistPcRef.current;
      const rangePc = rangePcRef.current;
      const rangeRadius =
        19 + (Math.log10(Math.min(rangePc, 4000) + 1) / Math.log10(maxD + 10)) * 54;
      rangeRingGroup.scale.setScalar(rangeRadius);

      const band = observationBandRef.current;
      const magCut = telescopeMagCutoffRef.current;

      const xrTransparentNow = Boolean(xrTransparentBgRef.current && !currentXrSession);
      if (!xrTransparentNow && !currentXrSession) {
        const bgColor =
          band === 'infrared'
            ? '#0A0306'
            : band === 'uv_nebula'
              ? '#050312'
              : band === 'radio'
                ? '#02080A'
                : '#04040A';
        if (scene.background instanceof THREE.Color) {
          scene.background.set(bgColor);
        } else {
          scene.background = new THREE.Color(bgColor);
        }
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.set(bgColor);
          scene.fog.density = 0.00075;
        } else {
          scene.fog = new THREE.FogExp2(bgColor, 0.00075);
        }
      }
      if (band === 'infrared') {
        nebulaMats.forEach((m, i) => m.color.set(nebulaSpecs[i].ir));
      } else if (band === 'uv_nebula') {
        nebulaMats.forEach((m, i) => m.color.set(nebulaSpecs[i].uv));
      } else if (band === 'radio') {
        nebulaMats.forEach((m, i) => m.color.set(nebulaSpecs[i].radio));
      } else {
        nebulaMats.forEach((m, i) => m.color.set(nebulaSpecs[i].color));
      }

      const posAttr = trajGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = trajGeo.getAttribute('color') as THREE.BufferAttribute;
      const selectedId = selectedStarRef.current?.source_id ?? null;
      const xrActive = xrVisionActiveRef.current;
      const xrVelocityActive = xrActive && xrLayersRef.current.velocityField;

      for (let i = 0; i < count; i++) {
        const s = list[i];
        const isSelectedTarget = selectedId !== null && s.record.source_id === selectedId;
        _vecA.copy(s.basePos).addScaledVector(s.velocityPerKyr, epoch);
        const inRange = isSelectedTarget || (s.record.distance_pc ?? 50) <= rangePc;
        const gMag = s.record.phot_g_mean_mag ?? 8;
        const aboveMagLimit = !isSelectedTarget && magCut !== null && gMag > magCut;
        const bpRp = s.record.bp_rp ?? 0.8;
        const teff = s.record.teff_gspphot ?? (bpRp < 0.2 ? 12000 : bpRp < 1.0 ? 5800 : 3500);
        const isWd =
          s.record.abs_mag !== null && s.record.abs_mag > 9.5 && bpRp < 1.1;

        let bandScale = s.scale;
        _colorTmp.copy(s.color);
        const isDoppler = dopplerModeRef.current;

        if (isDoppler) {
          const rv = s.radialVelocityKms;
          const norm = THREE.MathUtils.clamp(Math.abs(rv) / 48, 0, 1);
          if (rv < -4) {
            _colorTmp.copy(_colorBlueShift).lerp(_colorDeepBlue, norm * 0.65);
            bandScale = s.scale * (1.08 + norm * 0.36);
          } else if (rv > 4) {
            _colorTmp.copy(_colorRedShift).lerp(_colorDeepRed, norm * 0.68);
            bandScale = s.scale * (1.08 + norm * 0.36);
          } else {
            _colorTmp.copy(_colorRest);
            bandScale = s.scale * 0.88;
          }
        } else if (band === 'infrared') {
          const isCoolIr = bpRp > 0.9 || teff < 5200;
          if (isCoolIr) {
            bandScale = s.scale * 1.32;
            _colorTmp.set(bpRp > 1.8 ? '#FB923C' : '#FBBF24');
          } else {
            bandScale = s.scale * 0.65;
            _colorTmp.set('#38BDF8').multiplyScalar(0.5);
          }
        } else if (band === 'uv_nebula') {
          const isUvBright = teff >= 7500 || bpRp < 0.3 || isWd;
          if (isUvBright) {
            bandScale = s.scale * 1.34;
            _colorTmp.set(isWd ? '#E879F9' : '#C084FC');
          } else {
            bandScale = s.scale * 0.48;
            _colorTmp.set('#581C87').multiplyScalar(0.35);
          }
        } else if (band === 'radio') {
          const isRadioActive =
            teff >= 9000 || bpRp > 1.35 || isWd || (s.record.abs_mag ?? 5) < 1.5;
          if (isRadioActive) {
            bandScale = s.scale * 1.34;
            _colorTmp.set(bpRp > 1.35 ? '#FB923C' : '#2DD4BF');
          } else {
            bandScale = s.scale * 0.44;
            _colorTmp.set('#0F766E').multiplyScalar(0.32);
          }
        }

        const shiftZ = spectroShiftZRef.current;
        if (Math.abs(shiftZ) > 0.002) {
          const zStrength = THREE.MathUtils.clamp(Math.abs(shiftZ) / 0.42, 0, 1);
          if (shiftZ > 0) {
            _colorTmp.lerp(_colorRedShift, zStrength * 0.45).lerp(_colorDeepRed, zStrength * 0.55);
          } else {
            _colorTmp.lerp(_colorBlueShift, zStrength * 0.5).lerp(_colorDeepBlue, zStrength * 0.45);
          }
          bandScale *= 1 + zStrength * 0.16;
        }

        const camDistToStar = camera.position.distanceTo(_vecA);
        const proximityMagBoost = THREE.MathUtils.clamp(38 / Math.max(8, camDistToStar), 0.72, 1.55);

        if (aboveMagLimit) {
          bandScale = 0.001;
          _colorTmp.multiplyScalar(0.02);
        } else if (isSelectedTarget) {
          bandScale = Math.max(bandScale * 1.35 * Math.min(1.25, proximityMagBoost), 1.05);
        } else {
          bandScale *= THREE.MathUtils.lerp(0.9, 1.18, THREE.MathUtils.clamp((proximityMagBoost - 0.72) / 0.83, 0, 1));
        }

        _dummy.position.copy(_vecA);
        _dummy.scale.setScalar(
          aboveMagLimit ? 0.001 : inRange ? bandScale : bandScale * 0.55
        );
        _dummy.updateMatrix();
        instancedStars.setMatrixAt(i, _dummy.matrix);

        if (!inRange && !aboveMagLimit) _colorTmp.multiplyScalar(0.22);
        instancedStars.setColorAt(i, _colorTmp);

        if (isDoppler) {
          _vecC.copy(_vecA).normalize();
          const rvVecLen = THREE.MathUtils.clamp(s.radialVelocityKms * 0.14, -7.5, 7.5);
          _vecB.copy(_vecA).addScaledVector(_vecC, rvVecLen);
        } else if (xrVelocityActive) {
          _vecB.copy(_vecA).addScaledVector(s.velocityPerKyr, 360);
        } else {
          _vecB.copy(_vecA).addScaledVector(s.velocityPerKyr, 140);
        }

        const idx = i * 6;
        trajPositions[idx] = _vecA.x;
        trajPositions[idx + 1] = _vecA.y;
        trajPositions[idx + 2] = _vecA.z;
        trajPositions[idx + 3] = _vecB.x;
        trajPositions[idx + 4] = _vecB.y;
        trajPositions[idx + 5] = _vecB.z;

        const trailBoost = aboveMagLimit
          ? 0
          : xrVelocityActive
            ? inRange
              ? 1.15
              : 0.35
            : inRange && s.highlighted
              ? 1.0
              : 0.18;
        trajColors[idx] = _colorTmp.r * trailBoost;
        trajColors[idx + 1] = _colorTmp.g * trailBoost;
        trajColors[idx + 2] = _colorTmp.b * trailBoost;
        if (isDoppler || xrVelocityActive) {
          const isBlue = s.radialVelocityKms < -4;
          const isRed = s.radialVelocityKms > 4;
          trajColors[idx + 3] = (isBlue ? 0.15 : isRed ? 0.99 : 0.95) * trailBoost;
          trajColors[idx + 4] = (isBlue ? 0.85 : isRed ? 0.34 : 0.92) * trailBoost;
          trajColors[idx + 5] = (isBlue ? 0.99 : isRed ? 0.42 : 0.78) * trailBoost;
        } else {
          trajColors[idx + 3] =
            (band === 'infrared' ? 0.98 : band === 'radio' ? 0.18 : 0.66) * trailBoost;
          trajColors[idx + 4] =
            (band === 'infrared' ? 0.57 : band === 'radio' ? 0.83 : 0.33) * trailBoost;
          trajColors[idx + 5] =
            (band === 'infrared' ? 0.24 : band === 'radio' ? 0.75 : 0.97) * trailBoost;
        }
      }

      instancedStars.instanceMatrix.needsUpdate = true;
      if (instancedStars.instanceColor) instancedStars.instanceColor.needsUpdate = true;
      instancedStars.computeBoundingSphere();

      trajGeo.setDrawRange(0, count * 2);
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      trajLines.visible =
        showTrajRef.current || dopplerModeRef.current || xrVelocityActive;
    };

    rebuildDataRef.current = () => {
      updateStarGeometryForEpoch(epochRef.current);
    };
    updateStarGeometryForEpoch(epochRef.current);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastRaycast = 0;

    const inspectPointer = (e: PointerEvent) => {
      if (modeRef.current === 'transit') {
        return { lore: undefined, label: undefined, star: null };
      }
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const loreHits = raycaster.intersectObjects(loreHitMeshes, false);
      if (loreHits.length > 0) {
        const hitObj = loreHits[0].object;
        return {
          lore: hitObj.userData.lore as LoreSelection | undefined,
          label: hitObj.userData.label as string | undefined,
          star: null as StarRecord | null,
        };
      }

      const starHits = raycaster.intersectObject(instancedStars);
      if (starHits.length > 0 && starHits[0].instanceId !== undefined) {
        const star = simStarsRef.current[starHits[0].instanceId]?.record ?? null;
        return { lore: undefined, label: undefined, star };
      }

      return { lore: undefined, label: undefined, star: null };
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 14) return;
      const res = inspectPointer(e);
      if (res.lore) {
        if (res.lore.kind === 'formation') {
          setSelectedSatellite(null);
          onSelectFormationRef.current(res.lore.formation);
        } else if (res.lore.kind === 'satellite') {
          onSelectFormationRef.current(null);
          setSelectedPlanet(null);
          setSelectedSatellite(res.lore.satellite);
          satelliteFlyIdRef.current = res.lore.satellite.id;
        } else {
          onSelectFormationRef.current(null);
          setSelectedSatellite(null);
          setSelectedPlanet(res.lore.planet);
        }
        return;
      }
      if (res.star) {
        onSelectStarRef.current(res.star);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastRaycast < 55) return;
      lastRaycast = now;
      const res = inspectPointer(e);
      hoveredStarRef.current = res.star;
      setHoveredStar(res.star);
      setHoveredLabel(res.label ?? null);
      setHoveredSatellite(res.lore?.kind === 'satellite' ? res.lore.satellite : null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      stereoEffect.setSize(w, h);
    };
    forceResizeRef.current = onResize;
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);
    requestAnimationFrame(() => {
      if (!disposed) onResize();
    });

    const clock = new THREE.Clock();
    let frameId = 0;
    let lastUiEpoch = 0;
    let lastHandledFocusSeq = -1;
    let disposed = false;

    const stepScene = (delta: number, elapsed: number) => {
      const nowMs = performance.now();
      const safeDelta = Math.min(Math.max(delta, 1 / 240), 0.1);
      const isTransit = modeRef.current === 'transit';
      universeRoot.visible = !isTransit;
      transitRoot.visible = isTransit;

      const activeMinDist = Math.max(2.5, telescopeMinDistanceRef.current || 2.5);
      controls.minDistance = activeMinDist;
      controls.maxDistance = 320;

      // Fade nebula billboards softly when camera moves near them while zoomed out
      for (let nIdx = 0; nIdx < nebulaSprites.length; nIdx++) {
        const distToNeb = camera.position.distanceTo(nebulaSprites[nIdx].position);
        const fade = THREE.MathUtils.clamp((distToNeb - 18) / 42, 0.12, 1);
        nebulaMats[nIdx].opacity = nebulaSpecs[nIdx].opacity * fade;
      }

      // Native OrbitControls 360° auto-spin works seamlessly at every zoom level (close & far)
      const isFlyBusy =
        Boolean(activeFocusStarId) ||
        Boolean(formationFlyRef.current) ||
        Boolean(satelliteFlyIdRef.current) ||
        Boolean(planetFlyIdRef.current) ||
        Boolean(modeTransitionRef.current) ||
        Boolean(introSeqPhase) ||
        Boolean(presetFlyPos) ||
        zoomTargetRadius !== null;

      const wheelCoolingDown = nowMs - lastWheelAt < 260;
      controls.autoRotate =
        autoRotate360Ref.current && !isUserDragging && !isFlyBusy && !wheelCoolingDown;

      const steerReady =
        !isUserDragging &&
        !isFlyBusy &&
        nowMs - lastZoomInteractionAt > 340 &&
        nowMs - lastOrbitEndAt > 180;

      // Smooth angular-rate Cursor 360° + Head Gyro steering (zero zoom-out or edge glitches)
      if (steerReady) {
        const curRadius = camera.position.distanceTo(controls.target);
        const fovScale = THREE.MathUtils.clamp((camera.fov || 52) / 52, 0.18, 1.15);
        const distScale = THREE.MathUtils.clamp(curRadius / 34, 0.45, 1.0);
        const sens = fovScale * distScale;

        let targetYawRate = 0;
        let targetPitchRate = 0;

        if (vrHeadTrackingRef.current) {
          targetYawRate += (gyroDeltaYawRef.current * 0.9) / safeDelta;
          targetPitchRate += (gyroDeltaPitchRef.current * 0.65) / safeDelta;
          gyroDeltaYawRef.current = 0;
          gyroDeltaPitchRef.current = 0;
        } else {
          gyroDeltaYawRef.current = 0;
          gyroDeltaPitchRef.current = 0;
        }

        if (cursor360Ref.current && cursorSteerActive) {
          const impYaw = THREE.MathUtils.clamp(cursorDeltaYaw, -0.14, 0.14) * sens;
          const impPitch = THREE.MathUtils.clamp(cursorDeltaPitch, -0.09, 0.09) * sens;
          targetYawRate -= impYaw / safeDelta;
          targetPitchRate -= impPitch / safeDelta;
          cursorDeltaYaw = 0;
          cursorDeltaPitch = 0;

          // Gentle edge spin strictly outside HUD corners
          const inTopRightHud = cursorNormX > 0.55 && cursorNormY < -0.55;
          const inBottomDock = cursorNormY > 0.78;
          if (!inTopRightHud && !inBottomDock) {
            const absX = Math.abs(cursorNormX);
            const absY = Math.abs(cursorNormY);
            if (absX > 0.91) {
              const edgeX = (absX - 0.91) / 0.09;
              targetYawRate -= Math.sign(cursorNormX) * edgeX * 0.95 * fovScale;
            }
            if (absY > 0.92) {
              const edgeY = (absY - 0.92) / 0.08;
              targetPitchRate -= Math.sign(cursorNormY) * edgeY * 0.45 * fovScale;
            }
          }
        } else {
          cursorDeltaYaw = 0;
          cursorDeltaPitch = 0;
        }

        const rateBlend = 1 - Math.exp(-16 * safeDelta);
        yawRateRadSec = THREE.MathUtils.lerp(yawRateRadSec, targetYawRate, rateBlend);
        pitchRateRadSec = THREE.MathUtils.lerp(pitchRateRadSec, targetPitchRate, rateBlend);

        const stepYaw = THREE.MathUtils.clamp(yawRateRadSec * safeDelta, -0.055, 0.055);
        const stepPitch = THREE.MathUtils.clamp(pitchRateRadSec * safeDelta, -0.038, 0.038);

        if (Math.abs(stepYaw) > 1e-5 || Math.abs(stepPitch) > 1e-5) {
          _vecA.copy(camera.position).sub(controls.target);
          if (Math.abs(stepYaw) > 1e-5) {
            _vecA.applyAxisAngle(_upAxis, stepYaw);
          }
          if (Math.abs(stepPitch) > 1e-5) {
            const radius = _vecA.length();
            if (radius > 0.01) {
              const curPolar = Math.acos(THREE.MathUtils.clamp(_vecA.y / radius, -1, 1));
              const nextPolar = THREE.MathUtils.clamp(curPolar + stepPitch, 0.12, Math.PI - 0.12);
              const dPolar = nextPolar - curPolar;
              if (Math.abs(dPolar) > 1e-5) {
                _vecB.crossVectors(_vecA, _upAxis);
                if (_vecB.lengthSq() > 1e-6) {
                  _vecB.normalize();
                  _vecA.applyAxisAngle(_vecB, dPolar);
                }
              }
            }
          }
          camera.position.copy(controls.target).add(_vecA);
        }
      } else {
        cursorDeltaYaw = 0;
        cursorDeltaPitch = 0;
        yawRateRadSec = 0;
        pitchRateRadSec = 0;
      }

      if (modeTransitionRef.current === 'to_transit') {
        activeFocusStarId = null;
        introSeqPhase = null;
        _vecA.set(0, 0, 0);
        _vecB.set(0, 2.2, 26);
        controls.target.lerp(_vecA, 1 - Math.exp(-6.5 * safeDelta));
        camera.position.lerp(_vecB, 1 - Math.exp(-5.0 * safeDelta));
        if (
          controls.target.distanceTo(_vecA) < 0.08 &&
          camera.position.distanceTo(_vecB) < 0.25
        ) {
          controls.target.set(0, 0, 0);
          modeTransitionRef.current = null;
        }
      } else if (modeTransitionRef.current === 'to_universe') {
        modeTransitionRef.current = null;
        beginSphereToSunSequence(false);
      }

      if (introSeqPhase && !isTransit) {
        introSeqElapsed += safeDelta;
        const { sphereRadius, sunClusterRadius } = computeSphereAndSunRadii();
        _vecA.set(0, 0, 0);
        controls.target.lerp(_vecA, 1 - Math.exp(-8 * safeDelta));

        if (introSeqPhase === 'hold_sphere') {
          _vecB.copy(_introViewDir).multiplyScalar(sphereRadius);
          camera.position.lerp(_vecB, 1 - Math.exp(-6.5 * safeDelta));
          if (introSeqElapsed >= 0.85 && camera.position.distanceTo(_vecB) < 2.2) {
            introSeqPhase = 'glide_sun';
            introSeqElapsed = 0;
          }
        } else if (introSeqPhase === 'glide_sun') {
          _vecB.copy(_introViewDir).multiplyScalar(sunClusterRadius);
          camera.position.lerp(_vecB, 1 - Math.exp(-3.4 * safeDelta));
          if (
            controls.target.distanceTo(_vecA) < 0.08 &&
            camera.position.distanceTo(_vecB) < 0.45
          ) {
            controls.target.set(0, 0, 0);
            introSeqPhase = null;
          }
        }
      }

      if (presetFlyPos) {
        camera.position.lerp(presetFlyPos, 1 - Math.exp(-9 * safeDelta));
        if (camera.position.distanceTo(presetFlyPos) < 0.18) {
          presetFlyPos = null;
        }
      } else if (zoomTargetRadius !== null && !activeFocusStarId && !modeTransitionRef.current && !introSeqPhase) {
        _vecA.copy(camera.position).sub(controls.target);
        const curR = _vecA.length();
        if (curR > 0.01) {
          const nextR = THREE.MathUtils.lerp(
            curR,
            zoomTargetRadius,
            1 - Math.exp(-12 * safeDelta)
          );
          _vecA.setLength(nextR);
          camera.position.copy(controls.target).add(_vecA);
          if (Math.abs(nextR - zoomTargetRadius) < 0.08) {
            _vecA.setLength(zoomTargetRadius);
            camera.position.copy(controls.target).add(_vecA);
            zoomTargetRadius = null;
          }
        } else {
          zoomTargetRadius = null;
        }
      }

      const targetFov =
        (telescopeBaseFovRef.current || 52) / Math.max(1, telescopeZoomRef.current || 1);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8 * safeDelta));
        camera.updateProjectionMatrix();
      }

      if (isTransit) {
        selectedPmRig.group.visible = false;
        hoveredPmRig.group.visible = false;
        if (pinpointElRef.current) {
          pinpointElRef.current.style.opacity = '0';
        }

        const cfg = transitConfigRef.current;
        const star = hostStarRef.current;
        const starId = star?.source_id ?? 'sol-default';
        const starSeed = Number(starId.slice(-4)) || 1337;
        const teff = star ? estimateStarTemperatureK(star) : 5778;
        const lum = star ? estimateStarLuminositySolar(star) : 1;
        const bpRp = star?.bp_rp ?? 0.8;
        const isWd =
          star !== null && star.abs_mag !== null && star.abs_mag > 9.5 && bpRp < 1.1;

        // Per-star physical radius, stellar spin rate, orbital eccentricity, & Keplerian speed scaling
        const starPhysScale = isWd
          ? 0.52
          : teff < 3900
            ? 0.68
            : teff < 6500
              ? 0.96 + (starSeed % 12) * 0.01
              : THREE.MathUtils.clamp(1.06 + Math.log10(Math.max(1, lum)) * 0.12, 1.05, 1.48);

        const starSpeedMultiplier = THREE.MathUtils.clamp(
          (isWd ? 1.55 : teff < 4000 ? 1.32 : 1.0 / Math.sqrt(starPhysScale)) *
            (0.86 + (starSeed % 7) * 0.045),
          0.62,
          1.75
        );

        if (transitPlayingRef.current) {
          transitPhaseRef.current =
            (transitPhaseRef.current +
              delta * 0.78 * cfg.orbitSpeed * starSpeedMultiplier) %
            (Math.PI * 2);
        }

        // Swap procedural planet texture dynamically when preset planet type changes
        const targetTexKey = getPlanetTextureType(cfg.planetLabel);
        if (targetTexKey !== currentExoPlanetKey) {
          currentExoPlanetKey = targetTexKey;
          const nextTex = createPlanetTexture(
            targetTexKey,
            cfg.planetColor,
            '#FFF4E0',
            maxAnisotropy
          );
          exoSphereMat.map = nextTex;
          exoSphereMat.needsUpdate = true;
          currentExoTex.dispose();
          currentExoTex = nextTex;
        }

        const orbitA =
          (cfg.planetLabel.includes('Hot Jupiter')
            ? 9.4
            : cfg.planetLabel.includes('TRAPPIST')
              ? 10.6
              : cfg.planetLabel.includes('Kepler-186f')
                ? 12.6
                : cfg.planetLabel.includes('Super-Earth')
                  ? 13.8
                  : 12.2) +
          ((starSeed % 9) - 4) * 0.35;
        const orbitEcc = THREE.MathUtils.clamp(
          (cfg.planetLabel.includes('Super-Earth') ? 0.18 : 0.04) + (starSeed % 17) * 0.008,
          0.02,
          0.32
        );
        const orbitTiltZ = (((starSeed % 11) - 5) / 5) * 0.24;
        const orbitTiltX = cfg.inclinationOffset * 0.28;

        const sysKey = `${starId}:${cfg.planetLabel}:${orbitA.toFixed(2)}:${orbitEcc.toFixed(3)}:${orbitTiltX.toFixed(2)}`;
        if (sysKey !== lastTransitSysKey) {
          lastTransitSysKey = sysKey;

          // Update primary elliptical orbit curve
          const orbAttr = transitOrbitGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < ORBIT_SEGMENTS; i++) {
            const ang = (i / ORBIT_SEGMENTS) * Math.PI * 2;
            const rad = (orbitA * (1 - orbitEcc * orbitEcc)) / (1 + orbitEcc * Math.cos(ang));
            const px = Math.sin(ang) * rad;
            const pz = Math.cos(ang) * rad;
            const py = cfg.inclinationOffset * 2.8 + px * Math.sin(orbitTiltZ) + pz * Math.sin(orbitTiltX) * 0.25;
            transitOrbitPts[i * 3] = px;
            transitOrbitPts[i * 3 + 1] = py;
            transitOrbitPts[i * 3 + 2] = pz;
          }
          orbAttr.needsUpdate = true;

          // Configure 3 Keplerian companion exoplanets around this host star
          companionPlanets.forEach((cp, cIdx) => {
            const cA = orbitA * (0.58 + cIdx * 0.36) + ((starSeed + cIdx) % 3) * 0.6;
            const cEcc = 0.04 + ((starSeed + cIdx * 5) % 9) * 0.015;
            const cTilt = (cIdx === 1 ? -1 : 1) * (0.08 + ((starSeed + cIdx) % 4) * 0.05);
            const posA = cp.orbitGeo.getAttribute('position') as THREE.BufferAttribute;
            for (let k = 0; k < ORBIT_SEGMENTS; k++) {
              const a = (k / ORBIT_SEGMENTS) * Math.PI * 2;
              const r = (cA * (1 - cEcc * cEcc)) / (1 + cEcc * Math.cos(a));
              cp.orbitPositions[k * 3] = Math.sin(a) * r;
              cp.orbitPositions[k * 3 + 1] = Math.sin(a) * r * cTilt;
              cp.orbitPositions[k * 3 + 2] = Math.cos(a) * r;
            }
            posA.needsUpdate = true;
          });

          // Populate surrounding catalog stars in orbital neighborhood around this host star
          const allSim = simStarsRef.current;
          const totalPool = allSim.length;
          for (let nIdx = 0; nIdx < TRANSIT_NEIGHBORS; nIdx++) {
            const pick = totalPool > 0 ? allSim[(nIdx * 7 + starSeed) % totalPool] : null;
            const phi = (((nIdx * 137.508 + starSeed * 19) % 360) * Math.PI) / 180;
            const theta = Math.acos(1 - 2 * ((nIdx + 0.5) / TRANSIT_NEIGHBORS));
            const dist = 28 + ((nIdx * 23 + starSeed) % 52);
            _dummy.position.set(
              dist * Math.sin(theta) * Math.cos(phi),
              dist * Math.cos(theta) * 0.85,
              dist * Math.sin(theta) * Math.sin(phi)
            );
            _dummy.scale.setScalar(pick ? THREE.MathUtils.clamp(pick.scale * 0.85, 0.4, 1.5) : 0.7);
            _dummy.updateMatrix();
            transitNeighbors.setMatrixAt(nIdx, _dummy.matrix);
            if (pick) {
              transitNeighbors.setColorAt(nIdx, pick.color);
            } else {
              _colorTmp.set('#E2E8F0');
              transitNeighbors.setColorAt(nIdx, _colorTmp);
            }
          }
          transitNeighbors.instanceMatrix.needsUpdate = true;
          if (transitNeighbors.instanceColor) transitNeighbors.instanceColor.needsUpdate = true;
        }

        // Apply host star spectral color, radius scale, rotation, and barycentric wobble
        const starHex = star ? bpRpToStarColor(star.bp_rp) : '#FDE047';
        transitStarMat.color.set(starHex);
        transitCoronaMat.color.set(starHex);
        transitLight.color.set(starHex);
        transitStarMesh.scale.setScalar(starPhysScale);
        transitStarMesh.rotation.y = elapsed * (0.12 + Math.min(0.45, teff / 22000));

        const phase = transitPhaseRef.current;
        const rOrb = (orbitA * (1 - orbitEcc * orbitEcc)) / (1 + orbitEcc * Math.cos(phase));
        const px = Math.sin(phase) * rOrb;
        const pz = Math.cos(phase) * rOrb;
        const py =
          cfg.inclinationOffset * 2.8 + px * Math.sin(orbitTiltZ) + pz * Math.sin(orbitTiltX) * 0.25;

        // Barycentric reflex wobble centered symmetrically on origin (0, 0, 0) without static vertical offset
        const wobbleAmp = THREE.MathUtils.clamp(cfg.planetRadiusRatio * 0.16, 0.01, 0.05);
        const pyCentered = py - cfg.inclinationOffset * 2.8;
        transitStarMesh.position.set(-px * wobbleAmp, -pyCentered * wobbleAmp, -pz * wobbleAmp);
        transitCorona.position.copy(transitStarMesh.position);
        transitCorona.scale.setScalar(15.5 * starPhysScale);
        transitLight.position.copy(transitStarMesh.position);

        exoplanetGroup.position.set(px, py, pz);
        exoplanetGroup.scale.setScalar(cfg.planetRadiusRatio * Math.max(0.85, starPhysScale * 0.92));
        exoSphere.rotation.y = elapsed * (0.55 + cfg.orbitSpeed * 0.35);
        exoRings.visible = cfg.hasRings;
        exoAtmoMat.color.set(cfg.planetColor);

        // Animate companion exoplanets — synced to Comparative Overlay presets when active
        const cmpList = transitCompareConfigsRef.current.filter(
          (c) => c.planetLabel !== cfg.planetLabel
        );
        companionPlanets.forEach((cp, cIdx) => {
          const cmpCfg = cmpList[cIdx] ?? null;
          const cA = orbitA * (0.58 + cIdx * 0.36) + ((starSeed + cIdx) % 3) * 0.6;
          const cEcc = 0.04 + ((starSeed + cIdx * 5) % 9) * 0.015;
          const cTilt = cmpCfg
            ? cmpCfg.inclinationOffset * 0.32
            : (cIdx === 1 ? -1 : 1) * (0.08 + ((starSeed + cIdx) % 4) * 0.05);
          const keplerRate = cmpCfg
            ? cmpCfg.orbitSpeed / Math.max(0.2, cfg.orbitSpeed)
            : Math.pow(orbitA / cA, 1.5);
          const cAngle = cmpCfg
            ? phase * keplerRate
            : phase * keplerRate + (cIdx + 1) * 2.15 + (starSeed % 5) * 0.6;
          const cR = (cA * (1 - cEcc * cEcc)) / (1 + cEcc * Math.cos(cAngle));
          const cx = Math.sin(cAngle) * cR;
          const cz = Math.cos(cAngle) * cR;
          cp.mesh.position.set(cx, cmpCfg ? cmpCfg.inclinationOffset * 2.6 + cx * cTilt : cx * cTilt, cz);
          const cSize = cmpCfg
            ? cmpCfg.planetRadiusRatio * transitRadius * Math.max(0.85, starPhysScale * 0.92)
            : (0.28 + cIdx * 0.14) * starPhysScale;
          cp.mesh.scale.setScalar(cSize);
          if (cmpCfg) {
            cp.mat.color.set(cmpCfg.planetColor);
            (cp.orbitLine.material as THREE.LineBasicMaterial).color.set(cmpCfg.planetColor);
            (cp.orbitLine.material as THREE.LineBasicMaterial).opacity = 0.52;
          } else {
            cp.mat.color.set(compColors[cIdx]);
            (cp.orbitLine.material as THREE.LineBasicMaterial).color.set(compColors[cIdx]);
            (cp.orbitLine.material as THREE.LineBasicMaterial).opacity = 0.24;
          }
          cp.mesh.rotation.y = elapsed * (0.4 + cIdx * 0.2);
        });

        // Subtle orbital sky drift of surrounding neighbor stars (unique per star)
        transitNeighbors.rotation.y = elapsed * (0.008 + (starSeed % 5) * 0.003);

        const flux = computeTransitFlux(phase, cfg.planetRadiusRatio, cfg.inclinationOffset);
        transitCoronaMat.opacity = 0.88 - (1 - flux) * 4.5;
      } else {
        if (playingRef.current) {
          epochRef.current = (epochRef.current + delta * 14 * speedRef.current) % 500;
          if (Math.abs(epochRef.current - lastUiEpoch) > 1.5) {
            lastUiEpoch = epochRef.current;
            setEpochKyr(Math.round(epochRef.current));
          }
        }

        // Helical Solar Apex Motion & 3D Corkscrew Planetary Orbits (live custom mass physics!)
        const sunMass = sunMassMultRef.current;
        const keplerSolarSpeed = Math.sqrt(Math.max(0.15, sunMass));
        const solarRadiusShift = 1 / Math.pow(Math.max(0.2, sunMass), 0.14);
        const apexBob = Math.sin(elapsed * 0.6) * 0.35;

        if (sunMeshRef) {
          sunMeshRef.position.set(
            Math.cos(elapsed * 0.35) * 0.18,
            apexBob,
            Math.sin(elapsed * 0.35) * 0.18
          );
          sunMeshRef.scale.setScalar(Math.pow(Math.max(0.2, sunMass), 0.26));
          sunMeshRef.rotation.y = elapsed * 0.25;
        }
        if (sunCoronaRef && sunMeshRef) {
          sunCoronaRef.position.copy(sunMeshRef.position);
          const coronaScale = 7.8 * Math.pow(Math.max(0.2, sunMass), 0.32);
          sunCoronaRef.scale.set(coronaScale, coronaScale, 1);
          const coronaMat = sunCoronaRef.material as THREE.SpriteMaterial;
          if (sunMass < 0.7) {
            coronaMat.color.set('#EA580C');
          } else if (sunMass > 1.8) {
            coronaMat.color.set('#7DD3FC');
          } else {
            coronaMat.color.set('#FB923C');
          }
        }

        const planetPosMap = new Map<string, THREE.Vector3>();
        if (sunMeshRef) {
          planetPosMap.set('sun', sunMeshRef.position);
        }

        for (const p of animatedPlanets) {
          const pMassMult = planetMassMultsRef.current[p.body.id] ?? 1.0;
          const speedActive = playingRef.current ? speedRef.current : 0;
          p.phase += delta * p.body.orbitalSpeedRadPerSec * 0.52 * speedActive * keplerSolarSpeed;
          const r = p.body.orbitRadiusScene * solarRadiusShift;
          const inc = THREE.MathUtils.degToRad(p.body.inclinationDeg);
          const helixDepth = 9.5 + p.idx * 0.85;
          const headY =
            apexBob +
            Math.sin(p.phase * 2.0 + p.idx) * 0.34 +
            Math.cos(p.phase) * r * Math.sin(inc) * 0.32;

          p.planetGroup.position.set(
            Math.cos(p.phase) * r,
            headY,
            Math.sin(p.phase) * r
          );
          p.planetGroup.scale.setScalar(Math.pow(Math.max(0.1, pMassMult), 0.12));
          p.planetGroup.rotation.y += delta * 0.7;
          planetPosMap.set(p.body.id, p.planetGroup.position);

          if (p.moonGroup) {
            p.moonGroup.rotation.y += delta * 2.2 * speedActive * Math.sqrt(Math.max(0.1, pMassMult));
            p.moonGroup.position.y = Math.sin(p.phase * 5.5) * 0.16;
          }

          for (let k = 0; k < HELIX_PTS; k++) {
            const frac = k / (HELIX_PTS - 1);
            const ang = p.phase - frac * HELIX_TURNS;
            const hx = Math.cos(ang) * r;
            const hz = Math.sin(ang) * r;
            const hy =
              apexBob +
              Math.sin(ang * 2.0 + p.idx) * 0.34 +
              Math.cos(ang) * r * Math.sin(inc) * 0.32 -
              frac * helixDepth;
            const vIdx = k * 3;
            p.helixPositions[vIdx] = hx;
            p.helixPositions[vIdx + 1] = hy;
            p.helixPositions[vIdx + 2] = hz;
          }
          (p.helixGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        }

        // Animate all Space Satellites around their parent body (Earth, Sun, Mars, Jupiter)
        const satsVisible = showSatellitesRef.current;
        const agencyFilter = satelliteAgencyFilterRef.current;
        satellitesRoot.visible = satsVisible;
        const satPosMap = new Map<string, THREE.Vector3>();
        if (satsVisible) {
          const speedActive = playingRef.current ? speedRef.current : 0;
          for (const sat of animatedSatellites) {
            const matchAgency = agencyFilter === 'ALL' || sat.info.agency === agencyFilter;
            sat.group.visible = matchAgency;
            sat.orbitRing.visible = matchAgency;

            const parentPos = planetPosMap.get(sat.info.parentBodyId);
            const parentMassMult =
              sat.info.parentBodyId === 'sun'
                ? sunMass
                : planetMassMultsRef.current[sat.info.parentBodyId] ?? 1.0;
            const satKepler = Math.sqrt(Math.max(0.1, parentMassMult));

            sat.phase += delta * sat.info.orbitalSpeedRadPerSec * 0.55 * speedActive * satKepler;
            const incRad = THREE.MathUtils.degToRad(sat.info.inclinationDeg);
            const localR =
              sat.info.parentBodyId === 'sun'
                ? sat.info.orbitRadiusLocal * solarRadiusShift
                : sat.info.orbitRadiusLocal;
            const ox = Math.cos(sat.phase) * localR;
            const oz = Math.sin(sat.phase) * localR;
            const oy = Math.sin(sat.phase) * localR * Math.sin(incRad) * 0.45;

            if (parentPos) {
              sat.group.position.set(parentPos.x + ox, parentPos.y + oy, parentPos.z + oz);
              sat.orbitRing.position.copy(parentPos);
              if (sat.info.parentBodyId === 'sun') {
                sat.orbitRing.scale.setScalar(solarRadiusShift);
              } else {
                sat.orbitRing.scale.setScalar(1);
              }
            } else {
              sat.group.position.set(ox, oy, oz);
            }
            sat.group.rotation.y = -sat.phase + Math.PI / 2;
            satPosMap.set(sat.info.id, sat.group.position);
          }
        }

        // Update Persistent Orbital Trajectory Particle Trails for Selected Bodies
        particleTrailsGroup.visible = particleTrailsOnRef.current;
        if (particleTrailsOnRef.current) {
          const desired = trackedTrailsRef.current;
          for (let sIdx = 0; sIdx < MAX_TRAIL_SLOTS; sIdx++) {
            const slot = particleTrailSlots[sIdx];
            const target = desired[sIdx] ?? null;
            if (!target) {
              slot.key = null;
              slot.count = 0;
              slot.hasLast = false;
              slot.geo.setDrawRange(0, 0);
              continue;
            }
            if (slot.key !== target.key) {
              slot.key = target.key;
              slot.color.set(target.colorHex);
              slot.count = 0;
              slot.hasLast = false;
              slot.geo.setDrawRange(0, 0);
            }

            let foundPos = false;
            if (target.kind === 'planet') {
              const pPos = planetPosMap.get(target.id);
              if (pPos) {
                _vecA.copy(pPos);
                foundPos = true;
              }
            } else if (target.kind === 'satellite') {
              const sPos = satPosMap.get(target.id);
              if (sPos) {
                _vecA.copy(sPos);
                foundPos = true;
              }
            } else if (target.kind === 'star') {
              const st = simStarsRef.current.find((s) => s.record.source_id === target.id);
              if (st) {
                _vecA.copy(st.basePos).addScaledVector(st.velocityPerKyr, epochRef.current);
                foundPos = true;
              }
            }

            if (foundPos) {
              const minStep = target.kind === 'satellite' ? 0.04 : 0.08;
              if (!slot.hasLast || slot.lastSamplePos.distanceToSquared(_vecA) > minStep * minStep) {
                slot.lastSamplePos.copy(_vecA);
                slot.hasLast = true;
                const nextCount = Math.min(TRAIL_PARTICLES_PER_SLOT, slot.count + 1);
                // Shift trail tail backward by 1 particle so index 0 is always the glowing head
                if (nextCount > 1) {
                  slot.positions.copyWithin(3, 0, (nextCount - 1) * 3);
                }
                slot.positions[0] = _vecA.x;
                slot.positions[1] = _vecA.y;
                slot.positions[2] = _vecA.z;
                slot.count = nextCount;

                for (let k = 0; k < nextCount; k++) {
                  const fade = Math.pow(1 - k / Math.max(1, nextCount), 1.45);
                  const bright = 0.14 + fade * 0.96;
                  const cIdx = k * 3;
                  slot.colors[cIdx] = Math.min(1, slot.color.r * bright + fade * 0.2);
                  slot.colors[cIdx + 1] = Math.min(1, slot.color.g * bright + fade * 0.2);
                  slot.colors[cIdx + 2] = Math.min(1, slot.color.b * bright + fade * 0.2);
                }
                (slot.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
                (slot.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
                slot.geo.setDrawRange(0, nextCount);
              }
            }
          }
        }

        if (voyagerGroup) {
          voyagerGroup.rotation.y = elapsed * 0.35;
          voyagerGroup.position.y += Math.sin(elapsed * 1.4) * 0.015;
        }
        if (nebulaSpiritGroup) {
          nebulaSpiritGroup.rotation.y = -elapsed * 0.28;
          spiritRings.forEach((r, i) => {
            r.rotation.x += delta * (0.45 + i * 0.2);
            r.rotation.y += delta * (0.35 - i * 0.12);
          });
        }

        rangeRingGroup.rotation.y = elapsed * 0.035;

        // Animate XR Extra-Vision 3D Layers (completely distinct visuality over 3D Space)
        const xrOn = xrVisionActiveRef.current;
        const xrCfg = xrLayersRef.current;
        xrLatticeGroup.visible = xrOn && xrCfg.spatialGrid;
        if (xrLatticeGroup.visible) {
          xrCelestialSphere.rotation.y = elapsed * 0.04;
          xrLatticeGroup.rotation.y = -elapsed * 0.025;
        }

        const helixBoostOn = xrOn && xrCfg.helicalRibbons;
        xrHelixPulseGroup.visible = helixBoostOn;
        apexSpineMat.opacity = helixBoostOn ? 0.95 : 0.42;
        apexConeMat.opacity = helixBoostOn ? 1.0 : 0.72;
        if (helixBoostOn) {
          for (let hp = 0; hp < xrHelixPulses.length; hp++) {
            const pItem = xrHelixPulses[hp];
            const phaseT = (elapsed * 0.32 + hp / xrHelixPulses.length) % 1;
            pItem.mesh.position.y = -18 + phaseT * 27;
            pItem.mesh.scale.setScalar(0.35 + Math.sin(phaseT * Math.PI) * 1.45);
            pItem.mat.opacity = Math.sin(phaseT * Math.PI) * 0.68;
          }
        }

        const auraOn = xrOn && xrCfg.dopplerAura;
        xrDopplerAuras.visible = auraOn;
        if (auraOn) {
          const allSim = simStarsRef.current;
          const auraCount = Math.min(allSim.length, MAX_XR_AURA);
          xrDopplerAuras.count = auraCount;
          for (let aIdx = 0; aIdx < auraCount; aIdx++) {
            const s = allSim[aIdx];
            _vecA.copy(s.basePos).addScaledVector(s.velocityPerKyr, epochRef.current);
            const pulse = 0.72 + 0.75 * ((elapsed * 0.75 + aIdx * 0.17) % 1);
            _dummy.position.copy(_vecA);
            _dummy.lookAt(camera.position);
            _dummy.scale.setScalar(s.scale * pulse * 1.35);
            _dummy.updateMatrix();
            xrDopplerAuras.setMatrixAt(aIdx, _dummy.matrix);
            if (s.radialVelocityKms < -3) {
              _colorTmp.set('#38BDF8');
            } else if (s.radialVelocityKms > 3) {
              _colorTmp.set('#FB7185');
            } else {
              _colorTmp.set('#FDE047');
            }
            xrDopplerAuras.setColorAt(aIdx, _colorTmp);
          }
          xrDopplerAuras.instanceMatrix.needsUpdate = true;
          if (xrDopplerAuras.instanceColor) xrDopplerAuras.instanceColor.needsUpdate = true;
        }

        updateStarGeometryForEpoch(epochRef.current);

        // Live star focus trigger: locks onto the exact star ID even if simStars updates a tick later
        if (
          focusTriggerRef.current &&
          focusTriggerRef.current.seq !== lastHandledFocusSeq
        ) {
          const targetId = focusTriggerRef.current.star.source_id;
          const found = simStarsRef.current.find((s) => s.record.source_id === targetId);
          if (found) {
            lastHandledFocusSeq = focusTriggerRef.current.seq;
            activeFocusStarId = targetId;
            introSeqPhase = null;
            formationFlyRef.current = null;
            zoomTargetRadius = null;
            presetFlyPos = null;
          }
        }

        if (satelliteFlyIdRef.current) {
          introSeqPhase = null;
          const satTarget = animatedSatellites.find(
            (s) => s.info.id === satelliteFlyIdRef.current
          );
          if (satTarget) {
            _vecA.copy(satTarget.group.position);
            controls.target.lerp(_vecA, 1 - Math.exp(-6.5 * safeDelta));
            const flyDist = satTarget.info.parentBodyId === 'sun' ? 4.4 : 2.9;
            _vecB.set(_vecA.x + flyDist * 0.75, _vecA.y + flyDist * 0.45, _vecA.z + flyDist * 0.75);
            camera.position.lerp(_vecB, 1 - Math.exp(-5.0 * safeDelta));
            if (
              controls.target.distanceTo(_vecA) < 0.12 &&
              camera.position.distanceTo(_vecB) < 0.35
            ) {
              satelliteFlyIdRef.current = null;
            }
          } else {
            satelliteFlyIdRef.current = null;
          }
        } else if (planetFlyIdRef.current) {
          introSeqPhase = null;
          const pPos = planetPosMap.get(planetFlyIdRef.current);
          if (pPos) {
            _vecA.copy(pPos);
            controls.target.lerp(_vecA, 1 - Math.exp(-6.0 * safeDelta));
            _vecB.set(_vecA.x + 3.8, _vecA.y + 2.2, _vecA.z + 4.4);
            camera.position.lerp(_vecB, 1 - Math.exp(-4.5 * safeDelta));
            if (controls.target.distanceTo(_vecA) < 0.18 && camera.position.distanceTo(_vecB) < 0.45) {
              planetFlyIdRef.current = null;
            }
          } else {
            planetFlyIdRef.current = null;
          }
        } else if (formationFlyRef.current) {
          introSeqPhase = null;
          const targetPos = formationFlyRef.current;
          controls.target.lerp(targetPos, 1 - Math.exp(-4.5 * safeDelta));
          _vecB.copy(targetPos).multiplyScalar(0.55);
          _vecB.y += 8;
          camera.position.lerp(_vecB, 1 - Math.exp(-3.6 * safeDelta));
          if (controls.target.distanceTo(targetPos) < 0.6) {
            formationFlyRef.current = null;
          }
        } else if (activeFocusStarId) {
          const flyMatch = simStarsRef.current.find(
            (s) => s.record.source_id === activeFocusStarId
          );
          if (flyMatch) {
            _vecA.copy(flyMatch.basePos).addScaledVector(flyMatch.velocityPerKyr, epochRef.current);
            controls.target.lerp(_vecA, 1 - Math.exp(-6.5 * safeDelta));

            const flyDist = 8.5;
            _vecC.copy(_vecA).normalize();
            // Frame star cleanly from the Solar System line of sight + slight upward elevation
            _vecB.set(
              _vecA.x - _vecC.x * flyDist * 0.78 + _vecC.z * flyDist * 0.35,
              _vecA.y + flyDist * 0.32,
              _vecA.z - _vecC.z * flyDist * 0.78 - _vecC.x * flyDist * 0.35
            );
            camera.position.lerp(_vecB, 1 - Math.exp(-4.8 * safeDelta));
            if (
              controls.target.distanceTo(_vecA) < 0.14 &&
              camera.position.distanceTo(_vecB) < 0.45
            ) {
              activeFocusStarId = null;
            }
          } else {
            activeFocusStarId = null;
          }
        }

        // Exact 3D Pinpoint Reticle + projected DOM callout anchored onto selected star
        const sel = selectedStarRef.current;
        if (sel) {
          const match = simStarsRef.current.find((s) => s.record.source_id === sel.source_id);
          if (match) {
            _vecA.copy(match.basePos).addScaledVector(match.velocityPerKyr, epochRef.current);
            targetPinpointGroup.position.copy(_vecA);
            targetPinpointGroup.lookAt(camera.position);
            targetOuterRing.rotation.z = elapsed * 1.1;
            targetInnerRing.rotation.z = -elapsed * 1.65;
            targetPinpointGroup.visible = true;

            if (pinpointElRef.current) {
              _vecC.copy(_vecA).project(camera);
              const w = renderer.domElement.clientWidth || container.clientWidth;
              const h = renderer.domElement.clientHeight || container.clientHeight;
              if (_vecC.z < 1 && w > 0 && h > 0) {
                const px = (_vecC.x * 0.5 + 0.5) * w;
                const py = (-_vecC.y * 0.5 + 0.5) * h;
                pinpointElRef.current.style.opacity = '1';
                pinpointElRef.current.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
                const id = resolveStarIdentity(match.record);
                if (pinpointNameRef.current) pinpointNameRef.current.textContent = id.properName;
                if (pinpointMetaRef.current) {
                  pinpointMetaRef.current.textContent = `${id.spectralClass}-Class · ${formatLightYears(match.record.distance_pc)} · μ ${match.pmTotalMasYr.toFixed(1)} mas/yr`;
                }
              } else {
                pinpointElRef.current.style.opacity = '0';
              }
            }
          } else {
            targetPinpointGroup.visible = false;
            if (pinpointElRef.current) pinpointElRef.current.style.opacity = '0';
          }
        } else {
          targetPinpointGroup.visible = false;
          if (pinpointElRef.current) pinpointElRef.current.style.opacity = '0';
        }

        // 3D Proper Motion Vector Arrows (pmra, pmdec & millennia celestial-sphere trajectory)
        if (showPmArrowsRef.current) {
          const selMatch = sel
            ? simStarsRef.current.find((s) => s.record.source_id === sel.source_id) ?? null
            : null;
          if (selMatch) {
            selectedPmRig.updateRig(selMatch, epochRef.current, pmHorizonKyrRef.current, elapsed);
          } else {
            selectedPmRig.group.visible = false;
          }

          const hov = hoveredStarRef.current;
          const hovMatch =
            hov && (!sel || hov.source_id !== sel.source_id)
              ? simStarsRef.current.find((s) => s.record.source_id === hov.source_id) ?? null
              : null;
          if (hovMatch) {
            hoveredPmRig.updateRig(hovMatch, epochRef.current, pmHorizonKyrRef.current, elapsed);
          } else {
            hoveredPmRig.group.visible = false;
          }
        } else {
          selectedPmRig.group.visible = false;
          hoveredPmRig.group.visible = false;
        }

        // 3D Spectral Line Shift & Wavefront Animation on active target star
        const activeShiftZ = spectroShiftZRef.current;
        if (dopplerModeRef.current || Math.abs(activeShiftZ) > 0.004) {
          const targetRec = sel ?? hostStarRef.current ?? simStarsRef.current[0]?.record ?? null;
          const match = targetRec
            ? simStarsRef.current.find((s) => s.record.source_id === targetRec.source_id) ??
              simStarsRef.current[0]
            : simStarsRef.current[0];

          if (match) {
            dopplerGroup.visible = true;
            _vecA.copy(match.basePos).addScaledVector(match.velocityPerKyr, epochRef.current);
            _vecC.copy(_vecA).normalize(); // outward radial unit vector from Solar System

            const rv = match.radialVelocityKms;
            const totalZ = rv / SPEED_OF_LIGHT_KMS + activeShiftZ;
            const hasCosmoShift = Math.abs(activeShiftZ) > 0.004;
            const isBlue = hasCosmoShift ? totalZ < -0.004 : rv < -4;
            const isRed = hasCosmoShift ? totalZ > 0.004 : rv > 4;
            const dopplerHex = isBlue ? '#38BDF8' : isRed ? '#FB7185' : '#FFF4E0';

            // Line-of-sight beam between Solar System observer and inspected star
            dopplerLosPositions[0] = 0;
            dopplerLosPositions[1] = 0;
            dopplerLosPositions[2] = 0;
            dopplerLosPositions[3] = _vecA.x;
            dopplerLosPositions[4] = _vecA.y;
            dopplerLosPositions[5] = _vecA.z;
            (dopplerLosGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
            dopplerLosMat.color.set(dopplerHex);

            // Directional RV cone near star pointing inward (blueshift) or outward (redshift)
            const outwardDir = hasCosmoShift ? (totalZ >= 0 ? 1 : -1) : rv >= 0 ? 1 : -1;
            _vecB.copy(_vecC).multiplyScalar(outwardDir);
            dopplerCone.position.copy(_vecA).addScaledVector(_vecB, 2.2);
            _quatTmp.setFromUnitVectors(_upAxis, _vecB);
            dopplerCone.quaternion.copy(_quatTmp);
            dopplerConeMat.color.set(dopplerHex);
            dopplerCone.visible = hasCosmoShift || Math.abs(rv) > 1.5;

            // Compressed vs stretched wavefront pulse rings along line of sight toward Solar System
            const compression = hasCosmoShift
              ? THREE.MathUtils.clamp(totalZ * 1.4, -0.52, 0.72)
              : THREE.MathUtils.clamp(rv / 60, -0.48, 0.48);
            const spacing = 1.65 * (1 + compression);
            for (let wIdx = 0; wIdx < dopplerWaveRings.length; wIdx++) {
              const wr = dopplerWaveRings[wIdx];
              const pulseFrac = (elapsed * 0.65 + wIdx / dopplerWaveRings.length) % 1;
              const distTowardObserver = 0.6 + pulseFrac * spacing * 4.2;
              wr.mesh.position.copy(_vecA).addScaledVector(_vecC, -distTowardObserver);
              wr.mesh.lookAt(0, 0, 0);
              const ringScale = 0.45 + pulseFrac * 1.15;
              wr.mesh.scale.setScalar(ringScale);
              wr.mat.color.set(dopplerHex);
              wr.mat.opacity = (1 - pulseFrac) * 0.72;
            }

            // Repaint 3D spectrograph canvas plate only when inspected star, gain, or spectroShiftZ changes
            const plateKey = `${match.record.source_id}:${dopplerGainRef.current}:${activeShiftZ.toFixed(3)}`;
            if (plateKey !== lastSpecPlateKey) {
              lastSpecPlateKey = plateKey;
              const starLabel = resolveStarIdentity(match.record).properName;
              paintDopplerSpectrogramCanvas(
                specCanvas,
                starLabel,
                rv,
                dopplerGainRef.current,
                activeShiftZ
              );
              specTexture.needsUpdate = true;
            }
            specPlateMesh.position.copy(_vecA);
            specPlateMesh.position.y += 3.2;
            specPlateMesh.lookAt(camera.position);
          } else {
            dopplerGroup.visible = false;
          }
        } else {
          dopplerGroup.visible = false;
        }
      }

      if (
        (vrGalaxyActiveRef.current && vrStereoEnabledRef.current) ||
        renderer.xr.isPresenting
      ) {
        if (pinpointElRef.current) {
          pinpointElRef.current.style.opacity = '0';
        }
      }

      if (zoomTargetRadius !== null || presetFlyPos !== null || isFlyBusy) {
        const prevDamp = controls.enableDamping;
        controls.enableDamping = false;
        controls.update(safeDelta);
        controls.enableDamping = prevDamp;
      } else {
        controls.update(safeDelta);
      }
      if (renderer.xr.isPresenting) {
        renderer.render(scene, camera);
      } else if (vrGalaxyActiveRef.current && vrStereoEnabledRef.current) {
        stereoEffect.setEyeSeparation((vrIpdMmRef.current ?? 64) * 0.0018);
        stereoEffect.render(scene, camera);
      } else {
        renderer.render(scene, camera);
      }
    };

    launchXrRef.current = (xrMode: 'immersive-vr' | 'immersive-ar') => {
      if (currentXrSession) {
        void currentXrSession.end().catch(() => undefined);
        return;
      }
      if (!navXr) {
        onXrStatusChangeRef.current?.({
          vrSupported,
          arSupported,
          activeMode: null,
          message:
            'WebXR headset API not available in this browser — Dual-Eye Stereoscopic VR is active for any VR glasses or phone visor.',
        });
        return;
      }

      void navXr
        .isSessionSupported(xrMode)
        .then(async (supported) => {
          if (!supported) {
            onXrStatusChangeRef.current?.({
              vrSupported,
              arSupported,
              activeMode: null,
              message: `${xrMode === 'immersive-ar' ? 'XR AR Passthrough' : 'WebXR VR Headset'} is not supported on this device/browser — Dual-Eye VR Glasses mode remains active.`,
            });
            return;
          }
          const session = await navXr.requestSession(xrMode, {
            optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
          });
          currentXrSession = session;
          cancelAnimationFrame(frameId);
          clearTimeout(frameId);

          if (xrMode === 'immersive-ar') {
            scene.background = null;
            renderer.setClearAlpha(0);
          }

          await renderer.xr.setSession(session as unknown as XRSession);
          renderer.setAnimationLoop(() => {
            if (disposed) return;
            const dt = Math.min(clock.getDelta(), 0.1);
            stepScene(dt, clock.getElapsedTime());
          });

          onXrStatusChangeRef.current?.({
            vrSupported,
            arSupported,
            activeMode: xrMode,
            message:
              xrMode === 'immersive-ar'
                ? 'XR AR Passthrough session running on headset'
                : 'WebXR VR Headset session running',
          });

          session.addEventListener('end', () => {
            currentXrSession = null;
            renderer.setAnimationLoop(null);
            scene.background = new THREE.Color('#04040A');
            renderer.setClearAlpha(1);
            onXrStatusChangeRef.current?.({
              vrSupported,
              arSupported,
              activeMode: null,
              message: null,
            });
            if (!disposed) {
              onResize();
              frameId = requestAnimationFrame(tick);
            }
          });
        })
        .catch(() => {
          onXrStatusChangeRef.current?.({
            vrSupported,
            arSupported,
            activeMode: null,
            message:
              'Could not start WebXR session (browser/headset permission or iframe restriction) — use Dual-Eye VR Glasses mode.',
          });
        });
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();
      stepScene(delta, elapsed);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.setAnimationLoop(null);
      if (currentXrSession) {
        void currentXrSession.end().catch(() => undefined);
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('wheel', onCanvasWheel);
      steerHost.removeEventListener('pointerdown', onSteerPointerDown);
      steerHost.removeEventListener('pointermove', onSteerPointerMove);
      steerHost.removeEventListener('pointerleave', onSteerPointerLeave);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      currentExoTex.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [transitPhaseRef]);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#04040A] p-6 text-center text-sm text-[#FFF4E0]">
        {webglError}
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      className={`relative h-full w-full overflow-hidden ${
        xrTransparentBg ? 'bg-transparent' : 'bg-[#04040A]'
      }`}
    >
      <div ref={mountRef} className="h-full w-full" />

      {/* Projected Screen-Space Pinpoint Reticle Over Exact Selected Star */}
      <div
        ref={pinpointElRef}
        style={{ opacity: 0, left: 0, top: 0 }}
        className="pointer-events-none absolute z-10 transition-opacity duration-150"
      >
        <div className="relative flex items-center justify-center">
          <span className="h-9 w-9 rounded-full border border-sky-400/90 shadow-[0_0_12px_rgba(56,189,248,0.65)]" />
          <span className="absolute h-5 w-5 rotate-45 border border-amber-300/90" />
          <div className="absolute left-7 top-1/2 -translate-y-1/2 whitespace-nowrap rounded border border-sky-400/70 bg-[#080B16]/94 px-2 py-0.5 shadow-lg">
            <span
              ref={pinpointNameRef}
              className="block font-display text-[11px] font-semibold text-[#FFF4E0]"
            />
            <span
              ref={pinpointMetaRef}
              className="block font-mono text-[9px] tabular-nums text-sky-300"
            />
          </div>
        </div>
      </div>

      {/* Foreground Camera & Spectral Line Shift Controls (hidden in VR Glasses / XR Vision so their dedicated HUDs own the corners) */}
      {interactiveMode && !vrGalaxyActive && !xrVisionActive && (
        <div
          data-ui-dock="true"
          className="pointer-events-auto absolute top-2 right-2 z-20 flex flex-wrap items-center justify-end gap-0.5 sm:top-3 sm:right-3 sm:gap-1 rounded-lg border border-slate-700/80 bg-[#080B16]/92 p-0.5 sm:p-1 shadow-lg max-w-[calc(100%-16px)]"
        >
          {mode === 'universe' && (
            <>
              <button
                type="button"
                onClick={() => setShowPmArrows((v) => !v)}
                aria-label="Toggle 3D Proper Motion Vector Arrows"
                title="Render 3D proper motion vectors (pmra, pmdec) and projected millennia trajectory arcs on hovered or selected stars"
                className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showPmArrows
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-sky-300'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">PM Vectors</span>
                <span className="sm:hidden">PM</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDockOpen(true);
                  setDockTab('satellites');
                }}
                aria-label="Open Space Satellites catalog and information cards"
                title="Browse all space satellites (NASA, ISRO, SpaceX, Tesla, ESA, JAXA, CNSA, Roscosmos) and research center info boxes"
                className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  dockOpen && dockTab === 'satellites'
                    ? 'bg-purple-500 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-purple-300'
                }`}
              >
                <Satellite className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Satellites ({SPACE_SATELLITES.length})</span>
                <span className="md:hidden">Sats</span>
              </button>
              <button
                type="button"
                onClick={() => setDopplerMode((v) => !v)}
                aria-label="Toggle 3D Doppler Spectral Line Shift view"
                title="Visualize stellar radial velocity, wavefront shift, and optical absorption line shift"
                className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  dopplerMode
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-amber-300'
                }`}
              >
                <Activity className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Doppler Shift</span>
                <span className="sm:hidden">Doppler</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCursor360((v) => !v)}
            aria-label="Toggle cursor-steered 360-degree rotation"
            title="Move your cursor or finger across the scene to steer 360° around the universe"
            className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              cursor360
                ? 'bg-emerald-400 text-slate-950 font-semibold'
                : 'text-slate-200 hover:bg-slate-800 hover:text-emerald-300'
            }`}
          >
            <MousePointer2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Cursor 360°</span>
            <span className="sm:hidden">Cursor</span>
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate360((v) => !v)}
            aria-label="Toggle 360-degree auto-spin"
            title="Auto-rotate 360° around the animated 3D space"
            className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              autoRotate360
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'text-slate-200 hover:bg-slate-800 hover:text-sky-300'
            }`}
          >
            <Rotate3d className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">360° Spin</span>
            <span className="sm:hidden">360°</span>
          </button>
          <button
            type="button"
            onClick={() => zoomControlRef.current?.(0.72)}
            aria-label="Zoom in 3D view"
            title="Zoom in"
            className="rounded px-1.5 sm:px-2 py-1 text-slate-200 transition-colors hover:bg-slate-800 hover:text-sky-300"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomControlRef.current?.(1.38)}
            aria-label="Zoom out 3D view"
            title="Zoom out"
            className="rounded px-1.5 sm:px-2 py-1 text-slate-200 transition-colors hover:bg-slate-800 hover:text-sky-300"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          {mode === 'universe' && (
            <button
              type="button"
              onClick={() => {
                onSelectStar(null);
                onSelectFormation(null);
                setSelectedPlanet(null);
                setSelectedSatellite(null);
                zoomControlRef.current?.('reset');
              }}
              aria-label="Center star view on the Sun showing surrounding cluster"
              title="Center directly on the Sun with full surrounding star cluster"
              className="inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-400/20 hover:text-amber-100 whitespace-nowrap shrink-0"
            >
              <Sun className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden sm:inline">Sun Center</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => zoomControlRef.current?.('reset')}
            aria-label="Reset camera zoom"
            title="Reset zoom"
            className="inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-[#FFF4E0] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      )}

      {/* Top-Left Optical Spectral Line Shift Readout (when Doppler Shift or SpectroShift Redshift is active) */}
      {interactiveMode && mode === 'universe' && (dopplerMode || Math.abs(spectroShiftZ) > 0.004) && (() => {
        const target = selectedStar ?? hostStar ?? stars[0] ?? null;
        if (!target) return null;
        const identity = resolveStarIdentity(target);
        const rv = getStarRadialVelocityKms(target);
        const hasCosmoShift = Math.abs(spectroShiftZ) > 0.004;
        const z = rv / SPEED_OF_LIGHT_KMS + spectroShiftZ;
        const isBlue = hasCosmoShift ? z < -0.004 : rv < -4;
        const isRed = hasCosmoShift ? z > 0.004 : rv > 4;
        const haObserved = 656.28 * (1 + z);
        const deltaHaNm = haObserved - 656.28;
        const deltaHaPm = deltaHaNm * 1000;
        const relBeta = ((1 + z) ** 2 - 1) / ((1 + z) ** 2 + 1);

        return (
          <div
            data-ui-dock="true"
            aria-label="Stellar Spectral Line Shift Readout"
            className={`pointer-events-auto absolute left-2 sm:left-3 z-20 max-h-[calc(100%-72px)] w-[min(330px,calc(100%-16px))] overflow-y-auto rounded-xl border border-slate-700/85 bg-[#080B16]/94 p-2.5 sm:p-3 text-xs shadow-xl ${
              observationBand !== 'natural' ? 'top-20 md:top-12' : 'top-12 md:top-3'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">
                  {hasCosmoShift ? 'SpectroShift Redshift' : 'Optical Spectrograph'} · {identity.spectralClass}-Class
                </div>
                <div className="truncate font-display text-sm font-semibold text-[#FFF4E0]">
                  {identity.properName}
                </div>
              </div>
              <span
                className={`font-mono text-[11px] font-semibold whitespace-nowrap ${
                  isBlue ? 'text-sky-300' : isRed ? 'text-rose-300' : 'text-slate-300'
                }`}
              >
                {isBlue ? '◀ Blueshift' : isRed ? '▶ Redshift' : '● Rest Frame'}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[11px] tabular-nums">
              <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                <div className="text-[10px] text-slate-400">
                  {hasCosmoShift ? 'Recession v' : 'Radial Vel'}
                </div>
                <div
                  className={`font-semibold ${
                    isBlue ? 'text-sky-300' : isRed ? 'text-rose-300' : 'text-[#FFF4E0]'
                  }`}
                >
                  {hasCosmoShift
                    ? `${relBeta >= 0 ? '+' : ''}${(relBeta * 100).toFixed(1)}% c`
                    : `${rv >= 0 ? '+' : ''}${rv.toFixed(1)} km/s`}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                <div className="text-[10px] text-slate-400">
                  {hasCosmoShift ? 'Redshift z' : 'Doppler z'}
                </div>
                <div className="font-semibold text-[#FFF4E0]">
                  {hasCosmoShift
                    ? `${z >= 0 ? '+' : ''}${z.toFixed(3)}`
                    : `${z >= 0 ? '+' : ''}${(z * 1e4).toFixed(2)}×10⁻⁴`}
                </div>
              </div>
              <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                <div className="text-[10px] text-slate-400">Hα Δλ</div>
                <div
                  className={`font-semibold ${
                    isBlue ? 'text-sky-300' : isRed ? 'text-rose-300' : 'text-[#FFF4E0]'
                  }`}
                >
                  {hasCosmoShift
                    ? `${deltaHaNm >= 0 ? '+' : ''}${deltaHaNm.toFixed(1)} nm`
                    : `${deltaHaPm >= 0 ? '+' : ''}${deltaHaPm.toFixed(1)} pm`}
                </div>
              </div>
            </div>

            <div className="mt-2 space-y-1.5">
              <div className="text-[10px] text-slate-400">
                Doppler Shift Visualizer · Wavefront &amp; EM Frequency
              </div>
              <canvas
                ref={dopplerVizCanvasRef}
                className="h-[76px] w-full rounded border border-slate-800 bg-[#04060D]"
                aria-label="Live animated Doppler wavefront compression and wavelength visualizer"
              />
            </div>

            {/* Interactive Visible Spectrum Bar (Rest dashed vs Shifted dark absorption lines) */}
            <div className="mt-2 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Rest (dashed) vs Shifted Lines</span>
                {!hasCosmoShift && (
                  <div className="flex items-center gap-0.5 rounded border border-slate-800 bg-[#04060D] p-0.5 font-mono">
                    {([1, 250, 1000] as const).map((gain) => (
                      <button
                        key={gain}
                        type="button"
                        onClick={() => setDopplerVisualGain(gain)}
                        title={
                          gain === 1
                            ? 'True astronomical shift scale'
                            : `${gain}× exaggerated optical slit displacement`
                        }
                        className={`rounded px-1.5 py-0.5 text-[9px] transition-colors ${
                          dopplerVisualGain === gain
                            ? 'bg-amber-400 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-[#FFF4E0]'
                        }`}
                      >
                        {gain === 1 ? 'True' : `${gain}×`}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <svg
                viewBox="0 0 300 44"
                className="w-full rounded border border-slate-800 bg-[#04060D]"
                role="img"
                aria-label="Visible spectral absorption lines showing Doppler shift"
              >
                <defs>
                  <linearGradient id="doppler-vis-spec" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#3B0764" />
                    <stop offset="16%" stopColor="#4F46E5" />
                    <stop offset="34%" stopColor="#0284C7" />
                    <stop offset="52%" stopColor="#16A34A" />
                    <stop offset="70%" stopColor="#EAB308" />
                    <stop offset="86%" stopColor="#EA580C" />
                    <stop offset="100%" stopColor="#991B1B" />
                  </linearGradient>
                </defs>
                <rect x="6" y="4" width="288" height="24" rx="2" fill="url(#doppler-vis-spec)" />
                {SPECTRAL_LINES.map((line) => {
                  const maxNm = hasCosmoShift ? 960 : 710;
                  const mapNm = (nm: number) =>
                    6 + Math.max(0.02, Math.min(0.98, (nm - 370) / (maxNm - 370))) * 288;
                  const rx = mapNm(line.restNm);
                  const sx = mapNm(
                    hasCosmoShift ? line.restNm * (1 + z) : line.restNm * (1 + z * dopplerVisualGain)
                  );
                  return (
                    <g key={line.id}>
                      <line
                        x1={rx}
                        y1="2"
                        x2={rx}
                        y2="30"
                        stroke="#FFF4E0"
                        strokeOpacity="0.65"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                      <rect x={sx - 1.5} y="4" width="3" height="24" fill="#04040A" />
                      <text
                        x={Math.max(12, Math.min(286, sx))}
                        y="40"
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="8"
                        fontFamily="monospace"
                      >
                        {line.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
              <span>Hα Rest 656.28 nm</span>
              <span className="text-[#FFF4E0]">Obs {haObserved.toFixed(4)} nm</span>
            </div>
          </div>
        );
      })()}

      {interactiveMode && mode === 'universe' && (
        <>
          {/* Hover Preview: Satellite Small Information Box OR Star Proper Motion Vector Preview */}
          {(hoveredSatellite || hoveredLabel || hoveredStar) &&
            !selectedFormation &&
            !selectedPlanet &&
            !selectedSatellite && (
              <div className="pointer-events-none absolute top-14 right-3 z-20 max-w-[300px] rounded-xl border border-slate-700/80 bg-[#080B16]/96 px-3 py-2.5 text-xs shadow-xl">
                {hoveredSatellite ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-medium">
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ color: AGENCY_COLORS[hoveredSatellite.agency] }}
                      >
                        <Satellite className="h-3 w-3 shrink-0" />
                        <span>{hoveredSatellite.agency}</span>
                      </span>
                      <span className="text-slate-400">{hoveredSatellite.status}</span>
                    </div>
                    <div className="mt-0.5 font-display text-[13px] font-semibold text-[#FFF4E0]">
                      {hoveredSatellite.name}
                    </div>
                    <div className="font-mono text-[10px] text-sky-300 truncate">
                      Model: {hoveredSatellite.modelName}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400 truncate">
                      {hoveredSatellite.researchCenter}
                    </div>
                    <div className="mt-1 font-mono text-[10px] tabular-nums text-amber-300">
                      {hoveredSatellite.orbitRegime} · {hoveredSatellite.altitudeOrDistance}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300">
                      {hoveredSatellite.summary}
                    </p>
                    <div className="mt-1 text-[10px] text-sky-400">
                      Click spacecraft to lock camera &amp; open full info card
                    </div>
                  </>
                ) : hoveredLabel ? (
                  <div className="font-medium text-[#FFF4E0]">
                    Click to inspect: <span className="text-orange-300">{hoveredLabel}</span>
                  </div>
                ) : hoveredStar ? (
                  <>
                    {(() => {
                      const id = resolveStarIdentity(hoveredStar);
                      const pm = getStarProperMotionMetrics(hoveredStar);
                      const driftStr = formatAngularShiftForMillennia(pm.pmTotal, pmHorizonKyr);
                      return (
                        <>
                          <div className="font-semibold text-sky-300 truncate">
                            {id.properName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {id.spectralClass}-Class · {id.agencies.slice(0, 2).join(' · ')}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-300 font-mono tabular-nums">
                            {formatLightYears(hoveredStar.distance_pc)} ·{' '}
                            {estimateStarTemperatureK(hoveredStar).toLocaleString()} K ·{' '}
                            {formatLuminositySolar(estimateStarLuminositySolar(hoveredStar))}
                          </div>
                          {showPmArrows && (
                            <div className="mt-1.5 rounded-lg border border-slate-800 bg-[#04060D] px-2 py-1.5 font-mono text-[10px] tabular-nums">
                              <div className="flex items-center justify-between text-amber-300">
                                <span>3D Proper Motion</span>
                                <span>
                                  μ {pm.pmTotal.toFixed(1)} mas/yr · PA {Math.round(pm.paDeg)}°
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center justify-between text-[10px]">
                                <span className="text-sky-300">
                                  pmra {pm.pmRa >= 0 ? '+' : ''}
                                  {pm.pmRa.toFixed(1)}
                                </span>
                                <span className="text-orange-300">
                                  pmdec {pm.pmDec >= 0 ? '+' : ''}
                                  {pm.pmDec.toFixed(1)}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[9px] text-slate-400">
                                +{pmHorizonKyr}k yr celestial-sphere drift: {driftStr}
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </>
                ) : null}
              </div>
            )}

          {/* Concise Constellation Mythology, Planet (with Mass Slider), & Satellite Information Box */}
          {(selectedFormation || selectedPlanet || selectedSatellite) && (
            <div
              data-ui-dock="true"
              className="pointer-events-auto absolute top-14 right-3 z-30 w-[min(355px,92%)] rounded-xl border border-slate-700/90 bg-[#080B16]/96 p-3.5 text-xs shadow-xl"
            >
              {selectedSatellite ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                        <Satellite
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: AGENCY_COLORS[selectedSatellite.agency] }}
                        />
                        <span style={{ color: AGENCY_COLORS[selectedSatellite.agency] }}>
                          {selectedSatellite.agency}
                          {selectedSatellite.partnerAgencies?.length
                            ? ` / ${selectedSatellite.partnerAgencies.join(' · ')}`
                            : ''}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">{selectedSatellite.status}</span>
                      </div>
                      <h4 className="mt-0.5 font-display text-sm font-semibold text-[#FFF4E0]">
                        {selectedSatellite.name}
                      </h4>
                      <div className="mt-0.5 font-mono text-[10px] text-sky-300">
                        Model: {selectedSatellite.modelName}
                      </div>
                      {selectedSatellite.catalogId && (
                        <div className="mt-0.5 font-mono text-[9px] text-slate-400">
                          {selectedSatellite.catalogId}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSatellite(null)}
                      aria-label="Close satellite info"
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-[#FFF4E0]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[10px] tabular-nums">
                    <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                      <div className="text-slate-400">Orbit Regime</div>
                      <div className="text-[#FFF4E0] truncate" title={selectedSatellite.orbitRegime}>
                        {selectedSatellite.orbitRegime}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                      <div className="text-slate-400">Altitude / Dist</div>
                      <div className="text-sky-300 truncate" title={selectedSatellite.altitudeOrDistance}>
                        {selectedSatellite.altitudeOrDistance}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                      <div className="text-slate-400">Launch · Mass</div>
                      <div className="text-amber-300 truncate">
                        {selectedSatellite.launchYear} · {selectedSatellite.massKg}
                      </div>
                    </div>
                    <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                      <div className="text-slate-400">Power</div>
                      <div className="text-emerald-300 truncate" title={selectedSatellite.powerSpec}>
                        {selectedSatellite.powerSpec}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] text-slate-400">
                    <span className="font-medium text-slate-300">Research Center: </span>
                    {selectedSatellite.researchCenter}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    <span className="font-medium text-slate-300">Instruments: </span>
                    {selectedSatellite.primaryInstrument}
                  </div>

                  <p className="mt-2 leading-relaxed text-slate-200">
                    {selectedSatellite.summary}
                  </p>
                  <div className="mt-2 rounded-lg border border-slate-800 bg-[#04060D] p-2 text-[11px] leading-relaxed text-sky-200">
                    <span className="font-semibold text-sky-300">Mission Highlight: </span>
                    {selectedSatellite.scientificHighlight}
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        satelliteFlyIdRef.current = selectedSatellite.id;
                      }}
                      className="rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25"
                    >
                      Focus Camera
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const pool =
                          satelliteAgencyFilter === 'ALL'
                            ? SPACE_SATELLITES
                            : SPACE_SATELLITES.filter((s) => s.agency === satelliteAgencyFilter);
                        const idx = pool.findIndex((s) => s.id === selectedSatellite.id);
                        const next = pool[(idx + 1) % pool.length];
                        setSelectedSatellite(next);
                        satelliteFlyIdRef.current = next.id;
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-[#FFF4E0] hover:bg-slate-700"
                    >
                      <Satellite className="h-3 w-3 text-sky-300" />
                      <span>Next Satellite</span>
                    </button>
                  </div>
                </>
              ) : selectedFormation ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-purple-300">
                        <BookOpen className="h-3.5 w-3.5 text-orange-400" />
                        <span>{selectedFormation.culture}</span>
                      </div>
                      <h4 className="mt-0.5 font-display text-sm font-semibold text-[#FFF4E0]">
                        {selectedFormation.name} ·{' '}
                        <span className="text-orange-300">{selectedFormation.subtitle}</span>
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectFormation(null)}
                      aria-label="Close story card"
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-[#FFF4E0]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2 leading-relaxed text-slate-200">
                    {selectedFormation.mythShort}
                  </p>
                  <div className="mt-2 rounded-lg border border-slate-800 bg-[#04060D] p-2 text-[11px] leading-relaxed text-sky-200">
                    <span className="font-semibold text-sky-300">Science Note: </span>
                    {selectedFormation.scienceTip}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    {onPlayConstellation && (
                      <button
                        type="button"
                        onClick={() => onPlayConstellation(selectedFormation)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          activeAudioFormationId === selectedFormation.id
                            ? 'border-sky-400/75 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700 bg-[#04060D] text-[#FFF4E0] hover:border-sky-400/60'
                        }`}
                      >
                        {activeAudioFormationId === selectedFormation.id ? (
                          <>
                            <VolumeX className="h-3.5 w-3.5 text-sky-300" />
                            <span>Mute Constellation</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5 text-sky-300" />
                            <span>Hear Constellation</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const idx = CELESTIAL_FORMATIONS.findIndex(
                          (c) => c.id === selectedFormation.id
                        );
                        const next =
                          CELESTIAL_FORMATIONS[(idx + 1) % CELESTIAL_FORMATIONS.length];
                        onSelectFormation(next);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-[#FFF4E0] hover:bg-slate-700 ml-auto"
                    >
                      <Sparkles className="h-3 w-3 text-orange-300" />
                      <span>Next Story</span>
                    </button>
                  </div>
                </>
              ) : selectedPlanet ? (
                (() => {
                  const isSun = selectedPlanet.id === 'sun';
                  const curMult = isSun
                    ? sunMassMult
                    : planetMassMults[selectedPlanet.id] ?? 1.0;
                  const liveEscKms = selectedPlanet.escapeVelocityKms * Math.sqrt(curMult);
                  const liveGravMs2 = selectedPlanet.surfaceGravityMs2 * curMult;
                  const liveOrbKms = isSun
                    ? selectedPlanet.orbitalVelocityKms
                    : selectedPlanet.orbitalVelocityKms * Math.sqrt(sunMassMult);

                  return (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-medium text-orange-300">
                            {selectedPlanet.category} · {selectedPlanet.surfaceTemp}
                          </div>
                          <h4 className="mt-0.5 font-display text-sm font-semibold text-[#FFF4E0]">
                            {selectedPlanet.name}
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPlanet(null)}
                          aria-label="Close planet info"
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-[#FFF4E0]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="mt-2 leading-relaxed text-slate-200">
                        {selectedPlanet.summary}
                      </p>

                      {/* Inline Custom Mass Slider for Selected Celestial Body */}
                      <div className="mt-2 rounded-lg border border-slate-800 bg-[#04060D] p-2">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-medium text-sky-300">
                            Custom {isSun ? 'Solar' : selectedPlanet.name} Mass
                          </span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {curMult.toFixed(2)}× {isSun ? 'M☉' : 'M₀'}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={isSun ? 0.2 : 0.1}
                          max={isSun ? 5.0 : 10.0}
                          step={0.05}
                          value={curMult}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (isSun) {
                              setSunMassMult(v);
                            } else {
                              setPlanetMassMults((prev) => ({
                                ...prev,
                                [selectedPlanet.id]: v,
                              }));
                            }
                          }}
                          className="mt-1 w-full accent-sky-400 cursor-pointer"
                        />
                        <div className="mt-1 grid grid-cols-3 gap-1 font-mono text-[10px] tabular-nums text-slate-300">
                          <span>g: {liveGravMs2.toFixed(1)} m/s²</span>
                          <span>vₑ: {liveEscKms.toFixed(1)} km/s</span>
                          <span>vₒ: {liveOrbKms.toFixed(1)} km/s</span>
                        </div>
                      </div>

                      <div className="mt-2 rounded-lg border border-slate-800 bg-[#04060D] p-2 text-[11px] leading-relaxed text-orange-200">
                        <span className="font-semibold text-orange-300">Fun Fact: </span>
                        {selectedPlanet.funFact}
                      </div>
                      {onInspectInGravityWell && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => onInspectInGravityWell(selectedPlanet.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-sky-400"
                          >
                            <span>Explore in Gravity Well</span>
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()
              ) : null}
            </div>
          )}

          {/* Collapsible Tabbed Bottom Controls Dock inside 3D stage */}
          {!suppressBottomDock && (
            <div
              data-ui-dock="true"
              className="pointer-events-auto absolute bottom-2 left-1/2 z-20 w-[min(780px,96%)] -translate-x-1/2"
            >
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setDockOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-700/80 bg-[#080B16]/95 px-3.5 py-1 text-[11px] font-medium text-slate-200 hover:text-[#FFF4E0]"
                >
                  {dockOpen ? (
                    <>
                      <ChevronDown className="h-3 w-3" />
                      <span>Hide Space Controls</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3 w-3" />
                      <span>Trails · Mass Sliders · Satellites ({SPACE_SATELLITES.length})</span>
                    </>
                  )}
                </button>
              </div>

              {dockOpen && (
                <div className="space-y-2 rounded-xl border border-slate-700/80 bg-[#080B16]/95 px-3.5 py-2.5 text-xs shadow-xl">
                  {/* Compact Dock Sub-Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
                      {(
                        [
                          { id: 'orbit', label: 'Orbit & Trails' },
                          { id: 'mass', label: 'Mass Sliders' },
                          { id: 'satellites', label: `Satellites (${SPACE_SATELLITES.length})` },
                          { id: 'lore', label: 'Sky Stories' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDockTab(tab.id)}
                          className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                            dockTab === tab.id
                              ? 'bg-sky-500 text-slate-950 font-semibold'
                              : 'text-slate-300 hover:text-[#FFF4E0]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setParticleTrailsOn((v) => !v)}
                        className={`rounded border px-2 py-0.5 transition-colors whitespace-nowrap ${
                          particleTrailsOn
                            ? 'border-sky-400/70 bg-sky-500/18 text-sky-200'
                            : 'border-slate-800 bg-[#04060D] text-slate-400'
                        }`}
                      >
                        Particle Trails {particleTrailsOn ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => clearParticleTrailsRef.current?.()}
                        title="Clear accumulated orbital particle trails"
                        className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#04060D] px-2 py-0.5 text-slate-300 hover:border-slate-600 hover:text-[#FFF4E0]"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Clear</span>
                      </button>
                    </div>
                  </div>

                  {/* TAB 1: Orbit Time & Persistent Particle Trails */}
                  {dockTab === 'orbit' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPlaying((p) => !p)}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1 font-semibold text-slate-950 hover:bg-sky-400"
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
                          <button
                            type="button"
                            onClick={() => {
                              epochRef.current = 0;
                              setEpochKyr(0);
                              rebuildDataRef.current?.();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-1 text-slate-200 hover:border-slate-600"
                          >
                            <RotateCcw className="h-3 w-3" />
                            <span>Today</span>
                          </button>
                        </div>

                        <label className="flex flex-1 min-w-[120px] items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-sky-300 whitespace-nowrap">
                            +{epochKyr}k yrs
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={500}
                            step={1}
                            value={epochKyr}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              epochRef.current = v;
                              setEpochKyr(v);
                              rebuildDataRef.current?.();
                            }}
                            className="w-full accent-sky-400 cursor-pointer"
                          />
                        </label>

                        <label className="flex flex-1 min-w-[120px] items-center gap-2">
                          <span className="font-mono text-[11px] tabular-nums text-orange-300 whitespace-nowrap">
                            {telescopeRangePc >= 5000
                              ? 'All Stars'
                              : `${Math.round(telescopeRangePc * 3.26)} ly`}
                          </span>
                          <input
                            type="range"
                            min={15}
                            max={1000}
                            step={5}
                            value={Math.min(telescopeRangePc, 1000)}
                            onChange={(e) => onRangeChange(Number(e.target.value))}
                            className="w-full accent-orange-400 cursor-pointer"
                          />
                        </label>

                        <div className="flex flex-wrap items-center gap-1">
                          {[1, 4, 10].map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => setTimeSpeed(spd)}
                              className={`rounded border px-2 py-0.5 font-mono text-[11px] ${
                                timeSpeed === spd
                                  ? 'border-sky-400 bg-sky-400/20 text-[#FFF4E0]'
                                  : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
                              }`}
                            >
                              {spd}×
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setShowTrajectories((v) => !v)}
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              showTrajectories
                                ? 'border-orange-400/60 bg-orange-400/15 text-orange-200'
                                : 'border-slate-800 bg-[#04060D] text-slate-400'
                            }`}
                          >
                            All Vectors
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowPmArrows((v) => !v)}
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              showPmArrows
                                ? 'border-sky-400/70 bg-sky-500/18 text-sky-200'
                                : 'border-slate-800 bg-[#04060D] text-slate-400'
                            }`}
                          >
                            3D PM Arrows
                          </button>
                        </div>
                      </div>

                      {/* Proper Motion Millennia Horizon & Axis Legend */}
                      {showPmArrows && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5 text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="text-slate-400">PM Millennia Arc:</span>
                            {([25, 100, 250, 500] as const).map((kyr) => (
                              <button
                                key={kyr}
                                type="button"
                                onClick={() => setPmHorizonKyr(kyr)}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                                  pmHorizonKyr === kyr
                                    ? 'border-amber-400 bg-amber-400/20 text-[#FFF4E0]'
                                    : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
                                }`}
                              >
                                +{kyr}k yr
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center gap-2.5 font-mono text-[10px]">
                            <span className="inline-flex items-center gap-1 text-sky-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                              pmra (E/W)
                            </span>
                            <span className="inline-flex items-center gap-1 text-orange-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                              pmdec (N/S)
                            </span>
                            <span className="inline-flex items-center gap-1 text-amber-300">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                              Resultant Arc
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Persistent Particle Trail Body Picker */}
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-1.5 text-[11px]">
                        <span className="text-slate-400">Active Particle Trails:</span>
                        {trackedTrails.map((t) => (
                          <button
                            key={t.key}
                            type="button"
                            onClick={() =>
                              setTrackedTrails((prev) => prev.filter((item) => item.key !== t.key))
                            }
                            title="Click to remove this body's persistent trail"
                            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-[#04060D] px-2 py-0.5 text-slate-200 hover:border-rose-400/60"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: t.colorHex }}
                            />
                            <span className="max-w-[115px] truncate">{t.label}</span>
                            <X className="h-2.5 w-2.5 text-slate-400" />
                          </button>
                        ))}
                        {SOLAR_SYSTEM_BODIES.filter((b) => b.id !== 'sun')
                          .slice(0, 5)
                          .map((b) => {
                            const key = `planet:${b.id}`;
                            if (trackedTrails.some((t) => t.key === key)) return null;
                            return (
                              <button
                                key={`add-${b.id}`}
                                type="button"
                                onClick={() =>
                                  registerTrailTarget({
                                    key,
                                    kind: 'planet',
                                    id: b.id,
                                    label: b.name,
                                    colorHex: b.colorHex,
                                  })
                                }
                                className="rounded border border-slate-800 bg-[#04060D] px-2 py-0.5 text-slate-400 hover:border-sky-400/60 hover:text-sky-200"
                              >
                                + {b.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* TAB 2: Custom Mass Sliders (Live Solar & Planetary Keplerian Gravity) */}
                  {dockTab === 'mass' &&
                    (() => {
                      const activeBody =
                        SOLAR_SYSTEM_BODIES.find((b) => b.id === massSliderBodyId) ??
                        SOLAR_SYSTEM_BODIES[3];
                      const pMult = planetMassMults[activeBody.id] ?? 1.0;
                      const liveOrbSpeed = activeBody.orbitalVelocityKms * Math.sqrt(sunMassMult);
                      const liveEsc = activeBody.escapeVelocityKms * Math.sqrt(pMult);
                      const liveGrav = activeBody.surfaceGravityMs2 * pMult;

                      return (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="inline-flex items-center gap-1.5 font-medium text-amber-300">
                                  <Gauge className="h-3.5 w-3.5" />
                                  <span>Sun Mass (Central Pull)</span>
                                </span>
                                <span className="font-mono tabular-nums text-[#FFF4E0]">
                                  {sunMassMult.toFixed(2)}× M☉
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={5.0}
                                step={0.05}
                                value={sunMassMult}
                                onChange={(e) => setSunMassMult(Number(e.target.value))}
                                className="mt-1.5 w-full accent-amber-400 cursor-pointer"
                              />
                              <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-slate-400">
                                <span>Kepler ω: {Math.sqrt(sunMassMult).toFixed(2)}×</span>
                                <span>{activeBody.name} vₒ: {liveOrbSpeed.toFixed(1)} km/s</span>
                              </div>
                            </div>

                            <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-medium text-sky-300">
                                  {activeBody.name} Mass
                                </span>
                                <span className="font-mono tabular-nums text-[#FFF4E0]">
                                  {pMult.toFixed(2)}× ({(activeBody.massRelativeEarth * pMult).toFixed(2)} M⊕)
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={10.0}
                                step={0.05}
                                value={pMult}
                                onChange={(e) =>
                                  setPlanetMassMults((prev) => ({
                                    ...prev,
                                    [activeBody.id]: Number(e.target.value),
                                  }))
                                }
                                className="mt-1.5 w-full accent-sky-400 cursor-pointer"
                              />
                              <div className="mt-1 flex justify-between font-mono text-[10px] tabular-nums text-slate-400">
                                <span>g: {liveGrav.toFixed(1)} m/s²</span>
                                <span>vₑ: {liveEsc.toFixed(1)} km/s</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1">
                              {SOLAR_SYSTEM_BODIES.filter((b) => b.id !== 'sun').map((b) => (
                                <button
                                  key={`mass-pick-${b.id}`}
                                  type="button"
                                  onClick={() => {
                                    setMassSliderBodyId(b.id);
                                    setSelectedPlanet(b);
                                    planetFlyIdRef.current = b.id;
                                  }}
                                  className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                                    massSliderBodyId === b.id
                                      ? 'border-sky-400 bg-sky-500/20 text-[#FFF4E0]'
                                      : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                                  }`}
                                >
                                  {b.name}
                                </button>
                              ))}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSunMassMult(1.0);
                                setPlanetMassMults({});
                              }}
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#04060D] px-2.5 py-0.5 text-[11px] text-slate-200 hover:border-amber-400/70"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reset Masses</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                  {/* TAB 3: Space Satellites Directory (NASA, ISRO, SpaceX, Tesla, ESA, JAXA, CNSA, Roscosmos) */}
                  {dockTab === 'satellites' && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSatelliteAgencyFilter('ALL')}
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              satelliteAgencyFilter === 'ALL'
                                ? 'border-sky-400 bg-sky-500/20 text-[#FFF4E0]'
                                : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            All ({SPACE_SATELLITES.length})
                          </button>
                          {SPACE_AGENCIES.map((ag) => {
                            const count = SPACE_SATELLITES.filter((s) => s.agency === ag).length;
                            const active = satelliteAgencyFilter === ag;
                            return (
                              <button
                                key={ag}
                                type="button"
                                onClick={() => setSatelliteAgencyFilter(ag)}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${
                                  active
                                    ? 'border-sky-400 bg-sky-500/20 text-[#FFF4E0]'
                                    : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                                }`}
                              >
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: AGENCY_COLORS[ag] }}
                                />
                                <span>
                                  {ag} ({count})
                                </span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                            <input
                              type="text"
                              value={satelliteSearch}
                              onChange={(e) => setSatelliteSearch(e.target.value)}
                              placeholder="Search model or center…"
                              aria-label="Search satellites by name, model, or research center"
                              className="w-36 sm:w-44 rounded border border-slate-800 bg-[#04060D] pl-6 pr-2 py-0.5 text-[11px] text-[#FFF4E0] placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowSatellites((v) => !v)}
                            className={`rounded border px-2 py-0.5 text-[11px] whitespace-nowrap ${
                              showSatellites
                                ? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
                                : 'border-slate-800 bg-[#04060D] text-slate-400'
                            }`}
                          >
                            {showSatellites ? 'Visible in 3D' : 'Hidden'}
                          </button>
                        </div>
                      </div>

                      <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pr-1">
                        {SPACE_SATELLITES.filter((s) => {
                          if (satelliteAgencyFilter !== 'ALL' && s.agency !== satelliteAgencyFilter) {
                            return false;
                          }
                          const q = satelliteSearch.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            s.name.toLowerCase().includes(q) ||
                            s.modelName.toLowerCase().includes(q) ||
                            s.researchCenter.toLowerCase().includes(q) ||
                            s.agency.toLowerCase().includes(q) ||
                            s.orbitRegime.toLowerCase().includes(q)
                          );
                        }).map((sat) => {
                          const active = selectedSatellite?.id === sat.id;
                          return (
                            <button
                              key={sat.id}
                              type="button"
                              onClick={() => {
                                setShowSatellites(true);
                                onSelectFormation(null);
                                setSelectedPlanet(null);
                                setSelectedSatellite(sat);
                                satelliteFlyIdRef.current = sat.id;
                              }}
                              title={`${sat.modelName} · ${sat.researchCenter}`}
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                                active
                                  ? 'border-sky-400 bg-sky-500/20 text-[#FFF4E0]'
                                  : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600 hover:text-[#FFF4E0]'
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: AGENCY_COLORS[sat.agency] }}
                              />
                              <span className="font-medium">{sat.name}</span>
                              <span className="text-[10px] text-slate-400">{sat.agency}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* TAB 4: Sky Stories & Constellation Audio */}
                  {dockTab === 'lore' && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-medium text-slate-400">
                        Sky Stories &amp; Audio:
                      </span>
                      {CELESTIAL_FORMATIONS.map((f) => {
                        const active = selectedFormation?.id === f.id;
                        const playingAudio = activeAudioFormationId === f.id;
                        return (
                          <div
                            key={f.id}
                            className={`inline-flex items-center overflow-hidden rounded-md border text-[11px] transition-colors ${
                              active || playingAudio
                                ? 'border-orange-400/70 bg-orange-400/15 text-[#FFF4E0]'
                                : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectFormation(active ? null : f)}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 hover:text-[#FFF4E0]"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: f.colorHex }}
                              />
                              <span>{f.name}</span>
                            </button>
                            {onPlayConstellation && (
                              <button
                                type="button"
                                onClick={() => onPlayConstellation(f)}
                                aria-label={
                                  playingAudio
                                    ? `Mute ${f.name} constellation audio`
                                    : `Play ${f.name} constellation audio`
                                }
                                title={
                                  playingAudio
                                    ? `Mute ${f.name} constellation audio`
                                    : `Hear ${f.name} constellation soundscape`
                                }
                                className={`border-l px-1.5 py-0.5 transition-colors ${
                                  playingAudio
                                    ? 'border-sky-400/50 bg-sky-500/25 text-sky-200'
                                    : 'border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-sky-300'
                                }`}
                              >
                                {playingAudio ? (
                                  <VolumeX className="h-3 w-3" />
                                ) : (
                                  <Volume2 className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
