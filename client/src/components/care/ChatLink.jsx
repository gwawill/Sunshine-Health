import React from "react";
import { Link } from "react-router-dom";

// "Open chat" button for an accepted appointment (spec story 4).
// The chat page itself says if the chat is not open yet.
const ChatLink = ({ booking }) => {
  if (booking?.status !== "approved") return null;
  return (
    <Link className="btn btn-outline-primary btn-sm" to={`/chat/${booking._id}`}>
      Open chat
    </Link>
  );
};

export default ChatLink;
