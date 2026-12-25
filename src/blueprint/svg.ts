import type { BlueprintDrawing, BlueprintStyle } from './types';

function bpStyle(style: BlueprintStyle) {
  return style === 'blue'
    ? { bg: '#0b3a6b', f: '#ffffff', d: '#9fd0ff' }
    : { bg: '#ffffff', f: '#1a1a1a', d: '#333333' };
}

function escapeXml(value: string): string {
  return String(value).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] ?? c));
}

export function bpToSVG(d: BlueprintDrawing): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  const S = bpStyle(d.style);

  let svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${r(d.pw)}mm" height="${r(d.ph)}mm" ` +
    `viewBox="0 0 ${r(d.pw)} ${r(d.ph)}" font-family="Arial,Helvetica,sans-serif">` +
    `<rect width="${r(d.pw)}" height="${r(d.ph)}" fill="${S.bg}"/>`;

  for (const l of d.layers) {
    let q = '';
    let lx = -1e9;
    let ly = -1e9;
    const a = l.segs;

    for (let i = 0; i < a.length; i += 4) {
      const x1 = r(a[i]);
      const y1 = r(a[i + 1]);
      const x2 = r(a[i + 2]);
      const y2 = r(a[i + 3]);
      q += (Math.abs(x1 - lx) < 0.02 && Math.abs(y1 - ly) < 0.02 ? 'L' : `M${x1} ${y1}L`) + `${x2} ${y2}`;
      lx = x2;
      ly = y2;
    }

    svg += `<g id="${l.n.toLowerCase()}"><path d="${q}" fill="none" stroke="${S[l.c]}" stroke-width="${l.w}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }

  svg += `<g id="texto" fill="${S.d}">`;
  for (const t of d.texts) {
    const anchor = t.a === 'm' ? 'middle' : t.a === 'e' ? 'end' : 'start';
    svg += `<text x="${r(t.x)}" y="${r(t.y)}" font-size="${t.size}" text-anchor="${anchor}">${escapeXml(t.s)}</text>`;
  }
  return `${svg}</g></svg>`;
}