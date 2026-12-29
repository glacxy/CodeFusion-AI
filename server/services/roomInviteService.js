const crypto = require("node:crypto");

const INVITE_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

const getInviteKey = () => {
  const secret = process.env.ROOM_INVITE_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    const error = new Error("ROOM_INVITE_SECRET or JWT_SECRET must be configured");
    error.code = "ROOM_INVITE_CONFIG_ERROR";
    throw error;
  }

  return crypto
    .createHmac("sha256", secret)
    .update("CodeFusion AI room invite key v1")
    .digest();
};

const createInviteNonce = () => crypto.randomBytes(32).toString("base64url");

const createInviteToken = (roomId, nonce) =>
  crypto
    .createHmac("sha256", getInviteKey())
    .update(`${roomId}:${nonce}`)
    .digest("base64url");

const isInviteTokenValid = (room, token, now = Date.now()) => {
  const expiresAt = room?.inviteExpiresAt
    ? new Date(room.inviteExpiresAt).getTime()
    : Number.NaN;
  if (
    !room ||
    typeof room.inviteNonce !== "string" ||
    !room.inviteNonce ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= now ||
    typeof token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(token)
  ) {
    return false;
  }

  try {
    const expected = Buffer.from(createInviteToken(room._id, room.inviteNonce), "base64url");
    const supplied = Buffer.from(token, "base64url");
    return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  } catch (error) {
    if (error.code === "ROOM_INVITE_CONFIG_ERROR") return false;
    throw error;
  }
};

module.exports = {
  INVITE_LIFETIME_MS,
  createInviteNonce,
  createInviteToken,
  isInviteTokenValid,
};
