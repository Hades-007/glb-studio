import type { ViewerApi, ViewerConfig } from './types';

const SWATCHES: ReadonlyArray<readonly [string, string]> = [
  ['#bdb4ad', 'Original'],
  ['#9fc3d6', 'Azul hielo'],
  ['#c9cfd8', 'Plata'],
  ['#a01c1c', 'Rojo'],
  ['#17483c', 'Verde'],
  ['#23272e', 'Carbón'],
  ['#d9a21e', 'Dorado'],
];

const VIEW_LABELS = ['3/4', 'Frontal', 'Trasera', 'Lateral', 'Planta'];

function esc(value: unknown): string {
  return String(value).replace(/[&<>"]/g, (ch) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
    return map[ch] ?? ch;
  });
}

export function buildUI(api: ViewerApi, cfg: ViewerConfig, host: HTMLElement): HTMLDivElement {
  host.querySelector('.vui')?.remove();

  const root = document.createElement('div');
  root.className = 'vui';

  const parts = (cfg.parts ?? []).filter((p) => api.hasPart(p.id));
  const hasPaint = Boolean(cfg.paint?.materials?.length);

  let html =
    '<div class="vhead"><div class="badge glass"><h1><span class="dot"></span>' +
    esc(cfg.title || 'Modelo 3D') +
    '</h1><small>' +
    (parts.length
      ? 'Arrastra para girar · rueda o pellizco para zoom · toca las piezas para abrirlas'
      : 'Arrastra para girar · rueda o pellizco para zoom') +
    '</small></div>' +
    (cfg.credit ? '<div class="credit glass badge">' + esc(cfg.credit) + '</div>' : '') +
    '</div>';

  html += '<div class="vbar glass"><div class="row">';
  for (const part of parts) {
    html += `<button class="btn" data-p="${esc(part.id)}">${esc(part.label)}</button>`;
  }
  if (parts.length > 1) html += '<button class="btn" data-a="all">Abrir todo</button>';
  if (api.clips.length) {
    html +=
      '<div class="sep"></div><button class="btn" data-a="anim">' +
      (api.clips.length > 1 ? 'Animación ▸' : 'Animación') +
      '</button>';
  }
  html +=
    '<div class="sep"></div><button class="btn" data-a="theme">Estudio</button>' +
    '<button class="btn" data-a="auto">Auto</button></div>';

  html += '<div class="row">';
  VIEW_LABELS.forEach((label, i) => {
    html += `<button class="btn" data-v="${i}">${label}</button>`;
  });

  if (hasPaint) {
    html += '<div class="sep"></div><span class="sw-wrap">';
    SWATCHES.forEach(([hex, label], i) => {
      html += `<button class="sw${i === 0 ? ' active' : ''}" data-c="${i === 0 ? '' : hex}" title="${label}" style="background:${hex}"></button>`;
    });
    html += '</span><input type="color" class="col" value="#bdb4ad" title="Color personalizado">';
  }

  html +=
    '<div class="sep"></div><button class="btn zbtn" data-z="0.85" title="Acercar">＋</button>' +
    '<button class="btn zbtn" data-z="1.18" title="Alejar">－</button></div></div>';

  root.innerHTML = html;
  host.appendChild(root);

  const sync = () => {
    root.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((btn) => {
      const partId = btn.dataset.p;
      if (partId) btn.classList.toggle('on', api.isOpen(partId));
    });
    const allBtn = root.querySelector<HTMLButtonElement>('[data-a="all"]');
    if (allBtn) allBtn.textContent = api.anyOpen() ? 'Cerrar todo' : 'Abrir todo';
    const themeBtn = root.querySelector<HTMLButtonElement>('[data-a="theme"]');
    if (themeBtn) {
      themeBtn.classList.toggle('on', api.isDark());
      themeBtn.textContent = api.isDark() ? 'Oscuro' : 'Estudio';
    }
  };

  api.onChange = sync;
  sync();

  let autoOn = Boolean(cfg.auto);
  const autoBtn = root.querySelector<HTMLButtonElement>('[data-a="auto"]');
  autoBtn?.classList.toggle('on', autoOn);

  const colorInput = root.querySelector<HTMLInputElement>('.col');

  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button') : null;
    if (!target) return;
    const { p, a, v, z, c } = target.dataset;

    if (p) {
      api.toggle(p);
    } else if (a === 'all') {
      api.toggleAll();
    } else if (a === 'theme') {
      api.setDark(!api.isDark());
      sync();
    } else if (a === 'auto') {
      autoOn = !autoOn;
      api.setAuto(autoOn);
      autoBtn?.classList.toggle('on', autoOn);
    } else if (a === 'anim') {
      const count = api.clips.length;
      const next = api.animIdx < 0 ? 0 : api.animIdx + 1 >= count ? -1 : api.animIdx + 1;
      api.playAnim(next);
      target.classList.toggle('on', next >= 0);
      target.textContent = next < 0 ? 'Animación' : count > 1 ? api.clips[next] : 'Animación';
    } else if (v != null) {
      api.goView(Number(v));
      autoOn = false;
      autoBtn?.classList.remove('on');
    } else if (z != null) {
      api.zoom(Number(z));
    } else if (c != null && target.classList.contains('sw')) {
      api.setPaint(c === '' ? null : c);
      root.querySelectorAll('.sw').forEach((sw) => sw.classList.remove('active'));
      target.classList.add('active');
      if (colorInput) colorInput.value = c === '' ? '#bdb4ad' : c;
    }
  });

  if (colorInput) {
    colorInput.addEventListener('input', (event) => {
      const input = event.currentTarget as HTMLInputElement;
      api.setPaint(input.value);
      root.querySelectorAll('.sw').forEach((sw) => sw.classList.remove('active'));
    });
  }

  const animBtn = root.querySelector('[data-a="anim"]');
  if (animBtn && api.animIdx >= 0) animBtn.classList.add('on');

  window.onkeydown = (event) => {
    const index = Number.parseInt(event.key, 10);
    if (index >= 1 && index <= parts.length) api.toggle(parts[index - 1].id);
    if (event.key === ' ' && parts.length) {
      event.preventDefault();
      api.toggleAll();
    }
  };

  return root;
}