import './style.css';
import { AudioManager } from './game/audio';
import { GameEngine } from './game/engine';
import { LEVELS } from './game/levels';
import { GameRenderer } from './game/renderer';
import {
  DEFAULT_TUNING,
  TUNING_PRESETS,
  loadTuning,
  saveTuning,
  type TuningPresetId,
} from './game/tuning';
import type { CameraMode, GameMode, GameStatus, GameTuning, InputState } from './game/types';
import { SevenSegmentDisplay } from './ui/sevenSegment';

const stageEl = document.getElementById('stage')!;
const ledEl = document.getElementById('led-score')!;
const hudSectorEl = document.getElementById('hud-sector')!;
const hudCuredEl = document.getElementById('hud-cured')!;

const btnCam = document.getElementById('btn-cam') as HTMLButtonElement;
const btnAutoFire = document.getElementById('btn-autofire') as HTMLButtonElement;
const btnTune = document.getElementById('btn-tune') as HTMLButtonElement;
const btnBgm = document.getElementById('btn-bgm') as HTMLButtonElement;
const btnSfx = document.getElementById('btn-sfx') as HTMLButtonElement;
const btnPause = document.getElementById('btn-pause') as HTMLButtonElement;

const zoomControlsEl = document.getElementById('zoom-controls')!;
const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const btnZoomReset = document.getElementById('btn-zoom-reset') as HTMLButtonElement;

const meltdownBanner = document.getElementById('meltdown-banner')!;
const meltdownText = document.getElementById('meltdown-text')!;
const meltdownFill = document.getElementById('meltdown-fill')!;

const touchControlsEl = document.getElementById('touch-controls')!;
const btnLeft = document.getElementById('btn-left') as HTMLButtonElement;
const btnRight = document.getElementById('btn-right') as HTMLButtonElement;
const btnJump = document.getElementById('btn-jump') as HTMLButtonElement;
const btnFire = document.getElementById('btn-fire') as HTMLButtonElement;

const overlayTitle = document.getElementById('overlay-title')!;
const overlayPause = document.getElementById('overlay-pause')!;
const overlayVictory = document.getElementById('overlay-victory')!;
const overlayGameOver = document.getElementById('overlay-gameover')!;
const sectorPickerEl = document.getElementById('sector-picker')!;

const tabCampaign = document.getElementById('tab-campaign') as HTMLButtonElement;
const tabEndless = document.getElementById('tab-endless') as HTMLButtonElement;
const panelCampaign = document.getElementById('panel-campaign')!;
const panelEndless = document.getElementById('panel-endless')!;
const endlessPreviewInfo = document.getElementById('endless-preview-info')!;
const endlessBestEl = document.getElementById('endless-best')!;
const waveChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.wave-chip'));
const btnRerollGraph = document.getElementById('btn-reroll-graph') as HTMLButtonElement;

const pauseSectorName = document.getElementById('pause-sector-name')!;
const victorySectorName = document.getElementById('victory-sector-name')!;
const statVScore = document.getElementById('stat-v-score')!;
const statVKills = document.getElementById('stat-v-kills')!;
const statVTime = document.getElementById('stat-v-time')!;
const statGScore = document.getElementById('stat-g-score')!;
const statGKills = document.getElementById('stat-g-kills')!;

const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
const btnTitleTune = document.getElementById('btn-title-tune') as HTMLButtonElement;
const btnTitleAbout = document.getElementById('btn-title-about') as HTMLButtonElement;
const btnResume = document.getElementById('btn-resume') as HTMLButtonElement;
const btnPauseTune = document.getElementById('btn-pause-tune') as HTMLButtonElement;
const btnPauseAbout = document.getElementById('btn-pause-about') as HTMLButtonElement;
const btnRestartPause = document.getElementById('btn-restart-pause') as HTMLButtonElement;
const btnTitlePause = document.getElementById('btn-title-pause') as HTMLButtonElement;
const btnNextSector = document.getElementById('btn-next-sector') as HTMLButtonElement;
const btnReplayVictory = document.getElementById('btn-replay-victory') as HTMLButtonElement;
const btnTitleVictory = document.getElementById('btn-title-victory') as HTMLButtonElement;
const btnRetry = document.getElementById('btn-retry') as HTMLButtonElement;
const btnOverTune = document.getElementById('btn-over-tune') as HTMLButtonElement;
const btnTitleOver = document.getElementById('btn-title-over') as HTMLButtonElement;

// Modal dialogs
const tuningDialog = document.getElementById('tuning-dialog') as HTMLDialogElement;
const aboutDialog = document.getElementById('about-dialog') as HTMLDialogElement;
const btnTuneReset = document.getElementById('btn-tune-reset') as HTMLButtonElement;
const presetChips = Array.from(document.querySelectorAll<HTMLButtonElement>('.preset-chip'));

const sliderOrbInterval = document.getElementById('tune-orb-interval') as HTMLInputElement;
const sliderOrbSpeed = document.getElementById('tune-orb-speed') as HTMLInputElement;
const sliderCubeInterval = document.getElementById('tune-cube-interval') as HTMLInputElement;
const sliderCubeSpeed = document.getElementById('tune-cube-speed') as HTMLInputElement;
const sliderShotsCleanse = document.getElementById('tune-shots-cleanse') as HTMLInputElement;
const sliderFireRate = document.getElementById('tune-fire-rate') as HTMLInputElement;
const sliderOrbitSpeed = document.getElementById('tune-orbit-speed') as HTMLInputElement;
const sliderSpreadChance = document.getElementById('tune-spread-chance') as HTMLInputElement;
const sliderSpreadAmount = document.getElementById('tune-spread-amount') as HTMLInputElement;

const valOrbInterval = document.getElementById('val-orb-interval') as HTMLOutputElement;
const valOrbSpeed = document.getElementById('val-orb-speed') as HTMLOutputElement;
const valCubeInterval = document.getElementById('val-cube-interval') as HTMLOutputElement;
const valCubeSpeed = document.getElementById('val-cube-speed') as HTMLOutputElement;
const valShotsCleanse = document.getElementById('val-shots-cleanse') as HTMLOutputElement;
const valFireRate = document.getElementById('val-fire-rate') as HTMLOutputElement;
const valOrbitSpeed = document.getElementById('val-orbit-speed') as HTMLOutputElement;
const valSpreadChance = document.getElementById('val-spread-chance') as HTMLOutputElement;
const valSpreadAmount = document.getElementById('val-spread-amount') as HTMLOutputElement;

const isCoarsePointer =
  window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

const audio = new AudioManager();
const led = new SevenSegmentDisplay(ledEl, 8);
const renderer = new GameRenderer(stageEl);

let tuning: GameTuning = loadTuning();

const input: InputState = {
  orbitLeft: false,
  orbitRight: false,
  shoot: false,
  autoFire: isCoarsePointer,
  pointerAngle: null,
  pointerActive: false,
};

let selectedMode: GameMode = 'campaign';
let selectedLevelIndex = 0;
let selectedEndlessWave = 1;
let userPickedCamera = false;
let lastRenderedStatus: GameStatus | null = null;
let activeCanvasPointerId: number | null = null;
let showTouchPad = isCoarsePointer;
let resumeAfterTuning = false;

const engine = new GameEngine(
  {
    onShoot: () => audio.playShoot(),
    onVirusKill: (kind) => audio.playVirusKill(kind),
    onNodeCured: () => audio.playNodeCured(),
    onNodeInfected: () => audio.playNodeInfected(),
    onJump: () => audio.playJump(),
    onVictory: () => audio.playVictory(),
    onGameOver: () => audio.playGameOver(),
  },
  tuning,
);

// Unlock Web Audio and start default BGM on first user gesture anywhere
function unlockAudioOnce(): void {
  audio.unlock();
}
window.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true });

// Populate sector selector chips dynamically from LEVELS
const sectorChips: HTMLButtonElement[] = LEVELS.map((lvl, idx) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = idx === 0 ? 'sector-chip active' : 'sector-chip';
  btn.dataset.level = String(idx);
  btn.textContent = lvl.shortLabel;
  btn.title = lvl.subtitle;
  btn.addEventListener('click', () => {
    audio.unlock();
    selectedMode = 'campaign';
    selectedLevelIndex = idx;
    syncModeUI();
    engine.loadLevel(idx, 'title');
    if (!userPickedCamera) renderer.setCameraMode('overhead');
    syncToggleButtons();
  });
  sectorPickerEl.appendChild(btn);
  return btn;
});

function syncSectorChips(): void {
  for (const chip of sectorChips) {
    chip.classList.toggle('active', Number(chip.dataset.level) === selectedLevelIndex);
  }
}

function syncWaveChips(): void {
  for (const chip of waveChips) {
    chip.classList.toggle('active', Number(chip.dataset.wave) === selectedEndlessWave);
  }
}

function syncEndlessInfo(): void {
  endlessPreviewInfo.textContent = engine.level.subtitle;
  endlessBestEl.textContent =
    engine.bestEndlessWave > 0 ? `Best: Wave ${engine.bestEndlessWave}` : 'Infinite planar graphs';
}

function syncModeUI(): void {
  const isEndless = selectedMode === 'endless';
  tabCampaign.classList.toggle('active', !isEndless);
  tabCampaign.setAttribute('aria-selected', String(!isEndless));
  tabEndless.classList.toggle('active', isEndless);
  tabEndless.setAttribute('aria-selected', String(isEndless));

  panelCampaign.classList.toggle('hidden', isEndless);
  panelEndless.classList.toggle('hidden', !isEndless);
  btnStart.textContent = isEndless ? 'START ENDLESS' : 'START DEFENSE';

  syncSectorChips();
  syncWaveChips();
  if (isEndless) {
    syncEndlessInfo();
  }
}

function maybeAutoSelectCameraForGraphSize(): void {
  // For larger procedural graphs (>= 8 nodes), default to Local Follow camera so the active node stays crisp
  if (!userPickedCamera) {
    if (engine.nodes.length >= 8) {
      renderer.setCameraMode('follow');
    } else {
      renderer.setCameraMode('overhead');
    }
    syncToggleButtons();
  }
}

function cameraLabel(mode: CameraMode): string {
  switch (mode) {
    case 'overhead':
      return 'CAM: TOP';
    case 'follow':
      return 'CAM: LOCAL';
    case 'focus':
      return 'CAM: NODE';
    case 'chase':
      return 'CAM: 3D';
  }
}

function syncZoomReadout(): void {
  btnZoomReset.textContent = `${Math.round(renderer.getZoom() * 100)}%`;
}

function syncToggleButtons(): void {
  btnCam.textContent = cameraLabel(renderer.cameraMode);
  btnAutoFire.classList.toggle('active', input.autoFire);
  btnAutoFire.setAttribute('aria-pressed', String(input.autoFire));
  btnBgm.classList.toggle('active', audio.isBgmEnabled());
  btnBgm.setAttribute('aria-pressed', String(audio.isBgmEnabled()));
  btnSfx.classList.toggle('active', audio.isSfxEnabled());
  btnSfx.setAttribute('aria-pressed', String(audio.isSfxEnabled()));
  syncZoomReadout();
}

function syncOverlays(): void {
  const status = engine.status;
  if (status === lastRenderedStatus) return;
  lastRenderedStatus = status;

  overlayTitle.classList.toggle('hidden', status !== 'title');
  overlayPause.classList.toggle('hidden', status !== 'paused');
  overlayVictory.classList.toggle('hidden', status !== 'victory');
  overlayGameOver.classList.toggle('hidden', status !== 'gameover');

  zoomControlsEl.classList.toggle('hidden', status !== 'playing');
  touchControlsEl.classList.toggle('hidden', !(status === 'playing' && showTouchPad));

  if (status === 'title') {
    syncModeUI();
  } else if (status === 'paused') {
    pauseSectorName.textContent = `${engine.level.name} — ${engine.level.subtitle}`;
  } else if (status === 'victory') {
    victorySectorName.textContent = `${engine.level.name} — ${engine.level.subtitle}`;
    statVScore.textContent = String(engine.score);
    statVKills.textContent = String(engine.virusesDestroyed);
    statVTime.textContent = `${engine.elapsedSeconds.toFixed(1)}s`;
    btnNextSector.textContent =
      engine.mode === 'endless' ? `NEXT WAVE (${engine.endlessWave + 1})` : 'NEXT SECTOR';
  } else if (status === 'gameover') {
    statGScore.textContent = String(engine.score);
    statGKills.textContent = String(engine.virusesDestroyed);
    btnRetry.textContent = engine.mode === 'endless' ? `RETRY WAVE ${engine.endlessWave}` : 'RETRY SECTOR';
  }
}

function updateHud(): void {
  led.setValue(engine.score);
  hudSectorEl.textContent = engine.level.name;
  hudCuredEl.textContent = `${engine.nodesCuredCount} / ${engine.nodes.length} CURED`;

  if (engine.status === 'playing' && engine.meltdownTimer > 0.05) {
    meltdownBanner.classList.remove('hidden');
    const remaining = Math.max(0, engine.meltdownDuration - engine.meltdownTimer);
    meltdownText.textContent = `NETWORK MELTDOWN IN ${remaining.toFixed(1)}s — CLEANSE ANY NODE!`;
    const pct = Math.min(100, (engine.meltdownTimer / engine.meltdownDuration) * 100);
    meltdownFill.style.width = `${pct.toFixed(1)}%`;
  } else {
    meltdownBanner.classList.add('hidden');
  }
}

// Mode tab switching
tabCampaign.addEventListener('click', () => {
  audio.unlock();
  selectedMode = 'campaign';
  engine.loadLevel(selectedLevelIndex, 'title');
  renderer.setCameraMode('overhead');
  syncModeUI();
  syncToggleButtons();
});

tabEndless.addEventListener('click', () => {
  audio.unlock();
  selectedMode = 'endless';
  engine.previewEndlessWave(selectedEndlessWave);
  renderer.setCameraMode('overhead');
  syncModeUI();
  syncToggleButtons();
});

for (const chip of waveChips) {
  chip.addEventListener('click', () => {
    audio.unlock();
    selectedMode = 'endless';
    selectedEndlessWave = Number(chip.dataset.wave ?? '1');
    engine.previewEndlessWave(selectedEndlessWave);
    renderer.setCameraMode('overhead');
    syncModeUI();
    syncToggleButtons();
  });
}

btnRerollGraph.addEventListener('click', () => {
  audio.unlock();
  selectedMode = 'endless';
  engine.previewEndlessWave(selectedEndlessWave);
  syncModeUI();
});

// Tuning dialog slider helpers
function syncSliderTrack(slider: HTMLInputElement, formatted: string, out: HTMLOutputElement): void {
  slider.style.setProperty('--attr-min', slider.min || '0');
  slider.style.setProperty('--attr-max', slider.max || '100');
  slider.style.setProperty('--control-value', slider.value);
  slider.setAttribute('aria-valuetext', formatted);
  out.textContent = formatted;
}

function tuningMatches(a: GameTuning, b: GameTuning): boolean {
  return (
    Math.abs(a.orbSpawnInterval - b.orbSpawnInterval) < 0.05 &&
    Math.abs(a.cubeSpawnInterval - b.cubeSpawnInterval) < 0.05 &&
    Math.abs(a.orbSpeed - b.orbSpeed) < 0.05 &&
    Math.abs(a.cubeSpeed - b.cubeSpeed) < 0.05 &&
    a.shotsToCleanse === b.shotsToCleanse &&
    a.fireRate === b.fireRate &&
    a.orbitSpeed === b.orbitSpeed &&
    Math.abs(a.spreadChance - b.spreadChance) < 0.01 &&
    Math.abs(a.spreadAmount - b.spreadAmount) < 0.005
  );
}

function syncTuningUI(): void {
  sliderOrbInterval.value = tuning.orbSpawnInterval.toFixed(1);
  syncSliderTrack(sliderOrbInterval, `${tuning.orbSpawnInterval.toFixed(1)}s`, valOrbInterval);

  sliderOrbSpeed.value = tuning.orbSpeed.toFixed(1);
  syncSliderTrack(sliderOrbSpeed, `${tuning.orbSpeed.toFixed(1)} u/s`, valOrbSpeed);

  sliderCubeInterval.value = tuning.cubeSpawnInterval.toFixed(1);
  syncSliderTrack(sliderCubeInterval, `${tuning.cubeSpawnInterval.toFixed(1)}s`, valCubeInterval);

  sliderCubeSpeed.value = tuning.cubeSpeed.toFixed(2);
  syncSliderTrack(sliderCubeSpeed, `${tuning.cubeSpeed.toFixed(1)} u/s`, valCubeSpeed);

  sliderShotsCleanse.value = String(tuning.shotsToCleanse);
  syncSliderTrack(sliderShotsCleanse, `${tuning.shotsToCleanse} shots`, valShotsCleanse);

  sliderFireRate.value = String(tuning.fireRate);
  syncSliderTrack(sliderFireRate, `${tuning.fireRate} /s`, valFireRate);

  sliderOrbitSpeed.value = String(tuning.orbitSpeed);
  syncSliderTrack(sliderOrbitSpeed, String(tuning.orbitSpeed), valOrbitSpeed);

  const spreadPct = Math.round(tuning.spreadChance * 100);
  sliderSpreadChance.value = String(spreadPct);
  syncSliderTrack(sliderSpreadChance, `${spreadPct}%`, valSpreadChance);

  const payloadPct = Math.round(tuning.spreadAmount * 100);
  sliderSpreadAmount.value = String(payloadPct);
  syncSliderTrack(sliderSpreadAmount, `${payloadPct}%`, valSpreadAmount);

  for (const chip of presetChips) {
    const id = chip.dataset.preset as TuningPresetId | undefined;
    chip.classList.toggle('active', Boolean(id && tuningMatches(tuning, TUNING_PRESETS[id])));
  }
}

function applyTuning(next: GameTuning): void {
  tuning = { ...next };
  engine.setTuning(tuning);
  saveTuning(tuning);
  syncTuningUI();
}

function openTuningDialog(): void {
  audio.unlock();
  if (tuningDialog.open) return;
  if (engine.status === 'playing') {
    resumeAfterTuning = true;
    engine.togglePause();
    lastRenderedStatus = 'paused';
    touchControlsEl.classList.add('hidden');
    zoomControlsEl.classList.add('hidden');
  } else {
    resumeAfterTuning = false;
  }
  syncTuningUI();
  tuningDialog.showModal();
}

tuningDialog.addEventListener('close', () => {
  tuningDialog.returnValue = '';
  if (resumeAfterTuning && engine.status === 'paused') {
    engine.togglePause();
  }
  resumeAfterTuning = false;
  lastRenderedStatus = null;
  syncOverlays();
});

function openAboutDialog(): void {
  audio.unlock();
  if (aboutDialog.open) return;
  aboutDialog.showModal();
}

aboutDialog.addEventListener('close', () => {
  aboutDialog.returnValue = '';
});

// Fallback light-dismiss for Safari where dialog[closedby="any"] is not yet supported
if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of [tuningDialog, aboutDialog]) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

// Bind live slider inputs
sliderOrbInterval.addEventListener('input', () => {
  applyTuning({ ...tuning, orbSpawnInterval: parseFloat(sliderOrbInterval.value) });
});
sliderOrbSpeed.addEventListener('input', () => {
  applyTuning({ ...tuning, orbSpeed: parseFloat(sliderOrbSpeed.value) });
});
sliderCubeInterval.addEventListener('input', () => {
  applyTuning({ ...tuning, cubeSpawnInterval: parseFloat(sliderCubeInterval.value) });
});
sliderCubeSpeed.addEventListener('input', () => {
  applyTuning({ ...tuning, cubeSpeed: parseFloat(sliderCubeSpeed.value) });
});
sliderShotsCleanse.addEventListener('input', () => {
  applyTuning({ ...tuning, shotsToCleanse: parseInt(sliderShotsCleanse.value, 10) });
});
sliderFireRate.addEventListener('input', () => {
  applyTuning({ ...tuning, fireRate: parseInt(sliderFireRate.value, 10) });
});
sliderOrbitSpeed.addEventListener('input', () => {
  applyTuning({ ...tuning, orbitSpeed: parseInt(sliderOrbitSpeed.value, 10) });
});
sliderSpreadChance.addEventListener('input', () => {
  applyTuning({ ...tuning, spreadChance: parseInt(sliderSpreadChance.value, 10) / 100 });
});
sliderSpreadAmount.addEventListener('input', () => {
  applyTuning({ ...tuning, spreadAmount: parseInt(sliderSpreadAmount.value, 10) / 100 });
});

for (const chip of presetChips) {
  chip.addEventListener('click', () => {
    const id = chip.dataset.preset as TuningPresetId | undefined;
    if (id && TUNING_PRESETS[id]) {
      applyTuning(TUNING_PRESETS[id]);
    }
  });
}

btnTuneReset.addEventListener('click', () => {
  applyTuning(DEFAULT_TUNING);
});

function returnToMenu(): void {
  renderer.resetZoom();
  renderer.setCameraMode('overhead');
  if (selectedMode === 'endless') {
    engine.previewEndlessWave(selectedEndlessWave);
  } else {
    engine.loadLevel(selectedLevelIndex, 'title');
  }
  syncToggleButtons();
  syncOverlays();
}

// Overlay & HUD button handlers
btnStart.addEventListener('click', () => {
  audio.unlock();
  renderer.resetZoom();
  if (selectedMode === 'endless') {
    engine.startEndlessGame(selectedEndlessWave, true);
  } else {
    engine.startNewGame(selectedLevelIndex);
  }
  maybeAutoSelectCameraForGraphSize();
  syncToggleButtons();
  syncOverlays();
});

btnTitleTune.addEventListener('click', openTuningDialog);
btnPauseTune.addEventListener('click', openTuningDialog);
btnOverTune.addEventListener('click', openTuningDialog);
btnTune.addEventListener('click', openTuningDialog);
btnTitleAbout.addEventListener('click', openAboutDialog);
btnPauseAbout.addEventListener('click', openAboutDialog);

btnResume.addEventListener('click', () => {
  audio.unlock();
  engine.togglePause();
  syncOverlays();
});

btnRestartPause.addEventListener('click', () => {
  audio.unlock();
  engine.restartLevel();
  syncOverlays();
});

btnTitlePause.addEventListener('click', returnToMenu);

btnNextSector.addEventListener('click', () => {
  audio.unlock();
  engine.nextLevel();
  if (engine.mode === 'campaign') {
    selectedLevelIndex = engine.levelIndex;
    syncSectorChips();
  }
  maybeAutoSelectCameraForGraphSize();
  syncOverlays();
});

btnReplayVictory.addEventListener('click', () => {
  audio.unlock();
  engine.restartLevel();
  syncOverlays();
});

btnTitleVictory.addEventListener('click', returnToMenu);

btnRetry.addEventListener('click', () => {
  audio.unlock();
  engine.restartLevel();
  syncOverlays();
});

btnTitleOver.addEventListener('click', returnToMenu);

btnCam.addEventListener('click', () => {
  userPickedCamera = true;
  renderer.cycleCamera();
  syncToggleButtons();
});

btnZoomIn.addEventListener('click', () => {
  renderer.zoomIn();
  syncZoomReadout();
});

btnZoomOut.addEventListener('click', () => {
  renderer.zoomOut();
  syncZoomReadout();
});

btnZoomReset.addEventListener('click', () => {
  renderer.resetZoom();
  syncZoomReadout();
});

btnAutoFire.addEventListener('click', () => {
  input.autoFire = !input.autoFire;
  syncToggleButtons();
});

btnBgm.addEventListener('click', () => {
  audio.unlock();
  audio.toggleBgm();
  syncToggleButtons();
});

btnSfx.addEventListener('click', () => {
  audio.toggleSfx();
  syncToggleButtons();
});

btnPause.addEventListener('click', () => {
  if (engine.status === 'playing' || engine.status === 'paused') {
    engine.togglePause();
    syncOverlays();
  }
});

// Keyboard controls
window.addEventListener('keydown', (e) => {
  if (tuningDialog.open || aboutDialog.open) {
    return;
  }

  if (
    e.repeat &&
    (e.code === 'Space' || e.code === 'Tab' || e.code === 'KeyP' || e.code === 'Escape' || e.code === 'KeyT')
  ) {
    e.preventDefault();
    return;
  }

  switch (e.code) {
    case 'ArrowLeft':
    case 'KeyA':
      input.orbitLeft = true;
      break;
    case 'ArrowRight':
    case 'KeyD':
      input.orbitRight = true;
      break;
    case 'Enter':
    case 'KeyJ':
    case 'KeyZ':
      if (engine.status === 'title') {
        audio.unlock();
        if (selectedMode === 'endless') {
          engine.startEndlessGame(selectedEndlessWave, true);
        } else {
          engine.startNewGame(selectedLevelIndex);
        }
        maybeAutoSelectCameraForGraphSize();
        syncOverlays();
      } else {
        input.shoot = true;
      }
      break;
    case 'Space':
    case 'ShiftLeft':
    case 'ShiftRight':
      e.preventDefault();
      audio.unlock();
      engine.requestJump();
      break;
    case 'Tab':
    case 'KeyC':
      e.preventDefault();
      userPickedCamera = true;
      renderer.cycleCamera();
      syncToggleButtons();
      break;
    case 'Equal':
    case 'NumpadAdd':
      renderer.zoomIn();
      syncZoomReadout();
      break;
    case 'Minus':
    case 'NumpadSubtract':
      renderer.zoomOut();
      syncZoomReadout();
      break;
    case 'Digit0':
    case 'Numpad0':
      renderer.resetZoom();
      syncZoomReadout();
      break;
    case 'KeyF':
      input.autoFire = !input.autoFire;
      syncToggleButtons();
      break;
    case 'KeyT':
      openTuningDialog();
      break;
    case 'KeyM':
      audio.unlock();
      audio.toggleBgm();
      syncToggleButtons();
      break;
    case 'KeyP':
    case 'Escape':
      if (engine.status === 'playing' || engine.status === 'paused') {
        engine.togglePause();
        syncOverlays();
      }
      break;
    case 'KeyR':
      if (engine.status === 'playing' || engine.status === 'gameover' || engine.status === 'victory') {
        engine.restartLevel();
        syncOverlays();
      }
      break;
  }
});

window.addEventListener('keyup', (e) => {
  switch (e.code) {
    case 'ArrowLeft':
    case 'KeyA':
      input.orbitLeft = false;
      break;
    case 'ArrowRight':
    case 'KeyD':
      input.orbitRight = false;
      break;
    case 'Enter':
    case 'KeyJ':
    case 'KeyZ':
      input.shoot = false;
      break;
  }
});

// Hold-button helper for mobile arcade buttons
function bindHoldButton(
  el: HTMLButtonElement,
  onChange: (pressed: boolean) => void,
): void {
  const activePointers = new Set<number>();

  const release = (pid: number) => {
    activePointers.delete(pid);
    if (activePointers.size === 0) {
      el.classList.remove('pressed');
      onChange(false);
    }
  };

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    audio.unlock();
    activePointers.add(e.pointerId);
    el.setPointerCapture(e.pointerId);
    el.classList.add('pressed');
    onChange(true);
  });

  el.addEventListener('pointerup', (e) => {
    e.preventDefault();
    release(e.pointerId);
  });

  el.addEventListener('pointercancel', (e) => {
    release(e.pointerId);
  });
}

bindHoldButton(btnLeft, (pressed) => {
  input.orbitLeft = pressed;
});
bindHoldButton(btnRight, (pressed) => {
  input.orbitRight = pressed;
});
bindHoldButton(btnFire, (pressed) => {
  input.shoot = pressed;
});

btnJump.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  audio.unlock();
  btnJump.classList.add('pressed');
  engine.requestJump();
});
btnJump.addEventListener('pointerup', () => btnJump.classList.remove('pressed'));
btnJump.addEventListener('pointercancel', () => btnJump.classList.remove('pressed'));

// Direct touch & mouse playfield interaction + wheel zoom
const canvas = renderer.getDomElement();

canvas.addEventListener(
  'wheel',
  (e) => {
    if (engine.status !== 'playing' || tuningDialog.open) return;
    e.preventDefault();
    if (e.deltaY < 0) {
      renderer.zoomIn();
    } else if (e.deltaY > 0) {
      renderer.zoomOut();
    }
    syncZoomReadout();
  },
  { passive: false },
);

function updatePointerAngle(clientX: number, clientY: number): void {
  const world = renderer.screenToWorld(clientX, clientY);
  if (!world) return;
  const current = engine.getCurrentNode();
  input.pointerAngle = Math.atan2(world.y - current.y, world.x - current.x);
}

canvas.addEventListener('pointerdown', (e) => {
  if (engine.status !== 'playing') return;
  e.preventDefault();
  audio.unlock();

  if (e.pointerType === 'touch' && !showTouchPad) {
    showTouchPad = true;
    input.autoFire = true;
    syncToggleButtons();
    touchControlsEl.classList.remove('hidden');
  }

  const world = renderer.screenToWorld(e.clientX, e.clientY);
  if (world && engine.av.state === 'orbiting') {
    const current = engine.getCurrentNode();
    for (const neighborId of current.connections) {
      const neighbor = engine.getNode(neighborId);
      if (!neighbor) continue;
      const dist = Math.hypot(world.x - neighbor.x, world.y - neighbor.y);
      if (dist <= neighbor.radius * 0.85) {
        engine.requestJump(neighbor.id);
        return;
      }
    }
  }

  activeCanvasPointerId = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  input.pointerActive = true;
  updatePointerAngle(e.clientX, e.clientY);
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activeCanvasPointerId) return;
  e.preventDefault();
  updatePointerAngle(e.clientX, e.clientY);
});

function clearCanvasPointer(e: PointerEvent): void {
  if (e.pointerId !== activeCanvasPointerId) return;
  activeCanvasPointerId = null;
  input.pointerActive = false;
  input.pointerAngle = null;
}

canvas.addEventListener('pointerup', clearCanvasPointer);
canvas.addEventListener('pointercancel', clearCanvasPointer);

// Resize & visibility handling
window.addEventListener('resize', () => renderer.resize());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && engine.status === 'playing') {
    engine.togglePause();
    syncOverlays();
  }
});

// Expose debug handle for automated inspection/testing
(window as unknown as { __TLAV__?: unknown }).__TLAV__ = {
  engine,
  renderer,
  input,
  audio,
  openTuningDialog,
  syncToggleButtons,
  setTouchControlsVisible: (visible: boolean) => {
    showTouchPad = visible;
    lastRenderedStatus = null;
    syncOverlays();
  },
};

syncTuningUI();
syncModeUI();
syncToggleButtons();
syncOverlays();
updateHud();

let lastTime = performance.now();
function loop(now: number): void {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  engine.update(dt, input);
  renderer.render(engine, dt);
  updateHud();
  syncOverlays();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
