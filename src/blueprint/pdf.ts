import type { BlueprintDrawing, BlueprintStyle } from './types';

function bpStyle(style: BlueprintStyle) {
  return style === 'blue'
    ? { bg: '#0b3a6b', f: '#ffffff', d: '#9fd0ff' }
    : { bg: '#ffffff', f: '#1a1a1a', d: '#333333' };
}

export function bpToPDF(d: BlueprintDrawing, paper: [number, number] | null): Uint8Array {
  const pt = 72 / 25.4;
  const f = (v: number) => Math.round(v * 100) / 100;
  const S = bpStyle(d.style);
  const rgb = (h: string) => [1, 3, 5].map((i) => f(Number.parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
  const Wp = d.pw * pt;
  const Hp = d.ph * pt;
  const esc = (s: string) => String(s).replace(/[\\()]/g, '\\$&');

  let c = '';
  if (d.style === 'blue') c += `${rgb(S.bg)} rg 0 0 ${f(Wp)} ${f(Hp)} re f\n`;
  c += '1 J 1 j\n';

  for (const l of d.layers) {
    c += `${rgb(S[l.c])} RG\n${f(l.w * pt)} w\n`;
    const a = l.segs;
    for (let i = 0; i < a.length; i += 4) {
      c += `${f(a[i] * pt)} ${f(Hp - a[i + 1] * pt)} m ${f(a[i + 2] * pt)} ${f(Hp - a[i + 3] * pt)} l\n`;
      if (i / 4 % 2000 === 1999) c += 'S\n';
    }
    c += 'S\n';
  }

  c += `${rgb(S.d)} rg\n`;
  for (const t of d.texts) {
    const sz = t.size * pt;
    const w = String(t.s).length * sz * 0.52;
    const x = t.a === 'm' ? t.x * pt - w / 2 : t.a === 'e' ? t.x * pt - w : t.x * pt;
    c += `BT /F1 ${f(sz)} Tf ${f(x)} ${f(Hp - t.y * pt)} Td (${esc(t.s)}) Tj ET\n`;
  }

  const pages: Array<{ mw: number; mh: number; c: string }> = [];
  if (!paper) {
    pages.push({ mw: Wp, mh: Hp, c: '/Fm1 Do\n' });
  } else {
    const pm = 10;
    const uw = paper[0] - 2 * pm;
    const uh = paper[1] - 2 * pm;
    const ov = 8;
    const PW = paper[0] * pt;
    const PH = paper[1] * pt;

    if (d.pw <= uw + 0.01 && d.ph <= uh + 0.01) {
      pages.push({
        mw: PW,
        mh: PH,
        c: `q 1 0 0 1 ${f((pm + (uw - d.pw) / 2) * pt)} ${f((paper[1] - pm - (uh - d.ph) / 2 - d.ph) * pt)} cm /Fm1 Do Q\n`,
      });
    } else {
      const cols = Math.ceil((d.pw - ov) / (uw - ov));
      const rows = Math.ceil((d.ph - ov) / (uh - ov));
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          const x0 = q * (uw - ov);
          const y0 = r * (uh - ov);
          const wn = Math.min(uw, d.pw - x0);
          const hn = Math.min(uh, d.ph - y0);
          const llx = pm * pt;
          const lly = (paper[1] - pm - hn) * pt;
          pages.push({
            mw: PW,
            mh: PH,
            c:
              `q ${f(llx)} ${f(lly)} ${f(wn * pt)} ${f(hn * pt)} re W n 1 0 0 1 ${f(llx - x0 * pt)} ${f(lly - (d.ph - y0 - hn) * pt)} cm /Fm1 Do Q\n` +
              `0.6 G 0.3 w ${f(llx)} ${f(lly)} ${f(wn * pt)} ${f(hn * pt)} re S\n` +
              `0 g BT /F1 8 Tf ${f(llx)} ${f(5 * pt)} Td (Hoja ${q + 1}-${r + 1} de ${cols}x${rows}  -  1:${d.N}) Tj ET\n`,
          });
        }
      }
    }
  }

  const objs: string[] = [
    '',
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /XObject /Subtype /Form /BBox [0 0 ${f(Wp)} ${f(Hp)}] /Resources << /Font << /F1 3 0 R >> >> /Length ${c.length} >>\nstream\n${c}endstream`,
  ];

  const kids: string[] = [];
  pages.forEach((pg, i) => {
    const po = 5 + 2 * i;
    kids.push(`${po} 0 R`);
    objs[po] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pg.mw)} ${f(pg.mh)}] /Contents ${po + 1} 0 R /Resources << /Font << /F1 3 0 R >> /XObject << /Fm1 4 0 R >> >> >>`;
    objs[po + 1] = `<< /Length ${pg.c.length} >>\nstream\n${pg.c}endstream`;
  });
  objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;

  let out = '%PDF-1.4\n';
  const off: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    off[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xr = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n` + off.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`;

  const u8 = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) u8[i] = out.charCodeAt(i) & 255;
  return u8;
}