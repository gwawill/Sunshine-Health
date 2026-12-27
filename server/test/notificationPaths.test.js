import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { NOTIFICATION_PATHS } from "../lib/notificationPaths.js";

// Reads the real page list from the client, so this test fails if a
// notification ever points to a page that does not exist.
const here = path.dirname(fileURLToPath(import.meta.url));
const appJs = fs.readFileSync(path.join(here, "../../client/src/App.js"), "utf8");
const clientPaths = [...appJs.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);

test("the client page list could be read", () => {
  assert.ok(clientPaths.includes("/"), "App.js should have a / route");
  assert.ok(clientPaths.length >= 10);
});

for (const [name, target] of Object.entries(NOTIFICATION_PATHS)) {
  test(`${name} (${target}) is a real client page`, () => {
    assert.ok(target.startsWith("/"), "must start with /, or the browser treats it as relative");
    assert.ok(clientPaths.includes(target), `${target} is not in client/src/App.js`);
  });
}

test("no controller writes a notification link by hand", () => {
  // Every onClickPath must come from NOTIFICATION_PATHS.
  const dir = path.join(here, "../controllers");
  for (const file of fs.readdirSync(dir)) {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    const handWritten = [...text.matchAll(/onClickPath:\s*["'`]/g)];
    assert.equal(handWritten.length, 0, `${file} has a hand-written onClickPath`);
  }
});
