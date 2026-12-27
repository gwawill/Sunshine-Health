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
import { DatePicker, TimePicker } from "antd";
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

  return (
    <Layout>
      <div className="container mt-4">
        <h1 className="text-center mb-5">Booking Page</h1>
        {/* High risk: show the crisis line at once (spec rule A5) */}
        {assessment?.highRisk && <CrisisBanner />}
        {doctor && (
          <div className="card w-100 mt-3">
            <div className="card-body">
              <h3 className="card-title text-center">
                Dr. {doctor.firstName} {doctor.lastName}
              </h3>
              <p className="card-text">
                <b>Fees:</b> <i>₹ {doctor.feePerConsultation}</i>
              </p>
              <p className="card-text">
                <b>Experience:</b> <i>{doctor.experience} Years</i>
              </p>
              <p className="card-text">
                <b>Timings:</b>{" "}
                <i>
                  {doctor.timings?.[0]} - {doctor.timings?.[1]}
                </i>
              </p>
              <p className="card-text">
                <b>Specialization:</b> <i>{doctor.specialization}</i>
              </p>
              <div className="d-flex flex-column">
                <DatePicker
                  aria-required={"true"}
                  className="mb-2"
                  format={"DD-MM-YYYY"}
                  onChange={(value) => setDate(value.format("DD-MM-YYYY"))}
                  disabledDate={(current) =>
                    current && current < moment().startOf("day")
                  }
                />

                <TimePicker
                  aria-required={"true"}
                  className="mb-2"
                  format={"HH:mm"}
                  onChange={(time) => setTime(time.format("HH:mm"))}
                />
                <button
                  className="btn btn-primary"
                  onClick={handleAvailability}
                >
                  Check Availability
                </button>

                {isAvailable && assessment && (
                  <button
                    className="btn btn-success mt-2"
                    onClick={handleBooking}
                  >
                    Book Now
                  </button>
                )}
                {isAvailable && assessment === null && (
                  <p className="mt-2 text-muted">
                    Please finish the short check-in below, then book.
                  </p>
                )}
                {assessment && (
                  <p className="mt-3 mb-0 text-muted">
                    Check-in done on{" "}
                    {moment(assessment.createdAt).format("DD-MM-YYYY")}. You
                    can use it until{" "}
                    {moment(assessment.validUntil).format("DD-MM-YYYY")}.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
        {/* No check-in in the last 14 days: show the form (spec story 1) */}
        {assessment === null && <AssessmentForm onSubmitted={setAssessment} />}
      </div>
    </Layout>
  );
};

export default BookingPage;
