const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  return typeof secret === "string" && secret.length > 0 ? secret : null;
};

const issueToken = (userId, secret) =>
  jwt.sign({ id: userId }, secret, { expiresIn: "7d" });

const isDuplicateKeyError = (error) => error?.code === 11000;

const handleAuthError = (res, error, operation) => {
  if (isDuplicateKeyError(error)) {
    return res.status(409).json({
      message: "An account with that email or username already exists",
    });
  }

  if (
    error?.name === "MongooseServerSelectionError" ||
    error?.name === "MongoNetworkError"
  ) {
    console.error(`Database unavailable during ${operation}:`, error.message);
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  console.error(`Authentication ${operation} failed:`, error.message);
  return res.status(500).json({
    message: `Unable to ${operation}. Please try again.`,
  });
};

const registerUser = async (req, res) => {
  const body = req.body || {};
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!username || !email || !password) {
    return res.status(400).json({
      message: "Username, email, and password are required",
    });
  }

  if (username.length < 3) {
    return res.status(400).json({
      message: "Username must be at least 3 characters",
    });
  }

  if (!EMAIL_PATTERN.test(email)) {
    return res.status(400).json({
      message: "Enter a valid email address",
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      message: "Password must be at least 6 characters",
    });
  }

  const secret = getJwtSecret();
  if (!secret) {
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  try {
    const userExists = await User.findOne({
      $or: [{ email }, { username }],
    });

    if (userExists) {
      return res.status(409).json({
        message: "User already exists, please login",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({
      username,
      email,
      password: hashedPassword,
    });
    const token = issueToken(user._id, secret);

    return res.status(201).json({
      message: "User registered successfully",
      token,
      username: user.username,
      userId: user._id,
    });
  } catch (error) {
    return handleAuthError(res, error, "register");
  }
};

const loginUser = async (req, res) => {
  const body = req.body || {};
  const rawIdentifier =
    typeof body.identifier === "string"
      ? body.identifier
      : typeof body.email === "string"
        ? body.email
        : "";
  const identifier = rawIdentifier.trim();
  const password = typeof body.password === "string" ? body.password : "";

  if (!identifier || !password) {
    return res.status(400).json({
      message: "Username or email and password are required",
    });
  }

  const secret = getJwtSecret();
  if (!secret) {
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  try {
    const user = await User.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { username: identifier },
      ],
    }).select("+password");

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({
        message: "Invalid Credentials",
      });
    }

    const token = issueToken(user._id, secret);
    return res.json({
      token,
      username: user.username,
      userId: user._id,
    });
  } catch (error) {
    return handleAuthError(res, error, "login");
  }
};

module.exports = {
  registerUser,
  loginUser,
};
