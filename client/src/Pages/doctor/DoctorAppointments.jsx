import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getDoctorAppointments, updateAppointmentStatus } from "../../api/api";
import moment from "moment";
import { Table, Tag } from "antd";
import toast from "react-hot-toast";
import AssessmentBadge from "../../components/care/AssessmentBadge";
import ChatLink from "../../components/care/ChatLink";
import PatientPlanButton from "../../components/care/PatientPlanButton";
import { Sparkline } from "../../components/care/TrendChart";
import { Link } from "react-router-dom";

// The patient's last few PHQ-9 totals as a tiny line, with the numbers
// (spec story 3, item 2). Only shown once there are two or more.
const TrendCell = ({ record }) => {
  const phq = (record.trend ?? []).map((p) => p.phq9Total);
  return (
    <div className="d-flex align-items-center gap-2">
      {phq.length > 1 ? (
        <>
          <Sparkline points={phq} />
          <small className="text-muted">PHQ-9 {phq.join(" → ")}</small>
        </>
      ) : (
        <small className="text-muted">First visit</small>
      )}
      <Link to={`/doctor/patients/${record.userId}`}>Progress</Link>
    </div>
  );
};

const DoctorAppointments = () => {
  const [appointments, setAppointments] = useState([]);
  const dispatch = useDispatch();

  //Fetch Doctor Appointments
  const fetchDoctorAppointments = async () => {
    try {
      dispatch(showLoading());
      const res = await getDoctorAppointments();
      setAppointments(res.data);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchDoctorAppointments();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  //Handle Status
  const handleStatus = async (record, status) => {
    try {
      const appointmentsId = record._id;
      const data = { appointmentsId, status };
      dispatch(showLoading());
      const response = await updateAppointmentStatus(data);
      if (response.success) {
        toast.success(response.message);
        fetchDoctorAppointments();
      }
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  // Antd table design
  const columns = [
    {
      title: "User Name",
      dataIndex: "name",
      render: (text, record) => <span>{record.userInfo.name}</span>,
    },
    {
      title: "Email",
      dataIndex: "email",
      render: (text, record) => <span>{record.userInfo.email}</span>,
    },
    {
      title: "Date & Time",
      dataIndex: "date",
      render: (text, record) => (
        <span>
          {moment(record.date).format("DD-MM-YYYY")} &nbsp;
          {moment(record.time).format("HH:mm")}
        </span>
      ),
    },
    {
      title: "Check-in",
      dataIndex: "assessment",
      render: (text, record) => <AssessmentBadge assessment={record.assessment} />,
    },
    {
      title: "Trend",
      dataIndex: "trend",
      render: (text, record) => <TrendCell record={record} />,
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (text, record) => (
        <span>
          {text}
          {record.followUpOfId && <Tag className="ms-2" color="green">Follow-up</Tag>}
          {record.referredFromId && <Tag className="ms-2" color="purple">Referral</Tag>}
        </span>
      ),
    },
    {
      title: "Actions",
      dataIndex: "actions",
      render: (text, record) => (
        <div className="d-flex">
          {record.status === "pending" && (
            <div className="d-flex">
              <button
                className="btn btn-success mx-2"
                onClick={() => handleStatus(record, "approved")}
              >
                Approved
              </button>
              <button
                className="btn btn-danger"
                onClick={() => handleStatus(record, "rejected")}
              >
                Reject
              </button>
            </div>
          )}
          <PatientPlanButton bookingId={record._id} />
          <ChatLink booking={record} />
        </div>
      ),
    },
  ];

  return (
    <Layout>
      <div className="table-responsive">
        <h1 className="m-4 text-center">Appointments List</h1>
        <Table
          columns={columns}
          dataSource={appointments}
          rowKey={(record) => record._id}
          scroll={{ x: "max-content" }}
        />
      </div>
    </Layout>
  );
};

export default DoctorAppointments;
