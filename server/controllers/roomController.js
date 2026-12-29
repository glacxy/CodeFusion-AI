const Room = require("../models/Room");
const mongoose = require("mongoose");
const {
  createInviteToken,
  hashInviteToken,
  isValidInviteToken,
} = require("../services/roomInviteService");

const createRoom = async (req, res) => {
  try {
    const { roomName } = req.body;

    if (!roomName) {
      return res.status(400).json({
        message: "Room name is required",
      });
    }

    const inviteToken = createInviteToken();
    const room = await Room.create({
      roomName,
      host: req.user._id,
      participants: [req.user._id],
      inviteTokenHash: hashInviteToken(inviteToken),
    });

    const roomData = room.toObject();
    delete roomData.inviteTokenHash;
    res.status(201).json({ ...roomData, inviteToken });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getRooms = async (req, res) => {
  try {
    const rooms = await Room.find({ host: req.user._id }).populate("host", "username email");

    res.json(rooms);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const getRoom = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.roomId)) {
      return res.status(404).json({ message: "Room not found" });
    }

    const room = await Room.findById(req.params.roomId)
      .select("+inviteTokenHash")
      .populate("host", "username email");

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    const isOwner =
      req.user && String(room.host?._id || room.host) === String(req.user._id);
    const hasInviteAccess = isValidInviteToken(room, req.query.invite);

    if (!isOwner && !hasInviteAccess) {
      return res.status(404).json({ message: "Room not found" });
    }

    if (!isOwner) {
      return res.json({
        _id: room._id,
        roomName: room.roomName,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
        isOwner: false,
      });
    }

    const roomData = room.toObject();
    delete roomData.inviteTokenHash;
    return res.json({
      ...roomData,
      isOwner: true,
      inviteValid: hasInviteAccess,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const issueRoomInvite = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.roomId)) {
      return res.status(404).json({ message: "Room not found" });
    }

    const room = await Room.findOne({
      _id: req.params.roomId,
      host: req.user._id,
    });

    if (!room) {
      return res.status(404).json({ message: "Room not found" });
    }

    const inviteToken = createInviteToken();
    room.inviteTokenHash = hashInviteToken(inviteToken);
    await room.save();

    return res.json({ inviteToken });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = {
  createRoom,
  getRooms,
  getRoom,
  issueRoomInvite,
};
