import React from "react";
import { Form, Input, Button } from "antd";
import { Link, useNavigate } from "react-router-dom";
import SunLogo from "../components/theme/SunLogo";
import SunriseScene from "../components/theme/SunriseScene";
import toast from "react-hot-toast";
import { loginUser } from "../api/api";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";

const LoginPage = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();

  //Form submit (Login)
  const onFinish = async (values) => {
    const email = values.email;
    const password = values.password;
    const data = { email, password };

    try {
      dispatch(showLoading());
      const { token } = await loginUser(data);
      dispatch(hideLoading());
      localStorage.setItem("token", token);
      toast.success("Login Success!");
      navigate("/");
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Login failed.");
    }
  };

  // No strength rule at login: that belongs to the register page only.
  // A wrong password is simply refused by the server.

  return (
    <>
      <div className="container-fluid">
        <div className="row">
          <div className="col-md-6 order-md-2 p-0 sh-auth-scene">
            <SunriseScene id="login" focus="sun" />
            <div className="sh-auth-words">
              <h2>Welcome back</h2>
              <p>A little more light, every day.</p>
            </div>
          </div>
          <div className="col-md-6 order-md-1 d-flex align-items-center">
            <div className="container mt-5">
              <Form
                name="login-form"
                onFinish={onFinish}
                layout="vertical"
                className="login-form"
              >
                <h2 className="text-center fw-medium display-5 mb-3 montserrat">
                  Login Form
                </h2>
                <div className="d-flex mx-auto justify-content-center mb-4">
                  <SunLogo size={40} />
                </div>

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
                    Login
                  </Button>
                </Form.Item>
              </Form>

              <div className="text-center mt-3 mb-2">
                Don't have an account?{" "}
                <Link to="/register" className="text-success fw-medium">
                  Register Here
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default LoginPage;
