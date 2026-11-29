// audio.js — all of TumbleYard's sounds are synthesized with WebAudio:
// a filtered noise thud for impacts and a bright chime for a win. No audio
// files, so the game loads nothing. Everything here is guarded: if the
// browser has no audio, the game simply stays silent.

let audioCtx = null;
let muted = false;
let lastThudAt = 0;

function context() {
  if (audioCtx) return audioCtx;
  try {
    const Ctor = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  } catch {
    return null;
  }
  return audioCtx;
}

/** Unlock audio on the first user gesture (browsers require one). */
export function unlockAudio() {
  const ctx = context();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

export function setMuted(value) {
  muted = value;
}

export function isMuted() {
  return muted;
}

/** A short thud whose volume follows the impact speed. */
export function playThud(speed) {
  if (muted) return;
  const now = performance.now();
  if (now - lastThudAt < 45) return; // never machine-gun thuds in a pile-up
  lastThudAt = now;
  const ctx = context();
  if (!ctx) return;
  try {
    const volume = Math.min(0.5, (speed / 900) * 0.5);
    if (volume < 0.03) return;
    const duration = 0.12;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320 + Math.min(speed, 800);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start();
    // A low sine knock underneath, so heavy hits feel heavy.
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.1);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(volume * 0.8, ctx.currentTime);
    oscGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.13);
  } catch {
    // Audio is decoration; a failure here must never break the game.
  }
}

/** A bright two-note chime for finishing a challenge. */
export function playWin() {
  if (muted) return;
  const ctx = context();
  if (!ctx) return;
  try {
    for (const [delay, freq] of [
      [0, 523.25],
      [0.12, 659.25],
      [0.24, 783.99],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.5);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.55);
    }
  } catch {
    // See playThud: audio must never break the game.
  }
}
