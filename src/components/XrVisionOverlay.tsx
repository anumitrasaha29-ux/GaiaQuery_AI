import {
  Activity,
  Camera,
  CameraOff,
  Compass,
  Globe,
  Layers,
  Radar,
  ScanEye,
  Sparkles,
  Waves,
} from 'lucide-react';
import { formatLightYears } from '../constants.ts';
import type { StarRecord, XrBackdropMode, XrVisionLayers } from '../types.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import type { XrStatusInfo } from './VrGlassesOverlay.tsx';

interface XrFrameOverlayProps {
  enabled: boolean;
  layers: XrVisionLayers;
  backdropMode: XrBackdropMode;
  targetStar: StarRecord | null;
  cameraFeedError: string | null;
}

interface XrVisionConsoleProps {
  enabled: boolean;
  layers: XrVisionLayers;
  onToggleLayer: (key: keyof XrVisionLayers) => void;
  backdropMode: XrBackdropMode;
  onBackdropChange: (mode: XrBackdropMode) => void;
  xrStatus: XrStatusInfo;
  cameraFeedError: string | null;
}

/**
 * XR Extra-Vision spatial overlay rendered over the 3D animated space.
 * No dual-eye split — full panoramic analytical vision with corner tracking frame,
 * live spatial kinematics telemetry, and mixed-reality camera indicator.
 */
export function XrFrameOverlay({
  enabled,
  layers,
  backdropMode,
  targetStar,
  cameraFeedError,
}: XrFrameOverlayProps) {
  if (!enabled) return null;

  const starId = targetStar ? resolveStarIdentity(targetStar) : null;
  const rv = targetStar?.radial_velocity ?? null;
  const pm =
    targetStar?.pm ??
    (targetStar?.pmra !== null &&
    targetStar?.pmra !== undefined &&
    targetStar?.pmdec !== null &&
    targetStar?.pmdec !== undefined
      ? Math.hypot(targetStar.pmra, targetStar.pmdec)
      : null);

  const rvShiftLabel =
    rv === null
      ? 'Rest Frame'
      : rv < -3
        ? `Blueshift ${rv.toFixed(1)} km/s`
        : rv > 3
          ? `Redshift +${rv.toFixed(1)} km/s`
          : `Zero Drift ${rv.toFixed(1)} km/s`;

  const activeLayerNames = [
    layers.velocityField && 'Velocity Field',
    layers.dopplerAura && 'Doppler Aura',
    layers.spatialGrid && 'Celestial Lattice',
    layers.helicalRibbons && 'Helical Streams',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      aria-label="XR Extra-Vision Spatial Telemetry Overlay"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
    >
      {/* Subtle 4-corner optical spatial framing brackets (not centered over stars) */}
      <div className="absolute top-3 left-3 h-5 w-5 border-t-2 border-l-2 border-cyan-400/55" />
      <div className="absolute top-3 right-3 h-5 w-5 border-t-2 border-r-2 border-cyan-400/55" />
      <div className="absolute bottom-3 left-3 h-5 w-5 border-b-2 border-l-2 border-cyan-400/55 md:bottom-24" />
      <div className="absolute bottom-3 right-3 h-5 w-5 border-b-2 border-r-2 border-cyan-400/55 md:bottom-24" />

      {/* Top-Left Extra-Vision Readout: Active Animation Layers & Coordinates */}
      <div className="absolute top-4 left-5 flex flex-col gap-0.5 text-[11px] leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
        <div className="flex items-center gap-1.5 font-semibold tracking-wide text-cyan-300">
          <ScanEye className="h-3.5 w-3.5 text-cyan-400" />
          <span>XR Extra-Vision</span>
          <span aria-hidden="true" className="text-slate-500">
            ·
          </span>
          <span className="font-normal text-slate-200">
            {backdropMode === 'ar_camera'
              ? 'Live Room Camera AR'
              : backdropMode === 'ar_headset'
                ? 'AR Passthrough'
                : 'Volumetric Space Animation'}
          </span>
        </div>
        <div className="text-[10px] font-mono text-slate-300/85">
          {activeLayerNames || 'All Extra-Vision Layers Off'}
        </div>
      </div>

      {/* Top-Right Spatial Target Vector Telemetry */}
      {targetStar && starId && (
        <div className="hidden sm:flex absolute top-4 right-5 flex-col items-end gap-0.5 text-right text-[11px] leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
          <div className="font-semibold text-[#FFF4E0]">
            {starId.properName}
            <span className="ml-1.5 font-mono text-cyan-300">
              {formatLightYears(targetStar.distance_pc)}
            </span>
          </div>
          <div className="font-mono tabular-nums text-[10px] text-slate-300">
            RA {targetStar.ra.toFixed(2)}° · Dec {targetStar.dec.toFixed(2)}°
            {pm !== null ? ` · PM ${pm.toFixed(1)} mas/yr` : ''}
          </div>
          <div
            className={`font-mono tabular-nums text-[10px] font-medium ${
              rv !== null && rv < -3
                ? 'text-sky-300'
                : rv !== null && rv > 3
                  ? 'text-rose-300'
                  : 'text-amber-200'
            }`}
          >
            {rvShiftLabel}
          </div>
        </div>
      )}

      {cameraFeedError && backdropMode === 'ar_camera' && (
        <div className="absolute top-14 left-5 max-w-sm rounded-lg border border-amber-400/50 bg-[#080B16]/90 px-2.5 py-1.5 text-[11px] text-amber-200">
          {cameraFeedError}
        </div>
      )}
    </div>
  );
}

/**
 * XR Extra-Vision Console: toggles live 3D physics & volumetric space-time animation layers
 * (Velocity Vectors, Doppler Aura, Celestial Coordinate Lattice, Helical Plasma Streams)
 * and Spatial AR Camera / Headset Backdrop.
 */
export function XrVisionConsole({
  enabled,
  layers,
  onToggleLayer,
  backdropMode,
  onBackdropChange,
  xrStatus,
  cameraFeedError,
}: XrVisionConsoleProps) {
  if (!enabled) return null;

  return (
    <div
      data-ui-dock="true"
      aria-label="XR Extra-Vision Animation Layers"
      className="pointer-events-auto relative z-20 w-full border-t border-cyan-500/35 bg-[#060A16]/95 px-2.5 py-2 text-xs md:absolute md:bottom-2 md:inset-x-2 md:mx-auto md:max-w-[880px] md:rounded-xl md:border md:px-3 md:shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Extra-Vision 3D Animation Layer Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="hidden sm:inline-flex items-center gap-1 pr-1 text-[11px] font-medium text-cyan-300">
            <Layers className="h-3.5 w-3.5" />
            <span>Extra Vision:</span>
          </span>

          <button
            type="button"
            onClick={() => onToggleLayer('velocityField')}
            title="Show live 3D velocity & proper-motion rays for every visible star"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              layers.velocityField
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                : 'border-slate-700 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
            }`}
          >
            <Activity className="h-3.5 w-3.5 text-cyan-300" />
            <span>Velocity Field</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleLayer('dopplerAura')}
            title="Reveal Blueshift (approaching) and Redshift (receding) volumetric stellar rings"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              layers.dopplerAura
                ? 'border-rose-400/80 bg-rose-500/20 text-rose-100'
                : 'border-slate-700 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
            }`}
          >
            <Waves className="h-3.5 w-3.5 text-rose-300" />
            <span>Doppler Aura</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleLayer('spatialGrid')}
            title="Project 3D Celestial RA/Dec Sphere & Parsec Depth Shells (10 / 25 / 50 pc)"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              layers.spatialGrid
                ? 'border-indigo-400/80 bg-indigo-500/25 text-indigo-100'
                : 'border-slate-700 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
            }`}
          >
            <Globe className="h-3.5 w-3.5 text-indigo-300" />
            <span>Celestial Lattice</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleLayer('helicalRibbons')}
            title="Amplify Solar-Apex helical motion spine & glowing planetary wake pulses"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              layers.helicalRibbons
                ? 'border-amber-400/80 bg-amber-400/20 text-amber-100'
                : 'border-slate-700 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Helical Streams</span>
          </button>
        </div>

        {/* Spatial AR Backdrop Selector */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => onBackdropChange('space')}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              backdropMode === 'space'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-[#FFF4E0]'
            }`}
          >
            <Compass className="h-3 w-3" />
            <span>Space 3D</span>
          </button>

          <button
            type="button"
            onClick={() => onBackdropChange(backdropMode === 'ar_camera' ? 'space' : 'ar_camera')}
            title="Blend animated 3D stars & extra-vision layers onto your live camera view"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              backdropMode === 'ar_camera'
                ? 'bg-emerald-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-[#FFF4E0]'
            }`}
          >
            {backdropMode === 'ar_camera' ? (
              <CameraOff className="h-3 w-3" />
            ) : (
              <Camera className="h-3 w-3" />
            )}
            <span>{backdropMode === 'ar_camera' ? 'Stop Camera AR' : 'Live Camera AR'}</span>
          </button>

          <button
            type="button"
            onClick={() => onBackdropChange('ar_headset')}
            title="Start WebXR immersive-ar passthrough on supported AR glasses/headsets"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
              xrStatus.activeMode === 'immersive-ar'
                ? 'bg-purple-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-[#FFF4E0]'
            }`}
          >
            <Radar className="h-3 w-3" />
            <span>{xrStatus.activeMode === 'immersive-ar' ? 'Exit AR Glasses' : 'AR Glasses'}</span>
          </button>
        </div>
      </div>

      {(xrStatus.message || (cameraFeedError && backdropMode === 'ar_camera')) && (
        <div className="mt-1.5 text-[11px] text-cyan-200/90">
          {cameraFeedError && backdropMode === 'ar_camera' ? cameraFeedError : xrStatus.message}
        </div>
      )}
    </div>
  );
}
