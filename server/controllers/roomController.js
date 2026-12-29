const mongoose = require("mongoose");
const Room = require("../models/Room");
const {
  INVITE_LIFETIME_MS,
  createInviteNonce,
  createInviteToken,
  isInviteTokenValid,
} = require("../services/roomInviteService");

const getOwnerId = (req) => req.user?._id || req.user?.id;

const isValidRoomId = (roomId) => mongoose.Types.ObjectId.isValid(roomId);

const getRooms = async (req, res) => {
  try {
    const rooms = await Room.find({ host: getOwnerId(req) })
      .select("_id roomName host createdAt updatedAt")
      .sort({ createdAt: -1 });
    return res.json(rooms);
  } catch (error) {
    console.error("Failed to load owned rooms:", error.message);
    return res.status(500).json({ message: "Unable to load rooms" });
  }
};

const createRoom = async (req, res) => {
  const roomName = typeof req.body?.roomName === "string" ? req.body.roomName.trim() : "";
  if (!roomName) {
    return res.status(400).json({ message: "Room name is required" });
  }

  try {
    const ownerId = getOwnerId(req);
    const room = await Room.create({
      roomName,
      host: ownerId,
      participants: [ownerId],
    });

    return res.status(201).json({
      _id: room._id,
      roomName: room.roomName,
      host: room.host,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    });
  } catch (error) {
    console.error("Failed to create room:", error.message);
    return res.status(500).json({ message: "Unable to create room" });
  }
};

const getRoom = async (req, res) => {
  if (!isValidRoomId(req.params.roomId)) {
    return res.status(404).json({ message: "Room not found" });
  }

  try {
    const room = await Room.findOne({
      _id: req.params.roomId,
      host: getOwnerId(req),
    }).populate("host", "username");

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    return res.json(room);
  } catch (error) {
    console.error("Failed to load owned room:", error.message);
    return res.status(500).json({ message: "Unable to load room" });
  }
};

const createRoomInvite = async (req, res) => {
  if (!isValidRoomId(req.params.roomId)) {
    return res.status(404).json({ message: "Room not found" });
  }

  try {
    const room = await Room.findOne({
      _id: req.params.roomId,
      host: getOwnerId(req),
    }).select("+inviteNonce +inviteExpiresAt");

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    const now = Date.now();
    if (
      !room.inviteNonce ||
      !room.inviteExpiresAt ||
      new Date(room.inviteExpiresAt).getTime() <= now
    ) {
      room.inviteNonce = createInviteNonce();
      room.inviteExpiresAt = new Date(now + INVITE_LIFETIME_MS);
      await room.save();
    }

    return res.json({
      inviteToken: createInviteToken(room._id, room.inviteNonce),
      expiresAt: room.inviteExpiresAt,
    });
  } catch (error) {
    if (error.code === "ROOM_INVITE_CONFIG_ERROR") {
      return res.status(503).json({
        message: "Room invitations are not configured",
      });
    }

    console.error("Failed to create room invitation:", error.message);
    return res.status(500).json({ message: "Unable to create room invitation" });
  }
};

const revokeRoomInvite = async (req, res) => {
  if (!isValidRoomId(req.params.roomId)) {
    return res.status(404).json({ message: "Room not found" });
  }

  try {
    const room = await Room.findOne({
      _id: req.params.roomId,
      host: getOwnerId(req),
    }).select("+inviteNonce +inviteExpiresAt");

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    room.inviteNonce = null;
    room.inviteExpiresAt = null;
    await room.save();

    return res.json({ message: "Room invitation revoked" });
  } catch (error) {
    console.error("Failed to revoke room invitation:", error.message);
    return res.status(500).json({ message: "Unable to revoke room invitation" });
  }
};

const joinRoomWithInvite = async (req, res) => {
  if (!isValidRoomId(req.params.roomId)) {
    return res.status(404).json({ message: "Invitation is invalid or expired" });
  }

  const inviteToken = typeof req.body?.inviteToken === "string" ? req.body.inviteToken : "";

  try {
    const room = await Room.findById(req.params.roomId)
      .select("+inviteNonce +inviteExpiresAt");

    if (!isInviteTokenValid(room, inviteToken)) {
      return res.status(404).json({ message: "Invitation is invalid or expired" });
    }

    const displayName =
      typeof req.body?.displayName === "string" ? req.body.displayName.trim() : "";
    if (!displayName || displayName.length > 40) {
      return res.status(400).json({
        message: "Enter a display name of 1 to 40 characters",
      });
    }

    return res.json({
      room: {
        _id: room._id,
        roomName: room.roomName,
      },
      displayName,
    });
  } catch (error) {
    console.error("Failed to validate room invitation:", error.message);
    return res.status(500).json({ message: "Unable to join room" });
  }
};

module.exports = {
  createRoom,
  createRoomInvite,
  getRoom,
  getRooms,
  joinRoomWithInvite,
  revokeRoomInvite,
};
