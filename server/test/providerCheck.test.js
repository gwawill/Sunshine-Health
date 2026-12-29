import { test } from "node:test";
import assert from "node:assert/strict";
import {
  npiCheckDigitOk,
  readProviderForm,
  readExpiryDate,
  compareWithRegistry,
  checkNpi,
  licenseExpired,
  daysUntilExpiry,
  ProviderError,
} from "../lib/providerCheck.js";
import { makeLicenseWarnings } from "../lib/licenseTimers.js";

const NOW = new Date("2027-01-15T10:00:00Z");
// Valid test NPIs (correct check digit). 1234567893 is the official example.
const NPI = "1999999992";

const FORM = {
  npi: NPI,
  licenseType: "psychiatrist",
  licenseState: "ny",
  licenseNumber: "MD-012345",
  licenseExpiresAt: "2028-06-30",
};

const problem = (body) => {
  try {
    readProviderForm(body, NOW);
    return null;
  } catch (err) {
    assert.ok(err instanceof ProviderError);
    return err.message;
  }
};

// What the NPI Registry answers for one active person.
const registry = (over = {}) => ({
  result_count: 1,
  results: [
    {
      number: NPI,
      enumeration_type: "NPI-1",
      basic: { first_name: "ANA", last_name: "RIVERA", status: "A", ...over.basic },
      taxonomies: over.taxonomies ?? [
        { desc: "Psychiatry & Neurology, Psychiatry", primary: true, state: "NY", license: "12345" },
        { desc: "Student", primary: false, state: null, license: null },
      ],
      ...over.top,
    },
  ],
});
const APPLICATION = { lastName: "Rivera", licenseState: "NY", licenseNumber: "MD-012345" };

test("the NPI check digit catches typos", () => {
  assert.equal(npiCheckDigitOk("1234567893"), true, "the official example");
  assert.equal(npiCheckDigitOk(NPI), true);
  assert.equal(npiCheckDigitOk("1234567890"), false, "wrong last digit");
  assert.equal(npiCheckDigitOk("1234567839"), false, "two digits swapped");
  assert.equal(npiCheckDigitOk("123456789"), false, "9 digits");
  assert.equal(npiCheckDigitOk("12345678931"), false, "11 digits");
});

test("a good form is accepted and cleaned", () => {
  const r = readProviderForm({ ...FORM, npi: "1999 999 992" }, NOW);
  assert.equal(r.npi, NPI, "spaces are removed");
  assert.equal(r.licenseState, "NY", "the state is in capitals");
  assert.equal(r.licenseNumber, "MD-012345");
  assert.equal(r.licenseExpiresAt.toISOString(), "2028-06-30T00:00:00.000Z");
});

test("a broken form is refused with a clear message", () => {
  assert.match(problem({ ...FORM, npi: "12345" }), /exactly 10 digits/);
  assert.match(problem({ ...FORM, npi: "1234567890" }), /not valid/);
  assert.match(problem({ ...FORM, licenseType: "dentist" }), /license type/);
  assert.match(problem({ ...FORM, licenseState: "XX" }), /state/);
  assert.match(problem({ ...FORM, licenseNumber: "" }), /license number/);
  assert.match(problem({ ...FORM, licenseNumber: "<script>" }), /license number/);
  assert.match(problem({ ...FORM, licenseExpiresAt: "2027-01-15" }), /expired/, "today counts as expired");
  assert.match(problem({ ...FORM, licenseExpiresAt: "2027-02-30" }), /date your license expires/);
  assert.match(problem({ ...FORM, licenseExpiresAt: "2045-01-01" }), /check the expiry date/);
  assert.match(problem({}), /10 digits/);
});

test("readExpiryDate: tomorrow is fine", () => {
  assert.equal(readExpiryDate("2027-01-16", NOW).toISOString(), "2027-01-16T00:00:00.000Z");
});

test("registry: active person, same last name and license = match", () => {
  const r = compareWithRegistry(registry(), APPLICATION);
  assert.equal(r.npiCheck, "match");
  assert.match(r.npiCheckNote, /Psychiatry/);
  // "MD-012345" and "12345" are the same license (letters, dashes and leading zeros aside).
});

test("registry: every kind of problem is reported", () => {
  assert.equal(compareWithRegistry({ result_count: 0, results: [] }, APPLICATION).npiCheck, "not-found");
  const cases = [
    [registry({ top: { enumeration_type: "NPI-2" } }), /organization/],
    [registry({ basic: { status: "D" } }), /not active/],
    [registry({ basic: { last_name: "SMITH" } }), /last name/],
    [registry({ taxonomies: [{ desc: "Psychiatry", state: "NJ", license: "12345" }] }), /does not list license/],
    [registry({ taxonomies: [{ desc: "Psychiatry", state: "NY", license: "99999" }] }), /does not list license/],
  ];
  for (const [answer, note] of cases) {
    const r = compareWithRegistry(answer, APPLICATION);
    assert.equal(r.npiCheck, "mismatch");
    assert.match(r.npiCheckNote, note);
  }
});

test("checkNpi asks the registry with only the NPI, and never throws", async () => {
  const urls = [];
  const ok = await checkNpi(
    { npi: NPI, ...APPLICATION },
    { baseUrl: "https://registry.test/api/", now: () => NOW, fetchFn: async (url) => (urls.push(url), { ok: true, json: async () => registry() }) }
  );
  assert.equal(ok.npiCheck, "match");
  assert.equal(ok.npiCheckedAt, NOW);
  assert.equal(urls[0], `https://registry.test/api/?version=2.1&number=${NPI}`);
  assert.ok(!urls[0].includes("Rivera"), "nothing but the NPI is sent");

  for (const fetchFn of [
    async () => ({ ok: false, status: 503 }),
    async () => ({ ok: true, json: async () => ({ Errors: [{ description: "bad" }] }) }),
    async () => {
      throw new Error("network down");
    },
  ]) {
    const r = await checkNpi({ npi: NPI, ...APPLICATION }, { fetchFn, now: () => NOW });
    assert.equal(r.npiCheck, "error");
    assert.match(r.npiCheckNote, /Could not reach the NPI Registry/);
  }
});

test("an expired license, and days left", () => {
  assert.equal(licenseExpired({ licenseExpiresAt: new Date("2027-01-14") }, NOW), true);
  assert.equal(licenseExpired({ licenseExpiresAt: new Date("2027-01-15") }, NOW), false, "the last day still counts");
  assert.equal(licenseExpired({ licenseExpiresAt: null }, NOW), false, "doctors from before T27");
  assert.equal(daysUntilExpiry({ licenseExpiresAt: new Date("2027-02-14") }, NOW), 30);
  assert.equal(daysUntilExpiry({ licenseExpiresAt: null }, NOW), null);
});

// A small fake database for the warning timer.
const warnWorld = (doctors) => {
  const notes = [];
  const db = {
    doctor: {
      findMany: async ({ where }) =>
        doctors.filter((d) => d.status === "approved" && d.licenseExpiresAt && d.licenseExpiresAt <= where.licenseExpiresAt.lte),
      updateMany: async ({ where, data }) => {
        const d = doctors.find((x) => x.id === where.id);
        if (d.licenseWarnedFor && d.licenseWarnedFor.getTime() === data.licenseWarnedFor.getTime()) return { count: 0 };
        d.licenseWarnedFor = data.licenseWarnedFor;
        return { count: 1 };
      },
    },
    user: { findMany: async () => [{ id: "admin-1" }] },
    notification: { createMany: async ({ data }) => notes.push(...data) },
  };
  db.$transaction = async (fn) => fn(db);
  return { db, notes };
};
const doc = (id, expires, warned = null) => ({
  id, userId: `u-${id}`, status: "approved", firstName: "Ana", lastName: id,
  licenseExpiresAt: new Date(`${expires}T00:00:00Z`), licenseWarnedFor: warned && new Date(`${warned}T00:00:00Z`),
});

test("license warning: once, 30 days before, to the doctor and the admins", async () => {
  const doctors = [doc("soon", "2027-02-14"), doc("later", "2027-02-15"), doc("done", "2027-01-20", "2027-01-20")];
  const { db, notes } = warnWorld(doctors);
  const run = makeLicenseWarnings({ db });
  assert.equal(await run(NOW), 1, "only the license 30 days away");
  assert.deepEqual(notes.map((n) => n.userId), ["u-soon", "admin-1"]);
  assert.match(notes[0].message, /expires in 30 days/);
  assert.equal(await run(NOW), 0, "not twice");

  // A new date (after renewing) starts again.
  doctors[2].licenseExpiresAt = new Date("2027-02-01T00:00:00Z");
  assert.equal(await run(NOW), 1);
  assert.match(notes.at(-1).message, /Dr\. Ana done's license expires in 17 days/);
});

test("license warning: an already expired license is reported at once", async () => {
  const { db, notes } = warnWorld([doc("old", "2027-01-10")]);
  assert.equal(await makeLicenseWarnings({ db })(NOW), 1);
  assert.match(notes[0].message, /has expired/);
});
