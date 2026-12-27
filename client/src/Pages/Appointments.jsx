import React, { useEffect, useState } from "react";
import Layout from "../components/Layout";
import { getUserAppointments } from "../api/api";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
import moment from "moment";
import { Button, Popconfirm, Table, Tag } from "antd";
import toast from "react-hot-toast";
import ChatLink from "../components/care/ChatLink";
import BookingQuestions from "../components/care/BookingQuestions";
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

  // Confirm a referral (T19). Then the new doctor sees the request.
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
      title: "Doctor Name",
      dataIndex: "name",
      render: (text, record) => (
        <span>
          {record.doctorInfo.firstName} {record.doctorInfo.lastName}
        </span>
      ),
    },
    {
      title: "Department",
      dataIndex: "department",
      render: (text, record) => <span>{record.doctorInfo.department}</span>,
    },
    {
      title: "Experience",
      dataIndex: "experience",
      render: (text, record) => <span>{record.doctorInfo.experience}</span>,
    },
    {
      title: "Phone",
      dataIndex: "phone",
      render: (text, record) => <span>{record.doctorInfo.phoneNumber}</span>,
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
        <div className="d-flex flex-column gap-1 align-items-start">
          {record.referralConfirmed === false && record.status === "pending" && (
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
      <div className="table-responsive">
        <h1 className="m-4 text-center">Appointments List</h1>
        <Table
          className="mt-3"
          columns={columns}
          dataSource={appointments}
          rowKey={(record) => record._id}
          scroll={{ x: "max-content" }}
        />
      </div>
    </Layout>
  );
};

export default Appointments;
