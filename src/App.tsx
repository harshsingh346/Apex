import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApexMetroEngine } from './game/engine';
import {
  ClientToServerMessage,
  ServerToClientMessage,
} from './game/multiplayerProtocol';
import { loadProgress, saveProgress } from './game/storage';
import { getCityTrack } from './game/track';
import {
  DEFAULT_VEHICLE_CONFIG,
  GameMode,
  GameScreen,
  HudSnapshot,
  NormalViewMode,
  RoomSettings,
  RoomState,
  SavedProgress,
  TimePreset,
  VehicleConfig,
  WeatherType,
} from './game/types';
import type { IblMode } from './game/ibl';
import type { ClearcoatMode } from './game/clearcoat';
import { detectDefaultTouchButtons } from './game/touchControls';
import { TitleScreen } from './components/TitleScreen';
import { GarageModal } from './components/GarageModal';
import { MultiplayerPanel } from './components/MultiplayerPanel';
import { RaceHud } from './components/RaceHud';
import { LeaveRaceModal, PauseModal, ResultsModal } from './components/StatusModal';
import { OfflineIndicator } from './components/OfflineIndicator';

const WEATHER_ORDER: WeatherType[] = ['clear', 'overcast', 'rain', 'fog'];

function mapScreenToBodyState(screen: GameScreen): string {
  if (screen === 'playing') return 'playing';
  if (screen === 'paused') return 'paused';
  if (screen === 'results') return 'gameover';
  return 'title';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexMetroEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const initialSave = useMemo<SavedProgress>(() => loadProgress(), []);
  const track = useMemo(() => getCityTrack(), []);

  const [save, setSave] = useState<SavedProgress>(initialSave);
  const [screen, setScreen] = useState<GameScreen>('title');
  const [selectedMode, setSelectedMode] = useState<GameMode>('circuit');
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [timePreset, setTimePreset] = useState<TimePreset>('sunset');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);
  const [normalIntensity, setNormalIntensity] = useState<number>(1.0);
  const [normalViewMode, setNormalViewMode] = useState<NormalViewMode>('lit');
  const [interiorEnabled, setInteriorEnabled] = useState<boolean>(true);
  const [interiorDepth, setInteriorDepth] = useState<number>(1.2);
  const [interiorOccupancy, setInteriorOccupancy] = useState<number>(0.56);
  const [contactShadowsEnabled, setContactShadowsEnabled] = useState<boolean>(true);
  const [contactShadowStrength, setContactShadowStrength] = useState<number>(1.0);
  const [iblMode, setIblMode] = useState<IblMode>('city');
  const [iblIntensity, setIblIntensity] = useState<number>(1.0);
  const [bloomEnabled, setBloomEnabled] = useState<boolean>(true);
  const [emissiveIntensity, setEmissiveIntensity] = useState<number>(1.0);
  const [bloomStrength, setBloomStrength] = useState<number>(1.0);
  const [bloomThreshold, setBloomThreshold] = useState<number>(1.22);
  const [bloomRadius, setBloomRadius] = useState<number>(0.3);
  const [planarEnabled, setPlanarEnabled] = useState<boolean>(true);
  const [planarIntensity, setPlanarIntensity] = useState<number>(1.0);
  const [gpuParticlesEnabled, setGpuParticlesEnabled] = useState<boolean>(true);
  const [gpuParticleDensity, setGpuParticleDensity] = useState<number>(1.0);
  const [motionBlurEnabled, setMotionBlurEnabled] = useState<boolean>(true);
  const [motionBlurStrength, setMotionBlurStrength] = useState<number>(1.0);
  const [clearcoatMode, setClearcoatMode] = useState<ClearcoatMode>('factory');
  const [clearcoatStrength, setClearcoatStrength] = useState<number>(1.0);
  const [clearcoatRoughness, setClearcoatRoughness] = useState<number>(0.04);
  const [volumetricEnabled, setVolumetricEnabled] = useState<boolean>(true);
  const [volumetricIntensity, setVolumetricIntensity] = useState<number>(1.0);
  const [touchButtonsEnabled, setTouchButtonsEnabled] = useState<boolean>(() => {
    if (typeof initialSave.touchButtons === 'boolean') return initialSave.touchButtons;
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    return detectDefaultTouchButtons(coarse, navigator.maxTouchPoints ?? 0, window.innerWidth);
  });
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  // Multiplayer client state
  const [wsConnected, setWsConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  const screenRef = useRef<GameScreen>(screen);
  const saveRef = useRef<SavedProgress>(save);
  const modeRef = useRef<GameMode>(selectedMode);
  const playerIdRef = useRef<string | null>(null);
  const confirmLeaveRef = useRef<boolean>(confirmLeaveOpen);
  confirmLeaveRef.current = confirmLeaveOpen;

  screenRef.current = screen;
  saveRef.current = save;
  modeRef.current = selectedMode;
  playerIdRef.current = playerId;

  useEffect(() => {
    document.body.dataset.state = mapScreenToBodyState(screen);
  }, [screen]);

  const persistSave = useCallback((next: SavedProgress) => {
    setSave(next);
    saveProgress(next);
    engineRef.current?.setSavedBestLapMs(next.bestLapMs);
  }, []);

  const sendWs = useCallback((msg: ClientToServerMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  // Initialize Three.js engine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new ApexMetroEngine(
      container,
      initialSave.vehicle,
      initialSave.bestLapMs,
      initialSave.muted,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onLocalRaceState: (snap) => {
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'race:state', snapshot: snap }));
          }
        },
        onRaceFinished: ({ mode, position, finishTimeMs, bestLapMs, driftScore }) => {
          const cur = saveRef.current;
          const nextBestLap =
            bestLapMs !== null && (cur.bestLapMs === null || bestLapMs < cur.bestLapMs)
              ? bestLapMs
              : cur.bestLapMs;
          const nextBestCircuit =
            mode === 'circuit' &&
            finishTimeMs !== null &&
            (cur.bestCircuitMs === null || finishTimeMs < cur.bestCircuitMs)
              ? finishTimeMs
              : cur.bestCircuitMs;
          const next: SavedProgress = {
            ...cur,
            bestLapMs: nextBestLap,
            bestCircuitMs: nextBestCircuit,
            bestDriftScore: Math.max(cur.bestDriftScore, driftScore),
            racesCompleted: cur.racesCompleted + 1,
            racesWon: cur.racesWon + (position === 1 && mode !== 'time_trial' ? 1 : 0),
          };
          persistSave(next);
          setScreen('results');
          engineRef.current?.setScreen('results');
        },
        onPauseRequest: () => {
          if (confirmLeaveRef.current) {
            setConfirmLeaveOpen(false);
            setScreen('playing');
            engineRef.current?.setScreen('playing');
            return;
          }
          if (screenRef.current === 'playing') {
            setScreen('paused');
            engineRef.current?.setScreen('paused');
          } else if (screenRef.current === 'paused') {
            setScreen('playing');
            engineRef.current?.setScreen('playing');
          }
        },
      }
    );

    engineRef.current = engine;

    // Handle ?autostart=1 for instant play / verification
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.setupSoloRace('circuit', false);
      engine.setScreen('playing');
      setScreen('playing');
      document.body.dataset.state = 'playing';
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialSave.bestLapMs, initialSave.muted, initialSave.vehicle, persistSave]);

  // WebSocket multiplayer connection with auto-reconnect
  useEffect(() => {
    if (screen !== 'multiplayer' && !room) return;

    let cancelled = false;
    const connect = () => {
      if (cancelled) return;
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
        return;
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!cancelled) {
          setWsConnected(true);
          setMpError(null);
        }
      };

      ws.onmessage = (ev) => {
        let msg: ServerToClientMessage;
        try {
          msg = JSON.parse(String(ev.data)) as ServerToClientMessage;
        } catch {
          return;
        }
        switch (msg.type) {
          case 'welcome':
            setPlayerId(msg.playerId);
            playerIdRef.current = msg.playerId;
            break;
          case 'room:state':
            setRoom(msg.room);
            setMpError(null);
            break;
          case 'room:left':
            setRoom(null);
            break;
          case 'room:error':
            setMpError(msg.message);
            break;
          case 'race:started': {
            setRoom(msg.room);
            setSelectedMode('multiplayer');
            setWeather(msg.room.settings.weather);
            setTimePreset(msg.room.settings.timePreset);
            setAutoCycle(msg.room.settings.autoCycle);
            const myId = playerIdRef.current ?? 'local';
            engineRef.current?.setupMultiplayerRace(
              myId,
              msg.room.players,
              msg.room.settings.laps,
              msg.room.settings.weather,
              msg.room.settings.timePreset,
              msg.room.settings.autoCycle
            );
            setScreen('playing');
            break;
          }
          case 'race:snapshot':
            engineRef.current?.applyRemoteSnapshots(msg.players);
            break;
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        wsRef.current = null;
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(connect, 2000);
      };

      ws.onerror = () => {
        if (!cancelled) {
          setMpError('Unable to reach multiplayer room server.');
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [screen, room]);

  // Global keyboard shortcuts for pause modal resume
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (screenRef.current === 'paused') {
          setScreen('playing');
          engineRef.current?.setScreen('playing');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleStartSolo = useCallback(
    (mode?: GameMode) => {
      const targetMode = mode ?? selectedMode;
      setConfirmLeaveOpen(false);
      setSelectedMode(targetMode);
      const engine = engineRef.current;
      if (engine) {
        engine.unlockAudio();
        engine.setupSoloRace(targetMode, targetMode !== 'free_roam');
        engine.setScreen('playing');
      }
      setScreen('playing');
      document.body.dataset.state = 'playing';
    },
    [selectedMode]
  );

  const handleChangeVehicle = useCallback(
    (next: VehicleConfig) => {
      const updated = { ...saveRef.current, vehicle: next };
      persistSave(updated);
      engineRef.current?.updatePlayerVehicle(next);
      if (room) {
        sendWs({ type: 'player:update_vehicle', vehicle: next });
      }
    },
    [persistSave, room, sendWs]
  );

  const handleChangeWeather = useCallback((w: WeatherType) => {
    setWeather(w);
    engineRef.current?.setWeather(w);
  }, []);

  const handleCycleWeather = useCallback(() => {
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(weather) + 1) % WEATHER_ORDER.length];
    handleChangeWeather(next);
  }, [weather, handleChangeWeather]);

  const handleSelectTimePreset = useCallback((p: TimePreset) => {
    setTimePreset(p);
    engineRef.current?.setTimePreset(p);
  }, []);

  const handleToggleAutoCycle = useCallback((enabled: boolean) => {
    setAutoCycle(enabled);
    engineRef.current?.setAutoCycle(enabled);
  }, []);

  const handleChangeNormalIntensity = useCallback((val: number) => {
    setNormalIntensity(val);
    engineRef.current?.setNormalIntensity(val);
  }, []);

  const handleChangeNormalViewMode = useCallback((mode: NormalViewMode) => {
    setNormalViewMode(mode);
    engineRef.current?.setNormalViewMode(mode);
  }, []);

  const handleToggleInteriorEnabled = useCallback((enabled: boolean) => {
    setInteriorEnabled(enabled);
    engineRef.current?.setInteriorEnabled(enabled);
  }, []);

  const handleChangeInteriorDepth = useCallback((depth: number) => {
    setInteriorDepth(depth);
    engineRef.current?.setInteriorDepth(depth);
  }, []);

  const handleChangeInteriorOccupancy = useCallback((occ: number) => {
    setInteriorOccupancy(occ);
    engineRef.current?.setInteriorOccupancy(occ);
  }, []);

  const handleToggleContactShadows = useCallback((enabled: boolean) => {
    setContactShadowsEnabled(enabled);
    engineRef.current?.setContactShadowsEnabled(enabled);
  }, []);

  const handleChangeContactShadowStrength = useCallback((strength: number) => {
    setContactShadowStrength(strength);
    engineRef.current?.setContactShadowStrength(strength);
  }, []);

  const handleChangeIblMode = useCallback((mode: IblMode) => {
    setIblMode(mode);
    engineRef.current?.setIblMode(mode);
  }, []);

  const handleChangeIblIntensity = useCallback((intensity: number) => {
    setIblIntensity(intensity);
    engineRef.current?.setIblIntensity(intensity);
  }, []);

  const handleToggleBloom = useCallback((enabled: boolean) => {
    setBloomEnabled(enabled);
    engineRef.current?.setBloomEnabled(enabled);
  }, []);

  const handleChangeEmissiveIntensity = useCallback((intensity: number) => {
    setEmissiveIntensity(intensity);
    engineRef.current?.setEmissiveIntensity(intensity);
  }, []);

  const handleChangeBloomStrength = useCallback((strength: number) => {
    setBloomStrength(strength);
    engineRef.current?.setBloomStrength(strength);
  }, []);

  const handleChangeBloomThreshold = useCallback((threshold: number) => {
    setBloomThreshold(threshold);
    engineRef.current?.setBloomThreshold(threshold);
  }, []);

  const handleChangeBloomRadius = useCallback((radius: number) => {
    setBloomRadius(radius);
    engineRef.current?.setBloomRadius(radius);
  }, []);

  const handleTogglePlanar = useCallback((enabled: boolean) => {
    setPlanarEnabled(enabled);
    engineRef.current?.setPlanarEnabled(enabled);
  }, []);

  const handleChangePlanarIntensity = useCallback((intensity: number) => {
    setPlanarIntensity(intensity);
    engineRef.current?.setPlanarIntensity(intensity);
  }, []);

  const handleToggleGpuParticles = useCallback((enabled: boolean) => {
    setGpuParticlesEnabled(enabled);
    engineRef.current?.setGpuParticlesEnabled(enabled);
  }, []);

  const handleChangeGpuParticleDensity = useCallback((density: number) => {
    setGpuParticleDensity(density);
    engineRef.current?.setGpuParticleDensity(density);
  }, []);

  const handleToggleMotionBlur = useCallback((enabled: boolean) => {
    setMotionBlurEnabled(enabled);
    engineRef.current?.setMotionBlurEnabled(enabled);
  }, []);

  const handleChangeMotionBlurStrength = useCallback((strength: number) => {
    setMotionBlurStrength(strength);
    engineRef.current?.setMotionBlurStrength(strength);
  }, []);

  const handleChangeClearcoatMode = useCallback((mode: ClearcoatMode) => {
    setClearcoatMode(mode);
    engineRef.current?.setClearcoatMode(mode);
  }, []);

  const handleChangeClearcoatStrength = useCallback((strength: number) => {
    setClearcoatStrength(strength);
    engineRef.current?.setClearcoatStrength(strength);
  }, []);

  const handleChangeClearcoatRoughness = useCallback((roughness: number) => {
    setClearcoatRoughness(roughness);
    engineRef.current?.setClearcoatRoughness(roughness);
  }, []);

  const handleToggleVolumetric = useCallback((enabled: boolean) => {
    setVolumetricEnabled(enabled);
    engineRef.current?.setVolumetricEnabled(enabled);
  }, []);

  const handleChangeVolumetricIntensity = useCallback((intensity: number) => {
    setVolumetricIntensity(intensity);
    engineRef.current?.setVolumetricIntensity(intensity);
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !saveRef.current.muted;
    persistSave({ ...saveRef.current, muted: nextMuted });
    engineRef.current?.setMuted(nextMuted);
  }, [persistSave]);

  const handleToggleTouchButtons = useCallback(
    (enabled: boolean) => {
      setTouchButtonsEnabled(enabled);
      persistSave({ ...saveRef.current, touchButtons: enabled });
    },
    [persistSave]
  );

  const handleTouchInput = useCallback((partial: Partial<import('./game/types').InputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleOpenGarage = useCallback(() => {
    engineRef.current?.setScreen('garage');
    setScreen('garage');
  }, []);

  const handleOpenMultiplayer = useCallback(() => {
    setMpError(null);
    engineRef.current?.setScreen('multiplayer');
    setScreen('multiplayer');
  }, []);

  const handleReturnTitle = useCallback(() => {
    setConfirmLeaveOpen(false);
    if (room) {
      sendWs({ type: 'room:leave' });
      setRoom(null);
    }
    engineRef.current?.setupSoloRace(selectedMode === 'multiplayer' ? 'circuit' : selectedMode, false);
    engineRef.current?.setScreen('title');
    setScreen('title');
  }, [room, selectedMode, sendWs]);

  const handleRequestLeaveRace = useCallback(() => {
    if (screenRef.current === 'playing') {
      engineRef.current?.setScreen('paused');
    }
    setConfirmLeaveOpen(true);
  }, []);

  const handleCancelLeaveRace = useCallback(() => {
    setConfirmLeaveOpen(false);
    if (screenRef.current === 'playing') {
      engineRef.current?.setScreen('playing');
    }
  }, []);

  const handlePlayAgain = useCallback(() => {
    if (selectedMode === 'multiplayer' && room) {
      sendWs({ type: 'race:return_lobby' });
      engineRef.current?.setScreen('multiplayer');
      setScreen('multiplayer');
      return;
    }
    handleStartSolo(selectedMode);
  }, [handleStartSolo, room, selectedMode, sendWs]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090d14]">
      {/* Isolated WebGL canvas mount — never re-mounted on React HUD updates */}
      <div ref={mountRef} className="fixed inset-0 z-0" />

      {screen === 'title' && (
        <TitleScreen
          selectedMode={selectedMode === 'multiplayer' ? 'circuit' : selectedMode}
          onSelectMode={(m) => setSelectedMode(m)}
          onStartRace={() => handleStartSolo(selectedMode === 'multiplayer' ? 'circuit' : selectedMode)}
          onOpenGarage={handleOpenGarage}
          onOpenMultiplayer={handleOpenMultiplayer}
          weather={weather}
          onSelectWeather={handleChangeWeather}
          timePreset={timePreset}
          onSelectTimePreset={handleSelectTimePreset}
          touchButtonsEnabled={touchButtonsEnabled}
          onToggleTouchButtons={handleToggleTouchButtons}
          bestLapMs={save.bestLapMs}
        />
      )}

      {screen === 'garage' && (
        <GarageModal
          vehicle={save.vehicle ?? DEFAULT_VEHICLE_CONFIG}
          onChangeVehicle={handleChangeVehicle}
          weather={weather}
          onChangeWeather={handleChangeWeather}
          timeOfDay={hud?.timeOfDay ?? 18.6}
          onChangeTimeOfDay={(h) => engineRef.current?.setTimeOfDay(h)}
          onSelectTimePreset={handleSelectTimePreset}
          autoCycle={autoCycle}
          onToggleAutoCycle={handleToggleAutoCycle}
          normalIntensity={normalIntensity}
          onChangeNormalIntensity={handleChangeNormalIntensity}
          normalViewMode={normalViewMode}
          onChangeNormalViewMode={handleChangeNormalViewMode}
          interiorEnabled={interiorEnabled}
          onToggleInteriorEnabled={handleToggleInteriorEnabled}
          interiorDepth={interiorDepth}
          onChangeInteriorDepth={handleChangeInteriorDepth}
          interiorOccupancy={interiorOccupancy}
          onChangeInteriorOccupancy={handleChangeInteriorOccupancy}
          contactShadowsEnabled={contactShadowsEnabled}
          onToggleContactShadows={handleToggleContactShadows}
          contactShadowStrength={contactShadowStrength}
          onChangeContactShadowStrength={handleChangeContactShadowStrength}
          iblMode={iblMode}
          onChangeIblMode={handleChangeIblMode}
          iblIntensity={iblIntensity}
          onChangeIblIntensity={handleChangeIblIntensity}
          bloomEnabled={bloomEnabled}
          onToggleBloom={handleToggleBloom}
          emissiveIntensity={emissiveIntensity}
          onChangeEmissiveIntensity={handleChangeEmissiveIntensity}
          bloomStrength={bloomStrength}
          onChangeBloomStrength={handleChangeBloomStrength}
          bloomThreshold={bloomThreshold}
          onChangeBloomThreshold={handleChangeBloomThreshold}
          bloomRadius={bloomRadius}
          onChangeBloomRadius={handleChangeBloomRadius}
          planarEnabled={planarEnabled}
          onTogglePlanar={handleTogglePlanar}
          planarIntensity={planarIntensity}
          onChangePlanarIntensity={handleChangePlanarIntensity}
          gpuParticlesEnabled={gpuParticlesEnabled}
          onToggleGpuParticles={handleToggleGpuParticles}
          gpuParticleDensity={gpuParticleDensity}
          onChangeGpuParticleDensity={handleChangeGpuParticleDensity}
          motionBlurEnabled={motionBlurEnabled}
          onToggleMotionBlur={handleToggleMotionBlur}
          motionBlurStrength={motionBlurStrength}
          onChangeMotionBlurStrength={handleChangeMotionBlurStrength}
          clearcoatMode={clearcoatMode}
          onChangeClearcoatMode={handleChangeClearcoatMode}
          clearcoatStrength={clearcoatStrength}
          onChangeClearcoatStrength={handleChangeClearcoatStrength}
          clearcoatRoughness={clearcoatRoughness}
          onChangeClearcoatRoughness={handleChangeClearcoatRoughness}
          volumetricEnabled={volumetricEnabled}
          onToggleVolumetric={handleToggleVolumetric}
          volumetricIntensity={volumetricIntensity}
          onChangeVolumetricIntensity={handleChangeVolumetricIntensity}
          onBack={() => {
            setNormalViewMode('lit');
            engineRef.current?.setNormalViewMode('lit');
            engineRef.current?.setScreen('title');
            setScreen('title');
          }}
          onRaceNow={() => {
            setNormalViewMode('lit');
            engineRef.current?.setNormalViewMode('lit');
            handleStartSolo(selectedMode === 'multiplayer' ? 'circuit' : selectedMode);
          }}
        />
      )}

      {screen === 'multiplayer' && (
        <MultiplayerPanel
          connected={wsConnected}
          playerId={playerId}
          playerName={save.vehicle.name}
          onChangeName={(name) => handleChangeVehicle({ ...save.vehicle, name })}
          room={room}
          error={mpError}
          onCreateRoom={(settings: Partial<RoomSettings>) =>
            sendWs({
              type: 'room:create',
              name: save.vehicle.name,
              vehicle: save.vehicle,
              settings: { weather, timePreset, autoCycle, ...settings },
            })
          }
          onJoinRoom={(code) =>
            sendWs({
              type: 'room:join',
              code,
              name: save.vehicle.name,
              vehicle: save.vehicle,
            })
          }
          onLeaveRoom={() => sendWs({ type: 'room:leave' })}
          onToggleReady={(ready) => sendWs({ type: 'player:ready', ready })}
          onUpdateSettings={(settings) => sendWs({ type: 'room:update_settings', settings })}
          onStartRace={() => sendWs({ type: 'race:start' })}
          onBack={() => {
            engineRef.current?.setScreen('title');
            setScreen('title');
          }}
        />
      )}

      {(screen === 'playing' || screen === 'paused') && hud && (
        <RaceHud
          hud={hud}
          track={track}
          touchButtonsEnabled={touchButtonsEnabled}
          onToggleTouchButtons={handleToggleTouchButtons}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onRespawn={() => engineRef.current?.respawnPlayer()}
          onToggleMute={handleToggleMute}
          onPause={() => {
            if (screen === 'playing') {
              setScreen('paused');
              engineRef.current?.setScreen('paused');
            }
          }}
          onLeaveRace={handleRequestLeaveRace}
          onCycleWeather={handleCycleWeather}
          onTouchInput={handleTouchInput}
        />
      )}

      {screen === 'paused' && hud && !confirmLeaveOpen && (
        <PauseModal
          hud={hud}
          touchButtonsEnabled={touchButtonsEnabled}
          onToggleTouchButtons={handleToggleTouchButtons}
          onResume={() => {
            setScreen('playing');
            engineRef.current?.setScreen('playing');
          }}
          onRestart={() => handleStartSolo(selectedMode)}
          onGarage={handleOpenGarage}
          onTitle={handleReturnTitle}
        />
      )}

      {confirmLeaveOpen && (
        <LeaveRaceModal
          isMultiplayer={selectedMode === 'multiplayer'}
          onCancel={handleCancelLeaveRace}
          onConfirmLeave={handleReturnTitle}
        />
      )}

      {screen === 'results' && hud && (
        <ResultsModal
          hud={hud}
          isMultiplayer={selectedMode === 'multiplayer'}
          onPlayAgain={handlePlayAgain}
          onGarage={handleOpenGarage}
          onTitle={handleReturnTitle}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
