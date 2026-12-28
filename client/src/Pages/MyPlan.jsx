import React, { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { getMyPlan, tickTask } from "../api/care";
import WeeklyCheckIn from "../components/care/WeeklyCheckIn";
import { Avatar, Card, Empty, Hero, Stat, Tag } from "../components/theme/Blocks";
import planPicture from "../Assets/photos/my-plan.jpg";

// The patient's care plan (spec story 8). Only a plan the doctor has
// approved is ever shown. The patient ticks off tasks each day.

const today = () => moment().format("YYYY-MM-DD");
// The last 7 days, oldest first, as "YYYY-MM-DD".
const lastWeek = () => Array.from({ length: 7 }, (_, i) => moment().subtract(6 - i, "days").format("YYYY-MM-DD"));

// How many days in a row (up to today, or up to yesterday if today is not
// finished yet) every task was done.
const streak = (tasks) => {
  if (!tasks.length) return 0;
  const allDone = (day) => tasks.every((t) => t.doneDates.includes(day));
  let n = 0;
  let day = moment();
  if (!allDone(day.format("YYYY-MM-DD"))) day = day.subtract(1, "day");
  while (n < 365 && allDone(day.format("YYYY-MM-DD"))) {
    n++;
    day = day.subtract(1, "day");
  }
  return n;
};

const MyPlan = () => {
  const dispatch = useDispatch();
  const [plan, setPlan] = useState(undefined); // undefined = loading, null = none yet

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    (async () => {
      try {
        dispatch(showLoading());
        const res = await getMyPlan();
        setPlan(res.data);
      } catch (err) {
        setPlan(null);
        toast.error(err.response?.data?.message || "Could not load your plan.");
      } finally {
        dispatch(hideLoading());
      }
    })();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const handleTick = async (task, done) => {
    try {
      const res = await tickTask(task.id, today(), done);
      setPlan((p) => ({
        ...p,
        tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, doneDates: res.data.doneDates } : t)),
      }));
      if (done) toast.success(res.message);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save that.");
    }
  };

  if (plan === undefined) return <Layout />;

  if (plan === null) {
    return (
      <Layout>
        <div className="sh-card">
          <Empty
            image={planPicture}
            title="You have no care plan yet"
            text="After your appointment, your doctor will prepare one for you. You'll get a notification."
          />
        </div>
      </Layout>
    );
  }

  const week = lastWeek();
  const doneToday = plan.tasks.filter((t) => t.doneDates.includes(today())).length;
  const doneThisWeek = plan.tasks.reduce((n, t) => n + week.filter((d) => t.doneDates.includes(d)).length, 0);
  const days = streak(plan.tasks);
  const doctorName = `${plan.doctor.firstName} ${plan.doctor.lastName}`;

  return (
    <Layout>
      <Hero plain image={planPicture} title="My care plan">
        <Tag tone="ok" icon="ri-shield-check-line">
          Approved by your doctor
        </Tag>
        <div className="sh-who" style={{ marginTop: 10, fontWeight: 400, color: "var(--sh-muted)" }}>
          <Avatar name={doctorName} size={30} />
          <span>
            From Dr. {doctorName} · updated {moment(plan.approvedAt).format("DD MMM")} · version {plan.version}
          </span>
        </div>
      </Hero>

      <div className="sh-stats">
        <Stat icon="ri-calendar-event-line" value={moment(plan.nextAppointmentDate).format("DD MMM")} label="Next visit, suggested by your doctor" />
        <Stat icon="ri-fire-line" tone="gold" value={`${days} ${days === 1 ? "day" : "days"}`} label="All tasks done in a row" />
        <Stat icon="ri-checkbox-circle-line" tone="teal" value={`${doneThisWeek} / ${plan.tasks.length * 7}`} label="Tasks done in the last 7 days" />
      </div>

      <div className="sh-grid2">
        <div className="sh-col">
          <Card icon="ri-task-line" tone="gold" title="Today's tasks" sub="Tick each one when it's done · dots show the last 7 days">
            {plan.tasks.map((task) => {
              const done = task.doneDates.includes(today());
              return (
                <div key={task.id} className={`sh-task ${done ? "sh-done" : ""}`}>
                  <button
                    type="button"
                    className={`sh-tick ${done ? "sh-on" : ""}`}
                    aria-pressed={done}
                    aria-label={`Done today: ${task.text}`}
                    onClick={() => handleTick(task, !done)}
                  >
                    {done && <i className="ri-check-line"></i>}
                  </button>
                  <span className="sh-tt">{task.text}</span>
                  <span className="sh-dots" title="The last 7 days">
                    {week.map((d) => (
                      <span key={d} className={task.doneDates.includes(d) ? "sh-d" : ""}></span>
                    ))}
                  </span>
                </div>
              );
            })}
            <div className="sh-prog">
              <div className="sh-bar">
                <i style={{ width: `${plan.tasks.length ? Math.round((doneToday / plan.tasks.length) * 100) : 0}%` }}></i>
              </div>
              <span style={{ color: "var(--sh-muted)", fontSize: 13.5, whiteSpace: "nowrap" }}>
                {doneToday} of {plan.tasks.length} done today
              </span>
            </div>
          </Card>

          <Card icon="ri-flag-2-line" title="Your goals">
            <ul className="sh-list">
              {plan.goals.map((g, i) => (
                <li key={i}>
                  <span className="sh-num">{i + 1}</span>
                  {g}
                </li>
              ))}
            </ul>
          </Card>

          <Card icon="ri-stethoscope-line" tone="teal" title="What your doctor will do">
            <ul className="sh-list">
              {plan.careSteps.map((c, i) => (
                <li key={i}>
                  <span className="sh-num sh-teal">{i + 1}</span>
                  {c}
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="sh-col">
          <WeeklyCheckIn />
          <Card icon="ri-alarm-warning-line" tone="red" title="Warning signs" sub="If you notice these, contact your doctor">
            <ul className="sh-list">
              {plan.warningSigns.map((w, i) => (
                <li key={i}>
                  <span className="sh-dot-red"></span>
                  {w}
                </li>
              ))}
            </ul>
            <div className="sh-crisis" style={{ marginTop: 14 }}>
              <i className="ri-phone-line" style={{ color: "var(--sh-red)", fontSize: 18 }}></i>
              <span>
                <b>Need help now?</b> If you are thinking about suicide or hurting yourself, call or text{" "}
                <a href="tel:988">
                  <b>988</b>
                </a>
                . In danger right now, call{" "}
                <a href="tel:911">
                  <b>911</b>
                </a>
                .
              </span>
            </div>
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default MyPlan;
