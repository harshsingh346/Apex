import { useEffect } from 'react';
import { LogOut } from 'lucide-react';
import { HudSnapshot } from '../game/types';
import { formatTimeMs } from '../game/storage';
import { PWAInstallButton } from './PWAInstallButton';

interface PauseModalProps {
  hud: HudSnapshot;
  touchButtonsEnabled: boolean;
  onToggleTouchButtons: (enabled: boolean) => void;
  onResume: () => void;
  onRestart: () => void;
  onGarage: () => void;
  onTitle: () => void;
}

export function PauseModal({
  hud,
  touchButtonsEnabled,
  onToggleTouchButtons,
  onResume,
  onRestart,
  onGarage,
  onTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center safe-pad-screen" style={{ backgroundColor: 'rgba(6, 9, 15, 0.7)' }}>
      <div
        role="dialog"
        aria-label="Race Paused"
        className="w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-sm p-5 sm:p-6 text-slate-100"
        style={{ backgroundColor: 'rgba(11, 16, 24, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)' }}
      >
        <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-white">
          Paused
        </h2>
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs border-y border-white/10 py-3.5">
          <div>
            <div className="text-slate-400 uppercase tracking-wider text-[10px]">Position</div>
            <div className="font-display text-xl font-bold text-white tabular-nums mt-0.5">
              {hud.position} / {hud.totalRacers}
            </div>
          </div>
          <div>
            <div className="text-slate-400 uppercase tracking-wider text-[10px]">Race Time</div>
            <div className="font-display text-xl font-bold text-amber-400 tabular-nums mt-0.5">
              {formatTimeMs(hud.raceTimeMs)}
            </div>
          </div>
        </div>

        {/* Driving controls switch */}
        <button
          type="button"
          role="switch"
          aria-checked={touchButtonsEnabled}
          aria-label="Play with on-screen buttons"
          onClick={() => onToggleTouchButtons(!touchButtonsEnabled)}
          className="mt-4 w-full flex items-center justify-between px-3.5 py-2.5 rounded-sm bg-white/5 hover:bg-white/10 border border-white/12 cursor-pointer transition-colors"
        >
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Play With Buttons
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

        <div className="mt-2.5">
          <PWAInstallButton variant="row" />
        </div>

        <div className="mt-4 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="font-display w-full py-3 text-sm font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 rounded-sm cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="font-display w-full py-2.5 text-xs font-semibold uppercase tracking-wider bg-white/10 text-white hover:bg-white/18 rounded-sm cursor-pointer"
          >
            Restart Race
          </button>
          <button
            type="button"
            onClick={onGarage}
            className="font-display w-full py-2.5 text-xs font-semibold uppercase tracking-wider bg-white/10 text-white hover:bg-white/18 rounded-sm cursor-pointer"
          >
            Garage
          </button>
          <button
            type="button"
            data-testid="pause-leave-race-button"
            onClick={onTitle}
            className="font-display w-full py-2.5 text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 bg-red-500/12 hover:bg-red-500/22 border border-red-400/40 text-red-300 hover:text-red-200 rounded-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Leave Race</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface LeaveRaceModalProps {
  isMultiplayer: boolean;
  onCancel: () => void;
  onConfirmLeave: () => void;
}

export function LeaveRaceModal({
  isMultiplayer,
  onCancel,
  onConfirmLeave,
}: LeaveRaceModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center safe-pad-screen"
      style={{ backgroundColor: 'rgba(6, 9, 15, 0.72)' }}
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Leave Race"
        className="w-full max-w-sm rounded-sm p-5 sm:p-6 text-slate-100"
        style={{ backgroundColor: 'rgba(11, 16, 24, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wider text-white">
          Leave Race?
        </h2>
        <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
          {isMultiplayer
            ? 'You will disconnect from this multiplayer room and return to the starting screen.'
            : 'Your current race progress will be lost and you will return to the starting screen.'}
        </p>

        <div className="mt-5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="font-display flex-1 py-2.5 text-xs font-bold uppercase tracking-wider bg-white/10 text-white hover:bg-white/18 rounded-sm transition-colors cursor-pointer"
          >
            Keep Racing
          </button>
          <button
            type="button"
            data-testid="confirm-leave-race-button"
            onClick={onConfirmLeave}
            className="font-display flex-1 py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 bg-red-600 text-white hover:bg-red-500 rounded-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Leave Race</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultsModalProps {
  hud: HudSnapshot;
  isMultiplayer: boolean;
  onPlayAgain: () => void;
  onGarage: () => void;
  onTitle: () => void;
}

export function ResultsModal({
  hud,
  isMultiplayer,
  onPlayAgain,
  onGarage,
  onTitle,
}: ResultsModalProps) {
  const isWin = hud.position === 1;
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center safe-pad-screen" style={{ backgroundColor: 'rgba(6, 9, 15, 0.78)' }}>
      <div
        role="dialog"
        aria-label="Race Results"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-sm p-5 sm:p-6 text-slate-100"
        style={{ backgroundColor: 'rgba(11, 16, 24, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)' }}
      >
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
          {hud.mode === 'time_trial' ? 'Session Complete' : isWin ? 'Victory' : 'Race Finished'}
        </div>
        <h2 className="font-display text-3xl font-bold uppercase tracking-wider text-white mt-1">
          {hud.position === 1
            ? '1st Place'
            : hud.position === 2
            ? '2nd Place'
            : hud.position === 3
            ? '3rd Place'
            : `${hud.position}th Place`}
        </h2>

        <div className="mt-4 grid grid-cols-3 gap-3 border-y border-white/10 py-3.5">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Finish Time</div>
            <div className="font-display text-base font-bold text-white tabular-nums mt-0.5">
              {formatTimeMs(hud.finishTimeMs ?? hud.raceTimeMs)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Best Lap</div>
            <div className="font-display text-base font-bold text-amber-400 tabular-nums mt-0.5">
              {formatTimeMs(hud.bestLapMs)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Speed</div>
            <div className="font-display text-base font-bold text-white tabular-nums mt-0.5">
              {hud.topSpeedKmh} km/h
            </div>
          </div>
        </div>

        {/* Standings table */}
        <div className="mt-4 space-y-1.5">
          {hud.standings.slice(0, 6).map((s) => (
            <div
              key={s.id}
              className={`flex items-center justify-between px-3 py-2 rounded-sm text-xs ${
                s.isPlayer ? 'bg-amber-500/20 border border-amber-400/50' : 'bg-white/5'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="font-display font-bold text-slate-300 w-5 tabular-nums">
                  {s.position}.
                </span>
                <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
                <span className="font-medium text-white">{s.name}</span>
              </div>
              <span className="font-display font-semibold text-slate-300 tabular-nums">
                {s.finished ? formatTimeMs(s.finishTimeMs) : `Lap ${s.lap}`}
              </span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="font-display flex-1 py-3 text-sm font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 rounded-sm cursor-pointer"
          >
            {isMultiplayer ? 'Back to Lobby' : 'Race Again'}
          </button>
          <button
            type="button"
            onClick={onGarage}
            className="font-display px-4 py-3 text-xs font-semibold uppercase tracking-wider bg-white/10 text-white hover:bg-white/20 rounded-sm cursor-pointer"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="font-display px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-300 hover:text-white rounded-sm cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
