const express = require("express");
const router = express.Router();

const {
  createRoom,
  getRooms,
  getRoom,
  issueRoomInvite,
} = require("../controllers/roomController");
const { protect, optionalProtect } = require("../middleware/authMiddleware");

router.post("/create", protect, createRoom);
router.get("/", protect, getRooms);
router.get("/:roomId", optionalProtect, getRoom);
router.post("/:roomId/invite", protect, issueRoomInvite);

module.exports = router;
