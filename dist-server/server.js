// server.ts
import express from "express";
import http from "http";
import path from "path";
import crypto from "crypto";
import fs from "fs";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";

// src/game/multiplayerProtocol.ts
function sanitizeRoomCode(raw) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}
function sanitizePlayerName(raw) {
  const cleaned = raw.trim().replace(/\s+/g, " ").slice(0, 18);
  return cleaned.length > 0 ? cleaned : "Driver";
}
function upsertLobbyPlayer(players, next) {
  const idx = players.findIndex((p) => p.id === next.id);
  if (idx === -1) return [...players, next];
  const copy = [...players];
  copy[idx] = next;
  return copy;
}
function removeLobbyPlayer(players, id) {
  return players.filter((p) => p.id !== id);
}
function computeStandingsFromSnapshots(players, snapshots) {
  const entries = players.map((p) => {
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
      driftScore: snap?.driftScore ?? 0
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

// src/game/types.ts
var DEFAULT_VEHICLE_CONFIG = {
  name: "Driver",
  body: "gt_coupe",
  color: "#dc2626",
  finish: "metallic",
  stripeColor: "#f8fafc",
  hasStripe: true,
  wheelStyle: "five_spoke",
  wheelColor: "#1e293b",
  caliperColor: "#f59e0b",
  spoiler: "gt_wing",
  underglow: "#f59e0b",
  underglowEnabled: false,
  tuning: {
    engine: 60,
    tires: 60,
    aero: 55,
    brakes: 65
  }
};

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT || 3e3);
var isProd = process.env.NODE_ENV === "production";
var rooms = /* @__PURE__ */ new Map();
var clientRoom = /* @__PURE__ */ new Map();
var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var MAX_PLAYERS = 6;
function generateRoomCode() {
  for (let attempt = 0; attempt < 30; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString("hex").toUpperCase();
}
function sanitizeVehicle(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const validBodies = ["gt_coupe", "apex_hyper", "street_sedan", "rally_hatch"];
  const validFinishes = ["gloss", "metallic", "matte", "pearl"];
  const validWheels = ["five_spoke", "turbine", "mesh"];
  const validSpoilers = ["none", "lip", "gt_wing", "swan_neck"];
  const clamp100 = (n, def) => typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : def;
  const safeHex = (s, def) => typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s) ? s : def;
  return {
    name: sanitizePlayerName(typeof src.name === "string" ? src.name : "Driver"),
    body: validBodies.includes(src.body) ? src.body : DEFAULT_VEHICLE_CONFIG.body,
    color: safeHex(src.color, DEFAULT_VEHICLE_CONFIG.color),
    finish: validFinishes.includes(src.finish) ? src.finish : DEFAULT_VEHICLE_CONFIG.finish,
    stripeColor: safeHex(src.stripeColor, DEFAULT_VEHICLE_CONFIG.stripeColor),
    hasStripe: typeof src.hasStripe === "boolean" ? src.hasStripe : DEFAULT_VEHICLE_CONFIG.hasStripe,
    wheelStyle: validWheels.includes(src.wheelStyle) ? src.wheelStyle : DEFAULT_VEHICLE_CONFIG.wheelStyle,
    wheelColor: safeHex(src.wheelColor, DEFAULT_VEHICLE_CONFIG.wheelColor),
    caliperColor: safeHex(src.caliperColor, DEFAULT_VEHICLE_CONFIG.caliperColor),
    spoiler: validSpoilers.includes(src.spoiler) ? src.spoiler : DEFAULT_VEHICLE_CONFIG.spoiler,
    underglow: safeHex(src.underglow, DEFAULT_VEHICLE_CONFIG.underglow),
    underglowEnabled: typeof src.underglowEnabled === "boolean" ? src.underglowEnabled : false,
    tuning: {
      engine: clamp100(src.tuning?.engine, 60),
      tires: clamp100(src.tuning?.tires, 60),
      aero: clamp100(src.tuning?.aero, 55),
      brakes: clamp100(src.tuning?.brakes, 65)
    }
  };
}
function sanitizeSettings(raw, base) {
  const cur = base ?? {
    laps: 3,
    weather: "clear",
    timePreset: "sunset",
    autoCycle: true
  };
  if (!raw) return cur;
  const laps = typeof raw.laps === "number" && Number.isFinite(raw.laps) ? Math.max(1, Math.min(7, Math.round(raw.laps))) : cur.laps;
  const weather = ["clear", "overcast", "rain", "fog"].includes(raw.weather) ? raw.weather : cur.weather;
  const timePreset = ["dawn", "midday", "sunset", "night"].includes(raw.timePreset) ? raw.timePreset : cur.timePreset;
  const autoCycle = typeof raw.autoCycle === "boolean" ? raw.autoCycle : cur.autoCycle;
  return { laps, weather, timePreset, autoCycle };
}
function send(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}
function serializeRoom(room) {
  return {
    code: room.code,
    status: room.status,
    hostId: room.hostId,
    settings: room.settings,
    players: room.players,
    countdownRemaining: room.countdownRemaining,
    raceStartedAt: room.raceStartedAt,
    standings: computeStandingsFromSnapshots(room.players, room.snapshots)
  };
}
function broadcastRoomState(room) {
  const payload = { type: "room:state", room: serializeRoom(room) };
  for (const ws of room.sockets.values()) {
    send(ws, payload);
  }
}
function stopRoomTimers(room) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.broadcastTimer) {
    clearInterval(room.broadcastTimer);
    room.broadcastTimer = null;
  }
}
function startBroadcastLoop(room) {
  if (room.broadcastTimer) clearInterval(room.broadcastTimer);
  room.broadcastTimer = setInterval(() => {
    if (room.status !== "racing") return;
    const standings = computeStandingsFromSnapshots(room.players, room.snapshots);
    const players = Array.from(room.snapshots.values());
    const msg = {
      type: "race:snapshot",
      players,
      standings
    };
    for (const ws of room.sockets.values()) {
      send(ws, msg);
    }
    const connectedIds = room.players.filter((p) => p.connected).map((p) => p.id);
    if (connectedIds.length > 0 && connectedIds.every((id) => room.snapshots.get(id)?.finished)) {
      room.status = "finished";
      stopRoomTimers(room);
      broadcastRoomState(room);
    }
  }, 50);
}
function leaveCurrentRoom(ws) {
  const meta = clientRoom.get(ws);
  if (!meta || !meta.roomCode) return;
  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  if (!room) return;
  room.sockets.delete(meta.playerId);
  room.snapshots.delete(meta.playerId);
  room.players = removeLobbyPlayer(room.players, meta.playerId);
  if (room.players.length === 0) {
    stopRoomTimers(room);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === meta.playerId) {
    room.hostId = room.players[0].id;
    room.players = room.players.map((p) => ({ ...p, isHost: p.id === room.hostId }));
  }
  broadcastRoomState(room);
}
async function createServer() {
  const app = express();
  app.use(express.json());
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });
  app.get("/api/rooms", (_req, res) => {
    const publicRooms = Array.from(rooms.values()).filter((r) => r.status === "lobby").map((r) => ({
      code: r.code,
      playerCount: r.players.length,
      maxPlayers: MAX_PLAYERS,
      settings: r.settings
    }));
    res.json({ rooms: publicRooms });
  });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws) => {
    const playerId = crypto.randomUUID().slice(0, 12);
    clientRoom.set(ws, { playerId, roomCode: null });
    send(ws, { type: "welcome", playerId });
    ws.on("message", (rawBuf) => {
      let msg;
      try {
        msg = JSON.parse(rawBuf.toString());
      } catch {
        return;
      }
      const meta = clientRoom.get(ws);
      if (!meta) return;
      switch (msg.type) {
        case "ping": {
          send(ws, { type: "pong" });
          break;
        }
        case "room:create": {
          leaveCurrentRoom(ws);
          const code = generateRoomCode();
          const vehicle = sanitizeVehicle(msg.vehicle);
          const name = sanitizePlayerName(msg.name);
          const host = {
            id: meta.playerId,
            name,
            isHost: true,
            ready: true,
            vehicle,
            connected: true
          };
          const room = {
            code,
            status: "lobby",
            hostId: meta.playerId,
            settings: sanitizeSettings(msg.settings),
            players: [host],
            sockets: /* @__PURE__ */ new Map([[meta.playerId, ws]]),
            snapshots: /* @__PURE__ */ new Map(),
            countdownRemaining: 0,
            countdownTimer: null,
            raceStartedAt: null,
            broadcastTimer: null
          };
          rooms.set(code, room);
          meta.roomCode = code;
          broadcastRoomState(room);
          break;
        }
        case "room:join": {
          const code = sanitizeRoomCode(msg.code);
          const room = rooms.get(code);
          if (!room) {
            send(ws, { type: "room:error", message: `Room ${code || "?"} not found.` });
            return;
          }
          if (room.players.length >= MAX_PLAYERS) {
            send(ws, { type: "room:error", message: "Room is full (max 6 players)." });
            return;
          }
          if (room.status !== "lobby") {
            send(ws, { type: "room:error", message: "Race already in progress in that room." });
            return;
          }
          leaveCurrentRoom(ws);
          const player = {
            id: meta.playerId,
            name: sanitizePlayerName(msg.name),
            isHost: false,
            ready: false,
            vehicle: sanitizeVehicle(msg.vehicle),
            connected: true
          };
          room.players = upsertLobbyPlayer(room.players, player);
          room.sockets.set(meta.playerId, ws);
          meta.roomCode = code;
          broadcastRoomState(room);
          break;
        }
        case "room:leave": {
          leaveCurrentRoom(ws);
          send(ws, { type: "room:left" });
          break;
        }
        case "player:ready": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const existing = room.players.find((p) => p.id === meta.playerId);
          if (!existing) return;
          room.players = upsertLobbyPlayer(room.players, {
            ...existing,
            ready: Boolean(msg.ready)
          });
          broadcastRoomState(room);
          break;
        }
        case "player:update_vehicle": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room) return;
          const existing = room.players.find((p) => p.id === meta.playerId);
          if (!existing) return;
          room.players = upsertLobbyPlayer(room.players, {
            ...existing,
            vehicle: sanitizeVehicle(msg.vehicle)
          });
          broadcastRoomState(room);
          break;
        }
        case "room:update_settings": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.playerId) return;
          room.settings = sanitizeSettings(msg.settings, room.settings);
          broadcastRoomState(room);
          break;
        }
        case "race:start": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.playerId || room.status !== "lobby") return;
          room.status = "countdown";
          room.countdownRemaining = 3;
          room.snapshots.clear();
          broadcastRoomState(room);
          if (room.countdownTimer) clearInterval(room.countdownTimer);
          const emitCountdown = (seconds) => {
            const payload = { type: "race:countdown", seconds };
            for (const s of room.sockets.values()) send(s, payload);
          };
          emitCountdown(3);
          room.countdownTimer = setInterval(() => {
            room.countdownRemaining -= 1;
            if (room.countdownRemaining > 0) {
              emitCountdown(room.countdownRemaining);
              broadcastRoomState(room);
            } else {
              if (room.countdownTimer) {
                clearInterval(room.countdownTimer);
                room.countdownTimer = null;
              }
              room.status = "racing";
              room.raceStartedAt = Date.now();
              const started = {
                type: "race:started",
                startedAt: room.raceStartedAt,
                room: serializeRoom(room)
              };
              for (const s of room.sockets.values()) send(s, started);
              startBroadcastLoop(room);
            }
          }, 1e3);
          break;
        }
        case "race:state": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.status !== "racing") return;
          const snap = msg.snapshot;
          if (!snap || typeof snap.x !== "number" || typeof snap.z !== "number") return;
          room.snapshots.set(meta.playerId, {
            id: meta.playerId,
            x: snap.x,
            z: snap.z,
            vx: Number.isFinite(snap.vx) ? snap.vx : 0,
            vz: Number.isFinite(snap.vz) ? snap.vz : 0,
            heading: Number.isFinite(snap.heading) ? snap.heading : 0,
            steerAngle: Number.isFinite(snap.steerAngle) ? snap.steerAngle : 0,
            speed: Number.isFinite(snap.speed) ? snap.speed : 0,
            lap: Number.isFinite(snap.lap) ? Math.max(1, Math.round(snap.lap)) : 1,
            totalProgress: Number.isFinite(snap.totalProgress) ? snap.totalProgress : 0,
            braking: Boolean(snap.braking),
            isBoosting: Boolean(snap.isBoosting),
            isDrifting: Boolean(snap.isDrifting),
            finished: Boolean(snap.finished),
            finishTimeMs: typeof snap.finishTimeMs === "number" && Number.isFinite(snap.finishTimeMs) ? snap.finishTimeMs : null,
            bestLapMs: typeof snap.bestLapMs === "number" && Number.isFinite(snap.bestLapMs) ? snap.bestLapMs : null,
            driftScore: Number.isFinite(snap.driftScore) ? Math.round(snap.driftScore) : 0,
            timestamp: Date.now()
          });
          break;
        }
        case "race:return_lobby": {
          if (!meta.roomCode) return;
          const room = rooms.get(meta.roomCode);
          if (!room || room.hostId !== meta.playerId) return;
          stopRoomTimers(room);
          room.status = "lobby";
          room.snapshots.clear();
          room.raceStartedAt = null;
          room.countdownRemaining = 0;
          broadcastRoomState(room);
          break;
        }
      }
    });
    ws.on("close", () => {
      leaveCurrentRoom(ws);
      clientRoom.delete(ws);
    });
  });
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "../dist");
    const altDistPath = path.resolve(__dirname, "dist");
    const staticDir = fs.existsSync(distPath) ? distPath : altDistPath;
    app.use(express.static(staticDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Apex Metro server listening on http://0.0.0.0:${PORT}`);
  });
}
createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
