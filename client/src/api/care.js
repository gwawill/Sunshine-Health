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

// ************* PATIENT: MY CURRENT PLAN **************/
// data is the plan, or null if the doctor has not approved one yet.
export const getMyPlan = async () => {
  const response = await axios.get("/care/plan", authHeader());
  return response.data;
};

// ************* PATIENT: TICK A TASK FOR TODAY **************/
// date: the patient's today, "YYYY-MM-DD"
export const tickTask = async (taskId, date, done) => {
  const response = await axios.post(`/care/plan/tasks/${taskId}/done`, { date, done }, authHeader());
  return response.data;
};

// ************* PATIENT: WEEKLY CHECK-IN **************/
// data: { checkIn (this week's, or null), canCheckIn }
export const getCurrentCheckIn = async () => {
  const response = await axios.get("/care/checkins/current", authHeader());
  return response.data;
};

// answers: { mood: 1-5, selfHarm: 0-3, note?: text }
export const submitCheckIn = async (answers) => {
  const response = await axios.post("/care/checkins", answers, authHeader());
  return response.data;
};

// ************* THE NEXT VISIT (T19) **************/
// visit: { date: "DD-MM-YYYY", time: "HH:mm" }. bookingId: the visit that is over.
export const bookFollowUp = async (bookingId, visit) => {
  const response = await axios.post(`/care/bookings/${bookingId}/follow-up`, visit, authHeader());
  return response.data;
};

// visit: { doctorId }. The patient picks the time (spec B16).
export const referPatient = async (bookingId, visit) => {
  const response = await axios.post(`/care/bookings/${bookingId}/referral`, visit, authHeader());
  return response.data;
};

// Patient: pick the time of a referral and confirm it (spec B16).
// visit: { date: "DD-MM-YYYY", time: "HH:mm" }
export const confirmReferral = async (bookingId, visit = {}) => {
  const response = await axios.post(`/care/referrals/${bookingId}/confirm`, visit, authHeader());
  return response.data;
};

// Doctor: cancel a referral that still waits for the patient's time (spec B17).
export const cancelReferral = async (bookingId) => {
  const response = await axios.post(`/care/referrals/${bookingId}/cancel`, {}, authHeader());
  return response.data;
};

// Patient: add fresh answers to an upcoming booking.
export const attachBookingAssessment = async (bookingId, assessmentId) => {
  const response = await axios.post(`/care/bookings/${bookingId}/assessment`, { assessmentId }, authHeader());
  return response.data;
};

// Doctor: the patient's current plan and the booking's scores.
export const getBookingPlan = async (bookingId) => {
  const response = await axios.get(`/care/bookings/${bookingId}/plan`, authHeader());
  return response.data;
};

// ************* ADMIN: SAFETY DASHBOARD (T20) **************/
export const getSafety = async (part, params) => {
  const response = await axios.get(`/admin/safety/${part}`, { ...authHeader(), params });
  return response.data;
};

// settings: { riskThreshold, mediumFrom }
export const saveSafetySettings = async (settings) => {
  const response = await axios.put("/admin/safety/settings", settings, authHeader());
  return response.data;
};

// ************* DOCTOR: ONE PATIENT'S PROGRESS (T21) **************/
export const getPatientProgress = async (patientId) => {
  const response = await axios.get(`/care/patients/${patientId}/progress`, authHeader());
  return response.data;
};
