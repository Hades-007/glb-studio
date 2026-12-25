import './ui/converter.css';
import './viewer/viewer.css';

import { BP_PAPER, bpCompose, bpOBJ, bpOffline, bpOnline, bpPrepare, type PreparedBlueprint } from './blueprint/engine';
import { bpToDXF } from './blueprint/dxf';
import { bpToPDF } from './blueprint/pdf';
import type {
  BlueprintFront,
  BlueprintPage,
  BlueprintRefMeasures,
  BlueprintStyle,
  BlueprintUnit,
  BlueprintViewId,
} from './blueprint/types';
import { exportStandaloneHtml } from './exporter/htmlExporter';
import { createPanels } from './ui/panels';
import { createViewerEngine, type LoadedModelInfo, type ViewerEngine } from './viewer/engine';
import { buildUI } from './viewer/hud';
import type { ViewerConfig } from './viewer/types';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id}`);
  return el as T;
}

const dropZone = byId<HTMLDivElement>('drop');
const fileInput = byId<HTMLInputElement>('file');
const infoText = byId<HTMLParagraphElement>('info');
const cfgArea = byId<HTMLDivElement>('cfgarea');
const placeholder = byId<HTMLDivElement>('ph');
const viewerHost = byId<HTMLDivElement>('pv');
const busyOverlay = byId<HTMLDivElement>('busy');
const busyText = byId<HTMLDivElement>('busytxt');

const inlineCheckbox = byId<HTMLInputElement>('inl');
const exportBtn = byId<HTMLButtonElement>('export');
const exportInfo = byId<HTMLParagraphElement>('exinfo');

const bpFrontSelect = byId<HTMLSelectElement>('bpfront');
const bpCuSelect = byId<HTMLSelectElement>('bpcu');
const bpScaleSelect = byId<HTMLSelectElement>('bpscale');
const bpStyleSelect = byId<HTMLSelectElement>('bpstyle');
const bpDetInput = byId<HTMLInputElement>('bpdet');
const bpDetValue = byId<HTMLSpanElement>('bpdetv');
const bpUnitSelect = byId<HTMLSelectElement>('bpunit');
const bpRefInput = byId<HTMLInputElement>('bpref');
const bpOffBtn = byId<HTMLButtonElement>('bpoff');
const bpOnBtn = byId<HTMLButtonElement>('bpon');
const bpRefInfo = byId<HTMLParagraphElement>('bprefinfo');
const bpPapCheckbox = byId<HTMLInputElement>('bppap');
const bpPapBox = byId<HTMLDivElement>('bppapbox');
const bpPSizeSelect = byId<HTMLSelectElement>('bppsize');
const bpOrientSelect = byId<HTMLSelectElement>('bporient');
const bpPScaleSelect = byId<HTMLSelectElement>('bppscale');
const bpGoBtn = byId<HTMLButtonElement>('bpgo');
const bpInfo = byId<HTMLParagraphElement>('bpinfo');

const bpModal = byId<HTMLDivElement>('bpmodal');
const bpTabs = byId<HTMLDivElement>('bptabs');
const bpDetMInput = byId<HTMLInputElement>('bpdetm');
const bpDetMValue = byId<HTMLSpanElement>('bpdetmv');
const bpCloseBtn = byId<HTMLButtonElement>('bpclose');
const bpDlSvgBtn = byId<HTMLButtonElement>('bpdlsvg');
const bpDlPdfBtn = byId<HTMLButtonElement>('bpdlpdf');
const bpDlPngBtn = byId<HTMLButtonElement>('bpdlpng');
const bpDlDxfBtn = byId<HTMLButtonElement>('bpdldxf');
const bpDlPapBtn = byId<HTMLButtonElement>('bpdlpap');
const bpSvgHost = byId<HTMLDivElement>('bpsvg');

const bpObjNInput = byId<HTMLInputElement>('bpobjn');
const bpObjBtn = byId<HTMLButtonElement>('bpobj');
const bpObjInfo = byId<HTMLParagraphElement>('bpobjinfo');

const ALL_VIEWS: BlueprintViewId[] = ['top', 'left', 'right', 'front', 'rear', 'bottom'];

let viewer: ViewerEngine | null = null;
let modelBuffer: ArrayBuffer | null = null;
let baseFileName = 'modelo';
let modelInfo: LoadedModelInfo | null = null;
let config: ViewerConfig | null = null;
let selectedPart = -1;

let bpPrepared: PreparedBlueprint | null = null;
let bpPages: BlueprintPage[] = [];
let bpTab = 'sheet';
let bpLastOpts: ReturnType<typeof bpOpts> | null = null;
let bpRef: BlueprintRefMeasures | null = null;
let bpTimer = 0;

function setBusy(message: string): void {
  busyText.textContent = message;
  busyOverlay.classList.toggle('on', Boolean(message));
}

function applyGeo(): void {
  if (!viewer || !config) return;
  viewer.applyConfig(config);
  highlightSelectedPart();
}

function applyAll(): void {
  if (!viewer || !config) return;
  viewer.applyConfig(config);
  buildUI(viewer, config, viewerHost);
  highlightSelectedPart();
  bindRayPick();
}

function highlightSelectedPart(): void {
  if (!viewer || !config) return;
  const part = selectedPart >= 0 ? config.parts[selectedPart] : undefined;
  viewer.highlight(part ? part.meshes : []);
}

const panels = createPanels({
  get engine() {
    if (!viewer) throw new Error('El visor aún no está inicializado');
    return viewer;
  },
  getConfig: () => config,
  getInfo: () => modelInfo,
  getSelectedPart: () => selectedPart,
  setSelectedPart: (index) => {
    selectedPart = index;
  },
  onApplyGeo: applyGeo,
  onApplyAll: applyAll,
  onHighlight: highlightSelectedPart,
  onBindPick: bindRayPick,
});

function bindRayPick(): void {
  if (!viewer) return;
  viewer.onPick = selectedPart >= 0 ? (meshIdx) => panels.toggleMesh(meshIdx) : null;
}

async function handleFile(file: File): Promise<void> {
  if (!/\.glb$/i.test(file.name)) {
    window.alert('Selecciona un archivo .glb (binario). Para .gltf con archivos sueltos, conviértelo antes a .glb.');
    return;
  }
  setBusy('Leyendo modelo…');
  try {
    modelBuffer = await file.arrayBuffer();
    baseFileName = file.name.replace(/\.glb$/i, '');
    if (!viewer) viewer = createViewerEngine(viewerHost);
    modelInfo = await viewer.load(modelBuffer);
    bpPrepared = null;
    bpRef = null;
    placeholder.style.display = 'none';
    config = {
      title: baseFileName.replace(/[_-]+/g, ' '),
      theme: 'light',
      auto: false,
      credit: '',
      animAutoplay: true,
      parts: [],
      paint: { materials: [] },
    };
    panels.autoDetect();
    panels.autoPaint();
    selectedPart = config.parts.length ? 0 : -1;
    cfgArea.hidden = false;
    infoText.textContent = `${(file.size / 1_048_576).toFixed(2)} MB · ${modelInfo.count} mallas · ${modelInfo.materials.length} materiales · ${modelInfo.clips.length} animaciones`;
    panels.renderAll();
    applyAll();
  } catch (err) {
    console.error(err);
    window.alert(`No se pudo leer el GLB: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    setBusy('');
  }
}

dropZone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (f) void handleFile(f);
});
window.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('over'); });
window.addEventListener('dragleave', () => dropZone.classList.remove('over'));
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('over');
  const f = e.dataTransfer?.files?.[0];
  if (f) void handleFile(f);
});

exportBtn.addEventListener('click', async () => {
  if (!config || !modelBuffer) return;
  setBusy('Generando HTML…');
  await new Promise((r) => window.setTimeout(r, 30));
  try {
    const res = await exportStandaloneHtml({
      buffer: modelBuffer,
      fileName: baseFileName,
      config,
      inlineRuntime: inlineCheckbox.checked,
      onStatus: setBusy,
    });
    exportInfo.textContent = `Generado: ${res.sizeMB.toFixed(1)} MB · ${res.inlined ? 'funciona sin internet' : 'requiere internet para three.js'}`;
  } catch (err) {
    window.alert(`Error al exportar: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    setBusy('');
  }
});

function saveBlob(blob: Blob, id: string, ext: string): void {
  const safeName = baseFileName.replace(/[^\w\- ]+/g, '').trim() || 'modelo';
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}_plano_${id}.${ext}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function bpScale(p: PreparedBlueprint): { kmm: number; txt: string; ref: BlueprintRefMeasures | null } {
  const name = config?.title || baseFileName;
  const gu = bpUnitSelect.value;
  let refMM = Number.parseFloat(bpRefInput.value) || 0;
  let txt = 'largo real indicado';
  let ref: BlueprintRefMeasures | null = null;
  if (refMM > 0) {
    if (bpRef && Math.abs(bpRef.L - refMM) < 1) ref = bpRef;
  } else if (gu === 'auto') {
    const r = bpOffline(name, p);
    if (r) { refMM = r.L; txt = r.src; ref = r; }
  }
  const unitMap: Record<BlueprintUnit, number> = { m: 1000, cm: 10, mm: 1, in: 25.4 };
  const kmm = refMM > 0 ? refMM / p.L : unitMap[(gu === 'auto' ? 'm' : gu) as BlueprintUnit] / p.sc;
  if (refMM <= 0) txt = `unidad del GLB (${gu === 'auto' ? 'm' : gu})`;
  return { kmm, txt, ref };
}

function bpOpts() {
  const views = ALL_VIEWS.filter((n) => byId<HTMLInputElement>(`bpv_${n}`).checked);
  return {
    views,
    name: config?.title || baseFileName,
    unit: bpCuSelect.value as BlueprintUnit,
    style: bpStyleSelect.value as BlueprintStyle,
    N: Number(bpScaleSelect.value) || 0,
    angle: 82 - 7 * Number(bpDetInput.value),
    cats: {
      gen: byId<HTMLInputElement>('bpc_gen').checked,
      wheel: byId<HTMLInputElement>('bpc_wheel').checked,
      lights: byId<HTMLInputElement>('bpc_lights').checked,
      glass: byId<HTMLInputElement>('bpc_glass').checked,
      mirror: byId<HTMLInputElement>('bpc_mirror').checked,
    },
  };
}

function bpShow(id: string): void {
  bpTab = id;
  const g = bpPages.find((x) => x.id === id) ?? bpPages[0];
  if (!g) return;
  bpSvgHost.innerHTML = g.svg;
  bpTabs.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.t === g.id));
}

function bpCur(): BlueprintPage | undefined {
  return bpPages.find((x) => x.id === bpTab) ?? bpPages[0];
}

async function bpGenerate(silent: boolean): Promise<void> {
  if (!viewer || !modelInfo || !config) return;
  if (!silent) {
    setBusy('Generando planos… (puede tardar unos segundos)');
    await new Promise((r) => window.setTimeout(r, 60));
  }
  try {
    const front = bpFrontSelect.value as BlueprintFront;
    if (!bpPrepared || bpPrepared.fsel !== front) {
      bpPrepared = bpPrepare(viewer.getSource(), front);
      bpPrepared.fsel = front;
    }
    const o = bpOpts();
    if (!o.views.length) throw new Error('Marca al menos una vista.');
    const sc = bpScale(bpPrepared);
    const fullOpts = { ...o, kmm: sc.kmm, refTxt: sc.txt };
    bpLastOpts = o;
    bpPages = bpCompose(bpPrepared, fullOpts, null);
    bpTabs.innerHTML = bpPages.map((g) => `<button class="b" data-t="${g.id}">${g.label}</button>`).join('');
    bpShow(bpPages.some((g) => g.id === bpTab) ? bpTab : bpPages[0].id);
    bpModal.classList.add('on');

    const m = bpPrepared.m;
    const miss: string[] = [];
    if (!m.wd) miss.push('ruedas');
    if (!(m.head.l || m.head.r)) miss.push('faros delanteros');
    if (!(m.tail.l || m.tail.r)) miss.push('faros traseros');
    if (!m.gF) miss.push('parabrisas');
    if (!(m.mirror.l || m.mirror.r)) miss.push('retrovisores');

    let t = `Medidas base: ${sc.txt} · ${Math.round(bpPrepared.L * sc.kmm)} x ${Math.round(bpPrepared.W * sc.kmm)} x ${Math.round(bpPrepared.H * sc.kmm)} mm · ${bpPrepared.nt} triángulos`;
    if (sc.ref?.W) {
      t += ` · ancho ref. ${Math.round(sc.ref.W)} mm (${((bpPrepared.W * sc.kmm / sc.ref.W - 1) * 100).toFixed(1)} %)` +
        (sc.ref.H ? `, alto ref. ${Math.round(sc.ref.H)} mm (${((bpPrepared.H * sc.kmm / sc.ref.H - 1) * 100).toFixed(1)} %)` : '');
    }
    if (miss.length) t += ` · no detectados por nombre de malla: ${miss.join(', ')}`;
    bpInfo.textContent = t;
  } catch (err) {
    window.alert(`No se pudieron generar los planos: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    if (!silent) setBusy('');
  }
}

bpGoBtn.addEventListener('click', () => { void bpGenerate(false); });
bpTabs.addEventListener('click', (e) => {
  const b = (e.target instanceof Element ? e.target.closest('button') : null);
  if (b?.dataset.t) bpShow(b.dataset.t);
});
bpCloseBtn.addEventListener('click', () => bpModal.classList.remove('on'));

bpDlSvgBtn.addEventListener('click', () => {
  const g = bpCur();
  if (g) saveBlob(new Blob([g.svg], { type: 'image/svg+xml' }), g.id, 'svg');
});
bpDlPdfBtn.addEventListener('click', () => {
  const g = bpCur();
  if (g) {
    const bytes = bpToPDF(g.draw, null);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    saveBlob(new Blob([copy], { type: 'application/pdf' }), g.id, 'pdf');
  }
});
bpDlDxfBtn.addEventListener('click', () => {
  const g = bpCur();
  if (g) saveBlob(new Blob([bpToDXF(g.draw)], { type: 'application/dxf' }), g.id, 'dxf');
});
bpDlPngBtn.addEventListener('click', () => {
  const g = bpCur();
  if (!g) return;
  const img = new Image();
  const url = URL.createObjectURL(new Blob([g.svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const w = 3200;
    const h = Math.round((w * img.naturalHeight) / img.naturalWidth);
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d')?.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    cv.toBlob((blob) => { if (blob) saveBlob(blob, g.id, 'png'); }, 'image/png');
  };
  img.onerror = () => { URL.revokeObjectURL(url); window.alert('No se pudo crear el PNG.'); };
  img.src = url;
});
bpDlPapBtn.addEventListener('click', () => {
  const g = bpCur();
  if (!g || !bpPrepared || !bpLastOpts) return;
  const base = BP_PAPER[bpPSizeSelect.value] ?? [297, 420];
  const paper: [number, number] = bpOrientSelect.value === 'l' ? [base[1], base[0]] : [base[0], base[1]];
  const sc = bpScale(bpPrepared);
  const pg = bpCompose(bpPrepared, { ...bpLastOpts, kmm: sc.kmm, refTxt: sc.txt, paper, N: Number(bpPScaleSelect.value) || 0 }, [g.id])[0];
  const bytes = bpToPDF(pg.draw, paper);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  saveBlob(new Blob([copy], { type: 'application/pdf' }), `${g.id}_${bpPSizeSelect.value}`, 'pdf');
});

bpPapCheckbox.addEventListener('change', () => {
  bpPapBox.hidden = !bpPapCheckbox.checked;
  bpDlPapBtn.style.display = bpPapCheckbox.checked ? '' : 'none';
});
bpDlPapBtn.style.display = 'none';

function bpDetail(v: string): void {
  bpDetInput.value = v; bpDetMInput.value = v; bpDetValue.textContent = v; bpDetMValue.textContent = v;
  window.clearTimeout(bpTimer);
  if (bpModal.classList.contains('on')) bpTimer = window.setTimeout(() => { void bpGenerate(true); }, 350);
}
bpDetInput.addEventListener('input', () => bpDetail(bpDetInput.value));
bpDetMInput.addEventListener('input', () => bpDetail(bpDetMInput.value));
for (const sel of [bpCuSelect, bpStyleSelect, bpScaleSelect]) {
  sel.addEventListener('change', () => { if (bpModal.classList.contains('on')) void bpGenerate(true); });
}

bpOffBtn.addEventListener('click', async () => {
  if (!viewer || !modelInfo || !config) return;
  const front = bpFrontSelect.value as BlueprintFront;
  if (!bpPrepared || bpPrepared.fsel !== front) {
    setBusy('Analizando modelo…');
    await new Promise((r) => window.setTimeout(r, 40));
    try { bpPrepared = bpPrepare(viewer.getSource(), front); bpPrepared.fsel = front; }
    finally { setBusy(''); }
  }
  const r = bpOffline(config.title || baseFileName, bpPrepared);
  if (!r) { bpRefInfo.textContent = 'No hay datos offline: indica el largo real a mano.'; return; }
  bpRef = r;
  bpRefInput.value = String(Math.round(r.L));
  bpRefInfo.textContent = r.src + (r.W ? ` · ${r.L} x ${r.W} x ${r.H} mm` : '');
});

bpOnBtn.addEventListener('click', async () => {
  if (!config) return;
  const q = String(config.title || baseFileName).replace(/\b(19|20)\d{2}\b/g, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  bpOnBtn.disabled = true;
  try {
    const r = await bpOnline(q, (s) => { bpRefInfo.textContent = s; });
    if (!r) {
      bpRefInfo.textContent = `No se encontraron medidas en línea para "${q}" (o el navegador bloquea la red). Prueba "Auto offline" o escribe el largo.`;
    } else {
      bpRef = r;
      bpRefInput.value = String(Math.round(r.L));
      bpRefInfo.textContent = `${r.src} · ${Math.round(r.L)} x ${Math.round(r.W ?? 0)} x ${Math.round(r.H ?? 0)} mm` + (r.wb ? ` · ejes ${Math.round(r.wb)} mm` : '');
    }
  } finally {
    bpOnBtn.disabled = false;
  }
});

bpObjBtn.addEventListener('click', async () => {
  if (!viewer || !modelInfo || !config) return;
  setBusy('Simplificando modelo…');
  await new Promise((r) => window.setTimeout(r, 60));
  try {
    const front = bpFrontSelect.value as BlueprintFront;
    if (!bpPrepared || bpPrepared.fsel !== front) { bpPrepared = bpPrepare(viewer.getSource(), front); bpPrepared.fsel = front; }
    const sc = bpScale(bpPrepared);
    const r = bpOBJ(bpPrepared, Math.max(50, Number(bpObjNInput.value) || 1500), sc.kmm, config.title || baseFileName);
    saveBlob(new Blob([r.text], { type: 'text/plain' }), 'pepakura', 'obj');
    bpObjInfo.textContent = `${r.faces} caras · ${r.verts} vértices · en metros reales (${sc.txt}). Impórtalo en Pepakura Designer y guarda el .pdo.`;
  } finally {
    setBusy('');
  }
});