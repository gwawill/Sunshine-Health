import React, { useState } from "react";
import { Button, Empty, Modal } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import AssessmentBadge from "./AssessmentBadge";
import { getBookingPlan } from "../../api/care";

// For the booked doctor, also a new doctor after a referral: the patient's
// current plan and this booking's scores (spec story 9, item 3).

const PARTS = [
  ["goals", "Goals"],
  ["patientTasks", "Tasks for the patient"],
  ["careSteps", "Care steps"],
  ["warningSigns", "Warning signs"],
];

const PatientPlanButton = ({ bookingId }) => {
  const [data, setData] = useState(null);

  const handleOpen = async () => {
    try {
      const res = await getBookingPlan(bookingId);
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not load the plan.");
    }
  };

  return (
    <>
      <Button size="small" className="mx-2" onClick={handleOpen}>
        Plan
      </Button>
      <Modal
        open={Boolean(data)}
        title={data?.access === "former" ? "The patient's plan from your time of care" : "The patient's current plan"}
        footer={null}
        onCancel={() => setData(null)}
      >
        {data && (
          <>
            <div className="mb-3">
              <b>Scores for this booking:</b> <AssessmentBadge assessment={data.assessment} />
            </div>
            {data.plan ? (
              <>
                <p className="text-muted">
                  Version {data.plan.version}, approved {moment(data.plan.approvedAt).format("DD-MM-YYYY")}
                  {data.shownUntil &&
                    `. The patient moved to another doctor on ${moment(data.shownUntil).format("DD-MM-YYYY")}; newer plans are not shown.`}
                </p>
                {PARTS.map(([key, label]) => (
                  <div key={key} className="mb-2">
                    <b>{label}</b>
                    <ul className="mb-1">
                      {data.plan[key].map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
                <div>
                  <b>Next appointment:</b> {moment(data.plan.nextAppointmentDate).format("DD-MM-YYYY")}
                </div>
              </>
            ) : (
              // Spec B12: a doctor who never treated the patient does not see their plan.
              <Empty
                description={
                  data.access === "never"
                    ? "You have not treated this patient, so their plan is not shown."
                    : "This patient has no approved plan yet."
                }
              />
            )}
          </>
        )}
      </Modal>
    </>
  );
};

export default PatientPlanButton;
