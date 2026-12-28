import React from "react";
import { Tag, Tooltip } from "antd";
import moment from "moment";

// Shows a booking's check-in to the doctor (spec story 3):
// PHQ-9 and GAD-7 totals with labels, and a red flag for high risk.
// "assessment" is the summary the server sends. It never holds raw answers.

// Colour by label, so the worst scores stand out.
const LABEL_COLOURS = {
  Minimal: "default",
  Mild: "blue",
  Moderate: "gold",
  "Moderately severe": "orange",
  Severe: "red",
};

// showDate: false hides the date. stacked: one label per line. Both for narrow tables.
const AssessmentBadge = ({ assessment, showDate = true, stacked = false }) => {
  // Bookings made before check-ins existed have none.
  if (!assessment) {
    return <span className="text-muted">No check-in</span>;
  }

  return (
    <div
      className="d-flex flex-wrap gap-1"
      style={stacked ? { flexDirection: "column", alignItems: "flex-start" } : { maxWidth: 300, alignItems: "center" }}
    >
      {assessment.highRisk && (
        <Tooltip
          title={
            assessment.selfHarm > 0
              ? `Self-harm question answered ${assessment.selfHarm} of 3. Please review before the visit.`
              : "A severe score. Please review before the visit."
          }
        >
          <Tag color="red" role="status">
            High risk{assessment.selfHarm > 0 ? " · self-harm answer" : ""}
          </Tag>
        </Tooltip>
      )}
      <Tooltip title="PHQ-9 (depression), 0 to 27">
        <Tag color={LABEL_COLOURS[assessment.phq9Label] ?? "default"}>
          PHQ-9 {assessment.phq9Total} · {assessment.phq9Label}
        </Tag>
      </Tooltip>
      <Tooltip title="GAD-7 (anxiety), 0 to 21">
        <Tag color={LABEL_COLOURS[assessment.gad7Label] ?? "default"}>
          GAD-7 {assessment.gad7Total} · {assessment.gad7Label}
        </Tag>
      </Tooltip>
      {showDate && (
        <small className="text-muted">
          {moment(assessment.createdAt).format("DD-MM-YYYY")}
        </small>
      )}
    </div>
  );
};

export default AssessmentBadge;
