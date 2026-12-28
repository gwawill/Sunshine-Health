import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Button, Segmented, Table } from "antd";
import { Avatar, Empty, Hero, Tag } from "../../components/theme/Blocks";
import reviewsPicture from "../../Assets/photos/reviews.jpg";
import emptyPicture from "../../Assets/photos/empty.jpg";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getAnalyses } from "../../api/care";

// The doctor's chat summaries (spec story 6).
// "To review": the AI is done (or failed). "Reviewed": already approved.

const STATUS = {
  ready: ["info", "Ready to review"],
  failed: ["grey", "AI failed: write by hand"],
  queued: ["grey", "AI is working"],
  processing: ["grey", "AI is working"],
  reviewed: ["ok", "Reviewed"],
};
const RISK = { low: "ok", medium: "med", high: "high" };

const ReviewList = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [view, setView] = useState("todo");

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    (async () => {
      try {
        dispatch(showLoading());
        const res = await getAnalyses();
        setRows(res.data);
      } catch (err) {
        toast.error(err.response?.data?.message || "Could not load the summaries.");
      } finally {
        dispatch(hideLoading());
      }
    })();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const columns = [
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
    {
      title: "Appointment",
      dataIndex: "booking",
      render: (b) => (b?.startAt ? moment(b.startAt).format("DD MMM · HH:mm") : "-"),
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s) => <Tag tone={STATUS[s]?.[0] ?? "grey"}>{STATUS[s]?.[1] ?? s}</Tag>,
    },
    {
      title: "AI risk",
      dataIndex: "riskLevel",
      render: (level, r) => (
        <div className="sh-actions" style={{ gap: 6 }}>
          {level ? <Tag tone={RISK[level]}>{level[0].toUpperCase() + level.slice(1)}{r.riskScore != null ? ` · ${r.riskScore}` : ""}</Tag> : <span style={{ color: "var(--sh-muted)" }}>—</span>}
          {r.medicationFlag && <Tag tone="high">Mentions medication</Tag>}
        </div>
      ),
    },
    {
      title: "Review by",
      dataIndex: "reviewDueAt",
      render: (due, r) =>
        r.status === "reviewed" ? (
          <span style={{ color: "var(--sh-muted)" }}>Done {moment(r.reviewedAt).format("DD MMM HH:mm")}</span>
        ) : r.overdue ? (
          <Tag tone="high" icon="ri-time-line">
            Late · {moment(due).format("DD MMM HH:mm")}
          </Tag>
        ) : (
          <span>{moment(due).format("DD MMM HH:mm")}</span>
        ),
    },
    {
      title: "",
      dataIndex: "id",
      render: (id, r) =>
        ["ready", "failed", "reviewed"].includes(r.status) ? (
          <Button size="small" type={r.status === "reviewed" ? "default" : "primary"} onClick={() => navigate(`/doctor/reviews/${id}`)}>
            {r.status === "reviewed" ? "Open" : r.status === "failed" ? "Write by hand" : "Review"}
          </Button>
        ) : null,
    },
  ];

  const todo = rows.filter((r) => r.status !== "reviewed");
  const done = rows.filter((r) => r.status === "reviewed");
  const shown = view === "todo" ? todo : done;

  return (
    <Layout>
      <Hero
        kicker="After each chat"
        kickerIcon="ri-sparkling-line"
        title="Chat summaries to review"
        text="The AI drafts a summary and a plan. You check, edit and approve it within 24 hours of the chat."
        image={reviewsPicture}
      />
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { label: `To review · ${todo.length}`, value: "todo" },
          { label: `Reviewed · ${done.length}`, value: "done" },
        ]}
        style={{ width: "max-content", borderRadius: 999, padding: 4 }}
      />
      {shown.length > 0 ? (
        <Table className="sh-table" columns={columns} dataSource={shown} rowKey={(r) => r.id} scroll={{ x: "max-content" }} />
      ) : (
        <div className="sh-card">
          <Empty image={emptyPicture} title={view === "todo" ? "All reviewed" : "Nothing reviewed yet"} text={view === "todo" ? "New summaries appear here after each chat." : ""} />
        </div>
      )}
    </Layout>
  );
};

export default ReviewList;
