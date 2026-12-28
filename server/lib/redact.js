// Removes PHI (personal health information) from text before any call to
// an outside service, such as the LLM (spec rule A3, FR-011, design 7.4).
//
// Two passes:
//   1. Known details: we know the patient's and doctor's names, emails,
//      phone numbers, address and website. Each is replaced by a tag.
//   2. Patterns: other emails, web links, dates, phone numbers, ID numbers,
//      street addresses, zip codes, and names after words like "my sister"
//      or "Dr.".
//
// redact(text, known) -> { text, count }    count = how many items removed
// redact(text, known, vault) numbers the tags ([PHONE_1]) and remembers
// them, so restore() can put the real details back in the AI's answer.
//
// Limit: a stranger's name with no clue word before it ("Anna came by")
// cannot be found by rules. That is why we also only send to an LLM
// provider that has signed a BAA (rule A3): two layers of protection.

export const TAGS = Object.freeze({
  PATIENT: "[PATIENT]",
  DOCTOR: "[DOCTOR]",
  NAME: "[NAME]",
  EMAIL: "[EMAIL]",
  PHONE: "[PHONE]",
  URL: "[URL]",
  ADDRESS: "[ADDRESS]",
  DATE: "[DATE]",
  ID: "[ID]",
  ZIP: "[ZIP]",
  IP: "[IP]",
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whole word only: "Ann" must not change "Annual".
const wordRegex = (value, ignoreCase = true) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegex(value)}(?![\\p{L}\\p{N}])`,
    ignoreCase ? "giu" : "gu"
  );

// Names that are also everyday words. These are removed only when written
// with a capital letter ("Will said"), so "I will try" stays readable.
// All other names are removed however they are written ("william").
const COMMON_WORD_NAMES = new Set([
  "will", "may", "hope", "grace", "faith", "joy", "rose", "mark", "bill",
  "pat", "sue", "art", "june", "april", "august", "dawn", "ray", "frank",
  "rich", "summer", "sky", "glen", "dale", "rob", "chuck", "drew", "lane",
  "max", "miles", "penny", "page", "hunter", "chase", "grant", "wade",
  "reed", "young", "long", "brown", "white", "green", "black", "king",
]);

// The rule for one name part.
const nameRegex = (part) => {
  if (COMMON_WORD_NAMES.has(part.toLowerCase())) {
    const capitalised = part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    return wordRegex(capitalised, false);
  }
  return wordRegex(part);
};

// A phone number matched by its digits, whatever separators are used:
// "5550100" also finds "555-0100" and "(555) 0100".
const phoneRegex = (phone) => {
  const digits = String(phone).replace(/\D/g, "");
  if (digits.length < 7) return null;
  return new RegExp(`(?<!\\d)${digits.split("").join("[\\s().+-]*")}(?!\\d)`, "g");
};

// "https://www.x.io/a" also finds "www.x.io" and "x.io".
const websiteRegex = (website) => {
  const bare = String(website).trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
  if (bare.length < 4) return null;
  return new RegExp(`(?:https?:\\/\\/)?(?:www\\.)?${escapeRegex(bare)}(?:\\/\\S*)?`, "gi");
};

// Spaces in a known address may differ in the text ("1  Main St").
const addressRegex = (address) => {
  const parts = String(address).trim().split(/\s+/).filter(Boolean).map(escapeRegex);
  if (parts.length === 0 || parts.join("").length < 4) return null;
  return new RegExp(parts.join("\\s+"), "gi");
};

// Name parts worth removing: 2+ letters. A full name is removed first,
// then each part ("William Jon" -> "William", "Jon").
const nameParts = (...names) => {
  const full = names.filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim().replace(/\s+/g, " "));
  const parts = full.flatMap((n) => n.split(" ")).filter((p) => p.replace(/[^\p{L}]/gu, "").length >= 2);
  // Longest first, so "Mary Ann" goes before "Mary".
  return [...new Set([...full, ...parts])].sort((a, b) => b.length - a.length);
};

// The rules built from what we know about this chat's people.
// known: { patient: { name, email }, doctor: { firstName, lastName, phoneNumber, website, address } }
const knownRules = (known = {}) => {
  const p = known.patient ?? {};
  const d = known.doctor ?? {};
  const rules = [];
  for (const email of [p.email, d.email]) {
    if (email) rules.push([new RegExp(escapeRegex(email), "gi"), TAGS.EMAIL]);
  }
  for (const site of [d.website]) {
    const re = site && websiteRegex(site);
    if (re) rules.push([re, TAGS.URL]);
  }
  for (const phone of [p.phoneNumber, d.phoneNumber]) {
    const re = phone && phoneRegex(phone);
    if (re) rules.push([re, TAGS.PHONE]);
  }
  for (const address of [p.address, d.address]) {
    const re = address && addressRegex(address);
    if (re) rules.push([re, TAGS.ADDRESS]);
  }
  for (const part of nameParts(p.name)) rules.push([nameRegex(part), TAGS.PATIENT]);
  for (const part of nameParts([d.firstName, d.lastName].filter(Boolean).join(" "))) {
    rules.push([nameRegex(part), TAGS.DOCTOR]);
  }
  return rules;
};

const MONTHS =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
// Street words. The first letter may be small or capital ("Oak street").
const STREET = [
  "street", "st", "avenue", "ave", "road", "rd", "lane", "ln", "drive", "dr", "boulevard", "blvd",
  "way", "court", "ct", "place", "pl", "terrace", "circle", "cir", "highway", "hwy",
]
  .map((w) => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}`)
  .join("|");
const RELATION =
  "wife|husband|son|daughter|mother|mom|mum|father|dad|sister|brother|friend|partner|boyfriend|girlfriend|boss|colleague|coworker|neighbo(?:u)?r|cousin|aunt|uncle|grandma|grandmother|grandpa|grandfather|therapist|teacher";

// Pattern rules, for details we did not know in advance. Order matters:
// emails and links before other rules, dates before phone numbers.
const PATTERN_RULES = [
  [/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu, TAGS.EMAIL],
  [/\b(?:https?:\/\/|www\.)\S+/gi, TAGS.URL],
  [/\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|co|us|uk|edu|gov|info|biz|me|app|dev)\b(?:\/\S*)?/gi, TAGS.URL],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, TAGS.IP],
  // Dates: 2026-12-27, 27/12/2026, 12-27-26, "27 December 2026", "March 3rd".
  [/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, TAGS.DATE],
  [/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, TAGS.DATE],
  [new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})\\.?(?:,?\\s+\\d{4})?\\b`, "gi"), TAGS.DATE],
  [new RegExp(`\\b(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`, "gi"), TAGS.DATE],
  // US social security number style, before phone numbers.
  [/\b\d{3}-\d{2}-\d{4}\b/g, TAGS.ID],
  // Long zip codes ("IL 62704-1234"), before phone numbers: their 9 digits
  // would otherwise look like a phone number and the city would stay.
  [/(?<=(?:\b[Zz]ip(?:\s+[Cc]ode)?:?|\b\p{Lu}[\p{L}-]+,?)\s+)\d{5}-\d{4}\b/gu, TAGS.ZIP],
  // Phone numbers: 7 or more digits with common separators.
  [/(?<![\w-])\(?\+?\d(?:[\s().-]*\d){6,14}(?!\w)/g, TAGS.PHONE],
  // Street addresses: "12 Oak Street", "4B Elm Rd", "7 North Park Ave".
  // The street name must start with a capital letter. Without that rule,
  // everyday words were removed: "20 minutes on the way home".
  [new RegExp(`\\b\\d+[A-Za-z]?\\s+(?:\\p{Lu}[\\p{L}'-]*\\.?\\s+){1,3}(?:${STREET})\\b\\.?`, "gu"), TAGS.ADDRESS],
  // Other long numbers (record or account numbers).
  [/\b\d{6,}\b/g, TAGS.ID],
  // Zip codes: 5 digits, only right after the word "zip", an address, or a
  // capitalised city or state ("Springfield 49007", "IL 62704").
  // Other 5-digit numbers stay, so "10000 steps" keeps its meaning.
  [/(?<=(?:\b[Zz]ip(?:\s+[Cc]ode)?:?|\[ADDRESS(?:_\d+)?\],?|\b\p{Lu}[\p{L}-]+,?)\s+)\d{5}(?:-\d{4})?\b/gu, TAGS.ZIP],
  // The word just before a zip code is almost always a city ("Springfield 49007").
  // A city and state are removed together: "Springfield, IL 62704".
  [/(?<![\p{L}])\p{Lu}[\p{L}-]+(?:,?\s+\p{Lu}[\p{L}-]+)?,?\s+(?=\[ZIP(?:_\d+)?\])/gu, TAGS.ADDRESS, "city"],
  // Names after a clue word: "my sister Anna", "Dr. Smith", "my name is Sam".
  // No "ignore case" flag here: the name itself must start with a capital
  // letter, so "call me tomorrow" stays as it is. The clue word stays.
  [new RegExp(`\\b([Mm]y\\s+(?:${RELATION})(?:\\s+is|,)?\\s+)\\p{Lu}[\\p{L}'-]+`, "gu"), TAGS.NAME, "keepClue"],
  [/\b((?:Dr|Mr|Mrs|Ms|Miss|Prof)\.?\s+)\p{Lu}[\p{L}'-]+/gu, TAGS.NAME, "keepClue"],
  [/\b((?:[Mm]y name is|I am called|I'm called|[Cc]all me)\s+)\p{Lu}[\p{L}'-]+/gu, TAGS.NAME, "keepClue"],
];

// ---- Putting details back (the "vault") ----
// For the AI, each detail gets a numbered tag: [PHONE_1], [PATIENT_1].
// The vault is a private list of what each tag stands for. It stays on our
// server and is never sent. When the AI answers, restore() puts the real
// details back, so the doctor and patient never see a tag.
// The same detail always gets the same tag within one vault.
export const makeVault = () => ({ byTag: new Map(), byValue: new Map(), counts: {} });

const tagFor = (vault, tag, original) => {
  if (!vault) return tag;
  const kind = tag.slice(1, -1);
  const key = `${kind}\u0000${original}`;
  let numbered = vault.byValue.get(key);
  if (!numbered) {
    vault.counts[kind] = (vault.counts[kind] ?? 0) + 1;
    numbered = `[${kind}_${vault.counts[kind]}]`;
    vault.byValue.set(key, numbered);
    vault.byTag.set(numbered, original);
  }
  return numbered;
};

// Counts and replaces one rule.
//   "keepClue": keeps the clue word in group 1 ("my sister "), tags the rest.
//   "city":     tags the city, keeps one space before the zip code tag.
const applyRule = (text, [regex, tag, how], counter, vault) =>
  text.replace(regex, (match, ...rest) => {
    counter.count++;
    if (how === "keepClue") {
      const clue = rest[0];
      return clue + tagFor(vault, tag, match.slice(clue.length));
    }
    if (how === "city") return `${tagFor(vault, tag, match.replace(/,?\s+$/, ""))} `;
    return tagFor(vault, tag, match);
  });

// Removes PHI from one text. Never throws on odd input: non-text gives "".
// With a vault, the tags are numbered and can be put back with restore().
export const redact = (text, known = {}, vault = null) => {
  if (typeof text !== "string" || text === "") return { text: "", count: 0 };
  const counter = { count: 0 };
  let out = text;
  for (const rule of knownRules(known)) out = applyRule(out, rule, counter, vault);
  for (const rule of PATTERN_RULES) out = applyRule(out, rule, counter, vault);
  return { text: out, count: counter.count };
};

// Removes PHI from many texts (for example every chat message).
// Returns the clean texts and the total count. Share one vault for a whole
// chat, so a detail has the same tag in every message.
export const redactAll = (texts, known = {}, vault = null) => {
  let count = 0;
  const clean = texts.map((t) => {
    const r = redact(t, known, vault);
    count += r.count;
    return r.text;
  });
  return { texts: clean, count };
};

// Puts the real details back into a text, or into every text inside a list
// or object (the AI's whole answer). Tags not in the vault stay as they are:
// findTags() finds them, so the doctor must fix them before approving.
export const restore = (value, vault) => {
  if (typeof value === "string") {
    return value.replace(/\[[A-Z]+_\d+\]/g, (tag) => vault?.byTag.get(tag) ?? tag);
  }
  if (Array.isArray(value)) return value.map((v) => restore(v, vault));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restore(v, vault)]));
  }
  return value;
};

// Every tag left in a text, list or object, for example "[PHONE]" that the
// AI wrote itself. Empty list = nothing to fix.
const TAG_PATTERN = new RegExp(`\\[(?:${Object.keys(TAGS).join("|")})(?:_\\d+)?\\]`, "g");
export const findTags = (value) => {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === "string") for (const m of v.match(TAG_PATTERN) ?? []) found.add(m);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return [...found];
};
