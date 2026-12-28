import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getDoctorAppointments, updateAppointmentStatus } from "../../api/api";
import moment from "moment";
import { Button, Segmented, Table } from "antd";
import { Avatar, Empty, PageHeader, Stat, StatusTag, Tag } from "../../components/theme/Blocks";
import appointmentsPicture from "../../Assets/photos/appointments.jpg";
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
  const up = phq.length > 1 && phq[phq.length - 1] > phq[0];
  return (
    <div className="d-flex align-items-center gap-2">
      {phq.length > 1 ? (
        <>
          <Sparkline points={phq} color={up ? "#c81e1e" : "#0f766e"} max={Math.max(...phq, 1)} />
          <small style={{ color: "var(--sh-muted)", whiteSpace: "nowrap" }}>{phq.join(" → ")}</small>
        </>
      ) : (
        <small style={{ color: "var(--sh-muted)" }}>First visit</small>
      )}
    </div>
  );
};

const DoctorAppointments = () => {
  const [appointments, setAppointments] = useState([]);
  const [view, setView] = useState("all");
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
      title: "Patient",
      dataIndex: "name",
      render: (text, record) => (
        <div className="sh-who">
          <Avatar name={record.userInfo.name} />
          <span>
            {/* The name opens the patient's progress page (spec story 11). */}
            <Link to={`/doctor/patients/${record.userId}`} title="Open this patient's progress">
              {record.userInfo.name}
            </Link>
            <small>{record.userInfo.email}</small>
          </span>
        </div>
      ),
    },
    {
      title: "Date and time",
      dataIndex: "date",
      render: (text, record) => (
        <span style={{ whiteSpace: "nowrap" }}>
          {moment(record.date).format("DD MMM")} · {moment(record.time).format("HH:mm")}
        </span>
      ),
    },
    {
      title: "Check-in",
      dataIndex: "assessment",
      render: (text, record) => <AssessmentBadge assessment={record.assessment} showDate={false} stacked />,
    },
    {
      title: "Trend (PHQ-9)",
      dataIndex: "trend",
      render: (text, record) => <TrendCell record={record} />,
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
      title: "Actions",
      dataIndex: "actions",
      render: (text, record) => (
        <div className="sh-actions" style={{ gap: 6, flexWrap: "nowrap" }}>
          {record.status === "pending" && (
            <>
              <Button size="small" type="primary" style={{ background: "var(--sh-teal)" }} onClick={() => handleStatus(record, "approved")}>
                Accept
              </Button>
              <Button size="small" danger onClick={() => handleStatus(record, "rejected")}>
                Reject
              </Button>
            </>
          )}
          <PatientPlanButton bookingId={record._id} />
          <ChatLink booking={record} />
        </div>
      ),
    },
  ];

  // Small summary from the list itself.
  const isToday = (b) => b.startAt && moment(b.startAt).isSame(moment(), "day");
  const pending = appointments.filter((b) => b.status === "pending");
  const today = appointments.filter((b) => b.status === "approved" && isToday(b));
  const highRisk = appointments.filter((b) => ["pending", "approved"].includes(b.status) && b.assessment?.highRisk);
  const shown = view === "pending" ? pending : view === "today" ? today : appointments;

  return (
    <Layout>
      <PageHeader
        title="Appointments"
        subtitle="New requests, upcoming visits and past ones."
        actions={
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { label: "All", value: "all" },
              { label: `Pending · ${pending.length}`, value: "pending" },
              { label: `Today · ${today.length}`, value: "today" },
            ]}
            style={{ borderRadius: 999, padding: 4 }}
          />
        }
      />
      <div className="sh-stats">
        <Stat icon="ri-inbox-line" tone="gold" value={pending.length} label="New requests" />
        <Stat icon="ri-calendar-event-line" value={today.length} label="Visits today" />
        <Stat icon="ri-error-warning-line" tone="red" value={highRisk.length} label="Upcoming with a high-risk check-in" />
      </div>
      {shown.length > 0 ? (
        <Table className="sh-table" columns={columns} dataSource={shown} rowKey={(record) => record._id} scroll={{ x: "max-content" }} />
      ) : (
        <div className="sh-card">
          <Empty image={appointmentsPicture} title="Nothing here" text={view === "all" ? "No appointments yet." : "No appointments in this view."} />
        </div>
      )}
    </Layout>
  );
};

export default DoctorAppointments;
