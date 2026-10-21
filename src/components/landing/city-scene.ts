// 3D-сцена главной: белый изометрический город, в центре — «Тираж».
// Сюжет цикла: над «Тиражом» появляется пост → импульсы бегут по светящимся кабелям →
// здания соцсетей по очереди «вспыхивают» и получают ✓.

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type NetworkId = "telegram" | "instagram" | "threads" | "vk" | "youtube";
export type Network = { id: NetworkId; name: string; color: string; path: string; x: number; z: number; w: number; d: number; h: number };

export type SceneEvents = {
  onCycle?: () => void;
  onArrive?: (id: NetworkId) => void;
  onHover?: (id: NetworkId | null, x: number, y: number) => void;
};

const BG = 0xf2f1ed;
// Насыщенный красно-оранжевый: при свечении ядро выгорает в оранжевый, а не в жёлто-белый.
const ORANGE = new THREE.Color("#ff4410");
const CYCLE = 9; // секунд в одном цикле истории
const LAUNCH = 1.3; // когда импульсы срываются с «Тиража»
const SPEED = 8.5; // скорость главного импульса, единиц/с

// --- вспомогательное ---

function hdr(color: THREE.Color | string, k: number) {
  return new THREE.Color(color).multiplyScalar(k);
}

function glowMaterial(color: THREE.Color | string, k: number, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color: hdr(color, k), toneMapped: false, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
}

// Детерминированный «рандом», чтобы город всегда был одинаковым.
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

// Плоская кривая по земле: отрезки по осям со скруглёнными поворотами.
function cablePath(points: [number, number][], y: number, radius: number) {
  const path = new THREE.CurvePath<THREE.Vector3>();
  const v = (p: [number, number]) => new THREE.Vector3(p[0], y, p[1]);
  let cur = v(points[0]);
  for (let i = 1; i < points.length; i++) {
    const p = v(points[i]);
    const next = points[i + 1] ? v(points[i + 1]) : null;
    if (!next) {
      path.add(new THREE.LineCurve3(cur, p));
      break;
    }
    const inDir = p.clone().sub(cur).normalize();
    const outDir = next.clone().sub(p).normalize();
    const r = Math.min(radius, p.distanceTo(cur) / 2, next.distanceTo(p) / 2);
    const a = p.clone().addScaledVector(inDir, -r);
    const b = p.clone().addScaledVector(outDir, r);
    path.add(new THREE.LineCurve3(cur, a));
    path.add(new THREE.QuadraticBezierCurve3(a, p, b));
    cur = b;
  }
  return path;
}

// Логотип соцсети на плитке: фирменный цвет + белый знак из SVG-пути.
function logoTexture(color: string, svgPath: string) {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(0, 0, s, s, 56);
  g.fill();
  g.translate(s * 0.22, s * 0.22);
  g.scale((s * 0.56) / 24, (s * 0.56) / 24);
  g.fillStyle = "#fff";
  g.fill(new Path2D(svgPath));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Карточка поста, которая всплывает над «Тиражом».
function postCardTexture() {
  const w = 512, h = 340;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.roundRect(0, 0, w, h, 40);
  g.fill();
  g.fillStyle = "#ff6a2b";
  g.beginPath();
  g.roundRect(0, 0, w, 70, [40, 40, 0, 0]);
  g.fill();
  g.fillStyle = "#ffe3d6";
  g.beginPath();
  g.roundRect(36, 100, 170, 130, 18);
  g.fill();
  g.fillStyle = "#d9d8d3";
  [[230, 112, 240], [230, 150, 200], [230, 188, 220], [36, 262, 440]].forEach(([x, y, ww]) => {
    g.beginPath();
    g.roundRect(x, y, ww, 22, 11);
    g.fill();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function checkTexture() {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  g.fillStyle = "#16a34a";
  g.beginPath();
  g.arc(s / 2, s / 2, s / 2 - 4, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#fff";
  g.lineWidth = 14;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(36, 66);
  g.lineTo(56, 86);
  g.lineTo(94, 44);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Пятно света на земле перед порталом.
function spillTexture() {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, "rgba(255,140,80,0.9)");
  grd.addColorStop(1, "rgba(255,140,80,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(c);
}

// --- сцена ---

export function createCityScene(container: HTMLElement, networks: Network[], events: SceneEvents = {}) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = container.clientWidth < 640;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
  const pixelRatio = Math.min(window.devicePixelRatio, small ? 1.25 : 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(BG, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // город неподвижен — тень считаем один раз
  // Без тональной компрессии: неон остаётся насыщенным, белые стены держим светом ниже 1.
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BG, 60, 110);
  const world = new THREE.Group();
  scene.add(world);

  // Изометрическая камера
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const camBase = new THREE.Vector3(30, 30, 30);
  camera.position.copy(camBase);
  camera.lookAt(0, 0, 0);

  // Свет: мягкое небо + солнце с мягкими тенями
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd6d1c7, 1.15));
  const sun = new THREE.DirectionalLight(0xfff8f0, 1.35);
  sun.position.set(-14, 28, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 80;
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Материалы
  const white = new THREE.MeshStandardMaterial({ color: 0xf5f4f0, roughness: 0.82 });
  const whiteShade = new THREE.MeshStandardMaterial({ color: 0xe9e7e1, roughness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xc4cad0, roughness: 0.25, metalness: 0.2 });
  const darkGlass = new THREE.MeshStandardMaterial({ color: 0x9aa3ab, roughness: 0.2, metalness: 0.35 });
  const groove = new THREE.MeshStandardMaterial({ color: 0xdedbd2, roughness: 1 });
  const pavement = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 1 });
  const litWindow = glowMaterial("#ffd2a8", 1.2);

  // Земля
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshStandardMaterial({ color: 0xedebe5, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.userData.dynamic = true;
  world.add(ground);

  const disposables: { dispose(): void }[] = [];
  const box = (w: number, h: number, d: number, r = 0.06) => {
    const geo = new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2));
    disposables.push(geo);
    return geo;
  };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = world) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Окна-ленты на видимых гранях (+x и +z смотрят в камеру).
  function windows(g: THREE.Object3D, w: number, d: number, h: number, y0: number, random: () => number) {
    const rows = Math.max(1, Math.floor((h - 0.4) / 0.55));
    for (let i = 0; i < rows; i++) {
      const y = y0 + 0.45 + i * 0.55;
      if (y > y0 + h - 0.25) break;
      const lit = random() < 0.08;
      const mat = lit ? litWindow : glass;
      const strip = mesh(box(w * 0.78, 0.2, 0.04, 0.02), mat, 0, y, d / 2 + 0.005, g);
      strip.castShadow = false;
      const strip2 = mesh(box(0.04, 0.2, d * 0.78, 0.02), mat, w / 2 + 0.005, y, 0, g);
      strip2.castShadow = false;
    }
  }

  function roofDetails(g: THREE.Object3D, w: number, d: number, top: number, random: () => number) {
    const roll = random();
    if (roll < 0.35) {
      mesh(box(0.5, 0.3, 0.4, 0.04), whiteShade, (random() - 0.5) * (w - 0.6), top + 0.15, (random() - 0.5) * (d - 0.6), g);
      mesh(box(0.35, 0.22, 0.35, 0.04), whiteShade, (random() - 0.5) * (w - 0.5), top + 0.11, (random() - 0.5) * (d - 0.5), g);
    } else if (roll < 0.55) {
      const ant = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6);
      disposables.push(ant);
      mesh(ant, whiteShade, w * 0.25, top + 0.45, -d * 0.2, g);
    } else if (roll < 0.75) {
      const panel = mesh(box(Math.min(w, d) * 0.6, 0.05, Math.min(w, d) * 0.4, 0.01), darkGlass, 0, top + 0.18, 0, g);
      panel.rotation.x = -0.35;
    }
    // Парапет по краю крыши
    if (random() < 0.5) {
      mesh(box(w, 0.12, 0.06, 0.02), white, 0, top + 0.06, -d / 2 + 0.03, g);
      mesh(box(0.06, 0.12, d, 0.02), white, -w / 2 + 0.03, top + 0.06, 0, g);
    }
  }

  function building(x: number, z: number, w: number, d: number, h: number, random: () => number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    world.add(g);
    mesh(box(w, h, d), white, 0, h / 2, 0, g);
    windows(g, w, d, h, 0, random);
    let top = h;
    // Уступ: второй ярус поменьше
    if (h > 1.8 && random() < 0.45) {
      const w2 = w * (0.55 + random() * 0.2), d2 = d * (0.55 + random() * 0.2), h2 = 0.6 + random() * 1.4;
      mesh(box(w2, h2, d2), white, 0, h + h2 / 2, 0, g);
      top = h + h2;
      roofDetails(g, w2, d2, top, random);
    } else {
      roofDetails(g, w, d, top, random);
    }
    return g;
  }

  function tree(x: number, z: number, s: number) {
    const trunk = new THREE.CylinderGeometry(0.05 * s, 0.06 * s, 0.4 * s, 6);
    const crown = new THREE.SphereGeometry(0.32 * s, 14, 10);
    disposables.push(trunk, crown);
    mesh(trunk, whiteShade, x, 0.2 * s, z);
    mesh(crown, white, x, 0.55 * s, z);
  }

  // --- «Тираж»: тёмное здание со стеклянным куполом и светящимся ядром ---
  const hub = new THREE.Group();
  world.add(hub);
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x1c1c21, roughness: 0.35, metalness: 0.3 });
  mesh(box(4.2, 3.2, 4.2, 0.18), hubMat, 0, 1.6, 0, hub);
  mesh(box(3.4, 0.5, 3.4, 0.12), hubMat, 0, 3.45, 0, hub);
  // светящийся пояс по верхнему краю
  const beltMat = glowMaterial(ORANGE, 2.6);
  for (const [w, d, x, z] of [[4.24, 0.06, 0, 2.1], [0.06, 4.24, 2.1, 0], [4.24, 0.06, 0, -2.1], [0.06, 4.24, -2.1, 0]] as const) {
    const belt = mesh(box(w, 0.07, d, 0.02), beltMat, x, 3.05, z, hub);
    belt.castShadow = false;
  }
  // вертикальные световые щели на фасадах
  for (const s of [-1, 0, 1]) {
    mesh(box(0.08, 2.2, 0.05, 0.02), glowMaterial(ORANGE, 1.9), s * 1.1, 1.5, 2.11, hub).castShadow = false;
    mesh(box(0.05, 2.2, 0.08, 0.02), glowMaterial(ORANGE, 1.9), 2.11, 1.5, s * 1.1, hub).castShadow = false;
  }
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.22, clearcoat: 1 }),
  );
  dome.position.y = 3.7;
  dome.userData.dynamic = true;
  hub.add(dome);
  const coreMat = glowMaterial(ORANGE, 6);
  const core = mesh(new THREE.SphereGeometry(0.55, 32, 16), coreMat, 0, 4.25, 0, hub);
  core.castShadow = false;
  core.userData.dynamic = true;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.95, 32, 16), glowMaterial(ORANGE, 1.4, 0.25));
  halo.position.y = 4.25;
  halo.userData.dynamic = true;
  hub.add(halo);

  // Карточка поста над «Тиражом»
  const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: postCardTexture(), transparent: true, depthTest: false }));
  card.scale.set(2.6, 1.72, 1);
  card.renderOrder = 10;
  card.visible = false;
  world.add(card);

  // --- кабели, импульсы, здания соцсетей ---
  const spill = spillTexture();
  const checkTex = checkTexture();
  type Cable = {
    net: Network;
    path: THREE.CurvePath<THREE.Vector3>;
    length: number;
    coreMat: THREE.MeshBasicMaterial;
    glowMat: THREE.MeshBasicMaterial;
    portalMat: THREE.MeshBasicMaterial;
    spillMat: THREE.MeshBasicMaterial;
    logo: THREE.Mesh;
    check: THREE.Sprite;
    hit: THREE.Mesh;
    flash: number;
    arrivedAt: number;
    hover: number;
  };
  const cables: Cable[] = [];
  const corridors: [number, number, number, number][] = []; // запрещённые для застройки прямоугольники

  for (const net of networks) {
    // Вход в здание — на грани, обращённой к «Тиражу» по оси z.
    const faceZ = net.z > 0 ? net.z - net.d / 2 : net.z + net.d / 2;
    const pts: [number, number][] = [[0, 0], [net.x, 0], [net.x, faceZ]];
    const path = cablePath(pts, 0.06, 1.6);
    const length = path.getLength();
    corridors.push([Math.min(0, net.x) - 1, -1, Math.max(0, net.x) + 1, 1]);
    corridors.push([net.x - 1, Math.min(0, faceZ) - 1, net.x + 1, Math.max(0, faceZ) + 1]);

    const tubular = Math.ceil(length * 6);
    const grooveGeo = new THREE.TubeGeometry(path, tubular, 0.22, 8, false);
    const g = new THREE.Mesh(grooveGeo, groove);
    g.scale.y = 0.12;
    g.receiveShadow = true;
    world.add(g);
    const coreMatC = glowMaterial(ORANGE, 3.6);
    const coreTube = new THREE.Mesh(new THREE.TubeGeometry(path, tubular, 0.05, 8, false), coreMatC);
    coreTube.userData.dynamic = true;
    world.add(coreTube);
    const glowMatC = glowMaterial(ORANGE, 1.0, 0.22);
    glowMatC.blending = THREE.AdditiveBlending;
    const glowTube = new THREE.Mesh(new THREE.TubeGeometry(path, tubular, 0.16, 8, false), glowMatC);
    glowTube.userData.dynamic = true;
    world.add(glowTube);
    disposables.push(grooveGeo, coreTube.geometry, glowTube.geometry);

    // Здание соцсети
    const random = rng(net.x * 31 + net.z * 17 + 7);
    const b = new THREE.Group();
    b.position.set(net.x, 0, net.z);
    world.add(b);
    const hit = mesh(box(net.w, net.h, net.d, 0.1), white, 0, net.h / 2, 0, b);
    hit.userData.dynamic = true; // нужен для наведения мышью
    windows(b, net.w, net.d, net.h, 0, random);
    mesh(box(net.w * 0.82, 0.25, net.d * 0.82, 0.08), whiteShade, 0, net.h + 0.12, 0, b);
    // Плитка с логотипом на крыше
    const tex = logoTexture(net.color, net.path);
    const side = new THREE.MeshStandardMaterial({ color: net.color, roughness: 0.5 });
    const top = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const logo = new THREE.Mesh(box(1.5, 0.22, 1.5, 0.1), [side, side, top, side, side, side]);
    logo.position.set(0, net.h + 0.65, 0);
    logo.userData.dynamic = true;
    b.add(logo);
    // Портал на грани, куда входит кабель
    const dir = net.z > 0 ? -1 : 1;
    const portalMat = glowMaterial(ORANGE, 4.5);
    const portal = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.05), portalMat);
    portal.userData.dynamic = true;
    portal.position.set(0, 0.55, (dir * net.d) / 2 + dir * 0.012);
    if (dir < 0) portal.rotation.y = Math.PI;
    b.add(portal);
    const spillMat = new THREE.MeshBasicMaterial({ map: spill, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const spillMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), spillMat);
    spillMesh.userData.dynamic = true;
    spillMesh.rotation.x = -Math.PI / 2;
    spillMesh.position.set(0, 0.02, (dir * net.d) / 2 + dir * 0.9);
    b.add(spillMesh);
    // Галочка над зданием
    const check = new THREE.Sprite(new THREE.SpriteMaterial({ map: checkTex, transparent: true, depthTest: false }));
    check.position.set(0, net.h + 1.9, 0);
    check.scale.setScalar(0);
    check.renderOrder = 11;
    b.add(check);

    cables.push({ net, path, length, coreMat: coreMatC, glowMat: glowMatC, portalMat, spillMat, logo, check, hit, flash: 0, arrivedAt: -1, hover: 0 });
  }

  // --- импульсы-кометы: один InstancedMesh на все, без создания объектов на лету ---
  type Pulse = { cable: Cable; t: number; speed: number; big: boolean; alive: boolean };
  const pulses: Pulse[] = [];
  const TAIL = 9;
  const MAX_PULSES = 48;
  const pulseGeo = new THREE.SphereGeometry(1, 10, 6);
  disposables.push(pulseGeo);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const pulseMesh = new THREE.InstancedMesh(pulseGeo, pulseMat, MAX_PULSES * TAIL);
  pulseMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  pulseMesh.frustumCulled = false;
  pulseMesh.userData.dynamic = true;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const headColor = hdr("#fff1e6", 1);
  for (let i = 0; i < MAX_PULSES * TAIL; i++) {
    pulseMesh.setMatrixAt(i, hidden);
    pulseMesh.setColorAt(i, ORANGE);
  }
  world.add(pulseMesh);
  function spawnPulse(cable: Cable, big: boolean, t = 0) {
    const alive = pulses.filter((p) => p.alive).length;
    if (alive >= MAX_PULSES) return;
    pulses.push({ cable, t, speed: big ? SPEED : 5 + Math.random() * 3, big, alive: true });
  }
  const tmpPos = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  const tmpM = new THREE.Matrix4();
  const tmpC = new THREE.Color();

  // --- город вокруг ---
  const random = rng(1337);
  const blocked = (x: number, z: number, w: number, d: number) => {
    const pad = 0.5;
    const inRect = (r: number[]) => !(x + w / 2 + pad < r[0] || x - w / 2 - pad > r[2] || z + d / 2 + pad < r[1] || z - d / 2 - pad > r[3]);
    if (inRect([-3, -3, 3, 3])) return true;
    for (const n of networks) if (inRect([n.x - n.w / 2 - 0.8, n.z - n.d / 2 - 0.8, n.x + n.w / 2 + 0.8, n.z + n.d / 2 + 0.8])) return true;
    return corridors.some(inRect);
  };
  const LOT = 2.4;
  for (let gx = -9; gx <= 9; gx++) {
    for (let gz = -9; gz <= 9; gz++) {
      const cx = gx * LOT, cz = gz * LOT;
      const dist = Math.hypot(cx, cz);
      if (dist > 22) continue;
      const roll = random();
      if (roll < 0.3) continue; // пустой участок
      const w = 1.1 + random() * 0.9, d = 1.1 + random() * 0.9;
      const x = cx + (random() - 0.5) * 0.4, z = cz + (random() - 0.5) * 0.4;
      if (blocked(x, z, w, d)) {
        continue;
      }
      if (roll < 0.3) {
        // сквер с деревьями
        mesh(box(1.9, 0.08, 1.9, 0.04), pavement, x, 0.04, z);
        for (let i = 0; i < 3; i++) tree(x + (random() - 0.5) * 1.3, z + (random() - 0.5) * 1.3, 0.8 + random() * 0.6);
        continue;
      }
      const h = (0.5 + random() * 2.2) * (1 - dist / 40) + (random() < 0.07 ? 2.5 : 0);
      building(x, z, w, d, h, random);
    }
  }
  // деревья вдоль кабелей
  for (const c of cables) {
    for (let s = 0.12; s < 0.95; s += 0.11) {
      const p = c.path.getPointAt(s);
      const tan = c.path.getTangentAt(s);
      const side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(1.1);
      if (random() < 0.6) tree(p.x + side.x, p.z + side.z, 0.7 + random() * 0.4);
    }
  }

  // --- склейка неподвижного города: сотни деталей → несколько объектов по материалам ---
  world.updateMatrixWorld(true);
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const statics: THREE.Mesh[] = [];
  world.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.dynamic || Array.isArray(o.material) || o instanceof THREE.InstancedMesh) return;
    let geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (geo.index) geo = geo.toNonIndexed();
    for (const name of Object.keys(geo.attributes)) if (!["position", "normal", "uv"].includes(name)) geo.deleteAttribute(name);
    const list = groups.get(o.material as THREE.Material) ?? [];
    list.push(geo);
    groups.set(o.material as THREE.Material, list);
    statics.push(o);
  });
  statics.forEach((m) => m.parent?.remove(m));
  for (const [mat, list] of groups) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    disposables.push(merged);
    const m = new THREE.Mesh(merged, mat);
    const transparent = (mat as THREE.Material).transparent;
    m.castShadow = !transparent;
    m.receiveShadow = !transparent;
    world.add(m);
  }
  renderer.shadowMap.needsUpdate = true;

  // --- постобработка: свечение ---
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: small ? 0 : 4 });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(pixelRatio);
  composer.addPass(new RenderPass(scene, camera));
  // Порог выше яркости освещённых белых стен: светятся только «неоновые» детали.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.45, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // --- размеры ---
  const VIEW = 30; // сколько единиц мира по вертикали видно
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    const view = aspect < 1 ? VIEW / aspect * 0.75 : VIEW;
    camera.left = (-view * aspect) / 2;
    camera.right = (view * aspect) / 2;
    camera.top = view / 2;
    camera.bottom = -view / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    composer.setSize(w, h);
    // свечение размытое по природе — считаем его в половинном разрешении
    bloom.setSize(Math.round((w * pixelRatio) / 2), Math.round((h * pixelRatio) / 2));
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // --- мышь: параллакс и наведение ---
  const mouse = new THREE.Vector2(0, 0);
  const target = new THREE.Vector2(0, 0);
  const ray = new THREE.Raycaster();
  let hovered: Cable | null = null;
  function onMove(e: PointerEvent) {
    const r = container.getBoundingClientRect();
    target.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(target, camera);
    const hit = ray.intersectObjects(cables.flatMap((c) => [c.hit, c.logo]), false)[0];
    const c = hit ? cables.find((x) => x.hit === hit.object || x.logo === hit.object) ?? null : null;
    if (c !== hovered) {
      hovered = c;
      container.style.cursor = c ? "pointer" : "";
    }
    events.onHover?.(c ? c.net.id : null, e.clientX - r.left, e.clientY - r.top);
  }
  function onLeave() {
    target.set(0, 0);
    hovered = null;
    events.onHover?.(null, 0, 0);
  }
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerleave", onLeave);

  // --- анимация ---
  const clock = new THREE.Clock();
  let cycleStart = 0;
  let launched = false;
  let idleTimer = 0;
  let running = true;
  let frame = 0;

  function startCycle(now: number) {
    cycleStart = now;
    launched = false;
    cables.forEach((c) => {
      c.arrivedAt = -1;
      c.check.scale.setScalar(0);
    });
    events.onCycle?.();
  }

  function tick() {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const now = clock.elapsedTime;
    const t = now - cycleStart;
    if (t > CYCLE) startCycle(now);

    // параллакс: мир чуть поворачивается за мышью, камера плавно смещается
    mouse.lerp(target, 0.05);
    const a = mouse.x * 0.08;
    const cx = camBase.x * Math.cos(a) - camBase.z * Math.sin(a);
    const cz = camBase.x * Math.sin(a) + camBase.z * Math.cos(a);
    camera.position.set(cx - mouse.y * 1.5, camBase.y + mouse.y * 1.2, cz + mouse.y * 1.5);
    camera.lookAt(0, mouse.y * 0.4, 0);

    // ядро «Тиража» заряжается перед запуском
    const charge = t < LAUNCH ? t / LAUNCH : Math.max(0, 1 - (t - LAUNCH) * 1.5);
    coreMat.color.copy(hdr(ORANGE, 5 + charge * 9 + Math.sin(now * 3) * 0.8));
    halo.scale.setScalar(1 + charge * 0.5 + Math.sin(now * 3) * 0.04);

    // карточка поста всплывает и улетает в ядро
    card.visible = t < LAUNCH + 0.5;
    if (card.visible) {
      const k = Math.min(1, t / 0.6);
      const sink = t > LAUNCH - 0.2 ? Math.min(1, (t - LAUNCH + 0.2) / 0.7) : 0;
      card.position.set(0, 5.6 + k * 1.2 - sink * 1.6, 0);
      const s = (0.6 + 0.4 * k) * (1 - sink * 0.85);
      card.scale.set(2.6 * s, 1.72 * s, 1);
      card.material.opacity = Math.min(k, 1 - sink);
    }

    // запуск главных импульсов
    if (!launched && t >= LAUNCH) {
      launched = true;
      cables.forEach((c, i) => spawnPulse(c, true, -i * 0.04));
    }
    // фоновые импульсы между циклами
    idleTimer -= dt;
    if (idleTimer <= 0) {
      idleTimer = 0.35 + Math.random() * 0.5;
      spawnPulse(cables[Math.floor(Math.random() * cables.length)], false);
    }

    for (const p of pulses) {
      if (!p.alive) continue;
      p.t += (p.speed * dt) / p.cable.length;
      if (p.t >= 1) {
        if (p.big) {
          p.cable.flash = 1;
          p.cable.arrivedAt = now;
          events.onArrive?.(p.cable.net.id);
        } else {
          p.cable.flash = Math.max(p.cable.flash, 0.35);
        }
        p.alive = false;
      }
    }
    for (let i = pulses.length - 1; i >= 0; i--) if (!pulses[i].alive) pulses.splice(i, 1);
    // раскладываем живые импульсы по экземплярам: голова + затухающий хвост
    let slot = 0;
    for (const p of pulses) {
      for (let i = 0; i < TAIL; i++, slot++) {
        const tt = p.t - i * (p.big ? 0.012 : 0.009);
        if (tt < 0) {
          pulseMesh.setMatrixAt(slot, hidden);
          continue;
        }
        const fade = 1 - i / TAIL;
        p.cable.path.getPointAt(Math.min(1, tt), tmpPos);
        tmpPos.y = 0.1;
        tmpS.setScalar((p.big ? 0.16 : 0.09) * (0.45 + 0.55 * fade));
        pulseMesh.setMatrixAt(slot, tmpM.compose(tmpPos, tmpQ, tmpS));
        tmpC.copy(i === 0 ? headColor : ORANGE).multiplyScalar((p.big ? 9 : 4) * fade * fade);
        pulseMesh.setColorAt(slot, tmpC);
      }
    }
    for (; slot < MAX_PULSES * TAIL; slot++) pulseMesh.setMatrixAt(slot, hidden);
    pulseMesh.instanceMatrix.needsUpdate = true;
    if (pulseMesh.instanceColor) pulseMesh.instanceColor.needsUpdate = true;

    // кабели, порталы, галочки
    for (const c of cables) {
      c.flash = Math.max(0, c.flash - dt * 1.6);
      c.hover += ((hovered === c ? 1 : 0) - c.hover) * 0.12;
      const k = 1 + c.flash * 2.2 + c.hover * 1.4;
      c.coreMat.color.copy(hdr(ORANGE, 3.6 * k));
      c.glowMat.opacity = 0.2 + c.flash * 0.25 + c.hover * 0.2;
      c.portalMat.color.copy(hdr(ORANGE, 4.5 + c.flash * 10));
      c.spillMat.opacity = 0.45 + c.flash * 0.5;
      const bounce = c.arrivedAt > 0 ? Math.max(0, 1 - (now - c.arrivedAt) * 2.5) : 0;
      c.logo.position.y = c.net.h + 0.65 + Math.sin(bounce * Math.PI) * 0.45 + Math.sin(now * 1.6 + c.net.x) * 0.05;
      c.logo.rotation.y = Math.sin(now * 0.8 + c.net.z) * 0.08 + bounce * Math.PI * 0.5;
      const since = c.arrivedAt > 0 ? now - c.arrivedAt : -1;
      const pop = since < 0 ? 0 : since < 0.35 ? (since / 0.35) * 1.2 : since < 0.55 ? 1.2 - ((since - 0.35) / 0.2) * 0.2 : 1;
      c.check.scale.setScalar(pop * 0.75);
      c.check.position.y = c.net.h + 1.9 + Math.sin(now * 2 + c.net.x) * 0.06;
    }

    composer.render();
  }

  // Видимость: не тратим батарею, когда сцена вне экрана
  const io = new IntersectionObserver(([e]) => {
    if (reduced) return;
    if (e.isIntersecting && !running) {
      running = true;
      clock.getDelta();
      tick();
    } else if (!e.isIntersecting) {
      running = false;
      cancelAnimationFrame(frame);
    }
  });
  io.observe(container);

  if (reduced) {
    // Без анимации: один кадр с итоговым состоянием (все галочки стоят).
    running = false;
    cables.forEach((c) => c.check.scale.setScalar(0.75));
    networks.forEach((n) => events.onArrive?.(n.id));
    composer.render();
  } else {
    startCycle(0);
    tick();
  }

  return {
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      pulseMat.dispose();
      disposables.forEach((d) => d.dispose());
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
