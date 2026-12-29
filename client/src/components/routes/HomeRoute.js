import React from "react";
import { useSelector } from "react-redux";
import ProtectedRoute from "./ProtectedRoute";
import Homepage from "../../Pages/Homepage";
import LandingPage from "../../Pages/landing/LandingPage";

// "/": the landing page for visitors, the home page after login (T31).
// The check runs each time this shows. Reading the user from the store
// makes it run again at logout, so the landing page appears at once.
const HomeRoute = () => {
  useSelector((state) => state.user.user);
  if (!localStorage.getItem("token")) return <LandingPage />;
  return (
    <ProtectedRoute>
      <Homepage />
    </ProtectedRoute>
  );
};

export default HomeRoute;
