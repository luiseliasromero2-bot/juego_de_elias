// audio.js - Sintetizador de efectos de sonido con Web Audio API (sin archivos externos)
const SoundFX = (() => {
  let ctx = null;
  let muted = false;

  function init() {
    if (!ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      ctx = new AudioContext();
    }
    if (ctx.state === 'suspended') {
      ctx.resume();
    }
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  function playTone(freq, type, duration, vol = 0.15, slideTo = null) {
    if (muted || !ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    }

    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  return {
    init,
    toggleMute,
    drip: () => playTone(600, 'sine', 0.12, 0.08, 1100),
    interact: () => playTone(440, 'triangle', 0.1, 0.15, 660),
    progress: () => playTone(520 + Math.random() * 150, 'sine', 0.08, 0.12),
    fixSuccess: () => {
      playTone(523.25, 'sine', 0.15, 0.2); // Do
      setTimeout(() => playTone(659.25, 'sine', 0.15, 0.2), 100); // Mi
      setTimeout(() => playTone(783.99, 'sine', 0.25, 0.2), 200); // Sol
    },
    win: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'triangle', 0.25, 0.2), i * 120);
      });
    },
    lose: () => {
      [350, 300, 250, 180].forEach((freq, i) => {
        setTimeout(() => playTone(freq, 'sawtooth', 0.25, 0.15), i * 150);
      });
    }
  };
})();
