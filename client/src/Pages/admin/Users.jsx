import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { getAllUser } from "../../api/api";
import { Button, Input, Table } from "antd";
import { Avatar, PageHeader, Tag } from "../../components/theme/Blocks";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";

const Users = () => {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const dispatch = useDispatch();

  //Fetch All Users
  const fetchAllUsers = async () => {
    try {
      dispatch(showLoading());
      const res = await getAllUser();
      dispatch(hideLoading());

      if (res.success) {
        setUsers(res.data);
      }
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchAllUsers();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  // antd table column
  const columns = [
    {
      title: "Name",
      dataIndex: "name",
      render: (name) => (
        <div className="sh-who">
          <Avatar name={name} />
          {name}
        </div>
      ),
    },
    {
      title: "Email",
      dataIndex: "email",
    },
    {
      title: "Role",
      dataIndex: "isDoctor",
      render: (text, record) =>
        record.isAdmin ? <Tag tone="info">Admin</Tag> : record.isDoctor ? <Tag tone="ok">Doctor</Tag> : <Tag tone="grey">Patient</Tag>,
    },
    {
      title: "Created",
      dataIndex: "createdAt",
      render: (createdAt) => new Date(createdAt).toLocaleDateString(),
    },
    {
      title: "Actions",
      dataIndex: "actions",
      render: (text, record) => (
        <Button size="small" danger>
          Block
        </Button>
      ),
    },
  ];

  const q = search.trim().toLowerCase();
  const shown = q ? users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q)) : users;

  return (
    <Layout>
      <PageHeader
        title="Users"
        subtitle={`${users.length} people with an account.`}
        actions={
          <Input
            allowClear
            prefix={<i className="ri-search-line" style={{ color: "var(--sh-muted)" }}></i>}
            placeholder="Search by name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 260, borderRadius: 999 }}
          />
        }
      />
      <Table className="sh-table" dataSource={shown} columns={columns} rowKey={(record) => record._id} scroll={{ x: "max-content" }} />
    </Layout>
  );
};

export default Users;
