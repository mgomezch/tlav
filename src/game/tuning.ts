import type { GameTuning } from './types';

const STORAGE_KEY = 'tlav.tuning.v1';

export type TuningPresetId = 'chill' | 'balanced' | 'arcade' | 'chaos';

export const DEFAULT_TUNING: GameTuning = {
  orbSpawnInterval: 2.8,
  cubeSpawnInterval: 3.6,
  orbSpeed: 2.0,
  cubeSpeed: 1.55,
  shotsToCleanse: 28,
  fireRate: 16,
  orbitSpeed: 32,
  spreadChance: 0.35,
  spreadAmount: 0.08,
};

export const TUNING_PRESETS: Record<TuningPresetId, GameTuning> = {
  chill: {
    orbSpawnInterval: 4.2,
    cubeSpawnInterval: 5.2,
    orbSpeed: 1.4,
    cubeSpeed: 1.15,
    shotsToCleanse: 20,
    fireRate: 18,
    orbitSpeed: 34,
    spreadChance: 0.2,
    spreadAmount: 0.05,
  },
  balanced: { ...DEFAULT_TUNING },
  arcade: {
    orbSpawnInterval: 2.0,
    cubeSpawnInterval: 2.6,
    orbSpeed: 2.5,
    cubeSpeed: 2.0,
    shotsToCleanse: 38,
    fireRate: 16,
    orbitSpeed: 32,
    spreadChance: 0.5,
    spreadAmount: 0.1,
  },
  chaos: {
    orbSpawnInterval: 1.2,
    cubeSpawnInterval: 1.6,
    orbSpeed: 3.2,
    cubeSpeed: 2.5,
    shotsToCleanse: 56,
    fireRate: 15,
    orbitSpeed: 30,
    spreadChance: 0.7,
    spreadAmount: 0.13,
  },
};

function clamp(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

export function sanitizeTuning(raw: Partial<GameTuning>): GameTuning {
  return {
    orbSpawnInterval: clamp(raw.orbSpawnInterval ?? DEFAULT_TUNING.orbSpawnInterval, 0.6, 8.0),
    cubeSpawnInterval: clamp(raw.cubeSpawnInterval ?? DEFAULT_TUNING.cubeSpawnInterval, 0.6, 8.0),
    orbSpeed: clamp(raw.orbSpeed ?? DEFAULT_TUNING.orbSpeed, 0.6, 5.5),
    cubeSpeed: clamp(raw.cubeSpeed ?? DEFAULT_TUNING.cubeSpeed, 0.6, 5.5),
    shotsToCleanse: Math.round(clamp(raw.shotsToCleanse ?? DEFAULT_TUNING.shotsToCleanse, 10, 100)),
    fireRate: Math.round(clamp(raw.fireRate ?? DEFAULT_TUNING.fireRate, 6, 28)),
    orbitSpeed: Math.round(clamp(raw.orbitSpeed ?? DEFAULT_TUNING.orbitSpeed, 16, 52)),
    spreadChance: clamp(raw.spreadChance ?? DEFAULT_TUNING.spreadChance, 0, 1),
    spreadAmount: clamp(raw.spreadAmount ?? DEFAULT_TUNING.spreadAmount, 0.02, 0.25),
  };
}

export function loadTuning(): GameTuning {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TUNING };
    const parsed = JSON.parse(raw) as Partial<GameTuning>;
    return sanitizeTuning(parsed);
  } catch {
    return { ...DEFAULT_TUNING };
  }
}

export function saveTuning(tuning: GameTuning): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
