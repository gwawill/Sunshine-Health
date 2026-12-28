import React, { useState } from "react";
import { Button } from "antd";
import { Card } from "../theme/Blocks";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { submitAssessment } from "../../api/care";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";

// The PHQ-9 (depression) and GAD-7 (anxiety) questionnaires.
// The server does all scoring. This form only collects the answers.

const PHQ9_QUESTIONS = [
  "Little interest or pleasure in doing things",
  "Feeling down, depressed, or hopeless",
  "Trouble falling or staying asleep, or sleeping too much",
  "Feeling tired or having little energy",
  "Poor appetite or overeating",
  "Feeling bad about yourself, or that you are a failure or have let yourself or your family down",
  "Trouble concentrating on things, such as reading the newspaper or watching television",
  "Moving or speaking so slowly that other people could have noticed. Or the opposite: being so fidgety or restless that you have been moving around a lot more than usual",
  "Thoughts that you would be better off dead, or of hurting yourself in some way",
];

const GAD7_QUESTIONS = [
  "Feeling nervous, anxious, or on edge",
  "Not being able to stop or control worrying",
  "Worrying too much about different things",
  "Trouble relaxing",
  "Being so restless that it is hard to sit still",
  "Becoming easily annoyed or irritable",
  "Feeling afraid, as if something awful might happen",
];

const OPTIONS = [
  { value: 0, label: "Not at all" },
  { value: 1, label: "Several days" },
  { value: 2, label: "More than half the days" },
  { value: 3, label: "Nearly every day" },
];

// One block of questions. Each answer is a 0-3 button row.
const QuestionList = ({ title, questions, answers, onChange, prefix }) => (
  <fieldset className="mb-4">
    <legend className="h5" style={{ fontSize: 17 }}>{title}</legend>
    {questions.map((question, i) => (
      <div key={`${prefix}-${i}`} className="sh-qrow">
        <span id={`${prefix}-q${i}`}>
          {i + 1}. {question}
        </span>
        <div className="sh-scale" role="radiogroup" aria-labelledby={`${prefix}-q${i}`}>
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={answers[i] === o.value}
              aria-label={`${o.value}: ${o.label}`}
              title={o.label}
              className={answers[i] === o.value ? "sh-on" : ""}
              onClick={() => onChange(i, o.value)}
            >
              {o.value}
            </button>
          ))}
        </div>
      </div>
    ))}
  </fieldset>
);

// onSubmitted(assessment) is called with the server's result.
const AssessmentForm = ({ onSubmitted }) => {
  const dispatch = useDispatch();
  const [phq9, setPhq9] = useState(Array(PHQ9_QUESTIONS.length).fill(null));
  const [gad7, setGad7] = useState(Array(GAD7_QUESTIONS.length).fill(null));

  const setAnswer = (setter) => (index, value) =>
    setter((old) => old.map((a, i) => (i === index ? value : a)));

  const answered = [...phq9, ...gad7].filter((a) => a !== null).length;
  const total = PHQ9_QUESTIONS.length + GAD7_QUESTIONS.length;
  const allAnswered = answered === total;

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      dispatch(showLoading());
      const res = await submitAssessment({ phq9, gad7 });
      dispatch(hideLoading());
      toast.success("Thank you. Your answers are saved.");
      onSubmitted(res.data);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Could not save your answers.");
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <Card
        icon="ri-questionnaire-line"
        title="Two short questionnaires"
        sub="Over the last 2 weeks · 0 = not at all, 1 = several days, 2 = more than half the days, 3 = nearly every day"
      >
        <p style={{ color: "var(--sh-muted)" }}>
          These help your doctor prepare for your visit. It takes about 3 minutes. Your answers are kept private and
          valid for 14 days.
        </p>
        <div className="sh-prog" style={{ margin: "0 0 18px" }}>
          <div className="sh-bar sh-main">
            <i style={{ width: `${Math.round((answered / total) * 100)}%` }}></i>
          </div>
          <span style={{ color: "var(--sh-muted)", fontSize: 13.5, whiteSpace: "nowrap" }}>
            {answered} of {total} answered
          </span>
        </div>
        <QuestionList title="Part 1 of 2: Mood (PHQ-9)" questions={PHQ9_QUESTIONS} answers={phq9} onChange={setAnswer(setPhq9)} prefix="phq9" />
        <QuestionList title="Part 2 of 2: Worry (GAD-7)" questions={GAD7_QUESTIONS} answers={gad7} onChange={setAnswer(setGad7)} prefix="gad7" />
        <div className="sh-actions">
          <Button type="primary" htmlType="submit" size="large" disabled={!allAnswered}>
            Save my answers
          </Button>
          {!allAnswered && <span style={{ color: "var(--sh-muted)" }}>Please answer every question.</span>}
        </div>
      </Card>
    </form>
  );
};

export default AssessmentForm;
