import React, { useState } from "react";
import { Button, Modal } from "antd";
import moment from "moment";
import toast from "react-hot-toast";
import { DateField, TimeField } from "../theme/Pickers";
import { confirmReferral } from "../../api/care";

// A referral has no time yet. The patient picks it here and confirms
// (spec B16). Then the new doctor sees the request.

const PickReferralTime = ({ booking, onDone }) => {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [sending, setSending] = useState(false);

  const doctor = booking.doctorInfo ?? {};
  const [from, to] = Array.isArray(doctor.timings) ? doctor.timings : [];

  const handleConfirm = async () => {
    try {
      setSending(true);
      const res = await confirmReferral(booking._id, { date: moment(date, "YYYY-MM-DD").format("DD-MM-YYYY"), time });
      toast.success(res.message);
      setOpen(false);
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not confirm.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Button size="small" type="primary" onClick={() => setOpen(true)}>
        Pick a time
      </Button>
      <Modal open={open} title="Pick a time for your referral" footer={null} onCancel={() => setOpen(false)} destroyOnClose>
        <p className="mb-1">
          Dr. {doctor.firstName} {doctor.lastName}
          {doctor.specialization && <span style={{ color: "var(--sh-muted)" }}> · {doctor.specialization}</span>}
        </p>
        {from && to && (
          <p style={{ color: "var(--sh-muted)" }}>
            <i className="ri-time-line"></i> Working hours: {from}–{to}
          </p>
        )}
        <div className="d-flex flex-wrap gap-2 mb-3">
          <DateField id="referral-date" style={{ maxWidth: 200 }} value={date || null} minDate={moment().format("YYYY-MM-DD")} onChange={(d) => setDate(d ?? "")} />
          <TimeField id="referral-time" aria-label="Time" style={{ maxWidth: 160 }} value={time || undefined} onChange={setTime} />
        </div>
        <p style={{ color: "var(--sh-muted)" }}>The new doctor will then see your request, and accept or reject it.</p>
        <Button type="primary" loading={sending} disabled={!date || !time} onClick={handleConfirm}>
          Confirm referral
        </Button>
      </Modal>
    </>
  );
};

export default PickReferralTime;
