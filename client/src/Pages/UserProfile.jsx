import React, { useEffect, useState } from "react";
import Layout from "../components/Layout";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { getUserInfo } from "../api/api";
import { Button } from "antd";
import { Avatar, Card, PageHeader, Tag } from "../components/theme/Blocks";
import profilePicture from "../Assets/photos/profile.jpg";

// The user's own details (read only, as before) and their notifications.
const UserProfile = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  const fetchUserInfo = async () => {
    try {
      dispatch(showLoading());
      const res = await getUserInfo();
      setUser(res.data);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchUserInfo();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const role = user?.isAdmin ? "Admin" : user?.isDoctor ? "Doctor" : "Patient";

  return (
    <Layout>
      <PageHeader title="My profile" subtitle="Your account details." />
      {user && (
        <div className="sh-grid2">
          <div className="sh-col">
            <Card>
              <div className="sh-who" style={{ marginBottom: 18 }}>
                <Avatar name={user.name} size={58} />
                <div>
                  <h3 style={{ fontSize: 20, margin: 0 }}>{user.name}</h3>
                  <Tag tone="info">{role}</Tag>
                </div>
              </div>
              <ul className="sh-list">
                <li>
                  <i className="ri-user-3-line" style={{ color: "var(--sh-main)" }}></i>
                  <span>
                    <b>Name</b>
                    <br />
                    {user.name}
                  </span>
                </li>
                <li>
                  <i className="ri-mail-line" style={{ color: "var(--sh-main)" }}></i>
                  <span>
                    <b>Email</b>
                    <br />
                    {user.email}
                  </span>
                </li>
              </ul>
            </Card>
            <Card icon="ri-notification-3-line" tone="gold" title="Notifications" sub={`${user.unSeenNotifications.length} unread · ${user.seenNotifications.length} read`}>
              <Button onClick={() => navigate("/notifications")}>Open notifications</Button>
            </Card>
          </div>
          <Card>
            <img src={profilePicture} alt="" className="sh-photo" />
            <p style={{ color: "var(--sh-muted)", textAlign: "center", margin: "12px 0 0" }}>
              Your health answers and chat messages are stored encrypted.
            </p>
          </Card>
        </div>
      )}
    </Layout>
  );
};

export default UserProfile;
