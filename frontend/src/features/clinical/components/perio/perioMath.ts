/**
 * Periodontal chart: pure logic (07 §6). Everything the chart derives lives here: CAL, the
 * summary, which teeth can be probed, the on-screen order of the six sites, and the
 * conversion between the API shape (six-element arrays) and the editor draft (sites by key).
 *
 * A site exists only once it has a probing depth: absent means "not charted", never "0 mm".
 * GM is the CEJ → gingival-margin distance: positive = recession, negative = enlargement.
 * CAL = PD + GM, derived, never stored.
 */
import type { PerioExam, PerioTooth, ToothState } from '../../api';

export const BUCCAL_SITES = ['MB', 'B', 'DB'] as const;
export const LINGUAL_SITES = ['ML', 'L', 'DL'] as const;
/** Also the order of the six-element arrays in the API. */
export const PERIO_SITES = [...BUCCAL_SITES, ...LINGUAL_SITES] as const;
export type SiteKey = (typeof PERIO_SITES)[number];
export type Side = 'buccal' | 'lingual';

export const PD_MIN = 1;
export const PD_MAX = 15;
export const GM_MIN = -10;
export const GM_MAX = 20;

/** Clinical thresholds used for colouring and the summary. */
export const PD_WARN = 4;
export const PD_ALERT = 6;

export type Site = { pd: number; gm?: number; bop?: boolean; sup?: boolean };
export type DraftTooth = {
  sites: Partial<Record<SiteKey, Site>>;
  mobility: number;
  furcation: number;
  plaque: boolean;
  notes: string;
};
export type Draft = Record<number, DraftTooth>;
export type ToothField = 'mobility' | 'furcation' | 'plaque' | 'notes';

export const blankTooth = (): DraftTooth => ({
  sites: {},
  mobility: 0,
  furcation: 0,
  plaque: false,
  notes: '',
});

const quadrantOf = (fdi: number) => Math.floor(fdi / 10);

/**
 * Teeth on the patient's right (Q1/Q4, primary Q5/Q8) sit on the viewer's left, so their
 * distal side is on screen-left: D · centre · M. The patient's left reads M · centre · D.
 */
export function screenSiteOrder(fdi: number, side: Side): SiteKey[] {
  const right = [1, 4, 5, 8].includes(quadrantOf(fdi));
  const sites: SiteKey[] = [...(side === 'buccal' ? BUCCAL_SITES : LINGUAL_SITES)];
  return right ? sites.reverse() : sites;
}

const toInt = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? n : null;
};

export function clampPd(value: unknown): number | null {
  const n = toInt(value);
  if (n === null || n < PD_MIN) return null;
  return Math.min(PD_MAX, n);
}

export function clampGm(value: unknown): number | null {
  const n = toInt(value);
  if (n === null) return null;
  return Math.min(GM_MAX, Math.max(GM_MIN, n));
}

/** CAL for one site, or null when not charted. A missing GM counts as 0 (margin at the CEJ). */
export function calOf(site: Site | null | undefined): number | null {
  if (!site?.pd) return null;
  return site.pd + (site.gm ?? 0);
}

/* ---------- tooth status, from the odontogram's own record ---------- */

/** No natural tooth to probe: missing, unerupted, impacted, or a bridge pontic. */
export function isProbeable(tooth: ToothState | undefined): boolean {
  if (!tooth) return true;
  if (tooth.status === 'missing' || tooth.status === 'unerupted') return false;
  return !tooth.conditions.some(
    (c) => c.kind !== 'planned' && (c.code === 'bridge_pontic' || c.code === 'impacted'),
  );
}

export const isImplant = (tooth: ToothState | undefined) => tooth?.status === 'implant';

/* ---------- summary ---------- */

const round1 = (n: number) => Math.round(n * 10) / 10;

export type PerioSummaryData = {
  chartedSites: number;
  bleedingSites: number;
  suppurationSites: number;
  bopPercent: number | null;
  maxPd: number | null;
  avgPd: number | null;
  maxCal: number | null;
  avgCal: number | null;
  sitesPd4: number;
  sitesPd5: number;
  sitesPd6: number;
  plaquePercent: number | null;
};

/** Derived statistics; only teeth that can be probed count. */
export function computePerioSummary(teeth: Draft, probeableFdis: number[]): PerioSummaryData {
  const present = new Set(probeableFdis);
  const pds: number[] = [];
  const cals: number[] = [];
  let bleeding = 0;
  let suppuration = 0;
  let plaqueTeeth = 0;

  present.forEach((fdi) => {
    const tooth = teeth[fdi];
    if (!tooth) return;
    if (tooth.plaque) plaqueTeeth += 1;
    PERIO_SITES.forEach((key) => {
      const site = tooth.sites[key];
      if (!site?.pd) return;
      pds.push(site.pd);
      cals.push(calOf(site) ?? 0);
      if (site.bop) bleeding += 1;
      if (site.sup) suppuration += 1;
    });
  });

  const charted = pds.length;
  const avg = (list: number[]) =>
    list.length ? round1(list.reduce((a, b) => a + b, 0) / list.length) : null;

  return {
    chartedSites: charted,
    bleedingSites: bleeding,
    suppurationSites: suppuration,
    bopPercent: charted ? round1((bleeding / charted) * 100) : null,
    maxPd: charted ? Math.max(...pds) : null,
    avgPd: avg(pds),
    maxCal: charted ? Math.max(...cals) : null,
    avgCal: avg(cals),
    sitesPd4: pds.filter((pd) => pd >= 4).length,
    sitesPd5: pds.filter((pd) => pd >= 5).length,
    sitesPd6: pds.filter((pd) => pd >= 6).length,
    plaquePercent: present.size ? round1((plaqueTeeth / present.size) * 100) : null,
  };
}

/* ---------- draft ↔ API shape ---------- */

export function examToDraft(exam: Pick<PerioExam, 'teeth'> | null | undefined): Draft {
  const draft: Draft = {};
  Object.entries(exam?.teeth ?? {}).forEach(([fdi, tooth]) => {
    const sites: DraftTooth['sites'] = {};
    PERIO_SITES.forEach((key, i) => {
      const pd = tooth.pocketDepth[i] ?? 0;
      if (!pd) return;
      const gm = tooth.recession[i] ?? 0;
      sites[key] = {
        pd,
        ...(gm ? { gm } : {}),
        ...(tooth.bleeding[i] ? { bop: true } : {}),
        ...(tooth.suppuration[i] ? { sup: true } : {}),
      };
    });
    draft[Number(fdi)] = {
      sites,
      mobility: tooth.mobility ?? 0,
      furcation: tooth.furcation ?? 0,
      plaque: Array.isArray(tooth.plaque) ? tooth.plaque.some(Boolean) : Boolean(tooth.plaque),
      notes: tooth.notes ?? '',
    };
  });
  return draft;
}

export function draftToTeeth(draft: Draft): Record<string, PerioTooth> {
  const out: Record<string, PerioTooth> = {};
  Object.entries(draft).forEach(([fdi, tooth]) => {
    const empty =
      !Object.keys(tooth.sites).length &&
      !tooth.mobility &&
      !tooth.furcation &&
      !tooth.plaque &&
      !tooth.notes;
    if (empty) return;
    const at = (key: SiteKey) => tooth.sites[key];
    out[fdi] = {
      pocketDepth: PERIO_SITES.map((k) => at(k)?.pd ?? 0),
      recession: PERIO_SITES.map((k) => at(k)?.gm ?? 0),
      bleeding: PERIO_SITES.map((k) => Boolean(at(k)?.bop)),
      suppuration: PERIO_SITES.map((k) => Boolean(at(k)?.sup)),
      mobility: tooth.mobility,
      furcation: tooth.furcation,
      plaque: tooth.plaque,
      ...(tooth.notes ? { notes: tooth.notes } : {}),
    };
  });
  return out;
}
