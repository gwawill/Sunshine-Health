import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Alert, Button, Input, Popconfirm, Radio, Tag } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import AssessmentBadge from "../../components/care/AssessmentBadge";
import NextVisitCard from "../../components/care/NextVisitCard";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getAnalysis, approveAnalysis } from "../../api/care";

// The doctor checks the AI's draft, changes it if needed, and approves it
// (spec story 6). Only then can the patient see the plan.

const PARTS = [
  ["goals", "Goals"],
  ["patientTasks", "Tasks for the patient"],
  ["careSteps", "Your care steps"],
  ["warningSigns", "Warning signs"],
];
const RISK = { low: "green", medium: "gold", high: "red" };

// Lists are edited as text, one item per line.
const toLines = (items) => (items ?? []).join("\n");
const fromLines = (text) => text.split("\n").map((t) => t.trim()).filter(Boolean);

const PlanView = ({ plan }) => (
  <>
    {PARTS.map(([key, label]) => (
      <div key={key} className="mb-2">
        <b>{label}</b>
        <ul className="mb-1">
          {(plan[key] ?? []).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      </div>
    ))}
    <div>
      <b>Next appointment:</b> {moment(plan.nextAppointmentDate).format("DD-MM-YYYY")}
    </div>
  </>
);

const ReviewPage = () => {
  const { analysisId } = useParams();
  const dispatch = useDispatch();
  const [a, setA] = useState(null);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [parts, setParts] = useState({ goals: "", patientTasks: "", careSteps: "", warningSigns: "" });
  const [nextDate, setNextDate] = useState("");
  const [riskMark, setRiskMark] = useState(null);

  const load = async () => {
    try {
      dispatch(showLoading());
      const res = await getAnalysis(analysisId);
      const data = res.data;
      setA(data);
      // Fill the form with the AI's draft. Empty if the AI failed.
      const draft = data.planDraft ?? {};
      setSummary(data.summary ?? "");
      setParts({
        goals: toLines(draft.goals),
        patientTasks: toLines(draft.patientTasks),
        careSteps: toLines(draft.careSteps),
        warningSigns: toLines(draft.warningSigns),
      });
      setNextDate(moment().add(draft.nextAppointmentInDays ?? 14, "days").format("YYYY-MM-DD"));
    } catch (err) {
      setError(err.response?.data?.message || "Could not load this summary.");
    } finally {
      dispatch(hideLoading());
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    load();
  }, [analysisId]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const handleApprove = async () => {
    try {
      dispatch(showLoading());
      const res = await approveAnalysis(analysisId, {
        summary,
        plan: {
          goals: fromLines(parts.goals),
          patientTasks: fromLines(parts.patientTasks),
          careSteps: fromLines(parts.careSteps),
          warningSigns: fromLines(parts.warningSigns),
        },
        nextAppointmentDate: nextDate,
        riskMark: a.riskLevel ? riskMark : null,
      });
      toast.success(res.message);
      // Stay here, so the doctor can book the next visit (T19).
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not approve.");
    } finally {
      dispatch(hideLoading());
    }
  };

  if (error) {
    return (
      <Layout>
        <div className="container mt-4">
          <Alert type="warning" showIcon message={error} />
        </div>
      </Layout>
    );
  }
  if (!a) return <Layout />;

  const reviewed = a.status === "reviewed";

  return (
    <Layout>
      <div className="container mt-3" style={{ maxWidth: 900 }}>
        <h1 className="text-center mb-1">Chat summary</h1>
        <p className="text-center text-muted">
          {a.patient.name} · appointment {a.booking.startAt ? moment(a.booking.startAt).format("DD-MM-YYYY HH:mm") : ""}
          {!reviewed && (
            <span className={a.overdue ? "text-danger fw-bold" : ""}>
              {" "}· review by {moment(a.reviewDueAt).format("DD-MM-YYYY HH:mm")}
              {a.overdue ? " (late)" : ""}
            </span>
          )}
        </p>

        <div className="card p-3 mb-3">
          <b className="mb-1">Check-in at booking</b>
          <AssessmentBadge assessment={a.assessment} />
        </div>

        {a.status === "failed" && (
          <Alert
            className="mb-3"
            type="warning"
            showIcon
            message="The AI could not make a draft."
            description={`${a.failReason ?? ""} Please write the summary and plan yourself.`}
          />
        )}

        {a.riskLevel && (
          <div className="card p-3 mb-3">
            <div className="mb-1">
              <b>AI risk level: </b>
              <Tag color={RISK[a.riskLevel]}>{a.riskLevel}</Tag>
              <span className="text-muted">
                score {a.riskScore} of 100 (high from {a.thresholdUsed})
              </span>
            </div>
            <ul className="mb-0">
              {(a.riskReasons ?? []).map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        )}

        {a.medicationFlag && !reviewed && (
          <Alert
            className="mb-3"
            type="error"
            showIcon
            message="The AI's plan mentions medication."
            description="Plans in this app cannot contain medication. Please remove it before approving."
          />
        )}

        {reviewed && (
          <div className="card p-3 mb-3">
            <h4>Approved {moment(a.reviewedAt).format("DD-MM-YYYY HH:mm")}</h4>
            <p style={{ whiteSpace: "pre-wrap" }}>{a.reviewSummary}</p>
            {a.riskMark && (
              <p>
                You marked the AI risk level as <b>{a.riskMark}</b>.
              </p>
            )}
            {a.approvedPlan && <PlanView plan={a.approvedPlan} />}
          </div>
        )}

        {reviewed && ["completed", "missed"].includes(a.booking.status) && (
          <NextVisitCard
            bookingId={a.booking.id}
            nextVisits={a.nextVisits}
            suggestedDate={a.approvedPlan ? moment(a.approvedPlan.nextAppointmentDate).format("YYYY-MM-DD") : undefined}
            onBooked={load}
          />
        )}

        {!reviewed && (
          <div className="card p-3 mb-3">
            <h4>Your review</h4>
            <label className="fw-bold" htmlFor="summary">Summary</label>
            <Input.TextArea
              id="summary"
              className="mb-3"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              autoSize={{ minRows: 3, maxRows: 10 }}
              maxLength={3000}
            />
            <p className="text-muted mb-2">Plan: write one item per line.</p>
            {PARTS.map(([key, label]) => (
              <div key={key} className="mb-3">
                <label className="fw-bold" htmlFor={key}>{label}</label>
                <Input.TextArea
                  id={key}
                  value={parts[key]}
                  onChange={(e) => setParts((p) => ({ ...p, [key]: e.target.value }))}
                  autoSize={{ minRows: 2, maxRows: 8 }}
                />
              </div>
            ))}
            <label className="fw-bold" htmlFor="nextDate">Next appointment</label>
            <Input
              id="nextDate"
              type="date"
              className="mb-3"
              style={{ maxWidth: 220 }}
              value={nextDate}
              min={moment().format("YYYY-MM-DD")}
              onChange={(e) => setNextDate(e.target.value)}
            />
            {a.riskLevel && (
              <div className="mb-3">
                <div className="fw-bold">Was the AI risk level right?</div>
                <Radio.Group value={riskMark} onChange={(e) => setRiskMark(e.target.value)}>
                  <Radio value="right">Right</Radio>
                  <Radio value="wrong">Wrong</Radio>
                </Radio.Group>
              </div>
            )}
            <Popconfirm
              title="Approve and send this plan to the patient?"
              okText="Approve"
              cancelText="Cancel"
              onConfirm={handleApprove}
            >
              <Button type="primary">Approve</Button>
            </Popconfirm>
          </div>
        )}

        {a.currentPlan && !reviewed && (
          <details className="card p-3 mb-3">
            <summary>The patient's current plan (version {a.currentPlan.version})</summary>
            <div className="mt-2">
              <PlanView plan={a.currentPlan} />
            </div>
          </details>
        )}
      </div>
    </Layout>
  );
};

export default ReviewPage;
