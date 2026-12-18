import { enrichStarSpectralClass, getSpectralClass } from '../constants.ts';
import type { SpectralClass, StarRecord } from '../types.ts';

export interface FamousStarEntry {
  properName: string;
  catalogDesignation: string;
  agencies: string[];
  ra: number;
  dec: number;
  distancePc: number;
  bpRp: number;
  absMag: number;
  teff?: number;
  pmra?: number;
  pmdec?: number;
  pm?: number;
  datasetTags: Array<'nearby' | 'orion' | 'white_dwarf' | 'runaway'>;
}

export const FAMOUS_STARS: FamousStarEntry[] = [
  {
    properName: 'Proxima Centauri',
    catalogDesignation: 'GJ 551 · α Cen C',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3', 'IAU'],
    ra: 217.4289,
    dec: -62.6795,
    distancePc: 1.3,
    bpRp: 3.8,
    absMag: 15.6,
    teff: 3042,
    pmra: -3775.7,
    pmdec: 765.5,
    pm: 3852.6,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Rigil Kentaurus (α Cen A)',
    catalogDesignation: 'HD 128620 · HIP 71683',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 219.9021,
    dec: -60.834,
    distancePc: 1.34,
    bpRp: 0.78,
    absMag: 4.38,
    teff: 5790,
    pmra: -3679.2,
    pmdec: 473.7,
    pm: 3709.6,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Toliman (α Cen B)',
    catalogDesignation: 'HD 128621 · HIP 71681',
    agencies: ['IAU', 'NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 219.8961,
    dec: -60.8375,
    distancePc: 1.34,
    bpRp: 1.05,
    absMag: 5.71,
    teff: 5260,
    pmra: -3614.3,
    pmdec: 802.9,
    pm: 3702.4,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: "Barnard's Star",
    catalogDesignation: 'GJ 699 · HIP 87937',
    agencies: ['IAU', 'NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 269.4521,
    dec: 4.6934,
    distancePc: 1.83,
    bpRp: 2.83,
    absMag: 13.21,
    teff: 3134,
    pmra: -801.5,
    pmdec: 10362.4,
    pm: 10393.3,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Sirius A',
    catalogDesignation: 'α CMa A · HD 48915',
    agencies: ['IAU', 'NASA', 'ISRO AstroSat', 'SpaceX StarNav'],
    ra: 101.2872,
    dec: -16.7161,
    distancePc: 2.64,
    bpRp: 0.01,
    absMag: 1.43,
    teff: 9940,
    pmra: -546.0,
    pmdec: -1223.1,
    pm: 1339.4,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Sirius B',
    catalogDesignation: 'α CMa B · WD 0642-166',
    agencies: ['NASA MAST', 'ISRO AstroSat UVIT', 'ESA Gaia DR3'],
    ra: 101.2885,
    dec: -16.7131,
    distancePc: 2.64,
    bpRp: -0.32,
    absMag: 11.18,
    teff: 25200,
    pmra: -546.0,
    pmdec: -1223.1,
    pm: 1339.4,
    datasetTags: ['nearby', 'white_dwarf', 'runaway'],
  },
  {
    properName: 'Lalande 21185',
    catalogDesignation: 'HD 95735 · GJ 411',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3', 'SIMBAD'],
    ra: 165.8341,
    dec: 35.9699,
    distancePc: 2.55,
    bpRp: 2.22,
    absMag: 10.48,
    teff: 3547,
    pmra: -580.3,
    pmdec: -4776.6,
    pm: 4811.7,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Ross 128',
    catalogDesignation: 'FI Vir · GJ 447',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 176.935,
    dec: 0.8046,
    distancePc: 3.37,
    bpRp: 2.79,
    absMag: 13.5,
    teff: 3192,
    pmra: 605.6,
    pmdec: -1231.0,
    pm: 1372.0,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Ran (ε Eridani)',
    catalogDesignation: 'HD 22049 · HIP 16537',
    agencies: ['IAU', 'NASA Exoplanet Archive', 'SpaceX StarNav'],
    ra: 53.2327,
    dec: -9.4583,
    distancePc: 3.22,
    bpRp: 1.07,
    absMag: 6.19,
    teff: 5084,
    pmra: -974.8,
    pmdec: 20.9,
    pm: 975.0,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Lacaille 9352',
    catalogDesignation: 'HD 217987 · GJ 887',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 346.4668,
    dec: -35.8531,
    distancePc: 3.29,
    bpRp: 2.18,
    absMag: 9.76,
    teff: 3626,
    pmra: 6766.0,
    pmdec: 1330.3,
    pm: 6895.5,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Procyon A',
    catalogDesignation: 'α CMi A · HD 61421',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 114.8255,
    dec: 5.225,
    distancePc: 3.51,
    bpRp: 0.56,
    absMag: 2.66,
    teff: 6530,
    pmra: -714.6,
    pmdec: -1036.8,
    pm: 1259.2,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: '61 Cygni A',
    catalogDesignation: 'HD 201091 · HIP 104214',
    agencies: ['IAU', 'NASA', 'ESA Gaia DR3'],
    ra: 316.7248,
    dec: 38.7494,
    distancePc: 3.49,
    bpRp: 1.44,
    absMag: 7.49,
    teff: 4526,
    pmra: 4164.2,
    pmdec: 3250.0,
    pm: 5282.3,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Tau Ceti',
    catalogDesignation: 'HD 10700 · HIP 8102',
    agencies: ['IAU', 'NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 26.017,
    dec: -15.9375,
    distancePc: 3.65,
    bpRp: 0.91,
    absMag: 5.69,
    teff: 5344,
    pmra: -1721.7,
    pmdec: 854.9,
    pm: 1922.3,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: "Luyten's Star",
    catalogDesignation: 'GJ 273 · HIP 36208',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 111.8521,
    dec: 5.2258,
    distancePc: 3.79,
    bpRp: 2.69,
    absMag: 11.97,
    teff: 3382,
    pmra: 571.3,
    pmdec: -3694.2,
    pm: 3738.1,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: "Teegarden's Star",
    catalogDesignation: '2MASS J02530084+1652532',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 43.2537,
    dec: 16.8813,
    distancePc: 3.83,
    bpRp: 3.62,
    absMag: 17.22,
    teff: 2904,
    pmra: 3429.1,
    pmdec: -3805.5,
    pm: 5122.7,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: "Kapteyn's Star",
    catalogDesignation: 'HD 33793 · GJ 191',
    agencies: ['NASA Exoplanet Archive', 'ESA Gaia DR3'],
    ra: 77.9191,
    dec: -45.0184,
    distancePc: 3.93,
    bpRp: 1.98,
    absMag: 10.87,
    teff: 3570,
    pmra: 6491.2,
    pmdec: -5708.6,
    pm: 8644.6,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Van Maanen 2',
    catalogDesignation: 'WD 0046+051 · GJ 35',
    agencies: ['NASA MAST', 'ISRO AstroSat UVIT', 'ESA Gaia DR3'],
    ra: 12.2912,
    dec: 5.3886,
    distancePc: 4.31,
    bpRp: 0.48,
    absMag: 14.15,
    teff: 6130,
    pmra: 1231.5,
    pmdec: -2711.9,
    pm: 2978.4,
    datasetTags: ['nearby', 'white_dwarf', 'runaway'],
  },
  {
    properName: '40 Eridani B (Keid B)',
    catalogDesignation: 'WD 0413-077 · HD 26976',
    agencies: ['NASA', 'ISRO AstroSat', 'ESA Gaia DR3'],
    ra: 63.818,
    dec: -7.658,
    distancePc: 5.01,
    bpRp: -0.14,
    absMag: 11.01,
    teff: 16500,
    pmra: -2240.1,
    pmdec: -3420.2,
    pm: 4088.6,
    datasetTags: ['nearby', 'white_dwarf', 'runaway'],
  },
  {
    properName: 'Altair',
    catalogDesignation: 'α Aql · HD 187642',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 297.6958,
    dec: 8.8683,
    distancePc: 5.13,
    bpRp: 0.27,
    absMag: 2.21,
    teff: 7550,
    pmra: 536.2,
    pmdec: 385.3,
    pm: 660.3,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Stein 2051 B',
    catalogDesignation: 'WD 0426+588 · GJ 169.1 B',
    agencies: ['NASA Hubble', 'ESA Gaia DR3'],
    ra: 67.8004,
    dec: 58.977,
    distancePc: 5.5,
    bpRp: 0.38,
    absMag: 13.7,
    teff: 7120,
    pmra: 1337.0,
    pmdec: -1957.0,
    pm: 2370.1,
    datasetTags: ['nearby', 'white_dwarf', 'runaway'],
  },
  {
    properName: 'Vega',
    catalogDesignation: 'α Lyr · HD 172167',
    agencies: ['IAU', 'NASA', 'ISRO AstroSat', 'SpaceX StarNav'],
    ra: 279.2347,
    dec: 38.7837,
    distancePc: 7.68,
    bpRp: 0.0,
    absMag: 0.58,
    teff: 9602,
    pmra: 200.9,
    pmdec: 286.2,
    pm: 349.7,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Fomalhaut',
    catalogDesignation: 'α PsA · HD 216956',
    agencies: ['IAU', 'NASA JWST', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 344.4127,
    dec: -29.6222,
    distancePc: 7.7,
    bpRp: 0.09,
    absMag: 1.72,
    teff: 8590,
    pmra: 328.9,
    pmdec: -164.7,
    pm: 367.8,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Groombridge 1830',
    catalogDesignation: 'CF UMa · HD 103095',
    agencies: ['NASA', 'ESA Gaia DR3', 'SIMBAD'],
    ra: 178.2449,
    dec: 37.7187,
    distancePc: 9.16,
    bpRp: 0.96,
    absMag: 6.61,
    teff: 4820,
    pmra: 4003.9,
    pmdec: -5813.6,
    pm: 7058.8,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'Arcturus',
    catalogDesignation: 'α Boo · HD 124897',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 213.9153,
    dec: 19.1824,
    distancePc: 11.26,
    bpRp: 1.48,
    absMag: -0.3,
    teff: 4286,
    pmra: -1093.4,
    pmdec: -2000.0,
    pm: 2279.4,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'TRAPPIST-1',
    catalogDesignation: '2MASS J23062928-0502285',
    agencies: ['NASA JWST/Spitzer', 'ESA Gaia DR3'],
    ra: 346.6223,
    dec: -5.0414,
    distancePc: 12.47,
    bpRp: 4.1,
    absMag: 16.9,
    teff: 2566,
    pmra: 930.8,
    pmdec: -479.4,
    pm: 1047.0,
    datasetTags: ['nearby', 'runaway'],
  },
  {
    properName: 'GD 71',
    catalogDesignation: 'WD 0549+158',
    agencies: ['ISRO AstroSat UVIT', 'NASA HST', 'ESA Gaia DR3'],
    ra: 88.1125,
    dec: 15.8869,
    distancePc: 49.0,
    bpRp: -0.36,
    absMag: 10.6,
    teff: 32747,
    pmra: 41.2,
    pmdec: -162.8,
    pm: 167.9,
    datasetTags: ['white_dwarf'],
  },
  {
    properName: 'G 191-B2B',
    catalogDesignation: 'WD 0501+527',
    agencies: ['NASA HST', 'ISRO AstroSat UVIT', 'ESA Gaia DR3'],
    ra: 76.3775,
    dec: 52.8311,
    distancePc: 52.5,
    bpRp: -0.42,
    absMag: 9.8,
    teff: 52500,
    pmra: 12.4,
    pmdec: -95.2,
    pm: 96.0,
    datasetTags: ['white_dwarf'],
  },
  {
    properName: 'HZ 43',
    catalogDesignation: 'WD 1314+293',
    agencies: ['NASA EUVE', 'ISRO AstroSat UVIT', 'ESA Gaia DR3'],
    ra: 199.0913,
    dec: 29.0994,
    distancePc: 60.0,
    bpRp: -0.4,
    absMag: 9.4,
    teff: 50370,
    pmra: -158.0,
    pmdec: -102.0,
    pm: 188.1,
    datasetTags: ['white_dwarf'],
  },
  {
    properName: 'Theta¹ Orionis C',
    catalogDesignation: 'HD 37022 · Trapezium Core',
    agencies: ['NASA Chandra/JWST', 'ISRO AstroSat', 'ESA Gaia DR3'],
    ra: 83.8186,
    dec: -5.3897,
    distancePc: 410,
    bpRp: -0.34,
    absMag: -3.2,
    teff: 39000,
    pmra: 1.8,
    pmdec: 0.4,
    pm: 1.84,
    datasetTags: ['orion'],
  },
  {
    properName: 'Theta² Orionis A',
    catalogDesignation: 'HD 37041 · M42 OB',
    agencies: ['NASA MAST', 'ESA Gaia DR3', 'SIMBAD'],
    ra: 83.8454,
    dec: -5.4161,
    distancePc: 390,
    bpRp: -0.28,
    absMag: -2.8,
    teff: 34600,
    pmra: 1.5,
    pmdec: 0.6,
    pm: 1.62,
    datasetTags: ['orion'],
  },
  {
    properName: 'Nu Orionis (NU Ori)',
    catalogDesignation: 'HD 37061 · M43 Illuminator',
    agencies: ['NASA', 'ISRO AstroSat UVIT', 'ESA Gaia DR3'],
    ra: 83.881,
    dec: -5.2673,
    distancePc: 410,
    bpRp: -0.18,
    absMag: -1.9,
    teff: 28000,
    pmra: 1.9,
    pmdec: -0.3,
    pm: 1.92,
    datasetTags: ['orion'],
  },
  {
    properName: 'Hatysa (ι Orionis)',
    catalogDesignation: 'HD 37043 · HIP 26241',
    agencies: ['IAU', 'NASA', 'ISRO AstroSat', 'ESA Gaia DR3'],
    ra: 83.8583,
    dec: -5.9099,
    distancePc: 410,
    bpRp: -0.31,
    absMag: -4.1,
    teff: 31500,
    pmra: 1.3,
    pmdec: -0.5,
    pm: 1.39,
    datasetTags: ['orion'],
  },
  {
    properName: 'Alnilam (ε Orionis)',
    catalogDesignation: 'HD 37128 · HIP 26311',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 84.0534,
    dec: -1.2019,
    distancePc: 412,
    bpRp: -0.24,
    absMag: -6.4,
    teff: 27500,
    pmra: 1.4,
    pmdec: -1.1,
    pm: 1.78,
    datasetTags: ['orion'],
  },
  {
    properName: 'Mintaka (δ Orionis)',
    catalogDesignation: 'HD 36486 · HIP 25930',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 83.0016,
    dec: -0.2991,
    distancePc: 380,
    bpRp: -0.29,
    absMag: -5.8,
    teff: 29500,
    pmra: 0.6,
    pmdec: -0.7,
    pm: 0.92,
    datasetTags: ['orion'],
  },
  {
    properName: 'Alnitak (ζ Orionis)',
    catalogDesignation: 'HD 37742 · HIP 26727',
    agencies: ['IAU', 'NASA', 'SpaceX StarNav', 'ESA Gaia DR3'],
    ra: 85.1897,
    dec: -1.9426,
    distancePc: 387,
    bpRp: -0.27,
    absMag: -5.9,
    teff: 29500,
    pmra: 3.2,
    pmdec: 2.0,
    pm: 3.77,
    datasetTags: ['orion'],
  },
  {
    properName: 'Canopus',
    catalogDesignation: 'α Car · HD 45348',
    agencies: ['IAU', 'ISRO Star Sensor', 'SpaceX StarNav', 'NASA'],
    ra: 95.988,
    dec: -52.6957,
    distancePc: 95,
    bpRp: 0.25,
    absMag: -5.5,
    teff: 7400,
    pmra: 19.9,
    pmdec: 23.2,
    pm: 30.6,
    datasetTags: ['nearby'],
  },
];

export interface ResolvedStarIdentity {
  properName: string;
  catalogDesignation: string;
  primaryAgency: string;
  agencies: string[];
  spectralClass: SpectralClass;
  isFamousNamed: boolean;
}

function formatIauEquatorialJName(raDeg: number, decDeg: number): string {
  const normRa = ((raDeg % 360) + 360) % 360;
  const totalSecRa = Math.round((normRa / 15) * 3600);
  const hh = Math.floor(totalSecRa / 3600) % 24;
  const mm = Math.floor((totalSecRa % 3600) / 60);
  const ss = totalSecRa % 60;

  const sign = decDeg >= 0 ? '+' : '-';
  const absDec = Math.min(90, Math.abs(decDeg));
  const totalArcSec = Math.round(absDec * 3600);
  const dd = Math.floor(totalArcSec / 3600);
  const dm = Math.floor((totalArcSec % 3600) / 60);

  const p2 = (n: number) => String(n).padStart(2, '0');
  return `J${p2(hh)}${p2(mm)}${p2(ss)}${sign}${p2(dd)}${p2(dm)}`;
}

function findFamousMatch(star: StarRecord): FamousStarEntry | null {
  let best: FamousStarEntry | null = null;
  let bestScore = Infinity;

  for (const entry of FAMOUS_STARS) {
    const dDec = Math.abs(star.dec - entry.dec);
    if (dDec > 0.12) continue;
    const cosDec = Math.max(0.2, Math.cos((entry.dec * Math.PI) / 180));
    const dRa = Math.abs(star.ra - entry.ra) * cosDec;
    if (dRa > 0.12) continue;

    const angSep = Math.hypot(dRa, dDec);
    if (star.distance_pc !== null && Number.isFinite(star.distance_pc)) {
      const distRatio = Math.max(star.distance_pc, entry.distancePc) / Math.max(0.5, Math.min(star.distance_pc, entry.distancePc));
      if (distRatio > 1.8) continue;
    }

    if (angSep < bestScore) {
      bestScore = angSep;
      best = entry;
    }
  }
  return best;
}

export function resolveStarIdentity(star: StarRecord): ResolvedStarIdentity {
  const spectralClass = enrichStarSpectralClass(star) ?? getSpectralClass(star.bp_rp, star.teff_gspphot);
  const famous = findFamousMatch(star);

  if (famous) {
    return {
      properName: famous.properName,
      catalogDesignation: `${famous.catalogDesignation} · Gaia DR3 ${star.source_id.slice(-8)}`,
      primaryAgency: famous.agencies[0],
      agencies: famous.agencies,
      spectralClass,
      isFamousNamed: true,
    };
  }

  const jName = formatIauEquatorialJName(star.ra, star.dec);
  const isWhiteDwarf =
    star.abs_mag !== null && star.abs_mag > 9.5 && (star.bp_rp ?? 2) < 1.1;
  const isBrightNav = (star.phot_g_mean_mag ?? 99) < 5.5;
  const isHighPm = (star.pm ?? 0) > 100;

  let agencies: string[];
  let properName: string;

  if (isWhiteDwarf || spectralClass === 'O' || spectralClass === 'B') {
    properName =
      isWhiteDwarf ? `WD ${jName.slice(1, 5)}${jName.slice(7, 12)}` : `UVIT ${jName}`;
    agencies = ['ESA Gaia DR3', 'ISRO AstroSat UVIT', 'NASA MAST'];
  } else if (isBrightNav) {
    properName = `NAV ${jName}`;
    agencies = ['SpaceX StarNav', 'ESA Gaia DR3', 'NASA'];
  } else if (isHighPm) {
    properName = `HPM ${jName}`;
    agencies = ['NASA Kinematics', 'ESA Gaia DR3', 'CDS SIMBAD'];
  } else {
    properName = `TIC ${jName}`;
    agencies = ['NASA TESS/MAST', 'ESA Gaia DR3', 'CDS SIMBAD'];
  }

  return {
    properName,
    catalogDesignation: `Gaia DR3 ${star.source_id}`,
    primaryAgency: agencies[0],
    agencies,
    spectralClass,
    isFamousNamed: false,
  };
}
