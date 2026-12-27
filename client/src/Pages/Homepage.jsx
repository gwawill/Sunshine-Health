import React, { useEffect, useState } from "react";
import { getAllApprovedDoctors } from "../api/api";
import Layout from "../components/Layout";
import { useDispatch, useSelector } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import { Row } from "antd";
import DoctorList from "../components/DoctorList";

const Homepage = () => {
  const [doctors, setDoctors] = useState([]);
  const dispatch = useDispatch();
  const { user } = useSelector((state) => state.user);

  // A doctor does not see their own card: they cannot book themselves.
  const otherDoctors = (doctors || []).filter(
    (doctor) => doctor.userId !== user?._id
  );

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
  return (
    <>
      <Layout>
        <h1 className="text-center mb-3">Doctors List</h1>
        <Row>
          {otherDoctors.map((doctor) => <DoctorList key={doctor._id} doctor={doctor} />)}
        </Row>
      </Layout>
    </>
  );
};

export default Homepage;
