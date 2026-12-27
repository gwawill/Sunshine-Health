// The live connection, used only for the appointment chat (spec B10).
// Notifications are not live: they show when a page loads.
//
// Events (design 9.5):
//   client -> server  chat:join     { bookingId }          reply { ok, role, presence, endsAt } or { ok:false, error }
//   client -> server  chat:leave    { bookingId }
//   client -> server  chat:message  { bookingId, text }    reply { ok, message } or { ok:false, error }
//   client -> server  chat:finish   { bookingId }          doctor only; reply { ok, status } or { ok:false, error }
//   server -> client  chat:presence { bookingId, patient, doctor }
//   server -> client  chat:message  { id, bookingId, senderRole, text, sentAt }
//   server -> client  chat:ended    { bookingId, status, endedBy }

import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import prisma from "../lib/db.js";
import { chatRole, chatClosedReason, cleanMessage } from "../lib/chatRules.js";
import { endChat, setChatEndedListener } from "../lib/chatEnd.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const roomOf = (bookingId) => `booking:${bookingId}`;

// Who is in each chat right now: bookingId -> { patient: Set, doctor: Set }
// of socket ids. A person with two tabs open counts once.
// Kept in memory: fine while there is one server process.
const present = new Map();

const presenceOf = (bookingId) => {
  const p = present.get(bookingId);
  return {
    bookingId,
    patient: (p?.patient.size ?? 0) > 0,
    doctor: (p?.doctor.size ?? 0) > 0,
  };
};

const addPresence = (bookingId, role, socketId) => {
  if (!present.has(bookingId)) {
    present.set(bookingId, { patient: new Set(), doctor: new Set() });
  }
  present.get(bookingId)[role].add(socketId);
};

const removePresence = (bookingId, role, socketId) => {
  const p = present.get(bookingId);
  if (!p) return;
  p[role].delete(socketId);
  if (p.patient.size === 0 && p.doctor.size === 0) present.delete(bookingId);
};

// Only what the chat rules need. Never the patient's health data.
const loadBooking = (bookingId) =>
  prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      userId: true,
      status: true,
      startAt: true,
      endAt: true,
      doctor: { select: { userId: true } },
    },
  });

// Safe reply: the client may not ask for one.
const replier = (ack) => (typeof ack === "function" ? ack : () => {});

export const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: { origin: process.env.FRONTEND_URL || true },
  });

  // When a chat ends (Finish button or timer): tell both people, then
  // take everyone out of the chat room, so no more messages can be sent.
  setChatEndedListener(({ bookingId, status, endedBy }) => {
    const room = roomOf(bookingId);
    io.to(room).emit("chat:ended", { bookingId, status, endedBy });
    io.in(room).socketsLeave(room);
    present.delete(bookingId);
  });

  // Login check on connect: the same token as the HTTP routes.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      return next(new Error("Auth Failed!"));
    }
    jwt.verify(token, process.env.JWT_SECRET, (err, decoded) => {
      if (err) return next(new Error("Auth Failed!"));
      socket.data.userId = decoded.id;
      // bookingId -> { role, endAt } for the chats this connection joined
      socket.data.chats = new Map();
      next();
    });
  });

  io.on("connection", (socket) => {
    const leave = (bookingId) => {
      const chat = socket.data.chats.get(bookingId);
      if (!chat) return;
      socket.data.chats.delete(bookingId);
      socket.leave(roomOf(bookingId));
      removePresence(bookingId, chat.role, socket.id);
      io.to(roomOf(bookingId)).emit("chat:presence", presenceOf(bookingId));
    };

    socket.on("chat:join", async (payload, ack) => {
      const reply = replier(ack);
      try {
        const bookingId = payload?.bookingId;
        if (!UUID_PATTERN.test(String(bookingId))) {
          return reply({ ok: false, error: "Appointment not found." });
        }
        const booking = await loadBooking(bookingId);
        const role = chatRole(booking, socket.data.userId);
        if (!role) {
          // Same answer for "not found" and "not yours": no hints to strangers.
          return reply({ ok: false, error: "Appointment not found." });
        }
        const closed = chatClosedReason(booking);
        if (closed) return reply({ ok: false, error: closed });

        socket.data.chats.set(bookingId, { role, endAt: booking.endAt });
        socket.join(roomOf(bookingId));
        addPresence(bookingId, role, socket.id);
        const presence = presenceOf(bookingId);
        io.to(roomOf(bookingId)).emit("chat:presence", presence);
        reply({ ok: true, role, presence, endsAt: booking.endAt });
      } catch (err) {
        console.error(`chat:join failed: ${err.message}`);
        reply({ ok: false, error: "Could not join the chat. Please try again." });
      }
    });

    socket.on("chat:leave", (payload) => leave(payload?.bookingId));

    socket.on("chat:message", async (payload, ack) => {
      const reply = replier(ack);
      try {
        const bookingId = payload?.bookingId;
        const chat = socket.data.chats.get(bookingId);
        if (!chat) {
          return reply({ ok: false, error: "Join the chat first." });
        }
        // Not in the room any more: the chat was ended.
        if (!socket.rooms.has(roomOf(bookingId))) {
          return reply({ ok: false, error: "This chat has ended." });
        }
        if (new Date() >= chat.endAt) {
          return reply({ ok: false, error: "The appointment time is over, so the chat is closed." });
        }
        const presence = presenceOf(bookingId);
        if (!presence.patient || !presence.doctor) {
          return reply({ ok: false, error: "Waiting for the other person to join." });
        }
        const { text, error } = cleanMessage(payload?.text);
        if (error) return reply({ ok: false, error });

        // The text is encrypted on save (lib/fieldCrypto.js).
        const saved = await prisma.chatMessage.create({
          data: {
            bookingId,
            senderId: socket.data.userId,
            senderRole: chat.role,
            text,
          },
          select: { id: true, senderRole: true, text: true, sentAt: true },
        });
        const message = { ...saved, bookingId };
        io.to(roomOf(bookingId)).emit("chat:message", message);
        reply({ ok: true, message });
      } catch (err) {
        console.error(`chat:message failed: ${err.message}`);
        reply({ ok: false, error: "The message was not sent. Please try again." });
      }
    });

    // Only the doctor can end the chat (spec B9 decision 3).
    socket.on("chat:finish", async (payload, ack) => {
      const reply = replier(ack);
      try {
        const bookingId = payload?.bookingId;
        const chat = socket.data.chats.get(bookingId);
        if (!chat || !socket.rooms.has(roomOf(bookingId))) {
          return reply({ ok: false, error: "Join the chat first." });
        }
        if (chat.role !== "doctor") {
          return reply({ ok: false, error: "Only the doctor can end the chat." });
        }
        const result = await endChat(bookingId, "doctor");
        if (!result.ended) {
          return reply({ ok: false, error: "This chat has already ended." });
        }
        reply({ ok: true, status: result.status });
      } catch (err) {
        console.error(`chat:finish failed: ${err.message}`);
        reply({ ok: false, error: "Could not end the chat. Please try again." });
      }
    });

    socket.on("disconnect", () => {
      for (const bookingId of [...socket.data.chats.keys()]) leave(bookingId);
    });
  });

  return io;
};
