// Provider license details (task T27). The server has the same lists in
// server/lib/providerCheck.js and checks everything again.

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

// The standard NPI check digit (Luhn on "80840" + the first 9 digits).
// Catches typos before the form is sent.
export const npiCheckDigitOk = (npi) => {
  if (!/^\d{10}$/.test(String(npi))) return false;
  const digits = `80840${String(npi).slice(0, 9)}`.split("").map(Number);
  let sum = 0;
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

// The public NPI Registry page for one NPI, for the admin.
export const npiRegistryPage = (npi) => `https://npiregistry.cms.hhs.gov/provider-view/${npi}`;

// The server counts license days in UTC (server/lib/providerCheck.js).
// The website must use the same day, or for a few hours each evening a
// license looks valid here while the server says it has expired.
export const todayUtc = () => new Date().toISOString().slice(0, 10);

// Expired: the expiry date (stored as a plain date) is before today (UTC).
export const licenseIsExpired = (licenseExpiresAt) =>
  !!licenseExpiresAt && String(new Date(licenseExpiresAt).toISOString()).slice(0, 10) < todayUtc();

// The first expiry date that can be picked: tomorrow (UTC), "YYYY-MM-DD".
export const tomorrowUtc = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
