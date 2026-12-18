import type { PresetQuery, SpectralClass, StarRecord, TransitConfig } from './types.ts';

export const EXOPLANET_PRESETS: Array<{ label: string; config: TransitConfig }> = [
  {
    label: 'Hot Jupiter',
    config: {
      planetRadiusRatio: 0.145,
      orbitSpeed: 1.15,
      inclinationOffset: 0.1,
      planetColor: '#FB923C',
      hasRings: false,
      planetLabel: 'Hot Jupiter',
    },
  },
  {
    label: 'Ringed Giant',
    config: {
      planetRadiusRatio: 0.125,
      orbitSpeed: 0.85,
      inclinationOffset: 0.2,
      planetColor: '#A855F7',
      hasRings: true,
      planetLabel: 'Ringed Giant',
    },
  },
  {
    label: 'Kepler-186f',
    config: {
      planetRadiusRatio: 0.042,
      orbitSpeed: 0.72,
      inclinationOffset: 0.08,
      planetColor: '#34D399',
      hasRings: false,
      planetLabel: 'Kepler-186f',
    },
  },
  {
    label: 'TRAPPIST-1e',
    config: {
      planetRadiusRatio: 0.072,
      orbitSpeed: 1.45,
      inclinationOffset: 0.06,
      planetColor: '#38BDF8',
      hasRings: false,
      planetLabel: 'TRAPPIST-1e',
    },
  },
  {
    label: 'Super-Earth',
    config: {
      planetRadiusRatio: 0.08,
      orbitSpeed: 1.0,
      inclinationOffset: 0.15,
      planetColor: '#F472B6',
      hasRings: false,
      planetLabel: 'Super-Earth',
    },
  },
  {
    label: 'Earth-Like',
    config: {
      planetRadiusRatio: 0.045,
      orbitSpeed: 0.9,
      inclinationOffset: 0.05,
      planetColor: '#60A5FA',
      hasRings: false,
      planetLabel: 'Earth-Like World',
    },
  },
];

export const PRESET_QUERIES: PresetQuery[] = [
  {
    id: 'nearby-50pc',
    label: 'Nearby Stars',
    prompt: 'Stars within 50 parsecs of Earth (HR Diagram)',
    hint: 'Explore our closest stellar neighbors around the Sun',
  },
  {
    id: 'orion-ob',
    label: 'Orion Nebula',
    prompt: 'Hot blue O/B stars near the Orion Nebula (RA 83.82, Dec -5.39)',
    hint: 'Visit giant blue stars glowing inside the Orion stellar nursery',
  },
  {
    id: 'runaway-pm',
    label: 'Fast Runaway Stars',
    prompt: 'High proper-motion runaway stars (>100 mas/yr)',
    hint: 'Watch fast-moving stars racing across the galaxy',
  },
  {
    id: 'white-dwarfs',
    label: 'White Dwarfs',
    prompt: 'White dwarfs within 100 parsecs',
    hint: 'Discover tiny dense Earth-sized remnants of ancient stars',
  },
];

export const VALID_GAIA_COLUMNS = [
  'source_id',
  'ra',
  'dec',
  'parallax',
  'parallax_over_error',
  'pmra',
  'pmdec',
  'pm',
  'phot_g_mean_mag',
  'phot_bp_mean_mag',
  'phot_rp_mean_mag',
  'bp_rp',
  'radial_velocity',
  'teff_gspphot',
  'logg_gspphot',
  'mh_gspphot',
] as const;

export const ESA_TAP_SYNC_URL = 'https://gea.esac.esa.int/tap-server/tap/sync';
export const ESA_TAP_AVAILABILITY_URL =
  'https://gea.esac.esa.int/tap-server/tap/availability';

export const SPECTRAL_CLASSES: SpectralClass[] = ['O', 'B', 'A', 'F', 'G', 'K', 'M'];

export interface SpectralClassMeta {
  code: SpectralClass;
  name: string;
  tempRange: string;
  color: string;
  glow: string;
}

export const SPECTRAL_META: Record<SpectralClass, SpectralClassMeta> = {
  O: {
    code: 'O',
    name: 'O-Type Blue',
    tempRange: '≥ 30,000 K',
    color: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.45)',
  },
  B: {
    code: 'B',
    name: 'B-Type Blue-White',
    tempRange: '10,000–30,000 K',
    color: '#60A5FA',
    glow: 'rgba(96, 165, 250, 0.45)',
  },
  A: {
    code: 'A',
    name: 'A-Type White',
    tempRange: '7,500–10,000 K',
    color: '#E0F2FE',
    glow: 'rgba(224, 242, 254, 0.4)',
  },
  F: {
    code: 'F',
    name: 'F-Type Yellow-White',
    tempRange: '6,000–7,500 K',
    color: '#FEF08A',
    glow: 'rgba(254, 240, 138, 0.4)',
  },
  G: {
    code: 'G',
    name: 'G-Type Solar',
    tempRange: '5,200–6,000 K',
    color: '#FACC15',
    glow: 'rgba(250, 204, 21, 0.42)',
  },
  K: {
    code: 'K',
    name: 'K-Type Orange',
    tempRange: '3,700–5,200 K',
    color: '#FB923C',
    glow: 'rgba(251, 146, 60, 0.42)',
  },
  M: {
    code: 'M',
    name: 'M-Type Red',
    tempRange: '2,400–3,700 K',
    color: '#F87171',
    glow: 'rgba(248, 113, 113, 0.42)',
  },
};

/**
 * Classifies a Gaia DR3 star into Morgan-Keenan spectral class O, B, A, F, G, K, or M
 * using effective temperature (teff_gspphot) when available or Gaia BP-RP color index.
 */
export function getSpectralClass(
  bpRp: number | null | undefined,
  teff?: number | null | undefined
): SpectralClass {
  if (teff !== null && teff !== undefined && Number.isFinite(teff) && teff > 0) {
    if (teff >= 30000) return 'O';
    if (teff >= 10000) return 'B';
    if (teff >= 7500) return 'A';
    if (teff >= 6000) return 'F';
    if (teff >= 5200) return 'G';
    if (teff >= 3700) return 'K';
    return 'M';
  }
  if (bpRp === null || bpRp === undefined || Number.isNaN(bpRp)) {
    return 'G';
  }
  if (bpRp < -0.22) return 'O';
  if (bpRp < 0.0) return 'B';
  if (bpRp < 0.36) return 'A';
  if (bpRp < 0.68) return 'F';
  if (bpRp < 0.98) return 'G';
  if (bpRp < 1.55) return 'K';
  return 'M';
}

export function getSpectralRank(cls: SpectralClass): number {
  return SPECTRAL_CLASSES.indexOf(cls);
}

export function enrichStarSpectralClass(star: StarRecord): SpectralClass {
  return star.spectral_class ?? getSpectralClass(star.bp_rp, star.teff_gspphot);
}

/**
 * Maps Gaia BP-RP color index to an astrophysically grounded blackbody star color
 * (blue O/B -> white A/F -> yellow G -> orange K -> red M).
 */
export function bpRpToStarColor(bpRp: number | null | undefined): string {
  if (bpRp === null || bpRp === undefined || Number.isNaN(bpRp)) {
    return '#94A3B8';
  }
  const stops: Array<{ x: number; rgb: [number, number, number] }> = [
    { x: -0.4, rgb: [56, 189, 248] },  // Hot O blue (#38BDF8)
    { x: -0.1, rgb: [96, 165, 250] },  // B blue (#60A5FA)
    { x: 0.25, rgb: [224, 242, 254] }, // A/F blue-white (#E0F2FE)
    { x: 0.82, rgb: [250, 204, 21] },  // Solar G yellow (#FACC15)
    { x: 1.5, rgb: [251, 146, 60] },   // K-type orange (#FB923C)
    { x: 2.8, rgb: [248, 113, 113] },  // M-dwarf / Red giant (#F87171)
  ];

  if (bpRp <= stops[0].x) {
    const [r, g, b] = stops[0].rgb;
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (bpRp >= stops[stops.length - 1].x) {
    const [r, g, b] = stops[stops.length - 1].rgb;
    return `rgb(${r}, ${g}, ${b})`;
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (bpRp >= a.x && bpRp <= b.x) {
      const t = (bpRp - a.x) / (b.x - a.x);
      const r = Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t);
      const g = Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t);
      const bl = Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t);
      return `rgb(${r}, ${g}, ${bl})`;
    }
  }
  return '#E2E8F0';
}

export function estimateSpectralClass(
  bpRp: number | null | undefined,
  absMag: number | null | undefined,
  teff?: number | null | undefined
): string {
  const mk = getSpectralClass(bpRp, teff);
  const meta = SPECTRAL_META[mk];
  if (absMag !== null && absMag !== undefined && absMag > 9.5 && (bpRp ?? 2) < 1.1) {
    return `${mk}-Class · White Dwarf`;
  }
  if (absMag !== null && absMag !== undefined && absMag < 2.5 && (bpRp ?? 0) > 0.9) {
    return `${mk}-Class · Red Giant`;
  }
  return `${mk}-Class (${meta.name.replace(`${mk}-Type `, '')})`;
}

export function friendlyStarDescription(
  bpRp: number | null | undefined,
  absMag: number | null | undefined,
  teff?: number | null | undefined
): string {
  const mk = getSpectralClass(bpRp, teff);
  if (absMag !== null && absMag !== undefined && absMag > 9.5 && (bpRp ?? 2) < 1.1) {
    return 'Tiny White Dwarf Star';
  }
  if (absMag !== null && absMag !== undefined && absMag < 2.5 && (bpRp ?? 0) > 0.9) {
    return 'Glowing Red Giant Star';
  }
  switch (mk) {
    case 'O':
      return 'Ultra-Hot Blue Giant';
    case 'B':
      return 'Bright Blue-White Star';
    case 'A':
      return 'Brilliant White Star';
    case 'F':
      return 'Warm Yellow-White Star';
    case 'G':
      return 'Sun-Like Golden Star';
    case 'K':
      return 'Warm Orange Star';
    case 'M':
      return 'Cool Red Dwarf Star';
  }
}

export function formatLightYears(distancePc: number | null | undefined): string {
  if (distancePc === null || distancePc === undefined || !Number.isFinite(distancePc)) {
    return 'Deep Space';
  }
  const ly = distancePc * 3.26156;
  return ly >= 1000 ? `${(ly / 1000).toFixed(1)}k light-years away` : `${ly.toFixed(1)} light-years away`;
}
