import React, { useEffect } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { getUserInfo } from "../../api/api";
import { setUser } from "../../redux/userSlice";
import { hideLoading, showLoading } from "../../redux/spinnerSlice";
import useSessionGuard from "./useSessionGuard";

const ProtectedRoute = (props) => {
  const { user } = useSelector((state) => state.user);

  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  // Log out after no activity; keep the token fresh while active (T30).
  useSessionGuard();

  //Fetch user. quiet: no loading spinner (used when the user is already shown).
  const fetchUser = async (quiet = false) => {
    try {
      if (!quiet) dispatch(showLoading());
      const res = await getUserInfo();
      if (!quiet) dispatch(hideLoading());
      if (res.success) {
        dispatch(setUser(res.data));
      } else {
        localStorage.clear();
        navigate("/login");
      }
    } catch (err) {
      if (!quiet) dispatch(hideLoading());
      // A quiet reload that fails for another reason (e.g. the network)
      // keeps the user signed in. Only "not logged in" (401) logs out.
      if (quiet && err.response?.status !== 401) return;
      localStorage.clear();
      navigate("/login");
    }
  };

  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (!user) {
      fetchUser();
    }
  }, [user]);

  // Notifications show when a page loads (spec B10): load the user again,
  // quietly, each time another page opens, so the bell count is up to date.
  useEffect(() => {
    if (user) fetchUser(true);
  }, [location.pathname]);
  /* eslint-enable react-hooks/exhaustive-deps */

  if (localStorage.getItem("token")) {
    return props.children;
  } else {
    return <Navigate to={"/login"} />;
  }
};

export default ProtectedRoute;
