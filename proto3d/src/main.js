import * as S from './scene.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { startUI } from './ui.js';
const { THREE } = S;

const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
let Q = +(localStorage.getItem('p3q') ?? (coarse ? 1 : 2)); // 0 low, 1 balanced, 2 high

/* ---------- renderer ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
} catch (e) { $('#nogl').hidden = false; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('#stage').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, .5, 20000);
camera.position.set(0, 4.2, 26);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 3.2, -4); controls.enableDamping = true; controls.dampingFactor = .06;
controls.minDistance = 10; controls.maxDistance = 80; controls.maxPolarAngle = Math.PI / 2 - .04; controls.enablePan = false;
controls.autoRotate = !reduce; controls.autoRotateSpeed = .25;

/* ---------- world ---------- */
const tx = S.makeTextures(Q);
const { sky, water } = S.makeSkyWater(tx); scene.add(sky, water);
const terrain = S.makeTerrain(tx); scene.add(terrain);
const house = S.makeHouse(tx); scene.add(house);
const props = S.makeProps(tx); scene.add(props.G);
const hillPalms = S.makePalmInstances(Q ? 260 : 120, () => { const x = -230 + S.rnd() * 460, z = -150 + S.rnd() * 150, d = S.shoreZ(x) - z, h = S.groundH(x, z); return d > 26 && h > 1.4 && h < 30 && !(Math.abs(x) < 16 && Math.abs(z + 4) < 9) ? [x, h, z] : null; });
scene.add(hillPalms);
const heroes = [[-12, -1.5, 9, 1.8], [-15.5, 1.5, 7.5, 2.4], [13, -1, 8.5, -1.6], [17.5, 2.5, 7, -2.2], [-24, 3, 8, 1.2]].map(([x, z, h, l]) => { const p = S.heroPalm(h, l); p.position.set(x, S.groundH(x, z) - .1, z); p.rotation.y = S.rnd() * .6 - .3; scene.add(p); return p; });
const hy = 1.0 + 5.3;
const strings = [S.makeStrings(new THREE.Vector3(-5, hy, -.9), new THREE.Vector3(-12, S.groundH(-12, -1.5) + 6.5, -1.5), 16, 1.2), S.makeStrings(new THREE.Vector3(5, hy, -.9), new THREE.Vector3(13, S.groundH(13, -1) + 6.2, -1), 16, 1.2), S.makeStrings(new THREE.Vector3(-6.4, 4.4, 1.6), new THREE.Vector3(6.4, 4.4, 1.6), 22, .9)];
strings.forEach(s => scene.add(s.line, s.flags, s.bulbs));
const people = S.makePeople(14); scene.add(people.body, people.head);
const boats = S.makeBoats(); scene.add(boats.G);
const birds = S.makeBirds(18); scene.add(birds.im);
const clouds = S.makeClouds(); scene.add(clouds);
const rain = S.makeRain(Q ? 6000 : 2500); scene.add(rain);
const stars = S.makeStars(); scene.add(stars);
const moon = S.makeMoon(); scene.add(moon);

/* ---------- lights ---------- */
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true;
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -18; sun.shadow.camera.far = 220;
sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
sun.target.position.set(0, 0, -2); scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x6b5a3a, .9); scene.add(hemi);
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(), envSky = new (sky.constructor)(); envSky.scale.setScalar(900); envScene.add(envSky);
const envFill = new THREE.HemisphereLight(0xffffff, 0x000000, 0); envScene.add(envFill);
let envRT = null;

/* ---------- post-processing ---------- */
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
/* volumetric light: radial scattering of bright, unoccluded sky toward the light's screen position */
const rays = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, lp: { value: new THREE.Vector2(.5, .5) }, k: { value: .5 }, tint: { value: new THREE.Color(1, .8, .6) }, on: { value: 1 } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec2 lp;uniform float k,on;uniform vec3 tint;varying vec2 vUv;
  void main(){vec4 c=texture2D(tDiffuse,vUv);if(k<.01||on<.5){gl_FragColor=c;return;}
   vec2 d=(vUv-lp)*(1./48.)*.96;vec2 uv=vUv;float w=1.,acc=0.;
   for(int i=0;i<48;i++){uv-=d;vec3 s=texture2D(tDiffuse,uv).rgb;float l=dot(s,vec3(.3,.55,.15));acc+=smoothstep(3.5,9.,l)*w;w*=.955;}
   acc/=48.;float fall=1.-smoothstep(.0,.9,distance(vUv,lp));gl_FragColor=vec4(c.rgb+tint*acc*k*1.6*fall,1.);}`
});
composer.addPass(rays);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .4, .6, .9); composer.addPass(bloom);
composer.addPass(new OutputPass());
/* colour grading: lift / gamma / gain, saturation, contrast, split toning, vignette, grain */
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, lift: { value: new THREE.Vector3() }, gam: { value: new THREE.Vector3(1, 1, 1) }, gain: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 }, con: { value: 1 }, sh: { value: new THREE.Color(0) }, hi: { value: new THREE.Color(0) }, vig: { value: .3 }, grain: { value: .035 }, t: { value: 0 } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 lift,gam,gain,sh,hi;uniform float sat,con,vig,grain,t;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;c=gain*(c+lift*(1.-c));c=pow(max(c,0.),1./gam);
   float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,sat);c=(c-.5)*con+.5;
   c+=sh*(1.-smoothstep(0.,.55,l))*.5+hi*smoothstep(.45,1.,l)*.5;
   vec2 q=vUv-.5;c*=1.-vig*dot(q,q)*2.2;c+=(h(vUv*vec2(1717.,913.)+t)-.5)*grain;gl_FragColor=vec4(clamp(c,0.,1.),1.);}`
});
composer.addPass(grade);

/* ---------- moods ---------- */
const hx = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const MOODS = {
  day: { el: 52, az: 35, lel: 52, laz: 35, turb: 4, ray: 1.3, mie: .004, mg: .8, exp: 0.42, sun: [1, .96, .88], sunI: 3.4, hs: hx(0xbfe3ff), hg: hx(0x6b5a3a), hI: 0.45, fog: hx(0xc5dbea), fogD: .0016, win: 0, lamp: 0, bl: [.28, .5, .95], rays: .18, rt: [1, .95, .85], lift: [0, 0, .01], gam: [1, 1, 1], gain: [1.03, 1, .97], sat: 1.12, con: 1.05, sh: [0, .0, .03], hi: [.02, .01, 0], vig: .28, wc: hx(0x0b5466), cl: [1, 1, 1], rain: 0, star: 0, envI: 0.4 },
  golden: { el: 9, az: 200, lel: 9, laz: 200, turb: 8, ray: 2.6, mie: .008, mg: .93, exp: 0.45, sun: [1, .68, .4], sunI: 3, hs: hx(0xffc49a), hg: hx(0x5a4030), hI: 0.35, fog: hx(0xe7b48d), fogD: .0017, win: .22, lamp: .3, bl: [.45, .55, 2.2], rays: .55, rt: [1, .7, .42], lift: [.02, .005, 0], gam: [1, .98, .95], gain: [1.08, .98, .86], sat: 1.15, con: 1.06, sh: [.0, .01, .05], hi: [.06, .02, -.03], vig: .34, wc: hx(0x174a58), cl: [1, .82, .7], rain: 0, star: 0, envI: 0.45 },
  dusk: { el: .8, az: 205, lel: 3, laz: 205, turb: 10, ray: 3.5, mie: .01, mg: .95, exp: .62, sun: [1, .45, .32], sunI: 1.2, hs: hx(0xb48cc8), hg: hx(0x3a2c38), hI: .5, fog: hx(0x8c6f8f), fogD: .003, win: 1.0, lamp: 1.0, bl: [.85, .7, .7], rays: .5, rt: [1, .5, .4], lift: [.02, 0, .03], gam: [1, .96, 1.02], gain: [1.03, .94, 1.02], sat: 1.12, con: 1.04, sh: [.02, 0, .07], hi: [.06, .02, 0], vig: .4, wc: hx(0x1b3346), cl: [.95, .66, .7], rain: 0, star: .25, envI: 0.5 },
  night: { el: -8, az: 120, lel: 34, laz: 140, turb: 2, ray: .5, mie: .003, mg: .8, exp: 1.0, sun: [.55, .66, 1], sunI: .55, hs: hx(0x31477e), hg: hx(0x0c0c18), hI: .32, fog: hx(0x0d1426), fogD: .0028, win: 0.9, lamp: 1.1, bl: [.7, .55, .7], rays: .22, rt: [.6, .7, 1], lift: [0, .01, .04], gam: [.98, 1, 1.04], gain: [.96, 1, 1.08], sat: 1.05, con: 1.08, sh: [0, .01, .08], hi: [.05, .03, 0], vig: .5, wc: hx(0x08182a), cl: [.25, .3, .45], rain: 0, star: 1, envI: .35 },
  storm: { el: 32, az: 150, lel: 40, laz: 150, turb: 20, ray: .2, mie: .05, mg: .7, exp: .36, sun: [.75, .8, .85], sunI: .55, hs: hx(0x8a96a4), hg: hx(0x2f3336), hI: 0.7, fog: hx(0x5f6a74), fogD: .011, win: 1, lamp: .8, bl: [.3, .5, .9], rays: 0, rt: [1, 1, 1], lift: [0, .01, .02], gam: [1, 1, 1.02], gain: [.94, 1, 1.04], sat: .7, con: 1.1, sh: [0, .02, .05], hi: [0, 0, .02], vig: .45, wc: hx(0x1e3842), cl: [.42, .46, .52], rain: 1, star: 0, envI: 0.5 }
};
let cur = structuredClone(MOODS.day), target = MOODS.day, moodName = 'day', envDirty = 2, envT = 0, flash = 0;
const lerpM = (a, b, k) => { for (const key in b) { if (Array.isArray(b[key])) a[key] = a[key].map((v, i) => v + (b[key][i] - v) * k); else a[key] += (b[key] - a[key]) * k; } };
export function setMood(m, instant) { target = MOODS[m]; moodName = m; if (instant) { cur = structuredClone(target); } envDirty = 2; document.body.dataset.mood = m; }
const dirFrom = (el, az) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(az));

const winMats = house.userData.win.map(m => m.material);
function applyMood(dt) {
  const settling = Math.abs(cur.el - target.el) > .05 || Math.abs(cur.exp - target.exp) > .002;
  lerpM(cur, target, 1 - Math.exp(-dt * 1.8));
  const sd = dirFrom(cur.el, cur.az), ld = dirFrom(cur.lel, cur.laz);
  for (const U of [sky.material.uniforms, envSky.material.uniforms]) {
    U.turbidity.value = cur.turb; U.rayleigh.value = cur.ray; U.mieCoefficient.value = cur.mie; U.mieDirectionalG.value = cur.mg; U.sunPosition.value.copy(sd);
  }
  renderer.toneMappingExposure = cur.exp + flash * 1.5;
  sun.color.setRGB(...cur.sun); sun.intensity = cur.sunI; sun.position.copy(ld).multiplyScalar(120).add(sun.target.position);
  hemi.color.setRGB(...cur.hs); hemi.groundColor.setRGB(...cur.hg); hemi.intensity = cur.hI + flash * 4;
  scene.fog = scene.fog || new THREE.FogExp2(0xffffff, .002); scene.fog.color.setRGB(...cur.fog); scene.fog.density = cur.fogD;
  const wu = water.material.uniforms; wu.sunDirection.value.copy(ld); wu.sunColor.value.setRGB(...cur.sun).multiplyScalar(cur.el < 0 ? .7 : 1); wu.waterColor.value.setRGB(...cur.wc);
  winMats.forEach((m, i) => { m.emissiveIntensity = cur.win * (i % 3 === 1 ? .55 : 1); });
  house.userData.sign.material.emissiveIntensity = cur.win * .35; house.userData.pool.material.emissiveIntensity = .1 + cur.win * .5;
  props.lamps.forEach(l => { l.L.intensity = cur.lamp * 14; l.b.material.color.setRGB(1 + cur.lamp * 3, .75 + cur.lamp * 2, .45 + cur.lamp); });
  strings.forEach(s => { s.bulbs.material.color.setRGB(.9 + cur.lamp * 3, .8 + cur.lamp * 2, .6 + cur.lamp); });
  bloom.strength = cur.bl[0]; bloom.radius = cur.bl[1]; bloom.threshold = cur.bl[2];
  const g = grade.uniforms; g.lift.value.set(...cur.lift); g.gam.value.set(...cur.gam); g.gain.value.set(...cur.gain); g.sat.value = cur.sat; g.con.value = cur.con; g.sh.value.setRGB(...cur.sh); g.hi.value.setRGB(...cur.hi); g.vig.value = cur.vig;
  clouds.userData.mat.color.setRGB(...cur.cl); rain.material.uniforms.op.value = cur.rain; stars.material.opacity = cur.star;
  moon.material.opacity = cur.star; moon.position.copy(ld).multiplyScalar(2600); moon.lookAt(camera.position);
  // the light used for the rays: sun by day, moon by night
  const lw = (cur.el > 0 ? sd : ld).clone().multiplyScalar(5000).add(camera.position).project(camera);
  rays.uniforms.lp.value.set(lw.x * .5 + .5, lw.y * .5 + .5); rays.uniforms.on.value = lw.z < 1 ? 1 : 0; rays.uniforms.k.value = cur.rays; rays.uniforms.tint.value.setRGB(...cur.rt);
  envT -= dt; if ((settling && envT <= 0) || envDirty) { if (!settling) envDirty = Math.max(0, envDirty - 1); envT = .6; envRT && envRT.dispose(); envRT = pmrem.fromScene(envScene, 0, .1, 2000); scene.environment = envRT.texture; }
  scene.environmentIntensity = cur.envI;
}

/* ---------- quality ---------- */
function resize() {
  const w = innerWidth, h = innerHeight, pr = Q === 2 ? Math.min(devicePixelRatio, 2) : Q === 1 ? Math.min(devicePixelRatio, 1.25) : .8;
  renderer.setPixelRatio(pr); renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w < h ? 58 : 42; camera.updateProjectionMatrix();
  bloom.resolution.set(w * pr / (Q === 2 ? 1 : 2), h * pr / (Q === 2 ? 1 : 2));
}
export function setQuality(q) {
  Q = q; localStorage.setItem('p3q', q);
  const ms = q === 2 ? 2048 : q === 1 ? 1024 : 512; sun.shadow.mapSize.set(ms, ms); sun.shadow.map?.dispose(); sun.shadow.map = null;
  renderer.shadowMap.enabled = q > 0; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  water.material.uniforms.distortionScale.value = q ? .8 : .5;
  resize();
}
addEventListener('resize', resize);

/* ---------- camera path for the year playback ---------- */
const KEYS = [
  [[0, 4.2, 26], [0, 3.2, -4]], [[-20, 3.2, 17], [0, 3.6, -4]], [[-8, 1.6, 11], [2, 3, -4]], [[-2, 2.4, 7.5], [0, 2.4, -1]],
  [[14, 6, 16], [0, 3, -4]], [[24, 10, 4], [0, 3, -4]], [[10, 2.2, 10], [-3, 3.2, -4]], [[0, 26, 34], [0, 0, -10]],
  [[-16, 8, 12], [0, 4, -4]], [[-6, 3, 15], [0, 4.6, -4]], [[8, 3.6, 13], [0, 3.6, -4]], [[0, 7.5, 20], [0, 5, -4]], [[0, 4.2, 26], [0, 3.2, -4]]
];
const camPos = new THREE.CatmullRomCurve3(KEYS.map(k => new THREE.Vector3(...k[0]))), camTgt = new THREE.CatmullRomCurve3(KEYS.map(k => new THREE.Vector3(...k[1])));
let path = null; // {t0,dur}
export function camFly(t0, dur) { path = { t0, dur }; controls.enabled = false; controls.autoRotate = false; }
export function camFree() { path = null; controls.enabled = true; controls.autoRotate = !reduce; }
export function lightning() { flash = 1; }

/* ---------- loop ---------- */
const clock = new THREE.Clock(); let fpsN = 0, fpsT = 0, fps = 60;
function frame() {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  if (path) {
    let k = Math.min(1, (performance.now() - path.t0) / path.dur); k = k * k * (3 - 2 * k) * .0 + k;
    if (reduce) k = Math.floor(k * 12) / 12;
    const tg = camTgt.getPoint(k), ps = camPos.getPoint(k); if (camera.aspect < 1) ps.sub(tg).multiplyScalar(1.7).add(tg); ps.y = Math.max(ps.y, 1.2);
    camera.position.copy(ps); camera.lookAt(tg); controls.target.copy(tg);
  } else controls.update();
  if (moodName === 'storm' && Math.random() < dt * .25) flash = 1;
  flash = Math.max(0, flash - dt * 3.5);
  applyMood(dt);
  water.material.uniforms.time.value += dt * (moodName === 'storm' ? 1.4 : .55);
  rain.material.uniforms.t.value = t; rain.position.set(camera.position.x, 0, camera.position.z);
  heroes.forEach((p, i) => { const c = p.userData.crown, w = moodName === 'storm' ? 3 : 1; c.rotation.z = Math.sin(t * (1.1 + i * .1) + i) * .04 * w; c.rotation.x = Math.sin(t * .8 + i * 2) * .03 * w; });
  boats.boats.forEach(b => { b.b.position.y = Math.sin(t * 1.2 + b.ph) * .15; b.b.rotation.z = Math.sin(t * .9 + b.ph) * .05 * (moodName === 'storm' ? 3 : 1); });
  S.updatePeople(people, t, dt); S.updateBirds(birds, t, dt);
  clouds.children.forEach((c, i) => { c.position.x += dt * (1 + i % 3) * (moodName === 'storm' ? 4 : 1); if (c.position.x > 460) c.position.x = -460; });
  grade.uniforms.t.value = t % 10;
  composer.render(dt);
  fpsN++; fpsT += dt; if (fpsT > 1) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(frame);
}
setQuality(Q); setMood('golden', true);
requestAnimationFrame(frame);
startUI({ setMood, setQuality, camFly, camFree, lightning, getQ: () => Q, mood: () => moodName });
window.__p3 = { setMood, setQuality, camFly, camFree, fps: () => fps, ready: true, renderer };
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('load').classList.add('off')));
