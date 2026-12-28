import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Button, Popconfirm, Table } from "antd";
import { Avatar, Hero, Tag } from "../components/theme/Blocks";
import alertsPicture from "../Assets/photos/alerts.jpg";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { getAlerts, acknowledgeAlert } from "../api/care";

// Safety alerts for doctors and admins (spec story 7).
// An alert stays open until someone clicks "Acknowledge".

const TYPE = {
  "high-risk": ["high", "High risk", "ri-error-warning-line"],
  "review-overdue": ["med", "Review is late", "ri-time-line"],
  disengaged: ["wait", "Patient stopped engaging", "ri-user-unfollow-line"],
  "analysis-failed": ["med", "AI summary failed", "ri-error-warning-line"],
};
const SOURCE = { session: "After a chat", checkin: "Weekly check-in", system: "System" };

const AlertList = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.user);
  const [rows, setRows] = useState([]);

  const load = async () => {
    try {
      dispatch(showLoading());
      const res = await getAlerts();
      setRows(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not load the alerts.");
    } finally {
      dispatch(hideLoading());
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    load();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const handleAcknowledge = async (id) => {
    try {
      const res = await acknowledgeAlert(id);
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not acknowledge.");
    }
  };

  const columns = [
    {
      title: "Alert",
      dataIndex: "type",
      render: (t) => (
        <Tag tone={TYPE[t]?.[0] ?? "grey"} icon={TYPE[t]?.[2]}>
          {TYPE[t]?.[1] ?? t}
        </Tag>
      ),
    },
    {
      title: "Patient",
      dataIndex: "patient",
      render: (p) => (
        <div className="sh-who">
          <Avatar name={p?.name} />
          {p?.name}
        </div>
      ),
    },
    { title: "From", dataIndex: "source", render: (s) => SOURCE[s] ?? s },
    { title: "Since", dataIndex: "createdAt", render: (d) => <span style={{ whiteSpace: "nowrap" }}>{moment(d).format("DD MMM · HH:mm")}</span> },
    {
      title: "Status",
      dataIndex: "status",
      render: (s, r) =>
        s === "open" ? (
          <Tag tone="high">Open{r.stage === "admin" ? " · passed to admin" : ""}</Tag>
        ) : (
          <Tag tone="ok" icon="ri-check-line">
            Acknowledged {moment(r.acknowledgedAt).format("DD MMM HH:mm")}
          </Tag>
        ),
    },
    {
      title: "",
      dataIndex: "id",
      render: (id, r) => (
        <div className="sh-actions" style={{ gap: 6, flexWrap: "nowrap" }}>
          {r.detailPath && (
            <Button size="small" onClick={() => navigate(r.detailPath)}>
              Open the review
            </Button>
          )}
          {r.status === "open" && (
            <Popconfirm
              title="Have you seen this alert and taken care of it?"
              okText="Yes, acknowledge"
              cancelText="Cancel"
              onConfirm={() => handleAcknowledge(id)}
            >
              <Button type="primary" size="small">
                Acknowledge
              </Button>
            </Popconfirm>
          )}
        </div>
      ),
    },
  ];

  const openCount = rows.filter((r) => r.status === "open").length;

  return (
    <Layout>
      <Hero
        kicker="Safety first"
        kickerIcon="ri-alarm-warning-line"
        title="Alerts"
        text={
          user?.isAdmin
            ? "Alerts a doctor did not acknowledge in time come here. Please check each one."
            : "High-risk answers come here first. Please acknowledge within 15 minutes, or it is sent again. After 30 minutes the admin is told."
        }
        image={alertsPicture}
      />
      {openCount > 0 ? (
        <Alert
          type="error"
          showIcon
          message={`${openCount} open alert${openCount > 1 ? "s" : ""}. Please look at ${openCount > 1 ? "them" : "it"} now.`}
          description="Approving the review of that chat also acknowledges its alert."
        />
      ) : (
        <div className="sh-good">
          <i className="ri-checkbox-circle-fill" style={{ color: "var(--sh-teal)", fontSize: 18 }}></i>
          <span>
            <b>No open alerts.</b> All clear for now.
          </span>
        </div>
      )}
      {rows.length > 0 && <Table className="sh-table" columns={columns} dataSource={rows} rowKey={(r) => r.id} scroll={{ x: "max-content" }} />}
    </Layout>
  );
};

export default AlertList;
