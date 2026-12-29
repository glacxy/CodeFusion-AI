const express = require("express");
const router = express.Router();

const {
  createRoom,
  createRoomInvite,
  getRoom,
  getRooms,
  joinRoomWithInvite,
  revokeRoomInvite,
} = require("../controllers/roomController");
const { protect } = require("../middleware/authMiddleware");

router.post("/create", protect, createRoom);
router.get("/", protect, getRooms);
router.get("/:roomId", protect, getRoom);
router.post("/:roomId/invite", protect, createRoomInvite);
router.delete("/:roomId/invite", protect, revokeRoomInvite);
router.post("/:roomId/join", joinRoomWithInvite);

module.exports = router;
