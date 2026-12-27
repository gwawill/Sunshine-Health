import React, { useEffect, useState } from "react";
import { Button, Input, Radio } from "antd";
import toast from "react-hot-toast";
import CrisisBanner from "./CrisisBanner";
import { getCurrentCheckIn, submitCheckIn } from "../../api/care";

// The weekly check-in (spec story 8). Two short questions, once a week.
// A very low mood or any self-harm answer shows the crisis line at once.

const MOODS = [
  { value: 1, label: "1 · Very low" },
  { value: 2, label: "2 · Low" },
  { value: 3, label: "3 · Okay" },
  { value: 4, label: "4 · Good" },
  { value: 5, label: "5 · Very good" },
];

// The same answers as PHQ-9 question 9, for the last week.
const SELF_HARM = [
  { value: 0, label: "Not at all" },
  { value: 1, label: "Several days" },
  { value: 2, label: "More than half the days" },
  { value: 3, label: "Nearly every day" },
];

const WeeklyCheckIn = () => {
  const [state, setState] = useState(null); // { checkIn, canCheckIn }
  const [mood, setMood] = useState(null);
  const [selfHarm, setSelfHarm] = useState(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [highRisk, setHighRisk] = useState(false);

  useEffect(() => {
    getCurrentCheckIn()
      .then((res) => setState(res.data))
      .catch(() => setState(null));
  }, []);

  const handleSubmit = async () => {
    try {
      setSending(true);
      const res = await submitCheckIn({ mood, selfHarm, note: note.trim() || undefined });
      setHighRisk(res.data.highRisk);
      setState({ checkIn: res.data, canCheckIn: false });
      toast.success(res.message);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save your check-in.");
    } finally {
      setSending(false);
    }
  };

  if (!state) return null;

  if (!state.canCheckIn) {
    return (
      <div className="card p-3 mb-3">
        {highRisk && <CrisisBanner />}
        <h4>Weekly check-in</h4>
        <p className="mb-0">
          {highRisk
            ? "Thank you for telling us. Your doctor has been asked to check on you."
            : "Thank you, you have checked in this week. See you next week."}
        </p>
      </div>
    );
  }

  return (
    <div className="card p-3 mb-3">
      <h4>Weekly check-in</h4>
      <p className="mb-1"><b>How has your mood been this week?</b></p>
      <Radio.Group value={mood} onChange={(e) => setMood(e.target.value)} className="mb-3">
        {MOODS.map((m) => (
          <Radio.Button key={m.value} value={m.value}>{m.label}</Radio.Button>
        ))}
      </Radio.Group>

      <p className="mb-1">
        <b>Over the last week, how often have you had thoughts that you would be better off dead, or of hurting yourself?</b>
      </p>
      <Radio.Group value={selfHarm} onChange={(e) => setSelfHarm(e.target.value)} className="mb-3 d-flex flex-column">
        {SELF_HARM.map((s) => (
          <Radio key={s.value} value={s.value}>{s.label}</Radio>
        ))}
      </Radio.Group>

      <Input.TextArea
        placeholder="Anything you want your doctor to know? (optional)"
        maxLength={500}
        showCount
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="mb-3"
      />
      <Button type="primary" loading={sending} disabled={mood === null || selfHarm === null} onClick={handleSubmit}>
        Send check-in
      </Button>
    </div>
  );
};

export default WeeklyCheckIn;
