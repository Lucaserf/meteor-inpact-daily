/* Tectonic Impact — Procedural Web Audio Synthesizer & Sound Lab (Part 4)
 * Zero external audio assets · file://-safe UMD · Safe graceful no-op if Web Audio unavailable.
 * 6 Distinct Sound Worlds (AUDIO_PRESETS):
 *   1. obsidian  — Obsidian Orchestra (balanced cinematic rock + musical obsidian ladder)
 *   2. realistic — Raw Seismic Earth (pure gritty geology, rockslides, waterfalls & magma roar)
 *   3. zen       — Zen Stone & Glass (calm, clean tactile kalimba/stone & temple gong)
 *   4. cinema    — Sci-Fi Deep Bass (epic Dune/Interstellar sub-bass & dark brassy swells)
 *   5. tactile   — Crisp Arcade Pop (punchy, snappy indie-puzzle combo pips & bright cues)
 *   6. volcanic  — Molten Cavern (dark Dorian embers, crackling lava & brittle frost)
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'tectonic_audio_muted';

  const AUDIO_PRESETS = {
    obsidian: {
      label: 'Obsidian Orchestra',
      style: 'obsidian',
      volume: 0.78,
      melody: 0.65,
      bass: 1.00,
      reverb: 0.22,
      brightness: 1.00,
      aimClicks: true,
      finishChord: true,
    },
    realistic: {
      label: 'Raw Seismic Earth',
      style: 'realistic',
      volume: 0.84,
      melody: 0.08,
      bass: 1.25,
      reverb: 0.18,
      brightness: 0.92,
      aimClicks: true,
      finishChord: false,
    },
    zen: {
      label: 'Zen Stone & Glass',
      style: 'zen',
      volume: 0.72,
      melody: 0.85,
      bass: 0.62,
      reverb: 0.28,
      brightness: 1.12,
      aimClicks: true,
      finishChord: true,
    },
    cinema: {
      label: 'Sci-Fi Deep Bass',
      style: 'cinema',
      volume: 0.82,
      melody: 0.50,
      bass: 1.45,
      reverb: 0.44,
      brightness: 0.84,
      aimClicks: true,
      finishChord: true,
    },
    tactile: {
      label: 'Crisp Arcade Pop',
      style: 'tactile',
      volume: 0.74,
      melody: 0.95,
      bass: 0.82,
      reverb: 0.08,
      brightness: 1.26,
      aimClicks: true,
      finishChord: true,
    },
    volcanic: {
      label: 'Molten Cavern',
      style: 'volcanic',
      volume: 0.80,
      melody: 0.55,
      bass: 1.20,
      reverb: 0.34,
      brightness: 0.88,
      aimClicks: true,
      finishChord: true,
    },
  };

  const DEFAULT_SETTINGS = Object.assign({}, AUDIO_PRESETS.obsidian);

  // Bright Lydian/Pentatonic ladder (Obsidian, Zen, Tactile)
  const SCALE_MAJOR_PENT = [
    146.83, 164.81, 185.00, 220.00, 246.94,
    293.66, 329.63, 369.99, 440.00, 493.88,
    587.33, 659.25, 739.99, 880.00,
  ];

  // Moody Dorian minor ladder (Volcanic, Cinema)
  const SCALE_DARK_DORIAN = [
    146.83, 164.81, 174.61, 220.00, 246.94,
    293.66, 329.63, 349.23, 440.00, 493.88,
    587.33, 659.25, 698.46, 880.00,
  ];

  const CALDERA_HORNS = [73.42, 82.41, 92.50, 110.00]; // D2, E2, F#2, A2
  const CALDERA_DARK = [65.41, 73.42, 87.31, 98.00];   // C2, D2, F2, G2

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function loadMutedPref() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function saveMutedPref(m) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, m ? '1' : '0');
      }
    } catch (_) {}
  }

  function create() {
    const AudioCtx = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    let ctx = null;
    let masterGain = null;
    let dryBus = null;
    let reverbSend = null;
    let noiseBuf = null;
    let crackleBuf = null;
    let muted = loadMutedPref();
    let unlocked = false;
    let cfg = Object.assign({}, DEFAULT_SETTINGS);

    // Voice-rate throttles (seconds in ctx.currentTime)
    let lastCrackTime = -1;
    let lastSteamTime = -1;
    let lastGlacierTime = -1;
    let lastCalderaTime = -1;
    let lastAimTime = -1;

    function buildNoiseBuffer(audioCtx) {
      const dur = 2.0;
      const len = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.950 * b2 + w * 0.048;
        data[i] = clamp((b0 + b1 + b2 + w * 0.42) * 0.72, -1, 1);
      }
      return buf;
    }

    // Sparse granular crackle buffer for realistic lava pops & breaking rock gravel
    function buildCrackleBuffer(audioCtx) {
      const dur = 1.6;
      const len = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const r = Math.random();
        if (r > 0.992) {
          data[i] = (Math.random() * 2 - 1) * 0.95;
        } else if (r > 0.96) {
          data[i] = (Math.random() * 2 - 1) * 0.25;
        } else {
          data[i] = (Math.random() * 2 - 1) * 0.04;
        }
      }
      return buf;
    }

    function buildCavernImpulse(audioCtx) {
      const dur = 1.55;
      const len = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / len;
          const env = Math.pow(1.0 - t, 2.6);
          const raw = (Math.random() * 2 - 1) * env;
          lp = lp * 0.70 + raw * 0.30;
          d[i] = lp * 0.58;
        }
      }
      return buf;
    }

    function applyMixGains() {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (masterGain) {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(muted ? 0.0 : clamp(cfg.volume, 0, 1), now, 0.02);
      }
      if (reverbSend) {
        reverbSend.gain.cancelScheduledValues(now);
        reverbSend.gain.setTargetAtTime(clamp(cfg.reverb, 0, 0.75), now, 0.02);
      }
    }

    function ensureContext() {
      if (!AudioCtx) return null;
      if (!ctx) {
        try {
          ctx = new AudioCtx();
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.004;
          comp.release.value = 0.16;

          masterGain = ctx.createGain();
          masterGain.gain.value = muted ? 0.0 : clamp(cfg.volume, 0, 1);

          dryBus = ctx.createGain();
          dryBus.gain.value = 1.0;

          reverbSend = ctx.createGain();
          reverbSend.gain.value = clamp(cfg.reverb, 0, 0.75);

          const conv = ctx.createConvolver();
          conv.buffer = buildCavernImpulse(ctx);

          dryBus.connect(comp);
          reverbSend.connect(conv);
          conv.connect(comp);
          comp.connect(masterGain);
          masterGain.connect(ctx.destination);

          noiseBuf = buildNoiseBuffer(ctx);
          crackleBuf = buildCrackleBuffer(ctx);
        } catch (_) {
          ctx = null;
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (_) {}
      }
      unlocked = true;
      return ctx;
    }

    function connectVoice(node, wetScale) {
      node.connect(dryBus);
      if (wetScale && wetScale > 0 && reverbSend && cfg.reverb > 0.005) {
        const send = ctx.createGain();
        send.gain.value = wetScale;
        node.connect(send);
        send.connect(reverbSend);
      }
    }

    function unlock() {
      ensureContext();
    }

    function isMuted() {
      return muted;
    }

    function setMuted(nextMuted) {
      muted = !!nextMuted;
      saveMutedPref(muted);
      applyMixGains();
      return muted;
    }

    function toggleMute() {
      const next = !muted;
      if (!next) ensureContext();
      return setMuted(next);
    }

    function getSettings() {
      return Object.assign({}, cfg);
    }

    function setSettings(next) {
      if (!next) return getSettings();
      cfg = Object.assign({}, cfg, next);
      applyMixGains();
      return getSettings();
    }

    function setPreset(key) {
      const p = AUDIO_PRESETS[key];
      if (!p) return getSettings();
      cfg = Object.assign({}, p);
      applyMixGains();
      return getSettings();
    }

    function canPlay() {
      if (muted || !AudioCtx) return false;
      const c = ensureContext();
      return !!(c && c.state !== 'closed');
    }

    function bright(hz) {
      return clamp(hz * clamp(cfg.brightness, 0.35, 1.8), 80, 14000);
    }

    // 1. Tactile aiming micro-cue
    function playAimLock(opts) {
      if (!cfg.aimClicks || !canPlay()) return;
      const now = ctx.currentTime;
      if (now - lastAimTime < 0.045) return;
      lastAimTime = now;

      const o = opts || {};
      const elev = o.elev || 1;
      const isGlac = !!o.isGlacier;
      const isCald = !!o.isCaldera;
      const st = cfg.style;

      if (st === 'realistic') {
        // Short dry pebble/slate tap (noise transient + low wood thump)
        if (noiseBuf) {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(bright(elev === 3 ? 1350 : elev === 2 ? 950 : 680), now);
          bp.Q.value = 3.2;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.11, now + 0.003);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
          src.connect(bp); bp.connect(g); connectVoice(g, 0.12);
          src.start(now, Math.random() * 0.8, 0.06);
        }
        return;
      }

      const baseHz = st === 'tactile'
        ? (elev === 3 ? 620 : elev === 2 ? 480 : 370)
        : st === 'zen'
          ? (elev === 3 ? 587.33 : elev === 2 ? 440.0 : 329.63)
          : st === 'cinema'
            ? (elev === 3 ? 260 : elev === 2 ? 195 : 145)
            : (elev === 3 ? 420 : elev === 2 ? 310 : 230);

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = (st === 'zen' || st === 'cinema') ? 'sine' : 'triangle';
      const pitchMul = st === 'tactile' ? 1.32 : st === 'zen' ? 1.0 : 1.18;
      const endMul = st === 'tactile' ? 1.0 : st === 'zen' ? 1.0 : 0.72;
      const dur = st === 'zen' ? 0.14 : st === 'tactile' ? 0.048 : 0.075;
      osc.frequency.setValueAtTime(baseHz * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(baseHz * endMul, now + dur * 0.8);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(st === 'zen' ? 0.075 : 0.09, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      connectVoice(gain, st === 'zen' ? 0.45 : 0.18);
      osc.start(now);
      osc.stop(now + dur + 0.02);

      if (isGlac) {
        const ice = ctx.createOscillator();
        const ig = ctx.createGain();
        ice.type = 'sine';
        ice.frequency.setValueAtTime(1760, now);
        ice.frequency.exponentialRampToValueAtTime(2093, now + 0.11);
        ig.gain.setValueAtTime(0.0001, now);
        ig.gain.linearRampToValueAtTime(0.055, now + 0.006);
        ig.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        ice.connect(ig);
        connectVoice(ig, 0.48);
        ice.start(now);
        ice.stop(now + 0.17);
      } else if (isCald) {
        const mag = ctx.createOscillator();
        const mg = ctx.createGain();
        mag.type = 'sine';
        mag.frequency.setValueAtTime(110, now);
        mag.frequency.exponentialRampToValueAtTime(73.4, now + 0.18);
        mg.gain.setValueAtTime(0.0001, now);
        mg.gain.linearRampToValueAtTime(0.10 * clamp(cfg.bass, 0.4, 1.5), now + 0.015);
        mg.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        mag.connect(mg);
        connectVoice(mg, 0.35);
        mag.start(now);
        mag.stop(now + 0.24);
      }
    }

    function playAimCancel() {
      if (!cfg.aimClicks || !canPlay()) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(138, now + 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      osc.connect(gain);
      connectVoice(gain, 0.08);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    // 2. Atmospheric Meteor Entry Whoosh
    function playMeteorLaunch(durSec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime;
      const dur = clamp(durSec || 0.28, 0.12, 0.70);
      const st = cfg.style;

      if (st === 'zen') {
        // Soft airy breath swell instead of harsh whoosh
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3.5;
        bp.frequency.setValueAtTime(bright(1400), now);
        bp.frequency.exponentialRampToValueAtTime(bright(420), now + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.10, now + dur * 0.72);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.05);
        src.connect(bp); bp.connect(g); connectVoice(g, 0.45);
        src.start(now, Math.random() * 0.8, dur + 0.07);
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = st === 'cinema' ? 1.5 : st === 'tactile' ? 3.2 : 2.2;
      bp.frequency.setValueAtTime(bright(st === 'cinema' ? 1800 : 2800), now);
      bp.frequency.exponentialRampToValueAtTime(bright(st === 'cinema' ? 160 : 260), now + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(st === 'tactile' ? 0.16 : 0.24, now + dur * 0.78);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.04);

      src.connect(bp);
      bp.connect(g);
      connectVoice(g, st === 'cinema' ? 0.55 : 0.30);
      src.start(now, Math.random() * 0.8, dur + 0.06);

      if (st !== 'realistic') {
        const wh = ctx.createOscillator();
        const wg = ctx.createGain();
        wh.type = st === 'tactile' ? 'triangle' : 'sine';
        wh.frequency.setValueAtTime(st === 'tactile' ? 980 : 1180, now);
        wh.frequency.exponentialRampToValueAtTime(st === 'cinema' ? 95 : 185, now + dur);
        wg.gain.setValueAtTime(0.0001, now);
        wg.gain.linearRampToValueAtTime(st === 'tactile' ? 0.06 : 0.042, now + dur * 0.65);
        wg.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.02);
        wh.connect(wg);
        connectVoice(wg, 0.25);
        wh.start(now);
        wh.stop(now + dur + 0.03);
      }
    }

    // 3. Planetary Meteor Impact Boom
    function playMeteorImpact(opts, delaySec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime + (delaySec || 0);
      const o = opts || {};
      const elev = o.elev || 1;
      const isGlac = !!o.isGlacier;
      const isCald = !!o.isCaldera;
      const st = cfg.style;
      const bassAmt = clamp(cfg.bass, 0.2, 1.8);

      // Sub-bass seismic drop
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      const startHz = st === 'cinema' ? 88 : st === 'tactile' ? 165 : st === 'zen' ? 110 : (elev === 3 ? 102 : elev === 2 ? 116 : 132);
      const endHz = st === 'cinema' ? 22 : st === 'tactile' ? 42 : st === 'zen' ? 46 : (elev === 3 ? 28 : 34);
      const boomDur = st === 'cinema' ? 0.96 : st === 'tactile' ? 0.26 : st === 'zen' ? 0.42 : (elev === 3 ? 0.68 : 0.54);
      const subPeak = (isGlac ? 0.30 : (st === 'zen' ? 0.28 : 0.50)) * bassAmt;

      sub.frequency.setValueAtTime(startHz, now);
      sub.frequency.exponentialRampToValueAtTime(endHz, now + boomDur);
      subG.gain.setValueAtTime(0.0001, now);
      subG.gain.linearRampToValueAtTime(clamp(subPeak, 0.05, 0.78), now + 0.008);
      subG.gain.exponentialRampToValueAtTime(0.0001, now + boomDur + 0.08);
      sub.connect(subG);
      connectVoice(subG, st === 'cinema' ? 0.52 : 0.30);
      sub.start(now);
      sub.stop(now + boomDur + 0.12);

      // Impact surface texture
      if (st === 'zen') {
        // Warm hollow stone-drum resonance instead of harsh noise crash
        const drum = ctx.createOscillator();
        const dg = ctx.createGain();
        drum.type = 'triangle';
        drum.frequency.setValueAtTime(elev === 3 ? 196 : 246.94, now);
        drum.frequency.exponentialRampToValueAtTime(146.83, now + 0.22);
        dg.gain.setValueAtTime(0.0001, now);
        dg.gain.linearRampToValueAtTime(0.22, now + 0.005);
        dg.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        drum.connect(dg);
        connectVoice(dg, 0.50);
        drum.start(now);
        drum.stop(now + 0.38);
      } else {
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = (st === 'realistic' && crackleBuf && elev === 3) ? crackleBuf : noiseBuf;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        const fcHi = st === 'tactile' ? 2400 : st === 'cinema' ? 950 : (elev === 3 ? 1200 : 1850);
        lp.frequency.setValueAtTime(bright(fcHi), now);
        lp.frequency.exponentialRampToValueAtTime(bright(st === 'cinema' ? 90 : 140), now + (st === 'tactile' ? 0.18 : 0.44));
        lp.Q.value = st === 'realistic' ? 1.8 : 1.3;
        const nG = ctx.createGain();
        nG.gain.setValueAtTime(0.0001, now);
        nG.gain.linearRampToValueAtTime(st === 'tactile' ? 0.28 : 0.38, now + 0.005);
        nG.gain.exponentialRampToValueAtTime(0.0001, now + (st === 'tactile' ? 0.22 : 0.48));
        nSrc.connect(lp);
        lp.connect(nG);
        connectVoice(nG, st === 'cinema' ? 0.62 : 0.38);
        nSrc.start(now, Math.random() * 0.6, 0.52);

        // Extra seismic rock-slide tail for Raw Seismic Earth & Molten Cavern
        if ((st === 'realistic' || st === 'volcanic') && crackleBuf) {
          const rSrc = ctx.createBufferSource();
          rSrc.buffer = crackleBuf;
          const rlp = ctx.createBiquadFilter();
          rlp.type = 'bandpass';
          rlp.frequency.setValueAtTime(bright(680), now + 0.03);
          rlp.frequency.exponentialRampToValueAtTime(bright(220), now + 0.65);
          rlp.Q.value = 1.0;
          const rg = ctx.createGain();
          rg.gain.setValueAtTime(0.0001, now + 0.02);
          rg.gain.linearRampToValueAtTime(0.24, now + 0.06);
          rg.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
          rSrc.connect(rlp); rlp.connect(rg); connectVoice(rg, 0.35);
          rSrc.start(now + 0.02, Math.random() * 0.5, 0.72);
        }
      }

      if (isGlac) {
        playGlacierRupture((delaySec || 0) + 0.02);
      } else if (isCald) {
        playCalderaAwaken(1, (delaySec || 0) + 0.04);
      }
    }

    // 4. Terrain-Aware Escalating Chain Fracture
    function playPlateErupt(opts, delaySec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime + (delaySec || 0);
      const o = opts || {};
      const speed = o.speed || 1;
      const minGap = speed >= 2 ? 0.042 : speed <= 0.5 ? 0.024 : 0.032;
      if (!delaySec && now - lastCrackTime < minGap) return;
      if (!delaySec) lastCrackTime = now;

      const elev = o.elev || 1;
      const ash = o.ash || 0;
      const step = o.chainStep || 0;
      const batch = Math.min(4, o.batchCount || 1);
      const ashMuffle = clamp(ash, 0, 0.9);
      const slowStretch = speed <= 0.25 ? 1.35 : speed <= 0.5 ? 1.15 : 1.0;
      const st = cfg.style;
      const melAmt = clamp(cfg.melody, 0, 1);
      const bassAmt = clamp(cfg.bass, 0.2, 1.8);

      const scale = (st === 'volcanic' || st === 'cinema') ? SCALE_DARK_DORIAN : SCALE_MAJOR_PENT;
      const scaleIdx = Math.min(scale.length - 1, Math.floor(step * (st === 'tactile' ? 0.78 : 0.62)));
      let toneHz = scale[scaleIdx];
      if (st === 'zen') toneHz *= 1.5;
      else if (st === 'tactile') toneHz *= 1.35;
      else if (elev === 3) toneHz *= 0.75;
      else if (elev === 1) toneHz *= 1.12;
      toneHz *= (0.985 + Math.random() * 0.03);

      // A. Melodic / Harmonic component (scaled smoothly by cfg.melody!)
      if (melAmt > 0.02) {
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const tFilt = ctx.createBiquadFilter();
        const tGain = ctx.createGain();

        if (st === 'zen') {
          // Pure hollow kalimba/glass tone
          osc.type = 'sine';
          osc2.type = 'sine';
          osc.frequency.setValueAtTime(toneHz, now);
          osc2.frequency.setValueAtTime(toneHz * 2.0, now);
        } else if (st === 'tactile') {
          // Crisp bouncy combo-pop chirp!
          osc.type = 'triangle';
          osc2.type = 'sine';
          osc.frequency.setValueAtTime(toneHz * 0.92, now);
          osc.frequency.exponentialRampToValueAtTime(toneHz * 1.12, now + 0.028);
          osc.frequency.exponentialRampToValueAtTime(toneHz, now + 0.11);
          osc2.frequency.setValueAtTime(toneHz * 2.0, now);
        } else if (st === 'cinema') {
          // Deep taiko-sub + shimmering high overtone
          osc.type = 'sine';
          osc2.type = 'triangle';
          osc.frequency.setValueAtTime(toneHz * 0.5, now);
          osc.frequency.exponentialRampToValueAtTime(toneHz * 0.42, now + 0.28 * slowStretch);
          osc2.frequency.setValueAtTime(toneHz * 2.0, now);
        } else {
          osc.type = ashMuffle > 0.35 ? 'sine' : 'triangle';
          osc2.type = 'sine';
          osc.frequency.setValueAtTime(toneHz, now);
          osc.frequency.exponentialRampToValueAtTime(toneHz * (elev === 3 ? 0.86 : 0.94), now + 0.16 * slowStretch);
          osc2.frequency.setValueAtTime(toneHz * (elev === 3 ? 0.5 : 1.5), now);
        }

        tFilt.type = 'lowpass';
        tFilt.frequency.setValueAtTime(bright(clamp((elev === 3 ? 1200 : 2600) * (1.0 - ashMuffle * 0.65), 320, 3400)), now);

        const peakAmp = (0.14 + batch * 0.022) * melAmt * (1.0 - ashMuffle * 0.35);
        const decayDur = (st === 'tactile' ? 0.13 : st === 'zen' ? 0.34 : st === 'cinema' ? 0.36 : (elev === 3 ? 0.26 : 0.18)) * slowStretch;
        tGain.gain.setValueAtTime(0.0001, now);
        tGain.gain.linearRampToValueAtTime(peakAmp, now + (st === 'zen' ? 0.008 : 0.004));
        tGain.gain.exponentialRampToValueAtTime(0.0001, now + decayDur);

        const subMix = ctx.createGain();
        subMix.gain.value = st === 'zen' ? 0.16 : st === 'cinema' ? 0.24 : (elev === 3 ? 0.50 : 0.22);

        osc.connect(tFilt);
        osc2.connect(subMix);
        subMix.connect(tFilt);
        tFilt.connect(tGain);
        connectVoice(tGain, st === 'tactile' ? 0.12 : st === 'zen' ? 0.48 : 0.32);

        osc.start(now);
        osc2.start(now);
        osc.stop(now + decayDur + 0.03);
        osc2.stop(now + decayDur + 0.03);
      }

      // B. Physical geological rock fracture texture (strongest in realistic/volcanic/obsidian, ultra-soft in zen)
      const physScale = st === 'realistic' ? 1.45 : st === 'zen' ? 0.26 : st === 'tactile' ? 0.65 : 1.0;

      // Extra low basalt body thud for realistic / volcanic / cinema
      if ((st === 'realistic' || st === 'volcanic' || st === 'cinema') && (elev >= 2 || ashMuffle > 0.3)) {
        const thud = ctx.createOscillator();
        const tg = ctx.createGain();
        thud.type = 'sine';
        const f0 = elev === 3 ? 88 : 118;
        thud.frequency.setValueAtTime(f0, now);
        thud.frequency.exponentialRampToValueAtTime(36, now + 0.18 * slowStretch);
        tg.gain.setValueAtTime(0.0001, now);
        tg.gain.linearRampToValueAtTime(0.18 * bassAmt * (elev === 3 ? 1.2 : 0.8), now + 0.005);
        tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.22 * slowStretch);
        thud.connect(tg);
        connectVoice(tg, 0.28);
        thud.start(now);
        thud.stop(now + 0.24 * slowStretch);
      }

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = ((st === 'realistic' || st === 'volcanic') && crackleBuf && ashMuffle < 0.35) ? crackleBuf : noiseBuf;
      const nf = ctx.createBiquadFilter();
      const ng = ctx.createGain();
      let nDur = 0.14 * slowStretch;

      if (ashMuffle > 0.35) {
        nf.type = 'lowpass';
        nf.frequency.setValueAtTime(bright(340), now);
        nf.Q.value = 0.9;
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.14 * physScale, now + 0.008);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.18 * slowStretch);
        nDur = 0.20 * slowStretch;
      } else if (elev === 3) {
        nf.type = 'lowpass';
        nf.frequency.setValueAtTime(bright(680), now);
        nf.frequency.exponentialRampToValueAtTime(bright(130), now + 0.32 * slowStretch);
        nf.Q.value = 1.6;
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.24 * physScale, now + 0.006);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.34 * slowStretch);
        nDur = 0.36 * slowStretch;
      } else if (elev === 2) {
        nf.type = 'bandpass';
        nf.frequency.setValueAtTime(bright(1040), now);
        nf.frequency.exponentialRampToValueAtTime(bright(340), now + 0.16 * slowStretch);
        nf.Q.value = 1.4;
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.16 * physScale, now + 0.004);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.17 * slowStretch);
        nDur = 0.19 * slowStretch;
      } else {
        nf.type = 'highpass';
        nf.frequency.setValueAtTime(bright(1150), now);
        ng.gain.setValueAtTime(0.0001, now);
        ng.gain.linearRampToValueAtTime(0.11 * physScale, now + 0.003);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.10 * slowStretch);
        nDur = 0.12 * slowStretch;
      }

      nSrc.connect(nf);
      nf.connect(ng);
      connectVoice(ng, st === 'tactile' ? 0.10 : (elev === 3 ? 0.42 : 0.22));
      nSrc.start(now, Math.random() * 0.9, nDur + 0.02);
    }

    // 5. Signature Glacier Lake Rupture
    function playGlacierRupture(delaySec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime + (delaySec || 0);
      if (!delaySec && now - lastGlacierTime < 0.12) return;
      if (!delaySec) lastGlacierTime = now;
      const st = cfg.style;

      if (st === 'zen') {
        // Delicate crystalline harmonic wind-chime triad + soft rushing breath
        const notes = [1174.66, 1760.0, 2349.32]; // D6, A6, D7
        notes.forEach((f, i) => {
          const t0 = now + i * 0.035;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.08, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.72);
          osc.connect(g); connectVoice(g, 0.65);
          osc.start(t0); osc.stop(t0 + 0.76);
        });
      } else if (st === 'realistic') {
        // Brittle cracking ice-shelf snap (crackle + sharp glassy fracture)
        const cSrc = ctx.createBufferSource();
        cSrc.buffer = crackleBuf || noiseBuf;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(bright(2400), now);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.0001, now);
        cg.gain.linearRampToValueAtTime(0.34, now + 0.004);
        cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
        cSrc.connect(hp); hp.connect(cg); connectVoice(cg, 0.35);
        cSrc.start(now, Math.random() * 0.5, 0.38);
      } else {
        // Sparkling crystalline ice-shard burst (Obsidian / Cinema / Tactile / Volcanic)
        const shardFreqs = st === 'tactile'
          ? [1760, 2349, 3136, 3951]
          : [2093, 2794, 3440, 4186, 5120];
        for (let i = 0; i < shardFreqs.length; i++) {
          const t0 = now + i * (st === 'tactile' ? 0.018 : 0.014) + Math.random() * 0.006;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = i % 2 === 0 ? 'sine' : 'triangle';
          const f = shardFreqs[i] * (0.97 + Math.random() * 0.06);
          osc.frequency.setValueAtTime(f, t0);
          osc.frequency.exponentialRampToValueAtTime(f * (st === 'tactile' ? 0.78 : 0.88), t0 + 0.24);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.095 - i * 0.012, t0 + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28 + i * 0.04);
          osc.connect(g);
          connectVoice(g, st === 'tactile' ? 0.22 : 0.55);
          osc.start(t0);
          osc.stop(t0 + 0.34 + i * 0.04);
        }
      }

      // Rushing cold meltwater surge
      const wSrc = ctx.createBufferSource();
      wSrc.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = st === 'zen' ? 2.4 : 1.5;
      bp.frequency.setValueAtTime(bright(420), now);
      bp.frequency.exponentialRampToValueAtTime(bright(st === 'realistic' ? 2100 : 1650), now + 0.18);
      bp.frequency.exponentialRampToValueAtTime(bright(340), now + 0.85);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(st === 'realistic' ? 0.36 : st === 'zen' ? 0.14 : 0.28, now + 0.08);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);
      wSrc.connect(bp);
      bp.connect(wg);
      connectVoice(wg, 0.42);
      wSrc.start(now, Math.random() * 0.6, 0.92);
    }

    // 6. Quenched Magma Sizzling Steam Hiss
    function playQuenchSteam(count, delaySec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime + (delaySec || 0);
      if (!delaySec && now - lastSteamTime < 0.065) return;
      if (!delaySec) lastSteamTime = now;

      const st = cfg.style;
      const intensity = clamp(0.65 + (count || 1) * 0.16, 0.65, 1.35);

      const sSrc = ctx.createBufferSource();
      sSrc.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(bright(4400), now);
      hp.frequency.exponentialRampToValueAtTime(bright(1850), now + 0.34);
      hp.Q.value = 1.1;

      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.0001, now);
      sg.gain.linearRampToValueAtTime((st === 'zen' ? 0.10 : 0.19) * intensity, now + 0.025);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      sSrc.connect(hp);
      hp.connect(sg);
      connectVoice(sg, 0.35);
      sSrc.start(now, Math.random() * 1.0, 0.42);

      // Cooling downward extinguish pitch-drop
      if (st !== 'realistic') {
        const cool = ctx.createOscillator();
        const cg = ctx.createGain();
        cool.type = 'sine';
        cool.frequency.setValueAtTime(st === 'tactile' ? 880 : 660, now);
        cool.frequency.exponentialRampToValueAtTime(st === 'tactile' ? 240 : 210, now + 0.22);
        cg.gain.setValueAtTime(0.0001, now);
        cg.gain.linearRampToValueAtTime((st === 'tactile' ? 0.08 : 0.05) * intensity, now + 0.010);
        cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        cool.connect(cg);
        connectVoice(cg, 0.28);
        cool.start(now);
        cool.stop(now + 0.26);
      }
    }

    // 7. Signature Super-Caldera Awakening
    function playCalderaAwaken(calderaIndex, delaySec) {
      if (!canPlay() || !noiseBuf) return;
      const now = ctx.currentTime + (delaySec || 0);
      if (!delaySec && now - lastCalderaTime < 0.09) return;
      if (!delaySec) lastCalderaTime = now;

      const st = cfg.style;
      const bassAmt = clamp(cfg.bass, 0.2, 1.8);
      const horns = (st === 'volcanic' || st === 'cinema') ? CALDERA_DARK : CALDERA_HORNS;
      const idx = clamp((calderaIndex || 1) - 1, 0, horns.length - 1);
      const rootHz = horns[idx];

      if (st === 'realistic') {
        // Pure massive realistic volcanic eruption blast + crackling lava geyser (zero brass synth!)
        const sub = ctx.createOscillator();
        const subG = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(84, now);
        sub.frequency.exponentialRampToValueAtTime(24, now + 1.15);
        subG.gain.setValueAtTime(0.0001, now);
        subG.gain.linearRampToValueAtTime(clamp(0.54 * bassAmt, 0.1, 0.8), now + 0.015);
        subG.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        sub.connect(subG); connectVoice(subG, 0.40);
        sub.start(now); sub.stop(now + 1.28);

        const rSrc = ctx.createBufferSource();
        rSrc.buffer = noiseBuf;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(bright(1400), now);
        lp.frequency.exponentialRampToValueAtTime(bright(160), now + 1.15);
        lp.Q.value = 1.4;
        const rg = ctx.createGain();
        rg.gain.setValueAtTime(0.0001, now);
        rg.gain.linearRampToValueAtTime(0.46, now + 0.03);
        rg.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        rSrc.connect(lp); lp.connect(rg); connectVoice(rg, 0.48);
        rSrc.start(now, Math.random() * 0.5, 1.30);

        if (crackleBuf) {
          const cSrc = ctx.createBufferSource();
          cSrc.buffer = crackleBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(bright(1100), now);
          bp.Q.value = 0.8;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0001, now);
          cg.gain.linearRampToValueAtTime(0.32, now + 0.04);
          cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
          cSrc.connect(bp); bp.connect(cg); connectVoice(cg, 0.35);
          cSrc.start(now, Math.random() * 0.4, 1.0);
        }
        return;
      }

      if (st === 'zen') {
        // Warm golden temple gong / resonant singing bowl + soft sub-bloom
        const ratios = [1.0, 1.5, 2.0, 2.76];
        ratios.forEach((r, k) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'sine';
          o.frequency.setValueAtTime(rootHz * 2.0 * r, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.14 / (k * 0.7 + 1), now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 1.65 - k * 0.22);
          o.connect(g); connectVoice(g, 0.65);
          o.start(now); o.stop(now + 1.70);
        });
        return;
      }

      if (st === 'tactile') {
        // Punchy bright ascending power-fifth chime + tight sub-kick!
        const notes = [rootHz * 4, rootHz * 6, rootHz * 8];
        notes.forEach((f, k) => {
          const t0 = now + k * 0.032;
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.type = 'triangle';
          o.frequency.setValueAtTime(f, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.15, t0 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
          o.connect(g); connectVoice(g, 0.25);
          o.start(t0); o.stop(t0 + 0.45);
        });
        const kick = ctx.createOscillator();
        const kg = ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(140, now);
        kick.frequency.exponentialRampToValueAtTime(38, now + 0.24);
        kg.gain.setValueAtTime(0.0001, now);
        kg.gain.linearRampToValueAtTime(0.36 * bassAmt, now + 0.006);
        kg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        kick.connect(kg); connectVoice(kg, 0.15);
        kick.start(now); kick.stop(now + 0.30);
        return;
      }

      // Obsidian / Cinema / Volcanic: Deep resonant brassy horn + sub-bass drop + magma geyser roar!
      const isCinema = st === 'cinema';
      const isVolc = st === 'volcanic';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = isCinema ? 3.2 : 2.5;
      lp.frequency.setValueAtTime(bright(isCinema ? 120 : 160), now);
      lp.frequency.exponentialRampToValueAtTime(bright(isCinema ? 1450 : 1180), now + (isCinema ? 0.22 : 0.14));
      lp.frequency.exponentialRampToValueAtTime(bright(220), now + (isCinema ? 1.55 : 1.15));

      const hornGain = ctx.createGain();
      hornGain.gain.setValueAtTime(0.0001, now);
      hornGain.gain.linearRampToValueAtTime(isCinema ? 0.32 : 0.28, now + (isCinema ? 0.06 : 0.035));
      hornGain.gain.exponentialRampToValueAtTime(0.0001, now + (isCinema ? 1.65 : 1.25));

      const partials = isVolc
        ? [
          { type: 'sawtooth', mult: 1.0, detune: -7, amp: 0.46 },
          { type: 'sawtooth', mult: 1.498, detune: 8, amp: 0.30 },
          { type: 'sawtooth', mult: 1.189, detune: 3, amp: 0.16 }, // brooding minor 3rd edge
        ]
        : [
          { type: 'sawtooth', mult: 1.0, detune: isCinema ? -8 : -4, amp: 0.45 },
          { type: 'sawtooth', mult: 1.498, detune: isCinema ? 9 : 5, amp: 0.32 },
          { type: 'triangle', mult: 2.0, detune: 0, amp: 0.28 },
        ];
      const stopT = now + (isCinema ? 1.70 : 1.30);
      partials.forEach((p) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = p.type;
        o.frequency.setValueAtTime(rootHz * p.mult, now);
        o.detune.setValueAtTime(p.detune, now);
        g.gain.value = p.amp;
        o.connect(g);
        g.connect(lp);
        o.start(now);
        o.stop(stopT);
      });
      lp.connect(hornGain);
      connectVoice(hornGain, isCinema ? 0.72 : 0.55);

      // Massive sub-bass geyser drop
      const sub = ctx.createOscillator();
      const subG = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(96, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 0.90);
      subG.gain.setValueAtTime(0.0001, now);
      subG.gain.linearRampToValueAtTime(clamp(0.42 * bassAmt, 0.08, 0.78), now + 0.015);
      subG.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
      sub.connect(subG);
      connectVoice(subG, 0.35);
      sub.start(now);
      sub.stop(now + 1.02);

      // Turbulent magma geyser roar
      const rSrc = ctx.createBufferSource();
      rSrc.buffer = (isVolc && crackleBuf) ? crackleBuf : noiseBuf;
      const rbp = ctx.createBiquadFilter();
      rbp.type = 'bandpass';
      rbp.Q.value = 1.1;
      rbp.frequency.setValueAtTime(bright(720), now);
      rbp.frequency.exponentialRampToValueAtTime(bright(190), now + 0.95);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.0001, now);
      rg.gain.linearRampToValueAtTime(0.32, now + 0.04);
      rg.gain.exponentialRampToValueAtTime(0.0001, now + 1.02);
      rSrc.connect(rbp);
      rbp.connect(rg);
      connectVoice(rg, 0.50);
      rSrc.start(now, Math.random() * 0.5, 1.05);
    }

    // 8. Post-Run Resolution Harmonic
    function playRunFinish(pct) {
      if (!cfg.finishChord || !canPlay()) return;
      const now = ctx.currentTime + 0.06;
      const st = cfg.style;

      if (pct >= 99.95) {
        const notes = [293.66, 369.99, 440.00, 554.37, 659.25, 880.00];
        notes.forEach((f, idx) => {
          const t0 = now + idx * (st === 'tactile' ? 0.038 : 0.055);
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = st === 'zen' ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(f, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.35);
          osc.connect(g);
          connectVoice(g, 0.62);
          osc.start(t0);
          osc.stop(t0 + 1.40);
        });
      } else if (pct >= 95.0) {
        const notes = [293.66, 440.00, 587.33, 739.99];
        notes.forEach((f, idx) => {
          const t0 = now + idx * 0.048;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = st === 'zen' ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(f, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.10, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.0);
          osc.connect(g);
          connectVoice(g, 0.52);
          osc.start(t0);
          osc.stop(t0 + 1.05);
        });
      } else if (pct >= 88.0) {
        const notes = [293.66, 440.00];
        notes.forEach((f, idx) => {
          const t0 = now + idx * 0.06;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.linearRampToValueAtTime(0.09, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
          osc.connect(g);
          connectVoice(g, 0.38);
          osc.start(t0);
          osc.stop(t0 + 0.70);
        });
      } else {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(164.81, now);
        osc.frequency.exponentialRampToValueAtTime(146.83, now + 0.30);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.06, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        osc.connect(g);
        connectVoice(g, 0.25);
        osc.start(now);
        osc.stop(now + 0.40);
      }
    }

    // 9. Condensed instant-mode audio summary
    function playInstantSummary(opts) {
      if (!canPlay()) return;
      const o = opts || {};
      playMeteorImpact({ elev: o.elev || 1, isGlacier: false, isCaldera: false });
      if (o.calderasHit > 0) playCalderaAwaken(Math.min(4, o.calderasHit), 0.08);
      if (o.glaciersHit > 0) playGlacierRupture(0.12);
    }

    // 10. Instant Sound Lab Audition Previews (auto-unmutes so user always hears test clicks!)
    function audition(kind) {
      if (muted) setMuted(false);
      if (!canPlay()) return;
      if (kind === 'impact') {
        playMeteorLaunch(0.28);
        playMeteorImpact({ elev: 3, isGlacier: false, isCaldera: false }, 0.27);
      } else if (kind === 'chain') {
        // 7-step sample cascade: Mountain -> Hill -> Plain -> Plain -> Ash -> Hill -> Mountain!
        const seq = [
          { t: 0.00, elev: 3, ash: 0.0 },
          { t: 0.09, elev: 2, ash: 0.0 },
          { t: 0.17, elev: 1, ash: 0.0 },
          { t: 0.24, elev: 1, ash: 0.0 },
          { t: 0.32, elev: 1, ash: 0.68 },
          { t: 0.41, elev: 2, ash: 0.0 },
          { t: 0.50, elev: 3, ash: 0.0 },
        ];
        seq.forEach((item, idx) => {
          playPlateErupt({ elev: item.elev, ash: item.ash, chainStep: idx + 1, batchCount: 2, speed: 1 }, item.t);
        });
      } else if (kind === 'caldera') {
        playCalderaAwaken(2, 0.0);
      } else if (kind === 'glacier') {
        playGlacierRupture(0.0);
        playQuenchSteam(2, 0.18);
        playQuenchSteam(3, 0.38);
      }
    }

    return {
      unlock,
      isMuted,
      setMuted,
      toggleMute,
      getSettings,
      setSettings,
      setPreset,
      playAimLock,
      playAimCancel,
      playMeteorLaunch,
      playMeteorImpact,
      playPlateErupt,
      playGlacierRupture,
      playQuenchSteam,
      playCalderaAwaken,
      playRunFinish,
      playInstantSummary,
      audition,
      isUnlocked: () => unlocked,
    };
  }

  const api = { create, AUDIO_PRESETS, DEFAULT_SETTINGS };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof window !== 'undefined') {
    root.TectonicAudio = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
