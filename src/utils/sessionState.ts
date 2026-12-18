import type {
  ObservationBand,
  SpectralClass,
  SpectralFilterMode,
  VisualizationTab,
} from '../types.ts';

export const VALID_SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const SESSION_ID_KEY = 'gaiaquery_session_id';
const WORKSPACE_KEY_PREFIX = 'gaiaquery_workspace_';
const FEEDBACK_KEY_PREFIX = 'gaiaquery_feedback_';
const VERIFIED_KEY_PREFIX = 'gaiaquery_verified_';

const PUBLIC_CACHE_KEY = 'gaiaquery_public_feedback_cache';

export interface SessionWorkspaceState {
  question?: string;
  editedAdql?: string;
  activeTab?: VisualizationTab;
  selectedClasses?: SpectralClass[];
  filterMode?: SpectralFilterMode;
  maxApparentMag?: number;
  ageFilter?: number;
  ageBound?: 'max' | 'min';
  fehFilter?: number;
  fehBound?: 'max' | 'min';
  telescopeRangePc?: number;
  observationBand?: ObservationBand;
  spectroShiftZ?: number;
  offlineMode?: boolean;
}

export interface LocalSessionFeedbackDoc {
  id: string;
  sessionId: string;
  authorId: string;
  authorName: string;
  visibility: 'public' | 'private';
  category: 'error_report' | 'accuracy_correction' | 'feature_feedback' | 'general';
  rating: number;
  queryContext: string;
  comment: string;
  expectedCorrection: string;
  status: 'open' | 'verified' | 'rectified' | 'archived';
  verifiedCount: number;
  aiRectificationRule: string;
  aiRectifiedAdql: string;
  aiSummary: string;
  isPublic: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

let inMemorySessionId: string | null = null;

function createSessionId(): string {
  const raw =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const candidate = `sess_${raw.slice(0, 32)}`;
  return VALID_SESSION_ID_REGEX.test(candidate) ? candidate : `sess_${Date.now()}`;
}

export function getOrCreateSessionId(): string {
  if (inMemorySessionId && VALID_SESSION_ID_REGEX.test(inMemorySessionId)) {
    return inMemorySessionId;
  }
  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
      if (existing && VALID_SESSION_ID_REGEX.test(existing)) {
        inMemorySessionId = existing;
        return existing;
      }
      const created = createSessionId();
      window.sessionStorage.setItem(SESSION_ID_KEY, created);
      inMemorySessionId = created;
      return created;
    } catch {
      // Fall through to in-memory session ID if sessionStorage is restricted
    }
  }
  const fallback = createSessionId();
  inMemorySessionId = fallback;
  return fallback;
}

export function loadSessionWorkspaceState(sessionId: string): SessionWorkspaceState {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return {};
  }
  try {
    const raw = window.sessionStorage.getItem(`${WORKSPACE_KEY_PREFIX}${sessionId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as SessionWorkspaceState) : {};
  } catch {
    return {};
  }
}

export function saveSessionWorkspaceState(
  sessionId: string,
  state: SessionWorkspaceState
): void {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return;
  }
  try {
    window.sessionStorage.setItem(`${WORKSPACE_KEY_PREFIX}${sessionId}`, JSON.stringify(state));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

export function loadSessionFeedback(sessionId: string): LocalSessionFeedbackDoc[] {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return [];
  }
  try {
    const raw = window.sessionStorage.getItem(`${FEEDBACK_KEY_PREFIX}${sessionId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalSessionFeedbackDoc[])
      .filter((item) => item && item.sessionId === sessionId && item.status !== 'archived')
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function saveSessionFeedback(
  sessionId: string,
  items: LocalSessionFeedbackDoc[]
): void {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return;
  }
  try {
    const scoped = items
      .filter((item) => item.sessionId === sessionId)
      .slice(0, 40);
    window.sessionStorage.setItem(`${FEEDBACK_KEY_PREFIX}${sessionId}`, JSON.stringify(scoped));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

export function loadSessionVerifiedIds(sessionId: string): Record<string, boolean> {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return {};
  }
  try {
    const raw = window.sessionStorage.getItem(`${VERIFIED_KEY_PREFIX}${sessionId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function saveSessionVerifiedIds(
  sessionId: string,
  verified: Record<string, boolean>
): void {
  if (typeof window === 'undefined' || !VALID_SESSION_ID_REGEX.test(sessionId)) {
    return;
  }
  try {
    window.sessionStorage.setItem(`${VERIFIED_KEY_PREFIX}${sessionId}`, JSON.stringify(verified));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

export function loadCachedPublicFeedback(): LocalSessionFeedbackDoc[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return (parsed as LocalSessionFeedbackDoc[])
      .filter((item) => item && item.visibility === 'public' && item.status !== 'archived')
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function saveCachedPublicFeedback(items: LocalSessionFeedbackDoc[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore storage quota issues
  }
}
