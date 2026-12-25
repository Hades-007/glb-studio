import type { LoadedModelInfo, ViewerEngine } from '../viewer/engine';
import type { HingeAnchor, HingeAxis, PartConfig, ViewerConfig } from '../viewer/types';

export interface PanelsDeps {
  engine: ViewerEngine;
  getConfig: () => ViewerConfig | null;
  getInfo: () => LoadedModelInfo | null;
  getSelectedPart: () => number;
  setSelectedPart: (index: number) => void;
  onApplyGeo: () => void;
  onApplyAll: () => void;
  onHighlight: () => void;
  onBindPick: () => void;
}

export interface PanelsController {
  autoDetect: () => void;
  autoPaint: () => void;
  renderAll: () => void;
  renderParts: () => void;
  renderPaint: () => void;
  toggleMesh: (meshIndex: number) => void;
  dispose: () => void;
}

function esc(value: unknown): string {
  return String(value).replace(/[&<>"]/g, (ch) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
    return map[ch] ?? ch;
  });
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Falta el elemento #${id}`);
  return el as T;
}

function selectAnchor(id: string, value: HingeAnchor, labels: readonly [string, string, string]): string {
  const keys: HingeAnchor[] = ['min', 'center', 'max'];
  return (
    `<select id="${id}">` +
    keys
      .map((k, i) => `<option value="${k}"${value === k ? ' selected' : ''}>${labels[i]}</option>`)
      .join('') +
    '</select>'
  );
}

export function createPanels(deps: PanelsDeps): PanelsController {
  let filter = '';
  let titleTimer = 0;
  let creditTimer = 0;
  let labelTimer = 0;

  const titleInput = byId<HTMLInputElement>('title');
  const creditInput = byId<HTMLInputElement>('credit');
  const themeSelect = byId<HTMLSelectElement>('theme');
  const autoSelect = byId<HTMLSelectElement>('auto');
  const detectBtn = byId<HTMLButtonElement>('detect');
  const addPartBtn = byId<HTMLButtonElement>('addpart');
  const plist = byId<HTMLDivElement>('plist');
  const ped = byId<HTMLDivElement>('ped');
  const paintEl = byId<HTMLDivElement>('paint');

  const autoDetect = (): void => {
    const info = deps.getInfo();
    const cfg = deps.getConfig();
    if (!info || !cfg) return;

    const defs: Array<{
      label: string;
      re: RegExp;
      side?: RegExp;
      extra?: RegExp;
      hx: HingeAnchor;
      hy: HingeAnchor;
      hz: HingeAnchor;
      axis: HingeAxis;
      angle: number;
      tilt: number;
    }> = [
      {
        label: 'Puerta izq.',
        re: /(door|puerta|portiere)/i,
        side: /(left|izq|[_.\- ]l([_.\- ]|$))/i,
        extra: /(?<!MIRROR_)GLASS_LEFT_mm/i,
        hx: 'min',
        hy: 'max',
        hz: 'center',
        axis: 'z',
        angle: 63,
        tilt: 12,
      },
      {
        label: 'Puerta der.',
        re: /(door|puerta|portiere)/i,
        side: /(right|der|[_.\- ]r([_.\- ]|$))/i,
        extra: /(?<!MIRROR_)GLASS_RIGHT_mm/i,
        hx: 'max',
        hy: 'max',
        hz: 'center',
        axis: 'z',
        angle: -63,
        tilt: 12,
      },
      {
        label: 'Capó delantero',
        re: /(hood|bonnet|capo|capó)/i,
        hx: 'center',
        hy: 'max',
        hz: 'min',
        axis: 'x',
        angle: -41,
        tilt: 0,
      },
      {
        label: 'Maletero / tapa trasera',
        re: /(boot|trunk|maletero|tailgate|decklid)/i,
        hx: 'center',
        hy: 'min',
        hz: 'min',
        axis: 'x',
        angle: -35,
        tilt: 0,
      },
    ];

    cfg.parts = [];
    const taken = new Set<number>();

    defs.forEach((d, n) => {
      const ms: number[] = [];
      info.keys.forEach((key, i) => {
        if (taken.has(i)) return;
        const ok = (d.re.test(key) && (!d.side || d.side.test(key))) || (d.extra ? d.extra.test(key) : false);
        if (ok) ms.push(i);
      });
      if (ms.length) {
        ms.forEach((i) => taken.add(i));
        cfg.parts.push({
          id: `p${Date.now()}${n}`,
          label: d.label,
          meshes: ms,
          hx: d.hx,
          hy: d.hy,
          hz: d.hz,
          axis: d.axis,
          angle: d.angle,
          tilt: d.tilt,
        });
      }
    });
  };

  const autoPaint = (): void => {
    const info = deps.getInfo();
    const cfg = deps.getConfig();
    if (!info || !cfg) return;
    cfg.paint.materials = info.materials.filter((name) =>
      /(paint|carp|body|pintura|carroc|lacquer|exterior_paint)/i.test(name)
    );
  };

  const matcher = (): ((value: string) => boolean) => {
    if (!filter.trim()) return () => true;
    try {
      const re = new RegExp(filter, 'i');
      return (value) => re.test(value);
    } catch {
      const needle = filter.toLowerCase();
      return (value) => value.toLowerCase().includes(needle);
    }
  };

  const filteredMeshIndices = (): number[] => {
    const info = deps.getInfo();
    if (!info) return [];
    const test = matcher();
    const out: number[] = [];
    info.keys.forEach((key, i) => {
      if (test(key)) out.push(i);
    });
    return out;
  };

  const assignMesh = (part: PartConfig, cfg: ViewerConfig, meshIndex: number, on: boolean): void => {
    if (on) {
      for (const q of cfg.parts) q.meshes = q.meshes.filter((x) => x !== meshIndex);
      if (!part.meshes.includes(meshIndex)) part.meshes.push(meshIndex);
    } else {
      part.meshes = part.meshes.filter((x) => x !== meshIndex);
    }
  };

  const renderMeshList = (): void => {
    const info = deps.getInfo();
    const cfg = deps.getConfig();
    const sel = deps.getSelectedPart();
    const mlist = document.getElementById('mlist');
    if (!info || !cfg || !mlist) return;
    const part = cfg.parts[sel];
    if (!part) return;

    const indices = filteredMeshIndices();
    const selectedSet = new Set(part.meshes);
    const owner: Record<number, string> = {};
    for (const q of cfg.parts) {
      for (const idx of q.meshes) owner[idx] = q.label;
    }

    const itemsHtml = indices
      .slice(0, 250)
      .map((idx) => {
        const checked = selectedSet.has(idx) ? ' checked' : '';
        const other =
          owner[idx] && !selectedSet.has(idx)
            ? ` <small style="color:var(--mu)">(${esc(owner[idx])})</small>`
            : '';
        return `<label title="${esc(info.keys[idx])}"><input type="checkbox" data-m="${idx}"${checked}> ${esc(info.names[idx])}${other}</label>`;
      })
      .join('');

    const tail =
      indices.length > 250
        ? `<p class="hint">…y ${indices.length - 250} más (usa “Añadir filtradas”).</p>`
        : '';

    mlist.innerHTML = itemsHtml + tail || '<p class="hint">Sin coincidencias.</p>';
  };

  const afterMeshChange = (skipList = false): void => {
    const cfg = deps.getConfig();
    deps.onApplyGeo();
    if (cfg) {
      const rows = plist.querySelectorAll<HTMLElement>('.prow em');
      cfg.parts.forEach((q, i) => {
        if (rows[i]) rows[i].textContent = `${q.meshes.length} mallas`;
      });
    }
    if (!skipList) renderMeshList();
  };

  const renderEditor = (): void => {
    const cfg = deps.getConfig();
    const part = cfg?.parts[deps.getSelectedPart()];
    if (!cfg || !part) {
      ped.innerHTML = '';
      return;
    }

    ped.innerHTML =
      '<div class="card">' +
      `<label class="f">Nombre del botón<input type="text" id="pl" value="${esc(part.label)}"></label>` +
      '<div class="hint"><b>Bisagra</b> (punto de giro sobre la caja de la pieza)</div>' +
      '<div class="g3">' +
      `<label class="f">X${selectAnchor('hx', part.hx, ['mín (−X)', 'centro', 'máx (+X)'])}</label>` +
      `<label class="f">Y${selectAnchor('hy', part.hy, ['abajo', 'centro', 'arriba'])}</label>` +
      `<label class="f">Z${selectAnchor('hz', part.hz, ['atrás (−Z)', 'centro', 'delante (+Z)'])}</label>` +
      '</div>' +
      '<div class="g3">' +
      `<label class="f">Eje de giro<select id="pa"><option value="x"${part.axis === 'x' ? ' selected' : ''}>X (transversal)</option><option value="y"${part.axis === 'y' ? ' selected' : ''}>Y (vertical)</option><option value="z"${part.axis === 'z' ? ' selected' : ''}>Z (longitudinal)</option></select></label>` +
      `<label class="f">Ángulo °<input type="number" id="pg" value="${part.angle}" min="-180" max="180"></label>` +
      `<label class="f">Inclinación eje Z °<input type="number" id="pt" value="${part.tilt ?? 0}" min="-45" max="45"></label>` +
      '</div>' +
      '<div class="row"><button class="b" id="ptest">Abrir / cerrar</button><span class="hint">o prueba el movimiento:</span></div>' +
      `<input type="range" id="psl" min="0" max="100" value="${deps.engine.isOpen(part.id) ? 100 : 0}">` +
      '<div class="hint" style="margin-top:10px"><b>Mallas de esta parte</b> — también puedes hacer clic en el modelo (se resalta en dorado).</div>' +
      `<input type="text" id="mf" placeholder="Filtrar por nombre (texto o regex), p. ej. DOOR_LEFT" value="${esc(filter)}">` +
      '<div class="row"><button class="b" id="madd">Añadir filtradas</button><button class="b" id="mrem">Quitar filtradas</button><button class="b" id="mclr">Vaciar</button></div>' +
      '<div id="mlist"></div></div>';

    const bind = (id: string, key: keyof PartConfig, isNum = false) => {
      const input = byId<HTMLInputElement | HTMLSelectElement>(id);
      const handler = () => {
        const currentCfg = deps.getConfig();
        const currentPart = currentCfg?.parts[deps.getSelectedPart()];
        if (!currentPart) return;
        if (isNum) {
          (currentPart[key] as number) = Number.parseFloat(input.value) || 0;
        } else {
          (currentPart[key] as string) = input.value;
        }
        if (key === 'label') {
          window.clearTimeout(labelTimer);
          labelTimer = window.setTimeout(deps.onApplyAll, 300);
        } else {
          deps.onApplyGeo();
        }
      };
      input.addEventListener('input', handler);
      input.addEventListener('change', handler);
    };

    bind('pl', 'label');
    bind('hx', 'hx');
    bind('hy', 'hy');
    bind('hz', 'hz');
    bind('pa', 'axis');
    bind('pg', 'angle', true);
    bind('pt', 'tilt', true);

    const ptest = byId<HTMLButtonElement>('ptest');
    const psl = byId<HTMLInputElement>('psl');

    // // arreglo 2: no usar el part viejo del closure, buscar el actual
    const currentPartId = (): string | null =>
      deps.getConfig()?.parts[deps.getSelectedPart()]?.id ?? null;

    ptest.addEventListener('click', () => {
      const id = currentPartId();
      if (!id) return;
      deps.engine.toggle(id);
      psl.value = deps.engine.isOpen(id) ? '100' : '0';
    });
    psl.addEventListener('input', () => {
      const id = currentPartId();
      if (!id) return;
      deps.engine.setOpenNow(id, Number(psl.value) / 100);
    });

    const mf = byId<HTMLInputElement>('mf');
    mf.addEventListener('input', () => {
      filter = mf.value;
      renderMeshList();
    });

    byId<HTMLButtonElement>('madd').addEventListener('click', () => {
      const c = deps.getConfig();
      const p = c?.parts[deps.getSelectedPart()];
      if (!c || !p) return;
      for (const idx of filteredMeshIndices()) assignMesh(p, c, idx, true);
      afterMeshChange();
    });

    byId<HTMLButtonElement>('mrem').addEventListener('click', () => {
      const c = deps.getConfig();
      const p = c?.parts[deps.getSelectedPart()];
      if (!c || !p) return;
      for (const idx of filteredMeshIndices()) assignMesh(p, c, idx, false);
      afterMeshChange();
    });

    byId<HTMLButtonElement>('mclr').addEventListener('click', () => {
      const p = deps.getConfig()?.parts[deps.getSelectedPart()];
      if (!p) return;
      p.meshes = [];
      afterMeshChange();
    });

    const mlist = byId<HTMLDivElement>('mlist');
    mlist.addEventListener('change', (event) => {
      const target = event.target instanceof HTMLInputElement ? event.target : null;
      const rawIdx = target?.dataset.m;
      const c = deps.getConfig();
      const p = c?.parts[deps.getSelectedPart()];
      if (!target || rawIdx == null || !c || !p) return;
      assignMesh(p, c, Number(rawIdx), target.checked);
      afterMeshChange(true);
    });

    renderMeshList();
  };

  const renderParts = (): void => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    const sel = deps.getSelectedPart();

    plist.innerHTML =
      cfg.parts
        .map(
          (p, i) =>
            `<div class="prow ${i === sel ? 'sel' : ''}" data-i="${i}"><span>${esc(p.label)}</span><em>${p.meshes.length} mallas</em><button data-del="${i}" title="Eliminar">✕</button></div>`
        )
        .join('') || '<p class="hint">Sin partes interactivas. Usa “Detectar” o “+ Nueva parte”.</p>';

    renderEditor();
  };

  const renderPaint = (): void => {
    const info = deps.getInfo();
    const cfg = deps.getConfig();
    if (!info || !cfg) return;
    const selected = new Set(cfg.paint.materials);

    paintEl.innerHTML = info.materials
      .slice(0, 80)
      .map(
        (name) =>
          `<label class="chk"><input type="checkbox" data-mat="${esc(name)}"${selected.has(name) ? ' checked' : ''}> ${esc(name)}</label>`
      )
      .join('');
  };

  const renderAll = (): void => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    titleInput.value = cfg.title;
    creditInput.value = cfg.credit;
    themeSelect.value = cfg.theme;
    autoSelect.value = cfg.auto ? '1' : '0';
    renderParts();
    renderPaint();
  };

  const toggleMesh = (meshIndex: number): void => {
    const cfg = deps.getConfig();
    const part = cfg?.parts[deps.getSelectedPart()];
    if (!cfg || !part) return;
    const exists = part.meshes.includes(meshIndex);
    assignMesh(part, cfg, meshIndex, !exists);
    afterMeshChange();
  };

  const onTitleInput = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    cfg.title = titleInput.value;
    window.clearTimeout(titleTimer);
    titleTimer = window.setTimeout(deps.onApplyAll, 300);
  };

  const onCreditInput = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    cfg.credit = creditInput.value;
    window.clearTimeout(creditTimer);
    creditTimer = window.setTimeout(deps.onApplyAll, 300);
  };

  const onThemeChange = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    cfg.theme = themeSelect.value === 'dark' ? 'dark' : 'light';
    deps.onApplyAll();
  };

  const onAutoChange = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    cfg.auto = autoSelect.value === '1';
    deps.onApplyAll();
  };

  const onDetectClick = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    autoDetect();
    deps.setSelectedPart(cfg.parts.length ? 0 : -1);
    renderParts();
    deps.onApplyAll();
  };

  const onAddPartClick = () => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    cfg.parts.push({
      id: `p${Date.now()}`,
      label: `Parte ${cfg.parts.length + 1}`,
      meshes: [],
      hx: 'center',
      hy: 'max',
      hz: 'min',
      axis: 'x',
      angle: -40,
      tilt: 0,
    });
    deps.setSelectedPart(cfg.parts.length - 1);
    filter = '';
    renderParts();
    deps.onApplyAll();
  };

  const onPlistClick = (event: MouseEvent) => {
    const cfg = deps.getConfig();
    if (!cfg) return;
    const target = event.target instanceof Element ? event.target : null;
    const del = target?.closest<HTMLElement>('[data-del]');
    if (del) {
      event.stopPropagation();
      const idx = Number(del.dataset.del);
      const sel = deps.getSelectedPart();
      cfg.parts.splice(idx, 1);

      // // arreglo 1: ajustar seleccion despues de borrar
      let next = sel;
      if (idx < sel) next = sel - 1;
      if (next >= cfg.parts.length) next = cfg.parts.length - 1;
      deps.setSelectedPart(next);

      renderParts();
      deps.onApplyAll();
      return;
    }
    const row = target?.closest<HTMLElement>('.prow');
    if (row) {
      deps.setSelectedPart(Number(row.dataset.i));
      renderParts();
      deps.onHighlight();
      deps.onBindPick();
    }
  };

  const onPaintChange = (event: Event) => {
    const cfg = deps.getConfig();
    const target = event.target instanceof HTMLInputElement ? event.target : null;
    const matName = target?.dataset.mat;
    if (!cfg || !target || matName == null) return;
    cfg.paint.materials = cfg.paint.materials.filter((x) => x !== matName);
    if (target.checked) cfg.paint.materials.push(matName);
    deps.onApplyAll();
  };

  titleInput.addEventListener('input', onTitleInput);
  creditInput.addEventListener('input', onCreditInput);
  themeSelect.addEventListener('change', onThemeChange);
  autoSelect.addEventListener('change', onAutoChange);
  detectBtn.addEventListener('click', onDetectClick);
  addPartBtn.addEventListener('click', onAddPartClick);
  plist.addEventListener('click', onPlistClick);
  paintEl.addEventListener('change', onPaintChange);

  return {
    autoDetect,
    autoPaint,
    renderAll,
    renderParts,
    renderPaint,
    toggleMesh,
    dispose: () => {
      window.clearTimeout(titleTimer);
      window.clearTimeout(creditTimer);
      window.clearTimeout(labelTimer);
      titleInput.removeEventListener('input', onTitleInput);
      creditInput.removeEventListener('input', onCreditInput);
      themeSelect.removeEventListener('change', onThemeChange);
      autoSelect.removeEventListener('change', onAutoChange);
      detectBtn.removeEventListener('click', onDetectClick);
      addPartBtn.removeEventListener('click', onAddPartClick);
      plist.removeEventListener('click', onPlistClick);
      paintEl.removeEventListener('change', onPaintChange);
    },
  };
}