import * as THREE from './vendor/three.module.min.js';
import { World, PAINT, yomi } from './world.js';
import { LEVELS } from './data.js';

const $ = (s) => document.querySelector(s);
const el = (cls, parent, tag = 'div') => { const e = document.createElement(tag); e.className = cls; parent && parent.append(e); return e; };
const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* つかえなくても うごく */ } } };
const PEEK = 5600; // ばらばらに なっている じかん（ミリびょう）

/* ───────── おと ───────── */
let soundOn = store.get('tsumiki-sound') !== 'off', ac = null, voice = null, noise = null;
function unlock() { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); } if (ac && ac.state !== 'running') ac.resume(); }
function tone(f0, t, d, { type = 'sine', vol = .2, to = f0 } = {}) {
  if (!ac || !soundOn) return; const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t;
  o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(to, s + d); g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + .012); g.gain.exponentialRampToValueAtTime(.0001, s + d); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + d + .03);
}
// きの つみきが あたる「こつん」
function knock(t = 0, f = 1, vol = .5) {
  if (!ac || !soundOn) return; const s = ac.currentTime + t;
  if (!noise) { noise = ac.createBuffer(1, ac.sampleRate * .2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
  const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 1900 * f; bp.Q.value = 3.5;
  g.gain.setValueAtTime(vol, s); g.gain.exponentialRampToValueAtTime(.0001, s + .09); n.connect(bp).connect(g).connect(ac.destination); n.start(s); n.stop(s + .12);
  tone(760 * f, t, .07, { type: 'triangle', vol: vol * .45, to: 560 * f });
}
const SCALE = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319, 1397, 1568, 1760, 1976, 2093, 2349];
const sfx = {
  tap: () => tone(620, 0, .09, { vol: .12, to: 880 }), knock, ready: () => [523, 659, 784].forEach((f, i) => tone(f, i * .07, .16, { vol: .11 })),
  mark: (k) => { knock(0, 1.25, .35); tone(SCALE[(k - 1) % SCALE.length], .02, .2, { type: 'triangle', vol: .12 }); },
  count: (k, hid) => { tone(SCALE[k % SCALE.length], 0, .22, { type: hid ? 'square' : 'triangle', vol: hid ? .06 : .13 }); knock(0, 1.4, .22); },
  up: () => { tone(260, 0, .45, { vol: .12, to: 780 }); [0, .12, .24, .36].forEach((t, i) => knock(t, 1.2 + i * .1, .18)); },
  land: (n) => { for (let i = 0; i < n; i++) knock(.2 + i * .09, .9 - i * .05, .45); },
  good: () => { tone(988, 0, .28, { vol: .22 }); tone(784, .2, .55, { vol: .22 }); [523, 659, 784, 1047].forEach((f, i) => tone(f, .7 + i * .1, i === 3 ? .6 : .15, { type: 'triangle', vol: .22 })); },
  bad: () => { tone(330, 0, .22, { type: 'triangle', vol: .2, to: 300 }); tone(262, .24, .45, { type: 'triangle', vol: .2, to: 196 }); },
  fan: () => [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i * .14, i === 7 ? .9 : .16, { type: 'triangle', vol: .22 })),
  ask: () => tone(880, 0, .18, { vol: .1, to: 1180 }),
};
const synth = window.speechSynthesis, pickVoice = () => { const v = synth.getVoices().filter((x) => /^ja/i.test(x.lang)); voice = v.find((x) => /kyoko|o-?ren|nanami|google/i.test(x.name)) || v[0] || null; };
if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); }
function say(text, cut = true) { if (!synth || !soundOn) return; cut && synth.cancel(); const u = new SpeechSynthesisUtterance(text.replace(/ /g, '、')); u.lang = 'ja-JP'; if (voice) u.voice = voice; u.rate = .95; u.pitch = 1.25; synth.speak(u); }

/* ───────── がめん ───────── */
const canvas = $('#world'); let world = null;
try { world = new World(canvas); } catch (e) { console.error(e); $('#nogl').hidden = false; }
const quiz = $('#quiz');
const show = (id) => { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id)); ['#bad', '#sure'].forEach((s) => $(s).classList.remove('on')); $('#stamp').classList.remove('on'); };
function mount(sel) { const box = $(sel); box.prepend(canvas); world.off = false; world.resize(box.clientWidth, box.clientHeight); }
let level = 'easy', list = [], at = 0, run = 0, phase = 'idle', Q = null, home = null, labels = [], marks = [], told = false;
const COLORS = Object.keys(PAINT), QCOLORS = COLORS.filter((c) => c !== 'ki'); // つくえと にた いろは もんだいに つかわない
const pads = () => world.spread === 'layer' ? [.07, .05, .04, Math.min(.42, 92 / world.w)] : world.spread === 'col' ? [.1, .05, .04, .05] : [.12, .07, quiz.classList.contains('on') ? .2 : .07, .07];
const reset = () => { world.stop(); world.idle = null; world.root.position.y = 0; clearLabels(); marks = []; $('#clearBtn').hidden = true; $('#tip').hidden = true; quiz.classList.remove('peek', 'wow'); };
const fitNow = () => world.fit(world.corners(), pads());

/* ───────── たいとる ───────── */
async function title() {
  const my = ++run; synth && synth.cancel(); phase = 'title'; show('title'); mount('#titleStage'); reset();
  world.setSide(1); world.build([[2, 3, 2], [1, 2, 1], [0, 1, 1]], { colors: shuffle(COLORS) }); home = fitNow; world.look(home());
  for (let n = 0; my === run; n++) {
    const cols = n % 2 === 1, go = (on, d) => (cols ? world.explodeCols(on, d) : world.explode(on, d));
    await wait(2300); if (my !== run) return; const up = go(true, 1); world.look(home(), 1); sfx.up(); await up; if (my !== run) return;
    await wait(1700); if (my !== run) return; const down = go(false, .9); world.look(home(), .9); sfx.land(3); await down;
  }
}

/* ───────── もんだいの したく ───────── */
function prepare(raw, k, side = rnd(2) ? 1 : -1) {
  const W = raw.h[0].length;
  const h = side > 0 ? raw.h : raw.h.map((r) => [...r].reverse()), hid = side > 0 ? raw.hid : raw.hid.map(([i, a, j]) => [W - 1 - i, a, j]);
  return { h, hid, n: raw.n, side, color: QCOLORS[k % QCOLORS.length] };
}
function start(lv) {
  level = lv; const cs = shuffle(QCOLORS); list = shuffle(LEVELS[lv]).map((r, k) => ({ ...prepare(r, 0), color: cs[k % cs.length] })); at = 0;
  $('#dots').innerHTML = '<i></i>'.repeat(list.length); show('quiz'); question();
}
function choices(q) {
  const want = level === 'easy' ? 3 : 4, set = new Set([q.n]), seen = q.n - q.hid.length;
  if (seen !== q.n) set.add(seen); // みえている ぶんだけ かぞえた こたえ（よくある まちがい）
  for (const c of shuffle([q.n - 1, q.n + 1, q.n + 2, q.n - 2, q.n + 3])) if (set.size < want && c >= 1) set.add(c);
  return [...set].sort((a, b) => a - b);
}

async function question() {
  const my = ++run; Q = list[at]; phase = 'intro'; mount('#stage'); reset();
  [...$('#dots').children].forEach((d, i) => { d.className = i < at ? 'done' : i === at ? 'now' : ''; }); $('#dots').setAttribute('aria-label', `${list.length}もんちゅう ${at + 1}もんめ`);
  const tray = $('#tray'); tray.className = ''; tray.textContent = '';
  world.setSide(Q.side); world.build(Q.h, { color: Q.color, hid: Q.hid }); home = fitNow; world.look(home());
  // うえから すとんと おちてくる
  world.root.position.y = 4; await world.tween(.55, (t) => { world.root.position.y = 4 * (1 - t); }, (t) => t * t); if (my !== run) return; sfx.land(2); await world.tween(.16, (t) => { world.root.position.y = Math.sin(t * Math.PI) * .12; }); if (my !== run) return;
  say(told ? 'つみきは ぜんぶで いくつ？' : 'つみきは ぜんぶで いくつ あるかな？ かくれている つみきも かぞえてね');
  if (!told) { $('#tip').hidden = false; setTimeout(() => { if (my === run) $('#tip').hidden = true; }, 4200); } told = true;
  answer();
}

/* ───────── こたえる ───────── */
function answer() {
  const q = Q, tray = $('#tray'); phase = 'answer'; sfx.ready(); tray.textContent = ''; const cs = choices(q); tray.className = 'n' + cs.length;
  cs.forEach((n, k) => { const b = el('num', tray, 'button'); b.style.animationDelay = k * .07 + 's'; b.setAttribute('aria-label', `${n}こ`); b.innerHTML = `<b>${n}</b><span class="dots${n > 20 ? ' many' : ''}">${'<i></i>'.repeat(n)}</span>`; b.onclick = () => choose(n, b); });
}
function choose(n, b) {
  if (phase !== 'answer') return; if (n === Q.n) return correct(b);
  phase = 'bad'; const my = run; b.classList.add('shake', 'no'); sfx.bad(); $('#bad').classList.add('on'); say('ざんねん。もういっかい、かぞえてみよう！'); clearTimeout(choose.t); choose.t = setTimeout(() => closeBad(my), 1700);
}
function closeBad(my) {
  if (my !== run || phase !== 'bad') return; $('#bad').classList.remove('on'); document.querySelectorAll('.shake').forEach((c) => c.classList.remove('shake')); phase = 'answer';
  document.querySelectorAll('.hb').forEach((h) => { h.classList.remove('wiggle'); void h.offsetWidth; h.classList.add('wiggle'); setTimeout(() => h.classList.remove('wiggle'), 2000); });
}

/* ───────── しるし（たっちで ばんごう） ───────── */
function tapCube(hit) {
  const at0 = marks.findIndex((m) => m.cube === hit.cube);
  if (at0 >= 0) { world.unmark(hit.cube); marks.splice(at0, 1); marks.forEach((m, i) => { if (i >= at0) world.mark(m.cube, i + 1, 'mark', m.dir); }); sfx.tap(); }
  else { marks.push(hit); world.mark(hit.cube, marks.length, 'mark', hit.dir); world.hop(hit.cube, .12, .22); sfx.mark(marks.length); say(yomi(marks.length)); }
  $('#clearBtn').hidden = !marks.length; $('#tip').hidden = true;
}
$('#clearBtn').onclick = () => { if (!['answer', 'hint'].includes(phase)) return; sfx.tap(); world.unmarkAll(); marks = []; $('#clearBtn').hidden = true; };

/* ───────── ひんと1：かいごとに ばらばら／ひんと2：たての れつごとに ばらばら ───────── */
const HINT = { layer: { sub: '1かいずつ ばらばらに なるよ', say: '1かいずつ かぞえてみよう！' }, col: { sub: 'たてに 1れつずつ ばらばらに なるよ', say: 'たての れつごとに かぞえてみよう！' } };
let hintKind = 'layer';
function askHint(kind) { if (phase !== 'answer') return; unlock(); sfx.ask(); hintKind = kind; phase = 'sure'; $('#sureSub').textContent = HINT[kind].sub; $('#sure').classList.add('on'); say('ほんとうに みる？'); $('#sureNo').focus({ preventScroll: true }); }
$('#hintBtn').onclick = () => askHint('layer');
$('#hint2Btn').onclick = () => askHint('col');
$('#sureNo').onclick = () => { if (phase !== 'sure') return; sfx.tap(); $('#sure').classList.remove('on'); phase = 'answer'; synth && synth.cancel(); };
$('#sureYes').onclick = () => { if (phase !== 'sure') return; sfx.tap(); $('#sure').classList.remove('on'); peek(hintKind); };
const split = (kind, on, d) => (kind === 'col' ? world.explodeCols(on, d) : world.explode(on, d));
async function spread(kind, on, my) {
  if (on) { quiz.classList.add('peek'); await frame(); if (my !== run) return; relayout(true); }
  const p = split(kind, on, on ? 1 : .8); world.look(fitNow(), on ? 1 : .8); on ? sfx.up() : sfx.land(kind === 'col' ? 3 : world.layers.length); if (!on) clearLabels(); await p; if (my !== run) return;
  if (on) { if (kind === 'layer') layerLabels(); } else { quiz.classList.remove('peek'); await frame(); if (my !== run) return; relayout(true); }
}
async function peek(kind) {
  const my = run; phase = 'hint'; $('#tip').hidden = true; say(HINT[kind].say);
  await spread(kind, true, my); if (my !== run) return;
  const bar = $('#clock i'); bar.getAnimations?.().forEach((a) => a.cancel()); bar.animate?.([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: PEEK, easing: 'linear', fill: 'forwards' });
  await wait(PEEK); if (my !== run) return;
  await spread(kind, false, my); if (my !== run) return; phase = 'answer';
}
// がめんの うえの ふだ（3Dの ばしょに ついていく）
function label(html, at, cls = 'lbl', delay = 0) { const e = el(cls, $('#stage')); e.innerHTML = html; e.style.animationDelay = delay + 's'; labels.push({ e, at }); placeLabels(); return e; }
function layerLabels() { clearLabels(); world.layers.forEach((g, k) => label(`<b>${k + 1}</b>かい`, () => world.labelPoints(world.offs)[k], 'lbl', k * .08)); }
function placeLabels() { for (const l of labels) { const [x, y] = world.project(l.at()); l.e.style.transform = `translate(${x}px,${y}px)`; } }
function clearLabels() { labels.forEach((l) => l.e.remove()); labels = []; }
if (world) world.onFrame = placeLabels;

/* ───────── せいかい：いっしょに かぞえる ───────── */
async function correct(b) {
  const q = Q, my = run; phase = 'wow'; quiz.classList.add('wow'); b.classList.add('ok'); document.querySelectorAll('.num:not(.ok)').forEach((c) => c.classList.add('out'));
  sfx.good(); $('#dots').children[at].className = 'done'; say('せいかい！'); $('#stamp').classList.add('on'); confetti();
  await wait(1200); if (my !== run) return; $('#stamp').classList.remove('on'); world.unmarkAll(); marks = []; $('#clearBtn').hidden = true;
  const tray = $('#tray'); tray.className = 'win'; tray.innerHTML = '<p>いっしょに かぞえよう！</p>'; await frame(); if (my !== run) return; relayout(true);
  const p = world.explodeCols(true, 1); world.look(fitNow(), 1); sfx.up(); await p; if (my !== run) return; await wait(300);
  // たての れつ（はしら）ごとに、したから かぞえる。おくの れつの ひだりから
  let k = 0; const front = new THREE.Vector3(0, 0, 1);
  for (const pl of [...world.pills].sort((a, c) => a.j - c.j || a.i - c.i)) {
    for (const c of pl.cubes) {
      if (my !== run) return; k++; world.mark(c, k, c.hidden ? 'hide' : 'count', front); if (c.hidden) world.glow(c, true); world.hop(c, .2, .28); sfx.count(k - 1, c.hidden); await wait(q.n > 20 ? 170 : q.n > 12 ? 230 : 300);
    }
    label(`<b>${pl.cubes.length}</b>こ`, () => world.pillarTop(pl), 'plbl'); await wait(200);
  }
  if (my !== run) return; const hid = q.hid.length;
  tray.innerHTML = `<p>ぜんぶで <b>${q.n}</b>こ！<br>${hid ? `<em>かくれて いた</em>のは ${hid}こ` : 'ぜんぶ みえて いたね'}</p>`;
  const nx = el('next', tray, 'button'); nx.innerHTML = 'つぎへ<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>'; nx.onclick = next;
  say(`ぜんぶで ${yomi(q.n)}こ！` + (hid ? `　かくれていた つみきは ${yomi(hid)}こ` : '')); phase = 'good';
}
function next() { if (phase !== 'good') return; phase = 'idle'; sfx.tap(); at++; if (at < list.length) question(); else finish(); }
async function finish() {
  const my = ++run; phase = 'end'; show('end'); mount('#endStage'); reset(); sfx.fan(); confetti(); say('ぜんぶ、できた！　すごい、すごい！');
  world.setSide(1); world.build([[1, 2, 1], [2, 4, 2], [1, 2, 1]], { colors: shuffle(COLORS) }); home = fitNow; world.look(home());
  while (my === run) { await wait(1500); if (my !== run) return; const up = world.explode(true, 1); world.look(home(), 1); await up; await wait(900); if (my !== run) return; const d = world.explode(false, .8); world.look(home(), .8); sfx.land(3); await d; }
}

/* ───────── ゆびの そうさ（たっち だけ。まわさない） ───────── */
let down = null;
canvas.addEventListener('pointerdown', (e) => { if (!world) return; const r = canvas.getBoundingClientRect(); down = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || down.id !== e.pointerId) return; const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = down; down = null; if (Math.hypot(x - d.x, y - d.y) > 14) return;
  const hit = world.pick(x, y); if (!hit) return; unlock();
  if (phase === 'answer' || phase === 'hint') tapCube(hit); else if (phase === 'title' || phase === 'end') { world.hop(hit.cube, .35, .4); knock(0, 1 + Math.random() * .4, .5); }
});
canvas.addEventListener('pointercancel', () => { down = null; });

/* ───────── かみふぶき ───────── */
function confetti() {
  const c = $('#confetti'), x = c.getContext('2d'), w = (c.width = c.clientWidth), h = (c.height = c.clientHeight), col = ['#f0382e', '#ffb400', '#35b34a', '#1d8ce8', '#f0388a', '#a044d8']; if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const ps = Array.from({ length: 90 }, (_, i) => ({ x: w / 2 + (Math.random() - .5) * 60, y: h * .42, a: (Math.random() - .5) * 900, b: -Math.random() * 900 - 150, r: Math.random() * 6, s: 6 + Math.random() * 8, c: col[i % 6] })), my = run; let t0 = 0;
  (function f(t) { const dt = Math.min(.03, (t - t0) / 1000 || .016); t0 = t; x.clearRect(0, 0, w, h); if (my !== run) return; let live = false;
    for (const p of ps) { p.b += 1100 * dt; p.a *= .985; p.x += p.a * dt; p.y += Math.min(p.b, 330) * dt; p.r += dt * 6; if (p.y < h + 20) live = true; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.sin(p.r * 1.7)); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66); x.restore(); }
    if (live) requestAnimationFrame(f); })(0);
}

/* ───────── ぼたん ───────── */
document.querySelectorAll('.lv').forEach((b) => { b.onclick = () => { unlock(); sfx.tap(); start(b.dataset.lv); }; });
document.querySelectorAll('.home').forEach((b) => { b.onclick = () => { sfx.tap(); title(); }; });
$('#again').onclick = () => { sfx.tap(); start(level); };
$('#ask').onclick = () => { unlock(); if (Q && phase !== 'title') say('つみきは ぜんぶで いくつ？ かくれている つみきも かぞえてね'); };
$('#bad').onclick = () => { clearTimeout(choose.t); closeBad(run); };
$('#sure').onclick = (e) => { if (e.target.id === 'sure') $('#sureNo').onclick(); };
const paintSound = () => document.querySelectorAll('.sound').forEach((b) => { b.classList.toggle('off', !soundOn); b.setAttribute('aria-pressed', soundOn); });
document.querySelectorAll('.sound').forEach((b) => { b.onclick = () => { soundOn = !soundOn; store.set('tsumiki-sound', soundOn ? 'on' : 'off'); if (!soundOn && synth) synth.cancel(); unlock(); sfx.tap(); paintSound(); }; });
paintSound();
addEventListener('pointerdown', unlock, { passive: true }); addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.key === 'Escape' && phase === 'sure') $('#sureNo').onclick(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { synth && synth.cancel(); ac && ac.suspend(); } else { ac && ac.resume(); world && world.touch(); } });
function relayout(force) {
  const b = canvas.parentElement; if (!world || !b || !b.clientWidth || !b.clientHeight) return; if (!force && b.clientWidth === world.w && b.clientHeight === world.h) return;
  world.resize(b.clientWidth, b.clientHeight); if (home) world.look(home()); placeLabels();
}
if (world) { const ro = new ResizeObserver(() => relayout()); ['#titleStage', '#stage', '#endStage'].forEach((s) => ro.observe($(s))); addEventListener('resize', () => relayout()); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (world) title();
// たしかめよう
window.__t = { world, get Q() { return Q; }, get phase() { return phase; }, get list() { return list; }, go(lv, i, side) { level = lv; list = LEVELS[lv].map((r, k) => prepare(r, k, side || (rnd(2) ? 1 : -1))); at = i; $('#dots').innerHTML = '<i></i>'.repeat(list.length); show('quiz'); return question(); }, correct: () => correct([...document.querySelectorAll('.num')].find((b) => +b.querySelector('b').textContent === Q.n)), peek };
