import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Progress, Table, Tag } from "antd";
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

  if (error) {
    return (
      <Layout>
        <p className="text-center mt-5">{error}</p>
      </Layout>
    );
  }
  if (!data) return <Layout />;

  const scoreSeries = [
    { name: "PHQ-9", color: CHART.blue, points: data.assessments.map((a) => ({ at: a.createdAt, value: a.phq9Total })) },
    { name: "GAD-7", color: CHART.orange, points: data.assessments.map((a) => ({ at: a.createdAt, value: a.gad7Total })) },
  ];
  const moodSeries = [{ name: "Mood", color: CHART.blue, points: data.checkIns.map((c) => ({ at: c.weekStart, value: c.mood })) }];

  const scoreColumns = [
    { title: "Date", dataIndex: "createdAt", render: (t) => moment(t).format("DD-MM-YYYY") },
    { title: "PHQ-9", dataIndex: "phq9Total", render: (v, r) => `${v} (${r.phq9Label})` },
    { title: "GAD-7", dataIndex: "gad7Total", render: (v, r) => `${v} (${r.gad7Label})` },
    { title: "Self-harm answer", dataIndex: "selfHarm" },
    { title: "", dataIndex: "highRisk", render: (h) => h && <Tag color="red">High risk</Tag> },
  ];
  const checkInColumns = [
    { title: "Week of", dataIndex: "weekStart", render: (d) => moment(d).format("DD-MM-YYYY") },
    { title: "Mood", dataIndex: "mood", render: (m) => `${m} · ${MOODS[m]}` },
    { title: "Self-harm answer", dataIndex: "selfHarm" },
    { title: "Note", dataIndex: "note", render: (n) => n ?? "" },
    { title: "", dataIndex: "highRisk", render: (h) => h && <Tag color="red">High risk</Tag> },
  ];

  return (
    <Layout>
      <div className="container mt-3" style={{ maxWidth: 900 }}>
        <h1 className="text-center mb-3">Progress: {data.patient.name}</h1>

        <div className="card p-3 mb-3">
          <h4>Questionnaire scores</h4>
          <p className="text-muted mb-2">Higher is worse. PHQ-9 (depression) goes to 27, GAD-7 (anxiety) to 21.</p>
          <TrendChart title="PHQ-9 and GAD-7 over time" series={scoreSeries} yMax={27} yTicks={[0, 5, 10, 15, 20, 27]} />
          <details>
            <summary>Show as a table</summary>
            <Table className="mt-2" size="small" columns={scoreColumns} dataSource={[...data.assessments].reverse()} rowKey="id" pagination={false} scroll={{ x: "max-content" }} />
          </details>
        </div>

        <div className="card p-3 mb-3">
          <h4>Weekly mood</h4>
          <p className="text-muted mb-2">From the weekly check-in. 1 is very low, 5 is very good.</p>
          {data.checkIns.length === 0 ? (
            <p className="text-muted mb-0">No check-ins yet.</p>
          ) : (
            <>
              <TrendChart title="Weekly mood" series={moodSeries} yMin={1} yMax={5} yTicks={[1, 2, 3, 4, 5]} height={180} />
              <details>
                <summary>Show as a table</summary>
                <Table className="mt-2" size="small" columns={checkInColumns} dataSource={[...data.checkIns].reverse()} rowKey="id" pagination={false} scroll={{ x: "max-content" }} />
              </details>
            </>
          )}
        </div>

        <div className="card p-3 mb-3">
          <h4>Tasks</h4>
          {data.plan ? (
            <>
              <p className="text-muted">
                Plan version {data.plan.version} from Dr. {data.plan.doctor.firstName} {data.plan.doctor.lastName}, approved{" "}
                {moment(data.plan.approvedAt).format("DD-MM-YYYY")}.
              </p>
              {data.plan.tasks.map((t) => (
                <div key={t.text} className="mb-2">
                  <div>{t.text}</div>
                  <div className="d-flex align-items-center gap-2">
                    <Progress percent={Math.round((t.lastSevenDays / 7) * 100)} showInfo={false} style={{ maxWidth: 240, margin: 0 }} />
                    <small className="text-muted">
                      {t.lastSevenDays} of the last 7 days · {t.sinceApproved} of {t.daysSinceApproved} days since the plan
                    </small>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <p className="text-muted mb-0">No approved plan yet.</p>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default PatientProgress;
