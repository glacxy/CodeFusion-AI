
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const http = require("http");
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const roomRoutes = require("./routes/roomRoutes");
const executeRoutes = require("./routes/executeRoutes");
const aiRoutes = require("./routes/aiRoutes");
const Room = require("./models/Room");
const { authenticateSocket } = require("./middleware/authMiddleware");
const { isValidInviteToken } = require("./services/roomInviteService");






const app = express();
const server = http.createServer(app);
const roomParticipants = new Map();

console.log("[server] entrypoint", __filename);
console.log("[server] cwd", process.cwd());

const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "https://code-fusion-ai-beta.vercel.app",
    ],
    methods: ["GET", "POST"],
    credentials: true,
  },
});

io.use(authenticateSocket);

const getOrCreateRoom = (roomId) => {
  if (!roomParticipants.has(roomId)) {
    roomParticipants.set(roomId, new Map());
  }

  return roomParticipants.get(roomId);
};

const serializeParticipants = (participantsMap) =>
  Array.from(participantsMap.values()).sort((a, b) => a.joinedAt - b.joinedAt);

const broadcastRoomUsers = (roomId) => {
  const room = roomParticipants.get(roomId);

  if (!room) return;

  const participants = serializeParticipants(room);
  io.to(roomId).emit("room_users", participants);
};

const handleJoinRoom = async (socket, payload) => {
  const roomId = typeof payload === "string" ? payload : payload?.roomId || payload?.room;

  if (!roomId || !mongoose.Types.ObjectId.isValid(roomId)) {
    socket.emit("roomError", { message: "Room not found or access denied" });
    return;
  }

  try {
    const authorizedRoom = await Room.findById(roomId).select(
      "+inviteTokenHash host"
    );
    const user = socket.data.user;
    const isOwner =
      authorizedRoom &&
      user &&
      String(authorizedRoom.host) === String(user._id);
    const hasInviteAccess =
      authorizedRoom &&
      typeof payload === "object" &&
      isValidInviteToken(authorizedRoom, payload.inviteToken);

    if (!authorizedRoom || (!isOwner && !hasInviteAccess)) {
      socket.emit("roomError", { message: "Room not found or access denied" });
      return;
    }

    const room = getOrCreateRoom(roomId);
    const participant = {
      socketId: socket.id,
      userId: user?._id.toString() || null,
      username: user?.username || "Guest",
      isHost: Boolean(isOwner),
      joinedAt: Date.now(),
    };

    socket.join(roomId);
    socket.data.joinedRooms = socket.data.joinedRooms || new Set();
    socket.data.joinedRooms.add(roomId);
    room.set(socket.id, participant);

    const participants = serializeParticipants(room);
    socket.emit("room_users", participants);
    socket.emit("join_room", { roomId, participant, participants });
    socket.emit("roomJoined", { roomId, participants });
    socket.broadcast.to(roomId).emit("user_joined", participant);
    broadcastRoomUsers(roomId);
  } catch (error) {
    console.error("[socket] Failed to authorize room join:", error);
    socket.emit("roomError", { message: "Unable to verify room access" });
  }
};

io.on("connection", (socket) => {
  console.log("🟢 User Connected:", socket.id);

  socket.on("joinRoom", (payload) => handleJoinRoom(socket, payload));
  socket.on("join_room", (payload) => handleJoinRoom(socket, payload));

  socket.on("sendMessage", (data) => {
    if (!data?.roomId || !socket.rooms.has(data.roomId)) return;

    io.to(data.roomId).emit("receiveMessage", data);
    console.log(`💬 Message in room ${data.roomId}: ${data.message}`);
  });

  socket.on("codeChange", (data) => {
    if (!data?.roomId || !socket.rooms.has(data.roomId) || !data.files) return;

    socket.to(data.roomId).emit("receiveCode", data);
  });

  socket.on("disconnect", () => {
    const joinedRooms = Array.from(socket.data.joinedRooms || []);

    joinedRooms.forEach((roomId) => {
      const room = roomParticipants.get(roomId);
      if (!room) return;

      const participant = room.get(socket.id);
      if (!participant) return;

      room.delete(socket.id);
      if (room.size === 0) {
        roomParticipants.delete(roomId);
      } else {
        broadcastRoomUsers(roomId);
      }

      socket.broadcast.to(roomId).emit("user_left", participant);
    });

    console.log("🔴 User Disconnected:", socket.id);
  });
});

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/execute", executeRoutes);
app.use("/api/ai", aiRoutes);

app.get("/db-test", (req, res) => {
  res.send("DB Test Route Working");
});

app.get("/", (req, res) => {
  res.send("CodeFusion AI Backend Running");
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    server.listen(PORT, () => {
      console.log(`🚀 Server Running on Port ${PORT}`);
    });
  } catch (error) {
    console.error("❌ Failed to connect database:", error);
    process.exit(1);
  }
};

startServer();
