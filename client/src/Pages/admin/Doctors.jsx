import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { changeAccountStatus, getAllDoctor } from "../../api/api";
import { Button, Segmented, Table } from "antd";
import { Avatar, PageHeader, StatusTag } from "../../components/theme/Blocks";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import toast from "react-hot-toast";

const Doctors = () => {
  const [doctors, setDoctors] = useState([]);
  const [view, setView] = useState("all");
  const dispatch = useDispatch();

  //Fetch all doctors req
  const fetchAllDoctors = async () => {
    try {
      dispatch(showLoading());
      const res = await getAllDoctor();
      dispatch(hideLoading());

      if (res.success) {
        setDoctors(res.data);
      }
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  //Change Doctor account status
  const handleAccountStatus = async (record, status) => {
    try {
      dispatch(showLoading());
      const res = await changeAccountStatus(record._id, status);
      toast.success(res.message);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchAllDoctors();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  //Antd Table
  const columns = [
    {
      title: "Name",
      dataIndex: "name",
      render: (text, record) => (
        <div className="sh-who">
          <Avatar name={`${record.firstName} ${record.lastName}`} />
          <span>
            Dr. {record.firstName} {record.lastName}
            <small>{record.specialization}</small>
          </span>
        </div>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (status) => <StatusTag status={status} />,
    },
    {
      title: "Phone",
      dataIndex: "phoneNumber",
    },
    {
      title: "Department",
      dataIndex: "department",
    },
    {
      title: "Exp",
      dataIndex: "experience",
    },
    {
      title: "Fee",
      dataIndex: "feePerConsultation",
      render: (fee) => `$${fee}`,
    },
    {
      title: "Created",
      dataIndex: "createdAt",
      render: (createdAt) => new Date(createdAt).toLocaleDateString(),
    },
    {
      title: "Actions",
      dataIndex: "actions",
      render: (text, record) =>
        record.status === "pending" ? (
          <Button size="small" type="primary" style={{ background: "var(--sh-teal)" }} onClick={() => handleAccountStatus(record, "approved")}>
            Approve
          </Button>
        ) : (
          <Button size="small" danger>
            Reject
          </Button>
        ),
    },
  ];

  const pending = doctors.filter((d) => d.status === "pending");

  return (
    <Layout>
      <PageHeader
        title="Doctors"
        subtitle="Approve doctor applications."
        actions={
          <Segmented
            value={view}
            onChange={setView}
            options={[
              { label: `All · ${doctors.length}`, value: "all" },
              { label: `Pending · ${pending.length}`, value: "pending" },
            ]}
            style={{ borderRadius: 999, padding: 4 }}
          />
        }
      />
      <Table
        className="sh-table"
        dataSource={view === "pending" ? pending : doctors}
        columns={columns}
        rowKey={(record) => record._id}
        scroll={{ x: "max-content" }}
      />
    </Layout>
  );
};

export default Doctors;
