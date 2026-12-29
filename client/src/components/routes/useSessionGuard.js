// Logs out after no activity, and keeps the login token fresh while the
// user is active (spec B13, item 2, task T30). Used by ProtectedRoute, so
// it runs on every page that needs a login.
import { useEffect, useRef } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";
import { setUser } from "../../redux/userSlice";
import { refreshSessionToken } from "../../api/api";
import {
  CHECK_EVERY_MS,
  SESSION_ENDED_EVENT,
  markActivity,
  nextStep,
  rememberLogoutReason,
} from "../../lib/session";

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel"];

const useSessionGuard = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const refreshing = useRef(false);

  useEffect(() => {
    const logout = (reason) => {
      // Before clearing: the message reads the idle time from localStorage.
      rememberLogoutReason(reason);
      localStorage.clear();
      dispatch(setUser(null));
      navigate("/login");
    };

    const check = async () => {
      if (!localStorage.getItem("token")) return;
      const step = nextStep();
      if (step === "logout") return logout("idle");
      if (step === "refresh" && !refreshing.current) {
        refreshing.current = true;
        try {
          const res = await refreshSessionToken();
          // Keep the time of the last activity: a new token is not activity.
          localStorage.setItem("token", res.token);
          if (res.idleMinutes) localStorage.setItem("sessionIdleMinutes", String(res.idleMinutes));
        } catch (err) {
          if (err.response?.status === 401) logout("expired");
        } finally {
          refreshing.current = false;
        }
      }
    };

    const onActivity = () => markActivity();
    const onEnded = (e) => logout(e.detail || "expired");
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, onActivity, { passive: true }));
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    // Opening a page counts as activity.
    markActivity(true);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, onActivity));
      window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
    };
  }, [dispatch, navigate]);
};

export default useSessionGuard;
