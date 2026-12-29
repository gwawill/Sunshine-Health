// Proof that a doctor is a real licensed provider (task T27, spec B11.2).
//
// Two US standards:
//   - NPI: the public 10-digit number every US health provider has.
//     Its last digit is a check digit, so typos are caught at once.
//   - State license: type, state, number and expiry date.
//
// checkNpi() asks the public NPI Registry (free, no key). We send only the
// NPI, never patient data. The admin still approves every doctor, and
// checks the license on the state board's website.

export class ProviderError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProviderError";
  }
}

// In mental health, many providers are not "doctors".
export const LICENSE_TYPES = {
  psychiatrist: "Psychiatrist (MD or DO)",
  psychologist: "Psychologist (PhD or PsyD)",
  lcsw: "Clinical social worker (LCSW)",
  lpc: "Counselor (LPC)",
  lmft: "Marriage and family therapist (LMFT)",
  pmhnp: "Psychiatric nurse practitioner (PMHNP)",
};

// The 50 states and Washington, DC.
export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY",
];

const DAY_MS = 24 * 60 * 60 * 1000;
// "2027-03-01" as a date at midnight UTC.
const dayOf = (d) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`);

// The standard NPI check digit: the Luhn formula on "80840" + the first
// 9 digits. A wrong last digit means a typo or a made-up number.
export const npiCheckDigitOk = (npi) => {
  if (!/^\d{10}$/.test(String(npi))) return false;
  const digits = `80840${String(npi).slice(0, 9)}`.split("").map(Number);
  let sum = 0;
  // From the right, double every second digit (starting with the last one).
  for (let i = digits.length - 1, double = true; i >= 0; i--, double = !double) {
    let d = digits[i];
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10 === Number(String(npi)[9]);
};

// Checks the provider part of the apply form. Returns clean values, or
// throws ProviderError with a message for the person applying.
export const readProviderForm = (body, now = new Date()) => {
  const npi = String(body?.npi ?? "").replace(/\s/g, "");
  if (!/^\d{10}$/.test(npi)) throw new ProviderError("Your NPI must be exactly 10 digits.");
  if (!npiCheckDigitOk(npi)) throw new ProviderError("This NPI is not valid. Please check the number.");

  const licenseType = String(body?.licenseType ?? "");
  if (!LICENSE_TYPES[licenseType]) throw new ProviderError("Please pick your license type.");

  const licenseState = String(body?.licenseState ?? "").trim().toUpperCase();
  if (!US_STATES.includes(licenseState)) throw new ProviderError("Please pick the state of your license.");

  const licenseNumber = String(body?.licenseNumber ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 .\-/]{1,29}$/.test(licenseNumber)) {
    throw new ProviderError("Please enter your license number (letters and numbers only).");
  }

  const licenseExpiresAt = readExpiryDate(body?.licenseExpiresAt, now);
  return { npi, licenseType, licenseState, licenseNumber, licenseExpiresAt };
};

// "YYYY-MM-DD", after today, at most 10 years ahead.
export const readExpiryDate = (value, now = new Date()) => {
  const text = String(value ?? "");
  const date = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new ProviderError("Please enter the date your license expires.");
  }
  const today = dayOf(now);
  if (date <= today) throw new ProviderError("Your license has expired. Please enter a license that is still valid.");
  if (date > new Date(today.getTime() + 10 * 366 * DAY_MS)) {
    throw new ProviderError("Please check the expiry date of your license.");
  }
  return date;
};

// The core of a license number. States write the same license in different
// ways ("MD-012345", "MD 12345", "12345"), so we drop spaces and dashes,
// a letter prefix before the digits, and leading zeros.
const cleanLicense = (s) =>
  String(s ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/^[A-Z]+(?=\d)/, "")
    .replace(/^0+(?=\d)/, "");
const cleanName = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z]/g, "");

// Compares the registry's answer with the application. Pure, for tests.
// Returns { npiCheck, npiCheckNote }.
export const compareWithRegistry = (answer, { lastName, licenseState, licenseNumber }) => {
  const person = answer?.results?.[0];
  if (!person || !answer.result_count) {
    return { npiCheck: "not-found", npiCheckNote: "The NPI Registry has no provider with this NPI." };
  }
  if (person.enumeration_type !== "NPI-1") {
    return { npiCheck: "mismatch", npiCheckNote: "This NPI belongs to an organization, not a person." };
  }
  if (person.basic?.status !== "A") {
    return { npiCheck: "mismatch", npiCheckNote: "This NPI is not active." };
  }
  if (cleanName(person.basic?.last_name) !== cleanName(lastName)) {
    return { npiCheck: "mismatch", npiCheckNote: "The last name on this NPI is different." };
  }
  const licenses = (person.taxonomies ?? []).filter((t) => t.license);
  const same = licenses.find(
    (t) => String(t.state ?? "").toUpperCase() === licenseState && cleanLicense(t.license) === cleanLicense(licenseNumber)
  );
  if (!same) {
    return { npiCheck: "mismatch", npiCheckNote: `The NPI Registry does not list license ${licenseNumber} in ${licenseState} for this NPI.` };
  }
  return { npiCheck: "match", npiCheckNote: `Active NPI, same last name and license. Listed as: ${same.desc || "no specialty given"}.` };
};

export const npiRegistryUrl = (env = process.env) => env.NPI_REGISTRY_URL || "https://npiregistry.cms.hhs.gov/api/";

// Asks the NPI Registry and compares. Never throws: a problem gives
// "error", so the application is still saved and the admin can check again.
export const checkNpi = async (provider, { fetchFn = fetch, baseUrl = npiRegistryUrl(), timeoutMs = 10000, now = () => new Date() } = {}) => {
  const checkedAt = now();
  try {
    const url = `${baseUrl}?version=2.1&number=${encodeURIComponent(provider.npi)}`;
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`the registry answered ${res.status}`);
    const answer = await res.json();
    if (answer?.Errors) throw new Error("the registry refused the request");
    return { ...compareWithRegistry(answer, provider), npiCheckedAt: checkedAt };
  } catch (err) {
    return { npiCheck: "error", npiCheckNote: `Could not reach the NPI Registry (${err.message}). Please check again later.`, npiCheckedAt: checkedAt };
  }
};

// True when the license date has passed. Doctors from before T27 have no
// date: they are not treated as expired.
export const licenseExpired = (doctor, now = new Date()) =>
  !!doctor?.licenseExpiresAt && new Date(doctor.licenseExpiresAt) < dayOf(now);

// A Prisma filter: approved, and the license has not expired.
export const bookableDoctorWhere = (now = new Date()) => ({
  status: "approved",
  OR: [{ licenseExpiresAt: null }, { licenseExpiresAt: { gte: dayOf(now) } }],
});

// Days from today until the license expires (0 = expires today).
export const daysUntilExpiry = (doctor, now = new Date()) =>
  doctor?.licenseExpiresAt ? Math.round((dayOf(new Date(doctor.licenseExpiresAt)) - dayOf(now)) / DAY_MS) : null;
