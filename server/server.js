/* global process */
import { createServer } from "node:http";
import { Server } from "socket.io";
import {
  chooseAceRequest,
  cloneGame,
  createGame,
  declareNikoKadi,
  drawForCurrent,
  playCards
} from "../src/game/gameEngine.js";
import { takeBotTurn } from "../src/game/bot.js";

const BOT_DELAY_MS = 900;

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const rooms = new Map();

/* ---------- helpers ---------- */

function clampInt(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isInteger(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function lobbyNames(room) {
  return room.socketIds.map((id) => room.names.get(id));
}

// What a client may see: own hand only, no draw pile contents, no card ids of
// other players' hands (ids contain rank + suit).
function publicState(room, socketId) {
  const game = room.game;
  return {
    ...game,
    drawPile: [],
    drawPileCount: game.drawPile.length,
    players: game.players.map((player, seat) => ({
      id: player.id,
      name: player.name,
      isHuman: player.isHuman,
      hand: player.id === socketId
        ? player.hand
        : player.hand.map((_, i) => ({ id: `hidden-${seat}-${i}`, hidden: true }))
    })),
    myPlayerId: socketId
  };
}

function broadcastRoom(code) {
  const room = rooms.get(code);
  if (!room?.game) return;
  for (const socketId of room.socketIds) {
    io.to(socketId).emit("game-state", publicState(room, socketId));
  }
}

// Computer players move on the server, so online games never wait on a bot.
function scheduleBots(code) {
  const room = rooms.get(code);
  if (!room?.game || room.botTimer) return;
  const game = room.game;
  if (game.status !== "playing") return;
  if (game.players[game.currentPlayerIndex].isHuman) return;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!rooms.has(code) || room.game.status !== "playing") return;
    room.game = takeBotTurn(room.game);
    commit(code);
  }, BOT_DELAY_MS);
}

function commit(code) {
  broadcastRoom(code);
  scheduleBots(code);
}

function roomFor(code, socket) {
  const room = rooms.get(String(code || "").trim().toUpperCase());
  return room && room.socketIds.includes(socket.id) ? room : null;
}

function currentSeat(room, socket) {
  const game = room.game;
  if (!game) return null;
  const index = game.currentPlayerIndex;
  return game.players[index].id === socket.id ? index : null;
}

function leaveRoom(socket) {
  const code = socket.data.code;
  const room = rooms.get(code);
  socket.data.code = null;
  if (!room) return;

  room.socketIds = room.socketIds.filter((id) => id !== socket.id);
  const name = room.names.get(socket.id);
  room.names.delete(socket.id);
  socket.leave(code);

  if (room.socketIds.length === 0) {
    clearTimeout(room.botTimer);
    rooms.delete(code);
    return;
  }

  if (room.hostId === socket.id) room.hostId = room.socketIds[0];

  if (room.game) {
    // The leaver's seat becomes a computer so the game keeps moving.
    const seat = room.game.players.find((player) => player.id === socket.id);
    if (seat) {
      seat.isHuman = false;
      seat.name = `${name || seat.name} (bot)`;
    }
    commit(code);
  } else {
    io.to(code).emit("room-update", { players: lobbyNames(room), hostId: room.hostId });
  }
}

/* ---------- socket events ---------- */

io.on("connection", (socket) => {
  socket.on("create-room", (payload = {}, reply) => {
    leaveRoom(socket);
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const room = {
      game: null,
      hostId: socket.id,
      socketIds: [socket.id],
      names: new Map([[socket.id, String(payload.name || "").trim().slice(0, 20) || "Player 1"]]),
      desiredPlayerCount: clampInt(payload.playerCount, 2, 8, 4),
      deckCount: clampInt(payload.deckCount, 1, 6, 2),
      handSize: clampInt(payload.handSize, 1, 6, 6),
      botTimer: null,
      chat: []
    };
    rooms.set(code, room);
    socket.data.code = code;
    socket.join(code);
    reply?.({ ok: true, code, hostId: room.hostId });
    io.to(code).emit("room-update", { players: lobbyNames(room), hostId: room.hostId });
  });

  socket.on("join-room", (payload = {}, reply) => {
    const code = String(payload.code || "").trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return reply?.({ ok: false, message: "Room not found." });
    if (room.socketIds.includes(socket.id)) return reply?.({ ok: true, code });
    if (room.game) return reply?.({ ok: false, message: "Game already started." });
    if (room.socketIds.length >= room.desiredPlayerCount) {
      return reply?.({ ok: false, message: "Room is full." });
    }
    leaveRoom(socket);
    room.socketIds.push(socket.id);
    room.names.set(
      socket.id,
      String(payload.name || "").trim().slice(0, 20) || `Player ${room.socketIds.length}`
    );
    socket.data.code = code;
    socket.join(code);
    reply?.({ ok: true, code, hostId: room.hostId });
    io.to(code).emit("room-update", { players: lobbyNames(room), hostId: room.hostId });
  });

  socket.on("start-room", ({ code } = {}, reply) => {
    const room = roomFor(code, socket);
    if (!room) return reply?.({ ok: false, message: "Room not found." });
    if (room.hostId !== socket.id) return reply?.({ ok: false, message: "Only the host can start." });
    if (room.game) return reply?.({ ok: false, message: "Game already started." });

    const names = lobbyNames(room);
    let bots = 0;
    while (names.length < room.desiredPlayerCount) names.push(`Computer ${++bots}`);

    try {
      room.game = createGame({
        playerCount: room.desiredPlayerCount,
        deckCount: room.deckCount,
        handSize: room.handSize,
        names
      });
    } catch (error) {
      return reply?.({ ok: false, message: error.message });
    }

    room.game.players.forEach((player, index) => {
      const human = index < room.socketIds.length;
      player.isHuman = human;
      if (human) player.id = room.socketIds[index];
    });
    commit(socket.data.code);
    reply?.({ ok: true });
  });

  socket.on("chat-message", ({ code, text } = {}) => {
    const room = roomFor(code, socket);
    if (!room) return;
    const clean = String(text || "").trim().slice(0, 300);
    if (!clean) return;
    room.chat.push({
      id: `${Date.now()}-${room.chat.length}-${socket.id}`,
      name: room.names.get(socket.id) || "Player",
      text: clean
    });
    room.chat = room.chat.slice(-100);
    io.to(socket.data.code).emit("room-chat", room.chat);
  });

  socket.on("play-cards", ({ code, cardIds } = {}) => {
    const room = roomFor(code, socket);
    if (!room?.game) return;
    const seat = currentSeat(room, socket);
    if (seat === null) return socket.emit("game-error", "It is not your turn.");
    const hand = room.game.players[seat].hand;
    const cards = (Array.isArray(cardIds) ? cardIds : [])
      .map((id) => hand.find((card) => card.id === id))
      .filter(Boolean);
    try {
      room.game = playCards(cloneGame(room.game), seat, cards);
      commit(socket.data.code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });

  socket.on("draw-card", ({ code } = {}) => {
    const room = roomFor(code, socket);
    if (!room?.game) return;
    if (currentSeat(room, socket) === null) return socket.emit("game-error", "It is not your turn.");
    try {
      room.game = drawForCurrent(cloneGame(room.game)).game;
      commit(socket.data.code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });

  socket.on("choose-ace", ({ code, rank, suit } = {}) => {
    const room = roomFor(code, socket);
    if (!room?.game) return;
    const seat = currentSeat(room, socket);
    if (seat === null) return socket.emit("game-error", "It is not your turn.");
    try {
      room.game = chooseAceRequest(cloneGame(room.game), seat, { rank, suit });
      commit(socket.data.code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });

  socket.on("declare-niko", ({ code } = {}) => {
    const room = roomFor(code, socket);
    if (!room?.game) return;
    const seat = currentSeat(room, socket);
    if (seat === null) return socket.emit("game-error", "It is not your turn.");
    try {
      room.game = declareNikoKadi(cloneGame(room.game), seat);
      commit(socket.data.code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });

  socket.on("disconnect", () => leaveRoom(socket));
});

const port = Number(process.env.PORT) || 3001;
httpServer.listen(port, () => {
  console.log(`Niko Kadi server listening on port ${port}`);
});