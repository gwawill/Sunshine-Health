import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Alert, Table } from "antd";
import { Card, PageHeader, Tag } from "../../components/theme/Blocks";
import progressPicture from "../../Assets/photos/progress.jpg";
import moment from "moment";
import Layout from "../../components/Layout";
import TrendChart, { CHART } from "../../components/care/TrendChart";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getPatientProgress } from "../../api/care";

// One patient's progress for their doctor (spec story 11):
// PHQ-9 and GAD-7 over time, weekly moods, and how many tasks are done.

const MOODS = { 1: "Very low", 2: "Low", 3: "Okay", 4: "Good", 5: "Very good" };

const PatientProgress = () => {
  const { patientId } = useParams();
  const dispatch = useDispatch();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    (async () => {
      try {
        dispatch(showLoading());
        setData((await getPatientProgress(patientId)).data);
      } catch (err) {
        setError(err.response?.data?.message || "Could not load this patient's progress.");
      } finally {
        dispatch(hideLoading());
      }
    })();
  }, [patientId]);
  /* eslint-enable react-hooks/exhaustive-deps */

  // Refused (spec B12): a doctor who never treated this patient.
  if (error) {
    return (
      <Layout>
        <div style={{ maxWidth: 560, margin: "40px auto 0" }}>
          <Card icon="ri-lock-line" title="This page is not available" sub={error} />
        </div>
      </Layout>
    );
  }
  if (!data) return <Layout />;

  const scoreSeries = [
    { name: "PHQ-9", color: CHART.blue, points: data.assessments.map((a) => ({ at: a.createdAt, value: a.phq9Total })) },
    { name: "GAD-7", color: CHART.orange, points: data.assessments.map((a) => ({ at: a.createdAt, value: a.gad7Total })) },
  ];
  const moodSeries = [{ name: "Mood", color: CHART.gold, points: data.checkIns.map((c) => ({ at: c.weekStart, value: c.mood })) }];

  const scoreColumns = [
    { title: "Date", dataIndex: "createdAt", render: (t) => moment(t).format("DD-MM-YYYY") },
    { title: "PHQ-9", dataIndex: "phq9Total", render: (v, r) => `${v} (${r.phq9Label})` },
    { title: "GAD-7", dataIndex: "gad7Total", render: (v, r) => `${v} (${r.gad7Label})` },
    { title: "Self-harm answer", dataIndex: "selfHarm" },
    { title: "", dataIndex: "highRisk", render: (h) => h && <Tag tone="high">High risk</Tag> },
  ];
  const checkInColumns = [
    { title: "Week of", dataIndex: "weekStart", render: (d) => moment(d).format("DD-MM-YYYY") },
    { title: "Mood", dataIndex: "mood", render: (m) => `${m} · ${MOODS[m]}` },
    { title: "Self-harm answer", dataIndex: "selfHarm" },
    { title: "Note", dataIndex: "note", render: (n) => n ?? "" },
    { title: "", dataIndex: "highRisk", render: (h) => h && <Tag tone="high">High risk</Tag> },
  ];

  return (
    <Layout>
      <PageHeader
        title={`Progress: ${data.patient.name}`}
        subtitle="Questionnaires, weekly moods and tasks since the first visit."
        image={progressPicture}
      />

      {/* A former doctor sees the data up to the end of their care (spec B12). */}
      {data.shownUntil && (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 18 }}
          message={`Shown up to ${moment(data.shownUntil).format("DD MMM YYYY")}, when the patient moved to another doctor.`}
        />
      )}

      <div className="sh-grid2">
        <Card icon="ri-line-chart-line" title="Questionnaire scores" sub="Higher is worse · PHQ-9 (depression) up to 27 · GAD-7 (anxiety) up to 21">
          <TrendChart title="PHQ-9 and GAD-7 over time" series={scoreSeries} yMax={27} yTicks={[0, 9, 18, 27]} />
          <details>
            <summary style={{ cursor: "pointer", color: "var(--sh-main)", fontWeight: 700 }}>Show as a table</summary>
            <Table style={{ marginTop: 8 }} size="small" columns={scoreColumns} dataSource={[...data.assessments].reverse()} rowKey="id" pagination={false} scroll={{ x: "max-content" }} />
          </details>
        </Card>

        <Card icon="ri-emotion-line" tone="gold" title="Weekly mood" sub="From the weekly check-in · 1 = very low, 5 = very good">
          {data.checkIns.length === 0 ? (
            <p style={{ color: "var(--sh-muted)", margin: 0 }}>No check-ins yet.</p>
          ) : (
            <>
              <TrendChart title="Weekly mood" series={moodSeries} yMin={1} yMax={5} yTicks={[1, 2, 3, 4, 5]} height={200} />
              <details>
                <summary style={{ cursor: "pointer", color: "var(--sh-main)", fontWeight: 700 }}>Show as a table</summary>
                <Table style={{ marginTop: 8 }} size="small" columns={checkInColumns} dataSource={[...data.checkIns].reverse()} rowKey="id" pagination={false} scroll={{ x: "max-content" }} />
              </details>
            </>
          )}
        </Card>
      </div>

      <Card
        icon="ri-task-line"
        tone="teal"
        title="Tasks"
        sub={
          data.plan
            ? `Plan version ${data.plan.version} from Dr. ${data.plan.doctor.firstName} ${data.plan.doctor.lastName} · approved ${moment(data.plan.approvedAt).format("DD MMM YYYY")}`
            : "No approved plan yet"
        }
      >
        {data.plan &&
          data.plan.tasks.map((t) => (
            <div key={t.text} className="sh-hbar">
              <b style={{ fontSize: 14 }}>{t.text}</b>
              <div className="sh-track sh-plain">
                <i style={{ width: `${Math.round((t.lastSevenDays / 7) * 100)}%` }}></i>
              </div>
              <span style={{ color: "var(--sh-muted)", fontSize: 13.5 }}>
                {t.lastSevenDays} of the last 7 days · {t.sinceApproved} of {t.daysSinceApproved} since the plan
              </span>
            </div>
          ))}
      </Card>
    </Layout>
  );
};

export default PatientProgress;
