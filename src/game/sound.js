/** All sounds are made here, from oscillators and noise. No audio files. Everything is wood, water and one old telephone. */
let ctx = null, out = null, sea = null, S = { sound: true, volume: 0.5, keys: false, wind: false };

function on() {
  if (typeof AudioContext === "undefined") return null; if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = S.volume; const lim = ctx.createDynamicsCompressor(); out.connect(lim).connect(ctx.destination); }
  if (ctx.state === "suspended") ctx.resume().catch(() => {}); return ctx;
}
/** One plain note. slide = frequency at the end. */
function tone(f, at, len, { type = "sine", vol = 0.12, slide = null, attack = 0.004 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.03);
}
let white = null;
function noise(at, len, { vol = 0.12, freq = 1200, q = 0.8, type = "bandpass", slide = null, attack = 0 } = {}) {
  if (!white) { white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + at, n = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); n.buffer = white; n.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + len); f.Q.value = q;
  if (attack) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); } else g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); n.connect(f).connect(g).connect(out); n.start(t, Math.random() * 0.5); n.stop(t + len + 0.03);
}
/** One bar of a marimba: the note, its bright overtone two octaves up that dies at once, and the soft head of the mallet. */
function bar(f, at = 0, { vol = 0.16, len = 0.42 } = {}) { tone(f, at, len, { vol, attack: 0.002 }); tone(f * 4, at, len * 0.22, { vol: vol * 0.3, attack: 0.001 }); if (f < 900) tone(f * 9.8, at, 0.03, { vol: vol * 0.08, attack: 0.001 }); noise(at, 0.014, { vol: vol * 0.35, freq: 700, q: 0.7 }); }
/** Knuckles on a plank. */
const knock = (at = 0, f = 210, vol = 0.2) => { tone(f, at, 0.07, { vol, slide: f * 0.7, attack: 0.001 }); noise(at, 0.022, { vol: vol * 0.6, freq: f * 5, q: 1.6 }); };
const run = (notes, gap, o, at = 0) => notes.forEach((f, i) => bar(f, at + i * gap, o));
const [G3, A3, C4, D4, E4, G4, A4, C5, D5, E5, G5, A5, C6] = [196, 220, 262, 294, 330, 392, 440, 523, 587, 659, 784, 880, 1047];

const BANK = {
  // keys on the terminal: fingertips on a hollow box
  key: () => { noise(0, 0.014, { vol: 0.05, freq: 1100 + Math.random() * 500, q: 2.2 }); tone(340 + Math.random() * 60, 0, 0.02, { vol: 0.02 }); }, enter: () => knock(0, 170, 0.07), tab: () => noise(0, 0.014, { vol: 0.05, freq: 1900, q: 2 }), bell: () => bar(G4, 0, { vol: 0.07, len: 0.16 }), click: () => knock(0, 420, 0.07),
  // how it goes
  pass: () => run([E5, A5], 0.085, { vol: 0.13 }), near: () => run([E4, D4], 0.12, { vol: 0.13, len: 0.3 }), hint: () => run([C5, G5], 0.07, { vol: 0.1, len: 0.26 }), bad: () => { bar(A3, 0, { vol: 0.17, len: 0.3 }); bar(G3 * 0.89, 0.15, { vol: 0.17, len: 0.45 }); },
  win: () => { run([C5, D5, E5, G5, A5], 0.085, { vol: 0.12 }); bar(C6, 0.46, { vol: 0.13, len: 0.8 }); bar(C4, 0.46, { vol: 0.14, len: 0.9 }); }, unlock: () => { knock(0, 520, 0.1); knock(0.06, 700, 0.08); run([G5, C6], 0.07, { vol: 0.09, len: 0.3 }, 0.12); }, lamp: () => run([A4, D5], 0.075, { vol: 0.1, len: 0.3 }),
  // a crab moves in: small feet, then a pop
  hatch: () => { for (let i = 0; i < 4; i++) noise(i * 0.028, 0.012, { vol: 0.09, freq: 2400 + i * 200, q: 3 }); tone(480, 0.12, 0.07, { slide: 950, vol: 0.13 }); bar(G5, 0.18, { vol: 0.09, len: 0.25 }); },
  // bosses come out of the water
  hit: () => { knock(0, 130, 0.3); noise(0, 0.2, { vol: 0.16, freq: 900, slide: 220, type: "lowpass" }); }, taunt: () => { tone(92, 0, 0.3, { type: "triangle", vol: 0.14, slide: 78, attack: 0.03 }); tone(69, 0.2, 0.4, { type: "triangle", vol: 0.13, slide: 55, attack: 0.03 }); noise(0.05, 0.4, { vol: 0.05, freq: 260, type: "lowpass", attack: 0.1 }); },
  down: () => { noise(0, 1.1, { vol: 0.3, freq: 1400, slide: 120, type: "lowpass", attack: 0.12 }); tone(180, 0, 0.6, { slide: 38, vol: 0.2 }); run([G4, C5, E5, G5, C6], 0.1, { vol: 0.12 }, 0.35); bar(C4, 0.85, { vol: 0.16, len: 1 }); bar(C6 * 1.5, 0.85, { vol: 0.06, len: 0.7 }); },
  // the machine
  off: () => { tone(300, 0, 0.5, { slide: 40, type: "triangle", vol: 0.12 }); knock(0.42, 120, 0.12); }, boot: () => { bar(C4, 0, { vol: 0.1 }); bar(G4, 0.14, { vol: 0.09 }); tone(62, 0.1, 1.2, { slide: 124, type: "triangle", vol: 0.06, attack: 0.35 }); },
  warp: () => { noise(0, 0.75, { vol: 0.16, freq: 260, slide: 1900, type: "lowpass", attack: 0.3 }); run([A5, G5, E5, D5, C5], 0.07, { vol: 0.06, len: 0.2 }, 0.08); },
  // storm watch: a wooden slit drum, and the wave that hits the wall
  alarm: () => { for (let i = 0; i < 3; i++) { bar(D4, i * 0.3, { vol: 0.15, len: 0.22 }); bar(A3, i * 0.3 + 0.13, { vol: 0.15, len: 0.22 }); } }, wave: () => { noise(0, 1.6, { vol: 0.2, freq: 1100, slide: 240, type: "lowpass", attack: 0.55 }); },
  // the screening call: an old telephone, and somebody hangs up
  ring: () => { for (const at of [0, 0.55]) for (let i = 0; i < 9; i++) { tone(1180, at + i * 0.04, 0.05, { vol: 0.045 }); tone(1480, at + i * 0.04 + 0.02, 0.05, { vol: 0.035 }); } }, hangup: () => { knock(0, 260, 0.14); knock(0.09, 190, 0.1); }
};
export function play(name) { if (!S.sound || (name === "key" || name === "enter") && !S.keys || !Object.hasOwn(BANK, name)) return; try { if (on()) BANK[name](); } catch { /* sound is never worth an error */ } }

/** Waves on a beach: brown noise that swells and falls back, about six times a minute. Runs only while switched on. */
function waves(want) {
  if (!want) { sea?.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4); const w = sea; sea = null; if (w) setTimeout(() => { w.n.stop(); w.L.forEach(l => l.stop()); }, 500); return; }
  if (sea || !on()) return; const buf = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate), d = buf.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.2; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[d.length - 4000 + i] * (1 - i / 4000);
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), swell = ctx.createGain(), g = ctx.createGain(); n.buffer = buf; n.loop = true; n.loopEnd = 6 - 4000 / ctx.sampleRate; f.type = "lowpass"; f.frequency.value = 520; swell.gain.value = 0.55; g.gain.value = 0; g.gain.linearRampToValueAtTime(0.34, ctx.currentTime + 1.5);
  // Two slow swings that never quite meet, so no two waves are the same. The foam (higher tones) comes with the loud part.
  const L = [[0.095, 0.3, 260], [0.061, 0.14, 120]].map(([hz, loud, foam]) => { const l = ctx.createOscillator(), a = ctx.createGain(), b = ctx.createGain(); l.frequency.value = hz; a.gain.value = loud; b.gain.value = foam; l.connect(a).connect(swell.gain); l.connect(b).connect(f.frequency); l.start(); return l; });
  n.connect(f).connect(swell).connect(g).connect(out); n.start(); sea = { n, g, L };
}
/** Apply the settings. `wind` switches the waves. They need one click or key press on the page before the browser allows it. */
export function setSound(settings) { S = { ...S, ...settings }; if (out) out.gain.value = S.volume; if (ctx || (S.wind && S.sound)) waves(S.wind && S.sound); }
