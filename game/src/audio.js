// Saltspire — synthesized WebAudio: no audio files, everything is oscillators
// and filtered noise. Created lazily on the first user gesture.
(function (root) {
  'use strict';
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol || 0.12, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, delay) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 900;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol || 0.15, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(t0);
  }

  const sfx = {
    play() { tone(520, 0.12, 'triangle', 0.1, 780); noise(0.08, 0.05, 2400); },
    hit() { noise(0.16, 0.22, 700); tone(140, 0.18, 'sawtooth', 0.1, 60); },
    block() { tone(300, 0.14, 'square', 0.06, 210); noise(0.1, 0.08, 1600); },
    hurt() { tone(220, 0.25, 'sawtooth', 0.12, 90); noise(0.2, 0.14, 500); },
    heal() { tone(523, 0.25, 'sine', 0.1); tone(784, 0.35, 'sine', 0.1, null, 0.12); },
    gold() { tone(1320, 0.09, 'square', 0.05); tone(1760, 0.14, 'square', 0.05, null, 0.07); },
    draw() { noise(0.07, 0.06, 3200); },
    bell() { tone(196, 1.4, 'sine', 0.16); tone(294, 1.1, 'sine', 0.08); tone(392, 0.8, 'sine', 0.05); },
    horn() { tone(98, 0.9, 'sawtooth', 0.1, 92); tone(147, 0.9, 'sawtooth', 0.06, 140); },
    death() { tone(330, 0.5, 'triangle', 0.12, 55); noise(0.5, 0.12, 400); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.11, null, i * 0.14)); },
    click() { tone(700, 0.05, 'triangle', 0.05); },
    relic() { tone(880, 0.3, 'sine', 0.1); tone(1175, 0.45, 'sine', 0.09, null, 0.13); },
    beam() {
      // the lighthouse beam firing: a rising glassy sweep into a warm blast
      tone(392, 0.5, 'sine', 0.1, 1568);
      tone(784, 0.45, 'triangle', 0.1, 2093, 0.08);
      noise(0.4, 0.14, 2600, 0.16);
      tone(196, 0.7, 'sine', 0.14, 98, 0.16);
    },
  };

  root.SaltAudio = {
    sfx,
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    unlock() { ensure(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
