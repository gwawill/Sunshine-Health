import React from "react";
import { Link } from "react-router-dom";
import SunLogo from "../components/theme/SunLogo";
import notFoundPicture from "../Assets/photos/not-found.jpg";

// The page for a wrong address (404).
const PageNotFound = () => {
  return (
    <div className="sh-notfound">
      <div>
        <SunLogo size={30} />
        <div style={{ marginTop: 28 }}>
          <img src={notFoundPicture} alt="" />
        </div>
        <h1>We couldn't find that page</h1>
        <p style={{ color: "var(--sh-muted)" }}>The link may be old, or the page has moved.</p>
        <Link to="/" className="btn btn-primary">
          Go to home
        </Link>
      </div>
    </div>
  );
};

export default PageNotFound;
