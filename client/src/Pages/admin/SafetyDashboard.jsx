import React, { useEffect, useState } from "react";
import { Button, InputNumber, Popconfirm, Table, Tabs, Tag } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import { acknowledgeAlert, getSafety, saveSafetySettings } from "../../api/care";

// The admin safety dashboard (spec story 10).

const fmt = (t) => (t ? moment(t).format("DD-MM-YYYY HH:mm") : "");
const percent = (part, total) => (total ? `${Math.round((part / total) * 100)}%` : "–");
const TYPE = {
  "high-risk": { color: "red", text: "High risk" },
  "review-overdue": { color: "orange", text: "Review is late" },
  disengaged: { color: "gold", text: "Patient stopped engaging" },
};
const doctorName = (d) => (d ? `Dr. ${d.firstName} ${d.lastName}` : "");

// ---- right / wrong marks and the settings ----
const Overview = () => {
  const [stats, setStats] = useState([]);
  const [settings, setSettings] = useState(null);
  const [threshold, setThreshold] = useState(null);
  const [mediumFrom, setMediumFrom] = useState(null);

  const load = async () => {
    try {
      const [s, st] = await Promise.all([getSafety("stats"), getSafety("settings")]);
      setStats(s.data);
      setSettings(st.data);
      setThreshold(st.data.riskThreshold);
      setMediumFrom(st.data.mediumFrom);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not load the dashboard.");
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    load();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const handleSave = async () => {
    try {
      const res = await saveSafetySettings({ riskThreshold: threshold, mediumFrom });
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save.");
    }
  };

  const statColumns = [
    { title: "AI risk level", dataIndex: "level", render: (l) => <Tag color={{ low: "green", medium: "gold", high: "red" }[l]}>{l}</Tag> },
    { title: "Marked right", dataIndex: "right", render: (v, r) => `${v} (${percent(v, r.total)})` },
    { title: "Marked wrong", dataIndex: "wrong", render: (v, r) => `${v} (${percent(v, r.total)})` },
    { title: "Reviews", dataIndex: "total" },
  ];

  return (
    <>
      <div className="card p-3 mb-3">
        <h4>Was the AI's risk level right?</h4>
        <p className="text-muted">From the doctors' marks when they review a chat summary.</p>
        <Table columns={statColumns} dataSource={stats} rowKey="level" pagination={false} size="small" />
      </div>

      {settings && (
        <div className="card p-3 mb-3">
          <h4>Risk settings</h4>
          <p className="text-muted">
            The AI gives a risk score from 0 to 100. The score sets the level. Last changed {fmt(settings.updatedAt)}.
          </p>
          <div className="d-flex flex-wrap gap-4 mb-3">
            <label>
              <div className="fw-bold">High risk from</div>
              <InputNumber min={1} max={100} value={threshold} onChange={setThreshold} />
            </label>
            <label>
              <div className="fw-bold">Medium risk from</div>
              <InputNumber min={0} max={99} value={mediumFrom} onChange={setMediumFrom} />
            </label>
          </div>
          <Popconfirm
            title="Save the new risk settings?"
            description="The next AI summary uses them. This is written to the audit log."
            okText="Save"
            onConfirm={handleSave}
          >
            <Button type="primary" disabled={threshold === settings.riskThreshold && mediumFrom === settings.mediumFrom}>
              Save
            </Button>
          </Popconfirm>

          <h5 className="mt-4">
            Fixed safety rules <Tag>locked</Tag>
          </h5>
          <p className="text-muted mb-1">These are always high risk. Nobody can change them, not even an admin.</p>
          <ul className="mb-0">
            {settings.lockedRules.map((r) => (
              <li key={r.rule}>
                🔒 {r.rule}: <b>{r.value}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
};

// ---- every open alert ----
const OpenAlerts = () => {
  const [rows, setRows] = useState([]);
  const load = () =>
    getSafety("alerts")
      .then((r) => setRows(r.data))
      .catch((err) => toast.error(err.response?.data?.message || "Could not load the alerts."));

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    load();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const handleAck = async (id) => {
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
    { title: "Doctor", dataIndex: "doctor", render: doctorName },
    { title: "With", dataIndex: "stage", render: (s) => (s === "admin" ? <Tag color="red">admins</Tag> : "the doctor") },
    { title: "Since", dataIndex: "createdAt", render: fmt },
    {
      title: "",
      dataIndex: "id",
      render: (id) => (
        <Popconfirm title="Acknowledge this alert?" okText="Acknowledge" onConfirm={() => handleAck(id)}>
          <Button size="small" type="primary">Acknowledge</Button>
        </Popconfirm>
      ),
    },
  ];
  return <Table columns={columns} dataSource={rows} rowKey="id" scroll={{ x: "max-content" }} locale={{ emptyText: "No open alerts." }} />;
};

// ---- reviews more than 24 hours late ----
const Overdue = () => {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    getSafety("overdue")
      .then((r) => setRows(r.data))
      .catch((err) => toast.error(err.response?.data?.message || "Could not load the late reviews."));
  }, []);
  const columns = [
    { title: "Doctor", dataIndex: "doctor", render: doctorName },
    { title: "Due", dataIndex: "reviewDueAt", render: fmt },
    { title: "Late by", dataIndex: "reviewDueAt", render: (t) => moment(t).fromNow(true) },
    { title: "AI risk", dataIndex: "riskLevel", render: (l, r) => (r.status === "failed" ? "AI failed" : l) },
  ];
  return <Table columns={columns} dataSource={rows} rowKey="id" locale={{ emptyText: "No late reviews." }} />;
};

// ---- the audit log ----
const AuditLog = () => {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    getSafety("audit", { page })
      .then((r) => {
        setRows(r.data);
        setTotal(r.total);
        setPageSize(r.pageSize);
      })
      .catch((err) => toast.error(err.response?.data?.message || "Could not load the audit log."));
  }, [page]);

  const columns = [
    { title: "When", dataIndex: "at", render: fmt },
    { title: "Who", dataIndex: "actorRole", render: (role, r) => (r.actorName ? `${r.actorName} (${role})` : role) },
    { title: "Action", dataIndex: "action", render: (a) => <code>{a}</code> },
    { title: "Outcome", dataIndex: "outcome", render: (o) => <Tag color={o === "ok" ? "green" : "red"}>{o}</Tag> },
    { title: "Details", dataIndex: "id", render: (id, r) => [r.targetType, r.model, r.redactions !== null ? `${r.redactions} PHI removed` : null, r.durationMs !== null ? `${r.durationMs} ms` : null].filter(Boolean).join(" · ") },
  ];
  return (
    <Table
      columns={columns}
      dataSource={rows}
      rowKey="id"
      size="small"
      scroll={{ x: "max-content" }}
      pagination={{ current: page, pageSize, total, showSizeChanger: false, onChange: setPage }}
    />
  );
};

const SafetyDashboard = () => (
  <Layout>
    <div className="container-fluid mt-3">
      <h1 className="text-center mb-3">Safety dashboard</h1>
      <Tabs
        destroyInactiveTabPane
        items={[
          { key: "overview", label: "Overview", children: <Overview /> },
          { key: "alerts", label: "Open alerts", children: <OpenAlerts /> },
          { key: "overdue", label: "Late reviews", children: <Overdue /> },
          { key: "audit", label: "Audit log", children: <AuditLog /> },
        ]}
      />
    </div>
  </Layout>
);

export default SafetyDashboard;
