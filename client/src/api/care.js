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
