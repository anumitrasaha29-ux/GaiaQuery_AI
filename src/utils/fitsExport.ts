import type { StarRecord } from '../types.ts';
import { resolveStarIdentity } from './starNaming.ts';
import { estimateStarLuminositySolar, estimateStarTemperatureK } from './starSonification.ts';

interface FitsFieldSpec {
  ttype: string;
  width: number;
  tform: string;
  tunit?: string;
  formatValue: (star: StarRecord) => string;
}

const FITS_BLOCK_BYTES = 2880;
const FITS_CARD_BYTES = 80;

function padAsciiCard(card: string): string {
  const ascii = card.replace(/[^\x20-\x7E]/g, ' ');
  return ascii.length >= FITS_CARD_BYTES
    ? ascii.slice(0, FITS_CARD_BYTES)
    : ascii.padEnd(FITS_CARD_BYTES, ' ');
}

function formatStringCard(keyword: string, value: string, comment?: string): string {
  const safeKey = keyword.padEnd(8, ' ').slice(0, 8);
  const escaped = value.replace(/'/g, "''").replace(/[^\x20-\x7E]/g, ' ');
  const quoted = `'${escaped.padEnd(8, ' ')}'`;
  const valPart = quoted.padEnd(20, ' ');
  const cmt = comment ? ` / ${comment}` : '';
  return padAsciiCard(`${safeKey}= ${valPart}${cmt}`);
}

function formatIntCard(keyword: string, value: number, comment?: string): string {
  const safeKey = keyword.padEnd(8, ' ').slice(0, 8);
  const valPart = String(Math.trunc(value)).padStart(20, ' ');
  const cmt = comment ? ` / ${comment}` : '';
  return padAsciiCard(`${safeKey}= ${valPart}${cmt}`);
}

function formatBoolCard(keyword: string, value: boolean, comment?: string): string {
  const safeKey = keyword.padEnd(8, ' ').slice(0, 8);
  const valPart = (value ? 'T' : 'F').padStart(20, ' ');
  const cmt = comment ? ` / ${comment}` : '';
  return padAsciiCard(`${safeKey}= ${valPart}${cmt}`);
}

function packCardsToFitsHeader(cards: string[]): Uint8Array {
  const endCard = padAsciiCard('END');
  const all = [...cards, endCard];
  const rawBytes = all.length * FITS_CARD_BYTES;
  const totalBytes = Math.ceil(rawBytes / FITS_BLOCK_BYTES) * FITS_BLOCK_BYTES;
  const out = new Uint8Array(totalBytes);
  out.fill(0x20);

  let offset = 0;
  for (const card of all) {
    for (let i = 0; i < FITS_CARD_BYTES; i++) {
      out[offset++] = card.charCodeAt(i);
    }
  }
  return out;
}

function fmtStr(val: string, width: number): string {
  const ascii = val.replace(/[^\x20-\x7E]/g, ' ').trim();
  return ascii.length >= width ? ascii.slice(0, width) : ascii.padEnd(width, ' ');
}

function fmtNum(val: number | null | undefined, width: number, decimals: number): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return 'NaN'.padStart(width, ' ');
  }
  const s = val.toFixed(decimals);
  return s.length > width ? val.toExponential(Math.max(1, decimals - 2)).padStart(width, ' ') : s.padStart(width, ' ');
}

const FITS_FIELDS: FitsFieldSpec[] = [
  {
    ttype: 'SOURCE_ID',
    width: 20,
    tform: 'A20',
    formatValue: (s) => fmtStr(s.source_id, 20),
  },
  {
    ttype: 'PROPER_NAME',
    width: 26,
    tform: 'A26',
    formatValue: (s) => fmtStr(resolveStarIdentity(s).properName, 26),
  },
  {
    ttype: 'AGENCY',
    width: 22,
    tform: 'A22',
    formatValue: (s) => fmtStr(resolveStarIdentity(s).primaryAgency, 22),
  },
  {
    ttype: 'SPECTRAL',
    width: 2,
    tform: 'A2',
    formatValue: (s) => fmtStr(resolveStarIdentity(s).spectralClass, 2),
  },
  {
    ttype: 'RA_DEG',
    width: 12,
    tform: 'F12.6',
    tunit: 'deg',
    formatValue: (s) => fmtNum(s.ra, 12, 6),
  },
  {
    ttype: 'DEC_DEG',
    width: 12,
    tform: 'F12.6',
    tunit: 'deg',
    formatValue: (s) => fmtNum(s.dec, 12, 6),
  },
  {
    ttype: 'DIST_PC',
    width: 10,
    tform: 'F10.2',
    tunit: 'pc',
    formatValue: (s) => fmtNum(s.distance_pc, 10, 2),
  },
  {
    ttype: 'PMRA',
    width: 10,
    tform: 'F10.3',
    tunit: 'mas/yr',
    formatValue: (s) => fmtNum(s.pmra, 10, 3),
  },
  {
    ttype: 'PMDEC',
    width: 10,
    tform: 'F10.3',
    tunit: 'mas/yr',
    formatValue: (s) => fmtNum(s.pmdec, 10, 3),
  },
  {
    ttype: 'PM_TOTAL',
    width: 10,
    tform: 'F10.3',
    tunit: 'mas/yr',
    formatValue: (s) => {
      const pm =
        typeof s.pm === 'number' && Number.isFinite(s.pm)
          ? s.pm
          : typeof s.pmra === 'number' && typeof s.pmdec === 'number'
            ? Math.hypot(s.pmra, s.pmdec)
            : null;
      return fmtNum(pm, 10, 3);
    },
  },
  {
    ttype: 'RAD_VEL',
    width: 10,
    tform: 'F10.2',
    tunit: 'km/s',
    formatValue: (s) => fmtNum(s.radial_velocity, 10, 2),
  },
  {
    ttype: 'GMAG',
    width: 8,
    tform: 'F8.3',
    tunit: 'mag',
    formatValue: (s) => fmtNum(s.phot_g_mean_mag, 8, 3),
  },
  {
    ttype: 'BP_RP',
    width: 8,
    tform: 'F8.3',
    tunit: 'mag',
    formatValue: (s) => fmtNum(s.bp_rp, 8, 3),
  },
  {
    ttype: 'TEFF_K',
    width: 8,
    tform: 'I8',
    tunit: 'K',
    formatValue: (s) => String(estimateStarTemperatureK(s)).padStart(8, ' '),
  },
  {
    ttype: 'LUM_SOL',
    width: 11,
    tform: 'F11.4',
    tunit: 'Lsun',
    formatValue: (s) => fmtNum(estimateStarLuminositySolar(s), 11, 4),
  },
];

/**
 * Generates a standard NASA/IAU FITS binary buffer containing a Primary HDU
 * followed by a 2-D ASCII TABLE extension with full astrometry, kinematics, and photometry.
 */
export function buildFitsBinary(rows: StarRecord[]): Uint8Array {
  const rowWidth = FITS_FIELDS.reduce((acc, f) => acc + f.width + 1, 0);

  const primaryHeader = packCardsToFitsHeader([
    formatBoolCard('SIMPLE', true, 'Standard FITS format'),
    formatIntCard('BITPIX', 8, 'Character data'),
    formatIntCard('NAXIS', 0, 'No primary image array'),
    formatBoolCard('EXTEND', true, 'Contains ASCII TABLE extension'),
    formatStringCard('ORIGIN', 'GaiaQuery AI', 'ESA Gaia DR3 Explorer'),
    formatStringCard('DATE', new Date().toISOString().slice(0, 19), 'UTC export timestamp'),
  ]);

  const extCards: string[] = [
    formatStringCard('XTENSION', 'TABLE', 'ASCII table extension'),
    formatIntCard('BITPIX', 8, '8-bit ASCII characters'),
    formatIntCard('NAXIS', 2, '2-dimensional ASCII table'),
    formatIntCard('NAXIS1', rowWidth, 'Width of each row in bytes'),
    formatIntCard('NAXIS2', rows.length, 'Number of star records'),
    formatIntCard('PCOUNT', 0, 'No random parameters'),
    formatIntCard('GCOUNT', 1, 'One data table'),
    formatIntCard('TFIELDS', FITS_FIELDS.length, 'Number of columns per row'),
    formatStringCard('EXTNAME', 'GAIA_KINEMATICS', 'Astrometry & 3D Kinematics'),
  ];

  let tbcol = 1;
  FITS_FIELDS.forEach((field, i) => {
    const idx = i + 1;
    extCards.push(formatStringCard(`TTYPE${idx}`, field.ttype, `Column ${idx}`));
    extCards.push(formatIntCard(`TBCOL${idx}`, tbcol, '1-based start column'));
    extCards.push(formatStringCard(`TFORM${idx}`, field.tform, 'ASCII format'));
    if (field.tunit) {
      extCards.push(formatStringCard(`TUNIT${idx}`, field.tunit, 'Physical unit'));
    }
    tbcol += field.width + 1;
  });

  const tableHeader = packCardsToFitsHeader(extCards);

  const rawDataBytes = rowWidth * rows.length;
  const paddedDataBytes =
    rawDataBytes === 0 ? 0 : Math.ceil(rawDataBytes / FITS_BLOCK_BYTES) * FITS_BLOCK_BYTES;
  const tableData = new Uint8Array(paddedDataBytes);
  tableData.fill(0x20);

  for (let r = 0; r < rows.length; r++) {
    const star = rows[r];
    const line = FITS_FIELDS.map((f) => `${f.formatValue(star)} `).join('');
    const rowOffset = r * rowWidth;
    for (let c = 0; c < rowWidth; c++) {
      tableData[rowOffset + c] = line.charCodeAt(c);
    }
  }

  const out = new Uint8Array(primaryHeader.length + tableHeader.length + tableData.length);
  out.set(primaryHeader, 0);
  out.set(tableHeader, primaryHeader.length);
  out.set(tableData, primaryHeader.length + tableHeader.length);
  return out;
}

export function exportStarsToFits(rows: StarRecord[]): void {
  const bytes = buildFitsBinary(rows);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: 'application/fits' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `gaia-kinematics-${rows.length}.fits`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
