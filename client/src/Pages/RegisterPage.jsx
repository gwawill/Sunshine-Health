import React from "react";
import { Form, Input, Button } from "antd";
import { Link, useNavigate } from "react-router-dom";
import SunLogo from "../components/theme/SunLogo";
import SunPanel from "../components/theme/SunPanel";
import OAuthButtons from "../components/auth/OAuthButtons";
import registerPhoto from "../Assets/photos/register.jpg";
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
    <div className="sh-auth">
      <div className="sh-auth-card">
        <div className="sh-auth-form">
          <Link to="/" aria-label="Sunshine Health home">
            <SunLogo size={30} />
          </Link>
          <h1>Create your account</h1>
          <p>It takes a minute. Your health answers are kept private.</p>
          <Form name="register-form" onFinish={onFinish} layout="vertical" requiredMark={false}>
            <Form.Item label="Name" name="name" rules={[{ required: true, message: "Please input your name!" }]}>
              <Input size="large" placeholder="Your name" />
            </Form.Item>
            <Form.Item
              label="Email"
              name="email"
              rules={[
                { type: "email", message: "Please enter a valid email!" },
                { required: true, message: "Please input your email!" },
              ]}
            >
              <Input size="large" placeholder="you@example.com" />
            </Form.Item>
            <Form.Item
              label="Password"
              name="password"
              rules={[{ required: true, message: "Please input your password!" }, { validator: validatePassword }]}
            >
              <Input.Password size="large" placeholder="At least 8 characters, a letter and a number" />
            </Form.Item>
            <Form.Item>
              <Button type="primary" htmlType="submit" size="large" block>
                Create account
              </Button>
            </Form.Item>
          </Form>
          <OAuthButtons />
          <p className="text-center" style={{ color: "var(--sh-muted)", margin: 0 }}>
            Already have an account?{" "}
            <Link to="/login" className="fw-bold">
              Log in
            </Link>
          </p>
        </div>
        <SunPanel
          id="register"
          title="Start feeling lighter"
          text="Book a doctor, talk in a private chat, and follow a plan made for you."
          photo={registerPhoto}
          sun={{ left: "74%", top: "45%", phoneLeft: "82%", phoneTop: "55%" }}
        />
      </div>
    </div>
  );
};

export default RegisterPage;
