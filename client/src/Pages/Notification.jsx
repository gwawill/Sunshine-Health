import React, { useState } from "react";
import Layout from "../components/Layout";
import { Button, Popconfirm, Segmented } from "antd";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import {
  deleteAllSeenNotifications,
  markAllNotificationsAsSeen,
} from "../api/api";
import { setUser } from "../redux/userSlice";
import toast from "react-hot-toast";
import { Card, Empty, PageHeader } from "../components/theme/Blocks";
import emptyPicture from "../Assets/photos/empty.jpg";

// An icon and a color for each kind of notification.
const iconOf = (type = "") => {
  if (type.startsWith("alert-")) return ["ri-alarm-warning-line", "red"];
  if (type.includes("plan")) return ["ri-heart-pulse-line", "teal"];
  if (type.includes("checkin") || type.includes("reminder")) return ["ri-emotion-line", "gold"];
  if (type.includes("summary")) return ["ri-file-list-3-line", "main"];
  if (type.includes("doctor-account")) return ["ri-user-star-line", "main"];
  return ["ri-calendar-check-line", "main"];
};

const NoteList = ({ notes, unread, onOpen }) =>
  notes.length === 0 ? (
    <Empty image={emptyPicture} title="All caught up" text={unread ? "You have no new notifications." : "Nothing here yet."} />
  ) : (
    <div>
      {notes.map((n, index) => {
        const [icon, tone] = iconOf(n.type);
        return (
          <div key={index} className="sh-note" role="button" tabIndex={0} onClick={() => onOpen(n)} onKeyDown={(e) => e.key === "Enter" && onOpen(n)}>
            {unread ? <span className="sh-unread"></span> : <span style={{ width: 8 }}></span>}
            <div className={`sh-ico sh-i-${tone}`}>
              <i className={icon}></i>
            </div>
            <div style={{ alignSelf: "center", fontWeight: unread ? 700 : 400 }}>{n.message}</div>
            <i className="ri-arrow-right-s-line" style={{ marginLeft: "auto", alignSelf: "center", color: "var(--sh-muted)" }}></i>
          </div>
        );
      })}
    </div>
  );

const Notification = () => {
  const { user } = useSelector((state) => state.user);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [tab, setTab] = useState("unseen");

  //Mark all notifications as seen
  const markAllAsSeen = async () => {
    const userId = user._id;
    try {
      dispatch(showLoading());
      const response = await markAllNotificationsAsSeen(userId);
      dispatch(setUser(response.data));
      dispatch(hideLoading());
      toast.success(response.message);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  //Delete all seen notifications
  const deleteAllNotifications = async () => {
    const userId = user._id;
    try {
      dispatch(showLoading());
      const response = await deleteAllSeenNotifications(userId);
      dispatch(setUser(response.data));
      dispatch(hideLoading());
      toast.success(response.message);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  const unseen = user?.unSeenNotifications ?? [];
  const seen = user?.seenNotifications ?? [];

  return (
    <Layout>
      <PageHeader
        title="Notifications"
        subtitle="Updates about your visits, plans and alerts."
        actions={
          tab === "unseen" ? (
            <Button onClick={markAllAsSeen} disabled={unseen.length === 0} icon={<i className="ri-check-double-line"></i>}>
              Mark all as read
            </Button>
          ) : (
            <Popconfirm title="Delete all read notifications?" okText="Delete" onConfirm={deleteAllNotifications}>
              <Button danger disabled={seen.length === 0} icon={<i className="ri-delete-bin-line"></i>}>
                Delete all read
              </Button>
            </Popconfirm>
          )
        }
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { label: `Unread · ${unseen.length}`, value: "unseen" },
          { label: `Read · ${seen.length}`, value: "seen" },
        ]}
        style={{ width: "max-content", borderRadius: 999, padding: 4 }}
      />
      <Card>
        <NoteList notes={tab === "unseen" ? unseen : seen} unread={tab === "unseen"} onOpen={(n) => navigate(n.onClickPath)} />
      </Card>
    </Layout>
  );
};

export default Notification;
