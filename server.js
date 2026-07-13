const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

const PORT = process.env.PORT || 3000;
const rooms = new Map();


app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use(express.static(path.join(__dirname, "public")));

function cleanText(value, fallback, maxLength = 30) {
  const text = String(value ?? "").trim().replace(/[<>]/g, "");
  return (text || fallback).slice(0, maxLength);
}

function getRoom(roomCode) {
  if (!rooms.has(roomCode)) {
    rooms.set(roomCode, {
      slideIndex: 0,
      players: new Map(),
      teacherId: null
    });
  }
  return rooms.get(roomCode);
}

function roomSnapshot(room) {
  return {
    slideIndex: room.slideIndex,
    teacherId: room.teacherId,
    players: Array.from(room.players.values())
  };
}

io.on("connection", (socket) => {
  socket.on("join-room", (payload = {}, acknowledge = () => {}) => {
    const roomCode = cleanText(payload.room, "SCIENCE", 16).toUpperCase();
    const name = cleanText(payload.name, "Student", 24);
    let role = payload.role === "teacher" ? "teacher" : "student";
    const room = getRoom(roomCode);

    if (role === "teacher" && room.teacherId && room.teacherId !== socket.id) {
      role = "student";
    }

    const spawn = role === "teacher"
      ? { x: 0, y: 1.65, z: -5.6, yaw: 0 }
      : { x: (Math.random() - 0.5) * 7, y: 1.65, z: 5 + Math.random() * 2, yaw: 0 };

    const player = {
      id: socket.id,
      name,
      role,
      room: roomCode,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      yaw: spawn.yaw
    };

    socket.data.roomCode = roomCode;
    socket.join(roomCode);
    room.players.set(socket.id, player);
    if (role === "teacher") room.teacherId = socket.id;

    acknowledge({
      ok: true,
      player,
      state: roomSnapshot(room),
      note: payload.role === "teacher" && role !== "teacher"
        ? "A teacher is already connected, so you joined as a student."
        : ""
    });

    socket.to(roomCode).emit("player-joined", player);
    io.to(roomCode).emit("room-state", roomSnapshot(room));
  });

  socket.on("player-move", (position = {}) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player) return;

    const clamp = (n, min, max, fallback) => {
      const value = Number(n);
      return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };

    player.x = clamp(position.x, -11.2, 11.2, player.x);
    player.y = 1.65;
    player.z = clamp(position.z, -8.2, 8.2, player.z);
    player.yaw = clamp(position.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);

    socket.to(roomCode).emit("player-moved", {
      id: socket.id,
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw
    });
  });

  socket.on("change-slide", (requestedIndex) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!room || room.teacherId !== socket.id) return;

    const index = Number(requestedIndex);
    if (!Number.isInteger(index)) return;
    room.slideIndex = Math.max(0, Math.min(5, index));
    io.to(roomCode).emit("slide-changed", room.slideIndex);
  });

  socket.on("chat-message", (rawMessage) => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    const player = room?.players.get(socket.id);
    if (!player) return;

    const message = cleanText(rawMessage, "", 180);
    if (!message) return;

    io.to(roomCode).emit("chat-message", {
      name: player.name,
      role: player.role,
      message,
      timestamp: Date.now()
    });
  });

  socket.on("disconnect", () => {
    const roomCode = socket.data.roomCode;
    const room = rooms.get(roomCode);
    if (!room) return;

    room.players.delete(socket.id);
    if (room.teacherId === socket.id) room.teacherId = null;

    io.to(roomCode).emit("player-left", socket.id);
    io.to(roomCode).emit("room-state", roomSnapshot(room));

    if (room.players.size === 0) rooms.delete(roomCode);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Virtual Classroom running at http://localhost:${PORT}`);
  console.log(`For the same Wi-Fi network, share http://YOUR-COMPUTER-IP:${PORT}`);
});
