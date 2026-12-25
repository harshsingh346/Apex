import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { GameMode, TimePreset, WeatherType } from '../game/types';
import { formatTimeMs } from '../game/storage';
import { PWAInstallButton } from './PWAInstallButton';
import { SettingsModal } from './SettingsModal';

interface TitleScreenProps {
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onStartRace: () => void;
  onOpenGarage: () => void;
  onOpenMultiplayer: () => void;
  weather: WeatherType;
  onSelectWeather: (w: WeatherType) => void;
  timePreset: TimePreset;
  onSelectTimePreset: (t: TimePreset) => void;
  touchButtonsEnabled: boolean;
  onToggleTouchButtons: (enabled: boolean) => void;
  bestLapMs: number | null;
}

export function TitleScreen({
  selectedMode,
  onSelectMode,
  onStartRace,
  onOpenGarage,
  onOpenMultiplayer,
  weather,
  onSelectWeather,
  timePreset,
  onSelectTimePreset,
  touchButtonsEnabled,
  onToggleTouchButtons,
  bestLapMs,
}: TitleScreenProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        onStartRace();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStartRace, settingsOpen]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between overflow-y-auto no-scrollbar">
      {/* Subtle directional scrim for crisp typography over live 3D showcase */}
      <div
        aria-hidden="true"
        className="fixed inset-0 md:right-auto md:w-[58%] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(7, 10, 16, 0.86) 0%, rgba(7, 10, 16, 0.56) 62%, rgba(7, 10, 16, 0) 100%)',
        }}
      />

      {/* Top safe margin */}
      <div className="relative px-4 sm:px-6 md:px-14 pt-[max(1rem,env(safe-area-inset-top))] sm:pt-7 [@media(max-height:500px)]:pt-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] sm:text-xs font-medium tracking-wider text-slate-300 uppercase hud-text-shadow">
          <span>Metropolitan Circuit</span>
          <span aria-hidden="true">·</span>
          <span>1.65 KM</span>
          {bestLapMs !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums text-amber-400">Best {formatTimeMs(bestLapMs)}</span>
            </>
          )}
        </div>
        <PWAInstallButton variant="compact" />
      </div>

      {/* Left-anchored title lockup and menu actions */}
      <main className="relative px-4 sm:px-6 md:px-14 py-4 [@media(max-height:500px)]:py-2 my-auto max-w-3xl pointer-events-auto">
        {/* Bespoke inline SVG wordmark lockup */}
        <svg
          viewBox="0 0 460 118"
          role="img"
          aria-label="Apex Metro"
          className="w-[260px] sm:w-[360px] md:w-[440px] [@media(max-height:500px)]:w-[230px] h-auto mb-6 sm:mb-8 [@media(max-height:500px)]:mb-4"
        >
          <path d="M4 96 L46 22 L72 22 L30 96 Z" fill="#f59e0b" />
          <path d="M44 96 L64 60 L82 60 L62 96 Z" fill="#dc2626" />
          <text
            x="88"
            y="66"
            fill="#f8fafc"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="64"
            letterSpacing="4"
          >
            APEX
          </text>
          <text
            x="91"
            y="104"
            fill="#e2e8f0"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="600"
            fontSize="36"
            letterSpacing="12"
          >
            METRO
          </text>
          <rect x="275" y="92" width="160" height="4" fill="#f59e0b" />
        </svg>

        {/* Clean Primary CTA + Secondary Actions */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartRace();
            }}
            className="font-display inline-flex items-center justify-center h-11 sm:h-12 [@media(max-height:500px)]:h-10 px-6 sm:px-8 text-sm sm:text-base font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition-all rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Race
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="font-display inline-flex items-center justify-center h-11 sm:h-12 [@media(max-height:500px)]:h-10 px-4 sm:px-6 text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-100 hover:bg-white/15 transition-colors rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 22, 33, 0.88)', border: '1px solid rgba(148, 163, 184, 0.35)' }}
          >
            Garage
          </button>

          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="font-display inline-flex items-center justify-center h-11 sm:h-12 [@media(max-height:500px)]:h-10 px-4 sm:px-6 text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-100 hover:bg-white/15 transition-colors rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 22, 33, 0.88)', border: '1px solid rgba(148, 163, 184, 0.35)' }}
          >
            Multiplayer
          </button>

          <button
            type="button"
            data-testid="open-settings-button"
            onClick={() => setSettingsOpen(true)}
            className="font-display inline-flex items-center justify-center gap-2 h-11 sm:h-12 [@media(max-height:500px)]:h-10 px-4 sm:px-6 text-xs sm:text-sm font-semibold uppercase tracking-wider text-slate-100 hover:bg-white/15 transition-colors rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            style={{ backgroundColor: 'rgba(15, 22, 33, 0.88)', border: '1px solid rgba(148, 163, 184, 0.35)' }}
          >
            <Settings className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>
      </main>

      {settingsOpen && (
        <SettingsModal
          selectedMode={selectedMode}
          onSelectMode={onSelectMode}
          weather={weather}
          onSelectWeather={onSelectWeather}
          timePreset={timePreset}
          onSelectTimePreset={onSelectTimePreset}
          touchButtonsEnabled={touchButtonsEnabled}
          onToggleTouchButtons={onToggleTouchButtons}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Borderless flat control hint in bottom safe margin */}
      <footer className="relative px-4 sm:px-6 md:px-14 pb-[max(0.9rem,env(safe-area-inset-bottom))] sm:pb-6 [@media(max-height:500px)]:hidden text-[11px] sm:text-xs text-slate-300/90 hud-text-shadow flex flex-wrap items-center gap-x-2.5 gap-y-1 shrink-0">
        {touchButtonsEnabled ? (
          <>
            <span>On-screen buttons enabled</span>
            <span aria-hidden="true">·</span>
            <span>L / R Steer</span>
            <span aria-hidden="true">·</span>
            <span>GAS · BRK · HB · NOS</span>
          </>
        ) : (
          <>
            <span>WASD / Arrows Drive</span>
            <span aria-hidden="true">·</span>
            <span>Space Handbrake</span>
            <span aria-hidden="true">·</span>
            <span>Shift Boost</span>
            <span aria-hidden="true">·</span>
            <span>C Camera</span>
            <span aria-hidden="true">·</span>
            <span>R Reset</span>
            <span aria-hidden="true">·</span>
            <span>P Pause</span>
          </>
        )}
      </footer>
    </div>
  );
}
