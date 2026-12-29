import React, { useEffect, useState } from "react";
import { Button, InputNumber, Popconfirm, Select, Table, Tabs, Tag as AntTag } from "antd";
import { Card, PageHeader, Stat, Tag } from "../../components/theme/Blocks";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import { acknowledgeAlert, getSafety, saveSafetySettings } from "../../api/care";
import { getAllUser } from "../../api/api";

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
    { title: "AI risk level", dataIndex: "level", render: (l) => <AntTag color={{ low: "green", medium: "gold", high: "red" }[l]}>{l}</AntTag> },
    { title: "Marked right", dataIndex: "right", render: (v, r) => `${v} (${percent(v, r.total)})` },
    { title: "Marked wrong", dataIndex: "wrong", render: (v, r) => `${v} (${percent(v, r.total)})` },
    { title: "Reviews", dataIndex: "total" },
  ];

  const totalRight = stats.reduce((n, s) => n + s.right, 0);
  const totalAll = stats.reduce((n, s) => n + s.total, 0);

  return (
    <div className="sh-col">
      <div className="sh-stats">
        <Stat icon="ri-checkbox-circle-line" tone="teal" value={percent(totalRight, totalAll)} label="Risk levels marked right" />
        <Stat icon="ri-file-list-3-line" value={totalAll} label="Reviews with a right/wrong mark" />
        {settings && <Stat icon="ri-equalizer-line" tone="gold" value={settings.riskThreshold} label="High risk from (score of 100)" />}
      </div>
      <div className="sh-grid2">
        <Card icon="ri-bar-chart-horizontal-line" title="Was the AI's risk level right?" sub="From the doctors' marks · teal = right, red = wrong">
          {stats.map((s) => (
            <div key={s.level} className="sh-hbar" style={{ gridTemplateColumns: "80px minmax(0, 1fr) max-content" }}>
              <b style={{ textTransform: "capitalize" }}>{s.level}</b>
              <div className="sh-track" style={s.total ? undefined : { background: "var(--sh-lavender)" }}>
                <i style={{ width: s.total ? `${Math.round((s.right / s.total) * 100)}%` : 0 }}></i>
              </div>
              <span style={{ color: "var(--sh-muted)", fontSize: 13.5 }}>
                {s.right} right · {s.wrong} wrong
              </span>
            </div>
          ))}
          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: "pointer", color: "var(--sh-main)", fontWeight: 700 }}>Show as a table</summary>
            <Table style={{ marginTop: 8 }} columns={statColumns} dataSource={stats} rowKey="level" pagination={false} size="small" />
          </details>
        </Card>

        {settings && (
          <Card icon="ri-equalizer-line" tone="gold" title="Risk settings" sub={`The AI gives a score from 0 to 100. Last changed ${fmt(settings.updatedAt)}.`}>
            <div className="sh-form2" style={{ gap: 12 }}>
              <label>
                <div className="fw-bold">High risk from</div>
                <InputNumber size="large" style={{ width: "100%" }} min={1} max={100} value={threshold} onChange={setThreshold} />
              </label>
              <label>
                <div className="fw-bold">Medium risk from</div>
                <InputNumber size="large" style={{ width: "100%" }} min={0} max={99} value={mediumFrom} onChange={setMediumFrom} />
              </label>
            </div>
            <Popconfirm
              title="Save the new risk settings?"
              description="The next AI summary uses them. This is written to the audit log."
              okText="Save"
              onConfirm={handleSave}
            >
              <Button type="primary" style={{ marginTop: 14 }} disabled={threshold === settings.riskThreshold && mediumFrom === settings.mediumFrom}>
                Save
              </Button>
            </Popconfirm>

            <p className="sh-q" style={{ marginTop: 18 }}>
              Fixed safety rules <Tag tone="grey" icon="ri-lock-2-line">locked</Tag>
            </p>
            <p style={{ color: "var(--sh-muted)", margin: "4px 0 0" }}>These are always high risk. Nobody can change them, not even an admin.</p>
            {settings.lockedRules.map((r) => (
              <div key={r.rule} className="sh-lock">
                <i className="ri-lock-2-line"></i>
                <span>
                  {r.rule}: <b>{r.value}</b>
                </span>
              </div>
            ))}
          </Card>
        )}
      </div>
    </div>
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
    { title: "Alert", dataIndex: "type", render: (t) => <AntTag color={TYPE[t]?.color}>{TYPE[t]?.text ?? t}</AntTag> },
    { title: "Patient", dataIndex: "patient", render: (p) => p?.name },
    { title: "Doctor", dataIndex: "doctor", render: doctorName },
    { title: "With", dataIndex: "stage", render: (s) => (s === "admin" ? <AntTag color="red">admins</AntTag> : "the doctor") },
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
  return <Table className="sh-table" columns={columns} dataSource={rows} rowKey="id" scroll={{ x: "max-content" }} locale={{ emptyText: "No open alerts." }} />;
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
  return <Table className="sh-table" columns={columns} dataSource={rows} rowKey="id" locale={{ emptyText: "No late reviews." }} />;
};

// "Viewed" lines (T29): what kind of patient data was opened.
const VIEW_KINDS = {
  "patient_data.view_progress": "progress page",
  "patient_data.view_scores": "booking scores",
  "patient_data.view_plan": "plan",
  "patient_data.view_chat": "chat history",
  "patient_data.view_summary": "chat summary",
};

// ---- the audit log ----
const AuditLog = () => {
  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  // Filter: who opened one patient's data (spec B13).
  const [patients, setPatients] = useState([]);
  const [patientId, setPatientId] = useState(null);

  useEffect(() => {
    getAllUser()
      .then((r) => setPatients(r.data.filter((u) => !u.isAdmin && !u.isDoctor)))
      .catch(() => toast.error("Could not load the patients."));
  }, []);

  useEffect(() => {
    getSafety("audit", patientId ? { page, patientId } : { page })
      .then((r) => {
        setRows(r.data);
        setTotal(r.total);
        setPageSize(r.pageSize);
      })
      .catch((err) => toast.error(err.response?.data?.message || "Could not load the audit log."));
  }, [page, patientId]);

  const columns = [
    { title: "When", dataIndex: "at", render: fmt },
    { title: "Who", dataIndex: "actorRole", render: (role, r) => (r.actorName ? `${r.actorName} (${role})` : role) },
    { title: "Action", dataIndex: "action", render: (a) => <code>{a}</code> },
    { title: "Outcome", dataIndex: "outcome", render: (o) => <AntTag color={o === "ok" ? "green" : "red"}>{o}</AntTag> },
    {
      title: "Details",
      dataIndex: "id",
      render: (id, r) =>
        VIEW_KINDS[r.action]
          ? `Opened the ${VIEW_KINDS[r.action]} of ${r.patientName ?? "a deleted patient"}`
          : [r.targetType, r.model, r.redactions !== null ? `${r.redactions} PHI removed` : null, r.durationMs !== null ? `${r.durationMs} ms` : null].filter(Boolean).join(" · ") },
  ];
  return (
    <>
      <div className="sh-actions" style={{ marginBottom: 12 }}>
        <Select
          allowClear
          showSearch
          optionFilterProp="label"
          style={{ minWidth: 280 }}
          placeholder="Who opened this patient's data?"
          aria-label="Filter by patient"
          value={patientId}
          onChange={(v) => {
            setPatientId(v ?? null);
            setPage(1);
          }}
          options={patients.map((p) => ({ value: p._id, label: `${p.name} (${p.email})` }))}
        />
      </div>
      <Table
      className="sh-table"
      columns={columns}
      dataSource={rows}
      rowKey="id"
      size="small"
      scroll={{ x: "max-content" }}
      pagination={{ current: page, pageSize, total, showSizeChanger: false, onChange: setPage }}
      />
    </>
  );
};

const SafetyDashboard = () => (
  <Layout>
    <PageHeader title="Safety dashboard" subtitle="How well the AI's risk levels match the doctors' judgement, open alerts, late reviews and the audit log." />
    <Tabs
      className="sh-tabs"
      destroyInactiveTabPane
      items={[
        { key: "overview", label: "Overview", children: <Overview /> },
        { key: "alerts", label: "Open alerts", children: <OpenAlerts /> },
        { key: "overdue", label: "Late reviews", children: <Overdue /> },
        { key: "audit", label: "Audit log", children: <AuditLog /> },
      ]}
    />
  </Layout>
);

export default SafetyDashboard;
