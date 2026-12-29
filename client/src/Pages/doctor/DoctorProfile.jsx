import React, { useEffect, useState } from "react";
import Layout from "../../components/Layout";
import { useDispatch, useSelector } from "react-redux";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import { getDoctorInfo, updateDoctorProfile, renewLicense } from "../../api/api";
import { useNavigate, useParams } from "react-router-dom";
import { Button, Col, DatePicker, Form, Input, InputNumber, Row, TimePicker } from "antd";
import { LICENSE_TYPES, licenseIsExpired, notAfterTodayUtc } from "../../utils/provider";
import moment from "moment";
import toast from "react-hot-toast";
import { PageHeader } from "../../components/theme/Blocks";
import doctorProfilePicture from "../../Assets/photos/doctor-profile.jpg";

const DoctorProfile = () => {
  const { user } = useSelector((state) => state.user);
  const [doctor, setDoctor] = useState(null);
  const [newExpiry, setNewExpiry] = useState(null);
  // The same day rule as the server (UTC).
  const licenseExpired = licenseIsExpired(doctor?.licenseExpiresAt);

  const dispatch = useDispatch();
  const params = useParams();
  const navigate = useNavigate();

  //Fetch Doctor information
  const fetchDoctorInfo = async () => {
    const userId = params.id;
    try {
      dispatch(showLoading());
      const response = await getDoctorInfo(userId);
      setDoctor(response.data);
      dispatch(hideLoading());
    } catch (err) {
      dispatch(hideLoading());
      console.log(err);
    }
  };

  // Update doctor profile
  const onFinish = async (values) => {
    const data = {
      ...values,
      userId: user._id,
      timings: [
        moment(values.timings[0]).format("HH:mm"),
        moment(values.timings[1]).format("HH:mm"),
      ],
    };
    try {
      dispatch(showLoading());
      const response = await updateDoctorProfile(data);
      dispatch(hideLoading());
      navigate("/");
      toast.success(response.message);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response.data.message);
    }
  };

  // A new license expiry date, after the doctor renewed it (T27).
  const handleRenew = async () => {
    try {
      dispatch(showLoading());
      const response = await renewLicense(newExpiry.format("YYYY-MM-DD"));
      dispatch(hideLoading());
      setDoctor(response.data);
      setNewExpiry(null);
      toast.success(response.message);
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Could not save the new date.");
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    fetchDoctorInfo();
  }, []);
  /* eslint-enable react-hooks/exhaustive-deps */

  return (
    <>
      <Layout>
        <PageHeader title="My doctor profile" subtitle="Patients see these details when they book." image={doctorProfilePicture} />
        {doctor && (
          <Form
            name="doctor-form"
            layout="vertical"
            onFinish={onFinish}
            initialValues={{
              ...doctor,
              timings: [
                moment(doctor.timings[0], "HH:mm"),
                moment(doctor.timings[1], "HH:mm"),
              ],
            }}
          >
            <div className="sh-card" style={{ marginTop: 18 }}>
<div className="sh-card-h"><div className="sh-ico sh-i-main"><i className="ri-user-line"></i></div><h3>Personal information</h3></div>
            <Row gutter={10}>
              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="First Name"
                  name="firstName"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your first name!",
                    },
                    {
                      min: 2,
                      message: "First name must be at least 2 characters long!",
                    },
                    {
                      max: 15,
                      message: "First name cannot exceed 15 characters!",
                    },
                  ]}
                >
                  <Input placeholder="Enter First Name" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Last Name"
                  name="lastName"
                  rules={[
                    { required: true, message: "Please enter your last name!" },
                    {
                      min: 2,
                      message: "Last name must be at least 2 characters long!",
                    },
                    {
                      max: 15,
                      message: "Last name cannot exceed 15 characters!",
                    },
                  ]}
                >
                  <Input placeholder="Enter Last Name" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Phone Number"
                  name="phoneNumber"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your phone number!",
                    },
                    {
                      pattern: /^\d{10}$/,
                      message: "Please enter a valid 10-digit phone number!",
                    },
                  ]}
                >
                  <Input type="number" placeholder="Enter Phone Number" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Website"
                  name="website"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your website!",
                    },
                  ]}
                >
                  <Input type="url" placeholder="Enter Website url" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Address"
                  name="address"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your address!",
                    },
                    {
                      max: 100,
                      message: "Address cannot exceed 100 characters!",
                    },
                  ]}
                >
                  <Input.TextArea placeholder="Enter Addres" rows={1} />
                </Form.Item>
              </Col>
            </Row>
</div>
<div className="sh-card" style={{ marginTop: 18 }}>
<div className="sh-card-h"><div className="sh-ico sh-i-teal"><i className="ri-stethoscope-line"></i></div><h3>Professional information</h3></div>
            <Row gutter={10}>
              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Department"
                  name="department"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your department!",
                    },
                  ]}
                >
                  <Input placeholder="Enter Department" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Specialization"
                  name="specialization"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your specialization!",
                    },
                  ]}
                >
                  <Input placeholder="Enter your specialization" />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Experience (Years)"
                  name="experience"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your experience in years!",
                    },
                    {
                      type: "number",
                      min: 0,
                      max: 50,
                      message: "Experience cannot exceed 50 years!",
                    },
                  ]}
                >
                  <InputNumber
                    style={{ width: "100%" }}
                    placeholder="Enter experience"
                  />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Fee Per Consultation (USD)"
                  name="feePerConsultation"
                  rules={[
                    {
                      required: true,
                      message: "Please enter your fee per consultation!",
                    },
                    {
                      type: "number",
                      min: 0,
                      max: 100000,
                      message: "Fees cannot exceed $100,000!",
                    },
                  ]}
                >
                  <InputNumber
                    style={{ width: "100%" }}
                    prefix="$"
                    placeholder="Enter fee per consultation"
                  />
                </Form.Item>
              </Col>

              <Col span={8} xs={24} sm={24} lg={8}>
                <Form.Item
                  label="Timings"
                  name="timings"
                  rules={[
                    {
                      required: true,
                      message: "Please enter the timings!",
                    },
                  ]}
                >
                  <TimePicker.RangePicker style={{ width: "100%" }} format="HH:mm" />
                </Form.Item>
              </Col>
            </Row>
<div className="d-flex justify-content-end">
              <Form.Item>
                <Button type="primary" htmlType="submit" size="large">
Save profile
</Button>
              </Form.Item>
</div>
</div>
</Form>
        )}
        {/* The license (T27). The NPI and license number define who the
            doctor is, so only the admin can change them. The doctor can
            enter a new expiry date after renewing. */}
        {doctor?.npi && (
          <div className="sh-card" style={{ marginTop: 18 }}>
            <div className="sh-card-h">
              <div className="sh-ico sh-i-gold">
                <i className="ri-shield-check-line"></i>
              </div>
              <div>
                <h3>License and NPI</h3>
                <span className="sh-sub">To change your NPI or license number, please contact the admin.</span>
              </div>
            </div>
            <ul className="sh-list">
              <li>
                <b>NPI:</b>&nbsp;{doctor.npi}
              </li>
              <li>
                <b>License:</b>&nbsp;{LICENSE_TYPES[doctor.licenseType] ?? doctor.licenseType} · {doctor.licenseState} {doctor.licenseNumber}
              </li>
              <li>
                <b>Expires:</b>&nbsp;
                <span style={licenseExpired ? { color: "var(--sh-red)", fontWeight: 700 } : undefined}>
                  {moment.utc(doctor.licenseExpiresAt).format("DD MMM YYYY")}
                  {licenseExpired && " · expired: patients cannot book you until you enter a new date"}
                </span>
              </li>
            </ul>
            <div className="sh-actions" style={{ marginTop: 12 }}>
              <DatePicker
                aria-label="New expiry date"
                placeholder="New expiry date"
                format="DD-MM-YYYY"
                onChange={(value) => setNewExpiry(value)}
                disabledDate={notAfterTodayUtc}
              />
              <Button onClick={handleRenew} disabled={!newExpiry}>
                Save new expiry date
              </Button>
            </div>
          </div>
        )}
      </Layout>
    </>
  );
};

export default DoctorProfile;
