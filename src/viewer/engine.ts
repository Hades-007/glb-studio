import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PartConfig, ViewerApi, ViewerConfig } from './types';

export interface LoadedModelInfo {
  count: number;
  keys: string[];
  names: string[];
  materials: string[];
  clips: string[];
  dims: THREE.Vector3;
}

export interface SourceMeshItem {
  mesh: THREE.Mesh;
  key: string;
  m: THREE.Matrix4;
  box: THREE.Box3;
}

export interface SourceGeometryData {
  list: SourceMeshItem[];
  box: THREE.Box3;
  sc: number;
}

export interface ViewerEngine extends ViewerApi {
  dims: THREE.Vector3;
  keys: string[];
  names: string[];
  matNames: string[];
  sc: number;
  onPick: ((meshIdx: number) => void) | null;
  load: (buffer: ArrayBuffer) => Promise<LoadedModelInfo>;
  applyConfig: (cfg: ViewerConfig) => void;
  setOpenNow: (id: string, value: number) => void;
  highlight: (idxs: number[]) => void;
  getSource: () => SourceGeometryData;
  dispose: () => void;
}

interface PivotEntry {
  g: THREE.Group;
  ax: THREE.Vector3;
  ang: number;
  t: number;
  s: number;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.geometry?.dispose();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!mat) continue;
      for (const val of Object.values(mat)) {
        if (val instanceof THREE.Texture) val.dispose();
      }
      mat.dispose();
    }
  });
}

export function createViewerEngine(host: HTMLElement): ViewerEngine {
  const PI = Math.PI;
  const loader = new GLTFLoader();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const cv = renderer.domElement;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 200);

  // Entorno de estudio procedural (softboxes)
  const envScene = new THREE.Scene();
  envScene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x6b7482, side: THREE.BackSide })
    )
  );
  const softboxes: ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number]> = [
    [0, 36, 0, 44, 2, 16, 5.2, 5.2, 5.3],
    [0, 26, 22, 36, 2, 8, 4.0, 3.9, 3.8],
    [0, 26, -22, 36, 2, 8, 3.4, 3.7, 4.2],
    [36, 12, 0, 2, 18, 36, 3.2, 3.1, 3.0],
    [-36, 12, 0, 2, 18, 36, 2.8, 3.0, 3.4],
  ];
  for (const [x, y, z, w, h, d, r, g, b] of softboxes) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(r, g, b) })
    );
    m.position.set(x, y, z);
    envScene.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;

  const hemi = new THREE.HemisphereLight(0xf2f6ff, 0x6e7480, 0.55);
  const sun = new THREE.DirectionalLight(0xfff6ea, 1.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.03;
  const rim = new THREE.DirectionalLight(0xd4e4fa, 0.6);
  scene.add(hemi, sun, rim);

  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ opacity: 0.3 })
  );
  shadowFloor.rotation.x = -PI / 2;
  shadowFloor.receiveShadow = true;

  const aoC = document.createElement('canvas');
  aoC.width = aoC.height = 128;
  const aoX = aoC.getContext('2d');
  if (aoX) {
    const aoG = aoX.createRadialGradient(64, 64, 6, 64, 64, 64);
    aoG.addColorStop(0, 'rgba(0,0,0,0.62)');
    aoG.addColorStop(1, 'rgba(0,0,0,0)');
    aoX.fillStyle = aoG;
    aoX.fillRect(0, 0, 128, 128);
  }
  const aoTex = new THREE.CanvasTexture(aoC);
  const aoBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false })
  );
  aoBlob.rotation.x = -PI / 2;
  aoBlob.position.y = 0.004;

  const darkFloor = new THREE.Mesh(
    new THREE.CircleGeometry(1, 72),
    new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.45, roughness: 0.38 })
  );
  darkFloor.rotation.x = -PI / 2;
  darkFloor.position.y = -0.002;
  darkFloor.receiveShadow = true;
  darkFloor.visible = false;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.97, 1, 96),
    new THREE.MeshBasicMaterial({ color: 0xe0b04a, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  ring.rotation.x = -PI / 2;
  ring.position.y = 0.003;
  ring.visible = false;

  scene.add(shadowFloor, aoBlob, darkFloor, ring);

  const holder = new THREE.Group();
  scene.add(holder);

  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xe0b04a,
    emissive: 0xe0b04a,
    emissiveIntensity: 0.55,
    transparent: true,
    opacity: 0.85,
  });

  let model: THREE.Object3D | null = null;
  let meshes: THREE.Mesh[] = [];
  let mixer: THREE.AnimationMixer | null = null;
  let actions: THREE.AnimationAction[] = [];
  let pivots: Record<string, PivotEntry> = {};
  const openT: Record<string, number> = {};
  let hl: THREE.Mesh[] = [];
  const paintOrig = new Map<THREE.Material, THREE.Color>();
  let paintMats: THREE.MeshStandardMaterial[] = [];

  const clock = new THREE.Clock();
  let az = 0.8;
  let el = 0.2;
  let rad = 6.6;
  let L = 4.6;
  let auto = false;
  let dark = false;
  let dn: [number, number] | null = null;
  let mv = 0;
  let tw: [number, number, number] | null = null;
  let multi = false;
  let pd = 0;
  let lastHover = 0;

  const tgt = new THREE.Vector3(0, 0.55, 0);
  let V: Array<[number, number, number]> = [
    [0.8, 0.2, 6.6],
    [PI / 2, 0.08, 7.4],
    [-PI / 2, 0.1, 7.4],
    [0, 0.04, 7.8],
    [PI / 2, 1.5, 8.5],
  ];

  const ray = new THREE.Raycaster();
  const ptrs = new Map<number, [number, number]>();

  const api: ViewerEngine = {
    dims: new THREE.Vector3(1, 1, 1),
    keys: [],
    names: [],
    matNames: [],
    clips: [],
    animIdx: -1,
    sc: 1,
    onPick: null,
    onChange: null,

    async load(buffer: ArrayBuffer): Promise<LoadedModelInfo> {
      const gltf = await loader.parseAsync(buffer, '');
      resetParts();
      api.highlight([]);
      if (model) {
        holder.remove(model);
        disposeObject(model);
      }

      model = gltf.scene;
      const b0 = new THREE.Box3().setFromObject(model);
      const s0 = b0.getSize(new THREE.Vector3());
      const sc = 4.6 / (Math.max(s0.x, s0.y, s0.z) || 1);
      api.sc = sc;

      model.scale.setScalar(sc);
      model.updateMatrixWorld(true);

      const b = new THREE.Box3().setFromObject(model);
      const c = b.getCenter(new THREE.Vector3());
      model.position.set(-c.x, -b.min.y, -c.z);
      holder.add(model);
      holder.updateMatrixWorld(true);

      api.dims = b.getSize(new THREE.Vector3());
      L = Math.max(api.dims.x, api.dims.y, api.dims.z) || 1;

      meshes = [];
      api.keys = [];
      api.names = [];
      const mats = new Set<THREE.Material>();

      model.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const i = meshes.length;
        meshes.push(o);
        o.userData.idx = i;
        o.userData.op = o.parent;
        o.userData.ol = o.matrix.clone();
        o.castShadow = o.receiveShadow = true;

        const ch: string[] = [];
        for (let p: THREE.Object3D | null = o; p && p !== model; p = p.parent) {
          if (p.name) ch.unshift(p.name);
        }
        api.keys.push(ch.join('/'));
        api.names.push(o.name || o.parent?.name || `malla_${i}`);

        const arr = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of arr) if (m) mats.add(m);
      });

      let mi = 0;
      mats.forEach((m) => {
        if (!m.name) m.name = `material_${mi}`;
        mi++;
        const std = m as THREE.MeshStandardMaterial;
        for (const k of ['map', 'normalMap', 'emissiveMap', 'aoMap', 'roughnessMap', 'metalnessMap'] as const) {
          const tex = std[k];
          if (tex) tex.anisotropy = maxAniso;
        }
        if (m.transparent) m.depthWrite = false;
        m.needsUpdate = true;
      });

      for (const o of meshes) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        if (arr.some((m) => m?.transparent)) {
          o.castShadow = false;
          o.renderOrder = 2;
        }
      }
      api.matNames = Array.from(mats).map((m) => m.name);

      mixer = null;
      actions = [];
      api.clips = [];
      if (gltf.animations?.length) {
        mixer = new THREE.AnimationMixer(model);
        actions = gltf.animations.map((clip) => mixer!.clipAction(clip));
        api.clips = gltf.animations.map((clip, i) => clip.name || `Animación ${i + 1}`);
      }
      api.animIdx = -1;

      tgt.set(0, api.dims.y * 0.46, 0);
      V = [
        [0.8, 0.2, L * 1.43],
        [PI / 2, 0.08, L * 1.6],
        [-PI / 2, 0.1, L * 1.6],
        [0, 0.04, L * 1.7],
        [PI / 2, 1.5, L * 1.85],
      ];
      az = V[0][0];
      el = V[0][1];
      rad = V[0][2];
      tw = null;

      sun.position.set(L * 1.05, L * 1.8, L * 1.15);
      const sc2 = sun.shadow.camera;
      sc2.left = -L * 0.9;
      sc2.right = L * 0.9;
      sc2.top = L * 0.9;
      sc2.bottom = -L * 0.9;
      sc2.near = 0.5;
      sc2.far = L * 6;
      sc2.updateProjectionMatrix();

      rim.position.set(-L * 1.1, L * 0.9, -L * 1.0);
      aoBlob.scale.set(api.dims.x * 1.45, api.dims.z * 1.25, 1);
      darkFloor.scale.setScalar(L * 3.2);
      ring.scale.setScalar(L * 0.74);

      return {
        count: meshes.length,
        keys: api.keys,
        names: api.names,
        materials: api.matNames,
        clips: api.clips,
        dims: api.dims.clone(),
      };
    },

    getSource(): SourceGeometryData {
      for (const id of Object.keys(pivots)) pivots[id].g.quaternion.identity();
      holder.updateMatrixWorld(true);
      const box = new THREE.Box3();
      const list: SourceMeshItem[] = meshes.map((m, i) => {
        const b = new THREE.Box3().setFromObject(m);
        if (!b.isEmpty()) box.union(b);
        return { mesh: m, key: api.keys[i], m: m.matrixWorld.clone(), box: b };
      });
      return { list, box, sc: api.sc };
    },

    applyConfig(cfg: ViewerConfig): void {
      if (!model) return;
      resetParts();

      for (const p of cfg.parts ?? []) {
        const list = p.meshes.map((idx) => meshes[idx]).filter((m): m is THREE.Mesh => Boolean(m));
        if (!list.length) continue;

        const bx = new THREE.Box3();
        for (const m of list) bx.expandByObject(m);

        const pickCoord = (k: PartConfig['hx'], axis: 'x' | 'y' | 'z') =>
          k === 'min' ? bx.min[axis] : k === 'max' ? bx.max[axis] : (bx.min[axis] + bx.max[axis]) / 2;

        const g = new THREE.Group();
        g.position.set(pickCoord(p.hx, 'x'), pickCoord(p.hy, 'y'), pickCoord(p.hz, 'z'));
        g.userData.part = p.id;
        holder.add(g);
        holder.updateMatrixWorld(true);
        for (const m of list) g.attach(m);

        const ax =
          p.axis === 'x'
            ? new THREE.Vector3(1, 0, 0)
            : p.axis === 'y'
              ? new THREE.Vector3(0, 1, 0)
              : new THREE.Vector3(0, 0, 1);

        if (p.axis === 'z' && p.tilt) {
          const t = (p.tilt * PI) / 180;
          ax.set(0, -Math.sin(t), Math.cos(t));
        }

        pivots[p.id] = {
          g,
          ax,
          ang: (p.angle * PI) / 180,
          t: openT[p.id] || 0,
          s: openT[p.id] || 0,
        };
      }

      paintOrig.forEach((col, mat) => {
        if ('color' in mat && mat.color instanceof THREE.Color) mat.color.copy(col);
      });
      paintOrig.clear();
      paintMats = [];

      const paintSet = new Set(cfg.paint?.materials ?? []);
      for (const o of meshes) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of arr) {
          if (!m || !paintSet.has(m.name) || paintOrig.has(m)) continue;
          const std = m as THREE.MeshStandardMaterial;
          if (std.color) {
            paintOrig.set(m, std.color.clone());
            paintMats.push(std);
          }
        }
      }

      api.setDark(cfg.theme === 'dark');
      auto = Boolean(cfg.auto);
      if (cfg.animAutoplay !== false && api.clips.length && api.animIdx < 0) api.playAnim(0);
    },

    hasPart: (id) => Boolean(pivots[id]),
    isOpen: (id) => Boolean(openT[id]),
    anyOpen: () => Object.keys(pivots).some((id) => Boolean(openT[id])),
    toggle(id) {
      if (!pivots[id]) return;
      openT[id] = openT[id] ? 0 : 1;
      pivots[id].t = openT[id];
      api.onChange?.();
    },
    toggleAll() {
      const next = api.anyOpen() ? 0 : 1;
      for (const id of Object.keys(pivots)) {
        openT[id] = next;
        pivots[id].t = next;
      }
      api.onChange?.();
    },
    setOpenNow(id, value) {
      if (pivots[id]) {
        openT[id] = value;
        pivots[id].t = pivots[id].s = value;
      }
    },

    setPaint(hex) {
      for (const m of paintMats) {
        if (hex == null) {
          const orig = paintOrig.get(m);
          if (orig) m.color.copy(orig);
        } else {
          m.color.set(hex);
        }
      }
    },

    setDark(d) {
      dark = d;
      host.classList.toggle('dark', d);
      shadowFloor.visible = aoBlob.visible = !d;
      darkFloor.visible = ring.visible = d;
    },
    isDark: () => dark,
    setAuto: (a) => {
      auto = a;
    },
    goView: (i) => {
      if (V[i]) {
        tw = V[i];
        auto = false;
      }
    },
    zoom: (f) => {
      rad = Math.min(L * 3, Math.max(L * 0.3, rad * f));
    },
    playAnim(i) {
      for (const act of actions) act.stop();
      api.animIdx = i;
      if (i >= 0 && actions[i]) actions[i].reset().play();
    },

    highlight(idxs) {
      for (const m of hl) {
        if (m.userData.hm) {
          m.material = m.userData.hm;
          m.userData.hm = null;
        }
      }
      hl = [];
      for (const i of idxs) {
        const m = meshes[i];
        if (!m || m.userData.hm) continue;
        m.userData.hm = m.material;
        m.material = hlMat;
        hl.push(m);
      }
    },

    dispose() {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      cv.removeEventListener('wheel', onWheel);
      if (model) {
        holder.remove(model);
        disposeObject(model);
      }
      hlMat.dispose();
      aoTex.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      cv.remove();
    },
  };

  function resetParts(): void {
    for (const id of Object.keys(pivots)) {
      const g = pivots[id].g;
      for (const m of g.children.slice()) {
        const op = m.userData.op as THREE.Object3D | undefined;
        const ol = m.userData.ol as THREE.Matrix4 | undefined;
        if (op) op.add(m);
        if (ol) {
          m.matrix.copy(ol);
          m.matrix.decompose(m.position, m.quaternion, m.scale);
        }
      }
      holder.remove(g);
    }
    pivots = {};
    model?.updateMatrixWorld(true);
  }

  function pick(cx: number, cy: number, forSelect: boolean): { idx: number; part: string | null } | null {
    const r = cv.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1),
      cam
    );
    const hits = ray.intersectObjects(holder.children, true);
    for (let k = 0; k < hits.length; k++) {
      const o = hits[k].object as THREE.Mesh;
      const matArr = Array.isArray(o.userData.hm ?? o.material)
        ? (o.userData.hm ?? o.material)
        : [o.userData.hm ?? o.material];
      const tr = matArr.some((m: THREE.Material) => m?.transparent && m !== hlMat);
      if (forSelect) {
        if (tr && k < hits.length - 1) continue;
        return { idx: Number(o.userData.idx ?? -1), part: null };
      }
      for (let p: THREE.Object3D | null = o; p && p !== holder; p = p.parent) {
        if (p.userData?.part) return { idx: Number(o.userData.idx ?? -1), part: String(p.userData.part) };
      }
    }
    return null;
  }

  const pdist = () => {
    const a = Array.from(ptrs.values());
    return Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]);
  };

  cv.onpointerdown = (e) => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    cv.setPointerCapture(e.pointerId);
    if (ptrs.size === 1) {
      dn = [e.clientX, e.clientY];
      mv = 0;
      tw = null;
      multi = false;
    } else {
      multi = true;
      dn = null;
      pd = pdist();
    }
  };

  cv.onpointermove = (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size >= 2) {
      const d = pdist();
      if (pd > 0 && d > 0) api.zoom(pd / d);
      pd = d;
      return;
    }
    if (!dn) {
      const now = performance.now();
      if (e.pointerType === 'mouse' && now - lastHover > 90) {
        lastHover = now;
        cv.style.cursor = api.onPick ? 'crosshair' : pick(e.clientX, e.clientY, false) ? 'pointer' : 'grab';
      }
      return;
    }
    const dx = e.clientX - dn[0];
    const dy = e.clientY - dn[1];
    mv += Math.abs(dx) + Math.abs(dy);
    if (mv > 5) {
      az -= dx * 0.006;
      el = Math.min(1.5, Math.max(0.02, el + dy * 0.005));
    }
    dn = [e.clientX, e.clientY];
  };

  cv.onpointerup = cv.onpointercancel = (e) => {
    ptrs.delete(e.pointerId);
    const was = dn;
    dn = null;
    if (ptrs.size > 0) return;
    if (multi || !was || mv > 5 || e.type === 'pointercancel') return;
    if (api.onPick) {
      const h = pick(e.clientX, e.clientY, true);
      if (h && h.idx >= 0) api.onPick(h.idx);
      return;
    }
    const h = pick(e.clientX, e.clientY, false);
    if (h?.part) api.toggle(h.part);
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    api.zoom(1 + e.deltaY * 0.001);
  };
  cv.addEventListener('wheel', onWheel, { passive: false });

  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (resizeObserver) resizeObserver.observe(host);
  else window.addEventListener('resize', resize);
  resize();

  const wr = (a: number) => (((a + PI) % (2 * PI)) + 2 * PI) % (2 * PI) - PI;
  const ease = (t: number) => t * t * (3 - 2 * t);

  let rafId = 0;
  const loop = () => {
    rafId = requestAnimationFrame(loop);
    const dt = clock.getDelta();
    mixer?.update(dt);

    for (const id of Object.keys(pivots)) {
      const p = pivots[id];
      p.s += (p.t - p.s) * 0.07;
      p.g.quaternion.setFromAxisAngle(p.ax, ease(Math.min(1, Math.max(0, p.s))) * p.ang);
    }

    if (tw) {
      az += wr(tw[0] - az) * 0.08;
      el += (tw[1] - el) * 0.08;
      rad += (tw[2] - rad) * 0.08;
    } else if (auto && !dn) {
      az += 0.003;
    }

    cam.position
      .set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az))
      .multiplyScalar(rad)
      .add(tgt);
    cam.lookAt(tgt);
    renderer.render(scene, cam);
  };
  loop();

  return api;
}