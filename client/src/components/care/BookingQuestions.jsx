import React, { useEffect, useState } from "react";
import { Button, Modal } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import AssessmentForm from "./AssessmentForm";
import CrisisBanner from "./CrisisBanner";
import { attachBookingAssessment, getCurrentAssessment } from "../../api/care";

// Fresh PHQ-9 and GAD-7 answers for an upcoming visit (spec story 9, item 4).
// Answers count for 14 days, so they can be given from 14 days before.

const BookingQuestions = ({ booking, onDone }) => {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(undefined); // undefined = loading
  const [crisis, setCrisis] = useState(false);

  const opensOn = moment(booking.startAt).subtract(14, "days");
  const usable = current && moment(current.validUntil).isSameOrAfter(booking.startAt);

  useEffect(() => {
    if (!open) return;
    getCurrentAssessment()
      .then((res) => setCurrent(res.data))
      .catch(() => setCurrent(null));
  }, [open]);

  const attach = async (assessment) => {
    try {
      const res = await attachBookingAssessment(booking._id, assessment.id);
      toast.success(res.message);
      // High risk: keep the window open, so the crisis line stays in view.
      if (assessment.highRisk) setCrisis(true);
      else setOpen(false);
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not save your answers.");
    }
  };

  if (moment().isBefore(opensOn)) {
    return <small className="text-muted">Questions open on {opensOn.format("DD-MM-YYYY")}</small>;
  }

  return (
    <>
      <Button size="small" onClick={() => setOpen(true)}>
        Fill in your questions
      </Button>
      <Modal open={open} title="Questions before your visit" footer={null} width={760} onCancel={() => setOpen(false)} destroyOnClose>
        {crisis ? (
          <>
            <CrisisBanner />
            <p>Thank you. Your doctor will see your answers before the visit.</p>
            <Button onClick={() => setOpen(false)}>Close</Button>
          </>
        ) : current === undefined ? null : usable ? (
          <>
            <p>You answered these questions on {moment(current.createdAt).format("DD-MM-YYYY")}. They are still recent enough for this visit.</p>
            <Button type="primary" onClick={() => attach(current)}>
              Use these answers
            </Button>
          </>
        ) : (
          <AssessmentForm onSubmitted={attach} />
        )}
      </Modal>
    </>
  );
};

export default BookingQuestions;
