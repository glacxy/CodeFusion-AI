const jwt = require("jsonwebtoken");
const User = require("../models/User");

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      message: "Not authorized, token missing",
    });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  let decoded;
  try {
    const token = authHeader.split(" ")[1];
    decoded = jwt.verify(token, secret);
  } catch {
    return res.status(401).json({
      message: "Not authorized, token invalid",
    });
  }

  try {
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        message: "Not authorized, user not found",
      });
    }

    req.user = user;
  } catch (error) {
    console.error("Authentication user lookup failed:", error.message);
    return res.status(503).json({
      message: "Authentication service is temporarily unavailable",
    });
  }

  return next();
};

module.exports = { protect };
