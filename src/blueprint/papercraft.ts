// [SECTION: PAPERCRAFT_LAYOUT]
import type { PreparedBlueprint } from './engine';
import type { BlueprintViewId } from './types';

export interface PapercraftOptions {
  name: string;
  orientation?: 'v' | 'l';
  kmm: number;
}

export interface PapercraftResult {
  svg: string;
  width: number;
  height: number;
}

export interface PapercraftViewSlice {
  sil: number[];
  det: number[];
  w: number;
  h: number;
  ppu: number;
  pad: number;
}

// ajustes de orientacion, morro hacia abajo
const FLIP_TOP_Y = true;
const FLIP_FRONT_Y = false;

function r(v: number): number {
  return Math.round(v * 100) / 100;
}

// limites reales de los segmentos, silueta primero
function boundsOfSegs(sil: number[], det: number[], fallbackW: number, fallbackH: number, ppu: number) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const scan = (arr: number[]) => {
    for (let i = 0; i < arr.length; i += 4) {
      minX = Math.min(minX, arr[i], arr[i + 2]);
      minY = Math.min(minY, arr[i + 1], arr[i + 3]);
      maxX = Math.max(maxX, arr[i], arr[i + 2]);
      maxY = Math.max(maxY, arr[i + 1], arr[i + 3]);
    }
  };
  scan(sil);
  if (!Number.isFinite(minX)) scan(det);
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, w: Math.max(1, fallbackW * ppu), h: Math.max(1, fallbackH * ppu) };
  }
  return { minX: minX, minY: minY, w: Math.max(1e-3, maxX - minX), h: Math.max(1e-3, maxY - minY) };
}

function segsToPath(segs: number[], bx: number, by: number, s: number, ox: number, oy: number): string {
  let d = '';
  let lx = -1e9;
  let ly = -1e9;
  for (let i = 0; i < segs.length; i += 4) {
    const x1 = r(ox + (segs[i] - bx) * s);
    const y1 = r(oy + (segs[i + 1] - by) * s);
    const x2 = r(ox + (segs[i + 2] - bx) * s);
    const y2 = r(oy + (segs[i + 3] - by) * s);
    if (Math.abs(x1 - lx) > 0.4 || Math.abs(y1 - ly) > 0.4) {
      d += 'M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2;
    } else {
      d += 'L' + x2 + ' ' + y2;
    }
    lx = x2;
    ly = y2;
  }
  return d;
}

// escala uniforme y centrada en su caja
function renderViewContent(v: PapercraftViewSlice, boxW: number, boxH: number, fillRatio: number = 0.98): string {
  const b = boundsOfSegs(v.sil, v.det, v.w, v.h, v.ppu);
  const s = Math.min((boxW * fillRatio) / b.w, (boxH * fillRatio) / b.h);
  const ox = (boxW - b.w * s) / 2;
  const oy = (boxH - b.h * s) / 2;
  const detPath = segsToPath(v.det, b.minX, b.minY, s, ox, oy);
  const silPath = segsToPath(v.sil, b.minX, b.minY, s, ox, oy);
  return '<path d="' + detPath + '" fill="none" stroke="#333333" stroke-width="0.85" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="' + silPath + '" fill="none" stroke="#090b0f" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>';
}

function wrapMirror(inner: string, boxW: number, boxH: number, flipX: boolean, flipY: boolean): string {
  if (!flipX && !flipY) return inner;
  const tx = flipX ? boxW : 0;
  const ty = flipY ? boxH : 0;
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  return '<g transform="translate(' + tx + ',' + ty + ') scale(' + sx + ',' + sy + ')">' + inner + '</g>';
}

export function buildPapercraft(
  _p: PreparedBlueprint,
  getViewData: (id: BlueprintViewId) => PapercraftViewSlice,
  opts: PapercraftOptions
): PapercraftResult {
  const viewW = 1000;
  const viewH = 1400;
  const isLand = opts.orientation === 'l';
  const paperW = isLand ? 297 : 210;
  const paperH = isLand ? 210 : 297;

  const top = getViewData('top');
  const front = getViewData('front');
  const rear = getViewData('rear');
  const left = getViewData('left');

  const topBox = { x: 350, y: 280, w: 300, h: 675 };
  const rearBox = { x: 350, y: 40, w: 300, h: 172 };
  const frontBox = { x: 350, y: 1020, w: 300, h: 172 };
  const leftBox = { x: 148, y: 280, w: 172, h: 675 };
  const rightBox = { x: 680, y: 280, w: 172, h: 675 };

  // superior vertical, si viene horizontal se rota 90
  const topBounds = boundsOfSegs(top.sil, top.det, top.w, top.h, top.ppu);
  const topInner = topBounds.w > topBounds.h
    ? '<g transform="translate(' + topBox.w + ',0) rotate(90)">' + renderViewContent(top, topBox.h, topBox.w) + '</g>'
    : renderViewContent(top, topBox.w, topBox.h);
  const gTop = '<g id="view-top" transform="translate(' + topBox.x + ',' + topBox.y + ')">'
    + wrapMirror(topInner, topBox.w, topBox.h, false, FLIP_TOP_Y) + '</g>';

  // trasera girada 180, frontal normal
  const gRear = '<g id="view-rear" transform="translate(' + (rearBox.x + rearBox.w) + ',' + (rearBox.y + rearBox.h) + ') rotate(180)">'
    + renderViewContent(rear, rearBox.w, rearBox.h) + '</g>';
  const frontInner = wrapMirror(renderViewContent(front, frontBox.w, frontBox.h), frontBox.w, frontBox.h, false, FLIP_FRONT_Y);
  const gFront = '<g id="view-front" transform="translate(' + frontBox.x + ',' + frontBox.y + ')">' + frontInner + '</g>';

  // laterales, uno espejado en su eje local
  const sideContent = renderViewContent(left, topBox.h, leftBox.w);
  const sideFlipped = '<g transform="translate(0,' + leftBox.w + ') scale(1,-1)">' + sideContent + '</g>';
  const gLeft = '<g id="view-left" transform="translate(' + leftBox.x + ',' + (leftBox.y + topBox.h) + ') rotate(-90)">' + sideFlipped + '</g>';
  const gRight = '<g id="view-right" transform="translate(' + rightBox.x + ',' + (rightBox.y + topBox.h) + ') rotate(-90)">' + sideContent + '</g>';

  const svgOpen = '<' + 'svg xmlns="http://www.w3.org/2000/svg" width="' + paperW + 'mm" height="' + paperH + 'mm" viewBox="0 0 ' + viewW + ' ' + viewH + '">';
  const svg = svgOpen
    + '<rect width="' + viewW + '" height="' + viewH + '" fill="#ffffff"/>'
    + gRear + gLeft + gTop + gRight + gFront + '</' + 'svg>';

  void opts.name;
  void opts.kmm;
  return { svg: svg, width: paperW, height: paperH };
}
