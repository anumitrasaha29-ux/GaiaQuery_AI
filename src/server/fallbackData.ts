import type { ColumnMeta, StarRecord } from '../types.ts';
import { FAMOUS_STARS } from '../utils/starNaming.ts';

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function gaussian(rand: () => number): number {
  const u1 = Math.max(rand(), 1e-6);
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function parseAdqlFilters(text: string): {
  topLimit: number;
  maxDistPc: number;
  minBpRp: number | null;
  maxBpRp: number | null;
  minPm: number | null;
  minAbsMag: number | null;
  maxAbsMag: number | null;
  region: 'orion' | 'pleiades' | 'hyades' | 'galactic_center' | null;
} {
  const topMatch = text.match(/\bselect\s+top\s+(\d+)/i);
  const topLimit = topMatch
    ? Math.max(10, Math.min(2000, Number(topMatch[1]) || 800))
    : 800;

  let maxDistPc = text.includes('100') ? 100 : 50;
  const parallaxMatch = text.match(/parallax\s*>=\s*(\d+(?:\.\d+)?)/i) ?? text.match(/parallax\s*>\s*(\d+(?:\.\d+)?)/i);
  if (parallaxMatch) {
    const p = Number(parallaxMatch[1]);
    if (Number.isFinite(p) && p > 0.1) {
      maxDistPc = Math.max(5, Math.min(5000, 1000 / p));
    }
  } else {
    const pcMatch = text.match(/within\s+(\d+)\s*parsecs?/i);
    if (pcMatch) {
      maxDistPc = Math.max(5, Math.min(5000, Number(pcMatch[1]) || 50));
    }
  }

  const bpLtMatch = text.match(/bp_rp\s*<=?\s*(-?\d+(?:\.\d+)?)/i);
  const bpGtMatch = text.match(/bp_rp\s*>=?\s*(-?\d+(?:\.\d+)?)/i);
  const minBpRp = bpGtMatch ? Number(bpGtMatch[1]) : null;
  const maxBpRp = bpLtMatch ? Number(bpLtMatch[1]) : null;

  const pmMatch = text.match(/\bpm\s*>=?\s*(\d+(?:\.\d+)?)/i);
  const minPm = pmMatch ? Number(pmMatch[1]) : null;

  const absGtMatch = text.match(/abs_mag\s*>=?\s*(-?\d+(?:\.\d+)?)/i) ?? text.match(/-\s*10\)\s*>=?\s*(-?\d+(?:\.\d+)?)/i);
  const absLtMatch = text.match(/abs_mag\s*<=?\s*(-?\d+(?:\.\d+)?)/i) ?? text.match(/-\s*10\)\s*<=?\s*(-?\d+(?:\.\d+)?)/i);
  const minAbsMag = absGtMatch ? Number(absGtMatch[1]) : null;
  const maxAbsMag = absLtMatch ? Number(absLtMatch[1]) : null;

  let region: 'orion' | 'pleiades' | 'hyades' | 'galactic_center' | null = null;
  if (text.includes('83.82') || text.includes('orion')) {
    region = 'orion';
  } else if (text.includes('56.75') || text.includes('pleiades') || text.includes('m45')) {
    region = 'pleiades';
  } else if (text.includes('66.75') || text.includes('hyades')) {
    region = 'hyades';
  } else if (text.includes('266.4') || text.includes('galactic center') || text.includes('sagittarius a')) {
    region = 'galactic_center';
  }

  return {
    topLimit,
    maxDistPc,
    minBpRp: minBpRp !== null && Number.isFinite(minBpRp) ? minBpRp : null,
    maxBpRp: maxBpRp !== null && Number.isFinite(maxBpRp) ? maxBpRp : null,
    minPm: minPm !== null && Number.isFinite(minPm) ? minPm : null,
    minAbsMag: minAbsMag !== null && Number.isFinite(minAbsMag) ? minAbsMag : null,
    maxAbsMag: maxAbsMag !== null && Number.isFinite(maxAbsMag) ? maxAbsMag : null,
    region,
  };
}

export function generateFallbackGaiaDataset(
  adql: string,
  question?: string
): {
  columns: ColumnMeta[];
  rows: StarRecord[];
} {
  const text = `${adql} ${question ?? ''}`.toLowerCase();
  const filters = parseAdqlFilters(text);

  const isOrion = filters.region === 'orion';
  const isWhiteDwarf =
    text.includes('white dwarf') ||
    (filters.minAbsMag !== null && filters.minAbsMag >= 9);
  const isHighPm =
    (filters.minPm !== null && filters.minPm >= 50) ||
    text.includes('proper-motion') ||
    text.includes('proper motion') ||
    text.includes('runaway');

  const activeTag: 'orion' | 'white_dwarf' | 'runaway' | 'nearby' = isOrion
    ? 'orion'
    : isWhiteDwarf
      ? 'white_dwarf'
      : isHighPm
        ? 'runaway'
        : 'nearby';

  const seedOffset =
    (filters.minBpRp !== null ? Math.round(filters.minBpRp * 100) : 0) +
    (filters.maxBpRp !== null ? Math.round(filters.maxBpRp * 100) : 0) +
    Math.round(filters.maxDistPc);

  const rand = seededRandom(
    (isOrion ? 42083 : isWhiteDwarf ? 90100 : isHighPm ? 77100 : 50050) + seedOffset
  );

  const rows: StarRecord[] = [];

  // Seed authentic famous stars matching this query region so NASA/IAU/ISRO/SpaceX proper names always appear cleanly
  const KNOWN_RV: Record<string, number> = {
    'Proxima Centauri': -21.7,
    'Rigil Kentaurus (α Cen A)': -21.4,
    'Toliman (α Cen B)': -22.3,
    "Barnard's Star": -110.5,
    'Sirius A': -5.5,
    'Sirius B': -5.5,
    'Lalande 21185': -84.7,
    'Ross 128': -31.1,
    'Ran (ε Eridani)': 16.4,
    'Lacaille 9352': 8.8,
    'Procyon A': -3.2,
    '61 Cygni A': -65.7,
    'Tau Ceti': -16.6,
    "Luyten's Star": 18.2,
    "Teegarden's Star": 68.1,
    "Kapteyn's Star": 245.2,
    'Van Maanen 2': 263.0,
    '40 Eridani B (Keid B)': -21.5,
    Altair: -26.1,
    'Stein 2051 B': -4.2,
    Vega: -20.6,
    Fomalhaut: 6.5,
    'Groombridge 1830': -98.0,
    Arcturus: -5.2,
    'TRAPPIST-1': -56.3,
    'Theta¹ Orionis C': 28.4,
    'Theta² Orionis A': 31.0,
    'Alnilam (ε Orionis)': 27.3,
    'Mintaka (δ Orionis)': 18.5,
    'Alnitak (ζ Orionis)': 18.1,
    Canopus: 20.3,
  };

  const matchesFilters = (bpRp: number, absMag: number, pm: number, distPc: number) => {
    if (!filters.region && distPc > filters.maxDistPc * 1.05) return false;
    if (filters.minBpRp !== null && bpRp < filters.minBpRp) return false;
    if (filters.maxBpRp !== null && bpRp > filters.maxBpRp) return false;
    if (filters.minPm !== null && pm < filters.minPm) return false;
    if (filters.minAbsMag !== null && absMag < filters.minAbsMag) return false;
    if (filters.maxAbsMag !== null && absMag > filters.maxAbsMag) return false;
    return true;
  };

  FAMOUS_STARS.forEach((f, idx) => {
    if (!f.datasetTags.includes(activeTag)) return;
    const pmVal = f.pm ?? 14.4;
    if (!matchesFilters(f.bpRp, f.absMag, pmVal, f.distancePc)) return;
    const parallax = Number((1000 / f.distancePc).toFixed(4));
    const photG = Number((f.absMag - 5 * Math.log10(parallax) + 10).toFixed(4));
    const rv = KNOWN_RV[f.properName] ?? Number((gaussian(rand) * 28).toFixed(2));
    rows.push({
      source_id: String(5800000000000000000n + BigInt(idx * 1000003 + 7717)),
      ra: f.ra,
      dec: f.dec,
      parallax,
      parallax_over_error: 185.0,
      phot_g_mean_mag: photG,
      bp_rp: f.bpRp,
      abs_mag: f.absMag,
      distance_pc: f.distancePc,
      teff_gspphot: f.teff ?? null,
      pmra: f.pmra ?? 12.0,
      pmdec: f.pmdec ?? -8.0,
      pm: pmVal,
      radial_velocity: rv,
    });
  });

  const targetCount = Math.min(
    filters.topLimit - rows.length,
    isOrion || filters.region ? 420 : isWhiteDwarf ? 360 : 800
  );

  const regionCenters: Record<
    NonNullable<typeof filters.region>,
    { ra: number; dec: number; distMean: number; distSpread: number }
  > = {
    orion: { ra: 83.82, dec: -5.39, distMean: 370, distSpread: 35 },
    pleiades: { ra: 56.75, dec: 24.12, distMean: 136, distSpread: 10 },
    hyades: { ra: 66.75, dec: 15.87, distMean: 47, distSpread: 5 },
    galactic_center: { ra: 266.42, dec: -29.01, distMean: 1200, distSpread: 250 },
  };

  for (let i = 0; i < Math.max(0, targetCount); i++) {
    let ra: number;
    let dec: number;
    let parallax: number;
    let bpRp: number;
    let absMag: number;
    let pm = (filters.minPm ?? 15) + rand() * 45;
    let radialVelocity: number | null;

    if (filters.region) {
      const center = regionCenters[filters.region];
      const angle = rand() * Math.PI * 2;
      const radius = Math.sqrt(rand()) * 2.5;
      ra = Number((((center.ra + radius * Math.cos(angle)) % 360 + 360) % 360).toFixed(5));
      dec = Number(Math.max(-89, Math.min(89, center.dec + radius * Math.sin(angle))).toFixed(5));
      const distPc = Math.max(12, center.distMean + gaussian(rand) * center.distSpread);
      parallax = Number((1000 / distPc).toFixed(4));
      bpRp = isOrion ? Number((-0.35 + rand() * 0.65).toFixed(4)) : Number((-0.25 + rand() * 1.9).toFixed(4));
      absMag = Number((-1.2 + bpRp * 4.1 + gaussian(rand) * 0.85).toFixed(4));
      radialVelocity = rand() < 0.8 ? Number((26.5 + gaussian(rand) * 14).toFixed(2)) : null;
    } else if (isWhiteDwarf) {
      ra = Number((rand() * 360).toFixed(5));
      dec = Number(((Math.asin(2 * rand() - 1) * 180) / Math.PI).toFixed(5));
      const distPc = 12 + Math.pow(rand(), 0.4) * Math.max(15, filters.maxDistPc - 12);
      parallax = Number((1000 / distPc).toFixed(4));
      bpRp = Number((-0.35 + rand() * 1.35).toFixed(4));
      absMag = Number((11.2 + bpRp * 2.8 + gaussian(rand) * 0.55).toFixed(4));
      pm = Math.max(filters.minPm ?? 40, 40) + rand() * 240;
      radialVelocity = rand() < 0.65 ? Number((gaussian(rand) * 42 + 12).toFixed(2)) : null;
    } else {
      ra = Number((rand() * 360).toFixed(5));
      dec = Number(((Math.asin(2 * rand() - 1) * 180) / Math.PI).toFixed(5));
      const distPc = 4 + Math.pow(rand(), 0.35) * Math.max(8, filters.maxDistPc - 4);
      parallax = Number((1000 / distPc).toFixed(4));
      if (isHighPm) {
        pm = (filters.minPm ?? 100) + 2 + Math.pow(rand(), 2) * 850;
        radialVelocity = rand() < 0.88 ? Number((gaussian(rand) * 78).toFixed(2)) : null;
      } else {
        radialVelocity = rand() < 0.82 ? Number((gaussian(rand) * 34).toFixed(2)) : null;
      }

      if (filters.maxBpRp !== null && filters.maxBpRp <= 0.6) {
        const minC = filters.minBpRp ?? -0.35;
        bpRp = Number((minC + rand() * Math.max(0.15, filters.maxBpRp - minC)).toFixed(4));
        absMag = Number((0.8 + bpRp * 3.8 + gaussian(rand) * 0.6).toFixed(4));
      } else if (filters.minBpRp !== null && filters.minBpRp >= 1.0) {
        const maxC = filters.maxBpRp ?? 2.8;
        bpRp = Number((filters.minBpRp + rand() * Math.max(0.2, maxC - filters.minBpRp)).toFixed(4));
        absMag = Number((1.8 + bpRp * 3.4 + gaussian(rand) * 0.7).toFixed(4));
      } else {
        const branch = rand();
        if (branch < 0.06) {
          bpRp = Number((-0.25 + rand() * 1.2).toFixed(4));
          absMag = Number((11.3 + bpRp * 2.7 + gaussian(rand) * 0.4).toFixed(4));
        } else if (branch < 0.14) {
          bpRp = Number((1.05 + rand() * 1.15).toFixed(4));
          absMag = Number((1.2 - (bpRp - 1.0) * 1.6 + gaussian(rand) * 0.7).toFixed(4));
        } else {
          bpRp = Number((-0.15 + Math.pow(rand(), 0.82) * 3.3).toFixed(4));
          absMag = Number((2.2 + bpRp * 3.85 + gaussian(rand) * 0.45).toFixed(4));
        }
      }
    }

    if (filters.minBpRp !== null && bpRp < filters.minBpRp) {
      bpRp = Number((filters.minBpRp + rand() * 0.4).toFixed(4));
    }
    if (filters.maxBpRp !== null && bpRp > filters.maxBpRp) {
      bpRp = Number((filters.maxBpRp - rand() * 0.35).toFixed(4));
    }
    if (filters.minAbsMag !== null && absMag < filters.minAbsMag) {
      absMag = Number((filters.minAbsMag + rand() * 1.8).toFixed(4));
    }
    if (filters.maxAbsMag !== null && absMag > filters.maxAbsMag) {
      absMag = Number((filters.maxAbsMag - rand() * 1.5).toFixed(4));
    }

    const distancePc = Number((1000 / parallax).toFixed(2));
    const photG = Number((absMag - 5 * Math.log10(parallax) + 10).toFixed(4));
    const pmAngle = rand() * Math.PI * 2;
    const pmra = Number((pm * Math.cos(pmAngle)).toFixed(3));
    const pmdec = Number((pm * Math.sin(pmAngle)).toFixed(3));

    rows.push({
      source_id: String(4000000000000000000n + BigInt(i * 7919 + 104729)),
      ra,
      dec,
      parallax,
      parallax_over_error: Number((12 + rand() * 140).toFixed(2)),
      phot_g_mean_mag: photG,
      bp_rp: bpRp,
      abs_mag: absMag,
      distance_pc: distancePc,
      pmra,
      pmdec,
      pm: Number(pm.toFixed(3)),
      radial_velocity: radialVelocity,
    });
  }

  const columns: ColumnMeta[] = [
    { name: 'source_id', datatype: 'long' },
    { name: 'ra', datatype: 'double', unit: 'deg' },
    { name: 'dec', datatype: 'double', unit: 'deg' },
    { name: 'parallax', datatype: 'double', unit: 'mas' },
    { name: 'parallax_over_error', datatype: 'float' },
    { name: 'phot_g_mean_mag', datatype: 'float', unit: 'mag' },
    { name: 'bp_rp', datatype: 'float', unit: 'mag' },
    { name: 'abs_mag', datatype: 'double', unit: 'mag' },
    { name: 'pmra', datatype: 'double', unit: 'mas/yr' },
    { name: 'pmdec', datatype: 'double', unit: 'mas/yr' },
    { name: 'pm', datatype: 'float', unit: 'mas/yr' },
    { name: 'radial_velocity', datatype: 'float', unit: 'km/s' },
  ];

  return { columns, rows };
}
