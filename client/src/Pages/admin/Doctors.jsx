import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { changeAccountStatus, getAllDoctor, recheckDoctorNpi } from "../../api/api";
import { Button, Popconfirm, Segmented, Table } from "antd";
import { Avatar, PageHeader, StatusTag, Tag } from "../../components/theme/Blocks";
import moment from "moment";
import { LICENSE_TYPES, licenseIsExpired, npiRegistryPage } from "../../utils/provider";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import toast from "react-hot-toast";

// The NPI Registry check (T27), as a colored label.
const NPI_CHECK = {
  match: ["ok", "NPI matches"],
  mismatch: ["high", "Does not match"],
  "not-found": ["high", "NPI not found"],
  error: ["wait", "Could not check"],
};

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
      fetchAllDoctors();
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Could not change the status.");
    }
  };

  //Ask the NPI Registry again (T27)
  const handleRecheck = async (record) => {
    try {
      dispatch(showLoading());
      const res = await recheckDoctorNpi(record._id);
      dispatch(hideLoading());
      if (res.data.npiCheck === "match") toast.success(res.message);
      else toast.error(res.message);
      fetchAllDoctors();
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Could not check the NPI.");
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
      title: "License",
      dataIndex: "licenseNumber",
      render: (number, record) => {
        if (!record.npi) return <span style={{ color: "var(--sh-muted)" }}>Applied before NPI checks</span>;
        // The same day rule as the server (UTC).
        const expired = licenseIsExpired(record.licenseExpiresAt);
        return (
          <span>
            {LICENSE_TYPES[record.licenseType] ?? record.licenseType}
            <small style={{ display: "block", color: "var(--sh-muted)" }}>
              {record.licenseState} {number} · NPI {record.npi}
            </small>
            <small style={{ display: "block", color: expired ? "var(--sh-red)" : "var(--sh-muted)", fontWeight: expired ? 700 : 400 }}>
              {expired ? "Expired" : "Expires"} {moment.utc(record.licenseExpiresAt).format("DD MMM YYYY")}
            </small>
          </span>
        );
      },
    },
    {
      title: "NPI check",
      dataIndex: "npiCheck",
      render: (check, record) =>
        record.npi ? (
          <div style={{ maxWidth: 260, whiteSpace: "normal" }}>
            <Tag tone={NPI_CHECK[check]?.[0] ?? "grey"}>{NPI_CHECK[check]?.[1] ?? "Not checked"}</Tag>
            <small style={{ display: "block", color: "var(--sh-muted)", marginTop: 4 }}>{record.npiCheckNote}</small>
            <div className="sh-actions" style={{ gap: 8, marginTop: 4 }}>
              <a href={npiRegistryPage(record.npi)} target="_blank" rel="noreferrer">
                Open in the NPI Registry
              </a>
              <Button size="small" onClick={() => handleRecheck(record)}>
                Check again
              </Button>
            </div>
            <small style={{ display: "block", color: "var(--sh-muted)" }}>Also check the license on the {record.licenseState} state board's website.</small>
          </div>
        ) : null,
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
          // A doctor whose NPI did not match: the admin confirms first (T27).
          <Popconfirm
            title="The NPI check did not match. Approve anyway?"
            description="Only if you checked the NPI and the license yourself."
            okText="Approve anyway"
            cancelText="Cancel"
            disabled={!record.npi || record.npiCheck === "match"}
            onConfirm={() => handleAccountStatus(record, "approved")}
          >
            <Button
              size="small"
              type="primary"
              style={{ background: "var(--sh-teal)" }}
              onClick={() => (!record.npi || record.npiCheck === "match") && handleAccountStatus(record, "approved")}
            >
              Approve
            </Button>
          </Popconfirm>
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
        subtitle="Check each NPI and license, then approve doctor applications."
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
