import React from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "antd";
import { Tag, initials } from "./theme/Blocks";

// Soft colors for the doctor's initials, picked from the name so each
// doctor always gets the same one.
const COLORS = ["#5a58e8", "#0f766e", "#e0902a", "#7a5bd6", "#2f7fd8"];
const colorOf = (name) => COLORS[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

// One doctor card on the home page.
const DoctorList = ({ doctor }) => {
  const navigate = useNavigate();
  const name = `${doctor.firstName} ${doctor.lastName}`;

  return (
    <div className="sh-card sh-doc">
      <div className="sh-who">
        <div className="sh-av-sq" style={{ background: colorOf(name) }}>
          {initials(name)}
        </div>
        <div>
          <h4>Dr. {name}</h4>
          <Tag tone="info">{doctor.specialization}</Tag>
        </div>
      </div>
      <div className="sh-doc-meta">
        <span>
          <i className="ri-award-line"></i>
          {doctor.experience} years
        </span>
        <span>
          <i className="ri-time-line"></i>
          {doctor.timings?.[0]}–{doctor.timings?.[1]}
        </span>
        <span>
          <i className="ri-wallet-3-line"></i>$
          {doctor.feePerConsultation}
        </span>
      </div>
      <Button type="primary" block onClick={() => navigate(`/doctor/book-appointment/${doctor._id}`)}>
        Book appointment
      </Button>
    </div>
  );
};

export default DoctorList;
