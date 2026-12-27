import React from "react";
import { Link } from "react-router-dom";

// Chat button in the appointment lists (spec story 4).
//   accepted appointment -> "Open chat" (the page says if it is not open yet)
//   finished chat        -> "View chat" (read the messages)
//   anything else        -> nothing
const ChatLink = ({ booking }) => {
  if (booking?.status === "approved") {
    return (
      <Link className="btn btn-outline-primary btn-sm" to={`/chat/${booking._id}`}>
        Open chat
      </Link>
    );
  }
  if (booking?.status === "completed") {
    return (
      <Link className="btn btn-outline-secondary btn-sm" to={`/chat/${booking._id}`}>
        View chat
      </Link>
    );
  }
  return null;
};

export default ChatLink;
