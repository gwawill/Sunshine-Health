// NPI and license checks for doctors (task T27, spec rule B11.2).
// The NPI Registry is the fake one in e2e/fake-llm.mjs:
// NPIs starting with "18" are unknown, all others are "RIVERA, NY 123456".
describe("Doctor NPI and license checks", () => {
  let seed;

  before(() => {
    cy.task("seed").then((s) => (seed = s));
  });

  // Picks an option in an antd Select.
  const pick = (id, text) => {
    cy.get(id).click({ force: true });
    cy.get(".ant-select-dropdown:visible").contains(".ant-select-item-option", text).click();
  };

  // First, before anything loads the doctor list: the server keeps that
  // list for 60 seconds, and this test changes the date in the database.
  it("an expired license stops new bookings until the doctor enters a new date", () => {
    const { patient, doctor } = seed.users;
    // Tomorrow at 10:00, as DD-MM-YYYY.
    const t = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    const slot = { doctorId: seed.doctorId, date: `${pad(t.getDate())}-${pad(t.getMonth() + 1)}-${t.getFullYear()}`, time: "10:00" };
    cy.api("POST", "/care/assessments", { phq9: [1, 0, 0, 0, 0, 0, 0, 0, 0], gad7: [1, 0, 0, 0, 0, 0, 0] }, patient).then((r) => {
      slot.assessmentId = r.body.data.id;
    });
    cy.task("db:expireLicense", seed.doctorId);

    // Hidden from the list, and both booking routes refuse.
    cy.api("GET", "/auth/getAllApprovedDoctors", null, patient).then((r) => {
      expect(r.body.data.map((d) => d._id)).not.to.include(seed.doctorId);
    });
    cy.api("POST", "/auth/booking-availability", slot, patient).its("status").should("eq", 422);
    cy.api("POST", "/auth/book-appointment", slot, patient).then((r) => {
      expect(r.status).to.eq(422);
      expect(r.body.message).to.eq("This doctor cannot take new bookings right now.");
    });

    // The doctor sees it on the profile and enters a new date.
    cy.visitAs(doctor, `/doctor/profile/${seed.doctorUserId}`);
    cy.contains("License and NPI");
    cy.contains("expired: patients cannot book you");
    cy.get('input[placeholder="New expiry date"]').click().type(`31-12-${new Date().getFullYear() + 1}{enter}`);
    cy.contains("button", "Save new expiry date").click();
    cy.contains("the admin has been told");
    cy.contains("expired: patients cannot book you").should("not.exist");

    cy.api("GET", "/auth/getAllApprovedDoctors", null, patient).then((r) => {
      expect(r.body.data.map((d) => d._id)).to.include(seed.doctorId);
    });
  });

  it("the apply form checks the NPI, and the admin sees the registry result", () => {
    const { patient, admin } = seed.users;
    cy.visitAs(patient, "/apply-doctor");

    cy.get("#doctor-form_firstName").type("Applicant");
    cy.get("#doctor-form_lastName").type("Rivera");
    cy.get("#doctor-form_phoneNumber").type("5550100199");
    cy.get("#doctor-form_website").type("https://doc.test");
    cy.get("#doctor-form_address").type("1 Test Street");

    // A typo in the NPI is caught before sending.
    cy.get("#doctor-form_npi").type("1800000010").blur();
    cy.contains("This NPI is not valid").should("be.visible");
    // A valid NPI that the registry does not know.
    cy.get("#doctor-form_npi").clear().type("1800000014").blur();
    cy.contains("This NPI is not valid").should("not.exist");

    pick("#doctor-form_licenseType", "Psychiatrist");
    // The state list is long and only draws a few options, so type to search.
    cy.get("#doctor-form_licenseState").type("NY{enter}", { force: true });
    cy.get("#doctor-form_licenseNumber").type("MD-123456");
    cy.get("#doctor-form_licenseExpiresAt").click().type(`30-06-${new Date().getFullYear() + 2}{enter}`);

    cy.get("#doctor-form_department").type("Mental health");
    cy.get("#doctor-form_specialization").type("Psychiatry");
    cy.get("#doctor-form_experience").type("5");
    cy.get("#doctor-form_feePerConsultation").type("50");
    cy.pickTime("#doctor-form_timings", "09:00");
    // Any exact time can be typed. Enter saves it and does not send the form.
    cy.get("#doctor-form_timings-end").type("17:20{enter}").should("have.value", "17:20");
    cy.contains("Doctor account applied successfully!").should("not.exist");

    cy.contains("button", "Send application").click();
    cy.contains("Doctor account applied successfully!");

    // The same NPI cannot be used twice.
    cy.api(
      "POST",
      "/auth/apply-doctor",
      {
        firstName: "Other",
        lastName: "Rivera",
        npi: "1800000014",
        licenseType: "lpc",
        licenseState: "NY",
        licenseNumber: "LPC-777",
        licenseExpiresAt: `${new Date().getFullYear() + 1}-01-01`,
        phoneNumber: "5550100",
        website: "doc.test",
        address: "2 Test Street",
        department: "Mental health",
        specialization: "Counseling",
        experience: "3",
        feePerConsultation: 40,
        timings: ["09:00", "17:00"],
      },
      admin
    ).then((r) => {
      expect(r.status).to.eq(400);
      expect(r.body.message).to.eq("This NPI is already used by another account.");
    });

    // The admin sees "NPI not found" and must confirm before approving.
    cy.visitAs(admin, "/admin/doctors");
    cy.contains("tr", "Applicant Rivera").within(() => {
      cy.contains("NPI not found");
      cy.contains("The NPI Registry has no provider with this NPI.");
      cy.contains("a", "Open in the NPI Registry").should("have.attr", "href", "https://npiregistry.cms.hhs.gov/provider-view/1800000014");
      cy.contains("button", "Approve").click();
    });
    cy.contains("The NPI check did not match. Approve anyway?");
    cy.confirmPopup("Cancel");
    cy.contains("tr", "Applicant Rivera").should("contain", "Pending");

    // The seed doctor's NPI matched, so "Check again" says so.
    cy.contains("tr", seed.doctorName).within(() => {
      cy.contains("NPI matches");
      cy.contains("button", "Check again").click();
    });
    cy.contains("The NPI matches.");
  });

  it("patients never see the NPI check result", () => {
    cy.api("GET", "/auth/getAllApprovedDoctors", null, seed.users.patient).then((r) => {
      const doc = r.body.data.find((d) => d._id === seed.doctorId);
      expect(doc.npi).to.match(/^17\d{8}$/);
      expect(doc).not.to.have.property("npiCheck");
      expect(doc).not.to.have.property("npiCheckNote");
    });
  });
});
