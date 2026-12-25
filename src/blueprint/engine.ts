import * as THREE from 'three';
import type { SourceGeometryData } from '../viewer/engine';
import { bpToSVG } from './svg';
import type {
  BlueprintComposeOptions,
  BlueprintDrawing,
  BlueprintFront,
  BlueprintObjResult,
  BlueprintPage,
  BlueprintRefMeasures,
  BlueprintText,
  BlueprintUnit,
  BlueprintViewId,
} from './types';

export const BP_PAPER: Record<string, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
};

const BPC: Record<string, RegExp> = {
  wheel: /(wheel|rueda|tire|tyre|llanta|neum)/i,
  mirror: /(mirror|retrovisor|espejo)/i,
  head: /(head ?(light|lamp)|headl|faro)/i,
  tail: /(tail ?(light|lamp)|taill|rear ?(light|lamp)|piloto|stop ?light)/i,
  glassF: /(wind ?shield|windscreen|parabrisa|front ?(glass|window)|glass_?f)/i,
  glassR: /(rear ?(glass|window)|back ?(glass|window)|luneta|glass_?r)/i,
};

export const BP_VIEWS: ReadonlyArray<readonly [BlueprintViewId, string, number]> = [
  ['top', 'PLANTA', 0],
  ['left', 'LATERAL IZQ.', 1],
  ['right', 'LATERAL DER.', 4],
  ['front', 'FRONTAL', 2],
  ['rear', 'TRASERA', 3],
  ['bottom', 'INFERIOR', 5],
];

const BP_UV: ReadonlyArray<(x: number, y: number, z: number) => [number, number]> = [
  (x, _y, z) => [-z, x],
  (_x, y, z) => [-z, -y],
  (x, y) => [x, -y],
  (x, y) => [-x, -y],
  (_x, y, z) => [z, -y],
  (x, _y, z) => [-z, -x],
];

const BP_CAM: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [-1, 0, 0],
  [0, -1, 0],
];

const BP_NL = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000];

const BP_TABLE: ReadonlyArray<readonly [RegExp, string, number, number, number, number]> = [
  [/huayra/i, 'Pagani Huayra', 4605, 2036, 1169, 2795],
  [/countach/i, 'Lamborghini Countach LP400', 4140, 2000, 1070, 2450],
  [/aventador/i, 'Lamborghini Aventador', 4780, 2030, 1136, 2700],
  [/f40/i, 'Ferrari F40', 4358, 1970, 1124, 2450],
  [/458/i, 'Ferrari 458 Italia', 4527, 1937, 1213, 2650],
  [/veyron/i, 'Bugatti Veyron', 4462, 1998, 1204, 2710],
  [/(mclaren.*p1|\bp1\b)/i, 'McLaren P1', 4588, 1946, 1188, 2670],
  [/(911|carrera).*992|992/i, 'Porsche 911 (992)', 4519, 1852, 1300, 2450],
];

interface MeshBounds {
  cat: string | null;
  b: [number, number, number, number, number, number];
}

interface GlassInfo {
  zl: number;
  yl: number;
  zh: number;
  yh: number;
  ang: number;
  len: number;
  w: number;
}

interface PairBounds {
  l: [number, number, number, number, number, number] | null;
  r: [number, number, number, number, number, number] | null;
}

interface BlueprintMeasures {
  wheel: Record<string, [number, number, number, number, number, number] | null>;
  axF: number | null;
  axR: number | null;
  wb: number;
  trF: number;
  trR: number;
  wd: number;
  ww: number;
  head: PairBounds;
  tail: PairBounds;
  mirror: PairBounds;
  gc: number;
  gF: GlassInfo | null;
  gR: GlassInfo | null;
}

interface ViewCache {
  PU: Float32Array;
  PV: Float32Array;
  PD: Float32Array;
  Wp: number;
  Hp: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  ppu: number;
  pad: number;
  Z: Float32Array;
}

export interface PreparedBlueprint {
  P: Float32Array;
  TR: Int32Array;
  nv: number;
  nt: number;
  front: Exclude<BlueprintFront, 'auto'>;
  fsel?: string;
  mb: MeshBounds[];
  catV: { glassF: number[]; glassR: number[] };
  sc: number;
  views: Record<number, ViewCache>;
  exk: string | null;
  exv: Record<string, { v: ViewCache; code: number; e: { sil: number[]; det: number[] } }>;
  mnX: number;
  mxX: number;
  mnY: number;
  mxY: number;
  mnZ: number;
  mxZ: number;
  L: number;
  W: number;
  H: number;
  ext: number;
  N: Float32Array;
  ok: Uint8Array;
  ne: number;
  E0: Int32Array;
  E1: Int32Array;
  F1: Int32Array;
  F2: Int32Array;
  DOT: Float32Array;
  m: BlueprintMeasures;
}

function bpMeasures(p: PreparedBlueprint): BlueprintMeasures {
  const H = p.H;
  const midX = (p.mnX + p.mxX) / 2;
  const midZ = (p.mnZ + p.mxZ) / 2;
  const un = (list: MeshBounds[]) => {
    if (!list.length) return null;
    const b: [number, number, number, number, number, number] = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
    for (const x of list) {
      for (let i = 0; i < 3; i++) {
        b[i] = Math.min(b[i], x.b[i]);
        b[i + 3] = Math.max(b[i + 3], x.b[i + 3]);
      }
    }
    return b;
  };
  const ctr = (b: number[], i: number) => (b[i] + b[i + 3]) / 2;
  const wq: Record<string, MeshBounds[]> = { fl: [], fr: [], rl: [], rr: [] };
  for (const x of p.mb) {
    if (x.cat !== 'wheel' || x.b[4] - x.b[1] > 0.6 * H) continue;
    wq[(ctr(x.b, 2) > midZ ? 'f' : 'r') + (ctr(x.b, 0) > midX ? 'l' : 'r')].push(x);
  }
  const wheel: Record<string, [number, number, number, number, number, number] | null> = {};
  for (const k of Object.keys(wq)) wheel[k] = un(wq[k]);
  const avg = (a: Array<number | null>) => {
    const v = a.filter((x): x is number => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const axF = avg([wheel.fl && ctr(wheel.fl, 2), wheel.fr && ctr(wheel.fr, 2)]);
  const axR = avg([wheel.rl && ctr(wheel.rl, 2), wheel.rr && ctr(wheel.rr, 2)]);
  const wb = axF != null && axR != null && axF - axR > 0.15 * p.L ? axF - axR : 0;
  const trF = wheel.fl && wheel.fr ? Math.abs(ctr(wheel.fl, 0) - ctr(wheel.fr, 0)) : 0;
  const trR = wheel.rl && wheel.rr ? Math.abs(ctr(wheel.rl, 0) - ctr(wheel.rr, 0)) : 0;
  let wd = 0;
  for (const k of Object.keys(wheel)) {
    const b = wheel[k];
    if (b) wd = Math.max(wd, b[4] - b[1]);
  }
  const wwBox = wheel.fl || wheel.fr;
  const ww = wwBox ? wwBox[3] - wwBox[0] : 0;

  const pair = (c: string): PairBounds => {
    const l: MeshBounds[] = [];
    const r: MeshBounds[] = [];
    for (const x of p.mb) {
      if (x.cat === c) (ctr(x.b, 0) > midX ? l : r).push(x);
    }
    return { l: un(l), r: un(r) };
  };
  const body = p.mb.filter((x) => x.cat !== 'wheel');
  const gc = body.length ? Math.max(0, Math.min(...body.map((x) => x.b[1])) - p.mnY) : 0;

  const gl = (a: number[]): GlassInfo | null => {
    const n = a.length / 3;
    if (n < 3) return null;
    let y0 = 1e30, y1 = -1e30, x0 = 1e30, x1 = -1e30;
    for (let i = 0; i < n; i++) {
      const y = a[3 * i + 1], x = a[3 * i];
      if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < x0) x0 = x; if (x > x1) x1 = x;
    }
    const dy = y1 - y0;
    if (dy < 1e-6) return null;
    let zl = 0, yl = 0, nl = 0, zh = 0, yh = 0, nh = 0;
    for (let i = 0; i < n; i++) {
      const y = a[3 * i + 1], z = a[3 * i + 2];
      if (y <= y0 + 0.12 * dy) { zl += z; yl += y; nl++; }
      else if (y >= y1 - 0.12 * dy) { zh += z; yh += y; nh++; }
    }
    if (!nl || !nh) return null;
    zl /= nl; yl /= nl; zh /= nh; yh /= nh;
    return {
      zl, yl, zh, yh,
      ang: (Math.atan2(yh - yl, Math.abs(zh - zl)) * 180) / Math.PI,
      len: Math.hypot(yh - yl, zh - zl),
      w: x1 - x0,
    };
  };

  return {
    wheel,
    axF: wb ? axF : null,
    axR: wb ? axR : null,
    wb,
    trF,
    trR,
    wd,
    ww,
    head: pair('head'),
    tail: pair('tail'),
    mirror: pair('mirror'),
    gc,
    gF: gl(p.catV.glassF),
    gR: gl(p.catV.glassR),
  };
}

export function bpPrepare(src: SourceGeometryData, frontInput: BlueprintFront): PreparedBlueprint {
  const bx = src.box;
  const sz = bx.getSize(new THREE.Vector3());
  const front: Exclude<BlueprintFront, 'auto'> =
    frontInput === 'auto' ? (sz.x > sz.z ? '+X' : '+Z') : frontInput;
  const R = { '+Z': [1, 0, 0, 1], '-Z': [-1, 0, 0, -1], '+X': [0, -1, 1, 0], '-X': [0, 1, -1, 0] }[front];
  const [A, B, C, D] = R;
  const Q = (Math.max(sz.x, sz.y, sz.z) || 1) / 60000;

  const pos: number[] = [];
  const tri: number[] = [];
  const weld = new Map<number, number>();
  const mb: MeshBounds[] = [];
  const catV = { glassF: [] as number[], glassR: [] as number[] };

  for (const it of src.list) {
    const g = it.mesh.geometry;
    const pa = g?.attributes?.position;
    if (!pa || !it.mesh.visible) continue;
    let cat: string | null = null;
    for (const k of Object.keys(BPC)) {
      if (BPC[k].test(it.key)) { cat = k; break; }
    }
    const e = it.m.elements;
    const n = pa.count;
    const ids = new Int32Array(n);
    const flip = it.m.determinant() < 0;
    const b: [number, number, number, number, number, number] = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30];
    const cv = cat === 'glassF' ? catV.glassF : cat === 'glassR' ? catV.glassR : null;

    for (let i = 0; i < n; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      const xc = A * wx + B * wz;
      const zc = C * wx + D * wz;
      if (xc < b[0]) b[0] = xc; if (wy < b[1]) b[1] = wy; if (zc < b[2]) b[2] = zc;
      if (xc > b[3]) b[3] = xc; if (wy > b[4]) b[4] = wy; if (zc > b[5]) b[5] = zc;
      if (cv) cv.push(xc, wy, zc);
      const key = (Math.round((wx - bx.min.x) / Q) * 65536 + Math.round((wy - bx.min.y) / Q)) * 65536 + Math.round((wz - bx.min.z) / Q);
      let id = weld.get(key);
      if (id === undefined) { id = pos.length / 3; weld.set(key, id); pos.push(xc, wy, zc); }
      ids[i] = id;
    }
    mb.push({ cat, b });
    const ix = g.index;
    const cnt = ix ? ix.count : n;
    for (let i = 0; i + 2 < cnt; i += 3) {
      const a = ids[ix ? ix.getX(i) : i];
      const bb = ids[ix ? ix.getX(i + 1) : i + 1];
      const c = ids[ix ? ix.getX(i + 2) : i + 2];
      if (a === bb || bb === c || a === c) continue;
      if (flip) tri.push(a, c, bb); else tri.push(a, bb, c);
    }
  }
  weld.clear();

  const P = new Float32Array(pos);
  const TR = Int32Array.from(tri);
  const nv = P.length / 3;
  const nt = TR.length / 3;
  if (!nt) throw new Error('El modelo no tiene triángulos visibles.');

  let mnX = 1e30, mxX = -1e30, mnY = 1e30, mxY = -1e30, mnZ = 1e30, mxZ = -1e30;
  for (let i = 0; i < nv; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    if (x < mnX) mnX = x; if (x > mxX) mxX = x; if (y < mnY) mnY = y; if (y > mxY) mxY = y; if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z;
  }

  const N = new Float32Array(nt * 3);
  const ok = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = TR[3 * t] * 3, b = TR[3 * t + 1] * 3, c = TR[3 * t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-16) { N[3 * t] = nx / l; N[3 * t + 1] = ny / l; N[3 * t + 2] = nz / l; ok[t] = 1; }
  }

  const emap = new Map<number, number>();
  const E0: number[] = [], E1: number[] = [], F1: number[] = [], F2: number[] = [];
  const addE = (a: number, b: number, t: number) => {
    const lo = a < b ? a : b, hi = a < b ? b : a, k = lo * 16777216 + hi, e = emap.get(k);
    if (e === undefined) { emap.set(k, E0.length); E0.push(lo); E1.push(hi); F1.push(t); F2.push(-1); }
    else if (F2[e] === -1) F2[e] = t; else F2[e] = -2;
  };
  for (let t = 0; t < nt; t++) {
    if (!ok[t]) continue;
    const a = TR[3 * t], b = TR[3 * t + 1], c = TR[3 * t + 2];
    addE(a, b, t); addE(b, c, t); addE(c, a, t);
  }
  emap.clear();

  const ne = E0.length;
  const DOT = new Float32Array(ne);
  const f1Arr = Int32Array.from(F1);
  const f2Arr = Int32Array.from(F2);
  for (let e = 0; e < ne; e++) {
    const f2 = f2Arr[e];
    if (f2 < 0) { DOT[e] = 2; continue; }
    const f1 = f1Arr[e];
    DOT[e] = N[3 * f1] * N[3 * f2] + N[3 * f1 + 1] * N[3 * f2 + 1] + N[3 * f1 + 2] * N[3 * f2 + 2];
  }

  const L = mxZ - mnZ, W = mxX - mnX, H = mxY - mnY;
  const prepared: PreparedBlueprint = {
    P, TR, nv, nt, front, mb, catV, sc: src.sc, views: {}, exk: null, exv: {},
    mnX, mxX, mnY, mxY, mnZ, mxZ, L, W, H, ext: Math.max(L, W, H) || 1,
    N, ok, ne, E0: Int32Array.from(E0), E1: Int32Array.from(E1), F1: f1Arr, F2: f2Arr, DOT,
    m: {} as BlueprintMeasures,
  };
  prepared.m = bpMeasures(prepared);
  return prepared;
}

function bpView(p: PreparedBlueprint, code: number): ViewCache {
  if (p.views[code]) return p.views[code];
  const { P, TR, ok, nv, nt } = p;
  const ppu = 1600 / p.ext, pad = 4;
  const PU = new Float32Array(nv), PV = new Float32Array(nv), PD = new Float32Array(nv);
  let u0 = 1e30, u1 = -1e30, v0 = 1e30, v1 = -1e30;
  for (let i = 0; i < nv; i++) {
    const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2];
    let u = 0, v = 0, d = 0;
    if (code === 0) { u = -z; v = x; d = -y; }
    else if (code === 1) { u = -z; v = -y; d = -x; }
    else if (code === 2) { u = x; v = -y; d = -z; }
    else if (code === 3) { u = -x; v = -y; d = z; }
    else if (code === 4) { u = z; v = -y; d = x; }
    else { u = -z; v = -x; d = y; }
    PU[i] = u; PV[i] = v; PD[i] = d;
    if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
  }
  for (let i = 0; i < nv; i++) { PU[i] = (PU[i] - u0) * ppu + pad; PV[i] = (PV[i] - v0) * ppu + pad; }
  const Wp = Math.ceil((u1 - u0) * ppu) + 2 * pad;
  const Hp = Math.ceil((v1 - v0) * ppu) + 2 * pad;
  const Z = new Float32Array(Wp * Hp).fill(Infinity);

  for (let t = 0; t < nt; t++) {
    if (!ok[t]) continue;
    const a = TR[3 * t], b = TR[3 * t + 1], c = TR[3 * t + 2];
    const x0 = PU[a], y0 = PV[a], z0 = PD[a], x1 = PU[b], y1 = PV[b], z1 = PD[b], x2 = PU[c], y2 = PV[c], z2 = PD[c];
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;
    const mx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), Mx = Math.min(Wp - 1, Math.ceil(Math.max(x0, x1, x2)));
    const my = Math.max(0, Math.floor(Math.min(y0, y1, y2))), My = Math.min(Hp - 1, Math.ceil(Math.max(y0, y1, y2)));
    let hit = false;
    for (let y = my; y <= My; y++) {
      const py = y + 0.5;
      for (let x = mx; x <= Mx; x++) {
        const px = x + 0.5;
        const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) * inv;
        const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-3 || w1 < -1e-3 || w2 < -1e-3) continue;
        hit = true;
        const z = w0 * z0 + w1 * z1 + w2 * z2, k = y * Wp + x;
        if (z < Z[k]) Z[k] = z;
      }
    }
    if (!hit) {
      const cx = Math.min(Wp - 1, Math.max(0, Math.floor((x0 + x1 + x2) / 3)));
      const cy = Math.min(Hp - 1, Math.max(0, Math.floor((y0 + y1 + y2) / 3)));
      const z = (z0 + z1 + z2) / 3, k = cy * Wp + cx;
      if (z < Z[k]) Z[k] = z;
    }
  }
  p.views[code] = { PU, PV, PD, Z, Wp, Hp, u0, u1, v0, v1, ppu, pad };
  return p.views[code];
}

function bpExtract(p: PreparedBlueprint, v: ViewCache, code: number, cosT: number) {
  const cam = BP_CAM[code], sil: number[] = [], det: number[] = [];
  const { PU, PV, PD, Z, Wp, Hp, ppu } = v;
  const epsD = 2.5 / ppu + 0.0015 * p.ext;
  for (let e = 0; e < p.ne; e++) {
    let layer = 0;
    const d = p.DOT[e];
    if (d > 1.5) layer = 1;
    else {
      const f1 = p.F1[e], f2 = p.F2[e];
      const s1 = p.N[3 * f1] * cam[0] + p.N[3 * f1 + 1] * cam[1] + p.N[3 * f1 + 2] * cam[2];
      const s2 = p.N[3 * f2] * cam[0] + p.N[3 * f2 + 1] * cam[1] + p.N[3 * f2 + 2] * cam[2];
      if ((s1 > 1e-6 && s2 < -1e-6) || (s1 < -1e-6 && s2 > 1e-6)) layer = 1;
      else if (d < cosT) layer = 2;
    }
    if (!layer) continue;
    const a = p.E0[e], b = p.E1[e];
    const xa = PU[a], ya = PV[a], xb = PU[b], yb = PV[b];
    const len = Math.hypot(xb - xa, yb - ya);
    if (len < 0.6) continue;
    const n = Math.max(1, Math.ceil(len / 1.2));
    const out = layer === 1 ? sil : det;
    let rs = -1;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const px = xa + (xb - xa) * f, py = ya + (yb - ya) * f, pz = PD[a] + (PD[b] - PD[a]) * f;
      const ix = Math.min(Wp - 1, Math.max(0, px | 0)), iy = Math.min(Hp - 1, Math.max(0, py | 0));
      const vis = pz <= Z[iy * Wp + ix] + epsD;
      if (vis && rs < 0) rs = i;
      if ((!vis || i === n) && rs >= 0) {
        const re = vis ? i : i - 1;
        if (re > rs) {
          const f0 = rs / n, f1 = re / n;
          out.push(xa + (xb - xa) * f0, ya + (yb - ya) * f0, xa + (xb - xa) * f1, ya + (yb - ya) * f1);
        }
        rs = -1;
      }
    }
  }
  return { sil, det };
}

export function bpOffline(name: string, p: PreparedBlueprint): BlueprintRefMeasures | null {
  const nm = String(name || '');
  for (const t of BP_TABLE) {
    if (t[0].test(nm)) return { L: t[2], W: t[3], H: t[4], wb: t[5], src: `Tabla incluida: ${t[1]}` };
  }
  if (p.m.wd > 0) return { L: (p.L / p.m.wd) * 680, src: 'Estimación por ruedas (Ø 680 mm típico, ±10 %)' };
  return null;
}

function bpParseMM(txt: string): number | null {
  if (!txt) return null;
  const clean = txt.replace(/&nbsp;|\u00a0|<[^>]*>/g, ' ');
  let m = /\{\{\s*(?:convert|cvt|conv)\s*\|\s*([\d.,]+)\s*\|\s*(mm|cm|m|in)\b/i.exec(clean);
  let val: string;
  let u: string;
  if (m) { val = m[1]; u = m[2].toLowerCase(); }
  else {
    m = /([\d][\d.,]*)\s*(mm|cm|m)\b/i.exec(clean);
    if (!m) return null;
    val = m[1]; u = m[2].toLowerCase();
  }
  let n: number;
  if (u === 'mm') { const s = val.replace(/[.,]/g, ''); n = +s >= 500 ? +s : Number.parseFloat(val.replace(',', '.')); }
  else if (u === 'cm') n = Number.parseFloat(val.replace(',', '.')) * 10;
  else if (u === 'in') n = Number.parseFloat(val.replace(/,/g, '')) * 25.4;
  else n = Number.parseFloat(val.replace(',', '.')) * 1000;
  return Number.isFinite(n) && n > 300 ? n : null;
}

export async function bpOnline(query: string, say: (msg: string) => void): Promise<BlueprintRefMeasures | null> {
  const FIELDS: Record<string, RegExp> = {
    L: /^(length|longitud|länge|lunghezza|longueur)$/i,
    W: /^(width|anchura|ancho|breite|larghezza|largeur)$/i,
    H: /^(height|altura|höhe|altezza|hauteur)$/i,
    wb: /^(wheelbase|batalla|radstand|passo|empattement)$/i,
  };
  const found: Array<{ lang: string; title: string; L?: number; W?: number; H?: number; wb?: number }> = [];
  for (const lang of ['en', 'es', 'de', 'it']) {
    try {
      say(`Consultando ${lang}.wikipedia.org…`);
      const base = `https://${lang}.wikipedia.org/w/api.php?format=json&origin=*`;
      const s = await (await fetch(`${base}&action=query&list=search&srlimit=3&srsearch=${encodeURIComponent(query)}`)).json();
      const hits = s.query?.search ?? [];
      for (const h of hits) {
        const r = await (await fetch(`${base}&action=query&prop=revisions&rvprop=content&rvslots=main&formatversion=2&titles=${encodeURIComponent(h.title)}`)).json();
        const txt: string | undefined = r.query?.pages?.[0]?.revisions?.[0]?.slots?.main?.content;
        if (!txt) continue;
        const rec: { lang: string; title: string; L?: number; W?: number; H?: number; wb?: number } = { lang, title: h.title };
        for (const ln of txt.split('\n')) {
          const m = /^\s*\|\s*([^=|]+?)\s*=\s*(.+)$/.exec(ln);
          if (!m) continue;
          for (const k of Object.keys(FIELDS)) {
            if (FIELDS[k].test(m[1]) && (rec as Record<string, number | string | undefined>)[k] == null) {
              const v = bpParseMM(m[2]);
              if (v) (rec as Record<string, number | string | undefined>)[k] = v;
            }
          }
        }
        if (rec.L && rec.W) { found.push(rec); break; }
      }
    } catch {
      // Ignora idioma sin acceso o CORS
    }
  }
  if (!found.length) return null;
  const med = (k: 'L' | 'W' | 'H' | 'wb') => {
    const a = found.map((f) => f[k]).filter((v): v is number => typeof v === 'number').sort((x, y) => x - y);
    return a.length ? a[Math.floor(a.length / 2)] : undefined;
  };
  const L = med('L');
  if (!L) return null;
  const lengths = found.map((f) => f.L ?? L);
  const spread = found.length > 1 ? (Math.max(...lengths) - Math.min(...lengths)) / L : 0;
  return {
    L,
    W: med('W'),
    H: med('H'),
    wb: med('wb'),
    src: `Wikipedia (${found.map((f) => `${f.lang}: ${f.title}`).join(' · ')})` + (found.length > 1 ? ` · discrepancia de largo entre fuentes: ${(spread * 100).toFixed(1)} %` : ''),
  };
}

function bpFmt(mm: number, u: BlueprintUnit): string {
  if (u === 'cm') return `${(mm / 10).toFixed(1)} cm`;
  if (u === 'm') return `${(mm / 1000).toFixed(3)} m`;
  if (u === 'in') return `${(mm / 25.4).toFixed(1)} in`;
  return `${Math.round(mm)} mm`;
}

interface PageBuilder {
  sil: number[];
  det: number[];
  dim: number[];
  tx: BlueprintText[];
  bb: [number, number, number, number];
}

function bpPg(): PageBuilder {
  return { sil: [], det: [], dim: [], tx: [], bb: [1e9, 1e9, -1e9, -1e9] };
}
function bpBB(g: PageBuilder, x: number, y: number) {
  if (x < g.bb[0]) g.bb[0] = x; if (y < g.bb[1]) g.bb[1] = y; if (x > g.bb[2]) g.bb[2] = x; if (y > g.bb[3]) g.bb[3] = y;
}
function bpTx(g: PageBuilder, x: number, y: number, s: string, size: number, a: 'm' | 'e' | 's') {
  g.tx.push({ x, y, s, size, a });
  const w = String(s).length * size * 0.55;
  const x0 = a === 'm' ? x - w / 2 : a === 'e' ? x - w : x;
  bpBB(g, x0, y - size); bpBB(g, x0 + w, y + size * 0.3);
}
function bpDm(g: PageBuilder, a: number[]) {
  for (let i = 0; i < a.length; i += 2) { bpBB(g, a[i], a[i + 1]); g.dim.push(a[i], a[i + 1]); }
}
function bpDH(g: PageBuilder, xa: number, xb: number, yl: number, ya: number, yb: number, s: string) {
  const sa = yl > ya ? 1 : -1, sb = yl > yb ? 1 : -1;
  bpDm(g, [xa, ya + sa, xa, yl + sa * 1.5, xb, yb + sb, xb, yl + sb * 1.5, xa, yl, xb, yl, xa - 1, yl + 1, xa + 1, yl - 1, xb - 1, yl + 1, xb + 1, yl - 1]);
  bpTx(g, (xa + xb) / 2, yl - 1.6, s, 3, 'm');
}
function bpDV(g: PageBuilder, xl: number, ya: number, yb: number, xra: number, xrb: number, s: string, an: 'e' | 's' = 's') {
  const sa = xl > xra ? 1 : -1, sb = xl > xrb ? 1 : -1;
  bpDm(g, [xra + sa, ya, xl + sa * 1.5, ya, xrb + sb, yb, xl + sb * 1.5, yb, xl, ya, xl, yb, xl - 1, ya + 1, xl + 1, ya - 1, xl - 1, yb + 1, xl + 1, yb - 1]);
  bpTx(g, xl + (an === 'e' ? -2.5 : 2.5), (ya + yb) / 2 + 1, s, 3, an);
}
function bpDHr(g: PageBuilder, xa: number, xb: number, y: number, s: string) {
  bpDm(g, [xa, y, xb, y, xa - 1, y + 1, xa + 1, y - 1, xb - 1, y + 1, xb + 1, y - 1]);
  bpTx(g, (xa + xb) / 2, y - 1.6, s, 2.6, 'm');
}
function bpDVr(g: PageBuilder, x: number, ya: number, yb: number, s: string, an: 'e' | 's' = 's') {
  bpDm(g, [x, ya, x, yb, x - 1, ya + 1, x + 1, ya - 1, x - 1, yb + 1, x + 1, yb - 1]);
  bpTx(g, x + (an === 'e' ? -2.2 : 2.2), (ya + yb) / 2 + 1, s, 2.6, an);
}
function bpAppend(d: PageBuilder, s: PageBuilder, dx: number, dy: number) {
  for (const l of ['sil', 'det', 'dim'] as const) {
    const a = s[l], t = d[l];
    for (let i = 0; i < a.length; i += 2) t.push(a[i] + dx, a[i + 1] + dy);
  }
  for (const t of s.tx) d.tx.push({ x: t.x + dx, y: t.y + dy, s: t.s, size: t.size, a: t.a });
  bpBB(d, s.bb[0] + dx, s.bb[1] + dy); bpBB(d, s.bb[2] + dx, s.bb[3] + dy);
}
function bpFinish(g: PageBuilder, head: string[], items: string[], style: BlueprintComposeOptions['style'], N: number): BlueprintDrawing {
  const M = 14, dx = M - g.bb[0], dy = M - g.bb[1];
  for (const l of ['sil', 'det', 'dim'] as const) {
    const a = g[l];
    for (let i = 0; i < a.length; i += 2) { a[i] += dx; a[i + 1] += dy; }
  }
  for (const t of g.tx) { t.x += dx; t.y += dy; }
  const bw = g.bb[2] - g.bb[0], bh = g.bb[3] - g.bb[1];
  const lines = head.concat(items);
  const cn = lines.length > 10 ? 2 : 1;
  const per = Math.ceil(lines.length / cn);
  const cw = 96;
  const tb = bh + M + 10;
  lines.forEach((s, i) => g.tx.push({ x: M + Math.floor(i / per) * cw, y: tb + 4 + (i % per) * 4.6, s, size: i === 0 ? 4 : 3, a: 's' }));
  const pw = Math.max(bw + 2 * M, 2 * M + cn * cw + 10);
  const ph = tb + 4 + per * 4.6 + M - 4;
  g.dim.push(5, 5, pw - 5, 5, pw - 5, 5, pw - 5, ph - 5, pw - 5, ph - 5, 5, ph - 5, 5, ph - 5, 5, 5);
  return {
    pw, ph, N, style, texts: g.tx,
    layers: [
      { n: 'CONTORNO', w: 0.35, c: 'f', segs: g.sil },
      { n: 'DETALLE', w: 0.15, c: 'f', segs: g.det },
      { n: 'COTAS', w: 0.13, c: 'd', segs: g.dim },
    ],
  };
}

export function bpCompose(p: PreparedBlueprint, o: BlueprintComposeOptions, only: string[] | null): BlueprintPage[] {
  const { kmm, unit: u, cats } = o;
  const cosT = Math.cos((o.angle * Math.PI) / 180);
  const m = p.m;
  const fm = (w: number) => bpFmt(w * kmm, u);
  const fb = (w: number) => {
    const mm = w * kmm;
    return `${u === 'in' ? `${Math.round(mm)} mm` : bpFmt(mm, u)} (${(mm / 25.4).toFixed(1)} in)`;
  };
  const ck = cosT.toFixed(4);
  if (p.exk !== ck) { p.exk = ck; p.exv = {}; }
  const lim = o.paper ? { w: o.paper[0] - 20, h: o.paper[1] - 20 } : { w: 420, h: 560 };
  const nm = String(o.name || 'MODELO').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '').toUpperCase();
  const vinfo = (name: string) => BP_VIEWS.find((x) => x[0] === name)!;
  const ex = (name: string) => {
    if (!p.exv[name]) { const code = vinfo(name)[2]; const v = bpView(p, code); p.exv[name] = { v, code, e: bpExtract(p, v, code, cosT) }; }
    return p.exv[name];
  };
  const pick = (est: (n: number) => [number, number]) => {
    if (o.N) return o.N;
    for (const n of BP_NL) { const e = est(n); if (e[0] <= lim.w && e[1] <= lim.h) return n; }
    return 1000;
  };

  const items = (name: string) => {
    const a: string[] = [];
    const sh = name === 'sheet';
    const top = sh || name === 'top' || name === 'bottom';
    const side = sh || name === 'left' || name === 'right';
    const fr = sh || name === 'front';
    const rr = sh || name === 'rear';
    const d3 = (b: number[]) => `${fm(b[3] - b[0])} x ${fm(b[4] - b[1])} x ${fm(b[5] - b[2])}`;
    if (cats.gen) {
      if (top || side) a.push(`Largo: ${fb(p.L)}`);
      if (top || fr || rr) a.push(`Ancho: ${fb(p.W)}`);
      if (side || fr || rr) a.push(`Alto: ${fb(p.H)}`);
      if (m.wb && (top || side) && m.axF != null && m.axR != null) {
        a.push(`Dist. entre ejes: ${fb(m.wb)}`, `Voladizo delantero: ${fb(p.mxZ - m.axF)}`, `Voladizo trasero: ${fb(m.axR - p.mnZ)}`);
      }
      if (m.trF && (top || fr)) a.push(`Via delantera: ${fb(m.trF)}`);
      if (m.trR && (top || rr)) a.push(`Via trasera: ${fb(m.trR)}`);
      if (side && m.gc > 0) a.push(`Altura libre (aprox.): ${fb(m.gc)}`);
    }
    if (cats.wheel && m.wd) { if (side) a.push(`Diam. ruedas: ${fb(m.wd)}`); if ((fr || rr) && m.ww) a.push(`Ancho de rueda: ${fb(m.ww)}`); }
    if (cats.lights) {
      const hb = m.head.l || m.head.r, tb = m.tail.l || m.tail.r;
      if ((fr || side) && hb) a.push(`Faro delantero (A x H x P): ${d3(hb)}`);
      if ((rr || side) && tb) a.push(`Faro trasero (A x H x P): ${d3(tb)}`);
    }
    if (cats.mirror) { const mb = m.mirror.l || m.mirror.r; if (mb && (fr || top || side)) a.push(`Retrovisor (A x H x P): ${d3(mb)}`); }
    if (cats.glass) {
      if (m.gF && (side || fr)) a.push(`Parabrisas: inclinacion ${m.gF.ang.toFixed(1)} deg, largo ${fb(m.gF.len)}${fr ? `, ancho ${fb(m.gF.w)}` : ''}`);
      if (m.gR && (side || rr)) a.push(`Luneta: inclinacion ${m.gR.ang.toFixed(1)} deg, largo ${fb(m.gR.len)}`);
    }
    return a;
  };

  const local = (name: string, N: number) => {
    const E = ex(name), v = E.v, code = E.code, K = kmm / N, g = bpPg(), pad = v.pad, f = K / v.ppu;
    const vw = (v.u1 - v.u0) * K, vh = (v.v1 - v.v0) * K, uv = BP_UV[code];
    bpBB(g, 0, 0); bpBB(g, vw, vh);
    for (const l of ['sil', 'det'] as const) {
      const s = E.e[l], d = g[l];
      for (let i = 0; i < s.length; i += 2) d.push((s[i] - pad) * f, (s[i + 1] - pad) * f);
    }
    const P = (x: number, y: number, z: number) => { const t = uv(x, y, z); return [(t[0] - v.u0) * K, (t[1] - v.v0) * K]; };
    const wc = (b: number[], i: number) => (b[i] + b[i + 3]) / 2;
    let lvB = 0;
    const top = name === 'top' || name === 'bottom';
    const side = name === 'left' || name === 'right';
    const fr = name === 'front', rr = name === 'rear';
    if (top || side) {
      if (cats.gen) {
        if (m.wb && m.axF != null && m.axR != null) {
          const zs = [p.mxZ, m.axF, m.axR, p.mnZ];
          const xs = zs.map((z) => P(0, 0, z)[0]);
          for (let i = 0; i < 3; i++) bpDH(g, xs[i], xs[i + 1], vh + 8, vh, vh, fm(Math.abs(zs[i] - zs[i + 1])));
          lvB = 1;
        }
        if (top) { bpDH(g, 0, vw, -8, 0, 0, fm(p.L)); bpDV(g, vw + 8, 0, vh, vw, vw, fm(p.W), 's'); }
        else {
          bpDH(g, 0, vw, vh + 8 + lvB * 8, vh, vh, fm(p.L)); lvB++;
          bpDV(g, vw + 8, 0, vh, vw, vw, fm(p.H), 's');
          if (m.gc > 0.002 * p.H) bpDV(g, vw + 22, vh - m.gc * K, vh, vw, vw, `Libre ${fm(m.gc)}`, 's');
        }
        if (top && m.wb && m.axF != null && m.axR != null) {
          const xa = P(0, 0, m.axF)[0], xr = P(0, 0, m.axR)[0];
          const w = m.wheel;
          if (m.trF && w.fl && w.fr) bpDVr(g, xa, P(wc(w.fl, 0), 0, 0)[1], P(wc(w.fr, 0), 0, 0)[1], `Via ${fm(m.trF)}`, 's');
          if (m.trR && w.rl && w.rr) bpDVr(g, xr, P(wc(w.rl, 0), 0, 0)[1], P(wc(w.rr, 0), 0, 0)[1], `Via ${fm(m.trR)}`, 's');
        }
      }
      if (side && cats.wheel && m.wd) {
        const b = m.wheel.rl || m.wheel.rr || m.wheel.fl || m.wheel.fr;
        if (b) { const xr = P(0, 0, wc(b, 2))[0] + ((b[4] - b[1]) / 2) * K + 3; bpDVr(g, xr, P(0, b[4], 0)[1], P(0, b[1], 0)[1], `D ${fm(m.wd)}`, 's'); }
      }
      if (side && cats.glass) {
        for (const [gl, label] of [[m.gF, 'Parabrisas'], [m.gR, 'Luneta']] as const) {
          if (!gl) continue;
          const a = P(0, gl.yl, gl.zl), b = P(0, gl.yh, gl.zh);
          bpDm(g, [a[0], a[1], b[0], b[1]]);
          bpTx(g, (a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 4, `${label} ${gl.ang.toFixed(1)} deg`, 2.8, 'm');
        }
      }
    } else if (fr || rr) {
      if (cats.gen) {
        const w = m.wheel, tr = fr ? m.trF : m.trR, a = fr ? w.fl : w.rl, b = fr ? w.fr : w.rr;
        if (tr && a && b) { bpDH(g, P(wc(a, 0), 0, 0)[0], P(wc(b, 0), 0, 0)[0], vh + 8, vh, vh, `Via ${fm(tr)}`); lvB = 1; }
        bpDH(g, 0, vw, vh + 8 + lvB * 8, vh, vh, fm(p.W)); lvB++;
        bpDV(g, vw + 8, 0, vh, vw, vw, fm(p.H), 's');
      }
      if (cats.lights) {
        const lb = fr ? m.head.l : m.tail.l;
        if (lb) {
          const xa = P(lb[0], 0, 0)[0], xb = P(lb[3], 0, 0)[0], yt = P(0, lb[4], 0)[1], yb = P(0, lb[1], 0)[1];
          const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
          bpDHr(g, x0, x1, yt - 3, fm(lb[3] - lb[0])); bpDVr(g, x0 - 3, yt, yb, fm(lb[4] - lb[1]), 'e');
        }
      }
      if (cats.mirror && fr && m.mirror.l) {
        const lb = m.mirror.l;
        const xa = P(lb[0], 0, 0)[0], xb = P(lb[3], 0, 0)[0], yt = P(0, lb[4], 0)[1], yb = P(0, lb[1], 0)[1];
        const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
        bpDHr(g, x0, x1, yt - 3, fm(lb[3] - lb[0])); bpDVr(g, x1 + 3, yt, yb, fm(lb[4] - lb[1]), 's');
      }
    }
    bpTx(g, vw / 2, vh + 8 + lvB * 8 + 5, vinfo(name)[1], 3.5, 'm');
    return g;
  };

  const head = (label: string, N: number) => [
    `MODELO: ${nm}`,
    `VISTA: ${label}`,
    `Escala 1:${N}  (cotas en ${u === 'in' ? 'pulgadas' : u})`,
    `Medidas base: ${String(o.refTxt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '').slice(0, 46)}`,
  ];
  const names = o.views;
  const pages: BlueprintPage[] = [];
  const want = (id: string) => !only || only.includes(id);

  if (names.length > 1 && want('sheet')) {
    const N = pick((n) => {
      let h = 0, w = 0;
      for (const rawRow of [['top'], ['bottom'], ['left'], ['right'], ['front', 'rear']]) {
        const r = rawRow.filter((x) => names.includes(x as BlueprintViewId));
        if (!r.length) continue;
        let rw = 0, rh = 0;
        for (const x of r) { const v = ex(x).v; rw += (v.u1 - v.u0) * (kmm / n) + 70; rh = Math.max(rh, (v.v1 - v.v0) * (kmm / n) + 40); }
        w = Math.max(w, rw); h += rh;
      }
      return [w, h + 120];
    });
    const rows = [['top'], ['bottom'], ['left'], ['right'], ['front', 'rear']]
      .map((r) => r.filter((x) => names.includes(x as BlueprintViewId)))
      .filter((r) => r.length);
    const sg = bpPg();
    let y = 0;
    for (const r of rows) {
      let x = 0, h = 0;
      for (const n of r) {
        const l = local(n, N), bw = l.bb[2] - l.bb[0], bh = l.bb[3] - l.bb[1];
        bpAppend(sg, l, x - l.bb[0], y - l.bb[1]);
        x += bw + 14; h = Math.max(h, bh);
      }
      y += h + 14;
    }
    const d = bpFinish(sg, head('HOJA COMPLETA', N), items('sheet'), o.style, N);
    pages.push({ id: 'sheet', label: 'Hoja completa', draw: d, svg: bpToSVG(d) });
  }

  for (const n of names) {
    if (!want(n)) continue;
    const N = pick((k) => { const v = ex(n).v; return [(v.u1 - v.u0) * (kmm / k) + 70, (v.v1 - v.v0) * (kmm / k) + 110]; });
    const d = bpFinish(local(n, N), head(vinfo(n)[1], N), items(n), o.style, N);
    pages.push({ id: n, label: vinfo(n)[1], draw: d, svg: bpToSVG(d) });
  }
  return pages;
}

export function bpOBJ(p: PreparedBlueprint, target: number, kmm: number, name: string): BlueprintObjResult {
  const { P, TR, nv, nt } = p;
  const cluster = (s: number, build: boolean) => {
    const cm = new Map<number, number>(), map = new Int32Array(nv);
    const sx: number[] = [], sy: number[] = [], sz: number[] = [], cn: number[] = [];
    for (let i = 0; i < nv; i++) {
      const key = (Math.round((P[3 * i] - p.mnX) / s) * 65536 + Math.round((P[3 * i + 1] - p.mnY) / s)) * 65536 + Math.round((P[3 * i + 2] - p.mnZ) / s);
      let id = cm.get(key);
      if (id === undefined) { id = sx.length; cm.set(key, id); sx.push(0); sy.push(0); sz.push(0); cn.push(0); }
      map[i] = id; sx[id] += P[3 * i]; sy[id] += P[3 * i + 1]; sz[id] += P[3 * i + 2]; cn[id]++;
    }
    const seen = new Set<number>(), faces: number[] = [];
    for (let t = 0; t < nt; t++) {
      const a = map[TR[3 * t]], b = map[TR[3 * t + 1]], c = map[TR[3 * t + 2]];
      if (a === b || b === c || a === c) continue;
      const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi, key = (lo * 1048576 + mid) * 1048576 + hi;
      if (seen.has(key)) continue;
      seen.add(key);
      if (build) faces.push(a, b, c);
    }
    return { n: seen.size, sx, sy, sz, cn, faces };
  };

  let lo = p.ext / 800, hi = p.ext / 2;
  for (let i = 0; i < 14; i++) { const s = Math.sqrt(lo * hi); if (cluster(s, false).n > target) lo = s; else hi = s; }
  const r = cluster(hi, true), use = new Map<number, number>(), vs: number[] = [], k = kmm / 1000;
  const out = [`# OBJ simplificado - ${name}`, `o ${(name || 'modelo').replace(/\s+/g, '_')}`];
  for (const id of r.faces) {
    if (!use.has(id)) {
      use.set(id, vs.length + 1); vs.push(id);
      out.push(`v ${(r.sx[id] / r.cn[id] * k).toFixed(5)} ${(r.sy[id] / r.cn[id] * k).toFixed(5)} ${(r.sz[id] / r.cn[id] * k).toFixed(5)}`);
    }
  }
  for (let i = 0; i < r.faces.length; i += 3) out.push(`f ${use.get(r.faces[i])} ${use.get(r.faces[i + 1])} ${use.get(r.faces[i + 2])}`);
  return { text: `${out.join('\n')}\n`, faces: r.faces.length / 3, verts: vs.length };
}