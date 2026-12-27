import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Alert, Button, Popconfirm, Table, Tag } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { getAlerts, acknowledgeAlert } from "../api/care";

// Safety alerts for doctors and admins (spec story 7).
// An alert stays open until someone clicks "Acknowledge".

const TYPE = {
  "high-risk": { color: "red", text: "High risk" },
  "review-overdue": { color: "orange", text: "Review is late" },
  disengaged: { color: "gold", text: "Patient stopped engaging" },
  "analysis-failed": { color: "orange", text: "AI summary failed" },
};
const SOURCE = { session: "After a chat", checkin: "Weekly check-in", system: "System" };

const AlertList = () => {
  const dispatch = useDispatch();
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
    { title: "Alert", dataIndex: "type", render: (t) => <Tag color={TYPE[t]?.color}>{TYPE[t]?.text ?? t}</Tag> },
    { title: "Patient", dataIndex: "patient", render: (p) => p?.name },
    { title: "From", dataIndex: "source", render: (s) => SOURCE[s] ?? s },
    { title: "Since", dataIndex: "createdAt", render: (d) => moment(d).format("DD-MM-YYYY HH:mm") },
    {
      title: "Status",
      dataIndex: "status",
      render: (s, r) =>
        s === "open" ? (
          <Tag color="red">Open{r.stage === "admin" ? " · passed to admin" : ""}</Tag>
        ) : (
          <span className="text-muted">Acknowledged {moment(r.acknowledgedAt).format("DD-MM HH:mm")}</span>
        ),
    },
    {
      title: "",
      dataIndex: "id",
      render: (id, r) => (
        <div className="d-flex gap-2">
          {r.detailPath && (
            <Link className="btn btn-outline-primary btn-sm" to={r.detailPath}>
              Open the review
            </Link>
          )}
          {r.status === "open" && (
            <Popconfirm
              title="Have you seen this alert and taken care of it?"
              okText="Yes, acknowledge"
              cancelText="Cancel"
              onConfirm={() => handleAcknowledge(id)}
            >
              <Button danger size="small">Acknowledge</Button>
            </Popconfirm>
          )}
        </div>
      ),
    },
  ];

  const openCount = rows.filter((r) => r.status === "open").length;

  return (
    <Layout>
      <div className="table-responsive">
        <h1 className="m-4 text-center">Alerts</h1>
        {openCount > 0 ? (
          <Alert
            className="mb-3"
            type="error"
            showIcon
            message={`${openCount} open alert${openCount > 1 ? "s" : ""}. Please look at ${openCount > 1 ? "them" : "it"} now.`}
            description="Approving the review of that chat also acknowledges its alert."
          />
        ) : (
          <p className="text-center text-muted">No open alerts.</p>
        )}
        <Table columns={columns} dataSource={rows} rowKey={(r) => r.id} scroll={{ x: "max-content" }} />
      </div>
    </Layout>
  );
};

export default AlertList;
