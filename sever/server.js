/* global process */
import { createServer } from "node:http";
import { Server } from "socket.io";
import { createGame, playCards, drawCards, declareNikoKadi } from "../src/game/gameEngine.js";

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const rooms = new Map();

function publicState(room, socketId) {
  if (!room?.game) return null;
  return {
    ...room.game,
    players: room.game.players.map((item) => ({
      id: item.id,
      name: item.name,
      isHuman: item.id === socketId,
      hand: item.id === socketId
        ? item.hand
        : item.hand.map((card) => ({ id: `hidden-${item.id}-${card.id}`, hidden: true }))
    })),
    myPlayerId: socketId
  };
}

function broadcastRoom(roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;
  for (const socketId of room.socketIds) {
    io.to(socketId).emit("game-state", publicState(room, socketId));
  }
}

io.on("connection", (socket) => {
  socket.on("create-room", ({ name, playerCount = 4, deckCount = 2, handSize = 6 }, reply) => {
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const room = {
      game: null,
      socketIds: [socket.id],
      names: new Map([[socket.id, name?.trim() || "Player 1"]]),
      desiredPlayerCount: playerCount,
      deckCount,
      handSize,
      chat: []
    };
    rooms.set(code, room);
    socket.join(code);
    reply?.({ ok: true, code });
  });

  socket.on("join-room", ({ code, name }, reply) => {
    const normalized = String(code || "").trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) return reply?.({ ok: false, message: "Room not found." });
    if (room.socketIds.includes(socket.id)) return reply?.({ ok: true, code: normalized });
    if (room.socketIds.length >= room.desiredPlayerCount) {
      return reply?.({ ok: false, message: "Room is full." });
    }
    room.socketIds.push(socket.id);
    room.names.set(socket.id, name?.trim() || `Player ${room.socketIds.length}`);
    socket.join(normalized);
    reply?.({ ok: true, code: normalized });
    io.to(normalized).emit("room-update", {
      players: room.socketIds.map((id) => room.names.get(id))
    });
  });

  socket.on("start-room", ({ code }, reply) => {
    const room = rooms.get(code);
    if (!room) return reply?.({ ok: false, message: "Room not found." });
    if (room.game) return reply?.({ ok: false, message: "Game already started." });
    const names = room.socketIds.map((id) => room.names.get(id));
    for (let i = names.length; i < room.desiredPlayerCount; i++) {
      names.push(`Computer ${i - names.length + 1}`);
    }
    room.game = createGame({
      playerCount: room.desiredPlayerCount,
      deckCount: room.deckCount,
      handSize: room.handSize,
      names
    });
    room.game.players = room.game.players.map((player, index) => ({
      ...player,
      id: index < room.socketIds.length ? room.socketIds[index] : player.id,
      isHuman: index < room.socketIds.length
    }));
    broadcastRoom(code);
    reply?.({ ok: true });
  });

  socket.on("chat-message", ({ code, text }) => {
    const room = rooms.get(code);
    if (!room) return;
    const clean = String(text || "").trim().slice(0, 300);
    if (!clean) return;
    room.chat.push({
      id: `${Date.now()}-${socket.id}`,
      name: room.names.get(socket.id) || "Player",
      text: clean
    });
    room.chat = room.chat.slice(-100);
    io.to(code).emit("room-chat", room.chat);
  });

  socket.on("play-cards", ({ code, cardIds }) => {
    const room = rooms.get(code);
    if (!room?.game) return;
    const player = room.game.players[room.game.currentPlayerIndex];
    if (player.id !== socket.id) return;
    const cards = player.hand.filter((card) => cardIds.includes(card.id));
    try {
      room.game = playCards(room.game, room.game.currentPlayerIndex, cards);
      broadcastRoom(code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });

  socket.on("draw-card", ({ code }) => {
    const room = rooms.get(code);
    if (!room?.game) return;
    const player = room.game.players[room.game.currentPlayerIndex];
    if (player.id !== socket.id) return;
    const count = room.game.phase === "punishment"
      ? room.game.pendingPunishment
      : 1;
    room.game = drawCards(room.game, room.game.currentPlayerIndex, count).game;
    room.game.pendingPunishment = 0;
    room.game.phase = "normal";
    room.game.currentPlayerIndex =
      ((room.game.currentPlayerIndex + room.game.direction) % room.game.players.length +
        room.game.players.length) % room.game.players.length;
    broadcastRoom(code);
  });

  socket.on("declare-niko", ({ code }) => {
    const room = rooms.get(code);
    if (!room?.game) return;
    try {
      room.game = declareNikoKadi(room.game, room.game.currentPlayerIndex);
      broadcastRoom(code);
    } catch (error) {
      socket.emit("game-error", error.message);
    }
  });
});

const port = Number(process.env.PORT) || 3001;
httpServer.listen(port, () => {
  console.log(`Niko Kadi server listening on port ${port}`);
});