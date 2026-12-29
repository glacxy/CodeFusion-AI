const test = require("node:test");
const assert = require("node:assert/strict");
const Room = require("../models/Room");
const User = require("../models/User");
const jwt = require("jsonwebtoken");
const {
  INVITE_LIFETIME_MS,
  createInviteNonce,
  createInviteToken,
  isInviteTokenValid,
} = require("../services/roomInviteService");
const {
  createRoom,
  createRoomInvite,
  getRoom,
  getRooms,
  joinRoomWithInvite,
  revokeRoomInvite,
} = require("../controllers/roomController");
const authorizeRoomSocket = require("../socket/authorizeRoomSocket");

const ROOM_ID = "507f1f77bcf86cd799439011";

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

const setInviteSecret = (t) => {
  const previousJwtSecret = process.env.JWT_SECRET;
  const previousInviteSecret = process.env.ROOM_INVITE_SECRET;
  process.env.JWT_SECRET = "test-jwt-secret";
  delete process.env.ROOM_INVITE_SECRET;
  t.after(() => {
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
    if (previousInviteSecret === undefined) delete process.env.ROOM_INVITE_SECRET;
    else process.env.ROOM_INVITE_SECRET = previousInviteSecret;
  });
};

const makeRoom = (overrides = {}) => ({
  _id: ROOM_ID,
  host: "owner-id",
  roomName: "Project room",
  inviteNonce: createInviteNonce(),
  inviteExpiresAt: new Date(Date.now() + INVITE_LIFETIME_MS),
  ...overrides,
});

test("room invitation tokens are stable per room, unpredictable, and expire", (t) => {
  setInviteSecret(t);
  const room = makeRoom();
  const token = createInviteToken(room._id, room.inviteNonce);

  assert.equal(token, createInviteToken(room._id, room.inviteNonce));
  assert.equal(isInviteTokenValid(room, token), true);
  assert.equal(isInviteTokenValid({ ...room, _id: "507f191e810c19729de860ea" }, token), false);
  const alteredToken = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
  assert.equal(isInviteTokenValid(room, alteredToken), false);
  assert.equal(isInviteTokenValid(room, token, room.inviteExpiresAt.getTime()), false);
  assert.equal(isInviteTokenValid({ ...room, inviteExpiresAt: "not-a-date" }, token), false);
});

test("owner invite issuance reuses an active token and stores only a nonce", async (t) => {
  setInviteSecret(t);
  const room = makeRoom({ inviteNonce: null, inviteExpiresAt: null });
  let filter;
  const query = {
    select(fields) {
      assert.equal(fields, "+inviteNonce +inviteExpiresAt");
      return Promise.resolve(room);
    },
  };
  t.mock.method(Room, "findOne", (queryFilter) => {
    filter = queryFilter;
    return query;
  });
  room.save = async () => {};
  const response = makeResponse();

  await createRoomInvite(
    { params: { roomId: ROOM_ID }, user: { _id: "owner-id" } },
    response
  );

  assert.deepEqual(filter, { _id: ROOM_ID, host: "owner-id" });
  assert.equal(response.statusCode, 200);
  assert.equal(typeof room.inviteNonce, "string");
  assert.equal(response.body.inviteToken, createInviteToken(room._id, room.inviteNonce));
  assert.equal(isInviteTokenValid(room, response.body.inviteToken), true);
});

test("dashboard room listing filters by authenticated owner", async (t) => {
  let filter;
  const rooms = [{ _id: ROOM_ID, roomName: "Project room" }];
  const query = {
    select(fields) {
      assert.equal(fields, "_id roomName host createdAt updatedAt");
      return this;
    },
    sort(sortOrder) {
      assert.deepEqual(sortOrder, { createdAt: -1 });
      return Promise.resolve(rooms);
    },
  };
  t.mock.method(Room, "find", (queryFilter) => {
    filter = queryFilter;
    return query;
  });
  const response = makeResponse();

  await getRooms({ user: { _id: "owner-id" } }, response);

  assert.deepEqual(filter, { host: "owner-id" });
  assert.deepEqual(response.body, rooms);
});

test("room creation stores the authenticated account as owner", async (t) => {
  let savedRoom;
  t.mock.method(Room, "create", async (room) => {
    savedRoom = room;
    return {
      ...room,
      _id: ROOM_ID,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    };
  });
  const response = makeResponse();

  await createRoom(
    { body: { roomName: "  Project room  " }, user: { _id: "owner-id" } },
    response
  );

  assert.equal(response.statusCode, 201);
  assert.deepEqual(savedRoom, {
    roomName: "Project room",
    host: "owner-id",
    participants: ["owner-id"],
  });
  assert.equal(response.body.host, "owner-id");
});

test("owner room lookup filters by both room ID and authenticated host", async (t) => {
  let filter;
  const room = { _id: ROOM_ID, roomName: "Project room", host: "owner-id" };
  t.mock.method(Room, "findOne", (queryFilter) => {
    filter = queryFilter;
    return {
      populate: async (path, fields) => {
        assert.equal(path, "host");
        assert.equal(fields, "username");
        return room;
      },
    };
  });
  const response = makeResponse();

  await getRoom(
    { params: { roomId: ROOM_ID }, user: { _id: "owner-id" } },
    response
  );

  assert.deepEqual(filter, { _id: ROOM_ID, host: "owner-id" });
  assert.equal(response.body, room);
});

test("guest join endpoint accepts only a valid room invitation", async (t) => {
  setInviteSecret(t);
  const room = makeRoom();
  const token = createInviteToken(room._id, room.inviteNonce);
  const query = { select: () => Promise.resolve(room) };
  t.mock.method(Room, "findById", (roomId) => {
    assert.equal(roomId, ROOM_ID);
    return query;
  });
  const validResponse = makeResponse();

  await joinRoomWithInvite(
    {
      params: { roomId: ROOM_ID },
      body: { inviteToken: token, displayName: "Guest tester" },
    },
    validResponse
  );

  assert.equal(validResponse.statusCode, 200);
  assert.deepEqual(validResponse.body, {
    room: { _id: ROOM_ID, roomName: "Project room" },
    displayName: "Guest tester",
  });

  const invalidResponse = makeResponse();
  await joinRoomWithInvite(
    {
      params: { roomId: ROOM_ID },
      body: { inviteToken: "invalid-token", displayName: "Guest tester" },
    },
    invalidResponse
  );
  assert.equal(invalidResponse.statusCode, 404);
  assert.match(invalidResponse.body.message, /invalid or expired/);
});

test("owner can revoke the room invite nonce so existing links stop working", async (t) => {
  setInviteSecret(t);
  const room = makeRoom();
  const token = createInviteToken(room._id, room.inviteNonce);
  room.save = async () => {};
  t.mock.method(Room, "findOne", () => ({
    select: async () => room,
  }));
  const response = makeResponse();

  await revokeRoomInvite(
    { params: { roomId: ROOM_ID }, user: { _id: "owner-id" } },
    response
  );

  assert.equal(response.statusCode, 200);
  assert.equal(room.inviteNonce, null);
  assert.equal(isInviteTokenValid(room, token), false);
});

test("Socket.IO allows an invited guest but rejects room-ID guessing", async (t) => {
  setInviteSecret(t);
  const room = makeRoom();
  const token = createInviteToken(room._id, room.inviteNonce);
  t.mock.method(Room, "findById", () => ({
    select: async () => room,
  }));

  const guestSocket = {
    handshake: { auth: { roomId: ROOM_ID, inviteToken: token, displayName: "Guest" } },
    data: {},
  };
  let guestError;
  await authorizeRoomSocket(guestSocket, (error) => {
    guestError = error;
  });
  assert.equal(guestError, undefined);
  assert.deepEqual(guestSocket.data.roomAccess, {
    roomId: ROOM_ID,
    userId: null,
    username: "Guest",
    isOwner: false,
  });

  const guessedSocket = {
    handshake: { auth: { roomId: ROOM_ID, displayName: "Guesser" } },
    data: {},
  };
  let guessedError;
  await authorizeRoomSocket(guessedSocket, (error) => {
    guessedError = error;
  });
  assert.match(guessedError.message, /denied/);
});

test("Socket.IO preserves owner identity and does not trust a guest name for the host", async (t) => {
  setInviteSecret(t);
  const room = makeRoom();
  t.mock.method(Room, "findById", () => ({
    select: async () => room,
  }));
  t.mock.method(jwt, "verify", () => ({ id: "owner-id" }));
  t.mock.method(User, "findById", async () => ({
    _id: "owner-id",
    username: "Actual owner",
  }));

  const socket = {
    handshake: {
      auth: {
        roomId: ROOM_ID,
        jwtToken: "owner-jwt",
        displayName: "Spoofed owner",
      },
    },
    data: {},
  };
  let accessError;
  await authorizeRoomSocket(socket, (error) => {
    accessError = error;
  });

  assert.equal(accessError, undefined);
  assert.deepEqual(socket.data.roomAccess, {
    roomId: ROOM_ID,
    userId: "owner-id",
    username: "Actual owner",
    isOwner: true,
  });
});
