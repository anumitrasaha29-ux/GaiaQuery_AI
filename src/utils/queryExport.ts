import { formatLightYears } from '../constants.ts';
import type { GaiaQueryResponse, StarRecord } from '../types.ts';
import { exportStarsToCsv } from './adqlFallback.ts';
import { exportStarsToFits } from './fitsExport.ts';
import { resolveStarIdentity } from './starNaming.ts';
import {
  estimateStarAgeGyr,
  estimateStarLuminositySolar,
  estimateStarMetallicityFeH,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from './starSonification.ts';

function triggerDownload(content: string | BlobPart, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportQueryDataAsJson(
  rows: StarRecord[],
  queryResult: GaiaQueryResponse | null,
  question: string
): void {
  const payload = {
    exportedBy: 'GaiaQuery AI',
    exportedAt: new Date().toISOString(),
    query: {
      question: question.trim() || queryResult?.question || '',
      adql: queryResult?.adql || '',
      explanation: queryResult?.explanation || '',
      dataSource: queryResult?.dataSource || 'esa_live',
      executionTimeMs: queryResult?.executionTimeMs ?? null,
      healedAttempts: queryResult?.healedAttempts ?? 0,
      totalRowsReturned: queryResult?.rowCount ?? rows.length,
      filteredRowsExported: rows.length,
    },
    stars: rows.map((s) => {
      const id = resolveStarIdentity(s);
      const tempK = estimateStarTemperatureK(s);
      const lumSolar = estimateStarLuminositySolar(s);
      const ageGyr = estimateStarAgeGyr(s);
      const fehDex = estimateStarMetallicityFeH(s);
      return {
        source_id: s.source_id,
        proper_name: id.properName,
        catalog_designation: id.catalogDesignation,
        spectral_class: id.spectralClass,
        agencies: id.agencies,
        ra_deg: s.ra,
        dec_deg: s.dec,
        parallax_mas: s.parallax,
        distance_pc: s.distance_pc,
        distance_label: formatLightYears(s.distance_pc),
        phot_g_mean_mag: s.phot_g_mean_mag,
        abs_mag: s.abs_mag,
        bp_rp: s.bp_rp,
        pmra_mas_yr: s.pmra ?? null,
        pmdec_mas_yr: s.pmdec ?? null,
        pm_mas_yr: s.pm ?? null,
        radial_velocity_kms: s.radial_velocity ?? null,
        teff_k: tempK,
        luminosity_solar: Number(lumSolar.toFixed(5)),
        luminosity_label: formatLuminositySolar(lumSolar),
        est_age_gyr: ageGyr,
        metallicity_feh_dex: fehDex,
      };
    }),
  };

  triggerDownload(
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;',
    `gaiaquery-data-${rows.length}.json`
  );
}

export function exportQueryDataAsVoTable(
  rows: StarRecord[],
  queryResult: GaiaQueryResponse | null,
  question: string
): void {
  const safeQuestion = escapeXml(question.trim() || queryResult?.question || 'GaiaQuery AI Export');
  const safeAdql = escapeXml(queryResult?.adql || '');

  const trLines = rows.map((s) => {
    const id = resolveStarIdentity(s);
    const tempK = estimateStarTemperatureK(s);
    const lumSolar = estimateStarLuminositySolar(s);
    const ageGyr = estimateStarAgeGyr(s);
    const fehDex = estimateStarMetallicityFeH(s);
    const cells = [
      escapeXml(s.source_id),
      escapeXml(id.properName),
      escapeXml(id.spectralClass),
      Number.isFinite(s.ra) ? s.ra.toFixed(6) : '',
      Number.isFinite(s.dec) ? s.dec.toFixed(6) : '',
      s.parallax !== null && Number.isFinite(s.parallax) ? s.parallax.toFixed(4) : '',
      s.distance_pc !== null && Number.isFinite(s.distance_pc) ? s.distance_pc.toFixed(2) : '',
      s.phot_g_mean_mag !== null && Number.isFinite(s.phot_g_mean_mag)
        ? s.phot_g_mean_mag.toFixed(3)
        : '',
      s.bp_rp !== null && Number.isFinite(s.bp_rp) ? s.bp_rp.toFixed(3) : '',
      typeof s.pmra === 'number' && Number.isFinite(s.pmra) ? s.pmra.toFixed(3) : '',
      typeof s.pmdec === 'number' && Number.isFinite(s.pmdec) ? s.pmdec.toFixed(3) : '',
      typeof s.radial_velocity === 'number' && Number.isFinite(s.radial_velocity)
        ? s.radial_velocity.toFixed(2)
        : '',
      String(tempK),
      lumSolar.toFixed(4),
      ageGyr.toFixed(2),
      fehDex.toFixed(2),
    ];
    return `      <TR>${cells.map((c) => `<TD>${c}</TD>`).join('')}</TR>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<VOTABLE version="1.4" xmlns="http://www.ivoa.net/xml/VOTable/v1.3">
  <RESOURCE type="results">
    <DESCRIPTION>GaiaQuery AI — ESA Gaia DR3 Export (${safeQuestion})</DESCRIPTION>
    <INFO name="QUERY_STATUS" value="OK"/>
    <PARAM name="QUESTION" datatype="char" arraysize="*" value="${safeQuestion}"/>
    <PARAM name="ADQL" datatype="char" arraysize="*" value="${safeAdql}"/>
    <TABLE name="gaia_dr3_results" nrows="${rows.length}">
      <FIELD name="source_id" datatype="char" arraysize="*" ucd="meta.id;meta.main"/>
      <FIELD name="proper_name" datatype="char" arraysize="*" ucd="meta.id"/>
      <FIELD name="spectral_class" datatype="char" arraysize="2" ucd="src.spType"/>
      <FIELD name="ra" datatype="double" unit="deg" ucd="pos.eq.ra;meta.main"/>
      <FIELD name="dec" datatype="double" unit="deg" ucd="pos.eq.dec;meta.main"/>
      <FIELD name="parallax" datatype="double" unit="mas" ucd="pos.parallax.trig"/>
      <FIELD name="distance_pc" datatype="double" unit="pc" ucd="pos.distance"/>
      <FIELD name="phot_g_mean_mag" datatype="float" unit="mag" ucd="phot.mag;em.opt"/>
      <FIELD name="bp_rp" datatype="float" unit="mag" ucd="phot.color"/>
      <FIELD name="pmra" datatype="double" unit="mas/yr" ucd="pos.pm;pos.eq.ra"/>
      <FIELD name="pmdec" datatype="double" unit="mas/yr" ucd="pos.pm;pos.eq.dec"/>
      <FIELD name="radial_velocity" datatype="float" unit="km/s" ucd="spect.dopplerVeloc"/>
      <FIELD name="teff_k" datatype="int" unit="K" ucd="phys.temperature.effective"/>
      <FIELD name="luminosity_solar" datatype="double" unit="Lsun" ucd="phys.luminosity"/>
      <FIELD name="est_age_gyr" datatype="float" unit="Gyr" ucd="time.age"/>
      <FIELD name="metallicity_feh" datatype="float" unit="dex" ucd="phys.abund.Fe"/>
      <DATA>
        <TABLEDATA>
${trLines.join('\n')}
        </TABLEDATA>
      </DATA>
    </TABLE>
  </RESOURCE>
</VOTABLE>
`;

  triggerDownload(xml, 'application/xml;charset=utf-8;', `gaiaquery-votable-${rows.length}.vot.xml`);
}

export function exportQueryAdqlScript(
  queryResult: GaiaQueryResponse | null,
  question: string
): void {
  const header = [
    `-- GaiaQuery AI · ESA Gaia DR3 ADQL Query`,
    `-- Exported: ${new Date().toISOString()}`,
    `-- Question: ${question.trim() || queryResult?.question || 'Custom Query'}`,
    queryResult?.explanation ? `-- Notes: ${queryResult.explanation}` : '',
    '',
    queryResult?.adql || '-- No ADQL query available yet.',
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  triggerDownload(header, 'text/plain;charset=utf-8;', 'gaiaquery-query.adql');
}

export { exportStarsToCsv, exportStarsToFits };
