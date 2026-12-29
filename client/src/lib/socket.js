import { io } from "socket.io-client";

// The live connection, used only for the chat (spec B10).
// The server address is the API address without "/api/v1".
const serverOrigin = () => {
  try {
    return new URL(process.env.REACT_APP_BASE_URL).origin;
  } catch {
    return window.location.origin;
  }
};

// Opens a new connection with the login token. Close it when leaving the page.
export const connectChat = () =>
  io(serverOrigin(), {
    // Read the token at each (re)connect: it is renewed every 30 minutes (T30).
    auth: (cb) => cb({ token: localStorage.getItem("token") }),
    transports: ["websocket", "polling"],
  });

// Sends an event and waits for the server's reply (or a 10-second timeout).
export const ask = (socket, event, payload) =>
  new Promise((resolve) => {
    socket
      .timeout(10000)
      .emit(event, payload, (err, reply) =>
        resolve(err ? { ok: false, error: "The server did not answer. Please try again." } : reply)
      );
  });
