import React, { useEffect, useState } from "react";
import { Button, Input } from "antd";
import { Card, MoodFace } from "../theme/Blocks";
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
      <Card className="sh-warm" icon="ri-emotion-line" tone="white" title="Weekly check-in" sub="Once a week">
        {highRisk && <CrisisBanner />}
        <div className="sh-who" style={{ fontWeight: 400 }}>
          {state.checkIn?.mood && <MoodFace mood={state.checkIn.mood} size={34} />}
          <span>
            {highRisk
              ? "Thank you for telling us. Your doctor has been asked to check on you."
              : "Thank you, you have checked in this week. See you next week."}
          </span>
        </div>
      </Card>
    );
  }

  return (
    <Card className="sh-warm" icon="ri-emotion-line" tone="white" title="Weekly check-in" sub="Takes less than a minute">
      <p className="sh-q">How has your mood been this week?</p>
      <div className="sh-moods" role="radiogroup" aria-label="Mood this week">
        {MOODS.map((m) => (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={mood === m.value}
            className={`sh-mood ${mood === m.value ? "sh-on" : ""}`}
            onClick={() => setMood(m.value)}
          >
            <MoodFace mood={m.value} />
            {m.label.split(" · ")[1]}
          </button>
        ))}
      </div>

      <p className="sh-q">Over the last week, how often have you had thoughts that you would be better off dead, or of hurting yourself?</p>
      <div className="sh-opts" role="radiogroup" aria-label="Self-harm question">
        {SELF_HARM.map((s) => (
          <button
            key={s.value}
            type="button"
            role="radio"
            aria-checked={selfHarm === s.value}
            className={`sh-opt ${selfHarm === s.value ? "sh-on" : ""}`}
            onClick={() => setSelfHarm(s.value)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <Input.TextArea
        placeholder="Anything you want your doctor to know? (optional)"
        maxLength={500}
        showCount
        rows={2}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        style={{ marginBottom: 18, borderRadius: 14 }}
      />
      <Button type="primary" size="large" block loading={sending} disabled={mood === null || selfHarm === null} onClick={handleSubmit}>
        Send check-in
      </Button>
    </Card>
  );
};

export default WeeklyCheckIn;
