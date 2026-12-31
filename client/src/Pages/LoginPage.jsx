import React, { useState } from "react";
import { Alert, Form, Input, Button } from "antd";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { saveSession, takeLogoutMessage } from "../lib/session";
import { AFTER_LOGIN_KEY } from "./landing/LandingPage";
import SunLogo from "../components/theme/SunLogo";
import SunPanel from "../components/theme/SunPanel";
import OAuthButtons from "../components/auth/OAuthButtons";
import { readOAuthFailure } from "../utils/oauth";
import loginPhoto from "../Assets/photos/login.jpg";
import toast from "react-hot-toast";
import { loginUser } from "../api/api";
import { useDispatch } from "react-redux";
import { hideLoading, showLoading } from "../redux/spinnerSlice";

const LoginPage = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  // Why the user was logged out, if they were (T30). Read once.
  const [logoutMessage] = useState(takeLogoutMessage);
  // Why a Google or Microsoft sign-in failed, if it did (T37).
  const oauthFailure = readOAuthFailure(useLocation().search);

  //Form submit (Login)
  const onFinish = async (values) => {
    const email = values.email;
    const password = values.password;
    const data = { email, password };

    try {
      dispatch(showLoading());
      const res = await loginUser(data);
      dispatch(hideLoading());
      // The token, and how long the user may be idle (T30).
      saveSession(res);
      toast.success("Login Success!");
      // "Join as a doctor" on the landing page leads to Apply Doctor (T31).
      const next = sessionStorage.getItem(AFTER_LOGIN_KEY);
      sessionStorage.removeItem(AFTER_LOGIN_KEY);
      navigate(next === "/apply-doctor" ? next : "/");
    } catch (err) {
      dispatch(hideLoading());
      toast.error(err.response?.data?.message || "Login failed.");
    }
  };

  // No strength rule at login: that belongs to the register page only.
  // A wrong password is simply refused by the server.

  return (
    <div className="sh-auth">
      <div className="sh-auth-card">
        <div className="sh-auth-form">
          <Link to="/" aria-label="Sunshine Health home">
            <SunLogo size={30} />
          </Link>
          <h1>Welcome back</h1>
          <p>Log in to see your plan and your next visit.</p>
          {logoutMessage && <Alert type="info" showIcon style={{ marginBottom: 16 }} message={logoutMessage} />}
          {oauthFailure && <Alert type="warning" showIcon style={{ marginBottom: 16 }} message={oauthFailure} />}
          <Form name="login-form" onFinish={onFinish} layout="vertical" requiredMark={false}>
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
            <Form.Item label="Password" name="password" rules={[{ required: true, message: "Please input your password!" }]}>
              <Input.Password size="large" placeholder="Your password" />
            </Form.Item>
            <Form.Item>
              <Button type="primary" htmlType="submit" size="large" block>
                Log in
              </Button>
            </Form.Item>
          </Form>
          <OAuthButtons />
          <p className="text-center" style={{ color: "var(--sh-muted)", margin: 0 }}>
            New here?{" "}
            <Link to="/register" className="fw-bold">
              Create an account
            </Link>
          </p>
        </div>
        <SunPanel
          id="login"
          title="A little more light, every day"
          text="Care from your doctor, a plan made for you, and a gentle check-in each week."
          photo={loginPhoto}
          sun={{ left: "62%", top: "41%" }}
          glowOnly
        />
      </div>
    </div>
  );
};

export default LoginPage;
