import React, { useState } from "react";
import { Radio } from "antd";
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

// One block of questions with a 0-3 choice each.
const QuestionList = ({ title, questions, answers, onChange, prefix }) => (
  <fieldset className="mb-4">
    <legend className="h5">{title}</legend>
    <p className="text-muted">
      Over the last 2 weeks, how often have you been bothered by the following?
    </p>
    {questions.map((question, i) => (
      <div key={`${prefix}-${i}`} className="mb-3">
        <div id={`${prefix}-q${i}`} className="mb-1">
          {i + 1}. {question}
        </div>
        <Radio.Group
          aria-labelledby={`${prefix}-q${i}`}
          options={OPTIONS}
          value={answers[i]}
          onChange={(e) => onChange(i, e.target.value)}
        />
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

  const allAnswered = [...phq9, ...gad7].every((a) => a !== null);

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
    <form className="card w-100 mt-3" onSubmit={handleSubmit}>
      <div className="card-body">
        <h3 className="card-title">Before you book: a short check-in</h3>
        <p>
          These questions help your doctor prepare for your visit. It takes
          about 3 minutes. Your answers are kept private and valid for 14 days.
        </p>
        <QuestionList
          title="Part 1 of 2: Mood (PHQ-9)"
          questions={PHQ9_QUESTIONS}
          answers={phq9}
          onChange={setAnswer(setPhq9)}
          prefix="phq9"
        />
        <QuestionList
          title="Part 2 of 2: Worry (GAD-7)"
          questions={GAD7_QUESTIONS}
          answers={gad7}
          onChange={setAnswer(setGad7)}
          prefix="gad7"
        />
        <button type="submit" className="btn btn-primary" disabled={!allAnswered}>
          Save my answers
        </button>
        {!allAnswered && (
          <span className="ms-2 text-muted">Please answer every question.</span>
        )}
      </div>
    </form>
  );
};

export default AssessmentForm;
