const crypto = require("crypto");

const createInviteToken = () => crypto.randomBytes(32).toString("hex");

const hashInviteToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const isValidInviteToken = (room, token) => {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/i.test(token) ||
    typeof room?.inviteTokenHash !== "string"
  ) {
    return false;
  }

  const expected = Buffer.from(room.inviteTokenHash, "hex");
  const actual = Buffer.from(hashInviteToken(token), "hex");

  return (
    expected.length === actual.length &&
    crypto.timingSafeEqual(expected, actual)
  );
};

module.exports = {
  createInviteToken,
  hashInviteToken,
  isValidInviteToken,
};
