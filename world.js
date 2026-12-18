// 3Dの つみき：ばらばらにする・しるしを つける・かめら
import * as THREE from './vendor/three.module.min.js';
import { VIEW } from './data.js';

const R = Math.PI / 180;
export const ease = {
  out: (t) => 1 - (1 - t) ** 3,
  inOut: (t) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2,
  drop: (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375; },
};
export const PAINT = { ki: '#f3cf98', aka: '#ef4a3d', ao: '#3f8fe6', kiiro: '#ffc928', midori: '#4fb64c', daidai: '#ff8a2a', murasaki: '#a06ad8', momo: '#ff7fae', mizu: '#3fc6d8' };

// かどの まるい はこ（ふつうの はこの てんを まるく よせる）
function roundedBox(size = .962, r = .09, m = 3) {
  const S = 2 * m + 1, g = new THREE.BoxGeometry(1, 1, 1, S, S, S), p = g.attributes.position, nr = g.attributes.normal, h = .5, k0 = h - r;
  const map = (c) => { const k = Math.round((c + h) * S); return k <= m ? -h + (k / m) * r : k0 + ((k - m - 1) / m) * r; };
  const q = new THREE.Vector3(), i = new THREE.Vector3(), d = new THREE.Vector3();
  for (let a = 0; a < p.count; a++) {
    q.set(map(p.getX(a)), map(p.getY(a)), map(p.getZ(a))); i.copy(q).clampScalar(-k0, k0); d.subVectors(q, i).normalize();
    q.copy(i).addScaledVector(d, r).multiplyScalar(size); p.setXYZ(a, q.x, q.y, q.z); nr.setXYZ(a, d.x, d.y, d.z);
  }
  return g;
}

const NUM = 'ぜろ いち に さん よん ご ろく なな はち きゅう じゅう じゅういち じゅうに じゅうさん じゅうよん じゅうご じゅうろく じゅうなな じゅうはち じゅうきゅう にじゅう'.split(' ');
export const yomi = (n) => NUM[n] || String(n);

export class World {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(20, 1, .5, 400); this.w = 1; this.h = 1;
    this.scene.add(new THREE.HemisphereLight(0xfff3e2, 0x9c7a58, 1.35));
    const key = (this.key = new THREE.DirectionalLight(0xffffff, 2.3)); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .025; key.shadow.radius = 3;
    Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 70 }); this.scene.add(key, key.target);
    this.fill = new THREE.DirectionalLight(0xe8f0ff, .55); this.scene.add(this.fill, this.fill.target);
    // ゆか（まるく ぼかした もくめの たな）
    const tl = new THREE.TextureLoader(), floorTex = tl.load('tex/floor.webp', () => this.touch()); floorTex.colorSpace = THREE.SRGBColorSpace; floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(5, 5); floorTex.anisotropy = 4;
    const fade = document.createElement('canvas'); fade.width = fade.height = 256; const fx = fade.getContext('2d'), gr = fx.createRadialGradient(128, 128, 40, 128, 128, 128); gr.addColorStop(0, '#fff'); gr.addColorStop(.55, '#fff'); gr.addColorStop(1, '#000'); fx.fillStyle = gr; fx.fillRect(0, 0, 256, 256);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshStandardMaterial({ map: floorTex, alphaMap: new THREE.CanvasTexture(fade), transparent: true, roughness: .8, color: 0xd9b48a }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.scene.add(this.floor);
    this.wood = tl.load('tex/wood.webp', () => this.touch()); this.wood.colorSpace = THREE.SRGBColorSpace; this.wood.wrapS = this.wood.wrapT = THREE.RepeatWrapping;
    this.geo = roundedBox();
    this.root = new THREE.Group(); this.scene.add(this.root); this.layers = []; this.cubes = []; this.side = 1; this.spread = 0; this.offs = []; this.target = [];
    this.view = { c: new THREE.Vector3(0, 1, 0), d: 30 }; this.tweens = new Set(); this.ray = new THREE.Raycaster(); this.stickers = new Map(); this.idle = null;
    this.setSide(1); this.loop = this.loop.bind(this); this.raf = 0; this.off = false;
  }

  /* ───── かめらの むき ───── */
  basis() {
    const y = VIEW.yaw * this.side * R, p = this.pitch * R, v = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), v).normalize(), up = new THREE.Vector3().crossVectors(v, right);
    return { v, right, up };
  }
  setSide(s) {
    this.side = s; this.pitch = VIEW.pitch;
    this.key.position.set(-5 * s, 14, 9); this.fill.position.set(9 * s, 4, -3); this.touch();
  }

  /* ───── つみきを ならべる ───── */
  build(h, { color = 'ki', colors = null, hid = [] } = {}) {
    this.clear(); const D = h.length, W = h[0].length, H = Math.max(...h.flat()), hidden = new Set(hid.map((c) => c.join()));
    this.size = { W, D, H };
    for (let k = 0; k < H; k++) { const g = new THREE.Group(); this.layers.push(g); this.root.add(g); this.offs.push(0); this.target.push(0); }
    let n = 0;
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) for (let k = 0; k < h[j][i]; k++) {
      const tex = this.wood.clone(); tex.needsUpdate = true; tex.offset.set(Math.random(), Math.random()); tex.repeat.set(.45, .45); tex.rotation = Math.random() < .5 ? 0 : Math.PI / 2;
      const col = new THREE.Color(PAINT[colors ? colors[n++ % colors.length] : color] || color);
      const m = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ color: col, map: tex, roughness: .62, metalness: 0, emissive: 0x000000 }));
      m.castShadow = m.receiveShadow = true; m.position.set(i - (W - 1) / 2, k + .5, j - (D - 1) / 2);
      const c = { mesh: m, i, k, j, hidden: hidden.has([i, k, j].join()) }; m.userData.cube = c; this.layers[k].add(m); this.cubes.push(c);
    }
    this.spread = 0; this.touch(); return this.cubes;
  }
  clear() {
    this.unmarkAll(); for (const c of this.cubes) { c.mesh.material.map.dispose(); c.mesh.material.dispose(); }
    this.layers.forEach((g) => this.root.remove(g)); this.layers = []; this.cubes = []; this.offs = []; this.target = []; this.spread = 0;
  }

  /* ───── かいごとに ばらばら ───── */
  // ひとつ うえの かいが、したの かいに かさならない ところまで あげる
  spreadOffsets() {
    const { up } = this.basis(), lo = [], hi = [], out = [0];
    this.layers.forEach((g, k) => { let a = Infinity, b = -Infinity; for (const m of g.children) for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) { const d = (m.position.x + x) * up.x + (k + .5 + y) * up.y + (m.position.z + z) * up.z; a = Math.min(a, d); b = Math.max(b, d); } lo.push(a); hi.push(b); });
    for (let k = 1; k < this.layers.length; k++) out.push(out[k - 1] + Math.max(0, (hi[k - 1] - lo[k] + .55) / up.y));
    return out;
  }
  async explode(on, dur = .9) {
    const to = on ? this.spreadOffsets() : this.offs.map(() => 0), from = [...this.offs]; this.target = to; this.spread = on ? 1 : 0;
    if (!dur) { this.offs = to; this.place(); return; }
    await this.tween(dur, (t) => { this.offs = from.map((f, k) => f + (to[k] - f) * t); this.place(); }, on ? ease.back : ease.drop);
  }
  place() { this.layers.forEach((g, k) => { g.position.y = this.offs[k]; }); this.touch(); }
  // かいの なまえを だす ばしょ（ひだりに たてに ならべる）
  labelPoints(offs = this.target) {
    const { right, up } = this.basis(); let a = Infinity;
    for (const c of this.cubes) for (const x of [-.5, .5]) for (const z of [-.5, .5]) a = Math.min(a, (c.mesh.position.x + x) * right.x + (c.mesh.position.z + z) * right.z);
    return this.layers.map((g, k) => { let lo = Infinity, hi = -Infinity; for (const m of g.children) for (const y of [-.5, .5]) for (const x of [-.5, .5]) for (const z of [-.5, .5]) { const d = (m.position.x + x) * up.x + (k + .5 + y + offs[k]) * up.y + (m.position.z + z) * up.z; lo = Math.min(lo, d); hi = Math.max(hi, d); } return right.clone().multiplyScalar(a - .25).addScaledVector(up, (lo + hi) / 2); });
  }

  /* ───── かめら ───── */
  corners(offs = this.target) {
    const P = []; for (const c of this.cubes) for (const x of [-.5, .5]) for (const y of [-.5, .5]) for (const z of [-.5, .5]) P.push(new THREE.Vector3(c.mesh.position.x + x, c.k + .5 + y + (offs[c.k] || 0), c.mesh.position.z + z)); return P;
  }
  // ぜんぶが がめんに はいる かめら。pad: [うえ, みぎ, した, ひだり]（がめんの わりあい）
  fit(P, pad = [.08, .08, .08, .08], extra = []) {
    const { v, right, up } = this.basis(), aspect = this.w / this.h, tV = Math.tan(this.cam.fov * R / 2), tH = tV * aspect; P = [...P, ...extra];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, e0 = Infinity;
    for (const p of P) { const a = p.dot(right), b = p.dot(up); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); e0 = Math.min(e0, p.dot(v)); }
    // あいている ぶんだけ まんなかを ずらす
    const sx = 1 - pad[1] - pad[3], sy = 1 - pad[0] - pad[2], am = (a0 + a1) / 2, bm = (b0 + b1) / 2;
    let dist = 0; for (const p of P) { const e = p.dot(v) - e0; dist = Math.max(dist, e + Math.abs(p.dot(right) - am) / (tH * sx) * 1.02, e + Math.abs(p.dot(up) - bm) / (tV * sy) * 1.02); }
    const sh = (pad[1] - pad[3]) / 2, sv = (pad[0] - pad[2]) / 2;
    const c = right.clone().multiplyScalar(am + sh * 2 * tH * dist).addScaledVector(up, bm + sv * 2 * tV * dist).addScaledVector(v, e0);
    return { c, d: dist };
  }
  look(view, dur = 0) {
    this.camT && this.tweens.delete(this.camT);
    if (!dur) { this.view = { c: view.c.clone(), d: view.d }; this.touch(); return Promise.resolve(); }
    const c0 = this.view.c.clone(), d0 = this.view.d;
    const p = this.tween(dur, (t) => { this.view = { c: c0.clone().lerp(view.c, t), d: d0 + (view.d - d0) * t }; }, ease.inOut); this.camT = this.lastT; return p;
  }
  applyCam() { const { v } = this.basis(); this.cam.position.copy(this.view.c).addScaledVector(v, this.view.d); this.cam.lookAt(this.view.c); this.cam.updateMatrixWorld(); }
  resize(w, h) { this.w = Math.max(1, w); this.h = Math.max(1, h); this.renderer.setSize(this.w, this.h, false); this.cam.aspect = this.w / this.h; this.cam.updateProjectionMatrix(); this.touch(); }
  project(p) { this.applyCam(); const q = p.clone().project(this.cam); return [(q.x + 1) / 2 * this.w, (1 - q.y) / 2 * this.h]; }
  pick(x, y) {
    this.applyCam(); this.ray.setFromCamera(new THREE.Vector2(x / this.w * 2 - 1, 1 - y / this.h * 2), this.cam);
    const hit = this.ray.intersectObjects(this.cubes.map((c) => c.mesh), false)[0]; if (!hit) return null;
    const n = hit.face.normal, ax = Math.abs(n.x) > Math.abs(n.y) ? (Math.abs(n.x) > Math.abs(n.z) ? 'x' : 'z') : Math.abs(n.y) > Math.abs(n.z) ? 'y' : 'z';
    const dir = new THREE.Vector3(); dir[ax] = Math.sign(n[ax]); return { cube: hit.object.userData.cube, dir };
  }

  /* ───── しるし ───── */
  sticker(num, kind) {
    const k = num + kind; this.stex = this.stex || new Map(); if (this.stex.has(k)) return this.stex.get(k);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), C = { mark: ['#fff', '#1d7fe0', '#1d7fe0'], count: ['#fffbe6', '#ffb400', '#3a2d22'], hide: ['#ff5d9e', '#fff', '#fff'] }[kind];
    x.beginPath(); x.arc(64, 64, 56, 0, 7); x.fillStyle = C[0]; x.fill(); x.lineWidth = 11; x.strokeStyle = C[1]; x.stroke();
    x.fillStyle = C[2]; x.font = `900 ${num > 9 ? 60 : 74}px "Zen Maru Gothic","Hiragino Maru Gothic ProN",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(num, 64, 69);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; this.stex.set(k, t); return t;
  }
  mark(cube, num, kind = 'mark', dir = new THREE.Vector3(0, 1, 0)) {
    this.unmark(cube); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sticker(num, kind), depthTest: false, depthWrite: false }));
    s.renderOrder = 10; s.position.copy(dir).multiplyScalar(.5); s.scale.setScalar(.01); cube.mesh.add(s); this.stickers.set(cube, s);
    const big = kind === 'mark' ? .56 : .62; this.tween(.32, (t) => { s.scale.setScalar(Math.max(.01, big * t)); }, ease.back);
  }
  unmark(cube) { const s = this.stickers.get(cube); if (!s) return; s.material.dispose(); cube.mesh.remove(s); this.stickers.delete(cube); this.touch(); }
  unmarkAll() { [...this.stickers.keys()].forEach((c) => this.unmark(c)); }
  glow(cube, on) { cube.mesh.material.emissive.set(on ? 0xff4f95 : 0x000000); cube.mesh.material.emissiveIntensity = on ? .28 : 0; this.touch(); }
  hop(cube, h = .22, dur = .32) { const m = cube.mesh, y0 = cube.k + .5; return this.tween(dur, (t) => { m.position.y = y0 + Math.sin(t * Math.PI) * h; }); }

  /* ───── うごき ───── */
  tween(dur, fn, e = ease.inOut) { return new Promise((res) => { const tw = { t0: performance.now(), dur: dur * 1000, fn, e, res }; this.tweens.add(tw); this.lastT = tw; this.touch(); }); }
  stop() { for (const t of this.tweens) t.res(); this.tweens.clear(); }
  touch() { if (!this.raf) this.raf = requestAnimationFrame(this.loop); }
  loop(now) {
    this.raf = 0; if (this.off) return;
    for (const tw of [...this.tweens]) { const t = Math.min(1, (now - tw.t0) / tw.dur); tw.fn(tw.e(t)); if (t >= 1) { this.tweens.delete(tw); tw.res(); } }
    if (this.idle) this.idle(now);
    this.applyCam(); this.key.target.position.copy(this.view.c).setY(0);
    this.key.position.set(-5 * this.side, 14, 9).add(this.key.target.position); this.fill.target.position.copy(this.key.target.position);
    this.renderer.render(this.scene, this.cam); this.onFrame && this.onFrame();
    if (this.tweens.size || this.idle) this.touch();
  }
}
