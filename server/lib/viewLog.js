// Writes "who opened which patient's data" to the audit log
// (spec B13, item 1, task T29). HIPAA asks for audit controls: a record
// of who looked at patient data, not only who changed it.
//
// One line per view: who (user and role), which patient, what kind of
// data, when. Never the data itself.
//
// It is awaited BEFORE the data is sent. If the line cannot be written,
// the request fails and nothing is shown: a view is never left unrecorded.

import { writeAudit } from "./audit.js";

// The kinds of data, as audit actions ("area.verb").
export const VIEW_ACTIONS = {
  progress: "patient_data.view_progress",
  scores: "patient_data.view_scores",
  plan: "patient_data.view_plan",
  chat: "patient_data.view_chat",
  summary: "patient_data.view_summary",
};

// Builds the logger. "write" can be swapped for a fake in tests.
// A patient opening their own data is not logged.
export const makeLogPatientView =
  (write) =>
  async ({ actorId, actorRole, patientId, kind }) => {
    const action = VIEW_ACTIONS[kind];
    if (!action) throw new Error(`Audit: unknown kind of patient data "${kind}".`);
    if (actorRole === "patient" && actorId === patientId) return false;
    await write({ actorId, actorRole, action, targetType: "Patient", targetId: patientId });
    return true;
  };

export const logPatientView = makeLogPatientView(writeAudit);
