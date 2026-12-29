import React, { useEffect, useState } from "react";
import Layout from "../components/Layout";
import { getUserAppointments } from "../api/api";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import moment from "moment";
import { Button, Popconfirm, Table } from "antd";
import { Avatar, Empty, PageHeader, StatusTag, Tag } from "../components/theme/Blocks";
import appointmentsPicture from "../Assets/photos/appointments.jpg";
import emptyPicture from "../Assets/photos/empty.jpg";
import toast from "react-hot-toast";
import ChatLink from "../components/care/ChatLink";
import BookingQuestions from "../components/care/BookingQuestions";
import PickReferralTime from "../components/care/PickReferralTime";
import { confirmReferral } from "../api/care";

const Appointments = () => {
  const [appointments, setAppointments] = useState([]);
  const dispatch = useDispatch();

  // Fetch User Appointments
  const fetchUserAppointments = async () => {
    try {
      dispatch(showLoading());
      const res = await getUserAppointments();
      setAppointments(res.data);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchUserAppointments();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  // Confirm a referral made before B16, which already has a time (T19).
  // A new referral has no time: the patient picks it first (spec B16).
  const handleConfirm = async (record) => {
    try {
      const res = await confirmReferral(record._id);
      toast.success(res.message);
      fetchUserAppointments();
    } catch (err) {
      toast.error(err.response?.data?.message || "Could not confirm.");
    }
  };

  //Create antd table
  const columns = [
    {
      title: "Doctor",
      dataIndex: "name",
      render: (text, record) => (
        <div className="sh-who">
          <Avatar name={`${record.doctorInfo.firstName} ${record.doctorInfo.lastName}`} />
          <span>
            Dr. {record.doctorInfo.firstName} {record.doctorInfo.lastName}
            <small>{record.doctorInfo.specialization || record.doctorInfo.department}</small>
          </span>
        </div>
      ),
    },
    {
      title: "Phone",
      dataIndex: "phone",
      render: (text, record) => <span>{record.doctorInfo.phoneNumber}</span>,
    },
    {
      title: "Date and time",
      dataIndex: "date",
      render: (text, record) =>
        record.date ? (
          <span style={{ whiteSpace: "nowrap" }}>
            {moment(record.date).format("DD MMM YYYY")} · {moment(record.time).format("HH:mm")}
          </span>
        ) : (
          <span style={{ color: "var(--sh-muted)", whiteSpace: "nowrap" }}>Time not picked yet</span>
        ),
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (text, record) => (
        <div className="sh-actions" style={{ gap: 6 }}>
          <StatusTag status={text} />
          {record.followUpOfId && <Tag tone="info">Follow-up</Tag>}
          {record.referredFromId && <Tag tone="info">Referral</Tag>}
        </div>
      ),
    },
    {
      title: "Before your visit",
      dataIndex: "actions",
      render: (text, record) => (
        <div className="d-flex flex-column gap-1 align-items-start">
          {record.referralConfirmed === false && record.status === "pending" && !record.date && (
            <PickReferralTime booking={record} onDone={fetchUserAppointments} />
          )}
          {record.referralConfirmed === false && record.status === "pending" && record.date && (
            <Popconfirm
              title="Confirm this referral?"
              description="The new doctor will then see your request."
              okText="Confirm"
              onConfirm={() => handleConfirm(record)}
            >
              <Button size="small" type="primary">Confirm referral</Button>
            </Popconfirm>
          )}
          {record.needsQuestions && <BookingQuestions booking={record} onDone={fetchUserAppointments} />}
          {!(record.referralConfirmed === false && record.status === "pending") && !record.needsQuestions && (
            <span style={{ color: "var(--sh-muted)" }}>—</span>
          )}
        </div>
      ),
    },
    {
      title: "Chat",
      dataIndex: "chat",
      render: (text, record) => <ChatLink booking={record} />,
    },
  ];

  return (
    <Layout>
      <PageHeader title="My appointments" subtitle="Your visits, past and upcoming." image={appointmentsPicture} />
      {appointments.length > 0 ? (
        <Table
          className="sh-table"
          columns={columns}
          dataSource={appointments}
          rowKey={(record) => record._id}
          scroll={{ x: "max-content" }}
        />
      ) : (
        <div className="sh-card">
          <Empty image={emptyPicture} title="No appointments yet" text="Book a visit with a doctor from the home page." />
        </div>
      )}
    </Layout>
  );
};

export default Appointments;
