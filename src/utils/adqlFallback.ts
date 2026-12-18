import { formatLightYears } from '../constants.ts';
import type { StarRecord, SuggestedChart } from '../types.ts';
import { resolveStarIdentity } from './starNaming.ts';
import {
  computeSoundEnvelope,
  estimateStarAgeGyr,
  estimateStarLuminositySolar,
  estimateStarMetallicityFeH,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from './starSonification.ts';

export function validateClientReadOnlyAdql(adql: string): string | null {
  const cleaned = adql
    .replace(/^```(?:sql|adql)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim()
    .replace(/;+\s*$/, '');
  const normalized = cleaned.toLowerCase();
  if (!normalized.startsWith('select ')) {
    return 'Only read-only SELECT ADQL queries are permitted.';
  }
  if (/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke)\b/i.test(cleaned)) {
    return 'Mutating SQL/ADQL keywords are not permitted.';
  }
  if (!normalized.includes('gaiadr3.gaia_source')) {
    return 'Queries must target the gaiadr3.gaia_source catalog.';
  }
  return null;
}

export function buildLocalRectificationFallback(params: {
  comment: string;
  expectedCorrection: string;
  queryContext: string;
  relatedAdql?: string;
}): {
  aiRectificationRule: string;
  aiSummary: string;
  aiRectifiedAdql: string;
} {
  const rule = (
    params.expectedCorrection.trim() ||
    `Enforce session observer rule: ${params.comment.trim()}`
  ).slice(0, 600);

  let rectifiedAdql = '';
  const adqlCandidate = params.relatedAdql?.trim() ?? '';
  if (adqlCandidate && !validateClientReadOnlyAdql(adqlCandidate)) {
    rectifiedAdql = adqlCandidate;
  } else if (params.queryContext.trim()) {
    rectifiedAdql = buildClientAdqlForQuestion(params.queryContext.trim()).adql;
  } else if (params.expectedCorrection.trim()) {
    rectifiedAdql = buildClientAdqlForQuestion(params.expectedCorrection.trim()).adql;
  }

  return {
    aiRectificationRule: rule,
    aiSummary:
      'Rectified locally in Offline Archive Mode and saved strictly to your active session.',
    aiRectifiedAdql: rectifiedAdql.slice(0, 1000),
  };
}

export function buildClientAdqlForQuestion(question: string): {
  adql: string;
  explanation: string;
  suggested_chart: SuggestedChart;
} {
  const q = question.toLowerCase();
  const baseCols =
    'source_id, ra, dec, parallax, pmra, pmdec, pm, radial_velocity, phot_g_mean_mag, bp_rp, teff_gspphot, (phot_g_mean_mag + 5 * LOG10(parallax) - 10) AS abs_mag';

  if (q.includes('orion') || q.includes('83.82')) {
    return {
      adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE 1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', 83.82, -5.39, 2.5)) AND parallax > 0 AND bp_rp IS NOT NULL AND bp_rp < 0.35`,
      explanation: 'Hot blue stars in the Orion Nebula region.',
      suggested_chart: 'sky_map',
    };
  }

  if (q.includes('pleiades') || q.includes('m45') || q.includes('56.75')) {
    return {
      adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE 1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', 56.75, 24.12, 2.5)) AND parallax > 0 AND bp_rp IS NOT NULL`,
      explanation: 'Young open star cluster stars in the Pleiades (M45).',
      suggested_chart: 'sky_map',
    };
  }

  if (q.includes('hyades') || q.includes('66.75')) {
    return {
      adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE 1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', 66.75, 15.87, 3.0)) AND parallax > 0 AND bp_rp IS NOT NULL`,
      explanation: 'Nearby stars in the Hyades open cluster.',
      suggested_chart: 'sky_map',
    };
  }

  if (q.includes('white dwarf')) {
    return {
      adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE parallax >= 10.0 AND parallax_over_error > 5 AND bp_rp IS NOT NULL AND bp_rp < 1.0 AND (phot_g_mean_mag + 5 * LOG10(parallax) - 10) > 10`,
      explanation: 'White dwarf remnants within 100 parsecs.',
      suggested_chart: 'hr_diagram',
    };
  }

  if (q.includes('runaway') || q.includes('proper-motion') || q.includes('proper motion') || q.includes('fast')) {
    return {
      adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE pm > 100 AND parallax > 0 AND parallax_over_error > 5`,
      explanation: 'Fast-moving runaway stars across the galaxy.',
      suggested_chart: 'hr_diagram',
    };
  }

  const pcMatch = q.match(/within\s+(\d+)\s*parsecs?/i);
  const maxPc = pcMatch ? Math.max(10, Math.min(2000, Number(pcMatch[1]))) : 50;
  const minParallax = (1000 / maxPc).toFixed(2);
  const extra: string[] = [];
  if (q.includes('blue') || q.includes('hot')) extra.push('bp_rp < 0.35');
  else if (q.includes('red') || q.includes('cool')) extra.push('bp_rp > 1.4');

  const where = [`parallax >= ${minParallax}`, 'parallax_over_error > 5', 'bp_rp IS NOT NULL', ...extra];

  return {
    adql: `SELECT TOP 1500 ${baseCols} FROM gaiadr3.gaia_source WHERE ${where.join(' AND ')}`,
    explanation: `Nearby stars within ${maxPc} parsecs of Earth.`,
    suggested_chart: 'hr_diagram',
  };
}

export function exportStarsToCsv(rows: StarRecord[]): void {
  const headers = [
    'Proper Name',
    'Spectral Class',
    'Agencies',
    'Catalog Designation',
    'RA (deg)',
    'Dec (deg)',
    'Distance (pc)',
    'Distance',
    'PM RA (mas/yr)',
    'PM Dec (mas/yr)',
    'Total PM (mas/yr)',
    'Radial Velocity (km/s)',
    'Temperature (K)',
    'Luminosity',
    'Est. Age (Gyr)',
    'Metallicity [Fe/H] (dex)',
    'Sound Envelope',
  ];
  const lines = [headers.join(',')];

  for (const s of rows) {
    const id = resolveStarIdentity(s);
    const dist = formatLightYears(s.distance_pc);
    const temp = estimateStarTemperatureK(s);
    const lumVal = estimateStarLuminositySolar(s);
    const lum = formatLuminositySolar(lumVal);
    const ageGyr = estimateStarAgeGyr(s);
    const feh = estimateStarMetallicityFeH(s);
    const env = computeSoundEnvelope(s, temp, lumVal);
    const envText = `${env.label} (A:${env.attackSec}s D:${env.decaySec}s S:${Math.round(env.sustainLevel * 100)}% R:${env.releaseSec}s)`;

    lines.push(
      [
        `"${id.properName.replace(/"/g, '""')}"`,
        `"${id.spectralClass}"`,
        `"${id.agencies.join('; ').replace(/"/g, '""')}"`,
        `"${id.catalogDesignation.replace(/"/g, '""')}"`,
        Number.isFinite(s.ra) ? s.ra.toFixed(6) : '',
        Number.isFinite(s.dec) ? s.dec.toFixed(6) : '',
        s.distance_pc !== null && Number.isFinite(s.distance_pc) ? s.distance_pc.toFixed(2) : '',
        `"${dist.replace(/"/g, '""')}"`,
        typeof s.pmra === 'number' && Number.isFinite(s.pmra) ? s.pmra.toFixed(3) : '',
        typeof s.pmdec === 'number' && Number.isFinite(s.pmdec) ? s.pmdec.toFixed(3) : '',
        typeof s.pm === 'number' && Number.isFinite(s.pm) ? s.pm.toFixed(3) : '',
        typeof s.radial_velocity === 'number' && Number.isFinite(s.radial_velocity)
          ? s.radial_velocity.toFixed(2)
          : '',
        String(temp),
        `"${lum}"`,
        ageGyr.toFixed(2),
        feh.toFixed(2),
        `"${envText}"`,
      ].join(',')
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gaia-stars-${rows.length}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
