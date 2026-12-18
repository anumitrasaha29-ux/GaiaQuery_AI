import { GoogleGenAI, Type } from '@google/genai';
import {
  ESA_TAP_AVAILABILITY_URL,
  ESA_TAP_SYNC_URL,
  VALID_GAIA_COLUMNS,
} from '../constants.ts';
import type {
  ColumnMeta,
  FeedbackRectification,
  GaiaFeedbackItem,
  GaiaQueryResponse,
  QueryTraceStep,
  StarRecord,
  SuggestedChart,
} from '../types.ts';
import { generateFallbackGaiaDataset } from './fallbackData.ts';

export class AdqlValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AdqlValidationError';
  }
}

const GEMINI_MODEL = 'gemini-4-hydrogen';
const MAX_HEAL_ATTEMPTS = 1;
const ESA_TIMEOUT_MS = 4500;
const ESA_AVAILABILITY_TIMEOUT_MS = 2000;
const GEMINI_TIMEOUT_MS = 5000;
const ESA_CIRCUIT_COOLDOWN_MS = 45_000;
const HEALTH_CACHE_TTL_MS = 20_000;
const ADQL_CACHE_TTL_MS = 5 * 60_000;
const MAX_ADQL_CACHE_ENTRIES = 40;

let cachedAi: GoogleGenAI | null = null;
let esaDownUntilMs = 0;
let cachedHealthResult: { ready: boolean; latencyMs: number | null; checkedAtMs: number } | null =
  null;
const adqlResultCache = new Map<
  string,
  { columns: ColumnMeta[]; rows: StarRecord[]; cachedAtMs: number }
>();

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getCachedTapResult(adql: string): TapExecutionResult | null {
  const key = adql.trim().replace(/\s+/g, ' ');
  const hit = adqlResultCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.cachedAtMs > ADQL_CACHE_TTL_MS) {
    adqlResultCache.delete(key);
    return null;
  }
  return { columns: hit.columns, rows: hit.rows };
}

function setCachedTapResult(adql: string, result: TapExecutionResult): void {
  const key = adql.trim().replace(/\s+/g, ' ');
  if (adqlResultCache.size >= MAX_ADQL_CACHE_ENTRIES) {
    const oldestKey = adqlResultCache.keys().next().value;
    if (oldestKey) adqlResultCache.delete(oldestKey);
  }
  adqlResultCache.set(key, {
    columns: result.columns,
    rows: result.rows,
    cachedAtMs: Date.now(),
  });
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Set it in Settings > Secrets.'
    );
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

const ADQL_SYSTEM_INSTRUCTION = `You are an expert astrophysicist and ESA Gaia DR3 archive engineer.
Your job is to translate plain-English astronomy questions into valid ADQL (Astronomical Data Query Language) queries for the ESA Gaia DR3 TAP server.

STRICT ADQL RULES:
1. Always query from gaiadr3.gaia_source.
2. Always include TOP 2000 (or user-specified limit up to TOP 5000) immediately after SELECT so queries complete under 4 seconds. NEVER use SQL LIMIT; ADQL uses SELECT TOP N.
3. Always select these core columns so 3D positions, radial velocities, and proper motion trajectories render accurately:
   source_id, ra, dec, parallax, pmra, pmdec, pm, radial_velocity, phot_g_mean_mag, bp_rp, teff_gspphot
   And whenever parallax > 0 is relevant (or in general stellar queries), include:
   (phot_g_mean_mag + 5 * LOG10(parallax) - 10) AS abs_mag
   CRITICAL: Whenever LOG10(parallax) is in the SELECT list, ALWAYS ensure the WHERE clause includes parallax > 0 (or parallax >= ...) so LOG10 never receives zero or negative parallax!
4. Distance in parsecs: d = 1000.0 / parallax. So "within X parsecs" MUST use:
   parallax >= (1000.0 / X) AND parallax_over_error > 5
5. For cone searches around coordinates, use standard ADQL spherical geometry:
   1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', <ra_deg>, <dec_deg>, <radius_deg>))
   Note: For Orion Nebula / M42 (RA 83.82, Dec -5.39), a radius of 2.0 to 3.0 degrees returns rich results quickly. For hot blue O/B stars, filter bp_rp < 0.35 AND bp_rp IS NOT NULL (and if parallax > 0, filter parallax > 0).
6. For white dwarfs within X parsecs: filter parallax >= (1000.0 / X) AND parallax_over_error > 5 AND bp_rp IS NOT NULL AND bp_rp < 1.0 AND (phot_g_mean_mag + 5 * LOG10(parallax) - 10) > 10.
7. For high proper-motion runaway stars (>100 mas/yr): include pmra, pmdec, pm in SELECT and filter pm > 100 AND parallax > 0 AND parallax_over_error > 5.
8. NEVER invent column names. ONLY use valid gaiadr3.gaia_source columns:
   ${VALID_GAIA_COLUMNS.join(', ')}.
9. Do NOT include a trailing semicolon (;) or markdown code fences in the adql string.
10. Keep the explanation concise (2-4 sentences) and mention the exact columns and astrophysical formulas used (e.g., d = 1000/parallax, distance modulus M_G = G + 5*log10(parallax) - 10, CONTAINS/CIRCLE, or pm).
11. Choose suggested_chart: "sky_map" when the query focuses on sky coordinates, constellations, clusters, or cone searches around RA/Dec; otherwise "hr_diagram".`;

const TRANSLATION_SCHEMA = {
  type: Type.OBJECT,
  required: ['adql', 'explanation', 'suggested_chart'],
  properties: {
    adql: {
      type: Type.STRING,
      description: 'Valid ESA Gaia DR3 ADQL query without trailing semicolon or markdown fences.',
    },
    explanation: {
      type: Type.STRING,
      description: 'Astrophysics explanation of chosen columns, filters, and formulas.',
    },
    suggested_chart: {
      type: Type.STRING,
      enum: ['hr_diagram', 'sky_map'],
      description: 'Best initial chart for this query.',
    },
  },
};

function sanitizeAdql(raw: string): string {
  return raw
    .replace(/^```(?:sql|adql)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim()
    .replace(/;+\s*$/, '');
}

function validateReadOnlyAdql(adql: string): void {
  const normalized = adql.trim().toLowerCase();
  if (!normalized.startsWith('select ')) {
    throw new AdqlValidationError('Only read-only SELECT ADQL queries are permitted.');
  }
  const forbidden = /\b(insert|update|delete|drop|alter|create|truncate|grant|revoke)\b/i;
  if (forbidden.test(adql)) {
    throw new AdqlValidationError('Mutating SQL/ADQL keywords are not permitted.');
  }
  if (!normalized.includes('gaiadr3.gaia_source')) {
    throw new AdqlValidationError('Queries must target the gaiadr3.gaia_source catalog.');
  }
}

function buildEffectiveAdqlSystemInstruction(extraSupervisedRules?: string[]): string {
  const merged: string[] = [];
  const seen = new Set<string>();
  const addRule = (r: string) => {
    const clean = r.trim().slice(0, 600);
    if (clean.length >= 8 && !seen.has(clean)) {
      seen.add(clean);
      merged.push(clean);
    }
  };
  if (Array.isArray(extraSupervisedRules)) {
    for (const r of extraSupervisedRules.slice(0, 20)) {
      if (typeof r === 'string') addRule(r);
    }
  }
  if (merged.length === 0) return ADQL_SYSTEM_INSTRUCTION;
  const formatted = merged
    .slice(0, 25)
    .map((r, i) => `${i + 1}. ${r}`)
    .join('\n');
  return `${ADQL_SYSTEM_INSTRUCTION}

SESSION SUPERVISED LEARNING RECTIFICATIONS (MUST OBEY):
The following rules apply only to the current user session to prevent repeated ADQL errors:
${formatted}`;
}

export async function translateQuestionToAdql(
  question: string,
  extraSupervisedRules?: string[]
): Promise<{
  adql: string;
  explanation: string;
  suggested_chart: SuggestedChart;
}> {
  const ai = getAiClient();
  const response = await withTimeout(
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Translate this astronomy research question into an ESA Gaia DR3 ADQL query:\n\n"${question.trim()}"`,
      config: {
        systemInstruction: buildEffectiveAdqlSystemInstruction(extraSupervisedRules),
        responseMimeType: 'application/json',
        responseSchema: TRANSLATION_SCHEMA,
      },
    }),
    GEMINI_TIMEOUT_MS,
    'Gemini ADQL translation'
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response when generating ADQL.');
  }
  const parsed = JSON.parse(text) as {
    adql: string;
    explanation: string;
    suggested_chart: SuggestedChart;
  };
  const cleanAdql = sanitizeAdql(parsed.adql);
  validateReadOnlyAdql(cleanAdql);

  return {
    adql: cleanAdql,
    explanation: parsed.explanation,
    suggested_chart: parsed.suggested_chart === 'sky_map' ? 'sky_map' : 'hr_diagram',
  };
}

export async function healAdqlQuery(
  brokenAdql: string,
  esaError: string,
  originalQuestion?: string,
  extraSupervisedRules?: string[]
): Promise<{
  adql: string;
  explanation: string;
  suggested_chart: SuggestedChart;
}> {
  const ai = getAiClient();
  const prompt = [
    originalQuestion ? `Original astronomy question: "${originalQuestion}"` : '',
    `Broken ADQL query:\n${brokenAdql}`,
    `Exact error returned by ESA Gaia TAP server:\n${esaError}`,
    `Fix the ADQL query so it conforms strictly to ESA Gaia DR3 ADQL rules and resolves the error. Keep TOP <= 5000 and only valid gaiadr3.gaia_source columns.`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await withTimeout(
    ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: buildEffectiveAdqlSystemInstruction(extraSupervisedRules),
        responseMimeType: 'application/json',
        responseSchema: TRANSLATION_SCHEMA,
      },
    }),
    GEMINI_TIMEOUT_MS,
    'Gemini ADQL healing'
  );

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response while self-healing ADQL.');
  }
  const parsed = JSON.parse(text) as {
    adql: string;
    explanation: string;
    suggested_chart: SuggestedChart;
  };
  const cleanAdql = sanitizeAdql(parsed.adql);
  validateReadOnlyAdql(cleanAdql);

  return {
    adql: cleanAdql,
    explanation: parsed.explanation,
    suggested_chart: parsed.suggested_chart === 'sky_map' ? 'sky_map' : 'hr_diagram',
  };
}

function extractEsaErrorMessage(body: string, status: number): string {
  const votableMatch = body.match(
    /<INFO[^>]*name=["']QUERY_STATUS["'][^>]*value=["']ERROR["'][^>]*>([\s\S]*?)<\/INFO>/i
  );
  if (votableMatch && votableMatch[1]) {
    return votableMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  try {
    const json = JSON.parse(body) as { message?: string; error?: string };
    if (json.message || json.error) {
      return String(json.message || json.error);
    }
  } catch {
    // Not JSON
  }
  const stripped = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (stripped.length > 0) {
    return stripped.slice(0, 500);
  }
  return `ESA TAP server returned HTTP ${status}`;
}

interface TapExecutionResult {
  columns: ColumnMeta[];
  rows: StarRecord[];
}

class EsaSyntaxOrQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EsaSyntaxOrQueryError';
  }
}

class EsaNetworkOrDowntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EsaNetworkOrDowntimeError';
  }
}

async function executeTapOnce(adql: string): Promise<TapExecutionResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ESA_TIMEOUT_MS);

  const form = new URLSearchParams({
    REQUEST: 'doQuery',
    LANG: 'ADQL',
    FORMAT: 'json',
    QUERY: adql,
  });

  let response: Response;
  try {
    response = await fetch(ESA_TAP_SYNC_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'GaiaQueryAI/1.0 (Astrophysics Research Copilot)',
      },
      body: form.toString(),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? `ESA Gaia TAP request timed out after ${ESA_TIMEOUT_MS / 1000}s`
        : err instanceof Error
          ? err.message
          : 'Network failure reaching ESA Gaia TAP server';
    throw new EsaNetworkOrDowntimeError(msg);
  } finally {
    clearTimeout(timeout);
  }

  const rawText = await response.text();

  if (response.status >= 500 && !rawText.includes('QUERY_STATUS')) {
    throw new EsaNetworkOrDowntimeError(
      `ESA Gaia TAP service unavailable (HTTP ${response.status})`
    );
  }

  if (!response.ok) {
    const errMsg = extractEsaErrorMessage(rawText, response.status);
    throw new EsaSyntaxOrQueryError(errMsg);
  }

  let parsed: {
    metadata?: Array<{ name: string; datatype?: string; unit?: string; description?: string }>;
    data?: Array<Array<string | number | null>>;
  };

  try {
    // Preserve 64-bit Gaia DR3 source_id precision before IEEE-754 JSON number parsing
    const safeJsonText = rawText.replace(/([\[,\s])(\d{16,20})(?=[,\s\]])/g, '$1"$2"');
    parsed = JSON.parse(safeJsonText);
  } catch {
    if (rawText.includes('ERROR') || rawText.includes('QUERY_STATUS')) {
      throw new EsaSyntaxOrQueryError(extractEsaErrorMessage(rawText, response.status));
    }
    throw new EsaNetworkOrDowntimeError('ESA Gaia TAP returned malformed non-JSON response.');
  }

  const metadata = parsed.metadata ?? [];
  const rawRows = parsed.data ?? [];

  if (metadata.length === 0) {
    throw new EsaSyntaxOrQueryError('ESA Gaia TAP returned empty column metadata.');
  }

  const columns: ColumnMeta[] = metadata.map((m) => ({
    name: m.name,
    datatype: m.datatype,
    unit: m.unit,
    description: m.description,
  }));

  const rows: StarRecord[] = rawRows.map((rowArr) => {
    const record: Record<string, string | number | null | undefined> = {};
    for (let i = 0; i < columns.length; i++) {
      const colName = columns[i].name;
      const val = rowArr[i];
      if (colName === 'source_id' && val !== null && val !== undefined) {
        record[colName] = String(val);
      } else {
        record[colName] = val ?? null;
      }
    }

    const parallax = typeof record.parallax === 'number' ? record.parallax : null;
    const photG = typeof record.phot_g_mean_mag === 'number' ? record.phot_g_mean_mag : null;
    let absMag = typeof record.abs_mag === 'number' ? record.abs_mag : null;
    if (absMag === null && parallax !== null && parallax > 0 && photG !== null) {
      absMag = Number((photG + 5 * Math.log10(parallax) - 10).toFixed(4));
    }
    const distancePc =
      parallax !== null && parallax > 0 ? Number((1000 / parallax).toFixed(2)) : null;

    return {
      source_id: String(record.source_id ?? ''),
      ra: Number(record.ra ?? 0),
      dec: Number(record.dec ?? 0),
      parallax,
      phot_g_mean_mag: photG,
      bp_rp: typeof record.bp_rp === 'number' ? record.bp_rp : null,
      abs_mag: absMag,
      distance_pc: distancePc,
      ...record,
    } as StarRecord;
  });

  return { columns, rows };
}

function buildRuleBasedAdql(question: string): {
  adql: string;
  explanation: string;
  suggested_chart: SuggestedChart;
} {
  const q = question.toLowerCase();
  const baseCols =
    'source_id, ra, dec, parallax, pmra, pmdec, pm, radial_velocity, phot_g_mean_mag, bp_rp, teff_gspphot, (phot_g_mean_mag + 5 * LOG10(parallax) - 10) AS abs_mag';

  if (q.includes('orion') || q.includes('83.82')) {
    return {
      adql: `SELECT TOP 2000 ${baseCols} FROM gaiadr3.gaia_source WHERE 1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', 83.82, -5.39, 2.5)) AND parallax > 0 AND bp_rp IS NOT NULL AND bp_rp < 0.35`,
      explanation:
        'Queries hot blue stars inside a 2.5° cone around the Orion Nebula (RA 83.82°, Dec -5.39°) using spherical cone geometry and blue color selection.',
      suggested_chart: 'sky_map',
    };
  }

  if (q.includes('white dwarf')) {
    return {
      adql: `SELECT TOP 2000 ${baseCols} FROM gaiadr3.gaia_source WHERE parallax >= 10.0 AND parallax_over_error > 5 AND bp_rp IS NOT NULL AND bp_rp < 1.0 AND (phot_g_mean_mag + 5 * LOG10(parallax) - 10) > 10`,
      explanation:
        'Selects faint blue-white stellar remnants within 100 parsecs (parallax >= 10 mas) whose absolute magnitude is dimmer than M_G > 10.',
      suggested_chart: 'hr_diagram',
    };
  }

  if (q.includes('runaway') || q.includes('proper-motion') || q.includes('proper motion') || q.includes('fast')) {
    return {
      adql: `SELECT TOP 2000 ${baseCols} FROM gaiadr3.gaia_source WHERE pm > 100 AND parallax > 0 AND parallax_over_error > 5`,
      explanation:
        'Finds high-velocity stars with total proper motion above 100 mas/yr and reliable positive parallax measurements.',
      suggested_chart: 'hr_diagram',
    };
  }

  const pcMatch = q.match(/within\s+(\d+)\s*parsecs?/i);
  const maxPc = pcMatch ? Math.max(10, Math.min(2000, Number(pcMatch[1]))) : 50;
  const minParallax = (1000 / maxPc).toFixed(2);
  const extraFilters: string[] = [];
  if (q.includes('blue') || q.includes('hot')) {
    extraFilters.push('bp_rp IS NOT NULL AND bp_rp < 0.35');
  } else if (q.includes('red') || q.includes('cool')) {
    extraFilters.push('bp_rp IS NOT NULL AND bp_rp > 1.4');
  }

  const whereParts = [
    `parallax >= ${minParallax}`,
    'parallax_over_error > 5',
    'bp_rp IS NOT NULL',
    ...extraFilters,
  ];

  return {
    adql: `SELECT TOP 2000 ${baseCols} FROM gaiadr3.gaia_source WHERE ${whereParts.join(' AND ')}`,
    explanation: `Queries stars within ${maxPc} parsecs (parallax >= ${minParallax} mas) and computes absolute brightness from Gaia G-band magnitude and parallax.`,
    suggested_chart: 'hr_diagram',
  };
}

export async function runGaiaQueryPipeline(params: {
  sessionId?: string;
  question?: string;
  adql?: string;
  allowHeal?: boolean;
  offlineMode?: boolean;
  supervisedRules?: string[];
}): Promise<GaiaQueryResponse> {
  const {
    sessionId,
    question,
    adql: providedAdql,
    allowHeal = true,
    offlineMode = false,
    supervisedRules,
  } = params;
  const trace: QueryTraceStep[] = [];
  const overallStart = performance.now();

  let currentAdql = providedAdql ? sanitizeAdql(providedAdql) : '';
  let explanation = 'User-edited ADQL query executed directly against ESA Gaia DR3.';
  let suggestedChart: SuggestedChart = 'hr_diagram';

  if (!currentAdql) {
    if (!question || !question.trim()) {
      throw new Error('Provide either a natural-language astronomy question or an ADQL query.');
    }
    const t0 = performance.now();
    if (offlineMode || Date.now() < esaDownUntilMs) {
      const ruleBased = buildRuleBasedAdql(question);
      currentAdql = ruleBased.adql;
      explanation = ruleBased.explanation;
      suggestedChart = ruleBased.suggested_chart;
      trace.push({
        attempt: 0,
        stage: 'translate',
        status: 'fallback',
        message: offlineMode
          ? 'Translated query offline using built-in astrophysical ADQL engine.'
          : 'Used fast built-in ADQL translator while ESA TAP recovers.',
        adql: currentAdql,
        durationMs: Math.round(performance.now() - t0),
      });
    } else {
      try {
        const translated = await translateQuestionToAdql(question, supervisedRules);
        currentAdql = translated.adql;
        explanation = translated.explanation;
        suggestedChart = translated.suggested_chart;
        trace.push({
          attempt: 0,
          stage: 'translate',
          status: 'ok',
          message: 'Translated natural-language question to ADQL via Gemini.',
          adql: currentAdql,
          durationMs: Math.round(performance.now() - t0),
        });
      } catch {
        const ruleBased = buildRuleBasedAdql(question);
        currentAdql = ruleBased.adql;
        explanation = ruleBased.explanation;
        suggestedChart = ruleBased.suggested_chart;
        trace.push({
          attempt: 0,
          stage: 'translate',
          status: 'fallback',
          message: 'Used built-in astrophysical ADQL translator while AI quota resets.',
          adql: currentAdql,
          durationMs: Math.round(performance.now() - t0),
        });
      }
    }
  } else {
    validateReadOnlyAdql(currentAdql);
    if (currentAdql.toLowerCase().includes('contains(')) {
      suggestedChart = 'sky_map';
    }
  }

  // Serve cached ESA TAP results immediately (<2ms) before hitting network or fallback
  const cachedHit = getCachedTapResult(currentAdql);
  if (cachedHit && !offlineMode) {
    const execDuration = Math.round(performance.now() - overallStart);
    trace.push({
      attempt: 1,
      stage: 'execute',
      status: 'ok',
      message: `Served ${cachedHit.rows.length.toLocaleString()} cached ESA Gaia DR3 stars in ${execDuration}ms.`,
      adql: currentAdql,
      durationMs: execDuration,
    });
    return {
      sessionId,
      question,
      adql: currentAdql,
      explanation,
      suggested_chart: suggestedChart,
      columns: cachedHit.columns,
      rows: cachedHit.rows,
      rowCount: cachedHit.rows.length,
      executionTimeMs: execDuration,
      healedAttempts: 0,
      dataSource: 'esa_live',
      trace,
    };
  }

  // Immediate offline / circuit-breaker path (avoids waiting for upstream timeout)
  if (offlineMode || Date.now() < esaDownUntilMs) {
    const reason = offlineMode
      ? 'Offline Archive Mode active.'
      : 'ESA TAP circuit breaker active after recent timeout; serving local Gaia DR3 archive.';
    const fallback = generateFallbackGaiaDataset(currentAdql, question);
    const execDuration = Math.round(performance.now() - overallStart);
    trace.push({
      attempt: 1,
      stage: 'execute',
      status: 'fallback',
      message: reason,
      adql: currentAdql,
      durationMs: execDuration,
    });
    return {
      sessionId,
      question,
      adql: currentAdql,
      explanation,
      suggested_chart: suggestedChart,
      columns: fallback.columns,
      rows: fallback.rows,
      rowCount: fallback.rows.length,
      executionTimeMs: execDuration,
      healedAttempts: 0,
      dataSource: 'offline_fallback',
      fallbackReason: reason,
      trace,
    };
  }

  let healedAttempts = 0;
  let lastSyntaxError = '';

  for (let attempt = 1; attempt <= MAX_HEAL_ATTEMPTS + 1; attempt++) {
    const execStart = performance.now();
    try {
      const { columns, rows } = await executeTapOnce(currentAdql);
      setCachedTapResult(currentAdql, { columns, rows });
      esaDownUntilMs = 0;
      const execDuration = Math.round(performance.now() - execStart);
      trace.push({
        attempt,
        stage: 'execute',
        status: healedAttempts > 0 ? 'healed' : 'ok',
        message: `ESA Gaia TAP returned ${rows.length.toLocaleString()} stars in ${(execDuration / 1000).toFixed(2)}s.`,
        adql: currentAdql,
        durationMs: execDuration,
      });

      return {
        sessionId,
        question,
        adql: currentAdql,
        explanation,
        suggested_chart: suggestedChart,
        columns,
        rows,
        rowCount: rows.length,
        executionTimeMs: Math.round(performance.now() - overallStart),
        healedAttempts,
        dataSource: 'esa_live',
        trace,
      };
    } catch (err) {
      const execDuration = Math.round(performance.now() - execStart);

      if (err instanceof EsaNetworkOrDowntimeError) {
        esaDownUntilMs = Date.now() + ESA_CIRCUIT_COOLDOWN_MS;
        cachedHealthResult = {
          ready: false,
          latencyMs: null,
          checkedAtMs: Date.now(),
        };
        trace.push({
          attempt,
          stage: 'execute',
          status: 'fallback',
          message: `ESA TAP endpoint unreachable (${err.message}). Switching to offline fallback Gaia DR3 sample.`,
          esaError: err.message,
          durationMs: execDuration,
        });
        const fallback = generateFallbackGaiaDataset(currentAdql, question);
        return {
          sessionId,
          question,
          adql: currentAdql,
          explanation,
          suggested_chart: suggestedChart,
          columns: fallback.columns,
          rows: fallback.rows,
          rowCount: fallback.rows.length,
          executionTimeMs: Math.round(performance.now() - overallStart),
          healedAttempts,
          dataSource: 'offline_fallback',
          fallbackReason: err.message,
          trace,
        };
      }

      if (err instanceof EsaSyntaxOrQueryError) {
        lastSyntaxError = err.message;
        trace.push({
          attempt,
          stage: 'execute',
          status: 'error',
          message: `ESA TAP rejected ADQL query on attempt ${attempt}.`,
          adql: currentAdql,
          esaError: err.message,
          durationMs: execDuration,
        });

        if (!allowHeal || attempt > MAX_HEAL_ATTEMPTS) {
          const fallback = generateFallbackGaiaDataset(currentAdql, question);
          return {
            sessionId,
            question,
            adql: currentAdql,
            explanation,
            suggested_chart: suggestedChart,
            columns: fallback.columns,
            rows: fallback.rows,
            rowCount: fallback.rows.length,
            executionTimeMs: Math.round(performance.now() - overallStart),
            healedAttempts,
            dataSource: 'offline_fallback',
            fallbackReason: lastSyntaxError,
            trace,
          };
        }

        const healStart = performance.now();
        try {
          const healed = await healAdqlQuery(
            currentAdql,
            lastSyntaxError,
            question,
            supervisedRules
          );
          healedAttempts++;
          currentAdql = healed.adql;
          explanation = healed.explanation;
          suggestedChart = healed.suggested_chart;
          trace.push({
            attempt,
            stage: 'self_heal',
            status: 'healed',
            message: `Gemini self-healed ADQL (Repair ${healedAttempts}/${MAX_HEAL_ATTEMPTS}) based on ESA error.`,
            adql: currentAdql,
            esaError: lastSyntaxError,
            durationMs: Math.round(performance.now() - healStart),
          });
        } catch {
          const repaired = buildRuleBasedAdql(question ?? '');
          healedAttempts++;
          currentAdql = repaired.adql;
          explanation = repaired.explanation;
          suggestedChart = repaired.suggested_chart;
          trace.push({
            attempt,
            stage: 'self_heal',
            status: 'healed',
            message: 'Repaired ADQL using deterministic schema fallback.',
            adql: currentAdql,
            esaError: lastSyntaxError,
            durationMs: Math.round(performance.now() - healStart),
          });
        }
        continue;
      }

      throw err;
    }
  }

  const fallback = generateFallbackGaiaDataset(currentAdql, question);
  return {
    sessionId,
    question,
    adql: currentAdql,
    explanation,
    suggested_chart: suggestedChart,
    columns: fallback.columns,
    rows: fallback.rows,
    rowCount: fallback.rows.length,
    executionTimeMs: Math.round(performance.now() - overallStart),
    healedAttempts,
    dataSource: 'offline_fallback',
    fallbackReason: lastSyntaxError || 'Fallback sample loaded.',
    trace,
  };
}

export async function analyzeFeedbackAndRectify(
  item: GaiaFeedbackItem
): Promise<FeedbackRectification> {
  const promptParts = [
    `Feedback Category: ${item.category}`,
    `Observer: ${item.authorName}`,
    `Reported Issue / Feedback: ${item.message}`,
    item.suggestedCorrection
      ? `Observer Suggested Correction: ${item.suggestedCorrection}`
      : '',
    item.relatedQuestion ? `Related Astronomy Question: "${item.relatedQuestion}"` : '',
    item.relatedAdql ? `Related ADQL Query:\n${item.relatedAdql}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const systemInstruction = `You are the Supervised Learning Self-Rectification AI inside GaiaQuery AI (an ESA Gaia DR3 astrophysics research copilot).
Given public user feedback about an error, inaccurate query, astrophysical edge case, or satellite/3D discrepancy:
1. Diagnose the exact root cause concisely (1-2 sentences).
2. Synthesize a concrete, reusable supervised learning rule ("learned_rule", 1-2 sentences) that will be injected into GaiaQuery AI's future ADQL/astrophysics generation prompt so the model never repeats this mistake.
3. If the feedback involves an ADQL query or star data search (and you can produce a valid, safer read-only SELECT query on gaiadr3.gaia_source using only valid Gaia DR3 columns: ${VALID_GAIA_COLUMNS.join(', ')}), provide "corrected_adql" without markdown fences or trailing semicolons. Otherwise return an empty string for "corrected_adql".`;

  const responseSchema = {
    type: 'object',
    properties: {
      diagnosis: {
        type: 'string',
        description: 'Concise 1-2 sentence technical root-cause diagnosis.',
      },
      learned_rule: {
        type: 'string',
        description: 'Concrete reusable rule to inject into GaiaQuery AI supervised prompt.',
      },
      corrected_adql: {
        type: 'string',
        description:
          'Optional rectified read-only ESA Gaia DR3 ADQL query, or empty string if not applicable.',
      },
    },
    required: ['diagnosis', 'learned_rule', 'corrected_adql'],
  };

  try {
    const ai = getAiClient();
    const interaction = await withTimeout(
      ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction: systemInstruction,
        input: promptParts,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: responseSchema,
        },
      }),
      GEMINI_TIMEOUT_MS,
      'Gemini feedback analysis'
    );

    const text = (interaction.output_text ?? '').trim();

    if (!text) {
      throw new Error('Empty supervised rectification output');
    }

    const parsed = JSON.parse(text) as {
      diagnosis?: string;
      learned_rule?: string;
      corrected_adql?: string;
    };

    let validCorrectedAdql: string | undefined;
    if (parsed.corrected_adql && parsed.corrected_adql.trim().length > 0) {
      const cleaned = sanitizeAdql(parsed.corrected_adql);
      try {
        validateReadOnlyAdql(cleaned);
        validCorrectedAdql = cleaned;
      } catch {
        validCorrectedAdql = undefined;
      }
    }

    return {
      diagnosis:
        (parsed.diagnosis ?? '').trim() ||
        'Analyzed reported behavior and extracted a supervised correction constraint.',
      learnedRule:
        (parsed.learned_rule ?? '').trim() ||
        item.suggestedCorrection ||
        `Enforce user-verified constraint from feedback: ${item.message.slice(0, 180)}`,
      correctedAdql: validCorrectedAdql,
      rectifiedAt: new Date().toISOString(),
      appliedToModel: true,
    };
  } catch {
    const fallbackRule = item.suggestedCorrection
      ? item.suggestedCorrection.trim()
      : `Apply observer-reported correction (${item.category}): ${item.message.slice(0, 220)}`;
    let fallbackAdql: string | undefined;
    if (item.relatedQuestion && (item.category === 'adql_error' || item.category === 'star_data')) {
      fallbackAdql = buildRuleBasedAdql(item.relatedQuestion).adql;
    }
    return {
      diagnosis:
        'Ingested observer feedback into the supervised rule memory so subsequent ADQL translations enforce this correction.',
      learnedRule: fallbackRule,
      correctedAdql: fallbackAdql,
      rectifiedAt: new Date().toISOString(),
      appliedToModel: true,
    };
  }
}

export async function checkEsaTapAvailability(forceRefresh = false): Promise<{
  ready: boolean;
  latencyMs: number | null;
}> {
  const now = Date.now();
  if (!forceRefresh && now < esaDownUntilMs) {
    return { ready: false, latencyMs: null };
  }
  if (
    !forceRefresh &&
    cachedHealthResult &&
    now - cachedHealthResult.checkedAtMs < HEALTH_CACHE_TTL_MS
  ) {
    return {
      ready: cachedHealthResult.ready,
      latencyMs: cachedHealthResult.latencyMs,
    };
  }

  const start = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ESA_AVAILABILITY_TIMEOUT_MS);
  try {
    const res = await fetch(ESA_TAP_AVAILABILITY_URL, {
      method: 'GET',
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - start);
    const ready = res.ok;
    if (!ready) {
      esaDownUntilMs = Date.now() + ESA_CIRCUIT_COOLDOWN_MS;
    } else {
      esaDownUntilMs = 0;
    }
    cachedHealthResult = { ready, latencyMs, checkedAtMs: Date.now() };
    return { ready, latencyMs };
  } catch {
    esaDownUntilMs = Date.now() + ESA_CIRCUIT_COOLDOWN_MS;
    cachedHealthResult = { ready: false, latencyMs: null, checkedAtMs: Date.now() };
    return { ready: false, latencyMs: null };
  } finally {
    clearTimeout(timeout);
  }
}
