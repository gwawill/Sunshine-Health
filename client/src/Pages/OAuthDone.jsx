import React, { useEffect, useRef, useState } from "react";
import { Spin } from "antd";
import axios from "axios";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import SunLogo from "../components/theme/SunLogo";
import { saveSession } from "../lib/session";
import { AFTER_LOGIN_KEY } from "./landing/LandingPage";

// Back from Google or Microsoft (spec B18, design 8.7a, task T37).
// The address holds a one-time code. We trade it for the normal login
// token, then go on as after a password login.
const OAuthDone = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(false);
  // The code works once. React may run the effect twice in development,
  // so we make sure it is sent only once.
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const code = params.get("code");
    // Take the code out of the address bar and the history.
    // (The router's own state is kept, so Back still works.)
    window.history.replaceState(window.history.state, "", "/oauth/done");
    if (!code) {
      setFailed(true);
      return;
    }
    axios
      .post("/auth/oauth/exchange", { code })
      .then((res) => {
        // The token, and how long the user may be idle (T30).
        saveSession(res.data);
        toast.success("Login Success!");
        // "Join as a doctor" on the landing page leads to Apply Doctor (T31).
        const next = sessionStorage.getItem(AFTER_LOGIN_KEY);
        sessionStorage.removeItem(AFTER_LOGIN_KEY);
        navigate(next === "/apply-doctor" ? next : "/", { replace: true });
      })
      .catch(() => setFailed(true));
  }, [params, navigate]);

  return (
    <div className="sh-auth">
      <div style={{ textAlign: "center", background: "#fff", borderRadius: 28, padding: "40px 46px", maxWidth: 420 }}>
        <SunLogo size={30} />
        {failed ? (
          <>
            <h1 style={{ fontSize: 24, margin: "22px 0 8px" }}>Sign-in did not finish</h1>
            <p style={{ color: "var(--sh-muted)" }}>It may have taken too long. Please try again.</p>
            <Link to="/login" className="fw-bold">
              Back to log in
            </Link>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 24, margin: "22px 0 16px" }}>Signing you in…</h1>
            <Spin />
          </>
        )}
      </div>
    </div>
  );
};

export default OAuthDone;
