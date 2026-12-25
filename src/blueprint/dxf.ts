import type { BlueprintDrawing } from './types';

export function bpToDXF(d: BlueprintDrawing): string {
  const N = d.N;
  const n3 = (v: number) => Math.round(v * 1000) / 1000;

  let s = '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLTYPE\n70\n1\n0\nLTYPE\n2\nCONTINUOUS\n70\n0\n3\nSolid line\n72\n65\n73\n0\n40\n0.0\n0\nENDTAB\n0\nTABLE\n2\nLAYER\n70\n4\n';
  for (const [name, color] of [
    ['CONTORNO', 7],
    ['DETALLE', 8],
    ['COTAS', 5],
    ['TEXTO', 7],
  ] as const) {
    s += `0\nLAYER\n2\n${name}\n70\n0\n62\n${color}\n6\nCONTINUOUS\n`;
  }
  s += '0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n';

  for (const l of d.layers) {
    const a = l.segs;
    for (let i = 0; i < a.length; i += 4) {
      s += `0\nLINE\n8\n${l.n}\n10\n${n3(a[i] * N)}\n20\n${n3((d.ph - a[i + 1]) * N)}\n30\n0\n11\n${n3(a[i + 2] * N)}\n21\n${n3((d.ph - a[i + 3]) * N)}\n31\n0\n`;
    }
  }

  for (const t of d.texts) {
    const w = String(t.s).length * t.size * 0.55;
    const x = t.a === 'm' ? t.x - w / 2 : t.a === 'e' ? t.x - w : t.x;
    s += `0\nTEXT\n8\nTEXTO\n10\n${n3(x * N)}\n20\n${n3((d.ph - t.y) * N)}\n30\n0\n40\n${n3(t.size * N)}\n1\n${t.s}\n`;
  }

  return `${s}0\nENDSEC\n0\nEOF\n`;
}