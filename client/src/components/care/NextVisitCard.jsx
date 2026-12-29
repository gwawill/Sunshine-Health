import React, { useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { Button, Popconfirm, Segmented, Select, Tag } from "antd";
import { Card } from "../theme/Blocks";
import { DateField, TimeField } from "../theme/Pickers";
import moment from "moment";
import toast from "react-hot-toast";
import { getAllApprovedDoctors } from "../../api/api";
import { bookFollowUp, cancelReferral, referPatient } from "../../api/care";

// On the review page, after approval: the doctor books the next visit
// with themselves, or refers the patient to another doctor (spec story 9).
// A referral has no time: the patient picks it (spec B16).

const STATUS_COLOURS = { pending: "gold", approved: "green", rejected: "red", completed: "blue", missed: "default" };

// A referral that still waits for the patient to pick a time (spec B17).
const isWaiting = (v) => v.kind === "referral" && !v.startAt && v.referralConfirmed === false && v.status === "pending";

const VisitLine = ({ v, onCancel }) => (
  <li className="mb-1">
    {v.kind === "follow-up" ? "Follow-up" : `Referral to Dr. ${v.doctor.firstName} ${v.doctor.lastName} (${v.doctor.specialization})`}{" "}
    {v.startAt ? (
      <>
        on <b>{moment(v.startAt).format("DD-MM-YYYY HH:mm")}</b>
      </>
    ) : (
      "(the patient picks the time)"
    )}{" "}
    <Tag color={STATUS_COLOURS[v.status]}>{v.status}</Tag>
    {v.referralConfirmed === false && <Tag>waiting for the patient</Tag>}
    {isWaiting(v) && (
      <Popconfirm
        title="Cancel this referral?"
        description="The patient is told. Then you can book a follow-up or refer again."
        okText="Cancel referral"
        cancelText="Keep it"
        onConfirm={() => onCancel(v)}
      >
        <Button size="small" danger type="link" style={{ paddingInline: 4 }}>
          Cancel referral
        </Button>
      </Popconfirm>
    )}
  </li>
);

// bookingId: the visit that is over. nextVisits: already booked from it.
// suggestedDate: "YYYY-MM-DD", from the approved plan.
const NextVisitCard = ({ bookingId, nextVisits, suggestedDate, onBooked }) => {
  const { user } = useSelector((state) => state.user);
  const [kind, setKind] = useState("follow-up");
  const [date, setDate] = useState(suggestedDate ?? "");
  const [time, setTime] = useState("10:00");
  const [doctors, setDoctors] = useState([]);
  const [specialization, setSpecialization] = useState(null);
  const [doctorId, setDoctorId] = useState(null);
  const [sending, setSending] = useState(false);

  const open = nextVisits.some((v) => v.status === "pending" || v.status === "approved");

  useEffect(() => {
    if (kind !== "referral" || doctors.length > 0) return;
    getAllApprovedDoctors()
      // Not the doctor themselves.
      .then((res) => setDoctors(res.data.filter((d) => d.userId !== user?._id)))
      .catch(() => toast.error("Could not load the doctors."));
  }, [kind, doctors.length, user]);

  const specializations = useMemo(() => [...new Set(doctors.map((d) => d.specialization))].sort(), [doctors]);
  const matching = doctors.filter((d) => d.specialization === specialization);

  const handleCancel = async (v) => {
    try {
      const res = await cancelReferral(v.id);
      toast.success(res.message);
      onBooked();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not cancel the referral.");
    }
  };

  const handleBook = async () => {
    try {
      setSending(true);
      const res =
        kind === "follow-up"
          ? await bookFollowUp(bookingId, { date: moment(date, "YYYY-MM-DD").format("DD-MM-YYYY"), time })
          : await referPatient(bookingId, { doctorId });
      toast.success(res.message);
      onBooked();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not book the next visit.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Card icon="ri-calendar-check-line" tone="gold" title="Next visit" sub="Book a follow-up with you, or refer to another doctor">
      {nextVisits.length > 0 && (
        <ul className="mb-2">
          {nextVisits.map((v) => (
            <VisitLine key={v.id} v={v} onCancel={handleCancel} />
          ))}
        </ul>
      )}
      {open ? (
        <p className="text-muted mb-0">
          {nextVisits.some(isWaiting)
            ? "Waiting for the patient to pick a time. If they do not, you can cancel the referral."
            : "The next visit is booked."}
        </p>
      ) : (
        <>
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { label: "Follow-up with me", value: "follow-up" },
              { label: "Refer to another doctor", value: "referral" },
            ]}
            style={{ marginBottom: 14, borderRadius: 999, padding: 4 }}
          />

          {kind === "referral" && (
            <div className="d-flex flex-wrap gap-2 mb-3">
              <Select
                placeholder="Specialization"
                style={{ minWidth: 200 }}
                value={specialization}
                onChange={(v) => {
                  setSpecialization(v);
                  setDoctorId(null);
                }}
                options={specializations.map((s) => ({ value: s, label: s }))}
              />
              <Select
                placeholder="Doctor"
                style={{ minWidth: 220 }}
                value={doctorId}
                disabled={!specialization}
                onChange={setDoctorId}
                options={matching.map((d) => ({ value: d._id, label: `Dr. ${d.firstName} ${d.lastName}` }))}
              />
            </div>
          )}

          {kind === "follow-up" && (
            <div className="d-flex flex-wrap gap-2 mb-3">
              <DateField id="next-visit-date" style={{ maxWidth: 200 }} value={date || null} minDate={moment().format("YYYY-MM-DD")} onChange={(d) => setDate(d ?? "")} />
              <TimeField id="next-visit-time" aria-label="Time" style={{ maxWidth: 160 }} value={time} onChange={setTime} />
            </div>
          )}
          <p style={{ color: "var(--sh-muted)" }}>
            {kind === "follow-up"
              ? "The visit is booked as approved, and the patient is told."
              : "The patient picks a time and confirms. Then the new doctor sees the request."}
          </p>
          <Button type="primary" size="large" loading={sending} disabled={kind === "follow-up" ? !date || !time : !doctorId} onClick={handleBook}>
            {kind === "follow-up" ? "Book follow-up" : "Make referral"}
          </Button>
        </>
      )}
    </Card>
  );
};

export default NextVisitCard;
