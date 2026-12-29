/* Tectonic Impact — 3D Voronoi Geodesic Planet Renderer & Daily Controller
 * Features:
 *   - Real Voronoi Tectonic Plates (subduction mountain peaks, rift valleys, shear seams)
 *   - Perched Glacier Lakes + downhill cyan meltwater flood paths & wet quenched rock
 *   - Deep Super-Calderas (pulsing ringed golden-white landmarks)
 *   - Post-Run Diagnostic Clarity: fracture propagation veins, pulsing near-miss bridges,
 *     and prior-best territory silhouette ghost for Run 2-4 planning!
 * Strictly ZERO numbers or text labels rendered on the globe canvas.
 */
(function () {
  'use strict';

  const Sim = window.TectonicSim;
  const Manifest = window.TectonicDailyManifest || null;
  const MESH = Sim.MESH;
  const MAX_DAILY_RUNS = 4;

  const ARCH_LABELS = {
    supercontinent: 'Supercontinent',
    continents: 'Twin Continents',
    ring_of_fire: 'Ring of Fire',
    ash_basins: 'Ash Basins',
    archipelago: 'Archipelago',
  };
  const PRACTICE_ARCHETYPES = Object.keys(ARCH_LABELS);
  const CURATED_SEEDS = new Set(Manifest && Array.isArray(Manifest.PLANETS) ? Manifest.PLANETS.map((p) => p.seed) : []);

  const TIER_LABELS = {
    approachable: 'Approachable',
    medium: 'Medium-High',
    devious: 'Devious',
  };

  const canvasWrap = document.getElementById('canvas-wrap');
  const canvasGL = document.getElementById('globe-gl');
  const canvas2D = document.getElementById('globe-2d');
  const isCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  let preferWebGLBeforeLoss = true;
  let userChose2D = false;
  let useWebGL = false;
  let glRenderer = null;

  function handleGLReady() {
    if (!userChose2D && glRenderer && glRenderer.isReady()) {
      useWebGL = true;
      preferWebGLBeforeLoss = true;
      syncRendererUI();
      resizeCanvas();
    }
  }

  function handleGLContextLost() {
    preferWebGLBeforeLoss = useWebGL;
    useWebGL = false;
    syncRendererUI();
    resizeCanvas();
  }

  function handleGLContextRestored() {
    if (preferWebGLBeforeLoss && !userChose2D && glRenderer && glRenderer.isReady()) {
      useWebGL = true;
      syncRendererUI();
      resizeCanvas();
    }
  }

  glRenderer = (window.TectonicGLRenderer && window.TectonicGLRenderer.create)
    ? window.TectonicGLRenderer.create(canvasGL, MESH, {
      asyncCompile: true,
      onReady: handleGLReady,
      onContextLost: handleGLContextLost,
      onContextRestored: handleGLContextRestored,
    })
    : null;
  const audio = (window.TectonicAudio && window.TectonicAudio.create)
    ? window.TectonicAudio.create()
    : null;
  const ctx = canvas2D.getContext('2d');
  useWebGL = !!(glRenderer && glRenderer.isReady && glRenderer.isReady());
  preferWebGLBeforeLoss = !!glRenderer;

  const elBtnMute = document.getElementById('btn-mute');
  const elMuteLabel = document.getElementById('mute-label');
  const elBtnLab = document.getElementById('btn-lab');
  const elRendererBadge = document.getElementById('renderer-badge');
  const elRenderGL = document.getElementById('render-gl');
  const elRender2D = document.getElementById('render-2d');
  const elOnboardToast = document.getElementById('onboard-toast');
  const elOnboardToastText = document.getElementById('onboard-toast-text');
  const elBtnDismissOnboard = document.getElementById('btn-dismiss-onboard');
  const elBtnHelp = document.getElementById('btn-help');
  const elGuideModal = document.getElementById('guide-modal');
  const elBtnCloseGuide = document.getElementById('btn-close-guide');
  const elBtnStartGuide = document.getElementById('btn-start-guide');
  const elCallout = document.getElementById('callout-banner');
  const elTileInspector = document.getElementById('tile-inspector');
  const elLegendBtns = Array.from(document.querySelectorAll('.legend-item'));
  const elReplayBar = document.getElementById('replay-bar');
  const elBtnReplayPlay = document.getElementById('btn-replay-play');
  const elBtnReplayPrev = document.getElementById('btn-replay-prev');
  const elBtnReplayNext = document.getElementById('btn-replay-next');
  const elReplaySlider = document.getElementById('replay-slider');
  const elReplayMarkers = document.getElementById('replay-markers');
  const elReplayReadout = document.getElementById('replay-readout');

  let labMode = /(?:^|[?&])lab=1(?:&|$)/.test(window.location.search || '');
  function syncLabUI() {
    document.body.classList.toggle('lab-open', labMode);
    if (elBtnLab) {
      elBtnLab.classList.toggle('active', labMode);
      elBtnLab.setAttribute('aria-pressed', labMode ? 'true' : 'false');
    }
  }
  syncLabUI();

  function syncMuteUI() {
    if (!elBtnMute) return;
    const isMuted = !audio || audio.isMuted();
    elBtnMute.classList.toggle('muted', isMuted);
    if (elMuteLabel) elMuteLabel.textContent = isMuted ? 'Muted' : 'Sound';
    elBtnMute.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
  }
  syncMuteUI();

  function syncRendererUI() {
    const glAvail = !!(glRenderer && (!glRenderer.isReady || glRenderer.isReady()));
    if (!glAvail) useWebGL = false;
    canvasGL.classList.toggle('hidden', !useWebGL);
    canvas2D.classList.toggle('hidden', useWebGL);
    if (elRenderGL) {
      elRenderGL.disabled = !glAvail;
      elRenderGL.classList.toggle('active', useWebGL);
    }
    if (elRender2D) {
      elRender2D.classList.toggle('active', !useWebGL);
    }
    if (elRendererBadge) {
      if (useWebGL && glAvail) {
        elRendererBadge.textContent = glRenderer.label;
        elRendererBadge.classList.remove('fallback');
      } else {
        elRendererBadge.textContent = 'Canvas 2D';
        elRendererBadge.classList.add('fallback');
      }
    }
  }
  syncRendererUI();

  // UI elements
  const elPlanetBadge = document.getElementById('planet-badge');
  const elDiffBadge = document.getElementById('diff-badge');
  const elDayCounter = document.getElementById('day-counter');
  const elSurveyArch = document.getElementById('survey-arch');
  const elSurveyPhysics = document.getElementById('survey-physics');
  const elSurveyLoad = document.getElementById('survey-load');

  const elHint = document.getElementById('hint-text');
  const elProgFill = document.getElementById('progress-fill');
  const elModeDaily = document.getElementById('mode-daily');
  const elModeSandbox = document.getElementById('mode-sandbox');
  const elRowPractice = document.getElementById('row-practice');
  const elBtnNewPractice = document.getElementById('btn-new-practice');
  const elBtnToday = document.getElementById('btn-today');
  const elBtnPrevDay = document.getElementById('btn-prev-day');
  const elBtnNextDay = document.getElementById('btn-next-day');
  const elBtnRandom = document.getElementById('btn-random');
  const elBtnRun = document.getElementById('btn-run');
  const elBtnClear = document.getElementById('btn-clear');
  const elBtnHeatmap = document.getElementById('btn-heatmap');
  const elBtnOptimal = document.getElementById('btn-optimal');
  const elBtnRecompute = document.getElementById('btn-recompute');
  const elBestScore = document.getElementById('best-score');
  const elBestTier = document.getElementById('best-tier');
  const elBtnGhost = document.getElementById('btn-ghost');
  const elRunStats = document.getElementById('run-stats');
  const elHistory = document.getElementById('history-list');
  const elShareBox = document.getElementById('share-box');
  const elShareTitle = document.getElementById('share-title');
  const elFirstImpactBadge = document.getElementById('first-impact-badge');
  const elSharePreview = document.getElementById('share-preview');
  const elBtnCopyResult = document.getElementById('btn-copy-result');
  const elUtcCountdown = document.getElementById('utc-countdown');
  const elRecStreak = document.getElementById('rec-streak');
  const elRecPlayed = document.getElementById('rec-played');
  const elRecAvg = document.getElementById('rec-avg');
  const elRecBest = document.getElementById('rec-best');

  const elTwistFaults = document.getElementById('twist-faults');
  const elTwistElev = document.getElementById('twist-elev');
  const elTwistGlacier = document.getElementById('twist-glacier');
  const elTwistCaldera = document.getElementById('twist-caldera');
  const presetPillBtns = Array.from(document.querySelectorAll('#physics-presets .pill-btn'));

  // Sound Lab UI elements (live Web Audio audition & tuning)
  const audPresetBtns = Array.from(document.querySelectorAll('#audio-presets .pill-btn'));
  const audTestBtns = Array.from(document.querySelectorAll('.aud-btn'));
  const elAudAimClicks = document.getElementById('aud-aim-clicks');
  const elAudFinishChord = document.getElementById('aud-finish-chord');
  const elAudVol = document.getElementById('aud-vol');
  const elAudMel = document.getElementById('aud-mel');
  const elAudBass = document.getElementById('aud-bass');
  const elAudRev = document.getElementById('aud-rev');
  const elAudBri = document.getElementById('aud-bri');
  const elValAudVol = document.getElementById('val-aud-vol');
  const elValAudMel = document.getElementById('val-aud-mel');
  const elValAudBass = document.getElementById('val-aud-bass');
  const elValAudRev = document.getElementById('val-aud-rev');
  const elValAudBri = document.getElementById('val-aud-bri');
  const elBtnCopyAudio = document.getElementById('btn-copy-audio');

  // Visual Lab UI elements (live WebGL2 tuning)
  const visPresetBtns = Array.from(document.querySelectorAll('#visual-presets .pill-btn'));
  const elVisVeinStyle = document.getElementById('vis-vein-style');
  const elVisBloomOn = document.getElementById('vis-bloom-on');
  const elVisRock = document.getElementById('vis-rock');
  const elVisBevels = document.getElementById('vis-bevels');
  const elVisAtmo = document.getElementById('vis-atmo');
  const elVisSnow = document.getElementById('vis-snow');
  const elVisCoast = document.getElementById('vis-coast');
  const elVisExp = document.getElementById('vis-exp');
  const elVisAmb = document.getElementById('vis-amb');
  const elVisBloom = document.getElementById('vis-bloom');
  const elVisFault = document.getElementById('vis-fault');
  const elVisDark = document.getElementById('vis-dark');
  const elValVisExp = document.getElementById('val-vis-exp');
  const elValVisAmb = document.getElementById('val-vis-amb');
  const elValVisBloom = document.getElementById('val-vis-bloom');
  const elValVisFault = document.getElementById('val-vis-fault');
  const elValVisDark = document.getElementById('val-vis-dark');
  const elBtnCopyVisual = document.getElementById('btn-copy-visual');

  const elArchetype = document.getElementById('param-archetype');
  const elRadius = document.getElementById('param-radius');
  const elPower = document.getElementById('param-power');
  const elDecay = document.getElementById('param-decay');
  const elRelax = document.getElementById('param-relax');
  const elDamp = document.getElementById('param-damp');
  const elOcean = document.getElementById('param-ocean');
  const elPartial = document.getElementById('param-partial');

  const elValRadius = document.getElementById('val-radius');
  const elValPower = document.getElementById('val-power');
  const elValDecay = document.getElementById('val-decay');
  const elValRelax = document.getElementById('val-relax');
  const elValDamp = document.getElementById('val-damp');
  const elValOcean = document.getElementById('val-ocean');
  const elValPartial = document.getElementById('val-partial');

  const elStatMedian = document.getElementById('stat-median');
  const elStatTop10 = document.getElementById('stat-top10');
  const elStatSmooth = document.getElementById('stat-smooth');
  const elStatOptFrac = document.getElementById('stat-optfrac');

  // --- Quaternion & 3D Math Helpers ---
  function qNormalize(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }

  function qMul(a, b) {
    return [
      a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
      a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
      a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
    ];
  }

  function qFromAxisAngle(ax, ay, az, angle) {
    const l = Math.hypot(ax, ay, az) || 1;
    const h = angle * 0.5;
    const s = Math.sin(h) / l;
    return [Math.cos(h), ax * s, ay * s, az * s];
  }

  function qRotateVec(q, vx, vy, vz) {
    const w = q[0], x = q[1], y = q[2], z = q[3];
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [
      vx + w * tx + (y * tz - z * ty),
      vy + w * ty + (z * tx - x * tz),
      vz + w * tz + (x * ty - y * tx),
    ];
  }

  function qSlerp(a, b, t) {
    let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b;
    if (dot < 0) {
      dot = -dot;
      bb = [-b[0], -b[1], -b[2], -b[3]];
    }
    if (dot > 0.9995) {
      return qNormalize([
        a[0] + (bb[0] - a[0]) * t,
        a[1] + (bb[1] - a[1]) * t,
        a[2] + (bb[2] - a[2]) * t,
        a[3] + (bb[3] - a[3]) * t,
      ]);
    }
    const theta0 = Math.acos(Math.min(1, dot));
    const theta = theta0 * t;
    const sinT = Math.sin(theta);
    const sin0 = Math.sin(theta0);
    const s0 = Math.cos(theta) - dot * (sinT / sin0);
    const s1 = sinT / sin0;
    return qNormalize([
      s0 * a[0] + s1 * bb[0],
      s0 * a[1] + s1 * bb[1],
      s0 * a[2] + s1 * bb[2],
      s0 * a[3] + s1 * bb[3],
    ]);
  }

  function qAlignVecToFront(vx, vy, vz) {
    const dot = Math.max(-1, Math.min(1, vz));
    let qRot;
    if (dot < -0.999) {
      qRot = qFromAxisAngle(0, 1, 0, Math.PI);
    } else {
      const ax = vy, ay = -vx, az = 0;
      const al = Math.hypot(ax, ay);
      qRot = al < 1e-5 ? [1, 0, 0, 0] : qFromAxisAngle(ax, ay, az, Math.acos(dot));
    }
    return qNormalize(qRot);
  }

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  const starRng = Sim.mulberry32(99173);
  const STARS = Array.from({ length: 130 }, () => ({
    u: starRng(),
    v: starRng(),
    r: 0.6 + starRng() * 1.4,
    a: 0.25 + starRng() * 0.65,
    ph: starRng() * Math.PI * 2,
  }));

  const TILE_CRACKS = Array.from({ length: MESH.count }, (_, idx) => {
    const cr = Sim.mulberry32(idx * 7919 + 41);
    const lines = [];
    for (let k = 0; k < 5; k++) {
      lines.push({
        mid: 0.35 + cr() * 0.3,
        bend: (cr() - 0.5) * 0.45,
        reach: 0.72 + cr() * 0.28,
      });
    }
    return lines;
  });

  const sunLen = Math.hypot(-0.55, -0.52, 0.72);
  const SUN = [-0.55 / sunLen, -0.52 / sunLen, 0.72 / sunLen];

  function getTodaySeed() {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  // --- Persistence (localStorage) & LAN-safe Clipboard ---
  const DAILY_STORAGE_KEY = 'tectonic_daily_v1';

  function loadDailyStore() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DAILY_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.days && typeof parsed.days === 'object') {
          return {
            days: parsed.days,
            seenOnboarding: !!parsed.seenOnboarding,
            seenGuide: !!parsed.seenGuide,
          };
        }
      }
    } catch (_) {}
    return { days: {}, seenOnboarding: false, seenGuide: false };
  }

  let dailyStore = loadDailyStore();

  function saveDailyStore() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(dailyStore));
      }
    } catch (_) {}
  }

  function getTodayDayNum() {
    return Manifest ? Math.max(1, Manifest.getUtcDayNumber()) : 1;
  }

  let bootTodayNum = getTodayDayNum();
  let rolloverNotified = false;

  function getSavedDay(dayNum) {
    return dailyStore.days[String(dayNum)] || null;
  }

  function isSavedDayComplete(dayNum) {
    const rec = getSavedDay(dayNum);
    return !!(rec && Array.isArray(rec.runs) && rec.runs.length >= MAX_DAILY_RUNS);
  }

  function copyTextSafe(text, onDone) {
    function fallbackCopy() {
      let ok = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (_) {}
      if (onDone) onDone(ok);
    }

    if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        if (onDone) onDone(true);
      }).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function dismissOnboarding() {
    if (elOnboardToast && !elOnboardToast.classList.contains('hidden')) {
      elOnboardToast.classList.add('hidden');
    }
    if (!dailyStore.seenOnboarding) {
      dailyStore.seenOnboarding = true;
      saveDailyStore();
    }
  }

  function initOnboardingToast() {
    if (!elOnboardToast || dailyStore.seenOnboarding) return;
    if (elGuideModal && !elGuideModal.classList.contains('hidden')) return;
    if (elOnboardToastText && isCoarsePointer) {
      elOnboardToastText.textContent = 'Drag to spin · Pinch to zoom · Tap crust to aim, tap again to drop';
    }
    elOnboardToast.classList.remove('hidden');
    setTimeout(() => {
      dismissOnboarding();
    }, 6000);
  }

  function openGuideModal() {
    if (!elGuideModal) return;
    elGuideModal.classList.remove('hidden');
    if (elBtnStartGuide) elBtnStartGuide.focus();
  }

  function closeGuideModal() {
    if (!elGuideModal) return;
    elGuideModal.classList.add('hidden');
    if (!dailyStore.seenGuide) {
      dailyStore.seenGuide = true;
      saveDailyStore();
    }
    initOnboardingToast();
  }

  function initGuideModal() {
    if (!elGuideModal) {
      initOnboardingToast();
      return;
    }
    if (!dailyStore.seenGuide) {
      elGuideModal.classList.remove('hidden');
    } else {
      initOnboardingToast();
    }
  }

  // --- App State ---
  let mode = 'daily';
  let speed = 1;
  let currentDayNum = Manifest ? Math.max(1, Manifest.getUtcDayNumber()) : 1;
  let activeCurated = Manifest ? Manifest.getDailyPlanet(currentDayNum) : null;
  let customSandbox = false;
  let labCustomPhysics = false;
  let currentSeed = activeCurated ? activeCurated.seed : getTodaySeed();
  let params = Object.assign({}, Sim.DEFAULT_PARAMS, Manifest ? Manifest.LOCKED_PHYSICS : {});
  let visual = Object.assign(
    {},
    (window.TectonicGLRenderer && window.TectonicGLRenderer.DEFAULT_VISUAL) || {
      exposure: 0.78, ambient: 0.065, bloomAmt: 0.70, faultIntensity: 0.85, darkPalette: 0.85,
      veinStyle: 4, bloomOn: true, rockDetail: false, hexBevels: true, atmoOn: true, snowCaps: true, coastGlow: true,
    }
  );

  let planet = null;
  let solution = null;
  let simState = null;
  let running = false;
  let showHeatmap = false;
  let showGhostOverlay = false;
  let isOptimalPreview = false;

  let selectedStrikes = [];
  let aimedTile = -1;
  let hoverTile = -1;
  let history = []; // [{ strikes, score, pct, isOptimal, toppledMask, stats, simSnapshot }]
  let inspectingRunIdx = -1;
  let lastOptimalStats = null;
  let bestToppledMask = null; // diagnostic ghost footprint of best run so far!

  // Camera state
  let quat = qNormalize(qFromAxisAngle(0.32, 0.94, 0, -0.45));
  let targetQuat = null;
  let velYaw = 0;
  let velPitch = 0;
  let autoRotateIdle = true;
  let zoomFactor = 1.0;
  let targetZoomFactor = 1.0;

  const TAP_DEADZONE_PX = 6;
  let dragging = false;
  let dragExceeded = false;
  let primaryPointerId = null;
  let pointerStartX = 0;
  let pointerStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let dragDist = 0;
  const activePointers = new Map();
  let pinchStartDist = 0;
  let pinchStartZoom = 1.0;
  let wasPinching = false;

  let meteorQueue = [];
  let meteorWaiting = false;
  let simTickAcc = 0;
  let slowMoTimer = 0;
  let slowMoScale = 1.0;
  let userGrabbedDuringRun = false;
  let sparks = [];
  const eruptAge = new Float32Array(MESH.count);
  const quenchAge = new Float32Array(MESH.count);
  let shakeMag = 0;
  let impactPunch = 0;
  let chainAudioStep = 0;
  let calderasAwakenedRun = 0;
  let animTime = 0;
  let lastTs = 0;

  // Interactive Legend & Event Callout State
  const LEGEND_INFO = {
    caldera: 'Super-Caldera · 4× score jackpot with a thicker cap — route strong chains into it',
    glacier: 'Glacier Lake · Trap! Cracking mountain ice floods downhill and cools magma (0 pts)',
    mountain: 'Mountain · Surges downhill (+44%/step), while steep cliffs resist uphill waves',
    hill: 'Hill · Terraced stepping-stone ramp bridging flat plains and mountain slopes',
    plain: 'Plain · Flat sedimentary waveguide that carries seismic waves farther',
    magma: 'Magma Rift · High-tension crust — glowing edge arcs show strong wave direction',
    ash: 'Ash Basin · Powdery ochre silt that strongly absorbs crossing shockwaves',
    ocean: 'Ocean · Deep water barrier that heavily blocks crossing waves',
  };
  let legendHover = null;
  let legendLocked = null;
  let eventCalloutText = '';
  let eventCalloutTone = '';
  let eventCalloutUntil = 0;
  let lastCalloutKey = '';
  let lastInspectorKey = '';
  let aimPreviewCacheKey = '';
  let aimPreviewCache = null;

  // Post-Run Replay & Timeline Scrubber State
  let scrubFrames = null;
  let scrubEvents = { calderas: [], glaciers: [] };
  let scrubIdx = 0;
  let replayPlaying = false;
  let replayAcc = 0;

  function getActiveLegendFilter() {
    return legendHover || legendLocked || null;
  }

  function syncLegendUI() {
    const active = getActiveLegendFilter();
    elLegendBtns.forEach((btn) => {
      const match = btn.dataset.legend === active;
      btn.classList.toggle('active', match);
      btn.setAttribute('aria-pressed', btn.dataset.legend === legendLocked ? 'true' : 'false');
    });
    updateCalloutUI();
  }

  function showCallout(text, tone, durationMs) {
    eventCalloutText = text || '';
    eventCalloutTone = tone || 'info';
    eventCalloutUntil = performance.now() + (durationMs || 2000);
    updateCalloutUI();
  }

  function clearEventCallout() {
    eventCalloutText = '';
    eventCalloutUntil = 0;
    updateCalloutUI();
  }

  function updateCalloutUI() {
    if (!elCallout) return;
    const leg = getActiveLegendFilter();
    let text = '';
    let tone = '';
    if (leg && LEGEND_INFO[leg]) {
      text = LEGEND_INFO[leg];
      tone = 'tone-legend';
    } else if (eventCalloutText && performance.now() < eventCalloutUntil) {
      text = eventCalloutText;
      tone = eventCalloutTone ? ('tone-' + eventCalloutTone) : '';
    }
    const key = `${tone}|${text}`;
    if (key === lastCalloutKey) return;
    lastCalloutKey = key;
    if (!text) {
      elCallout.className = 'callout-banner hidden';
      elCallout.textContent = '';
    } else {
      elCallout.className = 'callout-banner' + (tone ? ' ' + tone : '');
      elCallout.textContent = text;
    }
  }

  function matchesLegendFilter(i, filter) {
    if (!filter || !planet) return false;
    const isCrust = planet.active[i] === 1;
    if (filter === 'ocean') return !isCrust;
    if (!isCrust) return false;
    const isGlac = !!params.glacierQuench && planet.isGlacier[i] === 1;
    const isCald = !!params.superCalderas && planet.isCaldera[i] === 1;
    if (filter === 'caldera') return isCald;
    if (filter === 'glacier') return isGlac;
    if (filter === 'mountain') return planet.elev[i] === 3 && !isGlac;
    if (filter === 'hill') return planet.elev[i] === 2 && !isCald;
    if (filter === 'plain') return planet.elev[i] === 1 && !isCald && planet.damp[i] < 0.35;
    if (filter === 'magma') return !isGlac && (planet.boundaryType[i] === 2 || planet.stress0[i] >= 0.64);
    if (filter === 'ash') return planet.damp[i] >= 0.28;
    return false;
  }

  function estimateDirectStrikeEnergy(src, tg) {
    const eCfg = Sim.ELEV_CFG;
    const useElev = !!params.elevationPhysics;
    const useDir = !!params.directionalFaults;
    const useGlac = !!params.glacierQuench;
    const srcElev = planet.elev[src];
    let maxR, power;
    if (useGlac && planet.isGlacier[src]) {
      maxR = params.blastRadius * 0.85;
      power = params.blastPower * params.strikeBoost * 0.55;
    } else {
      const reachMult = useElev
        ? (srcElev === 1 ? eCfg.plainReach : srcElev === 2 ? eCfg.hillReach : eCfg.mtnReach)
        : 1.12;
      const pwrBase = useElev
        ? (srcElev === 1 ? eCfg.plainPower : srcElev === 2 ? eCfg.hillPower : eCfg.mtnPower)
        : (0.75 + 0.35 * srcElev);
      maxR = params.blastRadius * reachMult;
      power = params.blastPower * params.strikeBoost * pwrBase;
    }
    if (tg.units > maxR) return 0;
    const u = tg.units / maxR;
    const falloff = Math.max(0.15, 1.0 - 0.78 * u * u);
    const ashFactor = 1.0 - params.dampStrength * tg.ashDamp * 0.78;
    const oceanFactor = 1.0 - params.oceanDamp * tg.oceanCross;
    const dirMult = useDir ? (0.32 + 1.18 * tg.faultAlign * tg.faultAlign) : 1.0;
    let topoMult = 1.0;
    if (useElev) {
      const deltaE = srcElev - planet.elev[tg.j];
      if (deltaE > 0) topoMult = 1.0 + eCfg.slopeDown * deltaE;
      else if (deltaE < 0) topoMult = 1.0 / (1.0 + eCfg.slopeUp * (-deltaE) * (-deltaE));
      else if (srcElev === 1 && planet.elev[tg.j] === 1) topoMult = eCfg.plainFlatBoost;
    }
    return power * falloff * ashFactor * oceanFactor * dirMult * topoMult * 0.56;
  }

  function getAimPreviewInfo(tileIdx) {
    if (!planet || tileIdx < 0 || !planet.active[tileIdx]) return null;
    const key = `${planet.seed}|${params.blastRadius}|${params.blastPower}|${params.directionalFaults}|${params.elevationPhysics}|${params.glacierQuench}|${params.superCalderas}|${tileIdx}`;
    if (key === aimPreviewCacheKey && aimPreviewCache) return aimPreviewCache;

    const useGlac = !!params.glacierQuench;
    const useCald = !!params.superCalderas;
    const targets = planet.waveTargets[tileIdx] || [];
    let glacierStrong = false;
    let glacierWarn = false;
    let calderaStrong = false;
    let calderaWarm = false;
    const directBreaks = [];

    if (useGlac && planet.isGlacier[tileIdx]) {
      glacierStrong = true;
    } else if (useGlac) {
      for (let t = 0; t < targets.length; t++) {
        const tg = targets[t];
        if (!planet.isGlacier[tg.j]) continue;
        const e = estimateDirectStrikeEnergy(tileIdx, tg);
        const postS = planet.stress0[tg.j] + e;
        if (e >= 0.14 && postS >= 0.72) {
          if (postS >= 0.96) glacierStrong = true;
          else glacierWarn = true;
        }
      }
    }

    if (useCald && planet.isCaldera[tileIdx]) {
      calderaStrong = true;
    } else if (useCald) {
      for (let t = 0; t < targets.length; t++) {
        const tg = targets[t];
        if (!planet.isCaldera[tg.j]) continue;
        const e = estimateDirectStrikeEnergy(tileIdx, tg);
        const postS = planet.stress0[tg.j] + e;
        if (e >= 0.16 && postS >= 0.76) {
          if (postS >= 0.98) calderaStrong = true;
          else calderaWarm = true;
        }
      }
    }

    if (!(useGlac && planet.isGlacier[tileIdx])) {
      for (let t = 0; t < targets.length; t++) {
        const tg = targets[t];
        if (useGlac && planet.isGlacier[tg.j]) continue;
        const e = estimateDirectStrikeEnergy(tileIdx, tg);
        if (planet.stress0[tg.j] + e >= 1.0) {
          directBreaks.push(tg.j);
        }
      }
    }

    aimPreviewCacheKey = key;
    aimPreviewCache = { glacierStrong, glacierWarn, calderaStrong, calderaWarm, directBreaks };
    return aimPreviewCache;
  }

  function updateTileInspector() {
    if (!elTileInspector || !planet) return;
    const hideAll = running || meteorWaiting || (dragging && dragExceeded) || showHeatmap || !!getActiveLegendFilter() || replayPlaying;
    const tile = simState ? hoverTile : (aimedTile >= 0 ? aimedTile : hoverTile);
    if (hideAll || tile < 0 || !planet.active[tile]) {
      if (lastInspectorKey !== '') {
        lastInspectorKey = '';
        elTileInspector.classList.add('hidden');
        elTileInspector.innerHTML = '';
      }
      return;
    }

    const isGlac = !!(params.glacierQuench && planet.isGlacier[tile]);
    const isCald = !!(params.superCalderas && planet.isCaldera[tile]);
    const eTier = planet.elev[tile];
    const ash = planet.damp[tile];
    const bType = planet.boundaryType[tile];
    const baseS = planet.stress0[tile];
    const isLocked = aimedTile === tile && !simState;
    const stTick = simState ? simState.tick : -1;
    const key = `${tile}|${isLocked ? 1 : 0}|${simState ? 1 : 0}|${stTick}|${simState && simState.done ? 1 : 0}`;
    if (key === lastInspectorKey) return;
    lastInspectorKey = key;

    let swatchCls = eTier === 3 ? 'sw-mtn' : eTier === 2 ? 'sw-hill' : 'sw-plain';
    let title = eTier === 3 ? 'Mountain' : eTier === 2 ? 'Hill' : 'Sedimentary Plain';
    if (isGlac) { swatchCls = 'sw-glacier'; title = 'Glacier Lake'; }
    else if (isCald) { swatchCls = 'sw-caldera'; title = 'Super-Caldera'; }
    else if (ash >= 0.35) { swatchCls = 'sw-ash'; title = eTier === 2 ? 'Ash Upland' : 'Ash Basin'; }
    else if (bType === 2 && baseS >= 0.62) { swatchCls = 'sw-magma'; title = 'Magma Rift'; }

    const tags = [];
    let desc = '';
    const alerts = [];

    if (simState) {
      // Aftermath / Replay tile inspection
      const toppled = simState.toppled[tile] === 1;
      const glacRup = simState.glacierRuptured[tile] === 1;
      const quenched = simState.quenched[tile] === 1;
      const pkS = simState.stressPeak[tile];
      const nm = !quenched ? Math.max(0, Math.min(1, (pkS - baseS) / Math.max(0.05, 1.0 - baseS))) : 0;

      if (glacRup) {
        tags.push('<span class="ti-tag glacier">Ruptured</span>');
        desc = 'Breached ice reservoir — unleashed a downhill meltwater flood that cooled magma below.';
      } else if (toppled) {
        if (isCald) {
          tags.push('<span class="ti-tag caldera">Awakened · 4×</span>');
          desc = 'Super-Caldera erupted for 4× score and sent a boosted seismic surge outward.';
        } else if (selectedStrikes.indexOf(tile) >= 0) {
          tags.push('<span class="ti-tag hot">Impact Site</span>');
          desc = 'Meteorite touchdown point — launched the initial shockwave along its fault arcs.';
        } else {
          tags.push('<span class="ti-tag hot">Cracked</span>');
          desc = 'Shattered by incoming seismic waves and passed momentum onward.';
        }
      } else if (quenched) {
        tags.push('<span class="ti-tag glacier">Quenched</span>');
        desc = 'Flooded by cold glacial meltwater — heavily resisted incoming seismic waves.';
      } else if (simState.done && !isGlac && nm >= 0.72) {
        tags.push('<span class="ti-tag near">Almost Cracked!</span>');
        desc = 'Pulsing golden rim — nearly shattered! Aim closer or route stronger downhill energy here.';
      } else if (nm >= 0.28) {
        tags.push('<span class="ti-tag warm">Rattled</span>');
        desc = 'Absorbed a seismic tremor, but its crust held firm.';
      } else {
        tags.push('<span class="ti-tag">Untouched</span>');
        desc = isCald
          ? 'Unawakened 4× Super-Caldera — try routing a stronger chain into this region.'
          : isGlac
            ? 'Intact Glacier Lake — safely avoided!'
            : 'Wave did not reach this plate.';
      }
    } else {
      // Pre-strike aim / hover inspection
      if (isGlac) {
        tags.push('<span class="ti-tag glacier">Hazard Trap</span>');
        desc = 'Cracking this lake scores 0 and floods lower valleys with cold water, stopping your chain.';
      } else if (isCald) {
        tags.push('<span class="ti-tag caldera">4× Score</span>');
        tags.push('<span class="ti-tag">Thick Cap</span>');
        desc = 'High-value landmark. Clicking directly rarely wins — chain waves through rifts & slopes into it.';
      } else {
        if (baseS >= 0.66) tags.push('<span class="ti-tag hot">Fragile Rift</span>');
        else if (baseS >= 0.48) tags.push('<span class="ti-tag warm">Stressed</span>');
        else tags.push('<span class="ti-tag">Solid Crust</span>');

        if (ash >= 0.35) {
          tags.push('<span class="ti-tag">Ash Damping</span>');
          desc = 'Powdery ash absorbs shockwaves strongly. Aim around basins or overpower them from rifts.';
        } else if (eTier === 3) {
          desc = 'High granite peak — delivers strong downhill surges (+44%/step) and blocks uphill waves.';
        } else if (eTier === 2) {
          desc = 'Terraced upland — balanced ramp linking flat plains and high mountain ridges.';
        } else {
          desc = 'Flat sedimentary basin — fast seismic waveguide carrying shockwaves farther along glowing arcs.';
        }
      }

      const prev = getAimPreviewInfo(tile);
      if (prev) {
        if (prev.glacierStrong) {
          alerts.push('<span class="ti-alert warn-glacier">⚠ Will rupture Glacier &amp; flood valley</span>');
        } else if (prev.glacierWarn) {
          alerts.push('<span class="ti-alert warn-glacier">⚠ Rattles nearby Glacier Lake</span>');
        }
        if (prev.calderaStrong) {
          alerts.push('<span class="ti-alert good-caldera">★ Directly awakens Super-Caldera (4×)</span>');
        } else if (prev.calderaWarm) {
          alerts.push('<span class="ti-alert warm-caldera">⚡ Pressurizes nearby Super-Caldera</span>');
        }
        if (!isGlac) {
          const nHits = prev.directBreaks.length;
          if (nHits > 0) {
            alerts.push(`<span class="ti-alert direct-hits">First wave cracks ${nHits} ${nHits === 1 ? 'plate' : 'plates'}</span>`);
          } else {
            alerts.push('<span class="ti-alert">Weak first wave — try a rift or downhill ridge</span>');
          }
        }
      }
      if (isLocked) {
        alerts.push(isCoarsePointer
          ? '<span class="ti-alert aim-hint">Tap again to drop</span>'
          : '<span class="ti-alert aim-hint">Click again or Space to drop</span>');
      }
    }

    elTileInspector.innerHTML =
      `<div class="ti-head"><span class="ti-title"><i class="swatch ${swatchCls}"></i>${title}</span>${tags.join('')}</div>` +
      `<div class="ti-desc">${desc}</div>` +
      (alerts.length > 0 ? `<div class="ti-alerts">${alerts.join('')}</div>` : '');
    elTileInspector.classList.remove('hidden');
  }

  let cssW = 800;
  let cssH = 500;
  let globeCx = 400;
  let globeCy = 250;
  let globeR = 180;
  let lastHitPolys = [];

  function tierForPct(pct) {
    if (pct >= 99.95) return { label: 'Perfect', cls: 'perfect' };
    if (pct >= 99.0) return { label: 'Apex', cls: 'apex' };
    if (pct >= 95.0) return { label: 'Gold', cls: 'gold' };
    if (pct >= 88.0) return { label: 'Silver', cls: 'silver' };
    if (pct >= 75.0) return { label: 'Bronze', cls: 'bronze' };
    return { label: 'Tremor', cls: '' };
  }

  function heatmapColor(t) {
    const u = Math.max(0, Math.min(1, t));
    const stops = [
      [28, 34, 72],
      [48, 86, 152],
      [42, 162, 154],
      [198, 212, 76],
      [255, 206, 62],
    ];
    const p = u * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(p));
    const f = p - i;
    const a = stops[i];
    const b = stops[i + 1];
    return [
      Math.round(a[0] + (b[0] - a[0]) * f),
      Math.round(a[1] + (b[1] - a[1]) * f),
      Math.round(a[2] + (b[2] - a[2]) * f),
    ];
  }

  function setPresetPillActive(key) {
    presetPillBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === key);
    });
  }

  function syncUIFromParams(p) {
    elArchetype.value = p.archetype || 'supercontinent';
    elRadius.value = String(p.blastRadius);
    elPower.value = String(p.blastPower);
    elDecay.value = String(p.chainDecay);
    elRelax.value = String(p.relaxRate);
    elDamp.value = String(p.dampStrength);
    elOcean.value = String(p.oceanDamp);
    elPartial.value = String(p.partialCredit);
    elTwistFaults.checked = !!p.directionalFaults;
    elTwistElev.checked = !!p.elevationPhysics;
    elTwistGlacier.checked = !!p.glacierQuench;
    elTwistCaldera.checked = !!p.superCalderas;
    elValRadius.textContent = p.blastRadius.toFixed(2);
    elValPower.textContent = p.blastPower.toFixed(3);
    elValDecay.textContent = p.chainDecay.toFixed(2);
    elValRelax.textContent = p.relaxRate.toFixed(3);
    elValDamp.textContent = p.dampStrength.toFixed(2);
    elValOcean.textContent = p.oceanDamp.toFixed(2);
    elValPartial.textContent = p.partialCredit.toFixed(2);
  }

  function syncModeUI() {
    elModeDaily.classList.toggle('active', mode === 'daily');
    elModeSandbox.classList.toggle('active', mode === 'sandbox');
    if (elRowPractice) {
      elRowPractice.classList.toggle('hidden', mode !== 'sandbox');
    }
  }

  function enterSandboxCustom() {
    customSandbox = true;
    labCustomPhysics = true;
    activeCurated = null;
    if (mode !== 'sandbox') {
      mode = 'sandbox';
    }
    syncModeUI();
  }

  function pickNonCuratedPracticeSeed() {
    for (let tries = 0; tries < 40; tries++) {
      const cand = 100000 + Math.floor(Math.random() * 9800000);
      if (!CURATED_SEEDS.has(cand) && cand !== currentSeed) return cand;
    }
    return 100000 + ((Date.now() ^ (Math.random() * 1e7)) & 0x7fffff);
  }

  function generatePracticePlanet() {
    mode = 'sandbox';
    activeCurated = null;
    customSandbox = true;
    labCustomPhysics = false;
    syncModeUI();

    const arch = PRACTICE_ARCHETYPES[Math.floor(Math.random() * PRACTICE_ARCHETYPES.length)];
    const locked = Object.assign({}, Sim.DEFAULT_PARAMS, Manifest ? Manifest.LOCKED_PHYSICS : {}, {
      archetype: arch,
      strikes: 1,
    });
    syncUIFromParams(locked);
    setPresetPillActive('faultline');

    // Guarantee seed is strictly outside the 365 curated daily worlds (and has clean 3 mountain glaciers!)
    let chosenSeed = pickNonCuratedPracticeSeed();
    for (let attempt = 0; attempt < 8; attempt++) {
      const testP = Sim.generatePlanet(chosenSeed, locked);
      const glacs = testP.glacierTiles || [];
      if (glacs.length === 3 && glacs.every((g) => testP.elev[g] === 3)) break;
      chosenSeed = pickNonCuratedPracticeSeed();
    }
    currentSeed = chosenSeed;
    rebuildWorld(true);
  }

  function applyPreset(key) {
    const pr = Sim.PRESETS[key];
    if (!pr) return;
    enterSandboxCustom();
    elRadius.value = String(pr.blastRadius);
    elPower.value = String(pr.blastPower);
    elDecay.value = String(pr.chainDecay);
    elRelax.value = String(pr.relaxRate);
    elDamp.value = String(pr.dampStrength);
    elOcean.value = String(pr.oceanDamp);
    elPartial.value = String(pr.partialCredit);
    setPresetPillActive(key);
    rebuildWorld(true);
  }

  function readParamsFromUI() {
    params = {
      archetype: elArchetype.value,
      strikes: 1,
      blastRadius: parseFloat(elRadius.value),
      blastPower: parseFloat(elPower.value),
      strikeBoost: Sim.DEFAULT_PARAMS.strikeBoost,
      chainDecay: parseFloat(elDecay.value),
      relaxRate: parseFloat(elRelax.value),
      dampStrength: parseFloat(elDamp.value),
      oceanDamp: parseFloat(elOcean.value),
      partialCredit: parseFloat(elPartial.value),
      directionalFaults: !!elTwistFaults.checked,
      elevationPhysics: !!elTwistElev.checked,
      glacierQuench: !!elTwistGlacier.checked,
      superCalderas: !!elTwistCaldera.checked,
    };
    elValRadius.textContent = params.blastRadius.toFixed(2);
    elValPower.textContent = params.blastPower.toFixed(3);
    elValDecay.textContent = params.chainDecay.toFixed(2);
    elValRelax.textContent = params.relaxRate.toFixed(3);
    elValDamp.textContent = params.dampStrength.toFixed(2);
    elValOcean.textContent = params.oceanDamp.toFixed(2);
    elValPartial.textContent = params.partialCredit.toFixed(2);
  }

  function ensureFullHeatmap() {
    if (solution && !solution.scoresByTile) {
      solution = Sim.computeHeatmapAndOptimum(planet, params);
      updateAnalyticsUI();
    }
  }

  function loadCuratedDay(dayNum) {
    if (!Manifest) {
      rebuildWorld(true);
      return;
    }
    currentDayNum = Math.max(1, Math.floor(dayNum || getTodayDayNum()));
    activeCurated = Manifest.getDailyPlanet(currentDayNum);
    customSandbox = false;
    labCustomPhysics = false;
    currentSeed = activeCurated.seed;
    const locked = Object.assign({}, Sim.DEFAULT_PARAMS, Manifest.LOCKED_PHYSICS, {
      archetype: activeCurated.arch,
      strikes: 1,
    });
    syncUIFromParams(locked);
    setPresetPillActive('faultline');
    syncModeUI();
    rebuildWorld(true);
  }

  function updatePlanetHeaderUI(loadMs, usedCache) {
    if (activeCurated && !customSandbox) {
      const pad = String(activeCurated.catalogNumber || activeCurated.day).padStart(3, '0');
      elPlanetBadge.textContent = `Planet #${pad} · ${activeCurated.name}`;
      elDayCounter.textContent = `#${pad}`;
      elDiffBadge.textContent = TIER_LABELS[activeCurated.tier] || activeCurated.tier;
      elDiffBadge.className = 'diff-badge ' + activeCurated.tier;
      elSurveyArch.textContent = ARCH_LABELS[activeCurated.arch] || activeCurated.arch;
      elSurveyPhysics.textContent = 'Locked · 1 Meteor';
      elSurveyLoad.textContent = usedCache ? `Instant (${loadMs.toFixed(1)} ms)` : `${Math.round(loadMs)} ms`;
    } else if (!labCustomPhysics) {
      elPlanetBadge.textContent = `Practice #${currentSeed % 10000}`;
      elDayCounter.textContent = 'Free';
      elDiffBadge.textContent = 'Practice';
      elDiffBadge.className = 'diff-badge custom';
      elSurveyArch.textContent = ARCH_LABELS[params.archetype] || params.archetype;
      elSurveyPhysics.textContent = 'Locked · 1 Meteor';
      elSurveyLoad.textContent = `${Math.round(loadMs)} ms`;
    } else {
      elPlanetBadge.textContent = `Custom #${currentSeed % 10000}`;
      elDayCounter.textContent = 'Lab';
      elDiffBadge.textContent = 'Lab';
      elDiffBadge.className = 'diff-badge custom';
      elSurveyArch.textContent = ARCH_LABELS[params.archetype] || params.archetype;
      elSurveyPhysics.textContent = 'Custom · 1 Meteor';
      elSurveyLoad.textContent = `${Math.round(loadMs)} ms`;
    }
  }

  function dailyLocked() {
    return mode === 'daily' && history.filter((h) => !h.isOptimal).length >= MAX_DAILY_RUNS;
  }

  function isTodayCurated() {
    return !!(activeCurated && !customSandbox && currentDayNum === getTodayDayNum());
  }

  function canRevealAnswers() {
    if (dailyLocked()) return true;
    if (mode === 'sandbox') {
      // Never let Practice mode spoil Today's unfinished Daily planet (unless Lab mode is explicitly on)
      if (!labMode && isTodayCurated() && !isSavedDayComplete(getTodayDayNum())) return false;
      return true;
    }
    return false;
  }

  function computeLifetimeStats() {
    const days = dailyStore.days || {};
    const completedNums = [];
    let sumBest = 0;
    let bestEver = 0;
    let perfectCount = 0;
    let firstImpactCount = 0;

    for (const k of Object.keys(days)) {
      const rec = days[k];
      if (!rec || !rec.completed) continue;
      const dn = Number(rec.dayNum || k);
      if (Number.isFinite(dn)) completedNums.push(dn);
      const bp = Number(rec.bestPct) || 0;
      sumBest += bp;
      if (bp > bestEver) bestEver = bp;
      if (bp >= 99.95) perfectCount++;
      if (rec.firstImpact) firstImpactCount++;
    }

    const doneSet = new Set(completedNums);
    const todayNum = getTodayDayNum();
    let streak = 0;
    let cursor = doneSet.has(todayNum) ? todayNum : (doneSet.has(todayNum - 1) ? todayNum - 1 : -1);
    while (cursor >= 1 && doneSet.has(cursor)) {
      streak++;
      cursor--;
    }

    return {
      played: completedNums.length,
      avgBest: completedNums.length > 0 ? sumBest / completedNums.length : 0,
      bestEver,
      perfectCount,
      firstImpactCount,
      streak,
    };
  }

  function updateDailyRecordUI() {
    if (!elRecStreak) return;
    const st = computeLifetimeStats();
    elRecStreak.textContent = `${st.streak}d`;
    elRecPlayed.textContent = String(st.played);
    elRecAvg.textContent = st.played > 0 ? `${st.avgBest.toFixed(1)}%` : '—';
    elRecBest.textContent = st.played > 0 ? `${st.bestEver.toFixed(1)}%` : '—';
  }

  function persistCurrentDailyRuns() {
    if (mode !== 'daily' || !activeCurated || customSandbox) return;
    const playerRuns = history.filter((h) => !h.isOptimal);
    if (playerRuns.length === 0) return;

    let bestPct = 0;
    for (const r of playerRuns) if (r.pct > bestPct) bestPct = r.pct;
    const completed = playerRuns.length >= MAX_DAILY_RUNS;
    const prev = dailyStore.days[String(currentDayNum)];

    dailyStore.days[String(currentDayNum)] = {
      dayNum: currentDayNum,
      seed: activeCurated.seed,
      completed,
      completedAt: completed ? (prev && prev.completedAt ? prev.completedAt : Date.now()) : null,
      bestPct,
      firstImpact: playerRuns[0].pct >= 95.0,
      runs: playerRuns.map((r) => ({
        strikes: r.strikes.slice(),
        score: r.score,
        pct: r.pct,
        stats: r.stats,
      })),
    };
    saveDailyStore();
    updateDailyRecordUI();
  }

  function tierEmoji(cls) {
    if (cls === 'perfect') return '👑';
    if (cls === 'apex') return '🔥';
    if (cls === 'gold') return '🥇';
    if (cls === 'silver') return '🥈';
    if (cls === 'bronze') return '🥉';
    return '🪨';
  }

  function makeProgressBlocks(pct) {
    const filled = Math.max(0, Math.min(10, Math.round(pct / 10)));
    if (pct >= 99.95) return '██████████';
    return '▓'.repeat(filled) + '░'.repeat(10 - filled);
  }

  function buildShareText() {
    const playerRuns = history.filter((h) => !h.isOptimal);
    if (playerRuns.length === 0) return '';

    let bestPct = -1;
    let bestRun = playerRuns[0];
    for (const r of playerRuns) {
      if (r.pct > bestPct) {
        bestPct = r.pct;
        bestRun = r;
      }
    }
    const tier = tierForPct(bestPct);
    const lines = [];

    if (activeCurated && !customSandbox) {
      const pad = String(activeCurated.catalogNumber || activeCurated.day).padStart(3, '0');
      const diffLabel = TIER_LABELS[activeCurated.tier] || activeCurated.tier;
      lines.push(`☄️ TECTONIC IMPACT #${pad} · ${activeCurated.name}`);
      lines.push(`${diffLabel} · ${bestPct.toFixed(1)}% ${tier.label} ${tierEmoji(tier.cls)}`);
    } else {
      lines.push(`☄️ TECTONIC IMPACT · Practice #${currentSeed % 10000}`);
      lines.push(`${bestPct.toFixed(1)}% ${tier.label} ${tierEmoji(tier.cls)}`);
    }

    lines.push('');
    playerRuns.forEach((r, i) => {
      const st = r.stats || { calderasHit: 0, glaciersHit: 0 };
      const icons = [];
      if (st.calderasHit > 0) icons.push('🌋'.repeat(Math.min(4, st.calderasHit)));
      if (st.glaciersHit > 0) icons.push('❄️'.repeat(Math.min(3, st.glaciersHit)));
      const suffix = icons.length > 0 ? ' ' + icons.join('') : '';
      const pctStr = r.pct.toFixed(1).padStart(5, ' ');
      lines.push(`Run ${i + 1} ${makeProgressBlocks(r.pct)} ${pctStr}%${suffix}`);
    });

    const bs = bestRun.stats || { eruptedCount: 0, calderasHit: 0, calderasTotal: 4, glaciersHit: 0 };
    lines.push('');
    lines.push(`Best: ${bs.eruptedCount} plates · 🌋 ${bs.calderasHit}/${bs.calderasTotal} · ❄️ ${bs.glaciersHit}`);

    const metaBits = [];
    if (playerRuns[0].pct >= 95.0) metaBits.push('⚡ First Impact!');
    const life = computeLifetimeStats();
    if (mode === 'daily' && life.streak > 0) metaBits.push(`🔥 Streak: ${life.streak}d`);
    if (metaBits.length > 0) lines.push(metaBits.join(' · '));

    if (typeof window !== 'undefined' && window.location && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
      lines.push(`${window.location.origin}${window.location.pathname}`);
    }

    return lines.join('\n');
  }

  function updateShareBoxUI() {
    if (!elShareBox || !elSharePreview) return;
    const playerRuns = history.filter((h) => !h.isOptimal);
    if (playerRuns.length === 0) {
      elShareBox.classList.add('hidden');
      return;
    }

    let bestPct = 0;
    for (const r of playerRuns) if (r.pct > bestPct) bestPct = r.pct;
    const isFinishedDaily = dailyLocked();
    const isPerfectEarly = bestPct >= 99.95;
    const shouldShow = isFinishedDaily || isPerfectEarly || mode === 'sandbox';

    if (!shouldShow) {
      elShareBox.classList.add('hidden');
      return;
    }

    elShareTitle.textContent = isPerfectEarly
      ? '100% Perfect!'
      : isFinishedDaily
        ? (isTodayCurated() ? 'Daily Complete' : 'Planet Complete')
        : 'Practice Result';
    if (elFirstImpactBadge) {
      elFirstImpactBadge.classList.toggle('hidden', !(playerRuns[0].pct >= 95.0));
    }
    elSharePreview.textContent = buildShareText();
    elShareBox.classList.remove('hidden');
  }

  function updateUtcCountdown() {
    if (!elUtcCountdown) return;
    const liveToday = getTodayDayNum();
    if (liveToday > bootTodayNum) {
      elUtcCountdown.textContent = 'New Planet Ready!';
      elUtcCountdown.classList.add('ready');
      elUtcCountdown.disabled = false;
      elUtcCountdown.title = 'Load today\'s newly released UTC daily planet';
      if (!rolloverNotified) {
        rolloverNotified = true;
        updateDailyRecordUI();
      }
      return;
    }
    rolloverNotified = false;
    elUtcCountdown.classList.remove('ready');
    elUtcCountdown.disabled = true;
    elUtcCountdown.title = 'Time until next UTC daily planet';
    const now = new Date();
    const nextUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const remSec = Math.max(1, Math.ceil((nextUtc - now.getTime()) / 1000));
    const hh = String(Math.floor(remSec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((remSec % 3600) / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    elUtcCountdown.textContent = `Next in ${hh}:${mm}:${ss}`;
  }

  function focusTile(tileIdx) {
    if (tileIdx == null || tileIdx < 0) return;
    targetQuat = qAlignVecToFront(MESH.nx[tileIdx], MESH.ny[tileIdx], MESH.nz[tileIdx]);
    velYaw = 0;
    velPitch = 0;
    autoRotateIdle = false;
  }

  function rebuildWorld(resetHistory) {
    const t0 = performance.now();
    running = false;
    meteorWaiting = false;
    meteorQueue = [];
    sparks = [];
    isOptimalPreview = false;
    slowMoTimer = 0;
    slowMoScale = 1.0;
    userGrabbedDuringRun = false;
    scrubFrames = null;
    scrubEvents = { calderas: [], glaciers: [] };
    scrubIdx = 0;
    replayPlaying = false;
    legendLocked = null;
    clearEventCallout();
    syncLegendUI();
    readParamsFromUI();
    planet = Sim.generatePlanet(currentSeed, params);

    let usedCache = false;
    if (activeCurated && !customSandbox) {
      // Instant startup: use pre-baked optimum from daily_manifest.js; compute full heatmap lazily on demand!
      usedCache = true;
      solution = {
        optimalStrikes: [activeCurated.optTile],
        optimalScore: activeCurated.optScore,
        bestSingleScore: activeCurated.optScore,
        scoresByTile: null,
        analytics: {
          medianPct: activeCurated.stats.med,
          top10AreaPct: activeCurated.stats.top10,
          neighborSmoothness: activeCurated.stats.sm,
          optOfCrustPct: activeCurated.stats.optCr,
          crustCount: planet.activeIndices.length,
        },
      };
    } else {
      solution = Sim.computeHeatmapAndOptimum(planet, params);
    }

    simState = null;
    selectedStrikes = [];
    aimedTile = -1;
    inspectingRunIdx = -1;
    lastOptimalStats = null;
    eruptAge.fill(0);
    quenchAge.fill(0);
    if (resetHistory) {
      history = [];
      bestToppledMask = null;
      showGhostOverlay = false;
      showHeatmap = (mode === 'sandbox' && canRevealAnswers()) ? showHeatmap : false;
      autoRotateIdle = true;

      // Restore persisted daily runs deterministically on reload / revisit!
      if (mode === 'daily' && activeCurated && !customSandbox) {
        const saved = getSavedDay(currentDayNum);
        if (saved && saved.seed === activeCurated.seed && Array.isArray(saved.runs) && saved.runs.length > 0) {
          for (const r of saved.runs) {
            if (!Array.isArray(r.strikes) || r.strikes.length === 0) continue;
            const res = Sim.runFullSim(planet, r.strikes, params);
            const pct = Math.min(100, (res.score / Math.max(1e-6, solution.optimalScore)) * 100);
            history.push({
              strikes: r.strikes.slice(),
              score: res.score,
              pct,
              isOptimal: false,
              toppledMask: new Uint8Array(res.state.toppled),
              stats: {
                eruptedCount: res.eruptedCount,
                calderasHit: res.calderasHit,
                calderasTotal: (planet.calderaTiles || []).length,
                glaciersHit: res.glaciersTriggered,
                quenchedCount: res.quenchedCount,
              },
              simSnapshot: cloneSimSnapshot(res.state),
            });
          }
          if (history.length > 0) {
            const lastIdx = history.length - 1;
            inspectingRunIdx = lastIdx;
            simState = history[lastIdx].simSnapshot;
            selectedStrikes = history[lastIdx].strikes.slice();
            eruptAge.fill(3.0);
            quenchAge.fill(2.0);
            autoRotateIdle = false;
            if (dailyLocked()) {
              showHeatmap = true;
              ensureFullHeatmap();
              if (solution.optimalStrikes.length > 0) focusTile(solution.optimalStrikes[0]);
            } else if (selectedStrikes.length > 0) {
              focusTile(selectedStrikes[0]);
            }
            initScrubForStrikes(selectedStrikes);
          }
        }
      }
    }
    if (showHeatmap) ensureFullHeatmap();
    const loadMs = performance.now() - t0;
    elProgFill.style.width = '0%';
    updatePlanetHeaderUI(loadMs, usedCache);
    updateAnalyticsUI();
    updateHistoryUI();
    updateDailyRecordUI();
    updateReplayUI();
    updateButtons();
  }

  function updateAnalyticsUI() {
    const a = solution.analytics;
    elStatMedian.textContent = a.medianPct.toFixed(1) + '%';
    elStatTop10.textContent = a.top10AreaPct.toFixed(1) + '%';
    elStatSmooth.textContent = a.neighborSmoothness.toFixed(2);
    elStatOptFrac.textContent = a.optOfCrustPct.toFixed(0) + '%';
  }

  function updateButtons() {
    const locked = dailyLocked();
    const canReveal = canRevealAnswers();
    const hasAim = aimedTile >= 0 || (selectedStrikes.length === params.strikes && !simState);
    elBtnRun.disabled = running || meteorWaiting || locked || !hasAim;
    elBtnClear.disabled = running || meteorWaiting || (selectedStrikes.length === 0 && aimedTile < 0 && !simState && !showHeatmap && !showGhostOverlay && !(mode === 'sandbox' && history.length > 0));
    elBtnHeatmap.disabled = !canReveal;
    elBtnHeatmap.textContent = showHeatmap ? 'Hide Heatmap' : 'Heatmap';
    elBtnOptimal.disabled = running || meteorWaiting || !canReveal;
    if (elBtnGhost) {
      elBtnGhost.disabled = !bestToppledMask;
      elBtnGhost.classList.toggle('active', !!(showGhostOverlay && bestToppledMask));
    }

    if (meteorWaiting) {
      elHint.textContent = 'Meteorite incoming...';
    } else if (running) {
      elHint.textContent = isOptimalPreview
        ? 'Replaying 100% optimal impact — follow the glowing fracture veins!'
        : 'Seismic waves propagating — watch out for ruptured glacier meltwater floods!';
    } else if (locked) {
      elHint.textContent = 'Daily runs complete — click Runs 1–4 to inspect, view Heatmap, or Play 100%.';
    } else if (aimedTile >= 0) {
      elHint.textContent = isCoarsePointer
        ? 'Target locked — tap it again or tap Drop Meteor to fire (drag to inspect).'
        : 'Target locked — tap it again, click Drop Meteor, or press Space to fire (drag to inspect).';
    } else if (inspectingRunIdx >= 0 && simState && simState.done) {
      elHint.textContent = `Inspecting Run ${inspectingRunIdx + 1} aftermath — glowing rims almost cracked! Tap crust to aim next strike.`;
    } else if (simState && simState.done) {
      elHint.textContent = 'Glowing pulsing rims almost cracked! Click any Run to inspect, or tap crust to aim your next strike.';
    } else if (selectedStrikes.length < params.strikes) {
      const rem = params.strikes - selectedStrikes.length;
      const zoomHint = isCoarsePointer ? 'Pinch to zoom' : 'Scroll to zoom';
      elHint.textContent = rem === 1
        ? `Drag to orbit · ${zoomHint} · Tap any crust plate to aim.`
        : `Drag to orbit · ${zoomHint} · Tap ${rem} crust plates to aim.`;
    } else {
      elHint.textContent = 'Press Drop Meteor or Space to launch the cascade.';
    }
  }

  function updateRunStatsUI() {
    if (!elRunStats) return;
    const playerRuns = history.filter((h) => !h.isOptimal);
    let stats = null;
    let tagHtml = '';

    if (isOptimalPreview && lastOptimalStats) {
      stats = lastOptimalStats;
      tagHtml = '<span class="run-chip optimal-tag">100% Optimal</span>';
    } else if (inspectingRunIdx >= 0 && playerRuns[inspectingRunIdx]) {
      stats = playerRuns[inspectingRunIdx].stats;
      tagHtml = `<span class="run-chip"><strong>Run ${inspectingRunIdx + 1}</strong></span>`;
    } else if (playerRuns.length > 0) {
      const latest = playerRuns[playerRuns.length - 1];
      stats = latest.stats;
      tagHtml = `<span class="run-chip"><strong>Run ${playerRuns.length}</strong></span>`;
    }

    if (!stats) {
      elRunStats.innerHTML = '';
      elRunStats.classList.add('hidden');
      return;
    }

    const parts = [tagHtml];
    parts.push(`<span class="run-chip"><strong>${stats.eruptedCount}</strong> Plates</span>`);
    if (params.superCalderas && stats.calderasTotal > 0) {
      const cls = stats.calderasHit > 0 ? 'run-chip caldera-hit' : 'run-chip';
      parts.push(`<span class="${cls}"><strong>${stats.calderasHit}/${stats.calderasTotal}</strong> Calderas</span>`);
    }
    if (params.glacierQuench) {
      if (stats.glaciersHit > 0) {
        const lbl = stats.glaciersHit === 1 ? 'Glacier Flooded' : 'Glaciers Flooded';
        parts.push(`<span class="run-chip glacier-hit"><strong>${stats.glaciersHit}</strong> ${lbl}</span>`);
      } else {
        parts.push('<span class="run-chip glacier-ok"><strong>0</strong> Glaciers</span>');
      }
    }
    elRunStats.innerHTML = parts.join('');
    elRunStats.classList.remove('hidden');
  }

  function updateLiveRunStats(isReplay) {
    if (!elRunStats || !simState || !planet || !solution) return;
    const sc = Sim.scoreState(planet, simState);
    const pct = Math.min(100, (sc.total / Math.max(1e-6, solution.optimalScore)) * 100);
    const calTotal = (planet.calderaTiles || []).length;
    const tagCls = isReplay ? 'run-chip optimal-tag' : 'run-chip live-tag';
    const tagLabel = isReplay ? `Replay · ${pct.toFixed(1)}%` : `Live · ${pct.toFixed(1)}%`;
    const parts = [`<span class="${tagCls}">${tagLabel}</span>`];
    parts.push(`<span class="run-chip"><strong>${sc.eruptedCount}</strong> Plates</span>`);
    if (params.superCalderas && calTotal > 0) {
      const cls = sc.calderasHit > 0 ? 'run-chip caldera-hit' : 'run-chip';
      parts.push(`<span class="${cls}"><strong>${sc.calderasHit}/${calTotal}</strong> Calderas</span>`);
    }
    if (params.glacierQuench) {
      if (simState.glaciersTriggered > 0) {
        const lbl = simState.glaciersTriggered === 1 ? 'Glacier Flood' : 'Glaciers Flooded';
        parts.push(`<span class="run-chip glacier-hit"><strong>${simState.glaciersTriggered}</strong> ${lbl}</span>`);
      } else {
        parts.push('<span class="run-chip glacier-ok"><strong>0</strong> Glaciers</span>');
      }
    }
    elRunStats.innerHTML = parts.join('');
    elRunStats.classList.remove('hidden');
  }

  function cloneReplayFrame(st) {
    return {
      planet: st.planet,
      params: st.params,
      stress: new Float32Array(st.stress),
      stressPeak: new Float32Array(st.stressPeak),
      toppled: new Uint8Array(st.toppled),
      toppleTick: new Int16Array(st.toppleTick),
      parentTile: new Int16Array(st.parentTile),
      lastHitBy: new Int16Array(st.lastHitBy),
      hitFlash: new Float32Array(st.hitFlash),
      glacierRuptured: new Uint8Array(st.glacierRuptured),
      quenched: new Uint8Array(st.quenched),
      quenchFlash: new Float32Array(st.quenchFlash),
      floodParent: new Int16Array(st.floodParent),
      floodQueue: st.floodQueue.map((f) => ({ tile: f.tile, depth: f.depth, delay: f.delay })),
      quenchedCount: st.quenchedCount,
      glaciersTriggered: st.glaciersTriggered,
      waves: st.waves.map((w) => ({ src: w.src, radius: w.radius, prevRadius: w.prevRadius, maxR: w.maxR, power: w.power })),
      tick: st.tick,
      maxTicks: st.maxTicks,
      done: st.done,
    };
  }

  function clearScrubTimeline() {
    scrubFrames = null;
    scrubEvents = { calderas: [], glaciers: [] };
    scrubIdx = 0;
    replayPlaying = false;
    replayAcc = 0;
    updateReplayUI();
  }

  function initScrubForStrikes(strikes) {
    if (!planet || !strikes || strikes.length === 0) {
      clearScrubTimeline();
      return;
    }
    const st = Sim.createSimState(planet, strikes, params);
    const frames = [cloneReplayFrame(st)];
    const calderas = [];
    const glaciers = [];
    let prevCald = 0;
    let prevGlac = st.glaciersTriggered;
    if (prevGlac > 0) glaciers.push(0);
    if (params.superCalderas) {
      for (const s of strikes) {
        if (planet.isCaldera[s] && st.toppled[s]) prevCald++;
      }
      if (prevCald > 0) calderas.push(0);
    }

    while (!st.done) {
      Sim.stepSim(st);
      const tIdx = frames.length;
      if (params.superCalderas) {
        let cNow = 0;
        const cTiles = planet.calderaTiles || [];
        for (let k = 0; k < cTiles.length; k++) {
          if (st.toppled[cTiles[k]]) cNow++;
        }
        if (cNow > prevCald) {
          calderas.push(tIdx);
          prevCald = cNow;
        }
      }
      if (st.glaciersTriggered > prevGlac) {
        glaciers.push(tIdx);
        prevGlac = st.glaciersTriggered;
      }
      frames.push(cloneReplayFrame(st));
    }

    scrubFrames = frames;
    scrubEvents = { calderas, glaciers };
    scrubIdx = frames.length - 1;
    replayPlaying = false;
    replayAcc = 0;
    updateReplayUI();
  }

  function applyScrubFrame(idx, announceEvents) {
    if (!scrubFrames || scrubFrames.length === 0) return;
    const maxIdx = scrubFrames.length - 1;
    scrubIdx = Math.max(0, Math.min(maxIdx, idx | 0));
    const frame = scrubFrames[scrubIdx];
    simState = frame;
    if (showHeatmap && scrubIdx < maxIdx) {
      showHeatmap = false;
      updateButtons();
    }
    const acts = planet.activeIndices;
    for (let k = 0; k < acts.length; k++) {
      const i = acts[k];
      if (frame.toppled[i]) {
        const dticks = Math.max(0, frame.tick - Math.max(0, frame.toppleTick[i]));
        eruptAge[i] = frame.done ? 3.0 : Math.min(3.5, 0.03 + dticks / 14.0);
      } else if (frame.glacierRuptured[i]) {
        eruptAge[i] = frame.done ? 3.0 : Math.max(0.06, 1.0 - frame.quenchFlash[i]);
      } else {
        eruptAge[i] = 0;
      }
      quenchAge[i] = frame.quenched[i] ? (frame.done ? 1.5 : Math.max(0.06, 1.0 - frame.quenchFlash[i])) : 0;
    }

    if (announceEvents) {
      if (scrubEvents.glaciers.indexOf(scrubIdx) >= 0) {
        showCallout('Glacier Ruptured! · Meltwater flood cooling valley', 'glacier', 1800);
      } else if (scrubEvents.calderas.indexOf(scrubIdx) >= 0) {
        showCallout('Super-Caldera Awakened! · 4× Score', 'caldera', 1800);
      }
    }

    if (frame.done) {
      elProgFill.style.width = '100%';
      updateRunStatsUI();
    } else {
      elProgFill.style.width = `${Math.round((scrubIdx / Math.max(1, maxIdx)) * 100)}%`;
      updateLiveRunStats(true);
    }
    updateReplayUI();
  }

  function updateReplayUI() {
    if (!elReplayBar) return;
    const canShow = !running && !meteorWaiting && scrubFrames && scrubFrames.length > 1 && !!simState;
    elReplayBar.classList.toggle('hidden', !canShow);
    if (!canShow) return;

    const maxIdx = scrubFrames.length - 1;
    elReplaySlider.max = String(maxIdx);
    elReplaySlider.value = String(scrubIdx);
    if (elBtnReplayPlay) {
      elBtnReplayPlay.innerHTML = replayPlaying ? '&#10074;&#10074;' : '&#9654;';
      elBtnReplayPlay.classList.toggle('playing', replayPlaying);
      elBtnReplayPlay.title = replayPlaying ? 'Pause replay' : 'Replay cascade step-by-step';
    }
    if (elBtnReplayPrev) elBtnReplayPrev.disabled = scrubIdx <= 0;
    if (elBtnReplayNext) elBtnReplayNext.disabled = scrubIdx >= maxIdx;

    if (elReplayMarkers) {
      const marks = [];
      for (let i = 0; i < scrubEvents.calderas.length; i++) {
        const pctX = (scrubEvents.calderas[i] / Math.max(1, maxIdx)) * 100;
        marks.push(`<i class="replay-mark mk-caldera" style="left:${pctX.toFixed(1)}%" title="Super-Caldera awakened"></i>`);
      }
      for (let i = 0; i < scrubEvents.glaciers.length; i++) {
        const pctX = (scrubEvents.glaciers[i] / Math.max(1, maxIdx)) * 100;
        marks.push(`<i class="replay-mark mk-glacier" style="left:${pctX.toFixed(1)}%" title="Glacier Lake ruptured"></i>`);
      }
      const mHtml = marks.join('');
      if (elReplayMarkers.innerHTML !== mHtml) elReplayMarkers.innerHTML = mHtml;
    }

    if (elReplayReadout) {
      const sc = Sim.scoreState(planet, scrubFrames[scrubIdx]);
      const pct = Math.min(100, (sc.total / Math.max(1e-6, solution.optimalScore)) * 100);
      elReplayReadout.textContent = `Step ${scrubIdx}/${maxIdx} · ${pct.toFixed(1)}%`;
    }
  }

  function cloneSimSnapshot(st) {
    return {
      planet: st.planet,
      params: st.params,
      stress: new Float32Array(st.stress),
      stressPeak: new Float32Array(st.stressPeak),
      toppled: new Uint8Array(st.toppled),
      toppleTick: new Int16Array(st.toppleTick),
      parentTile: new Int16Array(st.parentTile),
      lastHitBy: new Int16Array(st.lastHitBy),
      hitFlash: new Float32Array(MESH.count),
      glacierRuptured: new Uint8Array(st.glacierRuptured),
      quenched: new Uint8Array(st.quenched),
      quenchFlash: new Float32Array(MESH.count),
      floodParent: new Int16Array(st.floodParent),
      floodQueue: [],
      quenchedCount: st.quenchedCount,
      glaciersTriggered: st.glaciersTriggered,
      waves: [],
      tick: st.tick,
      maxTicks: st.maxTicks,
      done: true,
    };
  }

  function inspectRun(playerIdx) {
    if (running || meteorWaiting) return;
    const playerRuns = history.filter((h) => !h.isOptimal);
    const h = playerRuns[playerIdx];
    if (!h) return;

    if (inspectingRunIdx === playerIdx && simState && !isOptimalPreview) {
      // Toggle inspection off back to clean planet
      inspectingRunIdx = -1;
      simState = null;
      selectedStrikes = [];
      aimedTile = -1;
      eruptAge.fill(0);
      quenchAge.fill(0);
      clearScrubTimeline();
    } else {
      inspectingRunIdx = playerIdx;
      aimedTile = -1;
      isOptimalPreview = false;
      showHeatmap = false;
      simState = h.simSnapshot;
      selectedStrikes = h.strikes.slice();
      eruptAge.fill(3.0);
      quenchAge.fill(2.0);
      initScrubForStrikes(h.strikes);
      if (h.strikes.length > 0) focusTile(h.strikes[0]);
    }
    updateHistoryUI();
    updateButtons();
  }

  function updateHistoryUI() {
    const playerRuns = history.filter((h) => !h.isOptimal);
    if (playerRuns.length === 0) {
      elBestScore.textContent = '—';
      elBestTier.textContent = mode === 'daily' ? `0 / ${MAX_DAILY_RUNS}` : 'Practice';
      elBestTier.className = 'tier-badge';
      elHistory.innerHTML = '<div class="hist-empty">No meteor impacts yet on this planet.</div>';
      bestToppledMask = null;
      showGhostOverlay = false;
      updateRunStatsUI();
      updateShareBoxUI();
      return;
    }

    let bestPct = -1;
    let bestIdx = -1;
    playerRuns.forEach((h, i) => {
      if (h.pct > bestPct) {
        bestPct = h.pct;
        bestIdx = i;
      }
    });

    bestToppledMask = playerRuns[bestIdx].toppledMask;
    const tier = tierForPct(bestPct);
    elBestScore.textContent = bestPct.toFixed(1) + '%';
    elBestTier.textContent = tier.label;
    elBestTier.className = 'tier-badge ' + tier.cls;

    elHistory.innerHTML = '';
    playerRuns.forEach((h, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      const isInsp = (i === inspectingRunIdx && !isOptimalPreview && !!simState);
      row.className = 'hist-row' + (i === bestIdx ? ' best' : '') + (isInsp ? ' inspecting' : '');
      const st = h.stats || { eruptedCount: 0, calderasHit: 0, calderasTotal: 0, glaciersHit: 0 };
      const pips = [];
      for (let c = 0; c < st.calderasHit; c++) pips.push('<i class="pip pip-caldera" title="Super-Caldera awakened"></i>');
      for (let g = 0; g < st.glaciersHit; g++) pips.push('<i class="pip pip-glacier" title="Glacier Lake flooded"></i>');
      row.title = `Click to inspect Run ${i + 1} (${st.eruptedCount} plates, ${st.calderasHit}/${st.calderasTotal} calderas, ${st.glaciersHit} glaciers)`;
      row.innerHTML = `<span>Run ${i + 1}</span><span class="bar"><i style="width:${Math.min(100, h.pct).toFixed(1)}%"></i></span><span class="hist-pips">${pips.join('')}</span><span class="pct">${h.pct.toFixed(1)}%</span>`;
      row.onclick = () => inspectRun(i);
      elHistory.appendChild(row);
    });
    updateRunStatsUI();
    updateShareBoxUI();
  }

  function tileElev(idx, erupted) {
    if (!planet.active[idx]) return 1.0;
    if (erupted) return 1.012;
    const e = planet.elev[idx];
    return e === 1 ? 1.020 : e === 2 ? 1.058 : 1.092;
  }

  function spawnParticles(tileIdx, count, power, customCol, opts) {
    const o = opts || {};
    const nx = MESH.nx[tileIdx], ny = MESH.ny[tileIdx], nz = MESH.nz[tileIdx];
    const elev = (useWebGL && glRenderer && glRenderer.getTilePeakRadius)
      ? (glRenderer.getTilePeakRadius(tileIdx, false) + 0.012)
      : (tileElev(tileIdx, false) + (planet.elev[tileIdx] === 3 ? 0.035 : 0.01));
    const ox = nx * elev, oy = ny * elev, oz = nz * elev;
    const ref = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let ux = ref[1] * nz - ref[2] * ny;
    let uy = ref[2] * nx - ref[0] * nz;
    let uz = ref[0] * ny - ref[1] * nx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;

    const maxSparks = (useWebGL && glRenderer) ? glRenderer.getMaxParticles() : 280;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spread = (0.14 + Math.random() * 0.44) * power;
      const lift = (0.42 + Math.random() * 0.85) * power * (o.liftMult || 1.0);
      sparks.push({
        x: ox, y: oy, z: oz,
        vx: nx * lift + (ux * Math.cos(a) + vx * Math.sin(a)) * spread,
        vy: ny * lift + (uy * Math.cos(a) + vy * Math.sin(a)) * spread,
        vz: nz * lift + (uz * Math.cos(a) + vz * Math.sin(a)) * spread,
        life: 0,
        maxLife: (o.maxLife || 0.42) + Math.random() * (o.lifeVar || 0.55),
        r: 1.4 + Math.random() * 2.2,
        size3d: o.size3d ? (o.size3d * (0.75 + Math.random() * 0.55)) : 0,
        hdr: o.hdr || 2.1,
        alphaMult: o.alphaMult || 0.95,
        gravity: o.gravity != null ? o.gravity : 1.65,
        col: customCol || (Math.random() > 0.35 ? [255, 196, 88] : [255, 108, 42]),
      });
    }
    if (sparks.length > maxSparks) sparks.splice(0, sparks.length - maxSparks);
  }

  function finishRun() {
    running = false;
    meteorWaiting = false;
    slowMoTimer = 0;
    slowMoScale = 1.0;
    elProgFill.style.width = '100%';
    const sc = Sim.scoreState(planet, simState);
    const runStats = {
      eruptedCount: sc.eruptedCount,
      calderasHit: sc.calderasHit,
      calderasTotal: (planet.calderaTiles || []).length,
      glaciersHit: simState.glaciersTriggered,
      quenchedCount: simState.quenchedCount,
    };
    if (!isOptimalPreview) {
      const pct = Math.min(100, (sc.total / Math.max(1e-6, solution.optimalScore)) * 100);
      history.push({
        strikes: selectedStrikes.slice(),
        score: sc.total,
        pct,
        isOptimal: false,
        toppledMask: new Uint8Array(simState.toppled),
        stats: runStats,
        simSnapshot: cloneSimSnapshot(simState),
      });
      inspectingRunIdx = history.filter((h) => !h.isOptimal).length - 1;
      persistCurrentDailyRuns();
      if (mode === 'daily' && dailyLocked()) {
        showHeatmap = true;
        ensureFullHeatmap();
        if (solution.optimalStrikes.length > 0) focusTile(solution.optimalStrikes[0]);
      }
      if (audio) audio.playRunFinish(pct);
      updateHistoryUI();
    } else {
      lastOptimalStats = runStats;
      if (audio) audio.playRunFinish(100);
      updateRunStatsUI();
    }
    initScrubForStrikes(selectedStrikes);
    updateButtons();
  }

  function startCascade(strikes, optimalFlag) {
    if (audio) audio.unlock();
    isOptimalPreview = !!optimalFlag;
    selectedStrikes = strikes.slice();
    aimedTile = -1;
    inspectingRunIdx = -1;
    lastOptimalStats = null;
    chainAudioStep = 0;
    calderasAwakenedRun = 0;
    autoRotateIdle = false;
    slowMoTimer = 0;
    slowMoScale = 1.0;
    userGrabbedDuringRun = false;
    legendLocked = null;
    clearEventCallout();
    syncLegendUI();
    clearScrubTimeline();
    elProgFill.style.width = '0%';

    // Smart camera framing: gently center impact if struck near the horizon limb or on optimal replay!
    if (strikes.length > 0) {
      const s0 = strikes[0];
      const rn = qRotateVec(quat, MESH.nx[s0], MESH.ny[s0], MESH.nz[s0]);
      if (optimalFlag || rn[2] < 0.68) focusTile(s0);
    }

    if (speed === 0) {
      eruptAge.fill(3.0);
      quenchAge.fill(2.0);
      simState = Sim.createSimState(planet, strikes, params);
      while (!simState.done) Sim.stepSim(simState);
      const scInst = Sim.scoreState(planet, simState);
      shakeMag = 4.6;
      impactPunch = 0.018;
      if (audio) {
        const s0 = strikes[0];
        audio.playInstantSummary({
          elev: s0 != null ? planet.elev[s0] : 1,
          calderasHit: scInst.calderasHit,
          glaciersHit: simState.glaciersTriggered,
        });
      }
      finishRun();
      return;
    }

    simState = null;
    simTickAcc = 0;
    eruptAge.fill(0);
    quenchAge.fill(0);
    // Readable beat-by-beat pacing (0.48s meteor descent at 1x, 14 ticks/s wave propagation)
    const meteorDur = speed >= 4 ? 0.18 : speed >= 2 ? 0.30 : speed <= 0.5 ? 0.64 : 0.48;
    meteorQueue = strikes.map((tile, idx) => ({
      tile,
      t: -idx * 0.08,
      dur: meteorDur,
    }));
    if (audio) audio.playMeteorLaunch(meteorDur);
    meteorWaiting = true;
    running = false;
    updateHistoryUI();
    updateButtons();
  }

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    if (glRenderer) {
      glRenderer.resize(cssW, cssH);
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas2D.width = Math.round(cssW * dpr);
    canvas2D.height = Math.round(cssH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    globeCx = cssW * 0.5;
    globeCy = cssH * 0.51;
    globeR = Math.min(cssW, cssH) * 0.385;
  }

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 80));
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => resizeCanvas());
    ro.observe(canvasWrap);
  }

  function pickTile(px, py) {
    if (useWebGL && glRenderer) return glRenderer.pickTile(px, py, quat, planet, zoomFactor);
    for (let i = lastHitPolys.length - 1; i >= 0; i--) {
      const hp = lastHitPolys[i];
      if (!planet.active[hp.idx]) continue;
      if (pointInPoly(px, py, hp.pts)) return hp.idx;
    }
    return -1;
  }

  function setTargetZoom(z) {
    targetZoomFactor = Math.max(0.62, Math.min(1.28, z));
  }

  canvasWrap.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const delta = Math.max(-120, Math.min(120, ev.deltaY));
    setTargetZoom(targetZoomFactor * (1 + delta * 0.0012));
  }, { passive: false });

  // Guard Safari/iOS page-zoom gestures inside the 3D globe canvas
  canvasWrap.addEventListener('gesturestart', (ev) => ev.preventDefault(), { passive: false });
  canvasWrap.addEventListener('gesturechange', (ev) => ev.preventDefault(), { passive: false });

  canvasWrap.addEventListener('pointerdown', (ev) => {
    dismissOnboarding();
    if (legendLocked) {
      legendLocked = null;
      syncLegendUI();
    }
    if (audio) audio.unlock();
    try { canvasWrap.setPointerCapture(ev.pointerId); } catch (_) {}
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

    if (activePointers.size >= 2) {
      const pts = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchStartZoom = targetZoomFactor;
      wasPinching = true;
      if (running || meteorWaiting || replayPlaying) userGrabbedDuringRun = true;
      dragging = false;
      dragExceeded = false;
      primaryPointerId = null;
      velYaw = 0;
      velPitch = 0;
      canvasWrap.classList.remove('dragging');
      return;
    }

    wasPinching = false;
    dragging = true;
    dragExceeded = false;
    primaryPointerId = ev.pointerId;
    pointerStartX = ev.clientX;
    pointerStartY = ev.clientY;
    lastPointerX = ev.clientX;
    lastPointerY = ev.clientY;
    dragDist = 0;
    velYaw = 0;
    velPitch = 0;
  });

  canvasWrap.addEventListener('pointermove', (ev) => {
    const rect = canvasWrap.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;

    if (activePointers.has(ev.pointerId)) {
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    }

    if (activePointers.size >= 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      if (pinchStartDist > 0) {
        setTargetZoom(pinchStartZoom * (pinchStartDist / dist));
      }
      hoverTile = -1;
      return;
    }

    if (dragging && ev.pointerId === primaryPointerId) {
      const totalDisp = Math.hypot(ev.clientX - pointerStartX, ev.clientY - pointerStartY);
      if (!dragExceeded) {
        // Strict < 6 px tap deadzone so thumb jitter never rotates or injects inertia on tap!
        if (totalDisp < TAP_DEADZONE_PX) return;
        dragExceeded = true;
        if (running || meteorWaiting || replayPlaying) userGrabbedDuringRun = true;
        targetQuat = null;
        autoRotateIdle = false;
        lastPointerX = ev.clientX;
        lastPointerY = ev.clientY;
        dragDist = totalDisp;
        canvasWrap.classList.add('dragging');
        hoverTile = -1;
        return;
      }

      const dx = ev.clientX - lastPointerX;
      const dy = ev.clientY - lastPointerY;
      lastPointerX = ev.clientX;
      lastPointerY = ev.clientY;
      dragDist += Math.hypot(dx, dy);

      const minDim = Math.max(260, Math.min(cssW, cssH));
      const screenScale = Math.max(0.85, Math.min(1.35, 420 / minDim));
      const sens = 0.0072 * screenScale * Math.sqrt(zoomFactor);
      const qY = qFromAxisAngle(0, 1, 0, dx * sens);
      const qX = qFromAxisAngle(1, 0, 0, dy * sens);
      quat = qNormalize(qMul(qX, qMul(qY, quat)));
      velYaw = Math.max(-0.22, Math.min(0.22, dx * sens));
      velPitch = Math.max(-0.22, Math.min(0.22, dy * sens));
      hoverTile = -1;
      return;
    }

    if (ev.pointerType !== 'touch' && !running && !meteorWaiting && !replayPlaying) {
      hoverTile = pickTile(px, py);
      canvasWrap.classList.toggle('hover-crust', hoverTile >= 0 && !dailyLocked());
    } else {
      hoverTile = -1;
      canvasWrap.classList.remove('hover-crust');
    }
  });

  function handlePointerEnd(ev) {
    activePointers.delete(ev.pointerId);
    try { canvasWrap.releasePointerCapture(ev.pointerId); } catch (_) {}

    if (wasPinching) {
      if (activePointers.size === 0) wasPinching = false;
      dragging = false;
      dragExceeded = false;
      primaryPointerId = null;
      canvasWrap.classList.remove('dragging');
      return;
    }
    if (!dragging || ev.pointerId !== primaryPointerId) return;

    const totalDisp = Math.hypot(ev.clientX - pointerStartX, ev.clientY - pointerStartY);
    const wasTap = ev.type === 'pointerup' && !dragExceeded && dragDist < TAP_DEADZONE_PX && totalDisp < TAP_DEADZONE_PX;
    dragging = false;
    dragExceeded = false;
    primaryPointerId = null;
    canvasWrap.classList.remove('dragging');

    if (wasTap && !running && !meteorWaiting && !dailyLocked()) {
      velYaw = 0;
      velPitch = 0;
      const rect = canvasWrap.getBoundingClientRect();
      const tile = pickTile(ev.clientX - rect.left, ev.clientY - rect.top);
      if (params.strikes === 1) {
        if (tile < 0) {
          // Clicking ocean / empty space clears locked aim
          if (aimedTile >= 0) {
            aimedTile = -1;
            selectedStrikes = [];
            if (audio) audio.playAimCancel();
            updateButtons();
          }
        } else if (aimedTile === tile) {
          // Second tap on locked target fires immediately!
          startCascade([tile], false);
        } else {
          // First tap locks aim reticle cleanly (clearing any old aftermath so Glacier & Caldera previews read crisp!)
          aimedTile = tile;
          selectedStrikes = [tile];
          if (audio) {
            audio.playAimLock({
              elev: planet.elev[tile],
              isGlacier: !!(params.glacierQuench && planet.isGlacier[tile]),
              isCaldera: !!(params.superCalderas && planet.isCaldera[tile]),
            });
          }
          if (simState) {
            simState = null;
            inspectingRunIdx = -1;
            isOptimalPreview = false;
            eruptAge.fill(0);
            quenchAge.fill(0);
            clearScrubTimeline();
            updateHistoryUI();
          }
          updateButtons();
        }
      } else if (tile >= 0) {
        const existing = selectedStrikes.indexOf(tile);
        if (existing >= 0 && !simState) {
          selectedStrikes.splice(existing, 1);
          updateButtons();
        } else {
          if (simState || selectedStrikes.length >= params.strikes) selectedStrikes = [tile];
          else selectedStrikes.push(tile);
          if (selectedStrikes.length === params.strikes) startCascade(selectedStrikes, false);
          else {
            simState = null;
            inspectingRunIdx = -1;
            updateButtons();
          }
        }
      }
    }
  }

  window.addEventListener('keydown', (ev) => {
    const tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (elGuideModal && !elGuideModal.classList.contains('hidden')) {
      if (ev.key === 'Escape' || ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        closeGuideModal();
      }
      return;
    }
    if ((ev.key === ' ' || ev.key === 'Enter') && !running && !meteorWaiting && !dailyLocked()) {
      if (aimedTile >= 0) {
        ev.preventDefault();
        startCascade([aimedTile], false);
      } else if (selectedStrikes.length === params.strikes && !simState) {
        ev.preventDefault();
        startCascade(selectedStrikes, false);
      }
    } else if (ev.key === 'Escape') {
      if (legendLocked) {
        legendLocked = null;
        syncLegendUI();
      } else if (aimedTile >= 0) {
        aimedTile = -1;
        selectedStrikes = [];
        if (audio) audio.playAimCancel();
        updateButtons();
      }
    } else if (ev.key === 'h' || ev.key === 'H' || ev.key === '?') {
      openGuideModal();
    } else if (ev.key === 'm' || ev.key === 'M') {
      if (audio) {
        audio.toggleMute();
        syncMuteUI();
      }
    } else if (ev.key === 'ArrowLeft' && !running && !meteorWaiting && scrubFrames && scrubFrames.length > 1) {
      ev.preventDefault();
      replayPlaying = false;
      applyScrubFrame(scrubIdx - 1, true);
    } else if (ev.key === 'ArrowRight' && !running && !meteorWaiting && scrubFrames && scrubFrames.length > 1) {
      ev.preventDefault();
      replayPlaying = false;
      applyScrubFrame(scrubIdx + 1, true);
    } else if (ev.key === '+' || ev.key === '=') {
      setTargetZoom(targetZoomFactor * 0.90);
    } else if (ev.key === '-' || ev.key === '_') {
      setTargetZoom(targetZoomFactor * 1.11);
    } else if (ev.key === '0') {
      setTargetZoom(1.0);
    }
  });

  canvasWrap.addEventListener('pointerup', handlePointerEnd);
  canvasWrap.addEventListener('pointercancel', handlePointerEnd);
  canvasWrap.addEventListener('pointerleave', () => {
    if (!dragging) hoverTile = -1;
  });

  // UI Listeners
  elModeDaily.onclick = () => {
    mode = 'daily';
    syncModeUI();
    bootTodayNum = getTodayDayNum();
    loadCuratedDay(bootTodayNum);
  };

  elModeSandbox.onclick = () => {
    generatePracticePlanet();
  };

  if (elBtnNewPractice) {
    elBtnNewPractice.onclick = () => {
      generatePracticePlanet();
    };
  }

  document.querySelectorAll('.speed-btn').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.speed-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      speed = parseFloat(btn.dataset.speed);
    };
  });

  function setRendererMode(wantGL) {
    const glAvail = !!(glRenderer && (!glRenderer.isReady || glRenderer.isReady()));
    userChose2D = !wantGL;
    useWebGL = !!(wantGL && glAvail);
    preferWebGLBeforeLoss = !!wantGL;
    syncRendererUI();
    resizeCanvas();
  }

  if (elBtnMute) {
    elBtnMute.onclick = () => {
      if (!audio) return;
      audio.toggleMute();
      syncMuteUI();
    };
  }
  if (elBtnLab) {
    elBtnLab.onclick = () => {
      labMode = !labMode;
      syncLabUI();
      updateButtons();
    };
  }
  if (elBtnDismissOnboard) {
    elBtnDismissOnboard.onclick = (ev) => {
      ev.stopPropagation();
      dismissOnboarding();
    };
  }
  if (elBtnHelp) {
    elBtnHelp.onclick = () => openGuideModal();
  }
  if (elBtnCloseGuide) {
    elBtnCloseGuide.onclick = () => closeGuideModal();
  }
  if (elBtnStartGuide) {
    elBtnStartGuide.onclick = () => closeGuideModal();
  }
  if (elGuideModal) {
    elGuideModal.addEventListener('click', (ev) => {
      if (ev.target === elGuideModal) closeGuideModal();
    });
  }

  // Interactive Legend Swatches (hover to preview, click/tap to lock on globe)
  elLegendBtns.forEach((btn) => {
    const key = btn.dataset.legend;
    btn.addEventListener('mouseenter', () => {
      if (isCoarsePointer) return;
      legendHover = key;
      syncLegendUI();
    });
    btn.addEventListener('mouseleave', () => {
      if (legendHover === key) {
        legendHover = null;
        syncLegendUI();
      }
    });
    btn.addEventListener('focus', () => {
      legendHover = key;
      syncLegendUI();
    });
    btn.addEventListener('blur', () => {
      if (legendHover === key) {
        legendHover = null;
        syncLegendUI();
      }
    });
    btn.addEventListener('click', () => {
      legendLocked = (legendLocked === key) ? null : key;
      legendHover = null;
      syncLegendUI();
    });
  });

  // Post-Run Replay & Timeline Scrubber Controls
  if (elBtnReplayPlay) {
    elBtnReplayPlay.onclick = () => {
      if (!scrubFrames || scrubFrames.length <= 1 || running || meteorWaiting) return;
      if (replayPlaying) {
        replayPlaying = false;
        updateReplayUI();
        return;
      }
      if (scrubIdx >= scrubFrames.length - 1) {
        applyScrubFrame(0, false);
        if (selectedStrikes.length > 0) {
          const s0 = selectedStrikes[0];
          const rn = qRotateVec(quat, MESH.nx[s0], MESH.ny[s0], MESH.nz[s0]);
          if (rn[2] < 0.65) focusTile(s0);
        }
      }
      userGrabbedDuringRun = false;
      replayAcc = 0;
      replayPlaying = true;
      updateReplayUI();
    };
  }
  if (elBtnReplayPrev) {
    elBtnReplayPrev.onclick = () => {
      if (!scrubFrames || running || meteorWaiting) return;
      replayPlaying = false;
      applyScrubFrame(scrubIdx - 1, true);
    };
  }
  if (elBtnReplayNext) {
    elBtnReplayNext.onclick = () => {
      if (!scrubFrames || running || meteorWaiting) return;
      replayPlaying = false;
      applyScrubFrame(scrubIdx + 1, true);
    };
  }
  if (elReplaySlider) {
    elReplaySlider.addEventListener('input', () => {
      if (!scrubFrames || running || meteorWaiting) return;
      replayPlaying = false;
      applyScrubFrame(parseInt(elReplaySlider.value, 10), true);
    });
  }
  if (elBtnCopyResult) {
    elBtnCopyResult.onclick = () => {
      const txt = buildShareText();
      if (!txt) return;
      copyTextSafe(txt, (ok) => {
        elBtnCopyResult.textContent = ok ? 'Copied to Clipboard!' : 'Text Selected — Press Ctrl+C';
        elBtnCopyResult.classList.add('copied');
        if (!ok && elSharePreview && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(elSharePreview);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        setTimeout(() => {
          elBtnCopyResult.textContent = 'Copy Result';
          elBtnCopyResult.classList.remove('copied');
        }, 1900);
      });
    };
  }
  if (elUtcCountdown) {
    elUtcCountdown.onclick = () => {
      const liveToday = getTodayDayNum();
      if (liveToday > bootTodayNum) {
        bootTodayNum = liveToday;
        rolloverNotified = false;
        mode = 'daily';
        syncModeUI();
        loadCuratedDay(liveToday);
        updateUtcCountdown();
      }
    };
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateUtcCountdown();
  });
  window.addEventListener('focus', updateUtcCountdown);
  if (elRenderGL) elRenderGL.onclick = () => setRendererMode(true);
  if (elRender2D) elRender2D.onclick = () => setRendererMode(false);
  if (elRendererBadge) elRendererBadge.onclick = () => setRendererMode(!useWebGL);

  // Sound Lab live listeners (instant preset switch + audition!)
  function syncAudioUI() {
    if (!audio || !elAudVol) return;
    const cfg = audio.getSettings();
    elAudAimClicks.checked = !!cfg.aimClicks;
    elAudFinishChord.checked = !!cfg.finishChord;
    elAudVol.value = String(cfg.volume);
    elAudMel.value = String(cfg.melody);
    elAudBass.value = String(cfg.bass);
    elAudRev.value = String(cfg.reverb);
    elAudBri.value = String(cfg.brightness);
    elValAudVol.textContent = cfg.volume.toFixed(2);
    elValAudMel.textContent = cfg.melody.toFixed(2);
    elValAudBass.textContent = cfg.bass.toFixed(2);
    elValAudRev.textContent = cfg.reverb.toFixed(2);
    elValAudBri.textContent = cfg.brightness.toFixed(2);
  }

  function readAudioFromUI() {
    if (!audio || !elAudVol) return;
    audio.setSettings({
      aimClicks: !!elAudAimClicks.checked,
      finishChord: !!elAudFinishChord.checked,
      volume: parseFloat(elAudVol.value),
      melody: parseFloat(elAudMel.value),
      bass: parseFloat(elAudBass.value),
      reverb: parseFloat(elAudRev.value),
      brightness: parseFloat(elAudBri.value),
    });
    syncAudioUI();
  }

  function setAudPresetActive(key) {
    audPresetBtns.forEach((b) => b.classList.toggle('active', b.dataset.apreset === key));
  }

  audPresetBtns.forEach((btn) => {
    btn.onclick = () => {
      if (!audio) return;
      audio.setPreset(btn.dataset.apreset);
      syncAudioUI();
      setAudPresetActive(btn.dataset.apreset);
      audio.audition('chain');
      syncMuteUI();
    };
  });

  audTestBtns.forEach((btn) => {
    btn.onclick = () => {
      if (!audio) return;
      audio.audition(btn.dataset.aud);
      syncMuteUI();
    };
  });

  [elAudAimClicks, elAudFinishChord, elAudVol, elAudMel, elAudBass, elAudRev, elAudBri].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', readAudioFromUI);
    el.addEventListener('change', readAudioFromUI);
  });
  syncAudioUI();

  if (elBtnCopyAudio) {
    elBtnCopyAudio.onclick = () => {
      if (!audio) return;
      const payload = JSON.stringify(audio.getSettings(), null, 2);
      copyTextSafe(payload, () => {
        elBtnCopyAudio.textContent = 'Copied!';
        setTimeout(() => { elBtnCopyAudio.textContent = 'Copy Sound'; }, 1400);
      });
    };
  }

  // Visual Lab live listeners (zero reload, updates next 16ms frame!)
  function syncVisualUI() {
    if (!elVisExp) return;
    elVisVeinStyle.value = String(visual.veinStyle);
    elVisBloomOn.checked = !!visual.bloomOn;
    elVisRock.checked = !!visual.rockDetail;
    elVisBevels.checked = !!visual.hexBevels;
    elVisAtmo.checked = !!visual.atmoOn;
    elVisSnow.checked = !!visual.snowCaps;
    elVisCoast.checked = !!visual.coastGlow;
    elVisExp.value = String(visual.exposure);
    elVisAmb.value = String(visual.ambient);
    elVisBloom.value = String(visual.bloomAmt);
    elVisFault.value = String(visual.faultIntensity);
    elVisDark.value = String(visual.darkPalette);
    elValVisExp.textContent = visual.exposure.toFixed(2);
    elValVisAmb.textContent = visual.ambient.toFixed(3);
    elValVisBloom.textContent = visual.bloomAmt.toFixed(2);
    elValVisFault.textContent = visual.faultIntensity.toFixed(2);
    elValVisDark.textContent = visual.darkPalette.toFixed(2);
  }

  function readVisualFromUI() {
    if (!elVisExp) return;
    visual = {
      veinStyle: parseInt(elVisVeinStyle.value, 10),
      bloomOn: !!elVisBloomOn.checked,
      rockDetail: !!elVisRock.checked,
      hexBevels: !!elVisBevels.checked,
      atmoOn: !!elVisAtmo.checked,
      snowCaps: !!elVisSnow.checked,
      coastGlow: !!elVisCoast.checked,
      exposure: parseFloat(elVisExp.value),
      ambient: parseFloat(elVisAmb.value),
      bloomAmt: parseFloat(elVisBloom.value),
      faultIntensity: parseFloat(elVisFault.value),
      darkPalette: parseFloat(elVisDark.value),
    };
    elValVisExp.textContent = visual.exposure.toFixed(2);
    elValVisAmb.textContent = visual.ambient.toFixed(3);
    elValVisBloom.textContent = visual.bloomAmt.toFixed(2);
    elValVisFault.textContent = visual.faultIntensity.toFixed(2);
    elValVisDark.textContent = visual.darkPalette.toFixed(2);
    if (!useWebGL && glRenderer) setRendererMode(true);
  }

  function setVisPresetActive(key) {
    visPresetBtns.forEach((b) => b.classList.toggle('active', b.dataset.vpreset === key));
  }

  visPresetBtns.forEach((btn) => {
    btn.onclick = () => {
      const vp = window.TectonicGLRenderer && window.TectonicGLRenderer.VISUAL_PRESETS[btn.dataset.vpreset];
      if (!vp) return;
      visual = Object.assign({}, vp);
      syncVisualUI();
      setVisPresetActive(btn.dataset.vpreset);
      if (!useWebGL && glRenderer) setRendererMode(true);
    };
  });

  [elVisVeinStyle, elVisBloomOn, elVisRock, elVisBevels, elVisAtmo, elVisSnow, elVisCoast,
   elVisExp, elVisAmb, elVisBloom, elVisFault, elVisDark].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', () => {
      setVisPresetActive(null);
      readVisualFromUI();
    });
    el.addEventListener('change', () => {
      setVisPresetActive(null);
      readVisualFromUI();
    });
  });
  syncVisualUI();

  if (elBtnCopyVisual) {
    elBtnCopyVisual.onclick = () => {
      const veinNames = ['Ember Cracks (Jagged)', 'Shear Chevrons (Tactical)', 'Magma Fissure Web', 'Soft Directional Glow', 'Twin Edge Arcs (2 Sides)'];
      const payload = JSON.stringify(
        Object.assign({}, visual, {
          veinStyleName: veinNames[visual.veinStyle] || String(visual.veinStyle),
        }),
        null,
        2
      );
      copyTextSafe(payload, () => {
        elBtnCopyVisual.textContent = 'Copied!';
        setTimeout(() => { elBtnCopyVisual.textContent = 'Copy Settings'; }, 1400);
      });
    };
  }

  elBtnToday.onclick = () => {
    mode = 'daily';
    syncModeUI();
    bootTodayNum = getTodayDayNum();
    loadCuratedDay(bootTodayNum);
    updateUtcCountdown();
  };

  elBtnPrevDay.onclick = () => {
    if (!labMode || !Manifest) return;
    loadCuratedDay(currentDayNum <= 1 ? Manifest.TOTAL_DAYS : currentDayNum - 1);
  };

  elBtnNextDay.onclick = () => {
    if (!labMode || !Manifest) return;
    loadCuratedDay(currentDayNum + 1);
  };

  elBtnRandom.onclick = () => {
    if (!labMode) {
      generatePracticePlanet();
      return;
    }
    if (Manifest && !customSandbox) {
      const randDay = 1 + Math.floor(Math.random() * Manifest.TOTAL_DAYS);
      loadCuratedDay(randDay);
    } else {
      generatePracticePlanet();
    }
  };

  elBtnRun.onclick = () => {
    if (running || meteorWaiting || dailyLocked()) return;
    if (aimedTile >= 0) {
      startCascade([aimedTile], false);
    } else if (selectedStrikes.length === params.strikes && !simState) {
      startCascade(selectedStrikes, false);
    }
  };

  if (elBtnGhost) {
    elBtnGhost.onclick = () => {
      if (!bestToppledMask) return;
      showGhostOverlay = !showGhostOverlay;
      updateButtons();
    };
  }

  elBtnClear.onclick = () => {
    running = false;
    meteorWaiting = false;
    meteorQueue = [];
    sparks = [];
    simState = null;
    slowMoTimer = 0;
    slowMoScale = 1.0;
    eruptAge.fill(0);
    quenchAge.fill(0);
    isOptimalPreview = false;
    selectedStrikes = [];
    aimedTile = -1;
    inspectingRunIdx = -1;
    lastOptimalStats = null;
    showHeatmap = false;
    showGhostOverlay = false;
    legendLocked = null;
    clearEventCallout();
    syncLegendUI();
    clearScrubTimeline();
    if (mode === 'sandbox') {
      history = [];
      bestToppledMask = null;
    }
    updateHistoryUI();
    elProgFill.style.width = '0%';
    updateButtons();
  };

  elBtnHeatmap.onclick = () => {
    if (canRevealAnswers()) {
      showHeatmap = !showHeatmap;
      if (showHeatmap) {
        ensureFullHeatmap();
        if (solution.optimalStrikes.length > 0) focusTile(solution.optimalStrikes[0]);
      }
      updateButtons();
    }
  };

  elBtnOptimal.onclick = () => {
    if (canRevealAnswers()) {
      showHeatmap = false;
      startCascade(solution.optimalStrikes, true);
    }
  };

  presetPillBtns.forEach((btn) => {
    btn.onclick = () => applyPreset(btn.dataset.preset);
  });

  elArchetype.onchange = () => { enterSandboxCustom(); rebuildWorld(true); };
  elTwistFaults.onchange = () => { enterSandboxCustom(); rebuildWorld(true); };
  elTwistElev.onchange = () => { enterSandboxCustom(); rebuildWorld(true); };
  elTwistGlacier.onchange = () => { enterSandboxCustom(); rebuildWorld(true); };
  elTwistCaldera.onchange = () => { enterSandboxCustom(); rebuildWorld(true); };

  elBtnRecompute.onclick = () => { enterSandboxCustom(); rebuildWorld(true); };

  [elRadius, elPower, elDecay, elRelax, elDamp, elOcean, elPartial].forEach((el) => {
    el.addEventListener('input', () => {
      enterSandboxCustom();
      setPresetPillActive(null);
      readParamsFromUI();
    });
  });

  function projVec(vx, vy, vz, scale) {
    const r = qRotateVec(quat, vx, vy, vz);
    const effR = globeR / Math.max(0.58, zoomFactor - impactPunch);
    const sx = globeCx + r[0] * effR * scale;
    const sy = globeCy - r[1] * effR * scale;
    return [sx, sy, r[2]];
  }

  function tracePoly(pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  function drawGeodesicWave(centerIdx, angleRad, radiusScale, strokeStyle, lineWidth, opts) {
    const o = opts || {};
    const cx = MESH.nx[centerIdx], cy = MESH.ny[centerIdx], cz = MESH.nz[centerIdx];

    let ux, uy, uz, vx, vy, vz;
    if (o.faultDir) {
      ux = o.faultDir[0]; uy = o.faultDir[1]; uz = o.faultDir[2];
      vx = cy * uz - cz * uy;
      vy = cz * ux - cx * uz;
      vz = cx * uy - cy * ux;
    } else {
      const ref = Math.abs(cy) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      ux = ref[1] * cz - ref[2] * cy;
      uy = ref[2] * cx - ref[0] * cz;
      uz = ref[0] * cy - ref[1] * cx;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      vx = cy * uz - cz * uy;
      vy = cz * ux - cx * uz;
      vz = cx * uy - cy * ux;
    }

    const segs = 40;
    const stretchU = o.faultDir ? 1.24 : 1.0;
    const stretchV = o.faultDir ? 0.74 : 1.0;

    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    if (o.dashed) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i <= segs; i++) {
      const th = (i / segs) * Math.PI * 2;
      const ct = Math.cos(th), st = Math.sin(th);
      const localR = o.faultDir ? angleRad * Math.hypot(ct * stretchU, st * stretchV) : angleRad;
      const ca = Math.cos(localR);
      const sa = Math.sin(localR);
      const px = ca * cx + sa * (ct * ux + st * vx);
      const py = ca * cy + sa * (ct * uy + st * vy);
      const pz = ca * cz + sa * (ct * uz + st * vz);
      const pr = projVec(px, py, pz, radiusScale);
      if (pr[2] > -0.02) {
        if (!drawing) {
          ctx.moveTo(pr[0], pr[1]);
          drawing = true;
        } else {
          ctx.lineTo(pr[0], pr[1]);
        }
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Draw a sleek curved geodesic arc connecting two tiles on the 3D sphere (for fracture & flood trails!)
  function drawGeodesicArc(iA, iB, elevScale, strokeStyle, lineWidth) {
    const ax = MESH.nx[iA], ay = MESH.ny[iA], az = MESH.nz[iA];
    const bx = MESH.nx[iB], by = MESH.ny[iB], bz = MESH.nz[iB];
    const mx = ax + bx, my = ay + by, mz = az + bz;
    const ml = Math.hypot(mx, my, mz) || 1;
    const pA = projVec(ax, ay, az, elevScale);
    const pM = projVec(mx / ml, my / ml, mz / ml, elevScale + 0.008);
    const pB = projVec(bx, by, bz, elevScale);
    if (pA[2] < -0.02 || pB[2] < -0.02) return;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pA[0], pA[1]);
    ctx.quadraticCurveTo(pM[0], pM[1], pB[0], pB[1]);
    ctx.stroke();
  }

  function drawStar(cx, cy, rOuter, rInner) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function renderFrame(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    animTime = ts * 0.001;
    zoomFactor += (targetZoomFactor - zoomFactor) * Math.min(1, dt * 12);

    if (targetQuat) {
      quat = qSlerp(quat, targetQuat, Math.min(1, dt * 6.5));
      const d = Math.abs(quat[0] * targetQuat[0] + quat[1] * targetQuat[1] + quat[2] * targetQuat[2] + quat[3] * targetQuat[3]);
      if (d > 0.9999) targetQuat = null;
    } else if (!dragging || !dragExceeded) {
      if (Math.abs(velYaw) > 0.0002 || Math.abs(velPitch) > 0.0002) {
        const frameScale = dt * 60;
        const damp = Math.pow(0.91, frameScale);
        const qY = qFromAxisAngle(0, 1, 0, velYaw * frameScale);
        const qX = qFromAxisAngle(1, 0, 0, velPitch * frameScale);
        quat = qNormalize(qMul(qX, qMul(qY, quat)));
        velYaw *= damp;
        velPitch *= damp;
      } else if (autoRotateIdle && !running && !meteorWaiting) {
        const qIdle = qFromAxisAngle(0, 1, 0, dt * 0.14);
        quat = qNormalize(qMul(qIdle, quat));
      }
    }

    if (meteorWaiting) {
      let allHit = true;
      for (let i = 0; i < meteorQueue.length; i++) {
        const m = meteorQueue[i];
        m.t += dt;
        if (m.t < m.dur) allHit = false;
      }
      if (allHit) {
        meteorWaiting = false;
        const struck = meteorQueue.map((m) => m.tile);
        meteorQueue = [];
        simState = Sim.createSimState(planet, struck, params);
        running = true;
        const sMain = struck[0];
        const mainElev = sMain != null ? planet.elev[sMain] : 1;
        shakeMag = Math.min(7.5, 4.2 + mainElev * 0.9);
        impactPunch = Math.min(0.030, impactPunch + 0.015 + mainElev * 0.003);
        for (const s of struck) {
          const isGlac = !!(params.glacierQuench && planet.isGlacier[s]);
          const isCal = !!(params.superCalderas && planet.isCaldera[s]);
          const isGL = useWebGL && !!glRenderer;
          if (isCal) {
            calderasAwakenedRun++;
            showCallout('Super-Caldera Awakened! · 4× Score', 'caldera', 2100);
            if (speed <= 2) {
              slowMoTimer = Math.max(slowMoTimer, 0.44);
              slowMoScale = Math.min(slowMoScale, 0.36);
            }
          }
          if (isGlac) {
            showCallout('Glacier Ruptured! · Meltwater flood cooling valley', 'glacier', 2300);
            if (speed <= 2) {
              slowMoTimer = Math.max(slowMoTimer, 0.56);
              slowMoScale = Math.min(slowMoScale, 0.30);
            }
          }
          if (audio) audio.playMeteorImpact({ elev: planet.elev[s], isGlacier: isGlac, isCaldera: isCal });
          if (isGlac) {
            spawnParticles(s, isGL ? 42 : 26, 1.35, [145, 238, 255], { hdr: 2.2, size3d: 0.045, gravity: 0.9 });
          } else {
            spawnParticles(s, isGL ? 46 : 26, 1.45, null, { hdr: 2.8, size3d: 0.036, liftMult: 1.25 });
            // Ejected dark basalt crater rock debris + lingering smoky ash plume!
            spawnParticles(s, isGL ? 18 : 10, 1.15, [92, 74, 66], { hdr: 0.95, size3d: 0.032, gravity: 2.35, liftMult: 1.15, maxLife: 0.62, lifeVar: 0.35 });
            if (isGL) {
              spawnParticles(s, 14, 0.95, [255, 240, 170], { hdr: 3.2, size3d: 0.065, maxLife: 0.25, lifeVar: 0.25, gravity: 0.4 });
              spawnParticles(s, 8, 0.48, [175, 118, 84], { hdr: 0.85, size3d: 0.072, gravity: -0.24, liftMult: 0.65, alphaMult: 0.38, maxLife: 1.25, lifeVar: 0.55 });
            }
          }
        }
        updateLiveRunStats(false);
        updateButtons();
      }
    }

    if (slowMoTimer > 0) {
      slowMoTimer = Math.max(0, slowMoTimer - dt);
      if (slowMoTimer <= 0) slowMoScale = 1.0;
    }

    if (running && simState) {
      // Readable beat-by-beat base speed: 1x = 14 ticks/s (0.5x = 7, 2x = 28, 4x = 56) + event slow-mo!
      const effSlow = speed <= 2 ? slowMoScale : 1.0;
      simTickAcc += dt * 14 * Math.max(0.1, speed) * effSlow;
      const steps = Math.min(6, Math.floor(simTickAcc));
      simTickAcc -= steps;
      const isGL = useWebGL && !!glRenderer;
      for (let s = 0; s < steps && running; s++) {
        const prevTick = simState.tick;
        const more = Sim.stepSim(simState);
        const acts = planet.activeIndices;
        let eruptedNow = 0;
        let maxEruptElev = 1;
        let ashSum = 0;
        let calderasNow = 0;
        let glaciersNow = 0;
        let quenchedNow = 0;
        for (let k = 0; k < acts.length; k++) {
          const i = acts[k];
          if (simState.toppleTick[i] === prevTick + 1) {
            eruptedNow++;
            if (planet.elev[i] > maxEruptElev) maxEruptElev = planet.elev[i];
            ashSum += planet.damp[i];
            const isCal = params.superCalderas && planet.isCaldera[i];
            if (isCal) {
              calderasNow++;
              calderasAwakenedRun++;
              // Signature Super-Caldera geyser plume + incandescent core burst!
              spawnParticles(i, isGL ? 64 : 32, 1.72, [255, 224, 108], { hdr: 3.3, size3d: 0.048, liftMult: 1.75, maxLife: 0.72, lifeVar: 0.58 });
              if (isGL) {
                spawnParticles(i, 16, 1.15, [255, 248, 195], { hdr: 3.8, size3d: 0.072, liftMult: 1.35, maxLife: 0.34, lifeVar: 0.24, gravity: 0.45 });
              }
              shakeMag = Math.min(7.5, shakeMag + 2.2);
              impactPunch = Math.min(0.032, impactPunch + 0.016);
            } else {
              spawnParticles(i, (isGL ? 8 : 5) * planet.elev[i], 0.76 + planet.elev[i] * 0.20, null, { hdr: 2.2, size3d: 0.028 });
              // Basalt crater rock chunks & gentle smoldering ash wisp!
              spawnParticles(i, isGL ? (2 + planet.elev[i]) : 2, 0.72 + planet.elev[i] * 0.14, [84, 68, 62], { hdr: 0.90, size3d: 0.024, gravity: 2.25, liftMult: 0.95, maxLife: 0.48, lifeVar: 0.28 });
              if (isGL) {
                spawnParticles(i, 2, 0.36, [175, 102, 68], { hdr: 0.85, size3d: 0.056, gravity: -0.22, liftMult: 0.55, alphaMult: 0.34, maxLife: 1.05, lifeVar: 0.45 });
              }
            }
          } else if (simState.glacierRuptured[i] && simState.quenchFlash[i] > 0.95) {
            glaciersNow++;
            // Signature Glacier Lake rupture: sharp icy frost-shard shatter + cold mist shockwave!
            spawnParticles(i, isGL ? 38 : 22, 1.28, [165, 245, 255], { hdr: 2.6, size3d: 0.042, liftMult: 1.25, maxLife: 0.55, lifeVar: 0.40, gravity: 1.15 });
            spawnParticles(i, isGL ? 18 : 10, 0.72, [215, 250, 255], { hdr: 1.65, size3d: 0.078, gravity: -0.22, liftMult: 0.75, alphaMult: 0.62, maxLife: 0.85, lifeVar: 0.45 });
            shakeMag = Math.min(7.0, shakeMag + 1.4);
            impactPunch = Math.min(0.028, impactPunch + 0.010);
          } else if (simState.quenchFlash[i] > 0.95) {
            quenchedNow++;
            // Billowing cool white-cyan steam clouds where glacial meltwater quenches hot rock!
            spawnParticles(i, isGL ? 18 : 9, 0.64, [195, 244, 255], { hdr: 1.55, size3d: 0.068, gravity: -0.32, liftMult: 0.72, alphaMult: 0.62, maxLife: 0.88, lifeVar: 0.48 });
          }
        }
        if (eruptedNow > 0) {
          chainAudioStep++;
          shakeMag = Math.min(6.2, shakeMag + eruptedNow * 0.32);
          if (audio) {
            audio.playPlateErupt({
              elev: maxEruptElev,
              ash: ashSum / eruptedNow,
              chainStep: chainAudioStep,
              batchCount: eruptedNow,
              speed: speed * 0.35,
            });
          }
        }
        if (calderasNow > 0) {
          if (audio) audio.playCalderaAwaken(calderasAwakenedRun);
          const cLbl = calderasAwakenedRun > 1
            ? `Super-Caldera #${calderasAwakenedRun} Awakened! · 4× Score`
            : 'Super-Caldera Awakened! · 4× Score';
          showCallout(cLbl, 'caldera', 2100);
          if (speed <= 2) {
            slowMoTimer = Math.max(slowMoTimer, 0.46);
            slowMoScale = Math.min(slowMoScale, 0.35);
          }
        }
        if (glaciersNow > 0) {
          if (audio) audio.playGlacierRupture();
          showCallout('Glacier Ruptured! · Meltwater flood cooling valley', 'glacier', 2300);
          if (speed <= 2) {
            slowMoTimer = Math.max(slowMoTimer, 0.56);
            slowMoScale = Math.min(slowMoScale, 0.30);
          }
        } else if (quenchedNow > 0 && audio) {
          audio.playQuenchSteam(quenchedNow);
        }
        if (more && (eruptedNow > 0 || calderasNow > 0 || glaciersNow > 0 || quenchedNow > 0)) {
          updateLiveRunStats(false);
        }
        if (!more) finishRun();
      }
      const prog = simState.done ? 100 : Math.min(98, (simState.tick / 78) * 100);
      elProgFill.style.width = `${Math.round(prog)}%`;
    }

    // Post-run step-by-step replay scrubber playback
    if (replayPlaying && scrubFrames && scrubFrames.length > 1) {
      const repSpd = speed === 0 ? 1 : Math.max(0.25, speed);
      replayAcc += dt * 11 * repSpd;
      const rSteps = Math.min(3, Math.floor(replayAcc));
      replayAcc -= rSteps;
      for (let rs = 0; rs < rSteps && replayPlaying; rs++) {
        if (scrubIdx >= scrubFrames.length - 1) {
          replayPlaying = false;
          updateReplayUI();
          break;
        }
        applyScrubFrame(scrubIdx + 1, true);
        if (scrubIdx >= scrubFrames.length - 1) {
          replayPlaying = false;
          updateReplayUI();
        }
      }
    }

    // Gentle camera follow: softly keep advancing waves & glacier floods in view (yields immediately if user drags!)
    if ((running || replayPlaying) && simState && !userGrabbedDuringRun && !dragging && !targetQuat) {
      let wx = 0, wy = 0, wz = 0, wSum = 0;
      const waves = simState.waves || [];
      for (let w = 0; w < waves.length; w++) {
        const wv = waves[w];
        const wt = Math.max(0.15, 1.0 - wv.radius / Math.max(0.01, wv.maxR));
        wx += MESH.nx[wv.src] * wt;
        wy += MESH.ny[wv.src] * wt;
        wz += MESH.nz[wv.src] * wt;
        wSum += wt;
      }
      const fq = simState.floodQueue || [];
      for (let f = 0; f < fq.length; f++) {
        const ti = fq[f].tile;
        wx += MESH.nx[ti] * 1.5;
        wy += MESH.ny[ti] * 1.5;
        wz += MESH.nz[ti] * 1.5;
        wSum += 1.5;
      }
      if (wSum > 0.01) {
        const wl = Math.hypot(wx, wy, wz) || 1;
        const cur = qRotateVec(quat, wx / wl, wy / wl, wz / wl);
        if (cur[2] < 0.78) {
          const ax = cur[1], ay = -cur[0];
          const al = Math.hypot(ax, ay);
          if (al > 1e-4) {
            const ang = Math.acos(Math.max(-1, Math.min(1, cur[2])));
            const urgency = Math.min(1.0, (0.86 - cur[2]) * 2.2);
            const step = Math.min(ang, dt * 1.45 * urgency);
            quat = qNormalize(qMul(qFromAxisAngle(ax / al, ay / al, 0, step), quat));
          }
        }
      }
    }

    // Smooth purely-visual animation timers (collapse & cooling)
    if (simState && !replayPlaying && !(scrubFrames && simState === scrubFrames[scrubIdx] && !simState.done)) {
      const acts = planet.activeIndices;
      for (let k = 0; k < acts.length; k++) {
        const i = acts[k];
        if (simState.toppled[i] || simState.glacierRuptured[i]) {
          eruptAge[i] = Math.min(3.5, eruptAge[i] + dt);
        }
        if (simState.quenched[i]) {
          quenchAge[i] = Math.min(3.0, quenchAge[i] + dt);
        }
      }
    }

    updateCalloutUI();
    updateTileInspector();

    shakeMag *= Math.pow(0.008, dt);
    if (shakeMag < 0.08) shakeMag = 0;
    impactPunch *= Math.pow(0.0008, dt);
    if (impactPunch < 0.0005) impactPunch = 0;

    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        sparks.splice(i, 1);
        continue;
      }
      const rLen = Math.hypot(sp.x, sp.y, sp.z) || 1;
      const g = sp.gravity != null ? sp.gravity : 1.65;
      sp.vx -= (sp.x / rLen) * g * dt;
      sp.vy -= (sp.y / rLen) * g * dt;
      sp.vz -= (sp.z / rLen) * g * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
    }

    // --- Render Frame (WebGL2 HDR GPU primary, Canvas 2D toggleable/fallback) ---
    if (glRenderer && glRenderer.pollReady && !glRenderer.isReady() && !glRenderer.isContextLost()) {
      glRenderer.pollReady();
    }
    const effZoom = Math.max(0.58, zoomFactor - impactPunch);
    if (useWebGL && glRenderer && glRenderer.isReady()) {
      glRenderer.render({
        planet,
        simState,
        solution,
        params,
        quat,
        zoomFactor: effZoom,
        shakeMag,
        animTime,
        hoverTile,
        aimedTile,
        selectedStrikes,
        history,
        bestToppledMask,
        showBestGhost: showGhostOverlay,
        showHeatmap,
        isOptimalPreview,
        meteorQueue,
        sparks,
        eruptAge,
        quenchAge,
        visual,
        legendFilter: getActiveLegendFilter(),
      });
      requestAnimationFrame(renderFrame);
      return;
    }
    const effGlobeR = globeR / effZoom;
    ctx.clearRect(0, 0, cssW, cssH);

    const bgGrad = ctx.createRadialGradient(globeCx, globeCy, effGlobeR * 0.3, globeCx, globeCy, Math.max(cssW, cssH) * 0.75);
    bgGrad.addColorStop(0, '#101829');
    bgGrad.addColorStop(1, '#05080d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    for (let i = 0; i < STARS.length; i++) {
      const st = STARS[i];
      const tw = 0.7 + 0.3 * Math.sin(animTime * 1.4 + st.ph);
      ctx.fillStyle = `rgba(215, 232, 255, ${(st.a * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.u * cssW, st.v * cssH, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    if (shakeMag > 0) {
      const sx2d = shakeMag * (Math.sin(animTime * 47.0) * 0.65 + Math.cos(animTime * 79.3) * 0.35);
      const sy2d = shakeMag * (Math.cos(animTime * 53.7) * 0.65 + Math.sin(animTime * 89.1) * 0.35);
      ctx.translate(sx2d, sy2d);
    }

    // Atmospheric halo
    const atmo = ctx.createRadialGradient(globeCx, globeCy, effGlobeR * 0.92, globeCx, globeCy, effGlobeR * 1.26);
    atmo.addColorStop(0, 'rgba(72, 165, 255, 0.28)');
    atmo.addColorStop(0.45, 'rgba(38, 108, 195, 0.12)');
    atmo.addColorStop(1, 'rgba(10, 22, 42, 0)');
    ctx.fillStyle = atmo;
    ctx.beginPath();
    ctx.arc(globeCx, globeCy, effGlobeR * 1.26, 0, Math.PI * 2);
    ctx.fill();

    // Far-side silhouette horizon glow
    if (simState && (running || !simState.done)) {
      const pulseGlow = 0.65 + 0.35 * Math.sin(animTime * 10);
      for (let w = 0; w < simState.waves.length; w++) {
        const wv = simState.waves[w];
        const rn = qRotateVec(quat, MESH.nx[wv.src], MESH.ny[wv.src], MESH.nz[wv.src]);
        if (rn[2] < -0.06) {
          const ang = Math.atan2(-rn[1], rn[0]);
          const strength = Math.min(1, (-rn[2] + 0.25)) * (1 - wv.radius / wv.maxR);
          if (strength > 0.05) {
            ctx.save();
            ctx.strokeStyle = `rgba(255, 134, 48, ${(strength * 0.72 * pulseGlow).toFixed(3)})`;
            ctx.lineWidth = 4 + strength * 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(globeCx, globeCy, effGlobeR * 1.09, ang - 0.34, ang + 0.34);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // Solid ocean core disc
    const coreGrad = ctx.createRadialGradient(
      globeCx - effGlobeR * 0.32, globeCy - effGlobeR * 0.32, effGlobeR * 0.1,
      globeCx, globeCy, effGlobeR * 1.01
    );
    coreGrad.addColorStop(0, '#164572');
    coreGrad.addColorStop(0.55, '#0c2744');
    coreGrad.addColorStop(1, '#050d18');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(globeCx, globeCy, effGlobeR * 1.005, 0, Math.PI * 2);
    ctx.fill();

    // Depth-sort visible tiles
    const visible = [];
    for (let i = 0; i < MESH.count; i++) {
      const rn = qRotateVec(quat, MESH.nx[i], MESH.ny[i], MESH.nz[i]);
      if (rn[2] < -0.22) continue;
      visible.push({ idx: i, rx: rn[0], ry: rn[1], rz: rn[2] });
    }
    visible.sort((a, b) => a.rz - b.rz);

    const refBest = Math.max(1e-6, solution.bestSingleScore);
    const pulse = 0.5 + 0.5 * Math.sin(animTime * 4.5);
    const showFaultGrain = !!params.directionalFaults;
    const useGlaciers = !!params.glacierQuench;
    const useCalderas = !!params.superCalderas;
    const showBestGhost = !!(showGhostOverlay && bestToppledMask && !showHeatmap);
    const activeLegend2D = showHeatmap ? null : getActiveLegendFilter();
    const preview2DPre = (!running && !meteorWaiting && !dailyLocked() && !simState && !activeLegend2D)
      ? (aimedTile >= 0 ? aimedTile : hoverTile)
      : -1;
    const preview2DInfo = preview2DPre >= 0 ? getAimPreviewInfo(preview2DPre) : null;
    const directBreakSet2D = preview2DInfo ? new Set(preview2DInfo.directBreaks) : null;
    lastHitPolys = [];

    for (let v = 0; v < visible.length; v++) {
      const item = visible[v];
      const i = item.idx;
      const isCrust = planet.active[i] === 1;
      const isToppled = isCrust && simState ? simState.toppled[i] === 1 : false;
      const isRupturedGlacier = isCrust && simState ? simState.glacierRuptured[i] === 1 : false;
      const elevR = tileElev(i, isToppled || isRupturedGlacier);
      const corners = MESH.corners[i];

      const ndl = Math.max(0, item.rx * SUN[0] - item.ry * SUN[1] + item.rz * SUN[2]);
      const shade = 0.38 + 0.68 * ndl;

      const topPts = new Array(corners.length);
      const basePts = isCrust ? new Array(corners.length) : null;

      for (let c = 0; c < corners.length; c++) {
        const pt = corners[c];
        topPts[c] = projVec(pt[0], pt[1], pt[2], elevR);
        if (basePts) basePts[c] = projVec(pt[0], pt[1], pt[2], 1.0);
      }

      if (!isCrust) {
        const r = Math.round(12 + 20 * ndl);
        const g = Math.round(38 + 54 * ndl);
        const b = Math.round(68 + 86 * ndl);
        tracePoly(topPts);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(130, 195, 255, 0.08)';
        ctx.lineWidth = 0.7;
        ctx.stroke();
        if (ndl > 0.78) {
          const sp = Math.pow((ndl - 0.78) / 0.22, 2);
          ctx.fillStyle = `rgba(180, 225, 255, ${(sp * 0.25).toFixed(3)})`;
          ctx.fill();
        }
        if (activeLegend2D === 'ocean') {
          ctx.fillStyle = `rgba(72, 168, 255, ${(0.18 + 0.12 * pulse).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(130, 210, 255, ${(0.45 + 0.25 * pulse).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (activeLegend2D) {
          ctx.fillStyle = 'rgba(4, 7, 14, 0.45)';
          ctx.fill();
        }
        continue;
      }

      const eTier = planet.elev[i];
      const isGlac = useGlaciers && planet.isGlacier[i] === 1;
      const isCald = useCalderas && planet.isCaldera[i] === 1;
      const isQuenched = simState ? simState.quenched[i] === 1 : false;
      const qFlash = simState ? simState.quenchFlash[i] : 0;

      // 3D rocky cliff side walls
      if (elevR > 1.005) {
        const cliffBase = isGlac ? 68 : (eTier === 3 ? 52 : eTier === 2 ? 42 : 30);
        const sideR = Math.round((isGlac ? 44 : cliffBase) * shade + 10);
        const sideG = Math.round((isGlac ? 76 : cliffBase - 2) * shade + 9);
        const sideB = Math.round((isGlac ? 96 : cliffBase + 4) * shade + 11);
        ctx.fillStyle = `rgb(${sideR},${sideG},${sideB})`;
        for (let c = 0; c < corners.length; c++) {
          const n = (c + 1) % corners.length;
          const midTopX = (topPts[c][0] + topPts[n][0]) * 0.5 - globeCx;
          const midTopY = (topPts[c][1] + topPts[n][1]) * 0.5 - globeCy;
          const eX = topPts[n][0] - topPts[c][0];
          const eY = topPts[n][1] - topPts[c][1];
          if ((midTopX * -eY + midTopY * eX) >= -60) {
            ctx.beginPath();
            ctx.moveTo(basePts[c][0], basePts[c][1]);
            ctx.lineTo(basePts[n][0], basePts[n][1]);
            ctx.lineTo(topPts[n][0], topPts[n][1]);
            ctx.lineTo(topPts[c][0], topPts[c][1]);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      lastHitPolys.push({ idx: i, pts: topPts });

      const baseStress = planet.stress0[i];
      const curStress = simState ? simState.stress[i] : baseStress;
      const peakStress = simState ? simState.stressPeak[i] : baseStress;
      const flash = simState ? simState.hitFlash[i] : 0;
      const ash = planet.damp[i];
      const centerP = projVec(MESH.nx[i], MESH.ny[i], MESH.nz[i], elevR);

      let jx = 0, jy = 0;
      if (!isToppled && !isRupturedGlacier && flash > 0.14) {
        jx = Math.sin(animTime * 60 + i * 3.1) * flash * 2.1;
        jy = Math.cos(animTime * 63 + i * 2.7) * flash * 2.1;
      }
      if (jx !== 0 || jy !== 0) {
        ctx.save();
        ctx.translate(jx, jy);
      }

      tracePoly(topPts);

      if (isRupturedGlacier) {
        // Breached Glacier Basin: dark wet ice crater glowing pale aqua
        ctx.fillStyle = `rgb(${Math.round(28 + qFlash * 110)},${Math.round(78 + qFlash * 150)},${Math.round(108 + qFlash * 135)})`;
        ctx.fill();
        ctx.strokeStyle = 'rgba(130, 236, 255, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (isToppled) {
        // Seamless Cracked Crust aftermath in Canvas 2D fallback (zero hex border, crisp lava fissures)
        const eAge = eruptAge[i] || 0;
        const cool2D = Math.min(1, Math.max(0, (eAge - 0.25) / 2.0));
        const isEpi2D = selectedStrikes.length > 0 && selectedStrikes[0] === i;
        const flashBurst = Math.max(flash, Math.max(0, 1.0 - eAge / 0.28));

        ctx.fillStyle = `rgb(${Math.round(28 + flashBurst * 120)},${Math.round(20 + flashBurst * 65)},${Math.round(24 + flashBurst * 22)})`;
        ctx.fill();
        if (isEpi2D) {
          ctx.beginPath();
          ctx.arc(centerP[0], centerP[1], 5.2 * (globeR / 210), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(245, 130, 38, ${(0.55 - cool2D * 0.18).toFixed(3)})`;
          ctx.fill();
        }
        ctx.strokeStyle = `rgba(235, 92, 24, ${(0.72 - cool2D * 0.14).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        for (let k = 0; k < topPts.length; k++) {
          const c0 = topPts[k];
          ctx.beginPath();
          ctx.moveTo(centerP[0], centerP[1]);
          ctx.lineTo(c0[0], c0[1]);
          ctx.stroke();
        }

        if (isCald && item.rz > 0.0) {
          const crR = 6.2 * (globeR / 210);
          ctx.beginPath();
          ctx.arc(centerP[0], centerP[1], crR, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 224, 110, ${(0.65 + 0.25 * pulse).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = '#fff4c2';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      } else if (isGlac) {
        // Intact Perched Mountain Glacier Lake: 3D faceted icy mountain slopes cradling a glowing frozen summit lake!
        const rLit = Math.round(Math.min(255, (105 + 48 * ndl) * shade + 30));
        const gLit = Math.round(Math.min(255, (198 + 34 * ndl) * shade + 34));
        const bLit = Math.round(Math.min(255, 240 * shade + 38));
        ctx.fillStyle = `rgb(${rLit},${gLit},${bLit})`;
        ctx.fill();

        if (!showHeatmap) {
          const rimP = projVec(MESH.nx[i], MESH.ny[i], MESH.nz[i], elevR + 0.040);
          const lakePts = new Array(corners.length);
          for (let c = 0; c < corners.length; c++) {
            lakePts[c] = [
              rimP[0] + (topPts[c][0] - rimP[0]) * 0.52,
              rimP[1] + (topPts[c][1] - rimP[1]) * 0.52,
            ];
          }
          // Faceted icy mountain slopes rising to the perched glacial basin rim
          for (let c = 0; c < corners.length; c++) {
            const n = (c + 1) % corners.length;
            const fx = (topPts[c][0] + topPts[n][0]) * 0.5 - rimP[0];
            const fy = (topPts[c][1] + topPts[n][1]) * 0.5 - rimP[1];
            const fLen = Math.hypot(fx, fy) || 1;
            const sunDot = (-fx / fLen) * 0.65 + (-fy / fLen) * 0.65;
            const fShade = Math.max(0.58, Math.min(1.28, 0.94 + sunDot * 0.30));
            ctx.beginPath();
            ctx.moveTo(topPts[c][0], topPts[c][1]);
            ctx.lineTo(topPts[n][0], topPts[n][1]);
            ctx.lineTo(lakePts[n][0], lakePts[n][1]);
            ctx.lineTo(lakePts[c][0], lakePts[c][1]);
            ctx.closePath();
            ctx.fillStyle = `rgb(${Math.min(255, Math.round(rLit * fShade))},${Math.min(255, Math.round(gLit * fShade))},${Math.min(255, Math.round(bLit * fShade))})`;
            ctx.fill();
            ctx.strokeStyle = 'rgba(220, 250, 255, 0.22)';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
          // Glowing turquoise-white perched frozen lake pool on the mountain summit
          tracePoly(lakePts);
          ctx.fillStyle = `rgba(218, 252, 255, ${(0.78 + 0.20 * pulse).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
        tracePoly(topPts);
        ctx.strokeStyle = flash > 0.14 ? '#ffffff' : 'rgba(155, 240, 255, 0.9)';
        ctx.lineWidth = flash > 0.14 ? 2.4 : 1.5;
        ctx.stroke();
      } else {
        // Normal intact crust: Plain / Hill / Mountain (+ Quenched wet rock + Ash + Fault grain)
        const heatT = isQuenched ? 0 : Math.max(0, Math.min(1, (curStress - 0.22) / 0.68));
        let R, G, B;
        if (isQuenched) {
          // Wet cooled quenched stone (dark saturated slate-blue + cyan quench flash!)
          R = 26 + qFlash * 75;
          G = 52 + qFlash * 155;
          B = 76 + qFlash * 165;
        } else if (eTier === 1) {
          R = 44 + heatT * 34;
          G = 50 + heatT * 10;
          B = 62 - heatT * 22;
        } else if (eTier === 2) {
          R = 88 + heatT * 32;
          G = 82 + heatT * 8;
          B = 76 - heatT * 20;
        } else {
          R = 114 + heatT * 24;
          G = 122 + heatT * 4;
          B = 136 - heatT * 24;
        }

        if (ash > 0.14 && !isQuenched) {
          const ab = Math.min(0.85, ash * 0.9);
          R = R * (1 - ab) + 172 * ab;
          G = G * (1 - ab) + 150 * ab;
          B = B * (1 - ab) + 116 * ab;
        }

        const rLit = Math.round(Math.min(255, R * shade + qFlash * 35));
        const gLit = Math.round(Math.min(255, G * shade + qFlash * 60));
        const bLit = Math.round(Math.min(255, B * shade + qFlash * 70));

        ctx.fillStyle = `rgb(${rLit},${gLit},${bLit})`;
        ctx.fill();

        // Faceted 3D Pyramidal Mountain Summit Peak (elev === 3)
        let surfaceCenter = centerP;
        if (eTier === 3 && !showHeatmap) {
          const apexP = projVec(MESH.nx[i], MESH.ny[i], MESH.nz[i], elevR + 0.046);
          surfaceCenter = apexP;
          for (let c = 0; c < corners.length; c++) {
            const n = (c + 1) % corners.length;
            const fx = (topPts[c][0] + topPts[n][0]) * 0.5 - apexP[0];
            const fy = (topPts[c][1] + topPts[n][1]) * 0.5 - apexP[1];
            const fLen = Math.hypot(fx, fy) || 1;
            const sunDot = (-fx / fLen) * 0.65 + (-fy / fLen) * 0.65;
            const fShade = Math.max(0.52, Math.min(1.32, 0.94 + sunDot * 0.34));
            ctx.beginPath();
            ctx.moveTo(apexP[0], apexP[1]);
            ctx.lineTo(topPts[c][0], topPts[c][1]);
            ctx.lineTo(topPts[n][0], topPts[n][1]);
            ctx.closePath();
            ctx.fillStyle = `rgb(${Math.min(255, Math.round(rLit * fShade))},${Math.min(255, Math.round(gLit * fShade))},${Math.min(255, Math.round(bLit * fShade))})`;
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }
          if (item.rz > 0.05 && heatT < 0.62 && !isQuenched) {
            ctx.fillStyle = `rgba(225, 236, 248, ${(0.22 + 0.25 * ndl).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(apexP[0], apexP[1], 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (eTier === 2 && !showHeatmap && item.rz > 0.02) {
          ctx.beginPath();
          for (let c = 0; c < corners.length; c++) {
            const ix = centerP[0] + (topPts[c][0] - centerP[0]) * 0.58;
            const iy = centerP[1] + (topPts[c][1] - centerP[1]) * 0.58;
            if (c === 0) ctx.moveTo(ix, iy);
            else ctx.lineTo(ix, iy);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(255, 245, 230, ${(0.05 + 0.06 * ndl).toFixed(3)})`;
          ctx.fill();
        }

        if (ash > 0.22 && !isQuenched && item.rz > 0.1) {
          ctx.fillStyle = `rgba(232, 214, 182, ${(ash * 0.25).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(centerP[0] - 3, centerP[1] + 2, 1.3, 0, Math.PI * 2);
          ctx.arc(centerP[0] + 4, centerP[1] - 2, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }

        // Near-miss progress (0..1 of gap closed toward breaking)
        const nearMissRatio = (simState && !isQuenched)
          ? Math.max(0, Math.min(1, (peakStress - baseStress) / Math.max(0.05, 1 - baseStress)))
          : 0;
        const isCriticalNearMiss = simState && simState.done && nearMissRatio >= 0.72;
        const crackStrength = isQuenched ? 0 : Math.max(heatT, nearMissRatio * 0.85);

        if (!isQuenched && showFaultGrain && item.rz > -0.05) {
          const fEnd = projVec(
            MESH.nx[i] + planet.faultX[i] * 0.11,
            MESH.ny[i] + planet.faultY[i] * 0.11,
            MESH.nz[i] + planet.faultZ[i] * 0.11,
            elevR + (eTier === 3 ? 0.04 : 0)
          );
          const fdx = fEnd[0] - surfaceCenter[0];
          const fdy = fEnd[1] - surfaceCenter[1];
          const fLen = Math.hypot(fdx, fdy);
          if (fLen > 1.2) {
            const pnx = -fdy / fLen;
            const pny = fdx / fLen;
            const glow = Math.min(1, crackStrength * (0.8 + 0.2 * pulse) + flash * 0.45);
            const col = isCriticalNearMiss
              ? `rgba(255, 240, 175, ${(0.65 + 0.35 * pulse).toFixed(3)})`
              : crackStrength > 0.45
                ? `rgba(255, ${Math.round(115 + glow * 85)}, 36, ${(0.35 + glow * 0.62).toFixed(3)})`
                : `rgba(180, 200, 224, ${(0.18 + 0.16 * shade).toFixed(3)})`;
            ctx.strokeStyle = col;
            ctx.lineWidth = isCriticalNearMiss ? 2.3 : (crackStrength > 0.65 ? 2.0 : 1.25);
            ctx.lineCap = 'round';
            const offs = crackStrength > 0.55 ? [-4.0, 0, 4.0] : [-2.8, 2.8];
            for (let s = 0; s < offs.length; s++) {
              const ox = pnx * offs[s];
              const oy = pny * offs[s];
              const sc = s === 1 && offs.length === 3 ? 1.12 : 0.75;
              ctx.beginPath();
              ctx.moveTo(surfaceCenter[0] - fdx * sc + ox, surfaceCenter[1] - fdy * sc + oy);
              ctx.lineTo(surfaceCenter[0] + fdx * sc + ox, surfaceCenter[1] + fdy * sc + oy);
              ctx.stroke();
            }
          }
        } else if (!isQuenched && crackStrength > 0.22 && item.rz > -0.05) {
          const nCracks = crackStrength > 0.72 ? 5 : crackStrength > 0.48 ? 3 : 2;
          const glow = Math.min(1, crackStrength * (0.78 + 0.22 * pulse) + flash * 0.45);
          ctx.strokeStyle = isCriticalNearMiss
            ? `rgba(255, 240, 175, ${(0.65 + 0.35 * pulse).toFixed(3)})`
            : crackStrength > 0.65
              ? `rgba(255, ${Math.round(108 + glow * 85)}, 32, ${(0.5 + glow * 0.48).toFixed(3)})`
              : `rgba(255, 138, 62, ${(0.22 + glow * 0.52).toFixed(3)})`;
          ctx.lineWidth = isCriticalNearMiss ? 2.2 : (crackStrength > 0.7 ? 1.9 : 1.25);
          ctx.lineCap = 'round';
          const cr = TILE_CRACKS[i];
          for (let k = 0; k < nCracks; k++) {
            const pCorner = topPts[(k * 2) % topPts.length];
            const mx = surfaceCenter[0] + (pCorner[0] - surfaceCenter[0]) * cr[k].mid + cr[k].bend * 5;
            const my = surfaceCenter[1] + (pCorner[1] - surfaceCenter[1]) * cr[k].mid - cr[k].bend * 5;
            const ex = surfaceCenter[0] + (pCorner[0] - surfaceCenter[0]) * cr[k].reach;
            const ey = surfaceCenter[1] + (pCorner[1] - surfaceCenter[1]) * cr[k].reach;
            ctx.beginPath();
            ctx.moveTo(surfaceCenter[0], surfaceCenter[1]);
            ctx.lineTo(mx, my);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        }

        // Deep Super-Caldera Landmark (4x high-value pulsing golden magma bowl!)
        if (isCald && item.rz > 0.0) {
          const crR = 7.4 * (globeR / 210);
          ctx.beginPath();
          ctx.arc(surfaceCenter[0], surfaceCenter[1], crR * 1.28, 0, Math.PI * 2);
          ctx.fillStyle = '#1b110e';
          ctx.fill();
          ctx.strokeStyle = isQuenched ? 'rgba(110, 200, 235, 0.7)' : `rgba(255, 214, 92, ${(0.7 + 0.3 * pulse).toFixed(3)})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(surfaceCenter[0], surfaceCenter[1], crR * (0.72 + 0.12 * pulse), 0, Math.PI * 2);
          ctx.fillStyle = isQuenched ? '#3a6c82' : '#ffe88a';
          ctx.fill();
        }

        // Rim stroke (Voronoi plate seam cue + bright pulsing Near-Miss bridge callout!)
        tracePoly(topPts);
        if (isCriticalNearMiss) {
          ctx.strokeStyle = `rgba(255, 232, 138, ${(0.58 + 0.42 * pulse).toFixed(3)})`;
          ctx.lineWidth = 2.4;
        } else if (flash > 0.16) {
          ctx.strokeStyle = `rgba(255, 224, 152, ${(0.5 + flash * 0.5).toFixed(3)})`;
          ctx.lineWidth = 2.0;
        } else if (nearMissRatio > 0.15) {
          ctx.strokeStyle = `rgba(255, 134, 52, ${(0.30 + nearMissRatio * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1.2 + nearMissRatio * 1.1;
        } else if (isQuenched) {
          ctx.strokeStyle = 'rgba(108, 215, 245, 0.48)';
          ctx.lineWidth = 1.2;
        } else {
          ctx.strokeStyle = planet.boundaryType[i] > 0 ? 'rgba(8, 12, 20, 0.72)' : 'rgba(15, 22, 32, 0.45)';
          ctx.lineWidth = planet.boundaryType[i] > 0 ? 1.15 : 0.75;
        }
        ctx.stroke();
      }

      // Interactive Legend highlight / dim in Canvas 2D fallback
      if (activeLegend2D) {
        tracePoly(topPts);
        if (matchesLegendFilter(i, activeLegend2D)) {
          ctx.fillStyle = `rgba(190, 225, 255, ${(0.18 + 0.14 * pulse).toFixed(3)})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(165, 220, 255, ${(0.72 + 0.25 * pulse).toFixed(3)})`;
          ctx.lineWidth = 2.0;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(4, 7, 14, 0.56)';
          ctx.fill();
        }
      } else if (directBreakSet2D && directBreakSet2D.has(i)) {
        tracePoly(topPts);
        ctx.fillStyle = 'rgba(255, 165, 58, 0.16)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 188, 86, 0.68)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Diagnostic Ghost Footprint of Best Prior Run (while aiming next run!)
      if (showBestGhost && bestToppledMask[i] === 1) {
        tracePoly(topPts);
        ctx.fillStyle = 'rgba(255, 212, 92, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 218, 112, 0.55)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // 3D Planetary Thermal Heatmap Overlay
      if (showHeatmap && solution.scoresByTile && solution.scoresByTile[i] >= 0) {
        const norm = Math.pow(Math.max(0, Math.min(1, solution.scoresByTile[i] / refBest)), 1.2);
        const hc = heatmapColor(norm);
        tracePoly(topPts);
        ctx.fillStyle = `rgba(${hc[0]},${hc[1]},${hc[2]},${simState ? 0.52 : 0.78})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${norm > 0.9 ? 0.45 : 0.08})`;
        ctx.lineWidth = norm > 0.9 ? 1.2 : 0.6;
        ctx.stroke();
      }

      if (jx !== 0 || jy !== 0) ctx.restore();
    }

    // Diagnostic Post-Run Fracture Propagation Trails (amber-gold) & Glacier Meltwater Flood Paths (icy cyan)!
    if (simState && !showHeatmap) {
      const acts = planet.activeIndices;
      ctx.save();
      for (let k = 0; k < acts.length; k++) {
        const i = acts[k];
        const par = simState.parentTile[i];
        if (simState.toppled[i] && par >= 0) {
          drawGeodesicArc(par, i, 1.068, 'rgba(255, 198, 96, 0.46)', 1.8);
        }
        const fPar = simState.floodParent[i];
        if (simState.quenched[i] && fPar >= 0) {
          drawGeodesicArc(fPar, i, 1.070, 'rgba(105, 232, 255, 0.68)', 2.2);
        }
      }
      ctx.restore();
    }

    // Wrapped 3D Shockwave Rings (decluttered when many waves coexist)
    if (simState && simState.waves.length > 0) {
      const wCount = simState.waves.length;
      const densityFade = Math.min(1.0, 2.4 / Math.sqrt(Math.max(1, wCount)));
      const drawWaves = wCount <= 10
        ? simState.waves
        : simState.waves.slice().sort((a, b) => (b.power * (1 - b.radius / b.maxR)) - (a.power * (1 - a.radius / a.maxR))).slice(0, 10);
      for (let w = 0; w < drawWaves.length; w++) {
        const wv = drawWaves[w];
        const alpha = Math.max(0, 1.0 - wv.radius / wv.maxR) * densityFade;
        if (alpha < 0.04) continue;
        drawGeodesicWave(
          wv.src,
          wv.radius * MESH.avgAngleRad,
          1.072,
          `rgba(255, 184, 86, ${(alpha * 0.62).toFixed(3)})`,
          1.3 + alpha * 1.9,
          showFaultGrain ? { faultDir: [planet.faultX[wv.src], planet.faultY[wv.src], planet.faultZ[wv.src]] } : null
        );
      }
    }

    // Aim / Hover targeting ring & projected geodesic blast radius
    const preview2D = aimedTile >= 0 ? aimedTile : hoverTile;
    if (preview2D >= 0 && !running && !meteorWaiting && !dailyLocked() && !activeLegend2D) {
      const e = planet.elev[preview2D];
      const reachMult = params.elevationPhysics
        ? (e === 1 ? Sim.ELEV_CFG.plainReach : e === 2 ? Sim.ELEV_CFG.hillReach : Sim.ELEV_CFG.mtnReach)
        : 1.12;
      const isHoverGlacier = useGlaciers && planet.isGlacier[preview2D];
      if (!simState) {
        drawGeodesicWave(
          preview2D,
          params.blastRadius * (isHoverGlacier ? 0.85 : reachMult) * MESH.avgAngleRad,
          1.085,
          isHoverGlacier ? 'rgba(115, 236, 255, 0.72)' : aimedTile >= 0 ? 'rgba(255, 212, 112, 0.75)' : 'rgba(255, 224, 145, 0.48)',
          aimedTile >= 0 ? 2.0 : 1.6,
          showFaultGrain
            ? { dashed: true, faultDir: [planet.faultX[preview2D], planet.faultY[preview2D], planet.faultZ[preview2D]] }
            : { dashed: true }
        );
        if (preview2DInfo && !isHoverGlacier && preview2DInfo.directBreaks.length > 0 && !showHeatmap) {
          ctx.save();
          const lim = Math.min(7, preview2DInfo.directBreaks.length);
          for (let k = 0; k < lim; k++) {
            drawGeodesicArc(preview2D, preview2DInfo.directBreaks[k], 1.074, 'rgba(255, 196, 98, 0.50)', 1.5);
          }
          ctx.restore();
        }
      }
      const hp = projVec(
        MESH.nx[preview2D], MESH.ny[preview2D], MESH.nz[preview2D],
        tileElev(preview2D, false) + (e === 3 ? 0.05 : 0.01)
      );
      if (hp[2] > 0) {
        ctx.beginPath();
        ctx.arc(hp[0], hp[1], aimedTile >= 0 ? 11 + pulse * 2 : 10, 0, Math.PI * 2);
        ctx.strokeStyle = isHoverGlacier ? '#8ef0ff' : aimedTile >= 0 ? '#ffe082' : '#ffffff';
        ctx.lineWidth = aimedTile >= 0 ? 2.5 : 2;
        ctx.stroke();
      }
    }

    // Previous daily attempt pins
    const playerRuns = history.filter((h) => !h.isOptimal);
    let bestPct = -1;
    for (const h of playerRuns) if (h.pct > bestPct) bestPct = h.pct;
    for (const h of playerRuns) {
      const isBest = h.pct === bestPct;
      for (const s of h.strikes) {
        const sp = projVec(MESH.nx[s], MESH.ny[s], MESH.nz[s], tileElev(s, false) + (planet.elev[s] === 3 ? 0.055 : 0.02));
        if (sp[2] < 0.02) continue;
        ctx.beginPath();
        ctx.arc(sp[0], sp[1], isBest ? 8 : 5.5, 0, Math.PI * 2);
        ctx.strokeStyle = isBest ? 'rgba(255, 214, 92, 0.95)' : 'rgba(240, 245, 255, 0.65)';
        ctx.lineWidth = isBest ? 2.4 : 1.5;
        ctx.stroke();
      }
    }

    // Selected strike markers
    for (const s of selectedStrikes) {
      const sp = projVec(MESH.nx[s], MESH.ny[s], MESH.nz[s], tileElev(s, false) + (planet.elev[s] === 3 ? 0.06 : 0.025));
      if (sp[2] < 0.02) continue;
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], 10 + pulse * 3, 0, Math.PI * 2);
      ctx.strokeStyle = isOptimalPreview ? '#ffe066' : '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // 100.0% Optimal Golden Radial Beacon Beam + Star when Heatmap is shown
    if (showHeatmap) {
      for (const s of solution.optimalStrikes) {
        const base = projVec(MESH.nx[s], MESH.ny[s], MESH.nz[s], tileElev(s, false) + 0.02);
        const tip = projVec(MESH.nx[s], MESH.ny[s], MESH.nz[s], 1.34);
        if (base[2] > -0.05) {
          const beamG = ctx.createLinearGradient(base[0], base[1], tip[0], tip[1]);
          beamG.addColorStop(0, 'rgba(255, 224, 102, 0.95)');
          beamG.addColorStop(1, 'rgba(255, 224, 102, 0.12)');
          ctx.strokeStyle = beamG;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(base[0], base[1]);
          ctx.lineTo(tip[0], tip[1]);
          ctx.stroke();

          drawStar(tip[0], tip[1], 10, 4.4);
          ctx.fillStyle = '#ffe066';
          ctx.fill();
          ctx.strokeStyle = '#3d2a00';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
    }

    // Incoming blazing Meteorite(s)
    if (meteorWaiting) {
      for (let i = 0; i < meteorQueue.length; i++) {
        const m = meteorQueue[i];
        const u = Math.max(0, Math.min(1, m.t / m.dur));
        const targetAlt = tileElev(m.tile, false) + (planet.elev[m.tile] === 3 ? 0.045 : 0);
        const alt = 2.15 - (2.15 - targetAlt) * (u * u);
        const tailAlt = Math.min(2.4, alt + 0.34);
        const head = projVec(MESH.nx[m.tile], MESH.ny[m.tile], MESH.nz[m.tile], alt);
        const tail = projVec(MESH.nx[m.tile], MESH.ny[m.tile], MESH.nz[m.tile], tailAlt);

        const tg = ctx.createLinearGradient(tail[0], tail[1], head[0], head[1]);
        tg.addColorStop(0, 'rgba(255, 110, 32, 0)');
        tg.addColorStop(1, 'rgba(255, 228, 148, 0.95)');
        ctx.strokeStyle = tg;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tail[0], tail[1]);
        ctx.lineTo(head[0], head[1]);
        ctx.stroke();

        ctx.fillStyle = '#fff5d6';
        ctx.beginPath();
        ctx.arc(head[0], head[1], 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Ballistic lava sparks & glacier steam puffs
    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      const pr = projVec(sp.x, sp.y, sp.z, 1.0);
      if (pr[2] < -0.05) continue;
      const alpha = Math.max(0, 1 - sp.life / sp.maxLife);
      ctx.fillStyle = `rgba(${sp.col[0]},${sp.col[1]},${sp.col[2]},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(pr[0], pr[1], sp.r * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    requestAnimationFrame(renderFrame);
  }

  // Boot
  resizeCanvas();
  if (Manifest) loadCuratedDay(currentDayNum);
  else rebuildWorld(true);
  updateDailyRecordUI();
  updateUtcCountdown();
  setInterval(updateUtcCountdown, 1000);
  initGuideModal();
  requestAnimationFrame(renderFrame);
})();
