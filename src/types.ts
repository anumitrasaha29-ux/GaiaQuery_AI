export type SuggestedChart = 'hr_diagram' | 'sky_map' | 'orbit_3d' | 'gravity_well';
export type VisualizationTab =
  | 'orbit_3d'
  | 'telescope'
  | 'vr_galaxy'
  | 'xr_vision'
  | 'gravity_well'
  | 'transit';
export type VrDisplayMode = 'stereo_sbs' | 'mono_360';
export type VrPerspective = 'inside' | 'orbit';
export type XrBackdropMode = 'space' | 'ar_camera' | 'ar_headset';
export interface XrVisionLayers {
  velocityField: boolean;
  spatialGrid: boolean;
  dopplerAura: boolean;
  helicalRibbons: boolean;
}
export type ObservationBand = 'natural' | 'infrared' | 'uv_nebula' | 'radio';
export type SpectralClass = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';
export type SpectralFilterMode = 'highlight' | 'isolate';

export interface BookmarkedStar {
  id: string;
  savedAt: string;
  note?: string;
  star: StarRecord;
}

export interface BookmarkedQuery {
  id: string;
  savedAt: string;
  question: string;
  adql: string;
  explanation: string;
  rowCount: number;
  dataSource: 'esa_live' | 'offline_fallback';
  sampleRows: StarRecord[];
}

export interface TransitConfig {
  planetRadiusRatio: number; // Rp / Rs (0.04 = Earth-like, 0.14 = Hot Jupiter)
  orbitSpeed: number;        // radians per second multiplier
  inclinationOffset: number; // 0 = dead center transit, 0.9 = grazing
  planetColor: string;
  hasRings: boolean;
  planetLabel: string;
}

export interface StarRecord {
  source_id: string;
  ra: number;
  dec: number;
  parallax: number | null;
  abs_mag: number | null;
  phot_g_mean_mag: number | null;
  bp_rp: number | null;
  distance_pc: number | null;
  spectral_class?: SpectralClass;
  parallax_over_error?: number | null;
  pmra?: number | null;
  pmdec?: number | null;
  pm?: number | null;
  radial_velocity?: number | null;
  teff_gspphot?: number | null;
  logg_gspphot?: number | null;
  mh_gspphot?: number | null;
  age_flame?: number | null;
  [key: string]: string | number | null | undefined;
}

export interface ColumnMeta {
  name: string;
  datatype?: string;
  unit?: string;
  description?: string;
}

export interface QueryTraceStep {
  attempt: number;
  stage: 'translate' | 'execute' | 'self_heal';
  status: 'ok' | 'healed' | 'error' | 'fallback';
  message: string;
  adql?: string;
  esaError?: string;
  durationMs: number;
}

export interface GaiaQueryResponse {
  sessionId?: string;
  question?: string;
  adql: string;
  explanation: string;
  suggested_chart: SuggestedChart;
  columns: ColumnMeta[];
  rows: StarRecord[];
  rowCount: number;
  executionTimeMs: number;
  healedAttempts: number;
  dataSource: 'esa_live' | 'offline_fallback';
  fallbackReason?: string;
  trace: QueryTraceStep[];
}

export interface PresetQuery {
  id: string;
  label: string;
  prompt: string;
  hint: string;
}

export interface HealthResponse {
  status: 'ok';
  esaTapStatus: 'ready' | 'degraded';
  esaTapLatencyMs: number | null;
  geminiConfigured: boolean;
  timestamp: string;
}

export type FeedbackCategory =
  | 'adql_error'
  | 'star_data'
  | 'physics_3d'
  | 'satellite_info'
  | 'general';

export type FeedbackStatus = 'open' | 'verified' | 'rectified';

export interface FeedbackRectification {
  diagnosis: string;
  learnedRule: string;
  correctedAdql?: string;
  rectifiedAt: string;
  appliedToModel: boolean;
}

export interface GaiaFeedbackItem {
  id: string;
  sessionId?: string;
  authorName: string;
  category: FeedbackCategory;
  message: string;
  suggestedCorrection?: string;
  relatedQuestion?: string;
  relatedAdql?: string;
  status: FeedbackStatus;
  verifications: number;
  createdAt: string;
  rectification?: FeedbackRectification;
}

