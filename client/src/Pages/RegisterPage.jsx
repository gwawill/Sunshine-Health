import React from "react";
import { Form, Input, Button } from "antd";
import { Link, useNavigate } from "react-router-dom";
import SunLogo from "../components/theme/SunLogo";
import SunriseScene from "../components/theme/SunriseScene";
import { registerUser } from "../api/api";
import toast from "react-hot-toast";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";
// The same password rule as the server (server/lib/password.js)
import { validatePassword } from "../utils/passwordRule";

const RegisterPage = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();

  //Form submit (Register)
  const onFinish = async (values) => {
    const name = values.name;
    const email = values.email;
    const password = values.password;

    const data = { name, email, password };
    try {
      dispatch(showLoading());
      await registerUser(data);
      dispatch(hideLoading());
      toast.success("User Registered Successfully!");
      navigate("/login");
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Registration failed.");
    }
  };

  return (
    <>
      <div className="container-fluid">
        <div className="row">
          <div className="col-md-6 order-md-2 p-0 sh-auth-scene">
            <SunriseScene id="register" focus="sun" />
            <div className="sh-auth-words">
              <h2>Start feeling lighter</h2>
              <p>Care from your doctor, a plan made for you, and a gentle check-in each week.</p>
            </div>
          </div>
          <div className="col-md-6 order-md-1 d-flex align-items-center">
            <div className="container mt-5">
              <Form
                name="register-form"
                onFinish={onFinish}
                layout="vertical"
                className="register-form"
              >
                <h2 className="text-center fw-medium display-5 mb-3 montserrat">
                  Register Form
                </h2>
                <div className="d-flex mx-auto justify-content-center mb-4">
                  <SunLogo size={40} />
                </div>
                <Form.Item
                  label="Name"
                  name="name"
                  rules={[
                    {
                      required: true,
                      message: "Please input your name!",
                    },
                  ]}
                >
                  <Input />
                </Form.Item>

                <Form.Item
                  label="Email"
                  name="email"
                  rules={[
                    {
                      type: "email",
                      message: "Please enter a valid email!",
                    },
                    {
                      required: true,
                      message: "Please input your email!",
                    },
                  ]}
                >
                  <Input />
                </Form.Item>

                <Form.Item
                  label="Password"
                  name="password"
                  rules={[
                    {
                      required: true,
                      message: "Please input your password!",
                    },
                    {
                      validator: validatePassword,
                    },
                  ]}
                >
                  <Input.Password />
                </Form.Item>

                <Form.Item>
                  <Button
                    className="w-100 btn-primary"
                    type="primary"
                    htmlType="submit"
                  >
                    Register
                  </Button>
                </Form.Item>
              </Form>

              <div className="text-center mt-3 mb-2">
                Already registered?{" "}
                <Link to="/login" className="text-success fw-medium">
                  Login Here
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default RegisterPage;
