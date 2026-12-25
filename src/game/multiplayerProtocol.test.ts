import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStandingsFromSnapshots,
  removeLobbyPlayer,
  sanitizePlayerName,
  sanitizeRoomCode,
  upsertLobbyPlayer,
} from './multiplayerProtocol';
import { DEFAULT_VEHICLE_CONFIG, LobbyPlayer, RemoteCarSnapshot } from './types';

test('sanitizes room codes and player names', () => {
  assert.equal(sanitizeRoomCode('ab-12!c'), 'AB12C');
  assert.equal(sanitizePlayerName('   '), 'Driver');
  assert.equal(sanitizePlayerName('  Alex   Mercer  '), 'Alex Mercer');
});

test('upsertLobbyPlayer is idempotent and removeLobbyPlayer is safe on missing ids', () => {
  const p1: LobbyPlayer = {
    id: 'p1',
    name: 'Alex',
    isHost: true,
    ready: true,
    vehicle: DEFAULT_VEHICLE_CONFIG,
    connected: true,
  };
  let list = upsertLobbyPlayer([], p1);
  list = upsertLobbyPlayer(list, { ...p1, ready: false });
  assert.equal(list.length, 1);
  assert.equal(list[0].ready, false);

  list = removeLobbyPlayer(list, 'missing');
  assert.equal(list.length, 1);
  list = removeLobbyPlayer(list, 'p1');
  assert.equal(list.length, 0);
});

test('computeStandingsFromSnapshots ranks finished players ahead of active ones', () => {
  const players: LobbyPlayer[] = [
    { id: 'p1', name: 'One', isHost: true, ready: true, vehicle: DEFAULT_VEHICLE_CONFIG, connected: true },
    { id: 'p2', name: 'Two', isHost: false, ready: true, vehicle: DEFAULT_VEHICLE_CONFIG, connected: true },
  ];
  const snaps = new Map<string, RemoteCarSnapshot>();
  snaps.set('p1', {
    id: 'p1', x: 0, z: 0, vx: 0, vz: 0, heading: 0, steerAngle: 0, speed: 0,
    lap: 3, totalProgress: 4000, braking: false, isBoosting: false, isDrifting: false,
    finished: false, finishTimeMs: null, bestLapMs: null, driftScore: 0, timestamp: 1,
  });
  snaps.set('p2', {
    id: 'p2', x: 0, z: 0, vx: 0, vz: 0, heading: 0, steerAngle: 0, speed: 0,
    lap: 3, totalProgress: 4200, braking: false, isBoosting: false, isDrifting: false,
    finished: true, finishTimeMs: 61200, bestLapMs: 20100, driftScore: 450, timestamp: 1,
  });
  const standings = computeStandingsFromSnapshots(players, snaps);
  assert.equal(standings[0].id, 'p2');
  assert.equal(standings[0].position, 1);
  assert.equal(standings[1].id, 'p1');
  assert.equal(standings[1].position, 2);
});
