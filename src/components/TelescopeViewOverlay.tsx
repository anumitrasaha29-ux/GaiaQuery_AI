import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Orbit,
  Telescope,
  X,
} from 'lucide-react';
import { formatLightYears } from '../constants.ts';
import {
  ACTIVE_TELESCOPES,
  type ActiveTelescopeSpec,
  EARTH_NAKED_EYE_MAG_LIMIT,
  evaluateTelescopeVisibility,
} from '../data/telescopes.ts';
import type { ObservationBand, StarRecord } from '../types.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import {
  estimateStarLuminositySolar,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from '../utils/starSonification.ts';

export type MagnitudeFilterMode = 'scope' | 'earth' | 'all';

interface TelescopeViewOverlayProps {
  enabled: boolean;
  selectedTelescope: ActiveTelescopeSpec;
  onSelectTelescope: (scope: ActiveTelescopeSpec) => void;
  band: ObservationBand;
  onBandChange: (band: ObservationBand) => void;
  zoom: 1 | 2 | 4;
  onZoomChange: (z: 1 | 2 | 4) => void;
  magCutoffMode: MagnitudeFilterMode;
  onMagCutoffModeChange: (mode: MagnitudeFilterMode) => void;
  reticleCursorOn: boolean;
  onToggleReticleCursor: () => void;
  targetStar: StarRecord | null;
  onClose: () => void;
}

const BAND_LABELS: Array<{ id: ObservationBand; label: string }> = [
  { id: 'natural', label: 'Optical' },
  { id: 'infrared', label: 'IR' },
  { id: 'uv_nebula', label: 'UV' },
  { id: 'radio', label: 'Radio' },
];

const VANTAGE_LABELS: Record<ActiveTelescopeSpec['vantage'], string> = {
  ground_earth: 'Earth Ground',
  space_leo: 'Low-Earth Orbit',
  space_l2: 'Sun-Earth L2',
  space_heo: 'High-Earth Orbit',
};

/**
 * Centered Square-Aspect Optical Reticle & Rectilinear Crosshair Instrument Overlay.
 * Uses preserveAspectRatio="xMidYMid meet" so circles and rectilinear scales never warp or clip.
 */
function TelescopeOpticalReticleSvg({
  scope,
  zoom,
}: {
  scope: ActiveTelescopeSpec;
  zoom: 1 | 2 | 4;
}) {
  const accent = scope.accentColor;
  const cx = 300;
  const cy = 280;
  const tickOffsets = [-210, -165, -120, -75, -35, 35, 75, 120, 165, 210];
  const fovDeg = Number((scope.defaultFovDeg / zoom).toFixed(1));

  return (
    <div
      key={`${scope.id}-${zoom}`}
      className="telescope-iris-enter pointer-events-none absolute inset-0 flex items-center justify-center p-2 md:p-3"
    >
      <svg
        viewBox="0 0 600 560"
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full max-h-[540px] max-w-[580px]"
      >
        {/* Outer Milled Eyepiece Barrel Rim */}
        <circle
          cx={cx}
          cy={cy}
          r="256"
          fill="none"
          stroke={accent}
          strokeOpacity="0.32"
          strokeWidth="1.6"
        />
        <circle
          cx={cx}
          cy={cy}
          r="248"
          fill="none"
          stroke="#FFF4E0"
          strokeOpacity="0.16"
          strokeWidth="0.9"
          strokeDasharray="3 8"
        />

        {/* Degree Compass Perimeter Ticks (every 15 deg) */}
        {Array.from({ length: 24 }, (_, idx) => {
          const rad = (idx * 15 * Math.PI) / 180;
          const r1 = idx % 2 === 0 ? 243 : 247;
          const r2 = 256;
          return (
            <line
              key={idx}
              x1={cx + Math.cos(rad) * r1}
              y1={cy + Math.sin(rad) * r1}
              x2={cx + Math.cos(rad) * r2}
              y2={cy + Math.sin(rad) * r2}
              stroke={idx % 6 === 0 ? '#FFF4E0' : accent}
              strokeOpacity={idx % 6 === 0 ? 0.55 : 0.3}
              strokeWidth={idx % 6 === 0 ? '1.3' : '0.8'}
            />
          );
        })}

        {/* Concentric Calibrated Field-of-View Rings */}
        <circle
          cx={cx}
          cy={cy}
          r="175"
          fill="none"
          stroke={accent}
          strokeOpacity="0.22"
          strokeWidth="0.9"
          strokeDasharray="4 6"
        />
        <circle
          cx={cx}
          cy={cy}
          r="98"
          fill="none"
          stroke={accent}
          strokeOpacity="0.26"
          strokeWidth="0.9"
        />

        {/* Full-Aperture Rectilinear Orthogonal Crosshair Rulers */}
        <g stroke="#FFF4E0" strokeOpacity="0.42" strokeWidth="1">
          {/* Horizontal Left & Right Arms */}
          <line x1="48" y1={cy} x2={cx - 18} y2={cy} />
          <line x1={cx + 18} y1={cy} x2="552" y2={cy} />
          {/* Vertical Top & Bottom Arms */}
          <line x1={cx} y1="28" x2={cx} y2={cy - 18} />
          <line x1={cx} y1={cy + 18} x2={cx} y2="532" />
        </g>

        {/* Rectilinear Graduation Vernier Ticks along X and Y Axes */}
        <g stroke={accent} strokeOpacity="0.52" strokeWidth="0.9">
          {tickOffsets.map((d) => (
            <g key={d}>
              <line x1={cx + d} y1={cy - 5} x2={cx + d} y2={cy + 5} />
              <line x1={cx - 5} y1={cy + d} x2={cx + 5} y2={cy + d} />
            </g>
          ))}
        </g>

        {/* Instrument-Specific Mirror & Detector Geometry */}
        {scope.reticlePattern === 'jwst_hex' && (
          <g stroke={accent} strokeOpacity="0.38" fill="none">
            <polygon
              points={`${cx},${cy - 140} ${cx + 121},${cy - 70} ${cx + 121},${cy + 70} ${cx},${cy + 140} ${cx - 121},${cy + 70} ${cx - 121},${cy - 70}`}
              strokeWidth="1.2"
            />
            <polygon
              points={`${cx},${cy - 74} ${cx + 64},${cy - 37} ${cx + 64},${cy + 37} ${cx},${cy + 74} ${cx - 64},${cy + 37} ${cx - 64},${cy - 37}`}
              strokeWidth="0.9"
              strokeDasharray="4 4"
            />
            <line x1={cx - 170} y1={cy - 98} x2={cx + 170} y2={cy + 98} strokeOpacity="0.2" />
            <line x1={cx + 170} y1={cy - 98} x2={cx - 170} y2={cy + 98} strokeOpacity="0.2" />
          </g>
        )}

        {scope.reticlePattern === 'chandra_wolter' && (
          <g stroke={accent} strokeOpacity="0.35" fill="none">
            {[210, 150, 124].map((r) => (
              <circle key={r} cx={cx} cy={cy} r={r} strokeWidth="1" strokeDasharray="7 5" />
            ))}
          </g>
        )}

        {scope.reticlePattern === 'optical_spider' && (
          <g stroke={accent} strokeOpacity="0.35" fill="none">
            <circle cx={cx} cy={cy} r="44" strokeWidth="1" strokeDasharray="3 4" />
            <line x1={cx - 174} y1={cy - 174} x2={cx - 31} y2={cy - 31} strokeWidth="1.2" />
            <line x1={cx + 174} y1={cy - 174} x2={cx + 31} y2={cy - 31} strokeWidth="1.2" />
            <line x1={cx - 174} y1={cy + 174} x2={cx - 31} y2={cy + 31} strokeWidth="1.2" />
            <line x1={cx + 174} y1={cy + 174} x2={cx + 31} y2={cy + 31} strokeWidth="1.2" />
          </g>
        )}

        {scope.reticlePattern === 'gaia_astrometry' && (
          <g stroke={accent} strokeOpacity="0.38" fill="none">
            <rect x={cx - 180} y={cy - 125} width="360" height="250" rx="6" strokeDasharray="8 6" />
            <rect x={cx - 110} y={cy - 75} width="220" height="150" strokeWidth="0.9" />
          </g>
        )}

        {scope.reticlePattern === 'fermi_grid' && (
          <g stroke={accent} strokeOpacity="0.28" fill="none">
            {[-120, -60, 60, 120].map((d) => (
              <g key={d}>
                <line x1={cx + d} y1={cy - 165} x2={cx + d} y2={cy + 165} strokeDasharray="3 6" />
                <line x1={cx - 165} y1={cy + d} x2={cx + 165} y2={cy + d} strokeDasharray="3 6" />
              </g>
            ))}
          </g>
        )}

        {scope.reticlePattern === 'array_interferometer' && (
          <g stroke={accent} strokeOpacity="0.38" fill="none">
            <polygon
              points={`${cx},${cy - 180} ${cx + 156},${cy + 90} ${cx - 156},${cy + 90}`}
              strokeWidth="1.1"
            />
          </g>
        )}

        {scope.reticlePattern === 'naked_eye' && (
          <g fill="none">
            <path
              d={`M ${cx - 210} ${cy + 168} Q ${cx} ${cy + 130} ${cx + 210} ${cy + 168}`}
              stroke="#38BDF8"
              strokeOpacity="0.36"
              strokeWidth="1.2"
            />
          </g>
        )}

        {/* Crisp Central Aiming Crosshair & Scale Labels */}
        <polygon
          points={`${cx},${cy - 12} ${cx + 12},${cy} ${cx},${cy + 12} ${cx - 12},${cy}`}
          fill="none"
          stroke={accent}
          strokeOpacity="0.82"
          strokeWidth="1.2"
        />
        <circle cx={cx} cy={cy} r="2.2" fill="#FFF4E0" fillOpacity="0.9" />

        <text
          x={cx}
          y={cy - 228}
          textAnchor="middle"
          fill="#FFF4E0"
          fillOpacity="0.58"
          fontSize="10"
          fontFamily="monospace"
        >
          FOV {fovDeg}° · {zoom}× OPTICS
        </text>
        <text
          x={cx}
          y={cy + 236}
          textAnchor="middle"
          fill={accent}
          fillOpacity="0.7"
          fontSize="10"
          fontFamily="monospace"
        >
          {scope.shortName.toUpperCase()} · {scope.limitingMagLabel.split('(')[0].trim()}
        </text>
      </svg>
    </div>
  );
}

/**
 * Animated Optical Telescope & Lens Path Instrument Diagram.
 * Tilts smoothly with the selected star's declination, slides the focusing lens
 * when changing 1×/2×/4× magnification, and streams live starlight photons into the optics.
 */
function AnimatedTelescopeSchematic({
  scope,
  zoom,
  band,
  targetStar,
}: {
  scope: ActiveTelescopeSpec;
  zoom: 1 | 2 | 4;
  band: ObservationBand;
  targetStar: StarRecord | null;
}) {
  const slewDeg = targetStar
    ? Math.max(-28, Math.min(22, Number((-targetStar.dec * 0.35).toFixed(1))))
    : -14;
  // Slide focusing lens along the barrel tube based on optical magnification 1x -> 2x -> 4x
  const focuserShiftX = zoom === 1 ? 0 : zoom === 2 ? 7 : 14;
  const beamColor =
    band === 'infrared'
      ? '#FB923C'
      : band === 'uv_nebula'
        ? '#C084FC'
        : band === 'radio'
          ? '#2DD4BF'
          : scope.accentColor;

  return (
    <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2">
      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
        <span>OTA Gimbal Slew {slewDeg >= 0 ? '+' : ''}{slewDeg}°</span>
        <span style={{ color: beamColor }}>{zoom}× Lens Element</span>
      </div>

      <svg
        viewBox="0 0 220 74"
        className="mt-1 w-full h-[64px] overflow-visible"
        role="img"
        aria-label={`Animated optical telescope focusing light through ${zoom}x lens`}
      >
        {/* Fixed Equatorial Pier & Fork Mount */}
        <polygon points="78,70 112,70 100,48 90,48" fill="#0F172A" stroke="#334155" strokeWidth="1.2" />
        <circle cx="95" cy="46" r="4" fill="#1E293B" stroke={scope.accentColor} strokeWidth="1.3" />

        {/* Slewing Optical Tube Assembly + Movable Lens + Live Photon Stream */}
        <g
          style={{
            transform: `rotate(${slewDeg}deg)`,
            transformOrigin: '95px 46px',
            transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {/* Incoming animated photon wavepackets from target star */}
          <line
            x1="212"
            y1="38"
            x2="132"
            y2="38"
            stroke={beamColor}
            strokeWidth="1.5"
            className="telescope-photon-ray"
          />
          <line
            x1="212"
            y1="54"
            x2="132"
            y2="54"
            stroke={beamColor}
            strokeWidth="1.5"
            className="telescope-photon-ray"
          />
          {/* Target glint spark outside aperture */}
          <circle cx="212" cy="46" r="2.2" fill="#FFF4E0" />

          {/* Main Optical Telescope Barrel */}
          <rect
            x="64"
            y="34"
            width="70"
            height="24"
            rx="2.5"
            fill="#0B1120"
            stroke="#FFF4E0"
            strokeOpacity="0.85"
            strokeWidth="1.3"
          />
          {/* Dew Shield / Primary Aperture Sun Baffle */}
          <rect
            x="130"
            y="32"
            width="12"
            height="28"
            rx="1.5"
            fill={scope.accentColor}
            fillOpacity="0.18"
            stroke={scope.accentColor}
            strokeWidth="1.3"
          />
          {/* Primary Mirror / Objective Lens Curve */}
          <path
            d="M 70 36 Q 76 46 70 56"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2.2"
          />
          {/* Focused Converging Light Cone Inside Barrel */}
          <polygon
            points="72,37 132,37 132,55 72,55"
            fill={beamColor}
            fillOpacity="0.09"
          />
          <line
            x1="72"
            y1="37"
            x2={49 - focuserShiftX * 0.4}
            y2="46"
            stroke={beamColor}
            strokeOpacity="0.7"
            strokeWidth="1"
          />
          <line
            x1="72"
            y1="55"
            x2={49 - focuserShiftX * 0.4}
            y2="46"
            stroke={beamColor}
            strokeOpacity="0.7"
            strokeWidth="1"
          />

          {/* Sliding Focuser Drawtube & Magnification Lens (moves physically on 1x / 2x / 4x) */}
          <g
            style={{
              transform: `translateX(${-focuserShiftX}px)`,
              transition: 'transform 0.35s ease-out',
            }}
          >
            <rect
              x="44"
              y="40"
              width="20"
              height="12"
              rx="1.2"
              fill="#090D1A"
              stroke="#94A3B8"
              strokeWidth="1.2"
            />
            {/* Convex Eyepiece / Barlow Lens Element */}
            <ellipse
              cx="44"
              cy="46"
              rx="2.5"
              ry="6"
              fill={beamColor}
              fillOpacity="0.45"
              stroke="#FFF4E0"
              strokeWidth="1.1"
            />
            <circle cx="38" cy="46" r="2.2" fill={beamColor} />
          </g>
        </g>
      </svg>
    </div>
  );
}

export function TelescopeViewOverlay({
  enabled,
  selectedTelescope,
  band,
  zoom,
  magCutoffMode,
  targetStar,
}: TelescopeViewOverlayProps) {
  const [instrumentCardOpen, setInstrumentCardOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  if (!enabled) return null;

  const effectiveLimit =
    magCutoffMode === 'earth'
      ? EARTH_NAKED_EYE_MAG_LIMIT
      : magCutoffMode === 'scope'
        ? selectedTelescope.limitingMagNumeric
        : null;

  const identity = targetStar ? resolveStarIdentity(targetStar) : null;
  const visibility = evaluateTelescopeVisibility(
    selectedTelescope,
    targetStar,
    effectiveLimit
  );

  const magProgressPct = Math.min(
    100,
    Math.max(12, ((selectedTelescope.limitingMagNumeric ?? 21) / 35) * 100)
  );
  const earthMarkerPct = (EARTH_NAKED_EYE_MAG_LIMIT / 35) * 100;
  const targetStarMag = targetStar?.phot_g_mean_mag ?? null;
  const targetMarkerPct =
    targetStarMag !== null ? Math.min(98, Math.max(2, (targetStarMag / 35) * 100)) : null;

  return (
    <div
      aria-label="In-Frame 3D Telescope Optics View"
      className="pointer-events-none absolute inset-0 z-[15] overflow-hidden"
    >
      {/* Wavelength-Calibrated Circular Eyepiece Vignette strictly inside 3D Space Frame */}
      <div
        className="absolute inset-0"
        style={{
          background:
            band === 'infrared'
              ? 'radial-gradient(circle at 50% 50%, rgba(251,146,60,0.03) 44%, rgba(54,16,8,0.52) 74%, rgba(6,4,8,0.92) 96%)'
              : band === 'uv_nebula'
                ? 'radial-gradient(circle at 50% 50%, rgba(192,132,252,0.03) 44%, rgba(36,10,72,0.52) 74%, rgba(4,4,14,0.92) 96%)'
                : band === 'radio'
                  ? 'radial-gradient(circle at 50% 50%, rgba(45,212,191,0.03) 44%, rgba(10,48,46,0.56) 74%, rgba(2,8,10,0.92) 96%)'
                  : 'radial-gradient(circle at 50% 50%, rgba(4,4,10,0) 46%, rgba(12,10,24,0.46) 74%, rgba(4,4,10,0.90) 96%)',
        }}
      />

      {/* Square-Aspect Calibrated Optical Reticle & Rectilinear Rulers */}
      <TelescopeOpticalReticleSvg scope={selectedTelescope} zoom={zoom} />

      {/* Top-Left Animated Telescope & Magnitude Instrument Card (In-Frame, Collapsible) */}
      <div
        data-ui-dock="true"
        className={`pointer-events-auto absolute left-2 md:left-3 z-20 ${
          instrumentCardOpen
            ? 'top-12 md:top-3 w-[min(256px,calc(100%-16px))]'
            : 'top-2 md:top-3 w-auto'
        }`}
      >
        {instrumentCardOpen ? (
          <div className="space-y-1.5 rounded-xl border border-slate-700/85 bg-[#080B16]/94 p-2.5 text-xs shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Telescope
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: selectedTelescope.accentColor }}
                />
                <span className="truncate font-semibold text-[#FFF4E0]">
                  {selectedTelescope.shortName} Optics
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInstrumentCardOpen(false)}
                aria-label="Minimize animated telescope preview"
                className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-[#FFF4E0]"
              >
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            </div>

            <AnimatedTelescopeSchematic
              scope={selectedTelescope}
              zoom={zoom}
              band={band}
              targetStar={targetStar}
            />

            {/* Live Earth-Eye vs Scope Magnitude Depth Scale */}
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                <span className="text-amber-300">Earth Eye 6.5m</span>
                <span className="text-sky-300">
                  {selectedTelescope.limitingMagNumeric !== null
                    ? `Limit ${selectedTelescope.limitingMagNumeric.toFixed(1)}m`
                    : 'All Sky'}
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded bg-slate-800">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${magProgressPct}%`,
                    background: `linear-gradient(90deg, #FFF4E0 0%, ${selectedTelescope.accentColor} 100%)`,
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-300"
                  style={{ left: `${earthMarkerPct}%` }}
                  title="Earth ground naked-eye limit (6.5 mag)"
                />
                {targetMarkerPct !== null && (
                  <div
                    className="absolute top-0 bottom-0 w-1 bg-emerald-400"
                    style={{ left: `${targetMarkerPct}%` }}
                    title={`Selected Star ${targetStarMag?.toFixed(2)} mag`}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                <span className="truncate">
                  {identity ? identity.properName : 'Target Star'}
                </span>
                <span
                  className={
                    visibility.visible ? 'text-emerald-300 font-semibold' : 'text-orange-300'
                  }
                >
                  {targetStarMag !== null ? `${targetStarMag.toFixed(2)}m` : '—'}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setInstrumentCardOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/85 bg-[#080B16]/94 px-2.5 py-1.5 text-[11px] font-medium text-[#FFF4E0] shadow-lg hover:border-sky-400"
          >
            <Telescope
              className="h-3.5 w-3.5"
              style={{ color: selectedTelescope.accentColor }}
            />
            <span>{selectedTelescope.shortName} · {zoom}×</span>
            <ChevronDown className="h-3 w-3 text-slate-400" />
          </button>
        )}
      </div>
    </div>
  );
}

export function TelescopeOpticsConsole({
  enabled,
  selectedTelescope,
  onSelectTelescope,
  band,
  onBandChange,
  zoom,
  onZoomChange,
  magCutoffMode,
  onMagCutoffModeChange,
  reticleCursorOn,
  onToggleReticleCursor,
  targetStar,
  onClose,
}: TelescopeViewOverlayProps) {
  const [specsOpen, setSpecsOpen] = useState(false);
  const [activeCardTab, setActiveCardTab] = useState<'observatory' | 'nasa_row'>('observatory');

  if (!enabled) return null;

  const effectiveLimit =
    magCutoffMode === 'earth'
      ? EARTH_NAKED_EYE_MAG_LIMIT
      : magCutoffMode === 'scope'
        ? selectedTelescope.limitingMagNumeric
        : null;

  const identity = targetStar ? resolveStarIdentity(targetStar) : null;
  const visibility = evaluateTelescopeVisibility(
    selectedTelescope,
    targetStar,
    effectiveLimit
  );
  const tempK = targetStar ? estimateStarTemperatureK(targetStar) : null;
  const lumSolar = targetStar ? estimateStarLuminositySolar(targetStar) : null;

  return (
    <div
      data-ui-dock="true"
      aria-label="Telescope Optics Console"
      className="pointer-events-auto relative z-20 w-full shrink-0 border-t border-slate-700/85 bg-[#080B16]/95 px-2.5 py-2 text-xs md:px-3"
    >
        {/* Console Title Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Telescope className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate font-semibold text-[#FFF4E0]">
              {selectedTelescope.name}
            </span>
            <span className="hidden rounded border border-slate-700/80 bg-[#04060D] px-1.5 py-0.5 text-[10px] font-medium text-sky-300 sm:inline whitespace-nowrap">
              {VANTAGE_LABELS[selectedTelescope.vantage]} · {selectedTelescope.agencies}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span
              title="Minimum safe optical zoom stop (prevents zooming into Sun)"
              className="hidden lg:inline font-mono text-[10px] tabular-nums text-emerald-300 whitespace-nowrap"
            >
              Zoom Stop: {selectedTelescope.minZoomDistanceLabel.split('(')[0].trim()} ·
            </span>
            <span className="font-mono text-[10px] tabular-nums text-amber-300 whitespace-nowrap">
              Reach: {selectedTelescope.maxReachLabel}
            </span>
            <button
              type="button"
              onClick={() => setSpecsOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                specsOpen
                  ? 'border-amber-400/70 bg-amber-400/15 text-[#FFF4E0]'
                  : 'border-slate-700 bg-[#04060D] text-slate-300 hover:border-slate-500'
              }`}
            >
              <span>Specs &amp; Star Row</span>
              {specsOpen ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronUp className="h-3 w-3" />
              )}
            </button>
            <button
              type="button"
              onClick={onToggleReticleCursor}
              title="Toggle pointer tracking rectilinear reticle"
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                reticleCursorOn
                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                  : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-[#FFF4E0]'
              }`}
            >
              <Crosshair className="h-3 w-3" />
              <span className="hidden sm:inline">Reticle</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Telescope View"
              className="inline-flex items-center gap-1 rounded border border-slate-700/80 bg-[#04060D] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:border-slate-500 hover:text-[#FFF4E0]"
            >
              <X className="h-3 w-3" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* Observatory Directory Scroll Strip */}
        <div className="mt-1.5 flex items-center gap-1 overflow-x-auto pb-1">
          {ACTIVE_TELESCOPES.map((scope) => {
            const active = scope.id === selectedTelescope.id;
            return (
              <button
                key={scope.id}
                type="button"
                onClick={() => onSelectTelescope(scope)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-400/80 bg-amber-400/18 text-[#FFF4E0]'
                    : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600'
                }`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: scope.accentColor }}
                  aria-hidden="true"
                />
                <span>{scope.shortName}</span>
              </button>
            );
          })}
        </div>

        {/* Optics Controls: Magnitude Depth vs Earth Ground + Wavelength Band + Optical Lens Zoom */}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5">
          {/* Earth Ground vs Telescope Limiting Magnitude Switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Eye className="h-3 w-3 text-amber-300" />
              <span>Depth:</span>
            </div>
            <div className="flex items-center gap-0.5 rounded border border-slate-800 bg-[#04060D] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => onMagCutoffModeChange('earth')}
                title="Hide stars fainter than human vision from Earth ground (6.5 mag)"
                className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                  magCutoffMode === 'earth'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                Earth Eye (≤6.5m)
              </button>
              <button
                type="button"
                onClick={() => onMagCutoffModeChange('scope')}
                title={`Filter stars down to ${selectedTelescope.limitingMagLabel}`}
                className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                  magCutoffMode === 'scope'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                Scope Limit (
                {selectedTelescope.limitingMagNumeric !== null
                  ? `≤${selectedTelescope.limitingMagNumeric.toFixed(1)}m`
                  : 'All'}
                )
              </button>
              <button
                type="button"
                onClick={() => onMagCutoffModeChange('all')}
                className={`rounded px-2 py-0.5 font-medium transition-colors whitespace-nowrap ${
                  magCutoffMode === 'all'
                    ? 'bg-purple-500 text-[#FFF4E0] font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                All Catalog
              </button>
            </div>
          </div>

          {/* Wavelength Passband & Optical Lens Zoom Cap */}
          <div className="flex items-center gap-1.5 text-[10px] shrink-0">
            <div className="flex items-center gap-0.5 rounded border border-slate-800 bg-[#04060D] p-0.5">
              {BAND_LABELS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onBandChange(b.id)}
                  className={`rounded px-1.5 py-0.5 font-medium transition-colors whitespace-nowrap ${
                    band === b.id
                      ? b.id === 'radio'
                        ? 'bg-teal-400 text-slate-950 font-semibold'
                        : 'bg-purple-500 text-[#FFF4E0] font-semibold'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 rounded border border-slate-800 bg-[#04060D] p-0.5 font-mono">
              {([1, 2, 4] as const).map((z) => (
                <button
                  key={z}
                  type="button"
                  title={`${z}× optical lens magnification`}
                  onClick={() => onZoomChange(z)}
                  className={`rounded px-1.5 py-0.5 transition-colors ${
                    zoom === z
                      ? 'bg-amber-400 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-[#FFF4E0]'
                  }`}
                >
                  {z}×
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Expandable Observatory Specs & NASA/ISRO Star Telemetry Drawer */}
        {specsOpen && (
          <div className="mt-2 border-t border-slate-800 pt-2 max-h-[190px] overflow-y-auto touch-pan-y overscroll-y-contain space-y-2">
            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveCardTab('observatory')}
                className={`flex-1 rounded-md py-1 font-medium transition-colors ${
                  activeCardTab === 'observatory'
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                {selectedTelescope.shortName} Reach &amp; Zoom Limit
              </button>
              <button
                type="button"
                onClick={() => setActiveCardTab('nasa_row')}
                className={`flex-1 rounded-md py-1 font-medium transition-colors ${
                  activeCardTab === 'nasa_row'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-[#FFF4E0]'
                }`}
              >
                {identity ? `Star: ${identity.properName}` : 'NASA / Gaia Star Row'}
              </button>
            </div>

            {activeCardTab === 'observatory' ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#FFF4E0]">
                      {selectedTelescope.name}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300 whitespace-nowrap">
                      <Orbit className="h-3 w-3" />
                      {selectedTelescope.launchedYear}
                    </span>
                  </div>
                  <div className="text-[10px] text-amber-300">
                    {selectedTelescope.agencies} · {selectedTelescope.locationOrbit}
                  </div>
                  <div className="text-[10px] font-mono text-emerald-300">
                    Distance Stop: {selectedTelescope.minZoomDistanceLabel}
                  </div>
                  <p className="pt-0.5 leading-relaxed text-[11px] text-slate-300">
                    {selectedTelescope.summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">How Far It Sees</div>
                    <div className="font-mono font-semibold text-emerald-300">
                      {selectedTelescope.maxReachLabel}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Farthest Landmark</div>
                    <div className="font-mono text-[#FFF4E0]">
                      {selectedTelescope.faintestKnownTarget}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Primary Optics</div>
                    <div className="font-mono text-[#FFF4E0]">{selectedTelescope.aperture}</div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Resolution &amp; Instruments</div>
                    <div className="font-mono text-sky-300">
                      {selectedTelescope.angularResolution} · {selectedTelescope.keyInstruments}
                    </div>
                  </div>
                </div>
              </div>
            ) : targetStar && identity ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#04060D] px-2.5 py-2">
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-[#FFF4E0]">
                      <span>{identity.properName}</span>
                      <span className="font-normal text-slate-400">
                        ({identity.catalogDesignation})
                      </span>
                    </div>
                    <div className="text-[10px] text-sky-300">
                      {identity.agencies.join(' · ')}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-mono text-[10px] font-semibold ${
                        visibility.visible ? 'text-emerald-300' : 'text-orange-300'
                      }`}
                    >
                      {visibility.headline}
                    </div>
                    <div className="text-[10px] text-slate-400">{visibility.detail}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] sm:grid-cols-4">
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Earth Apparent Mag</div>
                    <div className="font-mono tabular-nums font-semibold text-amber-300">
                      {targetStar.phot_g_mean_mag !== null
                        ? `${targetStar.phot_g_mean_mag.toFixed(2)} mag`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Temp &amp; Luminosity</div>
                    <div className="font-mono tabular-nums text-[#FFF4E0]">
                      {tempK !== null ? `${tempK.toLocaleString()} K` : '—'} ·{' '}
                      {lumSolar !== null ? formatLuminositySolar(lumSolar) : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">Distance / Parallax</div>
                    <div className="font-mono tabular-nums text-sky-200">
                      {formatLightYears(targetStar.distance_pc)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-800/80 bg-[#04060D] px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">RA / Dec</div>
                    <div className="font-mono tabular-nums text-purple-200">
                      {targetStar.ra.toFixed(2)}°, {targetStar.dec.toFixed(2)}°
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-[#04060D] p-2.5 text-slate-300">
                {visibility.detail}
              </div>
            )}
          </div>
        )}
      </div>
  );
}
