import { useEffect } from 'react';
import { X } from 'lucide-react';
import { GameMode, TimePreset, WeatherType } from '../game/types';

interface SettingsModalProps {
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  weather: WeatherType;
  onSelectWeather: (w: WeatherType) => void;
  timePreset: TimePreset;
  onSelectTimePreset: (t: TimePreset) => void;
  touchButtonsEnabled: boolean;
  onToggleTouchButtons: (enabled: boolean) => void;
  onClose: () => void;
}

const SOLO_MODES: Array<{ id: GameMode; label: string }> = [
  { id: 'circuit', label: 'Circuit' },
  { id: 'time_trial', label: 'Time Trial' },
  { id: 'free_roam', label: 'Free Roam' },
];

const TIME_OPTIONS: Array<{ id: TimePreset; label: string }> = [
  { id: 'dawn', label: 'Dawn' },
  { id: 'midday', label: 'Day' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

const WEATHER_OPTIONS: Array<{ id: WeatherType; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'overcast', label: 'Overcast' },
  { id: 'rain', label: 'Rain' },
  { id: 'fog', label: 'Fog' },
];

export function SettingsModal({
  selectedMode,
  onSelectMode,
  weather,
  onSelectWeather,
  timePreset,
  onSelectTimePreset,
  touchButtonsEnabled,
  onToggleTouchButtons,
  onClose,
}: SettingsModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center safe-pad-screen pointer-events-auto"
      style={{ backgroundColor: 'rgba(5, 8, 14, 0.56)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-sm p-5 sm:p-6 text-slate-100"
        style={{
          backgroundColor: 'rgba(11, 16, 24, 0.96)',
          border: '1px solid rgba(148, 163, 184, 0.3)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/10">
          <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-white">
            Settings
          </h2>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-sm transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Solo Mode */}
          <div>
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2">
              Solo Mode
            </div>
            <div
              role="group"
              aria-label="Solo game mode"
              className="grid grid-cols-3 gap-1 p-1 rounded"
              style={{
                backgroundColor: 'rgba(7, 11, 18, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
              }}
            >
              {SOLO_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onSelectMode(m.id)}
                  className={`px-2 py-2 text-xs font-semibold tracking-wide rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                    selectedMode === m.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Play With */}
          <div>
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2">
              Play With
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={touchButtonsEnabled}
              aria-label="Play with on-screen buttons"
              data-testid="toggle-touch-buttons"
              onClick={() => onToggleTouchButtons(!touchButtonsEnabled)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded transition-colors cursor-pointer"
              style={{
                backgroundColor: touchButtonsEnabled
                  ? 'rgba(15, 20, 30, 0.96)'
                  : 'rgba(7, 11, 18, 0.9)',
                border: touchButtonsEnabled
                  ? '1px solid rgba(245, 158, 11, 0.85)'
                  : '1px solid rgba(148, 163, 184, 0.24)',
              }}
            >
              <span
                className={`text-xs font-semibold tracking-wide ${
                  touchButtonsEnabled ? 'text-amber-300' : 'text-slate-200'
                }`}
              >
                {touchButtonsEnabled ? 'On-Screen Buttons' : 'Keyboard'}
              </span>
              <span
                aria-hidden="true"
                className={`relative w-10 h-5 rounded-full transition-colors flex items-center px-0.5 ${
                  touchButtonsEnabled ? 'bg-amber-500' : 'bg-slate-600'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    touchButtonsEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Time */}
          <div>
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2">
              Time
            </div>
            <div
              role="group"
              aria-label="Time of day"
              className="grid grid-cols-4 gap-1 p-1 rounded"
              style={{
                backgroundColor: 'rgba(7, 11, 18, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
              }}
            >
              {TIME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTimePreset(t.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                    timePreset === t.id
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Weather */}
          <div>
            <div className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 mb-2">
              Weather
            </div>
            <div
              role="group"
              aria-label="Weather condition"
              className="grid grid-cols-4 gap-1 p-1 rounded"
              style={{
                backgroundColor: 'rgba(7, 11, 18, 0.9)',
                border: '1px solid rgba(148, 163, 184, 0.2)',
              }}
            >
              {WEATHER_OPTIONS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWeather(w.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                    weather === w.id
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 font-display w-full py-2.5 text-sm font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-[0.99] transition-all rounded-sm cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
