import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ---------- seeded noise ---------- */
let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const sm = t => t * t * (3 - 2 * t);
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = sm(xf), v = sm(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, o = 5) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); a *= .5; f *= 2.03; } return s; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return sm(t); };

/* ---------- procedural textures (PBR maps drawn on canvases) ---------- */
function canvasTex(size, draw, srgb = false, rep = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/* height field -> tangent-space normal map */
function normalFromHeight(size, hf, strength = 2, rep = 1) {
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = hf(x / size, y / size);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size);
  const H = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize(), i = (y * size + x) * 4;
    img.data[i] = (n.x * .5 + .5) * 255; img.data[i + 1] = (n.y * .5 + .5) * 255; img.data[i + 2] = (n.z * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4;
  return t;
}
/* tileable noise: sample on a torus so edges match */
const tnoise = (u, v, f, o = 4) => { const a = u * Math.PI * 2, b = v * Math.PI * 2; return fbm(Math.cos(a) * f + 10, Math.sin(a) * f + Math.cos(b) * f * .7 + Math.sin(b) * f * .7, o); };

export function makeTextures(q) {
  const S = q > 1 ? 256 : 128;
  const sandN = normalFromHeight(S, (u, v) => tnoise(u, v, 18, 3) + .12 * Math.sin((u * 3 + tnoise(u, v, 2, 2)) * Math.PI * 2 * 6), 2.4);
  const plasterN = normalFromHeight(S, (u, v) => tnoise(u, v, 10, 5), 4);
  const plasterR = canvasTex(S, (g, s) => { const d = g.createImageData(s, s); for (let i = 0; i < s * s; i++) { const v = 150 + 80 * tnoise((i % s) / s, Math.floor(i / s) / s, 6, 4); d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0); });
  const roofN = normalFromHeight(S, (u, v) => .5 + .5 * Math.sin(u * Math.PI * 2 * 14) + .05 * tnoise(u, v, 8, 3), 6);
  const woodC = canvasTex(S, (g, s) => { const d = g.createImageData(s, s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const n = tnoise(x / s, y / s, 3, 3), r = .5 + .5 * Math.sin((y / s * 40 + n * 6)); const k = .75 + .25 * r; d.data.set([120 * k, 78 * k, 46 * k, 255], (y * s + x) * 4); } g.putImageData(d, 0, 0); }, true);
  const waterN = normalFromHeight(256, (u, v) => {
    let h = 0; const W = [[3, 1, .6], [-2, 3, .5], [5, -2, .35], [1, 6, .3], [-7, -3, .2], [9, 4, .15], [-4, 11, .12]];
    for (const [a, b, amp] of W) h += amp * Math.sin((u * a + v * b) * Math.PI * 2 + a * b);
    return h + .3 * tnoise(u, v, 8, 3);
  }, 1.6);
  const stripes = canvasTex(128, (g, s) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f7f1e6' : '#ef5b4c'; g.fillRect(i * s / 8, 0, s / 8, s); } }, true);
  return { sandN, plasterN, plasterR, roofN, woodC, waterN, stripes };
}

/* ---------- terrain ---------- */
export const shoreZ = x => 6 + 3 * Math.sin(x * .045) + 1.4 * Math.sin(x * .13 + 1);
export function groundH(x, z) {
  const d = shoreZ(x) - z;
  let h = d >= 0 ? d * .11 : d * .3;
  const t = smooth(20, 75, d);
  h += t * (fbm(x * .018 + 3, z * .02, 5) * 11 + 1) + smooth(100, 200, d) * 30 * fbm(x * .006 + 9, z * .01, 4);
  const w = (1 - smooth(13, 19, Math.abs(x))) * (1 - smooth(6, 9, Math.abs(z + 4)));
  return h * (1 - w) + 1.0 * w;
}
export function makeTerrain(tx) {
  const W = 520, D = 240, g = new THREE.PlaneGeometry(W, D, 260, 120);
  g.rotateX(-Math.PI / 2); g.translate(0, 0, -D / 2 + 34);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  const sand = new THREE.Color(0xe9cf98), wet = new THREE.Color(0xa88d62), grass = new THREE.Color(0x5f8f3a), grass2 = new THREE.Color(0x3d6e2e), rock = new THREE.Color(0x7d7468);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = groundH(x, z); p.setY(i, h);
    const d = shoreZ(x) - z, sl = Math.abs(groundH(x + 1, z) - h) + Math.abs(groundH(x, z + 1) - h);
    if (d < 0.6) c.copy(wet); else c.copy(sand);
    const gm = smooth(15, 22, d + fbm(x * .1, z * .1, 2) * 4);
    c.lerp(grass.clone().lerp(grass2, fbm(x * .05, z * .05, 3)), gm);
    c.lerp(rock, smooth(.9, 1.8, sl) * gm);
    const v = .92 + .16 * fbm(x * .4, z * .4, 2); col.set([c.r * v, c.g * v, c.b * v], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 90, uv.getY(i) * 42);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, normalMap: tx.sandN, normalScale: new THREE.Vector2(.22, .22) });
  m.normalMap.repeat.set(1, 1);
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true;
  return mesh;
}

/* ---------- palms (one geometry, many instances) ---------- */
function leafGeo(L, W, droop) {
  const N = 10, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = t * L, y = -droop * t * t * L, w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * W * (1 - t * .3);
    pos.push(x, y - w * .25, -w, x, y + .05, 0, x, y - w * .25, w);
    if (i < N) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function paint(g, hex, vary = 0) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 1 - vary * Math.random(); a.set([c.r * k, c.g * k, c.b * k], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
export function palmParts(height = 8, lean = 1.4) {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * .25, height * .4, 0), new THREE.Vector3(lean * .7, height * .75, 0), new THREE.Vector3(lean, height, 0)]);
  const trunk = new THREE.TubeGeometry(curve, 16, .2, 7, false);
  const tp = trunk.attributes.position; // taper + rings
  for (let i = 0; i < tp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(tp, i), t = Math.min(1, Math.max(0, v.y / height)), c = curve.getPoint(t);
    const k = (1.35 - .55 * t) * (1 + .06 * Math.sin(t * 90));
    tp.setXYZ(i, c.x + (v.x - c.x) * k, v.y, c.z + (v.z - c.z) * k);
  }
  trunk.computeVertexNormals();
  const top = curve.getPoint(1), leaves = [];
  for (let i = 0; i < 9; i++) {
    const l = leafGeo(3.6 + Math.random() * .8, .55, .55 + Math.random() * .25);
    l.rotateZ(.25 + Math.random() * .2); l.rotateY(i / 9 * Math.PI * 2 + Math.random() * .3); l.translate(top.x, top.y, top.z);
    leaves.push(paint(l, i % 2 ? 0x3f8f3c : 0x2f7a35, .15));
  }
  const nuts = []; for (let i = 0; i < 3; i++) { const s = new THREE.SphereGeometry(.2, 8, 6); s.translate(top.x + Math.cos(i * 2.1) * .25, top.y - .25, top.z + Math.sin(i * 2.1) * .25); nuts.push(paint(s, 0x6b4a22)); }
  return { trunk: paint(trunk, 0x8a6a45, .12), crown: mergeGeometries([...leaves, ...nuts]), top };
}
export function makePalmInstances(n, place) {
  const P = palmParts(7, 1.1), geo = mergeGeometries([P.trunk, P.crown]);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide });
  const im = new THREE.InstancedMesh(geo, m, n), o = new THREE.Object3D();
  let k = 0, tries = 0;
  while (k < n && tries++ < n * 40) {
    const r = place(); if (!r) continue;
    o.position.set(r[0], r[1] - .2, r[2]); o.rotation.set(0, rnd() * 6.28, 0); o.scale.setScalar(.7 + rnd() * .7); o.updateMatrix();
    im.setMatrixAt(k++, o.matrix);
  }
  im.count = k; im.castShadow = true; im.receiveShadow = true;
  return im;
}
export function heroPalm(h, lean) {
  const P = palmParts(h, lean), g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
  const trunk = new THREE.Mesh(P.trunk, mat), crown = new THREE.Mesh(P.crown, mat);
  crown.geometry.translate(-P.top.x, -P.top.y, -P.top.z); crown.position.copy(P.top);
  trunk.castShadow = crown.castShadow = true; g.add(trunk, crown); g.userData.crown = crown;
  return g;
}

/* ---------- the guesthouse ---------- */
function signTex(text, sub) {
  return canvasTex(1024, (g, s) => {
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#21323a'; g.beginPath(); g.roundRect(24, 360, s - 48, 300, 60); g.fill();
    g.strokeStyle = '#f2c46d'; g.lineWidth = 10; g.stroke();
    g.fillStyle = '#fff4dc'; g.font = '700 118px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, s / 2, 480); g.font = '600 62px system-ui, sans-serif'; g.fillStyle = '#f2c46d'; g.fillText(sub, s / 2, 590);
  }, true);
}
export function makeHouse(tx) {
  const H = new THREE.Group(), y0 = 1.0;
  const plaster = new THREE.MeshStandardMaterial({ color: 0xfff1d0, roughness: .9, roughnessMap: tx.plasterR, normalMap: tx.plasterN, normalScale: new THREE.Vector2(.6, .6) });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf2b45a, roughness: .6 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x137a8a, roughness: .38, metalness: .45, normalMap: tx.roofN, normalScale: new THREE.Vector2(.8, .8) });
  const wood = new THREE.MeshStandardMaterial({ map: tx.woodC, roughness: .7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1a3c52, roughness: .06, metalness: .9, emissive: 0xffb860, emissiveIntensity: 0 });
  const add = (geo, mat, x, y, z, sh = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = sh; m.receiveShadow = true; H.add(m); return m; };
  add(new THREE.BoxGeometry(12.4, .35, 8), new THREE.MeshStandardMaterial({ color: 0xd9c7a4, roughness: .95, normalMap: tx.plasterN }), 0, y0 + .17, 0);
  // two storeys
  add(new THREE.BoxGeometry(10, 5.2, 6), plaster, 0, y0 + .35 + 2.6, 0);
  // roof: extruded gable
  const sh = new THREE.Shape(); sh.moveTo(-6, 0); sh.lineTo(0, 2.9); sh.lineTo(6, 0); sh.lineTo(-6, 0);
  const rg = new THREE.ExtrudeGeometry(sh, { depth: 7.2, bevelEnabled: false }); rg.translate(0, 0, -3.6);
  const ruv = rg.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getX(i) * .25, ruv.getY(i) * .25);
  add(rg, roofM, 0, y0 + .35 + 5.2, 0);
  add(new THREE.BoxGeometry(10.2, .18, 6.2), trim, 0, y0 + .35 + 5.2, 0);
  // balcony slab + rail
  add(new THREE.BoxGeometry(10.6, .16, 1.4), trim, 0, y0 + 2.9, 3.6);
  for (let i = 0; i < 15; i++) add(new THREE.BoxGeometry(.07, .9, .07), trim, -5.1 + i * .73, y0 + 3.4, 4.25);
  add(new THREE.BoxGeometry(10.6, .09, .12), trim, 0, y0 + 3.88, 4.25);
  // windows (upper and lower) with frames
  const win = [];
  for (const [x, y, w, h] of [[-3.1, 4.6, 2.2, 1.6], [3.1, 4.6, 2.2, 1.6], [-3.1, 1.85, 2.2, 1.5], [3.1, 1.85, 2.2, 1.5]]) {
    const g = add(new THREE.BoxGeometry(w, h, .08), glass.clone(), x, y0 + y, 3.02, false); win.push(g);
    add(new THREE.BoxGeometry(w + .24, .14, .2), trim, x, y0 + y + h / 2 + .06, 3.06); add(new THREE.BoxGeometry(w + .24, .14, .2), trim, x, y0 + y - h / 2 - .06, 3.06);
    add(new THREE.BoxGeometry(.08, h, .1), trim, x, y0 + y, 3.08);
  }
  // side windows
  for (const z of [-1.4, 1.4]) for (const s of [-1, 1]) win.push(add(new THREE.BoxGeometry(.08, 1.3, 1.4), glass.clone(), s * 5.02, y0 + 4.6, z, false));
  // door
  add(new THREE.BoxGeometry(1.7, 2.6, .12), wood, 0, y0 + .35 + 1.3, 3.04);
  add(new THREE.BoxGeometry(2.0, .16, .3), trim, 0, y0 + .35 + 2.7, 3.1);
  const knob = add(new THREE.SphereGeometry(.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 1, roughness: .25 }), .55, y0 + 1.6, 3.12, false);
  // sign on the gable
  const st = signTex('Harbour View Co.', 'GUESTHOUSE · GRAND ANSE');
  const sign = add(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshStandardMaterial({ map: st, transparent: true, roughness: .5, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0 }), 0, y0 + .35 + 6.35, 3.62, false);
  // pool on the deck
  add(new THREE.BoxGeometry(7, .3, 2.6), new THREE.MeshStandardMaterial({ color: 0xd9c7a4, roughness: .9 }), 0, y0 + .15, 6.2);
  const pool = add(new THREE.BoxGeometry(6.4, .1, 2.0), new THREE.MeshStandardMaterial({ color: 0x22c3c9, roughness: .05, metalness: .2, emissive: 0x1fd6e0, emissiveIntensity: .1 }), 0, y0 + .28, 6.2, false);
  H.position.set(0, 0, -4);
  H.userData = { win, sign, pool, knob };
  return H;
}

/* umbrellas, loungers, lamps */
export function makeProps(tx) {
  const G = new THREE.Group(), lamps = [];
  const um = new THREE.MeshStandardMaterial({ map: tx.stripes, roughness: .8, side: THREE.DoubleSide });
  const pole = new THREE.MeshStandardMaterial({ color: 0xe8e1d4, roughness: .5, metalness: .3 });
  for (const [x, z] of [[-8, 4], [8.5, 4.5], [-15, 6], [15, 6.4]]) {
    const y = groundH(x, z);
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.6, .7, 16, 1, true), um); c.position.set(x, y + 2.5, z); c.castShadow = true;
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 2.5), pole); p.position.set(x, y + 1.25, z);
    const lg = new THREE.Mesh(new THREE.BoxGeometry(.7, .12, 1.9), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 })); lg.position.set(x + .9, y + .35, z + .2); lg.rotation.x = -.12; lg.castShadow = true;
    G.add(c, p, lg);
  }
  for (const [x, z] of [[-6.4, 1.6], [6.4, 1.6]]) {
    const y = groundH(x, z);
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .08, 3.4, 8), new THREE.MeshStandardMaterial({ color: 0x2b2f33, metalness: .7, roughness: .4 })); p.position.set(x, y + 1.7, z); p.castShadow = true;
    const b = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .8, .5) })); b.position.set(x, y + 3.5, z);
    const L = new THREE.PointLight(0xffb870, 0, 16, 1.6); L.position.copy(b.position);
    G.add(p, b, L); lamps.push({ b, L });
  }
  return { G, lamps };
}
/* catenary of bunting flags + light bulbs between two points */
export function makeStrings(a, b, n, sag) {
  const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; const p = a.clone().lerp(b, t); p.y -= sag * 4 * t * (1 - t); pts.push(p); }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x333333 }));
  const fg = new THREE.ConeGeometry(.18, .42, 3); fg.rotateX(Math.PI); fg.translate(0, -.22, 0);
  const flags = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide }), n);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
  const o = new THREE.Object3D(), cols = [0xef5b4c, 0xf2c46d, 0x3fa7d6, 0x58b368];
  for (let i = 0; i < n; i++) {
    const p = pts[i].clone().lerp(pts[i + 1], .5); o.position.copy(p); o.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0); o.updateMatrix();
    if (i % 2) { flags.setMatrixAt(i, o.matrix); flags.setColorAt(i, new THREE.Color(cols[(i >> 1) % 4])); bulbs.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); }
    else { bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color(1, .75, .45)); flags.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); flags.setColorAt(i, new THREE.Color(0)); }
  }
  return { line, flags, bulbs };
}

/* people: instanced bodies and heads */
export function makePeople(n) {
  const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.24, .75, 4, 8), new THREE.MeshStandardMaterial({ roughness: .8 }), n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(.2, 12, 10), new THREE.MeshStandardMaterial({ roughness: .6 }), n);
  const skins = [0x5a3825, 0x8d5a3b, 0xc68863, 0xe0b08a, 0x3d2418], shirts = [0x2f80c4, 0xef5b4c, 0xf2c46d, 0x58b368, 0x8e5bd6, 0xffffff];
  const ppl = [];
  for (let i = 0; i < n; i++) {
    body.setColorAt(i, new THREE.Color(shirts[i % shirts.length])); head.setColorAt(i, new THREE.Color(skins[(i * 3) % skins.length]));
    ppl.push({ x: -20 + rnd() * 40, z: 3 + rnd() * 5, sp: (.6 + rnd() * .8) * (rnd() < .5 ? -1 : 1), ph: rnd() * 6, idle: rnd() < .35 });
  }
  body.castShadow = head.castShadow = true;
  return { body, head, ppl };
}
export function updatePeople(P, t, dt) {
  const o = new THREE.Object3D();
  P.ppl.forEach((p, i) => {
    if (!p.idle) { p.x += p.sp * dt; if (p.x > 24) p.sp = -Math.abs(p.sp); if (p.x < -24) p.sp = Math.abs(p.sp); }
    if (Math.abs(p.x) < 6.8 && p.z < 8.5 && p.z > 4.7) p.z = 8.6; // walk round the pool
    const y = groundH(p.x, p.z), bob = p.idle ? 0 : Math.abs(Math.sin(t * 7 + p.ph)) * .06;
    o.position.set(p.x, y + .62 + bob, p.z); o.rotation.set(0, p.sp > 0 ? Math.PI / 2 : -Math.PI / 2, p.idle ? 0 : Math.sin(t * 7 + p.ph) * .05); o.updateMatrix(); P.body.setMatrixAt(i, o.matrix);
    o.position.y += .78; o.updateMatrix(); P.head.setMatrixAt(i, o.matrix);
  });
  P.body.instanceMatrix.needsUpdate = P.head.instanceMatrix.needsUpdate = true;
}

/* sailboats */
export function makeBoats() {
  const boats = [], G = new THREE.Group();
  const hullShape = new THREE.Shape(); hullShape.moveTo(-2.2, .7); hullShape.lineTo(2.6, .7); hullShape.lineTo(1.8, 0); hullShape.lineTo(-1.8, 0); hullShape.lineTo(-2.2, .7);
  const hg = new THREE.ExtrudeGeometry(hullShape, { depth: 1.3, bevelEnabled: true, bevelSize: .12, bevelThickness: .12, bevelSegments: 2 }); hg.translate(0, -.2, -.65);
  const sailS = new THREE.Shape(); sailS.moveTo(0, .8); sailS.lineTo(0, 5.4); sailS.quadraticCurveTo(1.5, 3, 2.2, .9); sailS.lineTo(0, .8);
  const sg = new THREE.ShapeGeometry(sailS);
  for (const [x, z, s, c] of [[-26, 38, 1, 0xffffff], [30, 60, 1.2, 0xfff3e0], [6, 110, 1.6, 0xffffff], [-60, 140, 2, 0xfde3d0]]) {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: .35 })), stripe = new THREE.Mesh(new THREE.BoxGeometry(4.6, .12, 1.56), new THREE.MeshStandardMaterial({ color: 0x1d5f86 }));
    stripe.position.y = .45;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 5.6), new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: .6, roughness: .3 })); mast.position.y = 3.2;
    const sail = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: c, roughness: .9, side: THREE.DoubleSide })); sail.position.set(.05, 0, 0); sail.rotation.y = -.3;
    b.add(hull, stripe, mast, sail); b.scale.setScalar(s); b.position.set(x, 0, z); b.rotation.y = rnd() * 6;
    hull.castShadow = sail.castShadow = true; G.add(b); boats.push({ b, ph: rnd() * 6 });
  }
  return { G, boats };
}

/* birds: wings flap by scaling each instance */
export function makeBirds(n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -.9, .25, -.15, -.2, 0, .2, 0, 0, 0, .9, .25, -.15, .2, 0, .2], 3)); g.computeVertexNormals();
  const im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x24303a, side: THREE.DoubleSide }), n);
  const B = []; for (let i = 0; i < n; i++) B.push({ r: 30 + rnd() * 40, y: 22 + rnd() * 14, a: rnd() * 6.28, s: (.08 + rnd() * .05) * (rnd() < .5 ? 1 : -1), ph: rnd() * 6, cz: -30 + rnd() * 20 });
  return { im, B };
}
export function updateBirds(Bd, t, dt) {
  const o = new THREE.Object3D();
  Bd.B.forEach((b, i) => {
    b.a += b.s * dt; o.position.set(Math.cos(b.a) * b.r, b.y + Math.sin(t * .7 + b.ph) * 1.5, b.cz + Math.sin(b.a) * b.r * .5);
    o.rotation.set(0, -b.a + (b.s > 0 ? 0 : Math.PI), 0); o.scale.set(1.3, 1.3 * (.25 + Math.abs(Math.sin(t * 9 + b.ph))), 1.3); o.updateMatrix(); Bd.im.setMatrixAt(i, o.matrix);
  });
  Bd.im.instanceMatrix.needsUpdate = true;
}

/* clouds: merged puffs */
export function makeClouds() {
  const G = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: .96, fog: false });
  for (let i = 0; i < 16; i++) {
    const parts = []; const n = 5 + Math.floor(rnd() * 5);
    for (let j = 0; j < n; j++) { const s = new THREE.IcosahedronGeometry(6 + rnd() * 7, 1); s.translate((j - n / 2) * 7 + rnd() * 4, rnd() * 4, rnd() * 6); parts.push(s); }
    const m = new THREE.Mesh(mergeGeometries(parts), mat); m.scale.y = .55;
    m.position.set(-420 + rnd() * 840, 70 + rnd() * 60, -260 - rnd() * 260); G.add(m);
  }
  G.userData.mat = mat; return G;
}

/* rain: GPU-animated streaks */
export function makeRain(n = 6000) {
  const pos = new Float32Array(n * 6), end = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const x = (rnd() - .5) * 120, y = rnd() * 60, z = (rnd() - .5) * 120 - 5; pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('e', new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: 0 }, op: { value: 0 }, cam: { value: new THREE.Vector3() } },
    vertexShader: `attribute float e;uniform float t;uniform vec3 cam;varying float a;void main(){vec3 p=position;p.y=mod(p.y-t*38.,60.);p.x+=p.y*.18-e*.3;p.y+=e*1.3;p.xz+=cam.xz*.0;a=e;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float op;varying float a;void main(){gl_FragColor=vec4(.75,.82,.9,op*(.15+.35*a));}`
  });
  const L = new THREE.LineSegments(g, m); L.frustumCulled = false; return L;
}
export function makeStars() {
  const n = 1800, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = rnd() * 6.28, e = Math.asin(.05 + rnd() * .95), r = 3000; p.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, color: 0xdde6ff, transparent: true, opacity: 0, fog: false, depthWrite: false }));
}
export function makeMoon() {
  const s = new THREE.Mesh(new THREE.CircleGeometry(60, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6), transparent: true, opacity: 0, fog: false, depthWrite: false }));
  return s;
}

export function makeSkyWater(tx) {
  const sky = new Sky(); sky.scale.setScalar(10000);
  const water = new Water(new THREE.PlaneGeometry(4000, 4000), {
    textureWidth: 512, textureHeight: 512, waterNormals: tx.waterN, sunDirection: new THREE.Vector3(), sunColor: 0xffffff,
    waterColor: 0x0b5466, distortionScale: .8, fog: true, alpha: 1
  });
  water.rotation.x = -Math.PI / 2; water.material.uniforms.size.value = 1.2;
  return { sky, water };
}
export { THREE };
