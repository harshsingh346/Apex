import { DEFAULT_VEHICLE_CONFIG, SavedProgress } from './types';

const STORAGE_KEY = 'apex_metro_save_v1';

export function loadProgress(): SavedProgress {
  const fallback: SavedProgress = {
    vehicle: { ...DEFAULT_VEHICLE_CONFIG, tuning: { ...DEFAULT_VEHICLE_CONFIG.tuning } },
    bestLapMs: null,
    bestCircuitMs: null,
    bestDriftScore: 0,
    racesWon: 0,
    racesCompleted: 0,
    muted: false,
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return {
      ...fallback,
      ...parsed,
      vehicle: {
        ...fallback.vehicle,
        ...(parsed.vehicle ?? {}),
        tuning: {
          ...fallback.vehicle.tuning,
          ...(parsed.vehicle?.tuning ?? {}),
        },
      },
    };
  } catch {
    return fallback;
  }
}

export function saveProgress(progress: SavedProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatTimeMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '--:--.--';
  const totalMs = Math.max(0, Math.round(ms));
  const mins = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const hundredths = Math.floor((totalMs % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}
