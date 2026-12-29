import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { Alert, Input, Button, Popconfirm } from "antd";
import { Avatar, Card, PageHeader } from "../components/theme/Blocks";
import chatPicture from "../Assets/photos/chat.jpg";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { getChatMessages } from "../api/care";
import { connectChat, ask } from "../lib/socket";
import { markActivity } from "../lib/session";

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

  // An open chat counts as activity, so nobody is logged out mid-chat (T30).
  useEffect(() => {
    if (status !== "open") return undefined;
    markActivity(true);
    const timer = setInterval(() => markActivity(true), 30 * 1000);
    return () => clearInterval(timer);
  }, [status]);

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
      <PageHeader title="Appointment chat" subtitle="Private and encrypted. Open only during the booked time." />
      {status === "connecting" && <Alert type="info" showIcon message="Joining the chat..." />}
      {status === "closed" && <Alert type="warning" showIcon message={closedReason} />}

      <div className="sh-chat">
        <div className="sh-card sh-chat-box">
          <div className="sh-chat-head">
            <Avatar name={otherRole ? otherRole[0].toUpperCase() + otherRole.slice(1) : "?"} />
            <div>
              <b>{otherRole === "doctor" ? "Your doctor" : otherRole === "patient" ? "Your patient" : "Chat"}</b>
              <div style={{ color: "var(--sh-muted)", fontSize: 13.5 }}>
                {status === "open"
                  ? otherIsHere
                    ? `The ${otherRole} is here`
                    : `Waiting for the ${otherRole} to join...`
                  : status === "closed"
                  ? "This chat is closed"
                  : "Connecting..."}
                {status === "open" && otherIsHere && <span style={{ color: "var(--sh-teal)" }}> ●</span>}
              </div>
            </div>
            <div className="sh-actions" style={{ marginLeft: "auto" }}>
              {status === "open" && endsAt && (
                <span className="sh-timer">
                  <i className="ri-time-line"></i>Closes at {moment(endsAt).format("HH:mm")}
                </span>
              )}
              {status === "open" && role === "doctor" && (
                <Popconfirm
                  title="End the chat for both of you?"
                  description="You cannot open it again."
                  okText="Finish"
                  cancelText="Cancel"
                  onConfirm={handleFinish}
                >
                  <Button danger>Finish</Button>
                </Popconfirm>
              )}
            </div>
          </div>

          <div className="sh-msgs" aria-live="polite">
            {messages.length === 0 && <span className="sh-sys">No messages yet</span>}
            {messages.map((m) => {
              const mine = m.senderRole === role;
              return (
                <div key={m.id} className={`sh-msg ${mine ? "sh-me" : "sh-them"}`}>
                  <small>
                    {mine ? "You" : nameOf(m.senderRole)} · {moment(m.sentAt).format("HH:mm")}
                  </small>
                  {m.text}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {status === "open" && (
            <div className="sh-composer">
              <Input.TextArea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPressEnter={(e) => {
                  if (!e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={otherIsHere ? "Write a message…" : "You can write when the other person joins."}
                disabled={!otherIsHere}
                maxLength={2000}
                autoSize={{ minRows: 1, maxRows: 4 }}
                aria-label="Message"
                style={{ borderRadius: 18 }}
              />
              <Button type="primary" size="large" onClick={handleSend} disabled={!otherIsHere || !text.trim()} loading={sending}>
                <i className="ri-send-plane-2-fill"></i> Send
              </Button>
            </div>
          )}
        </div>

        <div className="sh-col">
          <Card icon="ri-information-line" title="About this chat">
            <ul className="sh-list">
              <li>
                <i className="ri-lock-line" style={{ color: "var(--sh-main)" }}></i>Private and encrypted.
              </li>
              <li>
                <i className="ri-time-line" style={{ color: "var(--sh-main)" }}></i>Open only during the visit, when both of you are here.
              </li>
              <li>
                <i className="ri-sparkling-line" style={{ color: "var(--sh-main)" }}></i>
                {role === "doctor" ? "After you finish, a summary and plan are drafted for your review." : "After the visit, your doctor sends you your plan."}
              </li>
            </ul>
          </Card>
          <img src={chatPicture} alt="" className="sh-photo" />
        </div>
      </div>
    </Layout>
  );
};

export default ChatRoom;
