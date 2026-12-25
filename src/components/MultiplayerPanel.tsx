import { useState } from 'react';
import { Copy, Check, Users } from 'lucide-react';
import { RoomSettings, RoomState, TimePreset, WeatherType } from '../game/types';

interface MultiplayerPanelProps {
  connected: boolean;
  playerId: string | null;
  playerName: string;
  onChangeName: (name: string) => void;
  room: RoomState | null;
  error: string | null;
  onCreateRoom: (settings: Partial<RoomSettings>) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateSettings: (settings: Partial<RoomSettings>) => void;
  onStartRace: () => void;
  onBack: () => void;
}

export function MultiplayerPanel({
  connected,
  playerId,
  playerName,
  onChangeName,
  room,
  error,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateSettings,
  onStartRace,
  onBack,
}: MultiplayerPanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const isHost = Boolean(room && playerId && room.hostId === playerId);
  const myPlayer = room?.players.find((p) => p.id === playerId);

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center safe-pad-screen" style={{ backgroundColor: 'rgba(6, 9, 15, 0.72)' }}>
      <div
        role="dialog"
        aria-label="Multiplayer Lobby"
        className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-sm overflow-hidden text-slate-100"
        style={{ backgroundColor: 'rgba(11, 16, 24, 0.96)', border: '1px solid rgba(148, 163, 184, 0.28)' }}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-wider text-white leading-tight">
                Multiplayer Lobby
              </h2>
              <p className="text-xs text-slate-400">
                {connected ? 'Live room server connected' : 'Connecting to room server...'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              onBack();
            }}
            className="px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300 hover:text-white bg-white/10 hover:bg-white/15 rounded-sm cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto">
          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 text-xs font-medium text-red-200 rounded-sm"
              style={{ backgroundColor: 'rgba(127, 29, 29, 0.55)', border: '1px solid rgba(248, 113, 113, 0.4)' }}
            >
              {error}
            </div>
          )}

          {!room ? (
            <>
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Driver Callsign
                </span>
                <input
                  type="text"
                  maxLength={18}
                  value={playerName}
                  onChange={(e) => onChangeName(e.target.value)}
                  placeholder="Enter your name"
                  className="mt-1.5 w-full px-3.5 py-2.5 text-sm bg-black/40 border border-white/15 rounded-sm text-white placeholder:text-slate-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="p-4 rounded-sm bg-white/5 border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-display text-sm font-bold uppercase tracking-wide text-white">
                      Host New Race
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Create a room for up to 6 drivers and share the room code.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!connected}
                    onClick={() => onCreateRoom({ laps: 3 })}
                    className="font-display w-full py-2.5 text-xs font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-45 rounded-sm cursor-pointer"
                  >
                    Create Room
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCode.trim().length > 0) onJoinRoom(joinCode.trim());
                  }}
                  className="p-4 rounded-sm bg-white/5 border border-white/10 flex flex-col justify-between gap-3"
                >
                  <div>
                    <label htmlFor="join-room-code" className="font-display text-sm font-bold uppercase tracking-wide text-white block">
                      Join by Code
                    </label>
                    <input
                      id="join-room-code"
                      type="text"
                      maxLength={6}
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="e.g. A7K2"
                      className="mt-2 w-full px-3 py-2 text-sm font-display uppercase tracking-widest bg-black/40 border border-white/15 rounded-sm text-white placeholder:text-slate-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!connected || joinCode.trim().length === 0}
                    className="font-display w-full py-2.5 text-xs font-bold uppercase tracking-wider bg-slate-200 text-slate-950 hover:bg-white disabled:opacity-45 rounded-sm cursor-pointer"
                  >
                    Join Room
                  </button>
                </form>
              </div>
            </>
          ) : (
            <>
              {/* Room Header & Shareable Code */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Room Code
                  </div>
                  <div className="flex items-center gap-2.5 mt-0.5">
                    <span className="font-display text-3xl font-bold tracking-[0.2em] text-amber-400 tabular-nums">
                      {room.code}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      aria-label="Copy room code"
                      className="px-2.5 py-1.5 text-xs text-slate-200 bg-white/10 hover:bg-white/20 rounded-sm flex items-center gap-1.5 cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Players
                  </div>
                  <div className="font-display text-xl font-bold text-white tabular-nums">
                    {room.players.length} / 6
                  </div>
                </div>
              </div>

              {/* Player Roster */}
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {room.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-sm bg-white/5 border border-white/10"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: p.vehicle.color }}
                      />
                      <span className="text-sm font-medium text-white">
                        {p.name}
                        {p.id === playerId && <span className="text-xs text-slate-400 ml-1.5">(You)</span>}
                      </span>
                      {p.isHost && (
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                          Host
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold uppercase tracking-wider ${
                        p.ready ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {p.ready ? 'Ready' : 'Waiting'}
                    </span>
                  </div>
                ))}
              </div>

              {/* Host Settings */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 pt-2 border-t border-white/10">
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">Laps</span>
                  <select
                    disabled={!isHost}
                    value={room.settings.laps}
                    onChange={(e) => onUpdateSettings({ laps: Number(e.target.value) })}
                    className="mt-1 w-full px-2.5 py-2 text-xs bg-black/45 border border-white/15 rounded-sm text-white disabled:opacity-60"
                  >
                    {[1, 2, 3, 5].map((l) => (
                      <option key={l} value={l}>
                        {l} {l === 1 ? 'Lap' : 'Laps'}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">Weather</span>
                  <select
                    disabled={!isHost}
                    value={room.settings.weather}
                    onChange={(e) => onUpdateSettings({ weather: e.target.value as WeatherType })}
                    className="mt-1 w-full px-2.5 py-2 text-xs bg-black/45 border border-white/15 rounded-sm text-white disabled:opacity-60"
                  >
                    <option value="clear">Clear</option>
                    <option value="overcast">Overcast</option>
                    <option value="rain">Rain</option>
                    <option value="fog">Fog</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">Time</span>
                  <select
                    disabled={!isHost}
                    value={room.settings.timePreset}
                    onChange={(e) => onUpdateSettings({ timePreset: e.target.value as TimePreset })}
                    className="mt-1 w-full px-2.5 py-2 text-xs bg-black/45 border border-white/15 rounded-sm text-white disabled:opacity-60"
                  >
                    <option value="dawn">Dawn</option>
                    <option value="midday">Midday</option>
                    <option value="sunset">Sunset</option>
                    <option value="night">Night</option>
                  </select>
                </label>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-300 hover:text-white bg-white/10 hover:bg-white/15 rounded-sm cursor-pointer"
                >
                  Leave Room
                </button>

                <div className="flex items-center gap-2.5">
                  {!isHost && myPlayer && (
                    <button
                      type="button"
                      onClick={() => onToggleReady(!myPlayer.ready)}
                      className={`font-display px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-sm cursor-pointer ${
                        myPlayer.ready
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-200 text-slate-950 hover:bg-white'
                      }`}
                    >
                      {myPlayer.ready ? 'Ready' : 'Mark Ready'}
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      onClick={onStartRace}
                      disabled={room.status === 'countdown'}
                      className="font-display px-6 py-2.5 text-xs font-bold uppercase tracking-wider bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 rounded-sm cursor-pointer"
                    >
                      {room.status === 'countdown'
                        ? `Starting in ${room.countdownRemaining}...`
                        : 'Start Race'}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
