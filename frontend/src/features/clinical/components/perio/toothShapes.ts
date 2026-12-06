/**
 * Facial-view tooth silhouettes (crown + roots) for the perio graph, generated per tooth
 * family so all 52 teeth are covered without hand-drawing each one (from Hakeemna).
 *
 * Canonical orientation is crown-up / root-down (a lower tooth); the graph flips it for the
 * upper arch. Coordinate space: width 40, centre x = 20, crown starts at y = 6.
 */
import { isPrimary, isUpper, toothType, type ToothType } from '../odontogram/teeth';

const W = 40;
const CX = W / 2;
const Y_TOP = 6;
const CANVAS_H = 90;

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Roots per tooth: upper molars 3, lower molars 2, upper premolars 2, the rest 1. */
export function rootCount(fdi: number): number {
  const type = toothType(fdi);
  if (type === 'molar') return isUpper(fdi) ? 3 : 2;
  if (type === 'premolar') return isUpper(fdi) ? 2 : 1;
  return 1;
}

// woc = half-width at the occlusal/incisal edge, wcv = half-width at the cervix.
const PARAMS: Record<ToothType, { woc: number; wcv: number; crownH: number; rootLen: number }> = {
  incisor: { woc: 12, wcv: 8.5, crownH: 30, rootLen: 42 },
  canine: { woc: 11, wcv: 8, crownH: 33, rootLen: 46 },
  premolar: { woc: 12.5, wcv: 10, crownH: 25, rootLen: 45 },
  molar: { woc: 16, wcv: 14, crownH: 24, rootLen: 46 },
};

// Lower anterior teeth are notably narrower than upper.
const LOWER_ANTERIOR_SCALE: Partial<Record<ToothType, number>> = { incisor: 0.72, canine: 0.9 };

function edgePath(type: ToothType, woc: number, yTop: number): string {
  const r = CX + woc;
  switch (type) {
    case 'canine':
      return (
        `Q${r2(CX - woc * 0.35)},${r2(yTop - 3)} ${CX},${r2(yTop - 5.5)}` +
        ` Q${r2(CX + woc * 0.35)},${r2(yTop - 3)} ${r},${r2(yTop)}`
      );
    case 'premolar':
      return (
        `Q${r2(CX - woc * 0.5)},${r2(yTop - 3.5)} ${r2(CX - woc * 0.14)},${r2(yTop - 0.5)}` +
        ` Q${CX},${r2(yTop + 1.5)} ${r2(CX + woc * 0.14)},${r2(yTop - 0.5)}` +
        ` Q${r2(CX + woc * 0.5)},${r2(yTop - 3.5)} ${r},${r2(yTop)}`
      );
    case 'molar':
      return (
        `Q${r2(CX - woc * 0.6)},${r2(yTop - 3)} ${r2(CX - woc * 0.34)},${r2(yTop - 0.2)}` +
        ` Q${r2(CX - woc * 0.16)},${r2(yTop + 1.5)} ${r2(CX - woc * 0.05)},${r2(yTop - 2.4)}` +
        ` Q${CX},${r2(yTop - 3.6)} ${r2(CX + woc * 0.05)},${r2(yTop - 2.4)}` +
        ` Q${r2(CX + woc * 0.16)},${r2(yTop + 1.5)} ${r2(CX + woc * 0.34)},${r2(yTop - 0.2)}` +
        ` Q${r2(CX + woc * 0.6)},${r2(yTop - 3)} ${r},${r2(yTop)}`
      );
    case 'incisor':
    default:
      return `Q${CX},${r2(yTop - 1.5)} ${r},${r2(yTop)}`;
  }
}

function prong(cxTop: number, wTop: number, wTip: number, yStart: number, yEnd: number, curve: number) {
  const mid = yStart + (yEnd - yStart) * 0.45;
  const near = yStart + (yEnd - yStart) * 0.85;
  return (
    `M${r2(cxTop - wTop)},${r2(yStart)}` +
    ` C${r2(cxTop - wTop - 0.4)},${r2(mid)} ${r2(cxTop - wTip + curve)},${r2(near)} ${r2(cxTop + curve)},${r2(yEnd)}` +
    ` C${r2(cxTop + wTip + curve)},${r2(near)} ${r2(cxTop + wTop + 0.4)},${r2(mid)} ${r2(cxTop + wTop)},${r2(yStart)} Z`
  );
}

export type ToothShape = { crown: string; roots: string[]; yCervix: number; height: number };

function buildFacial(type: ToothType, upper: boolean, primary: boolean, roots: number): ToothShape {
  let { woc, wcv, crownH, rootLen } = PARAMS[type];
  const narrow = upper ? undefined : LOWER_ANTERIOR_SCALE[type];
  if (narrow) {
    woc *= narrow;
    wcv *= narrow;
  }
  // Primary teeth: shorter, more bulbous crowns and shorter, splayed roots.
  if (primary) {
    woc *= 1.02;
    wcv *= 1.14;
    crownH *= 0.82;
    rootLen *= 0.72;
  }

  const yCervix = Y_TOP + crownH;
  const crown =
    `M${r2(CX - wcv)},${r2(yCervix)}` +
    ` Q${r2(CX - woc - 1.6)},${r2(Y_TOP + crownH * 0.5)} ${r2(CX - woc)},${r2(Y_TOP)}` +
    ` ${edgePath(type, woc, Y_TOP)}` +
    ` Q${r2(CX + woc + 1.6)},${r2(Y_TOP + crownH * 0.5)} ${r2(CX + wcv)},${r2(yCervix)}` +
    ` Q${CX},${r2(yCervix + 2.6)} ${r2(CX - wcv)},${r2(yCervix)} Z`;

  const yStart = yCervix - 3; // roots start slightly inside the crown
  const paths: string[] = [];
  const splay = primary ? 1.8 : 1;
  if (roots >= 3) {
    const d = wcv * 0.62;
    const outerLen = rootLen * 0.88;
    paths.push(prong(CX - d, wcv * 0.42, 1, yStart, yStart + outerLen, -3 * splay));
    paths.push(prong(CX, wcv * 0.46, 1.1, yStart, yStart + rootLen, 0));
    paths.push(prong(CX + d, wcv * 0.42, 1, yStart, yStart + outerLen, 3 * splay));
  } else if (roots === 2) {
    const d = wcv * 0.58;
    paths.push(prong(CX - d, wcv * 0.5, 1, yStart, yStart + rootLen * 0.96, -2.4 * splay));
    paths.push(prong(CX + d, wcv * 0.5, 1, yStart, yStart + rootLen * 0.96, 2.4 * splay));
  } else {
    paths.push(prong(CX, wcv * 0.72, 1.3, yStart, yStart + rootLen, 0));
  }
  return { crown, roots: paths, yCervix, height: CANVAS_H };
}

const CACHE = new Map<string, ToothShape>();

/** Facial silhouette for a tooth (cached per family). */
export function getToothShape(fdi: number): ToothShape {
  const type = toothType(fdi);
  const upper = isUpper(fdi);
  const primary = isPrimary(fdi);
  const roots = rootCount(fdi);
  const key = `${type}-${upper ? 'u' : 'l'}-${primary ? 'p' : 'a'}-${roots}`;
  let shape = CACHE.get(key);
  if (!shape) {
    shape = buildFacial(type, upper, primary, roots);
    CACHE.set(key, shape);
  }
  return shape;
}
