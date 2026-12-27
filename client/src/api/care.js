import axios from "axios";

// Calls for the new care routes (/api/v1/care).
// Same style as api.js. Every call sends the login token.

const authHeader = () => ({
  headers: {
    Authorization: `Bearer ${localStorage.getItem("token")}`,
  },
});

// ************* GET MY CURRENT ASSESSMENT **************/
// Returns { success, data } where data is the assessment, or null
// if there is none from the last 14 days.
export const getCurrentAssessment = async () => {
  const response = await axios.get("/care/assessments/current", authHeader());
  return response.data;
};

// ************* SUBMIT AN ASSESSMENT **************/
// answers: { phq9: [9 numbers 0-3], gad7: [7 numbers 0-3] }
// Returns { success, data } with totals, labels and highRisk.
export const submitAssessment = async (answers) => {
  const response = await axios.post("/care/assessments", answers, authHeader());
  return response.data;
};

// ************* CHAT HISTORY OF ONE APPOINTMENT **************/
// Returns { success, data } where data is the list of messages, oldest first.
export const getChatMessages = async (bookingId) => {
  const response = await axios.get(`/care/chat/${bookingId}/messages`, authHeader());
  return response.data;
};

// ************* DOCTOR: CHAT SUMMARIES TO REVIEW **************/
export const getAnalyses = async () => {
  const response = await axios.get("/care/analyses", authHeader());
  return response.data;
};

// ************* DOCTOR: ONE CHAT SUMMARY **************/
export const getAnalysis = async (analysisId) => {
  const response = await axios.get(`/care/analyses/${analysisId}`, authHeader());
  return response.data;
};

// ************* DOCTOR: APPROVE A REVIEW **************/
// review: { summary, plan: { goals, patientTasks, careSteps, warningSigns },
//           nextAppointmentDate: "YYYY-MM-DD", riskMark: "right" | "wrong" }
export const approveAnalysis = async (analysisId, review) => {
  const response = await axios.post(`/care/analyses/${analysisId}/review`, review, authHeader());
  return response.data;
};

// ************* ALERTS (DOCTOR OR ADMIN) **************/
export const getAlerts = async () => {
  const response = await axios.get("/alerts", authHeader());
  return response.data;
};

export const acknowledgeAlert = async (alertId) => {
  const response = await axios.post(`/alerts/${alertId}/acknowledge`, {}, authHeader());
  return response.data;
};
