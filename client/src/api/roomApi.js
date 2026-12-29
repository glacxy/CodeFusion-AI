import axios from "axios";
import { API_PREFIX } from "../config";

const API = axios.create({
  baseURL: API_PREFIX,
});

export const createRoom = (roomData, token) => {
return API.post("/rooms/create", roomData, {
headers: {
Authorization: `Bearer ${token}`,
},
});
};

export const getRooms = (token) => {
return API.get("/rooms", {
headers: {
Authorization: `Bearer ${token}`,
}, 
});
};

export const getRoom = (roomId, token) =>
  API.get(`/rooms/${encodeURIComponent(roomId)}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

export const createRoomInvite = (roomId, token) =>
  API.post(`/rooms/${encodeURIComponent(roomId)}/invite`, {}, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

export const revokeRoomInvite = (roomId, token) =>
  API.delete(`/rooms/${encodeURIComponent(roomId)}/invite`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

export const joinRoomWithInvite = (roomId, inviteToken, displayName) =>
  API.post(`/rooms/${encodeURIComponent(roomId)}/join`, {
    inviteToken,
    displayName,
  });
