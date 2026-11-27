// audio.js — all of SkyCourier's sound is synthesized with WebAudio.
// No audio files ship in the game: an engine drone, wind, a ring chime,
// a touchdown thump and a crash burst are all built from oscillators and
// filtered noise, so the game stays fully offline and file-light.

let audioCtx = null;
let muted = false;
let engineOsc = null;
let engineOsc2 = null;
let engineGain = null;
let windGain = null;
let windSource = null;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (engineGain) engineGain.gain.value = muted ? 0 : 0.05;
  if (windGain) windGain.gain.value = muted ? 0 : 0.0;
  return muted;
}

export function ensureAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  audioCtx = new Ctor();

  // Engine: two detuned sawtooth oscillators through a low-pass filter.
  engineOsc = audioCtx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 70;
  engineOsc2 = audioCtx.createOscillator();
  engineOsc2.type = 'sawtooth';
  engineOsc2.frequency.value = 71.5;
  const engineFilter = audioCtx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = audioCtx.createGain();
  engineGain.gain.value = muted ? 0 : 0.05;
  engineOsc.connect(engineFilter);
  engineOsc2.connect(engineFilter);
  engineFilter.connect(engineGain);
  engineGain.connect(audioCtx.destination);
  engineOsc.start();
  engineOsc2.start();

  // Wind: looped white noise through a band-pass filter.
  const noiseLen = audioCtx.sampleRate * 2;
  const noiseBuffer = audioCtx.createBuffer(1, noiseLen, audioCtx.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) noiseData[i] = Math.random() * 2 - 1;
  windSource = audioCtx.createBufferSource();
  windSource.buffer = noiseBuffer;
  windSource.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 800;
  windFilter.Q.value = 0.6;
  windGain = audioCtx.createGain();
  windGain.gain.value = 0;
  windSource.connect(windFilter);
  windFilter.connect(windGain);
  windGain.connect(audioCtx.destination);
  windSource.start();
}

// Called every frame: engine pitch follows throttle, wind follows speed.
export function updateEngine(throttle, speedKmh, airborne) {
  if (!audioCtx || !engineOsc) return;
  const base = 55 + throttle * 95;
  engineOsc.frequency.setTargetAtTime(base, audioCtx.currentTime, 0.08);
  engineOsc2.frequency.setTargetAtTime(base * 1.02 + 1, audioCtx.currentTime, 0.08);
  const target = muted ? 0 : (airborne ? 0.045 + throttle * 0.03 : 0.03);
  engineGain.gain.setTargetAtTime(target, audioCtx.currentTime, 0.1);
  const windTarget = muted ? 0 : Math.min(0.09, Math.max(0, (speedKmh - 60) / 900));
  windGain.gain.setTargetAtTime(windTarget, audioCtx.currentTime, 0.15);
}

function tone(freq, dur, type, vol, when = 0) {
  if (!audioCtx || muted) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol, audioCtx.currentTime + when);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + when + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(audioCtx.currentTime + when);
  osc.stop(audioCtx.currentTime + when + dur + 0.05);
}

export function playChime() {
  tone(880, 0.35, 'sine', 0.18);
  tone(1318, 0.45, 'sine', 0.14, 0.07);
}

export function playThud() {
  if (!audioCtx || muted) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(45, audioCtx.currentTime + 0.18);
  gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.3);
}

export function playCrash() {
  if (!audioCtx || muted) return;
  const len = audioCtx.sampleRate * 0.7;
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const gain = audioCtx.createGain();
  gain.gain.value = 0.4;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);
  src.start();
  tone(70, 0.6, 'sine', 0.3);
}

export function playFanfare() {
  tone(523, 0.25, 'triangle', 0.2);
  tone(659, 0.25, 'triangle', 0.2, 0.12);
  tone(784, 0.4, 'triangle', 0.22, 0.24);
  tone(1046, 0.6, 'triangle', 0.2, 0.36);
}
