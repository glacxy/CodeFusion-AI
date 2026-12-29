const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const Room = require("../models/Room");
const User = require("../models/User");
const { isInviteTokenValid } = require("../services/roomInviteService");

const isValidDisplayName = (value) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= 40;

const authorizeRoomSocket = async (socket, next) => {
  const auth = socket.handshake.auth || {};
  if (!auth.roomId) {
    return next();
  }

  if (!mongoose.Types.ObjectId.isValid(auth.roomId)) {
    return next(new Error("Room access denied"));
  }

  try {
    const room = await Room.findById(auth.roomId)
      .select("+inviteNonce +inviteExpiresAt");
    if (!room) {
      return next(new Error("Room access denied"));
    }

    let user = null;
    if (typeof auth.jwtToken === "string" && process.env.JWT_SECRET) {
      try {
        const decoded = jwt.verify(auth.jwtToken, process.env.JWT_SECRET);
        user = await User.findById(decoded.id);
      } catch {
        user = null;
      }
    }

    const isOwner = Boolean(user && String(room.host) === String(user._id));
    const hasInvite = isInviteTokenValid(room, auth.inviteToken);
    if (!isOwner && (!hasInvite || !isValidDisplayName(auth.displayName))) {
      return next(new Error("Room access denied"));
    }

    socket.data.roomAccess = {
      roomId: String(room._id),
      userId: isOwner ? String(user._id) : null,
      username: isOwner ? user.username : auth.displayName.trim(),
      isOwner,
    };

    return next();
  } catch (error) {
    console.error("Room socket authorization failed:", error.message);
    return next(new Error("Room access could not be verified"));
  }
};

module.exports = authorizeRoomSocket;
