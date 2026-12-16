import './styles.css';
import {
  comboMultiplier,
  comboExpired,
  collectPowerup,
  difficultyAt,
  enemyPatterns,
  hazardProtection,
  isNearMiss,
  powerupTimeScale,
  POWERUP_DEFINITIONS
} from './game-rules.js';

const canvas = document.querySelector('#game');
const ctx = canvas.getContext('2d');
const $ = (selector) => document.querySelector(selector);

const STORAGE_KEY = 'orbitKeeper.save.v1';
const LANE_COLORS = ['#63e8ff', '#a88aff', '#ffc66f'];
const SHIP_SKINS = [
  { id: 'azure', name: 'AZURE', hull: '#d9fbff', trim: '#3fbcd7', trail: '#79dfff' },
  { id: 'prism', name: 'PRISM', hull: '#f0d7ff', trim: '#a66bff', trail: '#bb8dff' },
  { id: 'nova', name: 'NOVA', hull: '#fff0c8', trim: '#ffae55', trail: '#ffd176' },
  { id: 'comet', name: 'COMET', hull: '#d6ffe8', trim: '#42d68b', trail: '#76ffbd' }
];
const POWERUPS = POWERUP_DEFINITIONS;
const defaultSave = {
  best: 0, games: 0, sparks: 0, nearMisses: 0, music: 50, sfx: 70, muted: false,
  achievements: [], unlockedSkins: ['azure'], selectedSkin: 'azure'
};
let save = loadSave();

function loadSave() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!parsed || typeof parsed !== 'object') return { ...defaultSave, achievements: [], unlockedSkins: ['azure'] };
    const allowedSkins = new Set(SHIP_SKINS.map((skin) => skin.id));
    const unlockedSkins = Array.isArray(parsed.unlockedSkins)
      ? [...new Set(parsed.unlockedSkins.filter((skin) => allowedSkins.has(skin)))]
      : ['azure'];
    if (!unlockedSkins.includes('azure')) unlockedSkins.unshift('azure');
    return {
      ...defaultSave,
      ...parsed,
      best: Number.isFinite(parsed.best) ? Math.max(0, Math.floor(parsed.best)) : 0,
      games: Number.isFinite(parsed.games) ? Math.max(0, Math.floor(parsed.games)) : 0,
      sparks: Number.isFinite(parsed.sparks) ? Math.max(0, Math.floor(parsed.sparks)) : 0,
      nearMisses: Number.isFinite(parsed.nearMisses) ? Math.max(0, Math.floor(parsed.nearMisses)) : 0,
      music: Number.isFinite(parsed.music) ? Math.max(0, Math.min(100, parsed.music)) : defaultSave.music,
      sfx: Number.isFinite(parsed.sfx) ? Math.max(0, Math.min(100, parsed.sfx)) : defaultSave.sfx,
      achievements: Array.isArray(parsed.achievements) ? [...new Set(parsed.achievements.filter((item) => typeof item === 'string'))] : [],
      unlockedSkins,
      selectedSkin: unlockedSkins.includes(parsed.selectedSkin) ? parsed.selectedSkin : 'azure'
    };
  } catch {
    return { ...defaultSave };
  }
}
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch { /* Storage can be unavailable. */ }
  platform?.saveCloudSave?.();
}

class AudioEngine {
  constructor() {
    this.context = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicTimer = null;
  }
  init() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    this.context = new AudioContext();
    this.musicGain = this.context.createGain();
    this.sfxGain = this.context.createGain();
    this.musicGain.connect(this.context.destination);
    this.sfxGain.connect(this.context.destination);
    this.applyVolumes();
  }
  applyVolumes() {
    if (!this.context) return;
    this.musicGain.gain.value = save.muted ? 0 : save.music / 100 * 0.055;
    this.sfxGain.gain.value = save.muted ? 0 : save.sfx / 100 * 0.12;
  }
  tone(frequency, duration, type = 'sine', delay = 0, gainScale = 1) {
    if (!this.context || save.muted) return;
    const now = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainScale, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain).connect(this.sfxGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }
  collect(combo) {
    this.tone(420 + combo * 18, 0.09, 'sine', 0, 0.7);
    this.tone(620 + combo * 24, 0.12, 'triangle', 0.04, 0.5);
  }
  nearMiss() { this.tone(760, 0.1, 'sine', 0, 0.55); this.tone(1080, 0.18, 'triangle', 0.06, 0.4); }
  powerup() { this.tone(360, 0.16, 'sine', 0, 0.6); this.tone(540, 0.22, 'triangle', 0.07, 0.55); this.tone(810, 0.24, 'sine', 0.14, 0.35); }
  milestone() { this.tone(392, 0.18, 'triangle', 0, 0.5); this.tone(587, 0.22, 'triangle', 0.1, 0.5); this.tone(784, 0.3, 'sine', 0.22, 0.4); }
  absorb() { this.tone(180, 0.2, 'sine', 0, 0.65); this.tone(340, 0.24, 'triangle', 0.06, 0.45); }
  crash() { this.tone(110, 0.45, 'sawtooth', 0, 0.8); this.tone(62, 0.55, 'square', 0.08, 0.4); }
  shift() {
    if (!this.context || save.muted) return;
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(240, now);
    oscillator.frequency.exponentialRampToValueAtTime(620, now + 0.18);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.6, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    oscillator.connect(gain).connect(this.sfxGain);
    oscillator.start(now);
    oscillator.stop(now + 0.22);
  }
  startMusic() {
    if (!this.context || this.musicTimer) return;
    const notes = [110, 130.81, 146.83, 196, 164.81, 146.83];
    let step = 0;
    const play = () => {
      if (!this.context) return;
      const now = this.context.currentTime;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.value = notes[step++ % notes.length];
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.7, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      oscillator.connect(gain).connect(this.musicGain);
      oscillator.start(now);
      oscillator.stop(now + 0.42);
    };
    play();
    this.musicTimer = setInterval(play, 520);
  }
  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
  pause() {
    if (this.context?.state === 'running') this.context.suspend();
  }
  resume() {
    if (this.context?.state === 'suspended') this.context.resume();
  }
}
const audio = new AudioEngine();

class CrazyGamesPlatform {
  constructor() {
    this.sdk = null;
    this.initialized = false;
  }
  async init() {
    try {
      if (!window.CrazyGames?.SDK) return;
      await window.CrazyGames.SDK.init();
      this.sdk = window.CrazyGames.SDK;
      this.initialized = true;
      this.addSettingsListener();
      await this.loadCloudSave();
    } catch {
      this.initialized = false;
    }
  }
  addSettingsListener() {
    if (!this.sdk?.game?.addSettingsChangeListener) return;
    this.sdk.game.addSettingsChangeListener((settings) => {
      if (settings?.muteAudio) {
        save.muted = true;
        audio.applyVolumes();
        syncSettingsUI();
      }
    });
  }
  gameStart() { try { this.sdk?.game?.gameplayStart?.(); } catch { /* SDK unavailable. */ } }
  gameStop() { try { this.sdk?.game?.gameplayStop?.(); } catch { /* SDK unavailable. */ } }
  happy() { try { this.sdk?.game?.happytime?.(); } catch { /* SDK unavailable. */ } }
  async loadCloudSave() {
    if (!this.sdk?.data) return;
    try {
      const value = this.sdk.data.getItem(STORAGE_KEY);
      if (value) {
        const cloudSave = JSON.parse(value);
        if (cloudSave && typeof cloudSave === 'object') {
          save = { ...save, ...cloudSave };
          persist();
          syncSaveUI();
        }
      }
    } catch { /* Local save remains the fallback. */ }
  }
  saveCloudSave() {
    if (!this.initialized || !this.sdk?.data) return;
    try { this.sdk.data.setItem(STORAGE_KEY, JSON.stringify(save)); } catch { /* Cloud save is optional. */ }
  }
  requestAd(type, callbacks = {}) {
    if (!this.initialized || !this.sdk?.ad?.requestAd) return false;
    try {
      this.sdk.ad.requestAd(type, {
        adStarted: callbacks.adStarted,
        adFinished: callbacks.adFinished,
        adError: callbacks.adError
      });
      return true;
    } catch { callbacks.adError?.({ message: 'SDK unavailable' }); return false; }
  }
  loadingStart() { try { this.sdk?.game?.loadingStart?.(); } catch { /* SDK unavailable. */ } }
  loadingStop() { try { this.sdk?.game?.loadingStop?.(); } catch { /* SDK unavailable. */ } }
}
const platform = new CrazyGamesPlatform();

const state = {
  mode: 'menu',
  width: 0, height: 0, dpr: 1,
  playerLane: 1, targetLane: 1,
  laneTransition: null, destinationGlow: 0, lanePulses: [],
  playerAngle: 0, angularSpeed: 2.15,
  score: 0, sparks: 0, combo: 1, comboHits: 0, comboTimer: 0, maxCombo: 1,
  elapsed: 0, spawnTimer: 0, dangerTimer: 0, powerupTimer: 12, stage: 1,
  entities: [], particles: [], shockwaves: [], trail: [], stars: [], scorePopups: [],
  powerups: { shield: 0, slowmo: 0, magnet: 0, invincible: 0 },
  powerupUiTimer: 0,
  hudUpdateTimer: 0,
  nearMissesRun: 0, nearMissCooldown: 0, nearMissSlow: 0,
  powerupsCollected: 0, runAchievements: [], skin: 'azure',
  invulnerable: 0, shake: 0, flash: 0, nearMissFlash: 0,
  visualTime: 0, trailTimer: 0,
  lastTime: 0
};

function createStarfield() {
  let seed = 814729;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const count = Math.min(110, Math.max(50, Math.round(state.width * state.height / 11000)));
  state.stars = Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    size: 0.35 + random() * 1.15,
    alpha: 0.15 + random() * 0.5,
    twinkle: random() * Math.PI * 2,
    drift: 0.3 + random() * 1.2,
    parallax: 0.3 + random() * 1.1
  }));
}

function resize() {
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = window.innerWidth;
  state.height = window.innerHeight;
  canvas.width = Math.round(state.width * state.dpr);
  canvas.height = Math.round(state.height * state.dpr);
  canvas.style.width = `${state.width}px`;
  canvas.style.height = `${state.height}px`;
  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  createStarfield();
}
window.addEventListener('resize', resize);
resize();

function arenaMetrics() {
  const cx = state.width * 0.5;
  const cy = state.height * (state.width < 700 ? 0.56 : 0.55);
  const maxR = Math.min(state.width * 0.31, state.height * 0.38);
  return { cx, cy, radii: [maxR * 0.58, maxR * 0.78, maxR] };
}

function setOverlay(id, visible) {
  const element = $(id);
  if (element) element.classList.toggle('hidden', !visible);
}
function syncSaveUI() {
  $('#best-score').textContent = save.best;
  $('#games-played').textContent = save.games;
  $('#music-volume').value = save.music;
  $('#sfx-volume').value = save.sfx;
  syncSettingsUI();
  syncSkinUI();
}
function syncSettingsUI() {
  $('#mute-button').textContent = save.muted ? 'SOUND OFF' : 'SOUND ON';
  audio.applyVolumes();
}
function selectedSkin() {
  return SHIP_SKINS.find((skin) => skin.id === state.skin) || SHIP_SKINS[0];
}
function syncSkinUI() {
  if ($('#skin-button')) {
    const skins = SHIP_SKINS.filter((skin) => save.unlockedSkins.includes(skin.id));
    const index = Math.max(0, skins.findIndex((skin) => skin.id === save.selectedSkin));
    $('#skin-button').textContent = `SHIP: ${skins[index].name}  ${index + 1}/${skins.length}`;
  }
}
function updatePowerupUI() {
  const active = Object.entries(state.powerups).filter(([, duration]) => duration > 0);
  $('#powerup-status').textContent = active.map(([kind, duration]) =>
    `${POWERUPS[kind].label} ${duration.toFixed(1)}s`).join('  ·  ');
}
function pulseHud(element) {
  element.classList.remove('pop');
  void element.offsetWidth;
  element.classList.add('pop');
}
function updateHud() {
  const difficulty = difficultyAt(state.elapsed);
  $('#hud-best').textContent = Math.max(save.best, state.score);
  $('#stage-progress').style.transform = `scaleX(${difficulty.stageProgress})`;
  $('#stage-progress').parentElement.setAttribute('aria-valuenow', Math.round(difficulty.stageProgress * 100));
}
function showStageBanner(stage) {
  const banner = $('#stage-banner');
  $('#stage-banner-kicker').textContent = `STAGE ${stage - 1} COMPLETE`;
  $('#stage-banner-title').textContent = `ENTER STAGE ${stage}`;
  banner.classList.remove('show');
  void banner.offsetWidth;
  banner.classList.add('show');
  banner.setAttribute('aria-hidden', 'false');
  clearTimeout(showStageBanner.timer);
  showStageBanner.timer = setTimeout(() => {
    banner.classList.remove('show');
    banner.setAttribute('aria-hidden', 'true');
  }, 1250);
}
syncSaveUI();

function showMenu() {
  state.mode = 'menu';
  state.entities = [];
  $('#hud').classList.add('hidden');
  setOverlay('#menu', true);
  setOverlay('#pause', false);
  setOverlay('#gameover', false);
  syncSaveUI();
  platform.gameStop();
  audio.stopMusic();
}
function startGame() {
  audio.init();
  audio.startMusic();
  state.mode = 'playing';
  state.playerLane = 1;
  state.targetLane = 1;
  state.laneTransition = null;
  state.destinationGlow = 0;
  state.lanePulses = [];
  state.trail = [];
  state.scorePopups = [];
  state.powerups = { shield: 0, slowmo: 0, magnet: 0, invincible: 0 };
  state.powerupUiTimer = 0;
  state.playerAngle = -Math.PI / 2;
  state.score = 0;
  state.sparks = 0;
  state.combo = 1;
  state.comboHits = 0;
  state.comboTimer = 0;
  state.maxCombo = 1;
  state.elapsed = 0;
  state.spawnTimer = 0.5;
  state.dangerTimer = 2.2;
  state.powerupTimer = 12 + Math.random() * 3;
  state.stage = 1;
  state.hudUpdateTimer = 0;
  state.entities = [];
  state.particles = [];
  state.shockwaves = [];
  state.nearMissesRun = 0;
  state.nearMissCooldown = 0;
  state.nearMissSlow = 0;
  state.powerupsCollected = 0;
  state.runAchievements = [];
  state.skin = save.selectedSkin;
  state.invulnerable = 1.2;
  state.shake = 0;
  state.flash = 0;
  state.nearMissFlash = 0;
  state.trailTimer = 0;
  $('#score').textContent = '0';
  $('#combo').textContent = 'x1';
  $('#stage').textContent = 'STAGE 1';
  updatePowerupUI();
  updateHud();
  setOverlay('#menu', false);
  setOverlay('#how', false);
  setOverlay('#settings', false);
  setOverlay('#pause', false);
  setOverlay('#gameover', false);
  $('#hud').classList.remove('hidden');
  save.games++;
  persist();
  syncSaveUI();
  platform.loadingStop();
  platform.gameStart();
}
function pauseGame() {
  if (state.mode !== 'playing') return;
  state.mode = 'paused';
  setOverlay('#pause', true);
  audio.pause();
  platform.gameStop();
}
function resumeGame() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing';
  setOverlay('#pause', false);
  state.lastTime = performance.now();
  audio.resume();
  platform.gameStart();
}
function shiftLane(delta) {
  if (state.mode !== 'playing') return;
  const next = Math.max(0, Math.min(2, state.targetLane + delta));
  if (next !== state.targetLane) {
    const { radii } = arenaMetrics();
    const fromRadius = playerRadius(radii);
    const fromLane = radii.reduce((closest, radius, index) =>
      Math.abs(radius - fromRadius) < Math.abs(radii[closest] - fromRadius) ? index : closest, 0);
    const destination = radii[next];
    const cx = state.width * 0.5;
    const cy = state.height * (state.width < 700 ? 0.56 : 0.55);
    const departureX = cx + Math.cos(state.playerAngle) * fromRadius;
    const departureY = cy + Math.sin(state.playerAngle) * fromRadius;
    state.lanePulses.push({ lane: fromLane, angle: state.playerAngle, life: 0.34, maxLife: 0.34 });
    burst(departureX, departureY, LANE_COLORS[next], 7);
    state.laneTransition = {
      fromRadius,
      toRadius: destination,
      fromLane,
      toLane: next,
      elapsed: 0,
      duration: 0.26
    };
    state.targetLane = next;
    state.destinationGlow = 0.58;
    audio.shift();
  }
}

function easeInOutCubic(value) {
  return value < 0.5 ? 4 * value * value * value : 1 - Math.pow(-2 * value + 2, 3) / 2;
}

function playerRadius(radii) {
  const transition = state.laneTransition;
  if (!transition) return radii[state.playerLane];
  const progress = Math.min(1, transition.elapsed / transition.duration);
  const eased = easeInOutCubic(progress);
  return transition.fromRadius + (transition.toRadius - transition.fromRadius) * eased;
}

function spawnEntity(type, powerup = null) {
  const lane = Math.floor(Math.random() * 3);
  const { radii } = arenaMetrics();
  const angle = state.playerAngle + Math.PI + (Math.random() - 0.5) * 0.72;
  const difficulty = difficultyAt(state.elapsed);
  const patterns = enemyPatterns(difficulty.stage);
  const pattern = patterns[Math.floor(Math.random() * patterns.length)];
  state.entities.push({
    lane,
    angle,
    baseAngle: angle,
    type,
    powerup,
    radius: radii[lane],
    pattern: type === 'hazard' ? pattern : 'steady',
    targetLane: type === 'hazard' && pattern === 'dive'
      ? lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1
      : lane,
    phase: Math.random() * Math.PI * 2,
    angleSpeed: (Math.random() < 0.5 ? -1 : 1) * (difficulty.enemySpeed * (0.8 + Math.random() * 0.4)),
    rotation: Math.random() * Math.PI * 2,
    spin: (Math.random() > 0.5 ? 1 : -1) * (0.8 + Math.random() * 1.4),
    nearMissed: false,
    life: 0
  });
}
function earnAchievement(id, label) {
  if (save.achievements.includes(id)) return;
  save.achievements.push(id);
  state.runAchievements.push(label);
}
function unlockSkin(id) {
  if (save.unlockedSkins.includes(id)) return false;
  const skin = SHIP_SKINS.find((item) => item.id === id);
  if (!skin) return false;
  save.unlockedSkins.push(id);
  state.runAchievements.push(`${skin.name} ship unlocked`);
  showToast(`${skin.name} SHIP UNLOCKED`);
  syncSkinUI();
  return true;
}
function gameOver() {
  if (state.mode !== 'playing') return;
  state.mode = 'gameover';
  state.shake = 16;
  audio.crash();
  platform.gameStop();
  const previousBest = save.best;
  const isBest = state.score > previousBest;
  if (isBest) save.best = state.score;
  if (save.games === 1) earnAchievement('first-flight', 'First Flight');
  if (state.sparks >= 15) earnAchievement('signal-runner', 'Signal Runner');
  if (state.nearMissesRun >= 3) earnAchievement('close-call', 'Close Call Artist');
  if (state.maxCombo >= 10) earnAchievement('perfect-flow', 'Perfect Flow');
  if (state.powerupsCollected >= 3) earnAchievement('fully-charged', 'Fully Charged');
  if (state.score >= 250) unlockSkin('prism');
  if (state.score >= 700) unlockSkin('nova');
  if (save.nearMisses + state.nearMissesRun >= 10) unlockSkin('comet');
  save.nearMisses += state.nearMissesRun;
  persist();
  $('#hud').classList.add('hidden');
  $('#final-score').textContent = state.score;
  $('#final-best').textContent = save.best;
  $('#final-sparks').textContent = state.sparks;
  $('#gameover-title').textContent = isBest ? 'New Best!' : 'Run Complete';
  $('#score-delta').textContent = isBest
    ? `NEW RECORD  +${state.score - previousBest}`
    : state.score >= previousBest ? 'PERSONAL BEST MATCHED' : `${state.score - previousBest} vs. your best`;
  $('#milestone').textContent = `${state.nearMissesRun} near-misses  ·  ${state.powerupsCollected} power-ups  ·  x${state.maxCombo} peak flow`;
  $('#final-achievements').textContent = state.runAchievements.length
    ? `UNLOCKED  ·  ${state.runAchievements.join('  ·  ')}`
    : 'A new record, combo, or close call can unlock more.';
  setOverlay('#gameover', true);
}

function angleDifference(a, b) {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

function burst(x, y, color, count = 12) {
  for (let i = 0; i < count && state.particles.length < 220; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 30 + Math.random() * 150;
    state.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.5 + Math.random() * 0.5, maxLife: 1, color, size: 2 + Math.random() * 4 });
  }
}

function addScore(points, x, y, color = '#baf7ff') {
  state.score += points;
  $('#score').textContent = state.score;
  pulseHud($('#score'));
  updateHud();
  state.scorePopups.push({ x, y, text: `+${points}`, color, life: 0.8, maxLife: 0.8 });
}

function resetCombo() {
  if (state.combo > 1) showToast('FLOW LOST');
  state.combo = 1;
  state.comboHits = 0;
  state.comboTimer = 0;
  $('#combo').textContent = 'x1';
  pulseHud($('#combo'));
}

function activatePowerup(kind) {
  const powerup = POWERUPS[kind];
  if (!powerup) return;
  state.powerups = collectPowerup(state.powerups, kind);
  state.powerupsCollected++;
  audio.powerup();
  showToast(powerup.label);
  state.nearMissFlash = Math.max(state.nearMissFlash, 0.3);
  const { cx, cy } = arenaMetrics();
  burst(cx, cy, powerup.color, 16);
  state.shockwaves.push({ x: cx, y: cy, life: 0.42, color: powerup.color });
  updatePowerupUI();
}

function triggerNearMiss(x, y) {
  state.nearMissesRun++;
  state.nearMissCooldown = 0.9;
  state.nearMissSlow = 0.24;
  state.nearMissFlash = 0.42;
  state.shake = Math.max(state.shake, 2.5);
  audio.nearMiss();
  addScore(25, x, y, '#d7b6ff');
  burst(x, y, '#bd8dff', 10);
  state.shockwaves.push({ x, y, life: 0.34, color: '#b28cff' });
  showToast('NEAR MISS  +25');
}

function update(dt) {
  const realDt = dt;
  if (state.mode !== 'playing') {
    updateEffects(realDt);
    return;
  }

  state.nearMissCooldown = Math.max(0, state.nearMissCooldown - realDt);
  state.nearMissSlow = Math.max(0, state.nearMissSlow - realDt);
  state.comboTimer = Math.max(0, state.comboTimer - realDt);
  if (comboExpired(state.comboHits, state.comboTimer)) resetCombo();
  for (const kind of Object.keys(state.powerups)) {
    state.powerups[kind] = Math.max(0, state.powerups[kind] - realDt);
  }
  state.powerupUiTimer -= realDt;
  if (state.powerupUiTimer <= 0) {
    updatePowerupUI();
    state.powerupUiTimer = 0.1;
  }
  state.hudUpdateTimer -= realDt;
  if (state.hudUpdateTimer <= 0) {
    updateHud();
    state.hudUpdateTimer = 0.1;
  }
  const powerupSlow = powerupTimeScale(state.powerups);
  const nearMissSlow = state.nearMissSlow > 0 ? 0.48 : 1;
  dt = realDt * Math.min(powerupSlow, nearMissSlow);

  state.elapsed += realDt;
  state.invulnerable = Math.max(0, state.invulnerable - realDt);
  state.shake = Math.max(0, state.shake - realDt * 30);
  state.flash = Math.max(0, state.flash - realDt * 2.5);
  state.nearMissFlash = Math.max(0, state.nearMissFlash - realDt * 1.8);
  state.destinationGlow = Math.max(0, state.destinationGlow - realDt);
  state.playerAngle += state.angularSpeed * dt;
  const stage = difficultyAt(state.elapsed).stage;
  if (stage > state.stage) {
    state.stage = stage;
    $('#stage').textContent = `STAGE ${stage}`;
    showStageBanner(stage);
    audio.milestone();
    platform.happy();
    state.nearMissFlash = 0.7;
    const { cx, cy } = arenaMetrics();
    state.shockwaves.push({ x: cx, y: cy, life: 0.5, color: '#69eaff' });
    burst(cx, cy, '#69eaff', 18);
  }
  if (state.laneTransition) {
    state.laneTransition.elapsed += dt;
    if (state.laneTransition.elapsed >= state.laneTransition.duration) {
      const { toLane } = state.laneTransition;
      state.laneTransition = null;
      state.playerLane = toLane;
      const { cx, cy, radii } = arenaMetrics();
      const x = cx + Math.cos(state.playerAngle) * radii[toLane];
      const y = cy + Math.sin(state.playerAngle) * radii[toLane];
      state.lanePulses.push({ lane: toLane, angle: state.playerAngle, life: 0.4, maxLife: 0.4 });
      burst(x, y, LANE_COLORS[toLane], 9);
      state.shockwaves.push({ x, y, life: 0.3, color: LANE_COLORS[toLane] });
    }
  }

  state.trailTimer -= dt;
  if (state.trailTimer <= 0) {
    const { cx, cy, radii } = arenaMetrics();
    const radius = playerRadius(radii);
    state.trail.push({
      x: cx + Math.cos(state.playerAngle) * radius,
      y: cy + Math.sin(state.playerAngle) * radius,
      life: 0.3,
      maxLife: 0.3
    });
    if (state.trail.length > 12) state.trail.shift();
    state.trailTimer = 0.025;
  }

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    spawnEntity('spark');
    const difficulty = difficultyAt(state.elapsed);
    state.spawnTimer = difficulty.sparkInterval * (0.82 + Math.random() * 0.36);
  }
  state.dangerTimer -= dt;
  if (state.dangerTimer <= 0) {
    spawnEntity('hazard');
    const difficulty = difficultyAt(state.elapsed);
    state.dangerTimer = difficulty.hazardInterval * (0.88 + Math.random() * 0.24);
  }
  state.powerupTimer -= dt;
  if (state.powerupTimer <= 0) {
    const kinds = Object.keys(POWERUPS);
    spawnEntity('powerup', kinds[Math.floor(Math.random() * kinds.length)]);
    state.powerupTimer = 17 + Math.random() * 5;
  }

  const { cx, cy, radii } = arenaMetrics();
  const currentRadius = playerRadius(radii);
  const playerX = cx + Math.cos(state.playerAngle) * currentRadius;
  const playerY = cy + Math.sin(state.playerAngle) * currentRadius;
  for (let i = state.entities.length - 1; i >= 0; i--) {
    const entity = state.entities[i];
    entity.life += dt;
    entity.rotation += entity.spin * dt;
    if (entity.type === 'hazard') {
      if (entity.pattern === 'sweep') {
        entity.angle += entity.angleSpeed * dt;
      } else if (entity.pattern === 'weave') {
        entity.angle = entity.baseAngle + Math.sin(entity.life * 1.25 + entity.phase) * 0.2
          + entity.angleSpeed * entity.life * 0.28;
      } else if (entity.pattern === 'dive') {
        entity.angle += entity.angleSpeed * dt * 0.55;
        const dive = (1 - Math.cos(entity.life * 1.05 + entity.phase)) * 0.5;
        entity.radius = radii[entity.lane] + (radii[entity.targetLane] - radii[entity.lane]) * dive;
      }
    } else if (entity.type === 'spark' && state.powerups.magnet > 0) {
      const pull = Math.min(1, dt * 1.8);
      const angleDelta = Math.atan2(Math.sin(state.playerAngle - entity.angle), Math.cos(state.playerAngle - entity.angle));
      entity.angle += angleDelta * pull;
      entity.radius += (currentRadius - entity.radius) * pull;
    }
    const diff = angleDifference(entity.angle, state.playerAngle);
    const entityRadius = entity.radius ?? radii[entity.lane];
    const radialGap = Math.abs(currentRadius - entityRadius);
    const ex = cx + Math.cos(entity.angle) * entityRadius;
    const ey = cy + Math.sin(entity.angle) * entityRadius;
    const safeGap = Math.max(20, entityRadius * 0.14);
    if (entity.type === 'hazard' && !entity.nearMissed && state.nearMissCooldown <= 0
      && !state.laneTransition && radialGap >= safeGap
      && (entity.pattern !== 'dive' || entity.targetLane !== state.playerLane)
      && hazardProtection(state.powerups, state.invulnerable).protected === false) {
      const separation = Math.hypot(playerX - ex, playerY - ey);
      if (isNearMiss(separation, entityRadius)) {
        entity.nearMissed = true;
        triggerNearMiss((playerX + ex) * 0.5, (playerY + ey) * 0.5);
      }
    }
    if (diff < 0.085 && radialGap < (entity.type === 'powerup' ? 16 : 12)) {
      if (entity.type === 'spark') {
        const previousCombo = state.combo;
        state.comboHits++;
        state.combo = comboMultiplier(state.comboHits);
        state.comboTimer = 4;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        const points = 10 * state.combo;
        addScore(points, ex, ey);
        state.sparks++;
        save.sparks++;
        $('#combo').textContent = `x${state.combo}`;
        if (state.combo > previousCombo) pulseHud($('#combo'));
        audio.collect(state.combo);
        burst(ex, ey, '#67efff', 14);
        state.shockwaves.push({ x: ex, y: ey, life: 0.32, color: '#67efff' });
        if (state.combo > previousCombo) showToast(`x${state.combo} FLOW`);
        if (state.sparks > 0 && state.sparks % 25 === 0) {
          showToast('SIGNAL MILESTONE');
          platform.happy();
        }
        persist();
      } else if (entity.type === 'powerup') {
        activatePowerup(entity.powerup);
      } else {
        const protection = hazardProtection(state.powerups, state.invulnerable);
        if (protection.consumeShield) {
          state.powerups.shield = 0;
          state.invulnerable = 0.7;
          audio.absorb();
          burst(ex, ey, POWERUPS.shield.color, 18);
          state.shockwaves.push({ x: ex, y: ey, life: 0.42, color: POWERUPS.shield.color });
          showToast('SHIELD ABSORBED HIT');
          updatePowerupUI();
        } else if (!protection.protected) {
          burst(ex, ey, '#ff5577', 24);
          state.flash = 1;
          gameOver();
          return;
        } else {
          burst(ex, ey, '#ff8ed2', 12);
        }
      }
      state.entities.splice(i, 1);
    } else if (entity.type === 'spark' && diff < 0.085 && radialGap >= 12) {
      resetCombo();
      state.entities.splice(i, 1);
    } else if (entity.life > 18) {
      state.entities.splice(i, 1);
    }
  }

  updateEffects(dt);
}

function updateEffects(dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.98;
    p.vy *= 0.98;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    state.shockwaves[i].life -= dt;
    if (state.shockwaves[i].life <= 0) state.shockwaves.splice(i, 1);
  }
  for (let i = state.lanePulses.length - 1; i >= 0; i--) {
    state.lanePulses[i].life -= dt;
    if (state.lanePulses[i].life <= 0) state.lanePulses.splice(i, 1);
  }
  for (let i = state.trail.length - 1; i >= 0; i--) {
    state.trail[i].life -= dt;
    if (state.trail[i].life <= 0) state.trail.splice(i, 1);
  }
  for (let i = state.scorePopups.length - 1; i >= 0; i--) {
    const popup = state.scorePopups[i];
    popup.life -= dt;
    popup.y -= dt * 24;
    if (popup.life <= 0) state.scorePopups.splice(i, 1);
  }
}

function showToast(text) {
  const toast = $('#toast');
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 900);
}
function cycleSkin() {
  const unlocked = SHIP_SKINS.filter((skin) => save.unlockedSkins.includes(skin.id));
  const current = unlocked.findIndex((skin) => skin.id === save.selectedSkin);
  save.selectedSkin = unlocked[(current + 1) % unlocked.length].id;
  state.skin = save.selectedSkin;
  syncSkinUI();
  persist();
  audio.init();
  audio.shift();
}

function draw() {
  ctx.save();
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  const { cx, cy, radii } = arenaMetrics();

  const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(state.width, state.height));
  bg.addColorStop(0, '#102c48');
  bg.addColorStop(0.42, '#091827');
  bg.addColorStop(1, '#040910');
  ctx.fillStyle = bg;
  ctx.fillRect(-30, -30, state.width + 60, state.height + 60);

  const nebulae = [
    { x: 0.18, y: 0.25, color: 'rgba(27,95,156,.22)', phase: 0 },
    { x: 0.83, y: 0.35, color: 'rgba(93,52,157,.19)', phase: 2 },
    { x: 0.54, y: 0.92, color: 'rgba(21,123,139,.13)', phase: 4 }
  ];
  for (const nebula of nebulae) {
    const drift = Math.sin(state.visualTime * 0.16 + nebula.phase) * 0.035;
    const nx = state.width * (nebula.x + drift);
    const ny = state.height * (nebula.y + Math.cos(state.visualTime * 0.13 + nebula.phase) * 0.025);
    const radius = Math.max(state.width, state.height) * 0.46;
    const glow = ctx.createRadialGradient(nx, ny, 0, nx, ny, radius);
    glow.addColorStop(0, nebula.color);
    glow.addColorStop(1, 'rgba(8,16,30,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, state.width, state.height);
  }

  for (const star of state.stars) {
    const parallax = Math.sin(state.visualTime * 0.08 + star.twinkle) * 16 * star.parallax;
    const x = (star.x * state.width + parallax + state.width) % state.width;
    const y = (star.y * state.height + state.visualTime * star.drift * 3) % state.height;
    const twinkle = 0.72 + Math.sin(state.visualTime * 1.8 + star.twinkle) * 0.28;
    ctx.globalAlpha = star.alpha * twinkle;
    ctx.fillStyle = star.size > 1 ? '#bcefff' : '#82b8d5';
    ctx.beginPath();
    ctx.arc(x, y, star.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const coreGlow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radii[0] * 0.72);
  coreGlow.addColorStop(0, '#9af6ff');
  coreGlow.addColorStop(0.12, '#3cb4d2');
  coreGlow.addColorStop(0.34, '#153b55');
  coreGlow.addColorStop(1, 'rgba(8,20,32,0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, radii[0] * 0.72, 0, Math.PI * 2);
  ctx.fill();

  radii.forEach((r, index) => {
    const destination = index === state.targetLane;
    const departure = state.laneTransition && index === state.laneTransition.fromLane;
    const pulse = destination ? 0.65 + Math.sin(state.visualTime * 5) * 0.12 : 0;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = LANE_COLORS[index];
    ctx.globalAlpha = destination ? 0.36 + pulse * 0.36 : departure ? 0.46 : 0.25;
    ctx.lineWidth = destination || departure ? 2.4 : 1.35;
    ctx.shadowColor = LANE_COLORS[index];
    ctx.shadowBlur = destination ? 12 + state.destinationGlow * 18 : departure ? 7 : 0;
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.globalAlpha = destination ? 0.8 : 0.5;
    ctx.lineWidth = destination ? 2 : 1.2;
    ctx.setLineDash([6 + index * 2, 16]);
    ctx.lineDashOffset = -state.visualTime * (index % 2 ? -12 : 12);
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.setLineDash([]);

  const transition = state.laneTransition;
  if (transition) {
    const progress = Math.min(1, transition.elapsed / transition.duration);
    const currentRadius = playerRadius(radii);
    const startX = cx + Math.cos(state.playerAngle) * transition.fromRadius;
    const startY = cy + Math.sin(state.playerAngle) * transition.fromRadius;
    const endX = cx + Math.cos(state.playerAngle) * transition.toRadius;
    const endY = cy + Math.sin(state.playerAngle) * transition.toRadius;
    const currentX = cx + Math.cos(state.playerAngle) * currentRadius;
    const currentY = cy + Math.sin(state.playerAngle) * currentRadius;
    const bend = Math.min(20, Math.abs(transition.toRadius - transition.fromRadius) * 0.15)
      * Math.sign(transition.toRadius - transition.fromRadius);
    const controlX = cx + Math.cos(state.playerAngle) * (transition.fromRadius + transition.toRadius) * 0.5
      - Math.sin(state.playerAngle) * bend;
    const controlY = cy + Math.sin(state.playerAngle) * (transition.fromRadius + transition.toRadius) * 0.5
      + Math.cos(state.playerAngle) * bend;
    const energy = ctx.createLinearGradient(startX, startY, endX, endY);
    energy.addColorStop(0, LANE_COLORS[transition.fromLane]);
    energy.addColorStop(1, LANE_COLORS[transition.toLane]);
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = -state.visualTime * 34;
    ctx.strokeStyle = energy;
    ctx.globalAlpha = 0.18 + Math.sin(progress * Math.PI) * 0.28;
    ctx.shadowColor = LANE_COLORS[transition.toLane];
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(controlX, controlY, endX, endY);
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(controlX, controlY, currentX, currentY);
    ctx.stroke();
    ctx.restore();
  }

  for (const entity of state.entities) {
    const r = entity.radius ?? radii[entity.lane];
    const x = cx + Math.cos(entity.angle) * r;
    const y = cy + Math.sin(entity.angle) * r;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(entity.rotation);
    if (entity.type === 'spark') {
      ctx.shadowBlur = 18;
      ctx.shadowColor = '#55e6ff';
      ctx.fillStyle = '#78efff';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        const radius = i % 2 ? 4 : 10;
        ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (entity.type === 'powerup') {
      const powerup = POWERUPS[entity.powerup];
      const pulse = 0.5 + Math.sin(state.visualTime * 6 + entity.phase) * 0.5;
      ctx.shadowBlur = 15 + pulse * 8;
      ctx.shadowColor = powerup.color;
      ctx.strokeStyle = powerup.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 13 + pulse * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `${powerup.color}33`;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = powerup.color;
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entity.powerup === 'invincible' ? 'P' : entity.powerup[0].toUpperCase(), 0, 0);
    } else {
      ctx.shadowBlur = 14;
      ctx.shadowColor = '#ff3e70';
      ctx.fillStyle = '#d83d67';
      ctx.beginPath();
      ctx.arc(0, 0, entity.pattern === 'dive' ? 9 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = entity.pattern === 'dive' ? '#ffd06e' : '#ff90a8';
      ctx.lineWidth = entity.pattern === 'weave' ? 2.5 : 2;
      ctx.beginPath();
      ctx.setLineDash(entity.pattern === 'dive' ? [3, 3] : []);
      ctx.arc(0, 0, entity.pattern === 'dive' ? 15 : 13, 0, Math.PI * 1.45);
      ctx.stroke();
      ctx.setLineDash([]);
      const warningAngle = angleDifference(entity.angle, state.playerAngle);
      const radialGap = Math.abs(playerRadius(radii) - r);
      if (warningAngle < 1.15 && radialGap < Math.max(48, r * 0.24)) {
        const warningPulse = 0.55 + Math.sin(state.visualTime * 12 + entity.phase) * 0.35;
        ctx.globalAlpha = warningPulse;
        ctx.fillStyle = '#ffd578';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', 0, -21);
        ctx.globalAlpha = 1;
      }
    }
    if (state.powerups.magnet > 0 || state.powerups.slowmo > 0) {
      ctx.globalAlpha = 0.28 + pulse * 0.12;
      ctx.strokeStyle = state.powerups.magnet > 0 ? POWERUPS.magnet.color : POWERUPS.slowmo.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, shipSize * (state.powerups.magnet > 0 ? 2.1 : 2.35), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const trailPoint of state.trail) {
    const alpha = Math.max(0, trailPoint.life / trailPoint.maxLife) * 0.38;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = selectedSkin().trail;
    ctx.beginPath();
    ctx.arc(trailPoint.x, trailPoint.y, 2.4 + alpha * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.85;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const wave of state.shockwaves) {
    ctx.strokeStyle = wave.color;
    ctx.globalAlpha = Math.max(0, wave.life / 0.32);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(wave.x, wave.y, 12 + (0.32 - wave.life) * 100, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (const pulse of state.lanePulses) {
    const radius = radii[pulse.lane];
    const x = cx + Math.cos(pulse.angle) * radius;
    const y = cy + Math.sin(pulse.angle) * radius;
    const progress = 1 - pulse.life / pulse.maxLife;
    ctx.globalAlpha = 1 - progress;
    ctx.strokeStyle = LANE_COLORS[pulse.lane];
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 5 + progress * 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const popup of state.scorePopups) {
    ctx.globalAlpha = Math.min(1, popup.life / 0.24);
    ctx.fillStyle = popup.color;
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(popup.text, popup.x, popup.y);
  }
  ctx.globalAlpha = 1;

  const playerR = playerRadius(radii);
  const px = cx + Math.cos(state.playerAngle) * playerR;
  const py = cy + Math.sin(state.playerAngle) * playerR;
  const shipSize = Math.max(10, Math.min(15, state.width * 0.018));
  const pulse = 0.5 + Math.sin(state.visualTime * 11) * 0.5;
  const skin = selectedSkin();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.playerAngle + Math.PI / 2);
  ctx.shadowBlur = 22 + pulse * 10 + (state.powerups.shield > 0 ? 10 : 0);
  ctx.shadowColor = state.powerups.invincible > 0 ? POWERUPS.invincible.color
    : state.laneTransition ? LANE_COLORS[state.targetLane] : skin.trail;
  ctx.strokeStyle = skin.trail;
  ctx.globalAlpha = 0.3 + pulse * 0.18;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, shipSize * 1.22, 0, Math.PI * 2);
  ctx.stroke();
  if (state.powerups.shield > 0 || state.powerups.invincible > 0) {
    const auraColor = state.powerups.shield > 0 ? POWERUPS.shield.color : POWERUPS.invincible.color;
    ctx.globalAlpha = 0.45 + pulse * 0.25;
    ctx.strokeStyle = auraColor;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, shipSize * (state.powerups.shield > 0 ? 1.8 : 1.65), state.visualTime * 4, state.visualTime * 4 + Math.PI * 1.7);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = skin.hull;
  ctx.beginPath();
  ctx.moveTo(0, -shipSize);
  ctx.lineTo(shipSize * 0.72, shipSize * 0.6);
  ctx.lineTo(0, shipSize * 0.3);
  ctx.lineTo(-shipSize * 0.72, shipSize * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = skin.trim;
  ctx.beginPath();
  ctx.moveTo(0, shipSize * 0.6);
  ctx.lineTo(4 + pulse * 2, shipSize * (1.25 + pulse * 0.15));
  ctx.lineTo(-4 - pulse * 2, shipSize * (1.25 + pulse * 0.15));
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,70,110,${state.flash * 0.18})`;
    ctx.fillRect(-30, -30, state.width + 60, state.height + 60);
  }
  if (state.nearMissFlash > 0) {
    ctx.fillStyle = `rgba(151,119,255,${state.nearMissFlash * 0.07})`;
    ctx.fillRect(-30, -30, state.width + 60, state.height + 60);
  }
  ctx.restore();
}

function frame(time) {
  state.visualTime = time / 1000;
  const dt = Math.min(0.033, ((time - state.lastTime) || 16) / 1000);
  state.lastTime = time;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('keydown', (event) => {
  if (['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(event.code)) { event.preventDefault(); shiftLane(-1); }
  if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS'].includes(event.code)) { event.preventDefault(); shiftLane(1); }
  if (event.code === 'Escape' || event.code === 'KeyP') {
    if (state.mode === 'playing') pauseGame();
    else if (state.mode === 'paused') resumeGame();
  }
  if (event.code === 'Enter' && (state.mode === 'menu' || state.mode === 'gameover')) startGame();
});
canvas.addEventListener('pointerdown', (event) => {
  if (state.mode !== 'playing') return;
  shiftLane(event.clientX < state.width / 2 ? -1 : 1);
});
window.addEventListener('blur', () => { if (state.mode === 'playing') pauseGame(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') pauseGame();
});

$('#play-button').addEventListener('click', startGame);
$('#retry-button').addEventListener('click', startGame);
$('#pause-button').addEventListener('click', pauseGame);
$('#resume-button').addEventListener('click', resumeGame);
$('#restart-button').addEventListener('click', startGame);
$('#menu-button').addEventListener('click', showMenu);
$('#gameover-menu').addEventListener('click', showMenu);
$('#skin-button').addEventListener('click', cycleSkin);
$('#how-button').addEventListener('click', () => { setOverlay('#menu', false); setOverlay('#how', true); });
$('#settings-button').addEventListener('click', () => { setOverlay('#menu', false); setOverlay('#settings', true); });
document.querySelectorAll('.close-button').forEach((button) => button.addEventListener('click', () => {
  setOverlay('#how', false);
  setOverlay('#settings', false);
  setOverlay('#menu', true);
}));
$('#music-volume').addEventListener('input', (event) => { save.music = Number(event.target.value); persist(); audio.applyVolumes(); });
$('#sfx-volume').addEventListener('input', (event) => { save.sfx = Number(event.target.value); persist(); audio.applyVolumes(); });
$('#mute-button').addEventListener('click', () => { save.muted = !save.muted; persist(); syncSettingsUI(); });

platform.init();
platform.loadingStart();
