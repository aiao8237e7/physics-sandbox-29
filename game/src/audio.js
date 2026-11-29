// Tumbleworks sound: tiny WebAudio synth, no audio files. Every sound is a
// short oscillator/noise burst made at play time, so the game stays offline.

let ctx = null;
let lastThud = 0;

export function ensureAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur, vol, lowpass) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

export function playSound(kind, power = 1) {
  if (!ctx) return;
  const now = performance.now();
  if (kind === 'hit') {
    if (now - lastThud < 90) return;
    lastThud = now;
    noise(0.08, Math.min(0.25, 0.05 + power * 0.008), 900);
  } else if (kind === 'snap') {
    tone(520, 0.07, 'triangle', 0.12, 180);
    noise(0.05, 0.08, 2400);
  } else if (kind === 'boom') {
    noise(0.5, 0.5, 500);
    tone(90, 0.45, 'sine', 0.4, 32);
  } else if (kind === 'place') {
    tone(320, 0.06, 'square', 0.06, 240);
  } else if (kind === 'win') {
    tone(523, 0.12, 'triangle', 0.15);
    setTimeout(() => tone(659, 0.12, 'triangle', 0.15), 120);
    setTimeout(() => tone(784, 0.22, 'triangle', 0.18), 240);
  } else if (kind === 'launch') {
    noise(0.25, 0.2, 1400);
    tone(220, 0.25, 'sawtooth', 0.08, 660);
  }
}
