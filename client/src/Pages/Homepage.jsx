import React, { useEffect, useState } from "react";
import { getAllApprovedDoctors } from "../api/api";
import Layout from "../components/Layout";
import { useDispatch, useSelector } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { Button, Input } from "antd";
import { useNavigate } from "react-router-dom";
import DoctorList from "../components/DoctorList";
import { Hero, Empty } from "../components/theme/Blocks";
import patientHomePhoto from "../Assets/photos/home-patient.jpg";
import teamPhoto from "../Assets/photos/home-team.jpg";
import emptyPicture from "../Assets/photos/empty.jpg";

// "Good morning" / "Good afternoon" / "Good evening"
const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

const Homepage = () => {
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState("");
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.user);

  // A doctor does not see their own card: they cannot book themselves.
  const otherDoctors = (doctors || []).filter(
    (doctor) => doctor.userId !== user?._id
  );
  const q = search.trim().toLowerCase();
  const shown = q
    ? otherDoctors.filter((d) => `${d.firstName} ${d.lastName} ${d.specialization} ${d.department}`.toLowerCase().includes(q))
    : otherDoctors;

  //Get all approved doctors
  const fetchAllApprovedDoctors = async () => {
    try {
      dispatch(showLoading());
      const response = await getAllApprovedDoctors();
      setDoctors(response.data);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchAllApprovedDoctors();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  const firstName = user?.name?.split(" ")[0] ?? "";
  const isPatient = user && !user.isDoctor && !user.isAdmin;

  return (
    <Layout>
      {isPatient ? (
        <Hero
          kicker={greeting()}
          title={`Hello ${firstName}, how are you feeling today?`}
          text="Book a visit with a doctor below. Before your visit, you answer two short questionnaires."
          image={patientHomePhoto}
          actions={
            <>
              <Button type="primary" size="large" href="#doctors">
                Book a visit
              </Button>
              <Button size="large" onClick={() => navigate("/my-plan")}>
                Open my plan
              </Button>
            </>
          }
        />
      ) : (
        <Hero
          kicker={greeting()}
          title={`Hello ${firstName}`}
          text={
            user?.isAdmin
              ? "Approve doctors, watch open alerts and keep an eye on safety."
              : "Your appointments, chat summaries and alerts are in the menu."
          }
          image={teamPhoto}
          actions={
            user?.isAdmin ? (
              <Button type="primary" size="large" onClick={() => navigate("/admin/safety")}>
                Open the safety dashboard
              </Button>
            ) : (
              <Button type="primary" size="large" onClick={() => navigate("/doctor/appointments")}>
                Open my appointments
              </Button>
            )
          }
        />
      )}

      <div className="sh-head" id="doctors">
        <div>
          <h1 style={{ fontSize: 22 }}>Doctors you can book</h1>
          <p>{otherDoctors.length} doctors</p>
        </div>
        <Input
          allowClear
          prefix={<i className="ri-search-line" style={{ color: "var(--sh-muted)" }}></i>}
          placeholder="Search by name or specialty"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 280, borderRadius: 999 }}
        />
      </div>
      {shown.length > 0 ? (
        <div className="sh-docs">
          {shown.map((doctor) => (
            <DoctorList key={doctor._id} doctor={doctor} />
          ))}
        </div>
      ) : (
        <div className="sh-card">
          <Empty image={emptyPicture} title="No doctors found" text={q ? "Try another name or specialty." : "No doctors are available yet."} />
        </div>
      )}
    </Layout>
  );
};

export default Homepage;
