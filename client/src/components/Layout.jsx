import React, { useState } from "react";
import "./layout.css";
import { Link, useLocation, useNavigate } from "react-router-dom";
import SunLogo from "./theme/SunLogo";
import { useDispatch, useSelector } from "react-redux";
import { setUser } from "../redux/userSlice";
import { Avatar } from "./theme/Blocks";

// The app frame in the Sunshine design: a light sidebar menu, a top bar with
// the date, notifications and the user, and the page in the middle.
const Layout = ({ children }) => {
  const { user } = useSelector((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [collapsed, setCollapsed] = useState(false);
  const [isIconClicked, setIsIconClicked] = useState(false);

  const handleIcon = () => {
    setCollapsed(!collapsed);
  };
  const handleIcons = () => {
    setIsIconClicked(!isIconClicked);
  };

  //Logout: back to the landing page
  const handleLogout = () => {
    localStorage.clear();
    dispatch(setUser(null));
    navigate("/");
  };

  // Nav menu for user
  const userMenu = [
    { name: "Home", path: "/", icon: "ri-home-5-line" },
    { name: "Appointments", path: "/appointments", icon: "ri-calendar-2-line" },
    { name: "My Plan", path: "/my-plan", icon: "ri-heart-pulse-line" },
    { name: "Apply Doctor", path: "/apply-doctor", icon: "ri-hospital-line" },
    { name: "Profile", path: "/profile", icon: "ri-user-3-line" },
  ];
  //Nav Menu for admin
  const adminMenu = [
    { name: "Home", path: "/", icon: "ri-home-5-line" },
    { name: "Users", path: "/admin/users", icon: "ri-group-line" },
    { name: "Doctors", path: "/admin/doctors", icon: "ri-user-star-line" },
    { name: "Alerts", path: "/alerts", icon: "ri-alarm-warning-line" },
    { name: "Safety", path: "/admin/safety", icon: "ri-shield-check-line" },
    { name: "Profile", path: "/profile", icon: "ri-user-3-line" },
  ];
  //Nav Menu for Doctor
  const doctorMenu = [
    { name: "Home", path: "/", icon: "ri-home-5-line" },
    { name: "Appointments", path: "/doctor/appointments", icon: "ri-calendar-2-line" },
    { name: "Reviews", path: "/doctor/reviews", icon: "ri-file-list-3-line" },
    { name: "Alerts", path: "/alerts", icon: "ri-alarm-warning-line" },
    { name: "Profile", path: `/doctor/profile/${user?._id}`, icon: "ri-user-3-line" },
  ];
  const menuTobeRendered =
    user && user.isAdmin ? adminMenu : user?.isDoctor ? doctorMenu : userMenu;

  // Home matches only "/". Other items also match their sub-pages,
  // e.g. /doctor/reviews/123 keeps "Reviews" active.
  const isActive = (path) =>
    path === "/" ? location.pathname === "/" : location.pathname === path || location.pathname.startsWith(`${path}/`);

  const unseen = user?.unSeenNotifications?.length ?? 0;
  const today = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  const menuLinks = (onClick) => (
    <>
      {menuTobeRendered.map((menu) => (
        <Link
          key={menu.name}
          to={menu.path}
          onClick={onClick}
          title={menu.name}
          className={`sh-nav ${isActive(menu.path) ? "sh-nav-on" : ""}`}
        >
          <i className={menu.icon}></i>
          <span>{menu.name}</span>
        </Link>
      ))}
      <button type="button" className="sh-nav sh-nav-out" onClick={handleLogout} title="Logout">
        <i className="ri-logout-box-r-line"></i>
        <span>Logout</span>
      </button>
    </>
  );

  return (
    <div className={`sh-shell ${collapsed ? "sh-collapsed" : ""}`}>
      {/********** SIDEBAR (desktop) ***********/}
      <aside className="sh-side">
        <Link to="/" className="sh-side-logo">
          <SunLogo size={collapsed ? 34 : 28} showName={!collapsed} />
        </Link>
        <nav className="sh-side-menu">{menuLinks()}</nav>
      </aside>

      {/********** MENU (phone) ***********/}
      {isIconClicked && (
        <div className="sh-mobile-menu" onClick={handleIcons}>
          <nav onClick={(e) => e.stopPropagation()}>
            <SunLogo size={28} />
            {menuLinks(handleIcons)}
          </nav>
        </div>
      )}

      {/********** MAIN ***********/}
      <div className="sh-content">
        <header className="sh-top">
          <div className="sh-top-left">
            <button type="button" className="sh-icon-btn sh-desktop-only" onClick={handleIcon} title={collapsed ? "Open the menu" : "Fold the menu"}>
              <i className={collapsed ? "ri-menu-unfold-line" : "ri-menu-fold-line"}></i>
            </button>
            <button type="button" className="sh-icon-btn sh-phone-only" onClick={handleIcons} title="Menu">
              <i className="ri-menu-line"></i>
            </button>
            <span className="sh-date">{today}</span>
          </div>
          <div className="sh-top-right">
            <button type="button" className="sh-icon-btn sh-bell" onClick={() => navigate("/notifications")} title="Notifications">
              <i className="ri-notification-3-line"></i>
              {unseen > 0 && <b>{unseen > 9 ? "9+" : unseen}</b>}
            </button>
            <Link className="sh-me" to={"/profile"}>
              <Avatar name={user?.name} />
              <span>{user?.name}</span>
            </Link>
          </div>
        </header>
        <main className="sh-body">{children}</main>
      </div>
    </div>
  );
};

export default Layout;
