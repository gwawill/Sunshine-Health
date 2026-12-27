import React, { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { Alert, Checkbox, Empty } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import Layout from "../components/Layout";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { getMyPlan, tickTask } from "../api/care";
import WeeklyCheckIn from "../components/care/WeeklyCheckIn";

// The patient's care plan (spec story 8). Only a plan the doctor has
// approved is ever shown. The patient ticks off tasks each day.

const today = () => moment().format("YYYY-MM-DD");

// How many of the last 7 days (today included) a task was done.
const lastSevenDays = (doneDates) => {
  const since = moment().subtract(6, "days").format("YYYY-MM-DD");
  return doneDates.filter((d) => d >= since && d <= today()).length;
};

const Section = ({ title, items }) => (
  <div className="card p-3 mb-3">
    <h4>{title}</h4>
    <ul className="mb-0">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  </div>
);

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

  return (
    <Layout>
      <div className="container mt-3" style={{ maxWidth: 800 }}>
        <h1 className="text-center mb-1">My care plan</h1>

        {plan === null ? (
          <Empty
            className="mt-5"
            description="You have no care plan yet. After your appointment, your doctor will prepare one for you."
          />
        ) : (
          <>
            <p className="text-center text-muted">
              From Dr. {plan.doctor.firstName} {plan.doctor.lastName} · updated{" "}
              {moment(plan.approvedAt).format("DD-MM-YYYY")}
            </p>

            <WeeklyCheckIn />

            <Section title="Your goals" items={plan.goals} />

            <div className="card p-3 mb-3">
              <h4>Your tasks</h4>
              <p className="text-muted mb-2">Tick each task when you have done it today.</p>
              {plan.tasks.map((task) => {
                const doneToday = task.doneDates.includes(today());
                return (
                  <div key={task.id} className="d-flex justify-content-between align-items-center border-bottom py-2">
                    <Checkbox checked={doneToday} onChange={(e) => handleTick(task, e.target.checked)}>
                      {task.text}
                    </Checkbox>
                    <small className="text-muted ms-2 text-nowrap">
                      {lastSevenDays(task.doneDates)} of the last 7 days
                    </small>
                  </div>
                );
              })}
            </div>

            <Section title="What your doctor will do" items={plan.careSteps} />

            <div className="card p-3 mb-3">
              <h4>Warning signs</h4>
              <ul>
                {plan.warningSigns.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              <Alert
                type="warning"
                showIcon
                message="If you notice these signs, contact your doctor."
                description={
                  <>
                    If you are thinking about suicide or hurting yourself, call or text{" "}
                    <a href="tel:988"><b>988</b></a> now. If you are in danger right now, call{" "}
                    <a href="tel:911"><b>911</b></a>.
                  </>
                }
              />
            </div>

            <div className="card p-3 mb-3">
              <h4>Next appointment</h4>
              <p className="mb-0">
                Your doctor suggests your next appointment around{" "}
                <b>{moment(plan.nextAppointmentDate).format("DD-MM-YYYY")}</b>.
              </p>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
};

export default MyPlan;
