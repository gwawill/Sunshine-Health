import React, { useEffect, useState } from "react";
import Layout from "../components/Layout";
import {
  bookingAppointment,
  bookingAvailability,
  getDoctorById,
} from "../api/api";
import { useNavigate, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import toast from "react-hot-toast";
import { Button } from "antd";
import { DateField, TimeField } from "../components/theme/Pickers";
import { Card, PageHeader, Tag, initials } from "../components/theme/Blocks";
import calendarPicture from "../Assets/photos/booking.jpg";
import moment from "moment";
import { getCurrentAssessment } from "../api/care";
import AssessmentForm from "../components/care/AssessmentForm";
import CrisisBanner from "../components/care/CrisisBanner";

const BookingPage = () => {
  const params = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.user);

  const [doctor, setDoctor] = useState([]);
  const [date, setDate] = useState();
  const [time, setTime] = useState();
  const [isAvailable, setIsAvailable] = useState(false);
  // undefined = still loading, null = none in the last 14 days
  const [assessment, setAssessment] = useState(undefined);
  // true while the patient answers the questions again
  const [redo, setRedo] = useState(false);

  //Fetching my assessment from the last 14 days (spec story 1)
  const fetchCurrentAssessment = async () => {
    try {
      const response = await getCurrentAssessment();
      setAssessment(response.data);
    } catch (err) {
      setAssessment(null);
      toast.error(err.response?.data?.message || "Could not load your check-in.");
    }
  };

  //Fetching doctor
  const fetchDoctorById = async () => {
    try {
      dispatch(showLoading());
      const response = await getDoctorById({ doctorId: params.doctorId });
      dispatch(hideLoading());
      setDoctor(response.data);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  // Booking appointments
  const handleBooking = async () => {
    const data = {
      doctorId: params.doctorId,
      userId: user._id,
      doctorInfo: doctor,
      userInfo: user,
      date: date,
      time: time,
      assessmentId: assessment?.id,
    };
    try {
      dispatch(showLoading());
      const res = await bookingAppointment(data);
      dispatch(hideLoading());
      toast.success(res.message);
      navigate("/");
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Booking failed.");
      // The check-in may have just run out. Load it again, so the form shows.
      if (err.response?.status === 422) fetchCurrentAssessment();
    }
  };

  //
  const handleAvailability = async () => {
    const data = { doctorId: params.doctorId, date, time };
    try {
      dispatch(showLoading());
      const res = await bookingAvailability(data);
      console.log(res);
      dispatch(hideLoading());
      if (res.success) {
        setIsAvailable(true);
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchDoctorById();
    fetchCurrentAssessment();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const doctorName = doctor?.firstName ? `${doctor.firstName} ${doctor.lastName}` : "";

  return (
    <Layout>
      <PageHeader
        title="Book a visit"
        subtitle={doctorName ? `With Dr. ${doctorName} · ${doctor.specialization}` : "Loading the doctor…"}
        actions={
          <div className="sh-actions">
            <Tag tone={assessment ? "ok" : "wait"} icon={assessment ? "ri-check-line" : "ri-questionnaire-line"}>
              1 · Questions {assessment ? "done" : "to do"}
            </Tag>
            <Tag tone={isAvailable ? "ok" : "info"} icon={isAvailable ? "ri-check-line" : "ri-time-line"}>
              2 · Time {isAvailable ? "free" : "to pick"}
            </Tag>
          </div>
        }
      />
      {/* High risk: show the crisis line at once (spec rule A5) */}
      {assessment?.highRisk && <CrisisBanner />}

      <div className="sh-grid2">
        <div className="sh-col">
          {doctorName && (
            <Card>
              <div className="sh-who">
                <div className="sh-av-sq" style={{ background: "var(--sh-main)" }}>
                  {initials(doctorName)}
                </div>
                <div>
                  <h3 style={{ fontSize: 18, margin: 0 }}>Dr. {doctorName}</h3>
                  <Tag tone="info">{doctor.specialization}</Tag>
                </div>
              </div>
              <div className="sh-doc-meta" style={{ marginTop: 12 }}>
                <span>
                  <i className="ri-award-line"></i>
                  {doctor.experience} years
                </span>
                <span>
                  <i className="ri-time-line"></i>
                  {doctor.timings?.[0]}–{doctor.timings?.[1]}
                </span>
                <span>
                  <i className="ri-wallet-3-line"></i>${doctor.feePerConsultation}
                </span>
              </div>
            </Card>
          )}
          {/* No check-in in the last 14 days: show the form (spec story 1) */}
          {assessment === null && <AssessmentForm onSubmitted={setAssessment} />}
          {/* Answer again within the 14 days. The new answers count for this
              booking and later ones. Bookings already made keep their answers. */}
          {assessment && redo && (
            <>
              <div className="sh-actions">
                <Button onClick={() => setRedo(false)}>Keep my answers from {moment(assessment.createdAt).format("DD-MM-YYYY")}</Button>
              </div>
              <AssessmentForm
                onSubmitted={(fresh) => {
                  setAssessment(fresh);
                  setRedo(false);
                }}
              />
            </>
          )}
          {assessment && !redo && (
            <Card
              icon="ri-questionnaire-line"
              tone="teal"
              title="Your answers are ready"
              sub={`Answered ${moment(assessment.createdAt).format("DD-MM-YYYY")} · valid until ${moment(assessment.validUntil).format("DD-MM-YYYY")}`}
              extra={
                <Button size="small" onClick={() => setRedo(true)}>
                  Answer again
                </Button>
              }
            >
              <div className="sh-actions">
                <Tag tone="grey">
                  PHQ-9 {assessment.phq9Total} · {assessment.phq9Label}
                </Tag>
                <Tag tone="grey">
                  GAD-7 {assessment.gad7Total} · {assessment.gad7Label}
                </Tag>
              </div>
            </Card>
          )}
        </div>

        <div className="sh-col">
          <Card icon="ri-calendar-schedule-line" tone="gold" title="Pick a time" sub="Visits last 60 minutes">
            <div className="sh-form2" style={{ gap: 12 }}>
              <DateField
                id="booking-date"
                aria-required="true"
                minDate={moment().format("YYYY-MM-DD")}
                value={date ? moment(date, "DD-MM-YYYY").format("YYYY-MM-DD") : null}
                onChange={(value) => {
                  setDate(value ? moment(value, "YYYY-MM-DD").format("DD-MM-YYYY") : undefined);
                  setIsAvailable(false);
                }}
              />
              <TimeField
                id="booking-time"
                aria-label="Time"
                value={time}
                // Today: only times that have not passed yet.
                isDisabled={(t) => !!date && date === moment().format("DD-MM-YYYY") && t <= moment().format("HH:mm")}
                onChange={(value) => {
                  setTime(value ?? undefined);
                  setIsAvailable(false);
                }}
              />
            </div>
            {isAvailable && (
              <div className="sh-good" style={{ marginTop: 14 }}>
                <i className="ri-checkbox-circle-fill" style={{ color: "var(--sh-teal)", fontSize: 18 }}></i>
                <span>
                  <b>This time is free.</b> {assessment ? "You can book it now." : "Please finish the questions, then book."}
                </span>
              </div>
            )}
            <div className="sh-actions" style={{ marginTop: 14 }}>
              <Button size="large" onClick={handleAvailability} disabled={!date || !time}>
                Check availability
              </Button>
              {isAvailable && assessment && (
                <Button type="primary" size="large" onClick={handleBooking} style={{ flex: 1 }}>
                  Book appointment
                </Button>
              )}
            </div>
          </Card>
          <img src={calendarPicture} alt="" className="sh-photo" />
        </div>
      </div>
    </Layout>
  );
};

export default BookingPage;
