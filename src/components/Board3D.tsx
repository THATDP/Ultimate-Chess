"use client";
import { memo, useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { resolveBoardTheme, resolvePieceSet, SCENARIO_MAP } from "@/lib/themes";
import type { BoardProps } from "./Board2D";

export type CamView = "auto" | "top" | "side" | "white" | "black";
type Props = Omit<BoardProps, "onDrop" | "movableColor" | "arrows" | "marks" | "checkSq"> & { view: CamView; checkSq?: string | null };

const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28);
const PROFILES: Record<string, [number, number][]> = {
  p: [[0, 0], [0.32, 0], [0.32, 0.07], [0.2, 0.14], [0.13, 0.32], [0.19, 0.36], [0.11, 0.42], [0, 0.42]],
  r: [[0, 0], [0.34, 0], [0.34, 0.08], [0.24, 0.17], [0.21, 0.55], [0.3, 0.6], [0.3, 0.8], [0.2, 0.8], [0.2, 0.72], [0, 0.72]],
  b: [[0, 0], [0.33, 0], [0.33, 0.08], [0.2, 0.16], [0.12, 0.42], [0.2, 0.5], [0.16, 0.66], [0.06, 0.78], [0, 0.78]],
  q: [[0, 0], [0.36, 0], [0.36, 0.08], [0.22, 0.17], [0.14, 0.5], [0.24, 0.66], [0.3, 0.84], [0.18, 0.88], [0.1, 0.96], [0, 0.98]],
  k: [[0, 0], [0.37, 0], [0.37, 0.08], [0.23, 0.18], [0.15, 0.55], [0.27, 0.7], [0.24, 0.88], [0, 0.9]],
};
const knightShape = () => {
  const s = new THREE.Shape();
  s.moveTo(-0.22, 0); s.lineTo(0.24, 0); s.lineTo(0.2, 0.3); s.lineTo(0.3, 0.5); s.lineTo(0.26, 0.64); s.lineTo(0.02, 0.76); s.lineTo(-0.04, 0.9); s.lineTo(-0.12, 0.76); s.lineTo(-0.26, 0.45); s.closePath();
  const geometry = new THREE.ExtrudeGeometry(s, { depth: 0.24, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 });
  geometry.center();
  geometry.computeVertexNormals();
  return geometry;
};
const geoCache = new Map<string, THREE.BufferGeometry>();
const G = (k: string, f: () => THREE.BufferGeometry) => {
  let g = geoCache.get(k);
  if (!g) geoCache.set(k, (g = f()));
  return g;
};

function matFor(mat: string, c: "w" | "b"): THREE.Material {
  const w = c === "w";
  switch (mat) {
    case "wood": return new THREE.MeshStandardMaterial({ color: w ? "#e3bd7e" : "#6a3d1c", roughness: 0.55, metalness: 0.05 });
    case "marble": return new THREE.MeshStandardMaterial({ color: w ? "#f5f5f7" : "#1d1f27", roughness: 0.18, metalness: 0.15 });
    case "crystal": return new THREE.MeshPhysicalMaterial({ color: w ? "#9eeeff" : "#b79bff", roughness: 0.05, metalness: 0.1, transmission: 0.55, thickness: 0.5, transparent: true, opacity: 0.85, emissive: w ? "#0a4a5a" : "#2a1160", emissiveIntensity: 0.35 });
    case "metal": return new THREE.MeshStandardMaterial({ color: w ? "#d7dbe3" : "#2c313c", roughness: 0.25, metalness: 0.92 });
    case "ghost": return new THREE.MeshStandardMaterial({ color: w ? "#e6f6ff" : "#6a3fc0", transparent: true, opacity: 0.62, emissive: w ? "#8fd3ff" : "#5b21b6", emissiveIntensity: 0.6, roughness: 0.3 });
    case "fire": return new THREE.MeshStandardMaterial({ color: w ? "#bfe8ff" : "#ff7a1f", emissive: w ? "#2a8ad8" : "#c23a05", emissiveIntensity: 0.5, roughness: 0.4 });
    case "robot": return new THREE.MeshStandardMaterial({ color: w ? "#7fe7e0" : "#e062c8", emissive: w ? "#0e7f86" : "#7a1a6e", emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.7 });
    case "gold": return new THREE.MeshStandardMaterial({ color: w ? "#f3d27a" : "#4b2d73", roughness: 0.3, metalness: 0.7 });
    default: return new THREE.MeshStandardMaterial({ color: w ? "#f1e8d6" : "#363030", roughness: 0.45, metalness: 0.1 });
  }
}

function buildPiece(t: string, c: "w" | "b", mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, y = 0, x = 0, z = 0, s = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const knight = (y: number, s: number) => {
    const m = add(G("n", knightShape), y, 0, 0, s);
    m.position.y = y + 0.4 * s;
    m.rotation.y = c === "w" ? -Math.PI / 2 : Math.PI / 2;
  };
  const base = (k: string) => add(G(k, () => lathe(PROFILES[k])));
  switch (t) {
    case "p": base("p"); add(G("sp", () => new THREE.SphereGeometry(0.15, 20, 16)), 0.5); break;
    case "r": base("r"); break;
    case "b": base("b"); add(G("sb", () => new THREE.SphereGeometry(0.07, 12, 10)), 0.84); break;
    case "q": base("q"); add(G("sq", () => new THREE.SphereGeometry(0.09, 14, 12)), 1.04); break;
    case "k":
      base("k");
      add(G("kv", () => new THREE.BoxGeometry(0.08, 0.3, 0.08)), 1.04);
      add(G("kh", () => new THREE.BoxGeometry(0.22, 0.08, 0.08)), 1.08);
      break;
    case "n": add(G("nb", () => lathe([[0, 0], [0.33, 0], [0.33, 0.08], [0.22, 0.16], [0, 0.18]]))); knight(0.16, 0.75); break;
    case "a": base("b"); knight(0.78, 0.42); break;
    case "c": base("r"); knight(0.72, 0.42); break;
    default: base("p");
  }
  return g;
}

interface Entry { t: string; c: "w" | "b"; obj: THREE.Group }

function Board3D(props: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const st = useRef<{ sync: (p: Props) => void; view: (v: CamView, o: "w" | "b") => void } | null>(null);
  const propsRef = useRef(props);
  const { width: W, height: H, settings } = props;
  const scenario = SCENARIO_MAP[settings.scenario] || SCENARIO_MAP.minimalista;
  const theme = resolveBoardTheme(settings.boardTheme, settings.customThemes);
  const set = resolvePieceSet(settings.pieceSet, settings.customPieceSets);

  useEffect(() => { propsRef.current = props; }, [props]);
  useEffect(() => {
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.borderRadius = "14px";
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(scenario.sky);
    scene.fog = new THREE.Fog(scenario.sky, 18, 48);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.minDistance = 4;
    controls.maxDistance = 30;
    const span = Math.max(W, H);

    scene.add(new THREE.HemisphereLight("#ffffff", scenario.floor, 0.7));
    const dir = new THREE.DirectionalLight("#ffffff", 1.1);
    dir.position.set(span * 0.6, span * 1.4, span * 0.5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    const sc = dir.shadow.camera;
    sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = span * 4;
    scene.add(dir);
    const pl = new THREE.PointLight(scenario.glow || scenario.light, 18, span * 3);
    pl.position.set(-span * 0.5, 3, -span * 0.4);
    scene.add(pl);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(span * 4, 48), new THREE.MeshStandardMaterial({ color: scenario.floor, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.4;
    floor.receiveShadow = true;
    scene.add(floor);
    if (scenario.glow) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(span * 0.85, 0.05, 8, 80), new THREE.MeshBasicMaterial({ color: scenario.glow }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.38;
      scene.add(ring);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(W + 0.9, 0.4, H + 0.9), new THREE.MeshStandardMaterial({ color: theme.frame, roughness: 0.6 }));
    frame.position.y = -0.2;
    frame.receiveShadow = true;
    scene.add(frame);

    const px = (f: number) => f - (W - 1) / 2;
    const pz = (r: number) => (H - 1) / 2 - r;
    const sqPos = (sq: string) => ({ f: sq.charCodeAt(0) - 97, r: parseInt(sq.slice(1), 10) - 1 });
    const tiles = new Map<string, THREE.Mesh>();
    const tileGroup = new THREE.Group();
    scene.add(tileGroup);
    const blocked = new Set(propsRef.current.blocked || []);
    const hazards = new Set(propsRef.current.hazards || []);
    for (let f = 0; f < W; f++)
      for (let r = 0; r < H; r++) {
        const sq = String.fromCharCode(97 + f) + (r + 1);
        const light = (f + r) % 2 === 1;
        const haz = hazards.has(sq);
        const mat = new THREE.MeshStandardMaterial({ color: haz ? "#d6330b" : light ? theme.light : theme.dark, roughness: 0.55, emissive: haz ? "#ff5a1f" : "#000000", emissiveIntensity: haz ? 0.7 : 0 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 1), mat);
        m.position.set(px(f), -0.06, pz(r));
        m.receiveShadow = true;
        m.userData.sq = sq;
        m.userData.base = new THREE.Color(mat.color);
        tileGroup.add(m);
        tiles.set(sq, m);
        if (blocked.has(sq)) {
          const wall = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.9, 0.92), new THREE.MeshStandardMaterial({ color: "#59606e", roughness: 0.9 }));
          wall.position.set(px(f), 0.4, pz(r));
          wall.castShadow = true;
          wall.userData.sq = sq;
          tileGroup.add(wall);
        }
      }

    const pieceGroup = new THREE.Group();
    scene.add(pieceGroup);
    const markers = new THREE.Group();
    scene.add(markers);
    const mats = { w: matFor(set.mat, "w"), b: matFor(set.mat, "b") };
    let entries = new Map<string, Entry>();
    const tweens: { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t0: number; dur: number; hop: boolean; fade?: boolean; done?: () => void }[] = [];
    let raf = 0;
    let renderFrame: (now: number) => void = () => {};
    const invalidate = () => {
      if (!raf) raf = requestAnimationFrame(renderFrame);
    };

    const place = (o: THREE.Object3D, sq: string) => {
      const { f, r } = sqPos(sq);
      o.position.set(px(f), 0, pz(r));
    };

    const sync = (p: Props) => {
      // Complete interrupted tweens before reconciling a new position. Otherwise a rapid
      // move/undo can leave two animations fighting over the same piece transform.
      for (const tween of tweens) {
        if (tween.done) tween.done();
        else if (tween.fade) tween.obj.scale.setScalar(tween.to.x);
        else tween.obj.position.copy(tween.to);
      }
      tweens.length = 0;
      const dur = p.settings.animations ? p.settings.animMs * 1.6 : 0;
      const next = new Map(p.pieces.map((x) => [x.sq, x]));
      const kept = new Map<string, Entry>();
      const leftoverOld: [string, Entry][] = [];
      entries.forEach((e, sq) => {
        const n = next.get(sq);
        if (n && n.t === e.t && n.c === e.c) kept.set(sq, e);
        else leftoverOld.push([sq, e]);
      });
      const leftoverNew = p.pieces.filter((x) => !kept.has(x.sq));
      const used = new Set<Entry>();
      for (const n of leftoverNew.sort((a, b) => (p.lastMove && a.sq === p.lastMove[1] ? -1 : 0) - (p.lastMove && b.sq === p.lastMove[1] ? -1 : 0))) {
        const cand = leftoverOld.find(([sq, e]) => !used.has(e) && e.t === n.t && e.c === n.c && (p.lastMove ? true : true) && (!p.lastMove || sq === p.lastMove[0] || sq !== p.lastMove[1]));
        if (cand) {
          used.add(cand[1]);
          const from = cand[1].obj.position.clone();
          place(cand[1].obj, n.sq);
          const to = cand[1].obj.position.clone();
          if (dur) {
            cand[1].obj.position.copy(from);
            tweens.push({ obj: cand[1].obj, from, to, t0: performance.now(), dur, hop: n.t === "n" });
          }
          kept.set(n.sq, cand[1]);
        } else {
          const obj = buildPiece(n.t, n.c, mats[n.c]);
          place(obj, n.sq);
          if (n.c === "b" && n.t === "n") obj.rotation.y = 0;
          pieceGroup.add(obj);
          if (dur) {
            obj.scale.setScalar(0.01);
            tweens.push({ obj, from: new THREE.Vector3(0.01, 0, 0), to: new THREE.Vector3(1, 0, 0), t0: performance.now(), dur, hop: false, fade: true });
          }
          kept.set(n.sq, { t: n.t, c: n.c, obj });
        }
      }
      leftoverOld.forEach(([, e]) => {
        if (used.has(e)) return;
        if (dur) tweens.push({ obj: e.obj, from: new THREE.Vector3(1, 0, 0), to: new THREE.Vector3(0.01, 0, 0), t0: performance.now(), dur, hop: false, fade: true, done: () => pieceGroup.remove(e.obj) });
        else pieceGroup.remove(e.obj);
      });
      entries = kept;
      // Marcadores antigos precisam liberar GPU resources antes de serem removidos.
      for (const child of [...markers.children]) {
        child.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
          else mesh.material.dispose();
        });
      }
      markers.clear();
      tiles.forEach((m, sq) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        const isLast = p.settings.highlights && p.lastMove && (p.lastMove[0] === sq || p.lastMove[1] === sq);
        if (!hazards.has(sq)) {
          mat.color.copy(m.userData.base as THREE.Color);
          if (isLast) mat.color.lerp(new THREE.Color("#facc15"), 0.45);
          if (p.checkSq === sq) mat.color.lerp(new THREE.Color("#ef4444"), 0.7);
          if (p.selected === sq) mat.color.lerp(new THREE.Color("#fde047"), 0.7);
        }
      });
      Object.entries(p.targets || {}).forEach(([sq, kind]) => {
        const { f, r } = sqPos(sq);
        const mk = new THREE.Mesh(kind === "capture" || next.has(sq) ? new THREE.TorusGeometry(0.4, 0.05, 8, 28) : new THREE.CylinderGeometry(0.14, 0.14, 0.04, 20), new THREE.MeshBasicMaterial({ color: kind === "capture" || next.has(sq) ? "#ef4444" : "#22c55e", transparent: true, opacity: 0.85 }));
        if (kind === "capture" || next.has(sq)) mk.rotation.x = Math.PI / 2;
        mk.position.set(px(f), 0.05, pz(r));
        markers.add(mk);
      });
      invalidate();
    };

    const view = (v: CamView, o: "w" | "b") => {
      const d = span * 1.15;
      const side = o === "w" ? 1 : -1;
      let pos = new THREE.Vector3(0, d * 0.95, d * 0.85 * side);
      if (v === "top") pos = new THREE.Vector3(0.001, d * 1.5, 0.001 * side);
      if (v === "side") pos = new THREE.Vector3(d * 1.1, d * 0.45, 0);
      if (v === "white") pos = new THREE.Vector3(0, d * 0.7, d * 1.05);
      if (v === "black") pos = new THREE.Vector3(0, d * 0.7, -d * 1.05);
      camera.position.copy(pos);
      controls.target.set(0, 0, 0);
      controls.update();
      invalidate();
    };
    st.current = { sync, view };

    // interação
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ptr.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hits = ray.intersectObjects([...tileGroup.children, ...pieceGroup.children], true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o) {
          if (o.userData.sq) return propsRef.current.onSquare?.(o.userData.sq);
          if (o.parent === pieceGroup) {
            const x = Math.round(o.position.x + (W - 1) / 2);
            const z = Math.round((H - 1) / 2 - o.position.z);
            return propsRef.current.onSquare?.(String.fromCharCode(97 + x) + (z + 1));
          }
          o = o.parent;
        }
      }
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const resize = () => {
      const w = el.clientWidth;
      const h = Math.max(260, Math.min(el.clientWidth * 0.86, window.innerHeight * 0.8));
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    };
    renderFrame = (now: number) => {
      raf = 0;
      let hasTweens = false;
      for (let i = tweens.length - 1; i >= 0; i--) {
        const tw = tweens[i];
        const k = Math.min(1, (now - tw.t0) / tw.dur);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        if (tw.fade) tw.obj.scale.setScalar(Math.max(0.01, tw.from.x + (tw.to.x - tw.from.x) * e));
        else {
          tw.obj.position.lerpVectors(tw.from, tw.to, e);
          if (tw.hop) tw.obj.position.y = Math.sin(k * Math.PI) * 0.7;
        }
        if (k >= 1) {
          if (tw.fade) tw.obj.scale.setScalar(tw.to.x);
          tweens.splice(i, 1);
          tw.done?.();
        } else hasTweens = true;
      }
      controls.update();
      renderer.render(scene, camera);
      if (hasTweens) invalidate();
    };
    controls.addEventListener("change", invalidate);
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    view(propsRef.current.view, propsRef.current.orientation);
    sync(propsRef.current);
    return () => {
      cancelAnimationFrame(raf);
      controls.removeEventListener("change", invalidate);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      const cachedGeometries = new Set(geoCache.values());
      const disposedMaterials = new Set<THREE.Material>();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (!cachedGeometries.has(mesh.geometry)) mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (!disposedMaterials.has(material)) {
            disposedMaterials.add(material);
            material.dispose();
          }
        }
      });
      renderer.dispose();
      el.removeChild(renderer.domElement);
      st.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W, H, settings.scenario, scenario.sky, scenario.floor, scenario.light, scenario.glow, settings.boardTheme, theme.light, theme.dark, theme.frame, settings.pieceSet, set.mat, (props.blocked || []).join(), (props.hazards || []).join()]);

  useEffect(() => {
    st.current?.sync(props);
  });
  useEffect(() => {
    st.current?.view(props.view, props.orientation);
  }, [props.view, props.orientation]);

  return <div ref={mount} style={{ width: "100%", borderRadius: 14, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,.45)" }} />;
}

export default memo(Board3D);
