import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { redact, redactAll, TAGS, makeVault, restore, findTags } from "../lib/redact.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const { chats } = JSON.parse(fs.readFileSync(path.join(here, "fixtures/phi-chats.json"), "utf8"));

// ---- The fake chats (spec SC-005): no PHI may get through ----
for (const chat of chats) {
  test(`fixture: ${chat.title}`, () => {
    const { texts, count } = redactAll(chat.messages, chat.known);
    const all = texts.join("\n");
    for (const phi of chat.mustRemove) {
      assert.ok(!all.toLowerCase().includes(phi.toLowerCase()), `PHI left in the text: "${phi}"\n---\n${all}`);
    }
    for (const word of chat.mustKeep) {
      assert.ok(all.includes(word), `Normal words were removed: "${word}"\n---\n${all}`);
    }
    if (chat.mustRemove.length > 0) assert.ok(count >= chat.mustRemove.length, `count ${count}`);
  });
}

// ---- Each rule on its own ----
test("known names become [PATIENT] and [DOCTOR], whole words only", () => {
  const known = { patient: { name: "Ann Smith" }, doctor: { firstName: "Bob", lastName: "Stone" } };
  const r = redact("Ann told Dr Stone about her Annual review. Bob agreed. Smithfield is far.", known);
  assert.equal(r.text, "[PATIENT] told Dr [DOCTOR] about her Annual review. [DOCTOR] agreed. Smithfield is far.");
  assert.equal(r.count, 3);
});

test("names in lower case are found too", () => {
  const r = redact("william said hi", { patient: { name: "William" } });
  assert.equal(r.text, `${TAGS.PATIENT} said hi`);
});

test("a known phone number is found with any separators", () => {
  const known = { doctor: { phoneNumber: "2125550148" } };
  for (const phone of ["2125550148", "212-555-0148", "(212) 555 0148", "212.555.0148"]) {
    assert.ok(!redact(`call ${phone} now`, known).text.includes("0148"), phone);
  }
});

test("emails, links and IP addresses", () => {
  const r = redact("mail a.b@mail.co.uk or see www.site.org/x and 10.0.0.1");
  assert.equal(r.text, `mail ${TAGS.EMAIL} or see ${TAGS.URL} and ${TAGS.IP}`);
});

test("dates in several forms", () => {
  for (const d of ["2026-12-27", "27/12/2026", "12-27-26", "27 December 2026", "December 27th, 2026", "3rd of May"]) {
    assert.equal(redact(`on ${d} I felt low`).text, `on ${TAGS.DATE} I felt low`, d);
  }
});

test("ID numbers, zip codes and street addresses", () => {
  assert.equal(redact("ssn 123-45-6789").text, `ssn ${TAGS.ID}`);
  assert.equal(redact("zip 90210").text, `zip ${TAGS.ZIP}`);
  assert.equal(redact("I live at 12 Oak Street now").text, `I live at ${TAGS.ADDRESS} now`);
});

test("real addresses and zip codes are still removed", () => {
  const cases = [
    ["12 Oak street", TAGS.ADDRESS],
    ["4B Elm Rd", TAGS.ADDRESS],
    ["7 North Park Ave.", TAGS.ADDRESS],
    ["zip code 49007", `zip code ${TAGS.ZIP}`],
    ["Springfield 49007", `${TAGS.ADDRESS} ${TAGS.ZIP}`],
    ["Springfield, IL 62704-1234", `${TAGS.ADDRESS} ${TAGS.ZIP}`],
  ];
  for (const [input, output] of cases) assert.equal(redact(input).text, output, input);
  assert.equal(
    redact("My sister Anna lives at 12 Oak Street, Springfield 49007.").text,
    `My sister ${TAGS.NAME} lives at ${TAGS.ADDRESS}, ${TAGS.ADDRESS} ${TAGS.ZIP}.`
  );
});

// These used to lose health facts: "way", "place" and "dr" looked like
// street words, and every 5-digit number looked like a zip code.
test("everyday health sentences stay whole", () => {
  for (const s of [
    "I walk 20 minutes on the way home.",
    "I took 2 pills from my dr last week.",
    "I spent 3 days at the place my mom lives.",
    "I walked 10000 steps yesterday.",
    "I earn 45000 a year and worry about money.",
    "I drive 2 hours a day on the highway.",
    "My mood is 4 out of 10 on most days.",
  ]) {
    assert.equal(redact(s).text, s, s);
  }
});

test("with a vault, tags are numbered and the details can be put back", () => {
  const vault = makeVault();
  const known = { patient: { name: "Maya Brooks" } };
  const a = redact("Maya called 212-555-0148 and 212-555-0199.", known, vault).text;
  const b = redact("Maya will call 212-555-0148 again.", known, vault).text;
  assert.equal(a, "[PATIENT_1] called [PHONE_1] and [PHONE_2].");
  assert.equal(b, "[PATIENT_1] will call [PHONE_1] again.", "the same detail keeps its tag");
  assert.equal(restore(a, vault), "Maya called 212-555-0148 and 212-555-0199.");
  const sister = redact("my sister Anna lives in Springfield 49007", {}, vault).text;
  assert.equal(sister, "my sister [NAME_1] lives in [ADDRESS_1] [ZIP_1]");
  assert.equal(restore(sister, vault), "my sister Anna lives in Springfield 49007");
  assert.deepEqual(
    restore({ x: ["[PHONE_2]", "[PHONE]", "[PHONE_9]"], n: 7 }, vault),
    { x: ["212-555-0199", "[PHONE]", "[PHONE_9]"], n: 7 },
    "unknown tags stay"
  );
});

test("findTags finds every tag left, numbered or not", () => {
  assert.deepEqual(findTags({ a: "Call [PHONE] or [NAME_3].", b: ["fine", "[DATE]"] }), ["[PHONE]", "[NAME_3]", "[DATE]"]);
  assert.deepEqual(findTags("A [note] and 988 are fine."), []);
});

test("names after clue words; the clue word stays", () => {
  assert.equal(redact("my sister Anna is kind").text, `my sister ${TAGS.NAME} is kind`);
  assert.equal(redact("My boss is Kevin").text, `My boss is ${TAGS.NAME}`);
  assert.equal(redact("I saw Mrs. Patel").text, `I saw Mrs. ${TAGS.NAME}`);
  assert.equal(redact("call me Sam").text, `call me ${TAGS.NAME}`);
});

test("no clue word and no capital: normal words stay", () => {
  for (const s of ["call me tomorrow", "my sister is kind", "this is Monday", "I slept 5 hours", "PHQ-9 was 14"]) {
    assert.equal(redact(s).text, s, s);
  }
});

test("the count adds up across many texts", () => {
  const r = redactAll(["a@b.co", "fine", "call 555-123-4567"]);
  assert.deepEqual(r.texts, [TAGS.EMAIL, "fine", `call ${TAGS.PHONE}`]);
  assert.equal(r.count, 2);
});

test("odd input never throws", () => {
  for (const input of [undefined, null, 42, {}, ""]) {
    assert.deepEqual(redact(input), { text: "", count: 0 });
  }
  assert.deepEqual(redact("hello", { patient: { name: "" }, doctor: {} }), { text: "hello", count: 0 });
  assert.equal(redact("a (b) [c] *d*", { patient: { name: "(b)" } }).text.includes("[c]"), true, "special characters in names are safe");
});
