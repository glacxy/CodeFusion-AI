const test = require("node:test");
const assert = require("node:assert/strict");
const Room = require("../models/Room");
const roomController = require("../controllers/roomController");
const { authenticateSocket } = require("../middleware/authMiddleware");
const {
  createInviteToken,
  hashInviteToken,
} = require("../services/roomInviteService");

const roomId = "64a000000000000000000001";
const ownerId = "64a000000000000000000002";
const otherUserId = "64a000000000000000000003";

const makeResponse = () => ({
  statusCode: 200,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const makeRoom = (inviteToken) => {
  const room = {
    _id: roomId,
    roomName: "Project room",
    host: { _id: ownerId, username: "owner", email: "owner@example.test" },
    participants: [ownerId],
    inviteTokenHash: hashInviteToken(inviteToken),
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  };
  room.toObject = () => ({ ...room });
  return room;
};

const makeRoomQuery = (room) => ({
  select() {
    return this;
  },
  populate() {
    return Promise.resolve(room);
  },
});

test("room dashboard query is scoped to the authenticated owner", async (t) => {
  let filter;
  t.mock.method(Room, "find", (query) => {
    filter = query;
    return { populate: async () => [] };
  });

  const response = makeResponse();
  await roomController.getRooms({ user: { _id: ownerId } }, response);

  assert.deepEqual(filter, { host: ownerId });
  assert.deepEqual(response.body, []);
});

test("room lookup permits the owner and valid invite, but rejects an invalid invite", async (t) => {
  const inviteToken = createInviteToken();
  const room = makeRoom(inviteToken);
  t.mock.method(Room, "findById", () => makeRoomQuery(room));

  const ownerResponse = makeResponse();
  await roomController.getRoom(
    { params: { roomId }, query: {}, user: { _id: ownerId } },
    ownerResponse
  );
  assert.equal(ownerResponse.statusCode, 200);
  assert.equal(ownerResponse.body.isOwner, true);
  assert.equal("inviteTokenHash" in ownerResponse.body, false);

  const guestResponse = makeResponse();
  await roomController.getRoom(
    { params: { roomId }, query: { invite: inviteToken } },
    guestResponse
  );
  assert.equal(guestResponse.statusCode, 200);
  assert.equal(guestResponse.body.isOwner, false);
  assert.equal("host" in guestResponse.body, false);

  const deniedResponse = makeResponse();
  await roomController.getRoom(
    { params: { roomId }, query: { invite: createInviteToken() } },
    deniedResponse
  );
  assert.equal(deniedResponse.statusCode, 404);
});

test("room creation assigns the authenticated owner and returns only the invite token", async (t) => {
  let createdRoom;
  t.mock.method(Room, "create", async (data) => {
    createdRoom = data;
    return { toObject: () => ({ ...data, _id: roomId }) };
  });

  const response = makeResponse();
  await roomController.createRoom(
    { body: { roomName: "Project room" }, user: { _id: ownerId } },
    response
  );

  assert.equal(response.statusCode, 201);
  assert.equal(String(createdRoom.host), ownerId);
  assert.equal(String(createdRoom.participants[0]), ownerId);
  assert.equal(
    createdRoom.inviteTokenHash,
    hashInviteToken(response.body.inviteToken)
  );
  assert.equal("inviteTokenHash" in response.body, false);
});

test("invite rotation requires the owner and invalidates the previous token", async (t) => {
  const previousToken = createInviteToken();
  const room = makeRoom(previousToken);
  room.save = async () => {};
  let filter;
  t.mock.method(Room, "findOne", async (query) => {
    filter = query;
    return room;
  });

  const response = makeResponse();
  await roomController.issueRoomInvite(
    { params: { roomId }, user: { _id: ownerId } },
    response
  );

  assert.deepEqual(filter, { _id: roomId, host: ownerId });
  assert.notEqual(response.body.inviteToken, previousToken);
  assert.notEqual(room.inviteTokenHash, hashInviteToken(previousToken));
});

test("socket middleware permits a guest handshake without a JWT", async () => {
  const socket = { handshake: { auth: {} }, data: {} };
  let nextError;

  await authenticateSocket(socket, (error) => {
    nextError = error;
  });

  assert.equal(nextError, undefined);
  assert.equal(socket.data.user, null);
});
