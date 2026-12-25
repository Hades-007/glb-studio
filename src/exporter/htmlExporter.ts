import viewerCss from '../viewer/viewer.css?raw';
import type { ViewerConfig } from '../viewer/types';

export const THREE_CDN_URLS: readonly string[] = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js',
  'https://unpkg.com/three@0.128.0/build/three.min.js',
];

export const GLTF_LOADER_CDN_URLS: readonly string[] = [
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js',
  'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js',
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/examples/js/loaders/GLTFLoader.js',
];

export interface ExportHtmlOptions {
  buffer: ArrayBuffer;
  fileName: string;
  config: ViewerConfig;
  inlineRuntime?: boolean;
  onStatus?: (message: string) => void;
}

export interface ExportHtmlResult {
  blob: Blob;
  downloadName: string;
  inlined: boolean;
  sizeMB: number;
}

function escapeHtml(value: unknown): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  };
  return String(value).replace(/[&<>"]/g, (ch) => map[ch] ?? ch);
}

function escapeScriptClose(scriptText: string): string {
  return scriptText.replace(/<\/script/gi, '<\\/script');
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function fetchFirstText(urls: readonly string[]): Promise<string> {
  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.text();
    } catch {
      // Intenta el siguiente espejo CDN
    }
  }
  throw new Error('No se pudo descargar el runtime desde los espejos CDN.');
}

function buildStandaloneRuntimeScript(): string {
  return `
function loadSeq(urls) {
  return new Promise(function (ok, ko) {
    var i = 0;
    (function next() {
      if (i >= urls.length) {
        return ko(new Error('No se pudo cargar ' + urls[0].split('/').pop() + '. Revisa tu conexión.'));
      }
      var s = document.createElement('script');
      s.src = urls[i++];
      s.onload = ok;
      s.onerror = function () { s.remove(); next(); };
      document.head.appendChild(s);
    })();
  });
}

function makeViewer(host) {
  var T = THREE, PI = Math.PI;
  var api = { onPick: null, onChange: null, dims: new T.Vector3(1, 1, 1), keys: [], names: [], matNames: [], clips: [], animIdx: -1, sc: 1 };

  var renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputEncoding = T.sRGBEncoding;
  host.appendChild(renderer.domElement);
  var cv = renderer.domElement;
  var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  var scene = new T.Scene();
  var cam = new T.PerspectiveCamera(34, 1, 0.05, 200);

  var envScene = new T.Scene();
  envScene.add(new T.Mesh(new T.SphereGeometry(50, 24, 16), new T.MeshBasicMaterial({ color: 0x6b7482, side: T.BackSide })));
  [
    [0, 36, 0, 44, 2, 16, 5.2, 5.2, 5.3],
    [0, 26, 22, 36, 2, 8, 4.0, 3.9, 3.8],
    [0, 26, -22, 36, 2, 8, 3.4, 3.7, 4.2],
    [36, 12, 0, 2, 18, 36, 3.2, 3.1, 3.0],
    [-36, 12, 0, 2, 18, 36, 2.8, 3.0, 3.4]
  ].forEach(function (a) {
    var m = new T.Mesh(new T.BoxGeometry(a[3], a[4], a[5]), new T.MeshBasicMaterial({ color: new T.Color().setRGB(a[6], a[7], a[8]) }));
    m.position.set(a[0], a[1], a[2]);
    envScene.add(m);
  });
  scene.environment = new T.PMREMGenerator(renderer).fromScene(envScene, 0.035).texture;

  var hemi = new T.HemisphereLight(0xf2f6ff, 0x6e7480, 0.55);
  var sun = new T.DirectionalLight(0xfff6ea, 1.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  var rim = new T.DirectionalLight(0xd4e4fa, 0.6);
  scene.add(hemi, sun, rim);

  var shadowFloor = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: 0.3 }));
  shadowFloor.rotation.x = -PI / 2;
  shadowFloor.receiveShadow = true;

  var aoC = document.createElement('canvas'); aoC.width = aoC.height = 128;
  var aoX = aoC.getContext('2d');
  var aoG = aoX.createRadialGradient(64, 64, 6, 64, 64, 64);
  aoG.addColorStop(0, 'rgba(0,0,0,0.62)'); aoG.addColorStop(1, 'rgba(0,0,0,0)');
  aoX.fillStyle = aoG; aoX.fillRect(0, 0, 128, 128);
  var aoBlob = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(aoC), transparent: true, depthWrite: false }));
  aoBlob.rotation.x = -PI / 2; aoBlob.position.y = 0.004;

  var darkFloor = new T.Mesh(new T.CircleGeometry(1, 72), new T.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.45, roughness: 0.38 }));
  darkFloor.rotation.x = -PI / 2; darkFloor.position.y = -0.002; darkFloor.receiveShadow = true; darkFloor.visible = false;

  var ring = new T.Mesh(new T.RingGeometry(0.97, 1, 96), new T.MeshBasicMaterial({ color: 0xe0b04a, transparent: true, opacity: 0.35, side: T.DoubleSide }));
  ring.rotation.x = -PI / 2; ring.position.y = 0.003; ring.visible = false;
  scene.add(shadowFloor, aoBlob, darkFloor, ring);

  var holder = new T.Group();
  scene.add(holder);

  var model = null, meshes = [], mixer = null, actions = [], pivots = {}, openT = {}, paintOrig = new Map(), paintMats = [];
  var clock = new T.Clock();
  var az = 0.8, el = 0.2, rad = 6.6, L = 4.6, auto = false, dark = false, dn = null, mv = 0, tw = null, multi = false, pd = 0;
  var tgt = new T.Vector3(0, 0.55, 0);
  var V = [[0.8, 0.2, 6.6], [PI / 2, 0.08, 7.4], [-PI / 2, 0.1, 7.4], [0, 0.04, 7.8], [PI / 2, 1.5, 8.5]];
  var ray = new T.Raycaster();
  var ptrs = new Map();

  api.load = function (buffer) {
    return new Promise(function (resolve, reject) {
      var cib = window.createImageBitmap;
      window.createImageBitmap = undefined;
      var done = function () { window.createImageBitmap = cib; };
      try {
        new T.GLTFLoader().parse(buffer, '', function (g) {
          done();
          try { resolve(setModel(g)); } catch (e) { reject(e); }
        }, function (e) { done(); reject(e); });
      } catch (e) { done(); reject(e); }
    });
  };

  function resetParts() {
    Object.keys(pivots).forEach(function (id) {
      var g = pivots[id].g;
      g.children.slice().forEach(function (m) {
        m.userData.op.add(m);
        m.matrix.copy(m.userData.ol);
        m.matrix.decompose(m.position, m.quaternion, m.scale);
      });
      holder.remove(g);
    });
    pivots = {};
    if (model) model.updateMatrixWorld(true);
  }

  function setModel(gltf) {
    resetParts();
    if (model) holder.remove(model);
    model = gltf.scene;
    var b0 = new T.Box3().setFromObject(model);
    var s0 = b0.getSize(new T.Vector3());
    var sc = 4.6 / (Math.max(s0.x, s0.y, s0.z) || 1);
    api.sc = sc;
    model.scale.setScalar(sc);
    model.updateMatrixWorld(true);
    var b = new T.Box3().setFromObject(model);
    var c = b.getCenter(new T.Vector3());
    model.position.set(-c.x, -b.min.y, -c.z);
    holder.add(model);
    holder.updateMatrixWorld(true);
    api.dims = b.getSize(new T.Vector3());
    L = Math.max(api.dims.x, api.dims.y, api.dims.z) || 1;

    meshes = []; api.keys = []; api.names = [];
    var mats = new Set();
    model.traverse(function (o) {
      if (!o.isMesh) return;
      var i = meshes.length;
      meshes.push(o);
      o.userData.idx = i; o.userData.op = o.parent; o.userData.ol = o.matrix.clone();
      o.castShadow = o.receiveShadow = true;
      var ch = [];
      for (var p = o; p && p !== model; p = p.parent) if (p.name) ch.unshift(p.name);
      api.keys.push(ch.join('/'));
      api.names.push(o.name || (o.parent && o.parent.name) || ('malla_' + i));
      [].concat(o.material).forEach(function (m) { if (m) mats.add(m); });
    });

    var mi = 0;
    mats.forEach(function (m) {
      if (!m.name) m.name = 'material_' + mi;
      mi++;
      ['map', 'normalMap', 'emissiveMap', 'aoMap', 'roughnessMap', 'metalnessMap'].forEach(function (k) {
        if (m[k]) m[k].anisotropy = maxAniso;
      });
      if (m.transmission > 0) {
        m.transmission = 0;
        if (!m.transparent) { m.transparent = true; m.opacity = Math.min(m.opacity, 0.35); }
      }
      if (m.transparent) m.depthWrite = false;
      m.needsUpdate = true;
    });
    meshes.forEach(function (o) {
      if ([].concat(o.material).some(function (m) { return m && m.transparent; })) {
        o.castShadow = false;
        o.renderOrder = 2;
      }
    });
    api.matNames = Array.from(mats).map(function (m) { return m.name; });

    mixer = null; actions = []; api.clips = [];
    if (gltf.animations && gltf.animations.length) {
      mixer = new T.AnimationMixer(model);
      actions = gltf.animations.map(function (c) { return mixer.clipAction(c); });
      api.clips = gltf.animations.map(function (c, i) { return c.name || ('Animación ' + (i + 1)); });
    }
    api.animIdx = -1;

    tgt.set(0, api.dims.y * 0.46, 0);
    V = [[0.8, 0.2, L * 1.43], [PI / 2, 0.08, L * 1.6], [-PI / 2, 0.1, L * 1.6], [0, 0.04, L * 1.7], [PI / 2, 1.5, L * 1.85]];
    az = V[0][0]; el = V[0][1]; rad = V[0][2]; tw = null;
    sun.position.set(L * 1.05, L * 1.8, L * 1.15);
    var sc2 = sun.shadow.camera;
    sc2.left = -L * 0.9; sc2.right = L * 0.9; sc2.top = L * 0.9; sc2.bottom = -L * 0.9; sc2.near = 0.5; sc2.far = L * 6; sc2.updateProjectionMatrix();
    rim.position.set(-L * 1.1, L * 0.9, -L * 1.0);
    aoBlob.scale.set(api.dims.x * 1.45, api.dims.z * 1.25, 1);
    darkFloor.scale.setScalar(L * 3.2);
    ring.scale.setScalar(L * 0.74);
    return true;
  }

  api.applyConfig = function (cfg) {
    if (!model) return;
    resetParts();
    (cfg.parts || []).forEach(function (p) {
      var list = p.meshes.map(function (i) { return meshes[i]; }).filter(Boolean);
      if (!list.length) return;
      var bx = new T.Box3();
      list.forEach(function (m) { bx.expandByObject(m); });
      var pk = function (k, a) { return k === 'min' ? bx.min[a] : k === 'max' ? bx.max[a] : (bx.min[a] + bx.max[a]) / 2; };
      var g = new T.Group();
      g.position.set(pk(p.hx, 'x'), pk(p.hy, 'y'), pk(p.hz, 'z'));
      g.userData.part = p.id;
      holder.add(g);
      holder.updateMatrixWorld(true);
      list.forEach(function (m) { g.attach(m); });
      var ax = p.axis === 'x' ? new T.Vector3(1, 0, 0) : p.axis === 'y' ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1);
      if (p.axis === 'z' && p.tilt) { var t = p.tilt * PI / 180; ax.set(0, -Math.sin(t), Math.cos(t)); }
      pivots[p.id] = { g: g, ax: ax, ang: p.angle * PI / 180, t: openT[p.id] || 0, s: openT[p.id] || 0 };
    });

    paintOrig.forEach(function (c, m) { m.color.copy(c); });
    paintOrig.clear(); paintMats = [];
    var set = new Set((cfg.paint && cfg.paint.materials) || []);
    meshes.forEach(function (o) {
      [].concat(o.material).forEach(function (m) {
        if (m && set.has(m.name) && !paintOrig.has(m)) { paintOrig.set(m, m.color.clone()); paintMats.push(m); }
      });
    });

    api.setDark(cfg.theme === 'dark');
    auto = !!cfg.auto;
    if (cfg.animAutoplay !== false && api.clips.length && api.animIdx < 0) api.playAnim(0);
  };

  api.toggle = function (id) {
    if (!pivots[id]) return;
    openT[id] = openT[id] ? 0 : 1; pivots[id].t = openT[id];
    if (api.onChange) api.onChange();
  };
  api.toggleAll = function () {
    var v = api.anyOpen() ? 0 : 1;
    Object.keys(pivots).forEach(function (id) { openT[id] = v; pivots[id].t = v; });
    if (api.onChange) api.onChange();
  };
  api.isOpen = function (id) { return !!openT[id]; };
  api.anyOpen = function () { return Object.keys(pivots).some(function (id) { return openT[id]; }); };
  api.hasPart = function (id) { return !!pivots[id]; };

  api.setPaint = function (hex) {
    paintMats.forEach(function (m) {
      if (hex == null) m.color.copy(paintOrig.get(m));
      else m.color.set(hex).convertSRGBToLinear();
    });
  };
  api.setDark = function (d) {
    dark = d;
    host.classList.toggle('dark', d);
    shadowFloor.visible = aoBlob.visible = !d;
    darkFloor.visible = ring.visible = d;
  };
  api.isDark = function () { return dark; };
  api.setAuto = function (a) { auto = a; };
  api.goView = function (i) { tw = V[i]; auto = false; };
  api.zoom = function (f) { rad = Math.min(L * 3, Math.max(L * 0.3, rad * f)); };
  api.playAnim = function (i) {
    actions.forEach(function (a) { a.stop(); });
    api.animIdx = i;
    if (i >= 0 && actions[i]) actions[i].reset().play();
  };

  function pick(cx, cy) {
    var r = cv.getBoundingClientRect();
    ray.setFromCamera({ x: (cx - r.left) / r.width * 2 - 1, y: -(cy - r.top) / r.height * 2 + 1 }, cam);
    var hits = ray.intersectObjects(holder.children, true);
    for (var k = 0; k < hits.length; k++) {
      var o = hits[k].object;
      for (var p = o; p && p !== holder; p = p.parent) {
        if (p.userData && p.userData.part) return p.userData.part;
      }
    }
    return null;
  }

  var pdist = function () {
    var a = Array.from(ptrs.values());
    return Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
  };
  cv.onpointerdown = function (e) {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    cv.setPointerCapture(e.pointerId);
    if (ptrs.size === 1) { dn = [e.clientX, e.clientY]; mv = 0; tw = null; multi = false; }
    else { multi = true; dn = null; pd = pdist(); }
  };
  cv.onpointermove = function (e) {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size >= 2) { var d = pdist(); if (pd > 0 && d > 0) api.zoom(pd / d); pd = d; return; }
    if (!dn) { cv.style.cursor = pick(e.clientX, e.clientY) ? 'pointer' : 'grab'; return; }
    var dx = e.clientX - dn[0], dy = e.clientY - dn[1];
    mv += Math.abs(dx) + Math.abs(dy);
    if (mv > 5) { az -= dx * 0.006; el = Math.min(1.5, Math.max(0.02, el + dy * 0.005)); }
    dn = [e.clientX, e.clientY];
  };
  cv.onpointerup = cv.onpointercancel = function (e) {
    ptrs.delete(e.pointerId);
    var was = dn; dn = null;
    if (ptrs.size > 0 || multi || !was || mv > 5 || e.type === 'pointercancel') return;
    var part = pick(e.clientX, e.clientY);
    if (part) api.toggle(part);
  };
  cv.addEventListener('wheel', function (e) { e.preventDefault(); api.zoom(1 + e.deltaY * 0.001); }, { passive: false });

  var size = function () {
    var w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  if (window.ResizeObserver) new ResizeObserver(size).observe(host);
  else window.addEventListener('resize', size);
  size();

  var wr = function (a) { return ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; };
  var ease = function (t) { return t * t * (3 - 2 * t); };
  (function loop() {
    requestAnimationFrame(loop);
    var dt = clock.getDelta();
    if (mixer) mixer.update(dt);
    Object.keys(pivots).forEach(function (id) {
      var p = pivots[id];
      p.s += (p.t - p.s) * 0.07;
      p.g.quaternion.setFromAxisAngle(p.ax, ease(Math.min(1, Math.max(0, p.s))) * p.ang);
    });
    if (tw) {
      az += wr(tw[0] - az) * 0.08; el += (tw[1] - el) * 0.08; rad += (tw[2] - rad) * 0.08;
    } else if (auto && !dn) az += 0.003;
    cam.position.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).multiplyScalar(rad).add(tgt);
    cam.lookAt(tgt);
    renderer.render(scene, cam);
  })();

  return api;
}

function buildUI(api, cfg, host) {
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var old = host.querySelector('.vui'); if (old) old.remove();
  var root = document.createElement('div');
  root.className = 'vui';
  var parts = (cfg.parts || []).filter(function (p) { return api.hasPart(p.id); });
  var hasPaint = !!(cfg.paint && cfg.paint.materials && cfg.paint.materials.length);
  var swatches = [['#bdb4ad', 'Original'], ['#9fc3d6', 'Azul hielo'], ['#c9cfd8', 'Plata'], ['#a01c1c', 'Rojo'], ['#17483c', 'Verde'], ['#23272e', 'Carbón'], ['#d9a21e', 'Dorado']];

  var h = '<div class="vhead"><div class="badge glass"><h1><span class="dot"></span>' + esc(cfg.title || 'Modelo 3D') + '</h1><small>' +
    (parts.length ? 'Arrastra para girar · rueda o pellizco para zoom · toca las piezas para abrirlas' : 'Arrastra para girar · rueda o pellizco para zoom') +
    '</small></div>' + (cfg.credit ? '<div class="credit glass badge">' + esc(cfg.credit) + '</div>' : '') + '</div>';
  h += '<div class="vbar glass"><div class="row">';
  parts.forEach(function (p) { h += '<button class="btn" data-p="' + esc(p.id) + '">' + esc(p.label) + '</button>'; });
  if (parts.length > 1) h += '<button class="btn" data-a="all">Abrir todo</button>';
  if (api.clips.length) h += '<div class="sep"></div><button class="btn" data-a="anim">' + (api.clips.length > 1 ? 'Animación ▸' : 'Animación') + '</button>';
  h += '<div class="sep"></div><button class="btn" data-a="theme">Estudio</button><button class="btn" data-a="auto">Auto</button></div>';
  h += '<div class="row">';
  ['3/4', 'Frontal', 'Trasera', 'Lateral', 'Planta'].forEach(function (n, i) { h += '<button class="btn" data-v="' + i + '">' + n + '</button>'; });
  if (hasPaint) {
    h += '<div class="sep"></div><span class="sw-wrap">';
    swatches.forEach(function (s, i) { h += '<button class="sw' + (i === 0 ? ' active' : '') + '" data-c="' + (i === 0 ? '' : s[0]) + '" title="' + s[1] + '" style="background:' + s[0] + '"></button>'; });
    h += '</span><input type="color" class="col" value="#bdb4ad" title="Color personalizado">';
  }
  h += '<div class="sep"></div><button class="btn zbtn" data-z="0.85" title="Acercar">＋</button><button class="btn zbtn" data-z="1.18" title="Alejar">－</button></div></div>';
  root.innerHTML = h;
  host.appendChild(root);

  var sync = function () {
    root.querySelectorAll('[data-p]').forEach(function (b) { b.classList.toggle('on', api.isOpen(b.dataset.p)); });
    var al = root.querySelector('[data-a="all"]'); if (al) al.textContent = api.anyOpen() ? 'Cerrar todo' : 'Abrir todo';
    var th = root.querySelector('[data-a="theme"]'); if (th) { th.classList.toggle('on', api.isDark()); th.textContent = api.isDark() ? 'Oscuro' : 'Estudio'; }
  };
  api.onChange = sync;
  sync();

  var autoOn = !!cfg.auto;
  var autoBtn = root.querySelector('[data-a="auto"]'); autoBtn.classList.toggle('on', autoOn);

  root.onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    var d = b.dataset;
    if (d.p) api.toggle(d.p);
    else if (d.a === 'all') api.toggleAll();
    else if (d.a === 'theme') { api.setDark(!api.isDark()); sync(); }
    else if (d.a === 'auto') { autoOn = !autoOn; api.setAuto(autoOn); autoBtn.classList.toggle('on', autoOn); }
    else if (d.a === 'anim') {
      var n = api.clips.length;
      var next = api.animIdx < 0 ? 0 : (api.animIdx + 1 >= n ? -1 : api.animIdx + 1);
      api.playAnim(next);
      b.classList.toggle('on', next >= 0);
      b.textContent = next < 0 ? 'Animación' : (n > 1 ? api.clips[next] : 'Animación');
    }
    else if (d.v != null) { api.goView(+d.v); autoOn = false; autoBtn.classList.remove('on'); }
    else if (d.z) api.zoom(+d.z);
    else if (d.c != null && b.classList.contains('sw')) {
      api.setPaint(d.c === '' ? null : d.c);
      root.querySelectorAll('.sw').forEach(function (s) { s.classList.remove('active'); });
      b.classList.add('active');
      var ci = root.querySelector('.col'); if (ci) ci.value = d.c === '' ? '#bdb4ad' : d.c;
    }
  };
  var ci = root.querySelector('.col');
  if (ci) ci.oninput = function (e) { api.setPaint(e.target.value); root.querySelectorAll('.sw').forEach(function (s) { s.classList.remove('active'); }); };
  var act = root.querySelector('[data-a="anim"]');
  if (act && api.animIdx >= 0) act.classList.add('on');
  window.onkeydown = function (e) {
    var i = parseInt(e.key, 10);
    if (i >= 1 && i <= parts.length) api.toggle(parts[i - 1].id);
    if (e.key === ' ' && parts.length) { e.preventDefault(); api.toggleAll(); }
  };
}
`;
}

export async function exportStandaloneHtml(options: ExportHtmlOptions): Promise<ExportHtmlResult> {
  const cleanConfig: ViewerConfig = JSON.parse(JSON.stringify(options.config));
  cleanConfig.parts = cleanConfig.parts.filter((part) => part.meshes.length > 0);

  let inlineScripts = '';
  let inlined = false;

  if (options.inlineRuntime) {
    options.onStatus?.('Descargando Three.js para incrustar…');
    try {
      const [threeSource, loaderSource] = await Promise.all([
        fetchFirstText(THREE_CDN_URLS),
        fetchFirstText(GLTF_LOADER_CDN_URLS),
      ]);
      inlineScripts = `<script>${escapeScriptClose(threeSource)}</script><script>${escapeScriptClose(loaderSource)}</script>`;
      inlined = true;
    } catch {
      options.onStatus?.('Sin inline: usando respaldo CDN…');
    }
  }

  const base64Glb = arrayBufferToBase64(options.buffer);
  const configJson = JSON.stringify(cleanConfig).replace(/</g, '\\u003c');
  const safeBaseName = options.fileName.replace(/[^\w\- ]+/g, '').trim() || 'modelo';
  const downloadName = `${safeBaseName}_3D.html`;

  const bootScript = `
(async function () {
  var app = document.getElementById('app');
  var root = document.createElement('div');
  root.className = 'vw';
  app.appendChild(root);
  var msg = document.createElement('div');
  msg.className = 'vmsg';
  msg.textContent = 'Cargando modelo 3D…';
  root.appendChild(msg);
  try {
    if (!window.THREE) await loadSeq(${JSON.stringify(THREE_CDN_URLS)});
    if (!THREE.GLTFLoader) await loadSeq(${JSON.stringify(GLTF_LOADER_CDN_URLS)});
    var cfg = JSON.parse(document.getElementById('cfg').textContent);
    var bin = atob(document.getElementById('glb').textContent.trim());
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    var v = makeViewer(root);
    await v.load(u8.buffer);
    v.applyConfig(cfg);
    buildUI(v, cfg, root);
    msg.remove();
  } catch (e) {
    console.error(e);
    msg.textContent = 'Error: ' + (e && e.message ? e.message : e);
  }
})();
`;

  const html = [
    '<!DOCTYPE html>',
    '<html lang="es">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
    `<title>${escapeHtml(cleanConfig.title || safeBaseName)}</title>`,
    `<style>${viewerCss}\nhtml,body{margin:0;height:100%;overflow:hidden}#app{position:fixed;inset:0}</style>`,
    '</head>',
    '<body>',
    '<div id="app"></div>',
    `<script id="glb" type="text/plain">${base64Glb}</script>`,
    `<script id="cfg" type="application/json">${configJson}</script>`,
    inlineScripts,
    `<script>${buildStandaloneRuntimeScript()}\n${bootScript}</script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);

  return {
    blob,
    downloadName,
    inlined,
    sizeMB: blob.size / 1_048_576,
  };
}