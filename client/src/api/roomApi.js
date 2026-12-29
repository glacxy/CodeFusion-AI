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

export const getRoomById = (roomId, token, inviteToken) => {
const config = {};

if (token) {
config.headers = { Authorization: `Bearer ${token}` };
}
if (inviteToken) {
config.params = { invite: inviteToken };
}

return API.get(`/rooms/${encodeURIComponent(roomId)}`, config);
};

export const getRooms = (token) => {
return API.get("/rooms", {
headers: {
Authorization: `Bearer ${token}`,
}, 
});
};

export const createRoomInvite = (roomId, token) => {
return API.post(`/rooms/${encodeURIComponent(roomId)}/invite`, {}, {
headers: {
Authorization: `Bearer ${token}`,
},
});
};
