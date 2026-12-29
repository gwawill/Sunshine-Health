import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Alert, Button, Input, Popconfirm } from "antd";
import { Card, PageHeader, Tag } from "../../components/theme/Blocks";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../../components/Layout";
import AssessmentBadge from "../../components/care/AssessmentBadge";
import NextVisitCard from "../../components/care/NextVisitCard";
import { DateField } from "../../components/theme/Pickers";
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

// Lists are edited as text, one item per line.
const toLines = (items) => (items ?? []).join("\n");
const fromLines = (text) => text.split("\n").map((t) => t.trim()).filter(Boolean);

// Tags like "[PHONE]" that the AI sometimes writes itself. The patient must
// never see one, so the doctor replaces them first (same rule as the server).
const TAG_PATTERN = /\[(?:PATIENT|DOCTOR|NAME|EMAIL|PHONE|URL|ADDRESS|DATE|ID|ZIP|IP)(?:_\d+)?\]/g;
const findTags = (texts) => [...new Set(texts.flatMap((t) => t.match(TAG_PATTERN) ?? []))];

const PlanView = ({ plan }) => (
  <>
    {PARTS.map(([key, label]) => (
      <div key={key} style={{ marginBottom: 12 }}>
        <b>{label}</b>
        <ul className="sh-list" style={{ marginTop: 6, gap: 6 }}>
          {(plan[key] ?? []).map((item, i) => (
            <li key={i}>
              <span className="sh-num">{i + 1}</span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    ))}
    <div>
      <Tag tone="wait" icon="ri-calendar-event-line">
        Next appointment {moment(plan.nextAppointmentDate).format("DD MMM YYYY")}
      </Tag>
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
        <Alert type="warning" showIcon message={error} />
      </Layout>
    );
  }
  if (!a) return <Layout />;

  const reviewed = a.status === "reviewed";
  const leftoverTags = reviewed ? [] : findTags([summary, ...Object.values(parts)]);
  const gaugeColor = { low: "#0f766e", medium: "#f59e42", high: "#c81e1e" }[a.riskLevel] ?? "#5a58e8";

  return (
    <Layout>
      <PageHeader
        title={`Review: ${a.patient.name}`}
        subtitle={
          <>
            Chat on {a.booking.startAt ? moment(a.booking.startAt).format("DD MMM · HH:mm") : "—"}
            {!reviewed && (
              <span style={a.overdue ? { color: "var(--sh-red)", fontWeight: 700 } : undefined}>
                {" "}· review by {moment(a.reviewDueAt).format("DD MMM HH:mm")}
                {a.overdue ? " (late)" : ""}
              </span>
            )}
          </>
        }
        actions={reviewed ? <Tag tone="ok" icon="ri-check-line">Approved {moment(a.reviewedAt).format("DD MMM HH:mm")}</Tag> : <Tag tone="info">Ready to review</Tag>}
      />

      {a.status === "failed" && (
        <Alert type="warning" showIcon message="The AI could not make a draft." description={`${a.failReason ?? ""} Please write the summary and plan yourself.`} />
      )}
      {a.medicationFlag && !reviewed && (
        <Alert type="error" showIcon message="The AI's plan mentions medication." description="Plans in this app cannot contain medication. Please remove it before approving." />
      )}
      {leftoverTags.length > 0 && (
        <Alert
          type="error"
          showIcon
          message={`Please replace ${leftoverTags.join(", ")} with real text.`}
          description="The AI wrote a blank it could not fill. The patient must not see it. For emergencies, use: call or text 988, or call 911."
        />
      )}

      <div className="sh-grid2">
        <div className="sh-col">
          {reviewed ? (
            <Card icon="ri-check-double-line" tone="teal" title="Approved summary and plan">
              <p style={{ whiteSpace: "pre-wrap" }}>{a.reviewSummary}</p>
              {a.riskMark && (
                <p style={{ color: "var(--sh-muted)" }}>
                  You marked the AI risk level as <b>{a.riskMark}</b>.
                </p>
              )}
              {a.approvedPlan && <PlanView plan={a.approvedPlan} />}
            </Card>
          ) : (
            <Card className="sh-ai" icon="ri-sparkling-line" title={a.status === "failed" ? "Your summary and plan" : "AI draft: check and edit"} sub="No names or contact details were sent to the AI">
              <label className="fw-bold" htmlFor="summary">
                Summary
              </label>
              <Input.TextArea id="summary" style={{ marginBottom: 16 }} value={summary} onChange={(e) => setSummary(e.target.value)} autoSize={{ minRows: 3, maxRows: 10 }} maxLength={3000} />
              <p style={{ color: "var(--sh-muted)", marginBottom: 8 }}>Plan: write one item per line.</p>
              <div className="sh-form2">
                {PARTS.map(([key, label]) => (
                  <div key={key} style={{ marginBottom: 14 }}>
                    <label className="fw-bold" htmlFor={key}>
                      {label}
                    </label>
                    <Input.TextArea id={key} value={parts[key]} onChange={(e) => setParts((p) => ({ ...p, [key]: e.target.value }))} autoSize={{ minRows: 2, maxRows: 8 }} />
                  </div>
                ))}
              </div>
            </Card>
          )}

          {reviewed && ["completed", "missed"].includes(a.booking.status) && (
            <NextVisitCard
              bookingId={a.booking.id}
              nextVisits={a.nextVisits}
              suggestedDate={a.approvedPlan ? moment(a.approvedPlan.nextAppointmentDate).format("YYYY-MM-DD") : undefined}
              onBooked={load}
            />
          )}

          {a.currentPlan && !reviewed && (
            <Card icon="ri-file-history-line" tone="gold" title={`Current plan (version ${a.currentPlan.version})`} sub="The plan this review will replace">
              <details>
                <summary style={{ cursor: "pointer", color: "var(--sh-main)", fontWeight: 700 }}>Show the current plan</summary>
                <div style={{ marginTop: 10 }}>
                  <PlanView plan={a.currentPlan} />
                </div>
              </details>
            </Card>
          )}
        </div>

        <div className="sh-col">
          {a.riskLevel && (
            <Card icon="ri-pulse-line" tone="peach" title="AI risk level" sub={`High from ${a.thresholdUsed} of 100`}>
              <div className="sh-who" style={{ fontWeight: 400 }}>
                <div className="sh-gauge" style={{ background: `conic-gradient(${gaugeColor} 0 ${a.riskScore}%, #f1effa ${a.riskScore}% 100%)` }}>
                  <span>{a.riskScore}</span>
                </div>
                <div>
                  <Tag tone={{ low: "ok", medium: "med", high: "high" }[a.riskLevel]}>{a.riskLevel[0].toUpperCase() + a.riskLevel.slice(1)}</Tag>
                  <ul className="sh-list" style={{ marginTop: 6, gap: 2, color: "var(--sh-muted)", fontSize: 14 }}>
                    {(a.riskReasons ?? []).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
              {!reviewed && (
                <>
                  <p className="sh-q" style={{ marginTop: 14 }}>
                    Was the AI risk level right?
                  </p>
                  <div className="sh-opts">
                    {["right", "wrong"].map((v) => (
                      <button key={v} type="button" className={`sh-opt ${riskMark === v ? "sh-on" : ""}`} aria-pressed={riskMark === v} onClick={() => setRiskMark(v)}>
                        {v === "right" ? "Right" : "Wrong"}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </Card>
          )}

          {!reviewed && (
            <Card icon="ri-calendar-event-line" tone="gold" title="Next appointment" sub="Shown to the patient as the suggested date">
              {/* From tomorrow. The doctor's tomorrow is never before the
                  server's today (UTC), in any time zone. Up to one year. */}
              <DateField
                id="nextDate"
                value={nextDate || null}
                minDate={moment().add(1, "day").format("YYYY-MM-DD")}
                maxDate={moment().add(1, "year").format("YYYY-MM-DD")}
                onChange={(d) => setNextDate(d ?? "")}
                aria-label="Next appointment"
              />
              <Popconfirm title="Approve and send this plan to the patient?" okText="Approve" cancelText="Cancel" onConfirm={handleApprove} disabled={leftoverTags.length > 0}>
                <Button type="primary" size="large" block style={{ marginTop: 14 }} icon={<i className="ri-check-line"></i>} disabled={leftoverTags.length > 0}>
                  Approve and send to the patient
                </Button>
              </Popconfirm>
            </Card>
          )}

          <Card icon="ri-user-heart-line" tone="teal" title="Scores at booking">
            <AssessmentBadge assessment={a.assessment} />
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default ReviewPage;
