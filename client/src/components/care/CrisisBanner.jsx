import React from "react";
import { Alert } from "antd";

// Shown at once when a patient's answers are high risk (spec rule A5, FR-005).
// The app is not an emergency service, so we never wait for a doctor
// before showing this.
const CrisisBanner = () => {
  return (
    <Alert
      className="mb-3"
      type="error"
      showIcon
      role="alert"
      message="Please don't wait for your appointment if you need help now."
      description={
        <>
          <p className="mb-1">
            If you are thinking about suicide or hurting yourself, call or
            text <a href="tel:988"><b>988</b></a> now. That is the Suicide &amp;
            Crisis Lifeline in the US. It is free and open 24 hours a day.
          </p>
          <p className="mb-0">
            If you are in danger right now, call <a href="tel:911"><b>911</b></a>.
          </p>
        </>
      }
    />
  );
};

export default CrisisBanner;
