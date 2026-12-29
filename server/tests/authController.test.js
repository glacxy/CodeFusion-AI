const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { registerUser, loginUser } = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");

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

const setJwtSecret = (t, value) => {
  const previous = process.env.JWT_SECRET;
  if (value === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = value;
  }
  t.after(() => {
    if (previous === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previous;
    }
  });
};

test("registration validates input before database or password operations", async (t) => {
  const findOne = t.mock.method(User, "findOne", async () => {
    throw new Error("Database must not be queried for invalid input");
  });
  const hash = t.mock.method(bcrypt, "hash", async () => {
    throw new Error("Password must not be hashed for invalid input");
  });
  const response = makeResponse();

  await registerUser({ body: {} }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /required/);
  assert.equal(findOne.mock.callCount(), 0);
  assert.equal(hash.mock.callCount(), 0);
});

test("registration reports missing JWT configuration before creating a user", async (t) => {
  setJwtSecret(t, undefined);
  const findOne = t.mock.method(User, "findOne", async () => null);
  const create = t.mock.method(User, "create", async () => {
    throw new Error("User must not be created without JWT configuration");
  });
  const response = makeResponse();

  await registerUser(
    { body: { username: "test-user", email: "test@example.com", password: "pass123" } },
    response
  );

  assert.equal(response.statusCode, 503);
  assert.equal(findOne.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("registration normalizes email and returns the existing token response shape", async (t) => {
  setJwtSecret(t, "test-secret");
  const findOne = t.mock.method(User, "findOne", async () => null);
  let createdUser;
  t.mock.method(bcrypt, "hash", async (password, rounds) => {
    assert.equal(password, "pass123");
    assert.equal(rounds, 10);
    return "hashed-password";
  });
  t.mock.method(User, "create", async (user) => {
    createdUser = user;
    return { _id: "user-id", username: user.username };
  });
  t.mock.method(jwt, "sign", (payload, secret, options) => {
    assert.deepEqual(payload, { id: "user-id" });
    assert.equal(secret, "test-secret");
    assert.equal(options.expiresIn, "7d");
    return "signed-token";
  });
  const response = makeResponse();

  await registerUser(
    {
      body: {
        username: " test-user ",
        email: " Test@Example.com ",
        password: "pass123",
      },
    },
    response
  );

  assert.deepEqual(findOne.mock.calls[0].arguments[0], {
    $or: [{ email: "test@example.com" }, { username: "test-user" }],
  });
  assert.deepEqual(createdUser, {
    username: "test-user",
    email: "test@example.com",
    password: "hashed-password",
  });
  assert.equal(response.statusCode, 201);
  assert.equal(response.body.token, "signed-token");
  assert.equal(response.body.username, "test-user");
  assert.equal(response.body.userId, "user-id");
});

test("registration maps a duplicate MongoDB key to a conflict response", async (t) => {
  setJwtSecret(t, "test-secret");
  t.mock.method(User, "findOne", async () => null);
  t.mock.method(bcrypt, "hash", async () => "hashed-password");
  t.mock.method(User, "create", async () => {
    const error = new Error("duplicate key");
    error.code = 11000;
    throw error;
  });
  const response = makeResponse();

  await registerUser(
    { body: { username: "test-user", email: "test@example.com", password: "pass123" } },
    response
  );

  assert.equal(response.statusCode, 409);
  assert.match(response.body.message, /already exists/);
});

test("login normalizes email identifiers and preserves username login", async (t) => {
  setJwtSecret(t, "test-secret");
  let query;
  const user = { _id: "user-id", username: "test-user", password: "hashed-password" };
  t.mock.method(User, "findOne", (filter) => {
    query = filter;
    return { select: async (fields) => {
      assert.equal(fields, "+password");
      return user;
    } };
  });
  t.mock.method(bcrypt, "compare", async (password, hash) => {
    assert.equal(password, "pass123");
    assert.equal(hash, "hashed-password");
    return true;
  });
  t.mock.method(jwt, "sign", () => "signed-token");
  const response = makeResponse();

  await loginUser(
    { body: { identifier: " TEST@Example.com ", password: "pass123" } },
    response
  );

  assert.deepEqual(query, {
    $or: [{ email: "test@example.com" }, { username: "TEST@Example.com" }],
  });
  assert.equal(response.body.token, "signed-token");
  assert.equal(response.body.username, "test-user");
  assert.equal(response.body.userId, "user-id");
});

test("login validates missing credentials without querying the database", async (t) => {
  setJwtSecret(t, "test-secret");
  const findOne = t.mock.method(User, "findOne", async () => null);
  const response = makeResponse();

  await loginUser({ body: { identifier: " " } }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /required/);
  assert.equal(findOne.mock.callCount(), 0);
});

test("auth middleware distinguishes invalid tokens from unavailable JWT configuration", async (t) => {
  const response = makeResponse();
  const verify = t.mock.method(jwt, "verify", () => {
    throw new Error("invalid token");
  });
  let nextCalled = false;

  setJwtSecret(t, undefined);
  await protect(
    { headers: { authorization: "Bearer token" } },
    response,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(response.statusCode, 503);
  assert.equal(verify.mock.callCount(), 0);
  assert.equal(nextCalled, false);

  setJwtSecret(t, "test-secret");
  const invalidTokenResponse = makeResponse();
  await protect(
    { headers: { authorization: "Bearer token" } },
    invalidTokenResponse,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(invalidTokenResponse.statusCode, 401);
  assert.equal(nextCalled, false);
});

test("auth middleware loads the account before allowing a protected request", async (t) => {
  setJwtSecret(t, "test-secret");
  const user = { _id: "user-id", username: "test-user" };
  t.mock.method(jwt, "verify", (token, secret) => {
    assert.equal(token, "valid-token");
    assert.equal(secret, "test-secret");
    return { id: "user-id" };
  });
  t.mock.method(User, "findById", async (userId) => {
    assert.equal(userId, "user-id");
    return user;
  });
  const req = { headers: { authorization: "Bearer valid-token" } };
  const response = makeResponse();
  let nextCalled = false;

  await protect(req, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(req.user, user);
});
