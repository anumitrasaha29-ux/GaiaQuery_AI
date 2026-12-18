import { VALID_GAIA_COLUMNS } from '../constants.ts';

export interface AdqlToken {
  text: string;
  className: string;
}

const ADQL_KEYWORDS = new Set([
  'SELECT',
  'TOP',
  'FROM',
  'WHERE',
  'AND',
  'OR',
  'NOT',
  'AS',
  'ORDER',
  'BY',
  'ASC',
  'DESC',
  'IS',
  'NULL',
  'BETWEEN',
  'IN',
  'GROUP',
  'HAVING',
  'DISTINCT',
]);

const ADQL_FUNCTIONS = new Set([
  'LOG10',
  'SQRT',
  'POWER',
  'ABS',
  'CONTAINS',
  'POINT',
  'CIRCLE',
  'DISTANCE',
  'AVG',
  'COUNT',
  'MIN',
  'MAX',
]);

const VALID_COL_SET = new Set<string>(VALID_GAIA_COLUMNS);

/**
 * Tokenizes an ADQL string into styled spans for safe React rendering.
 */
export function tokenizeAdql(adql: string): AdqlToken[] {
  const tokenRegex =
    /('[^']*')|(\bgaiadr3\.gaia_source\b)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const tokens: AdqlToken[] = [];
  let lastIndex = 0;

  for (const match of adql.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({
        text: adql.slice(lastIndex, idx),
        className: 'text-slate-400',
      });
    }

    const token = match[0];
    if (match[1]) {
      tokens.push({ text: token, className: 'text-emerald-300' });
    } else if (match[2]) {
      tokens.push({ text: token, className: 'text-amber-300 font-semibold' });
    } else if (match[3]) {
      tokens.push({ text: token, className: 'text-violet-300' });
    } else if (ADQL_KEYWORDS.has(token.toUpperCase())) {
      tokens.push({ text: token, className: 'text-sky-400 font-semibold' });
    } else if (ADQL_FUNCTIONS.has(token.toUpperCase())) {
      tokens.push({ text: token, className: 'text-amber-400' });
    } else if (VALID_COL_SET.has(token.toLowerCase())) {
      tokens.push({ text: token, className: 'text-slate-100' });
    } else {
      tokens.push({ text: token, className: 'text-slate-300' });
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < adql.length) {
    tokens.push({
      text: adql.slice(lastIndex),
      className: 'text-slate-400',
    });
  }

  return tokens;
}
