import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Gamepad2,
  LogOut,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { HudSnapshot, InputState, WeatherType } from '../game/types';
import { TrackData } from '../game/track';
import { formatTimeMs } from '../game/storage';
import {
  clearTouchPointers,
  releaseTouchPointer,
  setTouchPointer,
  type TouchButtonKey,
  type TouchPointerState,
} from '../game/touchControls';

interface RaceHudProps {
  hud: HudSnapshot;
  track: TrackData;
  touchButtonsEnabled: boolean;
  onToggleTouchButtons: (enabled: boolean) => void;
  onCycleCamera: () => void;
  onRespawn: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onLeaveRace: () => void;
  onCycleWeather: () => void;
  onTouchInput: (partial: Partial<InputState>) => void;
}

const WEATHER_LABEL: Record<WeatherType, string> = {
  clear: 'Clear',
  overcast: 'Overcast',
  rain: 'Rain',
  fog: 'Fog',
};

export function RaceHud({
  hud,
  track,
  touchButtonsEnabled,
  onToggleTouchButtons,
  onCycleCamera,
  onRespawn,
  onToggleMute,
  onPause,
  onLeaveRace,
  onCycleWeather,
  onTouchInput,
}: RaceHudProps) {
  const pointersRef = useRef<TouchPointerState>(new Map());
  const onTouchInputRef = useRef(onTouchInput);
  onTouchInputRef.current = onTouchInput;
  const [pressedKeys, setPressedKeys] = useState<Set<TouchButtonKey>>(() => new Set());

  const syncPointers = useCallback((nextState: InputState) => {
    onTouchInputRef.current(nextState);
    setPressedKeys((prev) => {
      const nextValues = new Set(pointersRef.current.values());
      if (prev.size === nextValues.size) {
        let same = true;
        for (const k of nextValues) {
          if (!prev.has(k)) {
            same = false;
            break;
          }
        }
        if (same) return prev;
      }
      return nextValues;
    });
  }, []);

  const handlePress = useCallback(
    (key: TouchButtonKey) => (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const next = setTouchPointer(pointersRef.current, e.pointerId, key);
      syncPointers(next);
    },
    [syncPointers]
  );

  const handleRelease = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (!pointersRef.current.has(e.pointerId)) return;
      const next = releaseTouchPointer(pointersRef.current, e.pointerId);
      syncPointers(next);
    },
    [syncPointers]
  );

  // Release any pointer lifted outside its button, and clear on blur / visibility / hide / unmount ONLY
  useEffect(() => {
    const onGlobalRelease = (e: PointerEvent) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      const next = releaseTouchPointer(pointersRef.current, e.pointerId);
      syncPointers(next);
    };
    const clearAll = () => {
      if (pointersRef.current.size === 0) return;
      syncPointers(clearTouchPointers(pointersRef.current));
    };
    if (!touchButtonsEnabled) {
      clearAll();
    }
    window.addEventListener('pointerup', onGlobalRelease, true);
    window.addEventListener('pointercancel', onGlobalRelease, true);
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', clearAll);
    return () => {
      window.removeEventListener('pointerup', onGlobalRelease, true);
      window.removeEventListener('pointercancel', onGlobalRelease, true);
      window.removeEventListener('blur', clearAll);
      document.removeEventListener('visibilitychange', clearAll);
    };
  }, [touchButtonsEnabled, syncPointers]);

  // Clear stuck inputs only when RaceHud truly unmounts
  useEffect(() => {
    return () => {
      if (pointersRef.current.size > 0) {
        onTouchInputRef.current(clearTouchPointers(pointersRef.current));
      }
    };
  }, []);

  const mapGeom = useMemo(() => {
    const pad = 26;
    const minX = track.bounds.minX - pad;
    const maxX = track.bounds.maxX + pad;
    const minZ = track.bounds.minZ - pad;
    const maxZ = track.bounds.maxZ + pad;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;
    const size = 128;
    const scale = (size - 16) / Math.max(spanX, spanZ);
    const offX = (size - spanX * scale) * 0.5;
    const offZ = (size - spanZ * scale) * 0.5;

    const toSvg = (x: number, z: number) => ({
      sx: offX + (x - minX) * scale,
      sy: offZ + (maxZ - z) * scale,
    });

    const pts: string[] = [];
    for (let i = 0; i < track.samples.length; i += 3) {
      const s = track.samples[i];
      const { sx, sy } = toSvg(s.x, s.z);
      pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    const start = toSvg(track.samples[0].x, track.samples[0].z);
    return { size, polyline: pts.join(' '), toSvg, start };
  }, [track]);

  const rpmPct = Math.max(0, Math.min(100, Math.round(hud.rpm * 100)));
  const nitroPct = Math.max(0, Math.min(100, hud.nitro));

  const renderMinimap = (className: string, pxSize: number) => (
    <div
      className={`p-1 sm:p-1.5 rounded-sm shrink-0 ${className}`}
      style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
    >
      <svg
        width={pxSize}
        height={pxSize}
        viewBox={`0 0 ${mapGeom.size} ${mapGeom.size}`}
        role="img"
        aria-label="Track minimap"
      >
        <polygon
          points={mapGeom.polyline}
          fill="none"
          stroke="rgba(148,163,184,0.45)"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <circle cx={mapGeom.start.sx} cy={mapGeom.start.sy} r="3" fill="#f8fafc" />
        {hud.minimapDots.map((dot) => {
          const { sx, sy } = mapGeom.toSvg(dot.x, dot.z);
          return (
            <circle
              key={dot.id}
              cx={sx}
              cy={sy}
              r={dot.isPlayer ? 4.8 : 3.2}
              fill={dot.isPlayer ? '#f59e0b' : dot.color}
              stroke="#090d14"
              strokeWidth="1.2"
            />
          );
        })}
      </svg>
    </div>
  );

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-pad-hud sm:p-4 md:p-5 overflow-hidden select-none">
      {/* Top Row: Left Position/Lap/Timer — Right Controls Switch + Weather & Utility Buttons */}
      <div className="flex items-start justify-between gap-2 sm:gap-4 w-full">
        {/* Top-Left Cluster */}
        <div
          className="px-2.5 sm:px-4 py-1.5 sm:py-2.5 rounded-sm flex items-center gap-2.5 sm:gap-5 shrink-0"
          style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
        >
          {hud.mode !== 'free_roam' && (
            <>
              <div>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Pos
                </div>
                <div className="font-display text-base sm:text-2xl font-bold leading-none text-white tabular-nums">
                  {hud.position}
                  <span className="text-[11px] sm:text-sm text-slate-400 font-medium">/{hud.totalRacers}</span>
                </div>
              </div>
              <div className="w-px h-6 sm:h-7 bg-white/15" aria-hidden="true" />
              <div>
                <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Lap
                </div>
                <div className="font-display text-base sm:text-2xl font-bold leading-none text-white tabular-nums">
                  {hud.lap}
                  <span className="text-[11px] sm:text-sm text-slate-400 font-medium">/{hud.totalLaps}</span>
                </div>
              </div>
              <div className="w-px h-6 sm:h-7 bg-white/15" aria-hidden="true" />
            </>
          )}

          <div>
            <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {hud.mode === 'free_roam' ? 'Drift' : 'Time'}
            </div>
            <div className="font-display text-sm sm:text-xl font-bold leading-none text-amber-400 tabular-nums mt-0.5">
              {hud.mode === 'free_roam'
                ? (hud.driftTotal + hud.driftCurrent).toLocaleString()
                : formatTimeMs(hud.raceTimeMs)}
            </div>
          </div>

          {hud.bestLapMs !== null && hud.mode !== 'free_roam' && (
            <div className="hidden lg:block">
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                Best Lap
              </div>
              <div className="font-display text-sm font-semibold leading-none text-slate-200 tabular-nums mt-1">
                {formatTimeMs(hud.bestLapMs)}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Utility Controls */}
        <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleWeather();
            }}
            aria-label={`Cycle weather, currently ${WEATHER_LABEL[hud.weather]}`}
            className="hidden lg:flex items-center gap-2 px-3 h-9 text-xs font-medium text-slate-200 hover:text-white rounded-sm cursor-pointer tabular-nums"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
          >
            <span>{hud.timeLabel}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>{WEATHER_LABEL[hud.weather]}</span>
          </button>

          {/* Instant on-screen driving buttons switch */}
          <button
            type="button"
            role="switch"
            aria-checked={touchButtonsEnabled}
            data-testid="hud-toggle-buttons"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleTouchButtons(!touchButtonsEnabled);
            }}
            aria-label={touchButtonsEnabled ? 'Hide on-screen buttons' : 'Show on-screen buttons'}
            title={touchButtonsEnabled ? 'Switch to Keyboard' : 'Switch to Buttons'}
            className={`h-9 px-2 sm:px-2.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider rounded-sm cursor-pointer transition-colors ${
              touchButtonsEnabled ? 'text-amber-300' : 'text-slate-200 hover:text-white'
            }`}
            style={{
              backgroundColor: touchButtonsEnabled ? 'rgba(16, 20, 28, 0.94)' : 'rgba(10, 14, 22, 0.86)',
              border: touchButtonsEnabled
                ? '1px solid rgba(245, 158, 11, 0.85)'
                : '1px solid rgba(148, 163, 184, 0.24)',
            }}
          >
            <Gamepad2 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{touchButtonsEnabled ? 'Buttons' : 'Keys'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            aria-label={`Switch camera (${hud.cameraMode})`}
            title="Camera [C]"
            className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white rounded-sm cursor-pointer"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRespawn();
            }}
            aria-label="Reset vehicle on track"
            title="Reset [R]"
            className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white rounded-sm cursor-pointer"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            title="Mute [M]"
            className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white rounded-sm cursor-pointer"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause race"
            title="Pause [P]"
            className="w-9 h-9 flex items-center justify-center text-slate-200 hover:text-white rounded-sm cursor-pointer"
            style={{ backgroundColor: 'rgba(10, 14, 22, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}
          >
            <Pause className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="hud-leave-race-button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onLeaveRace();
            }}
            aria-label="Leave race"
            title="Leave Race"
            className="hidden sm:flex items-center justify-center gap-1.5 h-9 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-red-300 hover:text-red-200 rounded-sm cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(24, 12, 16, 0.86)', border: '1px solid rgba(248, 113, 113, 0.4)' }}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline">Leave</span>
          </button>
        </div>
      </div>

      {/* Center Transient Callouts */}
      <div className="my-auto flex flex-col items-center justify-center gap-2 pointer-events-none">
        {hud.countdownLabel && (
          <div
            data-testid="countdown-label"
            className={`font-display text-6xl sm:text-7xl md:text-8xl font-bold tracking-wider hud-stroke-num ${
              hud.countdown === 0 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {hud.countdownLabel}
          </div>
        )}

        {hud.wrongWay && hud.countdown < 0 && (
          <div
            role="status"
            className="font-display px-4 py-1.5 text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-white rounded-sm"
            style={{ backgroundColor: 'rgba(185, 28, 28, 0.9)' }}
          >
            Wrong Way
          </div>
        )}

        {hud.lapBanner && (
          <div className="font-display text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-[0.18em] text-amber-300 hud-stroke-num">
            {hud.lapBanner}
          </div>
        )}

        {hud.isDrifting && hud.driftCurrent > 40 && (
          <div className="font-display text-center hud-stroke-num">
            <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              Drift ×{hud.driftCombo}
            </div>
            <div className="text-xl sm:text-2xl font-bold text-white tabular-nums">
              +{hud.driftCurrent.toLocaleString()}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Area: Responsive telemetry + optional ergonomic on-screen driving buttons */}
      <div className="flex flex-col gap-2.5 w-full">
        {/* Telemetry row (minimap + speedometer) when touch buttons are OFF or on tall portrait screens */}
        {!touchButtonsEnabled ? (
          <div className="flex items-end justify-between gap-3 w-full">
            {renderMinimap('block sm:hidden', 72)}
            {renderMinimap('hidden sm:block', 120)}

            <div
              className="px-3.5 sm:px-4 py-2 sm:py-3 rounded-sm min-w-[144px] sm:min-w-[210px]"
              style={{ backgroundColor: 'rgba(10, 14, 22, 0.84)', border: '1px solid rgba(148, 163, 184, 0.24)' }}
            >
              <div className="flex items-end justify-between gap-3 sm:gap-4">
                <div>
                  <div
                    data-testid="hud-speed"
                    className="font-display text-3xl sm:text-5xl font-bold leading-none text-white tabular-nums"
                  >
                    {hud.speedKmh}
                  </div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 mt-1">
                    KM/H
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Gear
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold leading-none text-amber-400 tabular-nums">
                    {hud.gear === -1 ? 'R' : hud.gear}
                  </div>
                </div>
              </div>

              <div className="mt-2 h-1.5 w-full bg-white/10 rounded-xs overflow-hidden">
                <div
                  className="h-full transition-all duration-75"
                  style={{
                    width: `${rpmPct}%`,
                    backgroundColor: rpmPct > 86 ? '#ef4444' : rpmPct > 68 ? '#f59e0b' : '#f8fafc',
                  }}
                />
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400 shrink-0">
                  NOS
                </span>
                <div className="h-1.5 flex-1 bg-white/10 rounded-xs overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${nitroPct}%`,
                      backgroundColor: hud.isBoosting ? '#67e8f9' : '#06b6d4',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Compact row above pedals on portrait phones AND desktop/tablet so the car stays clear */}
            <div className="flex [@media(max-height:500px)]:hidden items-end justify-between gap-2 w-full">
              {renderMinimap('block sm:hidden', 68)}
              {renderMinimap('hidden sm:block', 108)}

              <div
                className="px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-sm min-w-[132px] sm:min-w-[180px]"
                style={{ backgroundColor: 'rgba(10, 14, 22, 0.86)', border: '1px solid rgba(148, 163, 184, 0.24)' }}
              >
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div
                      data-testid="hud-speed"
                      className="font-display text-2xl sm:text-4xl font-bold leading-none text-white tabular-nums"
                    >
                      {hud.speedKmh}
                    </div>
                    <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 mt-0.5">
                      KM/H
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                      Gear
                    </div>
                    <div className="font-display text-xl sm:text-2xl font-bold leading-none text-amber-400 tabular-nums">
                      {hud.gear === -1 ? 'R' : hud.gear}
                    </div>
                  </div>
                </div>
                <div className="mt-1.5 h-1 sm:h-1.5 w-full bg-white/10 rounded-xs overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${rpmPct}%`,
                      backgroundColor: rpmPct > 86 ? '#ef4444' : rpmPct > 68 ? '#f59e0b' : '#f8fafc',
                    }}
                  />
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="text-[9px] font-semibold uppercase text-cyan-400 shrink-0">NOS</span>
                  <div className="h-1 sm:h-1.5 flex-1 bg-white/10 rounded-xs overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${nitroPct}%`,
                        backgroundColor: hud.isBoosting ? '#67e8f9' : '#06b6d4',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Active Touch Controls Bar — works on portrait phones, landscape phones, tablets, and desktop */}
            <div
              data-testid="touch-controls-bar"
              onContextMenu={(e) => e.preventDefault()}
              className="flex items-end justify-between gap-2 sm:gap-4 w-full pointer-events-auto touch-none"
            >
              {/* Left Thumb Zone: Steering Pads */}
              <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                <button
                  type="button"
                  aria-label="Steer left"
                  onPointerDown={handlePress('left')}
                  onPointerUp={handleRelease}
                  onPointerCancel={handleRelease}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`w-[68px] sm:w-[76px] h-[64px] sm:h-[72px] rounded-sm flex items-center justify-center touch-none select-none cursor-pointer transition-colors ${
                    pressedKeys.has('left') ? 'bg-amber-500/90 text-slate-950' : 'text-white'
                  }`}
                  style={{
                    backgroundColor: pressedKeys.has('left') ? undefined : 'rgba(10, 14, 22, 0.8)',
                    border: pressedKeys.has('left')
                      ? '1px solid #fbbf24'
                      : '1px solid rgba(148, 163, 184, 0.36)',
                  }}
                >
                  <ChevronLeft className="w-8 h-8" strokeWidth={2.5} />
                </button>

                <button
                  type="button"
                  aria-label="Steer right"
                  onPointerDown={handlePress('right')}
                  onPointerUp={handleRelease}
                  onPointerCancel={handleRelease}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`w-[68px] sm:w-[76px] h-[64px] sm:h-[72px] rounded-sm flex items-center justify-center touch-none select-none cursor-pointer transition-colors ${
                    pressedKeys.has('right') ? 'bg-amber-500/90 text-slate-950' : 'text-white'
                  }`}
                  style={{
                    backgroundColor: pressedKeys.has('right') ? undefined : 'rgba(10, 14, 22, 0.8)',
                    border: pressedKeys.has('right')
                      ? '1px solid #fbbf24'
                      : '1px solid rgba(148, 163, 184, 0.36)',
                  }}
                >
                  <ChevronRight className="w-8 h-8" strokeWidth={2.5} />
                </button>
              </div>

              {/* Center compact telemetry for short landscape phones only */}
              <div className="hidden [@media(max-height:500px)]:flex items-end gap-2.5 pointer-events-none">
                <div
                  className="px-3 py-1.5 rounded-sm min-w-[140px]"
                  style={{ backgroundColor: 'rgba(10, 14, 22, 0.86)', border: '1px solid rgba(148, 163, 184, 0.24)' }}
                >
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <div
                        data-testid="hud-speed-wide"
                        className="font-display text-2xl font-bold leading-none text-white tabular-nums"
                      >
                        {hud.speedKmh}
                      </div>
                      <div className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-400 mt-0.5">
                        KM/H
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                        Gear
                      </div>
                      <div className="font-display text-xl font-bold leading-none text-amber-400 tabular-nums">
                        {hud.gear === -1 ? 'R' : hud.gear}
                      </div>
                    </div>
                  </div>
                  <div className="mt-1 h-1 w-full bg-white/10 rounded-xs overflow-hidden">
                    <div
                      className="h-full transition-all duration-75"
                      style={{
                        width: `${rpmPct}%`,
                        backgroundColor: rpmPct > 86 ? '#ef4444' : rpmPct > 68 ? '#f59e0b' : '#f8fafc',
                      }}
                    />
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="text-[9px] font-semibold uppercase text-cyan-400 shrink-0">NOS</span>
                    <div className="h-1 flex-1 bg-white/10 rounded-xs overflow-hidden">
                      <div
                        className="h-full transition-all duration-75"
                        style={{
                          width: `${nitroPct}%`,
                          backgroundColor: hud.isBoosting ? '#67e8f9' : '#06b6d4',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Thumb Zone: Secondary cluster (HB/NOS/BRK) + Primary GAS Pedal */}
              <div className="flex items-end gap-1.5 sm:gap-2 shrink-0">
                <div className="flex flex-col gap-1.5">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      aria-label="Handbrake"
                      onPointerDown={handlePress('handbrake')}
                      onPointerUp={handleRelease}
                      onPointerCancel={handleRelease}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`w-[54px] sm:w-[62px] h-[38px] sm:h-[42px] rounded-sm font-display text-[11px] font-bold uppercase tracking-wider touch-none select-none cursor-pointer transition-colors ${
                        pressedKeys.has('handbrake') ? 'bg-slate-200 text-slate-950' : 'text-slate-200'
                      }`}
                      style={{
                        backgroundColor: pressedKeys.has('handbrake') ? undefined : 'rgba(10, 14, 22, 0.82)',
                        border: '1px solid rgba(148, 163, 184, 0.36)',
                      }}
                    >
                      HB
                    </button>

                    <button
                      type="button"
                      aria-label="Boost"
                      onPointerDown={handlePress('boost')}
                      onPointerUp={handleRelease}
                      onPointerCancel={handleRelease}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`w-[54px] sm:w-[62px] h-[38px] sm:h-[42px] rounded-sm font-display text-[11px] font-bold uppercase tracking-wider touch-none select-none cursor-pointer transition-colors ${
                        pressedKeys.has('boost') ? 'bg-cyan-400 text-slate-950' : 'text-cyan-300'
                      }`}
                      style={{
                        backgroundColor: pressedKeys.has('boost') ? undefined : 'rgba(10, 14, 22, 0.82)',
                        border: '1px solid rgba(34, 211, 238, 0.45)',
                      }}
                    >
                      NOS
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-label="Brake"
                    onPointerDown={handlePress('brake')}
                    onPointerUp={handleRelease}
                    onPointerCancel={handleRelease}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`w-full h-[46px] sm:h-[52px] rounded-sm font-display text-xs font-bold uppercase tracking-wider touch-none select-none cursor-pointer transition-colors ${
                      pressedKeys.has('brake') ? 'bg-red-500 text-white' : 'text-red-300'
                    }`}
                    style={{
                      backgroundColor: pressedKeys.has('brake') ? undefined : 'rgba(10, 14, 22, 0.84)',
                      border: '1px solid rgba(248, 113, 113, 0.45)',
                    }}
                  >
                    BRK
                  </button>
                </div>

                <button
                  type="button"
                  aria-label="Accelerate"
                  onPointerDown={handlePress('gas')}
                  onPointerUp={handleRelease}
                  onPointerCancel={handleRelease}
                  onContextMenu={(e) => e.preventDefault()}
                  className={`w-[68px] sm:w-[76px] h-[90px] sm:h-[100px] rounded-sm font-display text-sm font-bold uppercase tracking-wider touch-none select-none cursor-pointer transition-colors ${
                    pressedKeys.has('gas')
                      ? 'bg-amber-300 text-slate-950'
                      : 'bg-amber-500 text-slate-950'
                  }`}
                  style={{ border: '1px solid rgba(251, 191, 36, 0.8)' }}
                >
                  GAS
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
