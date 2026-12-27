import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Table, Tag, Tabs } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getAnalyses } from "../../api/care";

// The doctor's chat summaries (spec story 6).
// "To review": the AI is done (or failed). "Reviewed": already approved.

const STATUS = {
  ready: { color: "blue", text: "Ready to review" },
  failed: { color: "orange", text: "AI failed: write by hand" },
  queued: { color: "default", text: "AI is working" },
  processing: { color: "default", text: "AI is working" },
  reviewed: { color: "green", text: "Reviewed" },
};
const RISK = { low: "green", medium: "gold", high: "red" };

const ReviewList = () => {
  const dispatch = useDispatch();
  const [rows, setRows] = useState([]);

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
    { title: "Patient", dataIndex: "patient", render: (p) => p?.name },
    {
      title: "Appointment",
      dataIndex: "booking",
      render: (b) => (b?.startAt ? moment(b.startAt).format("DD-MM-YYYY HH:mm") : "-"),
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s) => <Tag color={STATUS[s]?.color}>{STATUS[s]?.text ?? s}</Tag>,
    },
    {
      title: "AI risk",
      dataIndex: "riskLevel",
      render: (level, r) => (
        <>
          {level ? <Tag color={RISK[level]}>{level}</Tag> : <span className="text-muted">-</span>}
          {r.medicationFlag && <Tag color="volcano">mentions medication</Tag>}
        </>
      ),
    },
    {
      title: "Review by",
      dataIndex: "reviewDueAt",
      render: (due, r) =>
        r.status === "reviewed" ? (
          <span className="text-muted">Done {moment(r.reviewedAt).format("DD-MM HH:mm")}</span>
        ) : (
          <span className={r.overdue ? "text-danger fw-bold" : ""}>
            {moment(due).format("DD-MM-YYYY HH:mm")}
            {r.overdue ? " (late)" : ""}
          </span>
        ),
    },
    {
      title: "",
      dataIndex: "id",
      render: (id, r) =>
        ["ready", "failed", "reviewed"].includes(r.status) ? (
          <Link className="btn btn-outline-primary btn-sm" to={`/doctor/reviews/${id}`}>
            {r.status === "reviewed" ? "View" : "Review"}
          </Link>
        ) : null,
    },
  ];

  const todo = rows.filter((r) => r.status !== "reviewed");
  const done = rows.filter((r) => r.status === "reviewed");
  const table = (data) => (
    <Table columns={columns} dataSource={data} rowKey={(r) => r.id} scroll={{ x: "max-content" }} />
  );

  return (
    <Layout>
      <div className="table-responsive">
        <h1 className="m-4 text-center">Chat summaries</h1>
        <p className="text-center text-muted">
          Please review each summary within 24 hours of the chat.
        </p>
        <Tabs
          items={[
            { key: "todo", label: `To review (${todo.length})`, children: table(todo) },
            { key: "done", label: `Reviewed (${done.length})`, children: table(done) },
          ]}
        />
      </div>
    </Layout>
  );
};

export default ReviewList;
