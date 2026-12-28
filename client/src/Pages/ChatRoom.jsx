import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Alert, Input, Button, Tag, Popconfirm } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { getChatMessages } from "../api/care";
import { connectChat, ask } from "../lib/socket";

// The chat during an appointment (spec story 4).
// It opens only for an accepted booking, during the booked time.
// Messages can be sent only when both people are here.
// Only the doctor can end it, with "Finish" (or it ends when time is over).

const ChatRoom = () => {
  const { bookingId } = useParams();
  const socketRef = useRef(null);
  const bottomRef = useRef(null);

  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState("connecting"); // connecting | open | closed
  const [closedReason, setClosedReason] = useState("");
  const [role, setRole] = useState(null);
  const [presence, setPresence] = useState({ patient: false, doctor: false });
  const [endsAt, setEndsAt] = useState(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  // Adds messages once each, oldest first.
  const addMessages = (incoming) =>
    setMessages((old) => {
      const known = new Set(old.map((m) => m.id));
      const fresh = incoming.filter((m) => !known.has(m.id));
      return [...old, ...fresh].sort((a, b) => new Date(a.sentAt) - new Date(b.sentAt));
    });

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    // Earlier messages (also readable after the chat has closed).
    getChatMessages(bookingId)
      .then((res) => addMessages(res.data))
      .catch((err) => {
        setStatus("closed");
        setClosedReason(err.response?.data?.message || "Could not load this chat.");
      });

    const socket = connectChat();
    socketRef.current = socket;

    socket.on("connect", async () => {
      const reply = await ask(socket, "chat:join", { bookingId });
      if (reply.ok) {
        setRole(reply.role);
        setPresence(reply.presence);
        setEndsAt(reply.endsAt);
        setStatus("open");
      } else {
        setStatus("closed");
        setClosedReason(reply.error);
      }
    });
    socket.on("connect_error", () => {
      setStatus("closed");
      setClosedReason("Could not connect to the chat. Please check you are logged in.");
    });
    socket.on("chat:presence", (p) => {
      if (p.bookingId === bookingId) setPresence(p);
    });
    socket.on("chat:message", (m) => {
      if (m.bookingId === bookingId) addMessages([m]);
    });
    socket.on("chat:ended", (e) => {
      if (e.bookingId !== bookingId) return;
      setStatus("closed");
      setClosedReason(
        e.endedBy === "doctor"
          ? "The doctor ended the chat. Thank you."
          : "The appointment time is over, so the chat has ended."
      );
    });

    return () => {
      socket.emit("chat:leave", { bookingId });
      socket.disconnect();
    };
  }, [bookingId]);
  /* eslint-enable react-hooks/exhaustive-deps */

  // Keep the newest message in view.
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages]);

  const otherRole = role === "doctor" ? "patient" : "doctor";
  const otherIsHere = role ? presence[otherRole] : false;

  const handleSend = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    const reply = await ask(socketRef.current, "chat:message", { bookingId, text });
    setSending(false);
    if (reply.ok) {
      addMessages([reply.message]);
      setText("");
    } else {
      toast.error(reply.error);
    }
  };

  // Doctor only: end the chat for both people.
  const handleFinish = async () => {
    const reply = await ask(socketRef.current, "chat:finish", { bookingId });
    if (!reply.ok) toast.error(reply.error);
    // On success the server sends "chat:ended" to both people.
  };

  const nameOf = (senderRole) =>
    senderRole === role ? "You" : senderRole === "doctor" ? "Doctor" : "Patient";

  return (
    <Layout>
      <div className="container mt-3" style={{ maxWidth: 800 }}>
        <h1 className="text-center mb-3">Appointment chat</h1>

        {status === "connecting" && <Alert type="info" message="Joining the chat..." />}
        {status === "closed" && <Alert type="warning" showIcon message={closedReason} />}
        {status === "open" && (
          <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
            <Tag color={otherIsHere ? "green" : "default"}>
              {otherIsHere
                ? `The ${otherRole} is here`
                : `Waiting for the ${otherRole} to join...`}
            </Tag>
            {endsAt && (
              <small className="text-muted">
                The chat closes at {moment(endsAt).format("HH:mm")}.
              </small>
            )}
            {role === "doctor" && (
              <Popconfirm
                title="End the chat for both of you?"
                description="You cannot open it again."
                okText="Finish"
                cancelText="Cancel"
                onConfirm={handleFinish}
              >
                <Button danger size="small" className="ms-auto">
                  Finish
                </Button>
              </Popconfirm>
            )}
          </div>
        )}

        <div
          className="card p-3 mb-2"
          style={{ height: "55vh", overflowY: "auto" }}
          aria-live="polite"
        >
          {messages.length === 0 && (
            <p className="text-muted text-center mt-4">No messages yet.</p>
          )}
          {messages.map((m) => {
            const mine = m.senderRole === role;
            return (
              <div
                key={m.id}
                className={`d-flex mb-2 ${mine ? "justify-content-end" : "justify-content-start"}`}
              >
                <div
                  className="px-3 py-2"
                  style={{
                    maxWidth: "75%",
                    borderRadius: 18,
                    // Theme colors: my messages periwinkle-soft, the other person's lavender
                    background: mine ? "var(--sh-main-soft)" : "var(--sh-lavender)",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  <small className="d-block text-muted">
                    {nameOf(m.senderRole)} · {moment(m.sentAt).format("HH:mm")}
                  </small>
                  {m.text}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {status === "open" && (
          <div className="d-flex gap-2">
            <Input.TextArea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onPressEnter={(e) => {
                if (!e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={otherIsHere ? "Type a message..." : "You can write when the other person joins."}
              disabled={!otherIsHere}
              maxLength={2000}
              autoSize={{ minRows: 1, maxRows: 4 }}
              aria-label="Message"
            />
            <Button type="primary" onClick={handleSend} disabled={!otherIsHere || !text.trim()} loading={sending}>
              Send
            </Button>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default ChatRoom;
