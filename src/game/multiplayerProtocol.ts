import {
  LobbyPlayer,
  RemoteCarSnapshot,
  RoomSettings,
  RoomState,
  StandingEntry,
  VehicleConfig,
} from './types';

export type ClientToServerMessage =
  | { type: 'room:create'; name: string; vehicle: VehicleConfig; settings?: Partial<RoomSettings> }
  | { type: 'room:join'; code: string; name: string; vehicle: VehicleConfig }
  | { type: 'room:leave' }
  | { type: 'player:ready'; ready: boolean }
  | { type: 'player:update_vehicle'; vehicle: VehicleConfig }
  | { type: 'room:update_settings'; settings: Partial<RoomSettings> }
  | { type: 'race:start' }
  | { type: 'race:state'; snapshot: Omit<RemoteCarSnapshot, 'id' | 'timestamp'> }
  | { type: 'race:return_lobby' }
  | { type: 'ping' };

export type ServerToClientMessage =
  | { type: 'welcome'; playerId: string }
  | { type: 'room:state'; room: RoomState }
  | { type: 'room:left' }
  | { type: 'room:error'; message: string }
  | { type: 'race:countdown'; seconds: number }
  | { type: 'race:started'; startedAt: number; room: RoomState }
  | { type: 'race:snapshot'; players: RemoteCarSnapshot[]; standings: StandingEntry[] }
  | { type: 'pong' };

export function sanitizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function sanitizePlayerName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned.length > 0 ? cleaned : 'Driver';
}

export function upsertLobbyPlayer(players: LobbyPlayer[], next: LobbyPlayer): LobbyPlayer[] {
  const idx = players.findIndex((p) => p.id === next.id);
  if (idx === -1) return [...players, next];
  const copy = [...players];
  copy[idx] = next;
  return copy;
}

export function removeLobbyPlayer(players: LobbyPlayer[], id: string): LobbyPlayer[] {
  return players.filter((p) => p.id !== id);
}

export function computeStandingsFromSnapshots(
  players: LobbyPlayer[],
  snapshots: Map<string, RemoteCarSnapshot>
): StandingEntry[] {
  const entries: StandingEntry[] = players.map((p) => {
    const snap = snapshots.get(p.id);
    return {
      id: p.id,
      name: p.name,
      color: p.vehicle.color,
      isPlayer: false,
      position: 0,
      lap: snap?.lap ?? 1,
      totalProgress: snap?.totalProgress ?? 0,
      finished: snap?.finished ?? false,
      finishTimeMs: snap?.finishTimeMs ?? null,
      bestLapMs: snap?.bestLapMs ?? null,
      driftScore: snap?.driftScore ?? 0,
    };
  });

  entries.sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  return entries.map((e, i) => ({ ...e, position: i + 1 }));
}
