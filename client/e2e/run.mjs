// Runs the browser tests (task T25). In client/: npm run e2e
//
// 1. Builds the website for the test ports (into e2e/.build, so your own
//    build folder is not touched). Skip with: npm run e2e -- --no-build
// 2. Starts a fake AI, the API server (without timers), the worker and the
//    website, each on its own test port. Test jobs use queue names that
//    start with "e2e.", so your own worker never sees them.
// 3. Runs Cypress in a hidden browser.
// 4. Stops everything, deletes the test users (e-mails e2e-...@test.local)
//    and the test queues.
//
// The tests use the development database from server/.env.
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(here, "..");
const serverDir = path.resolve(clientDir, "../server");
const buildDir = path.join(here, ".build");
const PORTS = { api: 8090, web: 8091, llm: 8092 };
const API = `http://localhost:${PORTS.api}/api/v1`;
const PREFIX = "e2e.";
const isWindows = process.platform === "win32";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const children = [];
const start = (name, args, opts = {}) => {
  const child = spawn(process.execPath, [...args, "--claude-test-run"], { stdio: ["ignore", "pipe", "pipe"], ...opts });
  child.stdout.on("data", (d) => process.env.E2E_VERBOSE && process.stdout.write(`[${name}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${name}] ${d}`));
  children.push(child);
  return child;
};
const waitFor = async (url, name, ms = 60000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`${name} did not start`);
};

// Removes the test users (their data goes with them) and the test queues.
const cleanup = async () => {
  const req = createRequire(path.join(serverDir, "package.json"));
  req("dotenv").config({ path: path.join(serverDir, ".env"), quiet: true });
  const { Client } = req("pg");
  const db = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await db.connect();
  const { rowCount } = await db.query(`DELETE FROM "User" WHERE email LIKE 'e2e-%@test.local'`);
  await db.end();
  let queues = 0;
  try {
    process.env.QUEUE_PREFIX = PREFIX;
    const { JOBS, queueNames } = await import(pathToFileURL(path.join(serverDir, "lib/jobRules.js")).href);
    const q = await import(pathToFileURL(path.join(serverDir, "lib/queue.js")).href);
    const ch = await q.getChannel();
    for (const job of Object.keys(JOBS)) {
      for (const name of Object.values(queueNames(job, PREFIX))) {
        await ch.deleteQueue(name);
        queues++;
      }
    }
    await q.closeQueue();
  } catch (err) {
    console.log(`(could not remove the test queues: ${err.message})`);
  }
  console.log(`cleanup: ${rowCount} test users and ${queues} test queues removed`);
};

let exitCode = 1;
try {
  await cleanup();

  if (!process.argv.includes("--no-build")) {
    console.log("building the website for the tests...");
    const build = spawnSync(isWindows ? "npm.cmd" : "npm", ["run", "build"], {
      cwd: clientDir,
      stdio: "inherit",
      shell: isWindows,
      env: { ...process.env, REACT_APP_BASE_URL: API, REACT_APP_DEMO_CONTENT: "false", BUILD_PATH: buildDir, DISABLE_ESLINT_PLUGIN: "true", GENERATE_SOURCEMAP: "false" },
    });
    if (build.status !== 0) throw new Error("the build failed");
  }

  const common = {
    ...process.env,
    QUEUE_PREFIX: PREFIX,
    FRONTEND_URL: `http://localhost:${PORTS.web}`,
    // The fake NPI Registry (in fake-llm.mjs), so tests never call the real one.
    NPI_REGISTRY_URL: `http://localhost:${PORTS.llm}/npi/`,
  };
  start("ai", [path.join(here, "fake-llm.mjs"), String(PORTS.llm)]);
  start("api", [path.join(here, "api-server.mjs"), serverDir, String(PORTS.api)], { cwd: serverDir, env: common });
  start("worker", [path.join(serverDir, "worker/index.js")], {
    cwd: serverDir,
    env: {
      ...common,
      NODE_ENV: "development",
      OPENROUTER_BASE_URL: `http://localhost:${PORTS.llm}/api/v1`,
      OPENROUTER_API_KEY: "e2e-fake-key",
      OPENROUTER_MODEL: "e2e/fake-model",
      LLM_BAA_SIGNED: "false",
      // No real e-mails from the tests.
      SMTP_HOST: "",
    },
  });
  start("web", [path.join(here, "static-server.mjs"), buildDir, String(PORTS.web)]);
  await waitFor(`${API}/health`, "the API server");
  await waitFor(`http://localhost:${PORTS.web}/`, "the website");
  await sleep(2000); // let the worker connect to RabbitMQ

  const cypress = spawnSync(isWindows ? "npx.cmd" : "npx", ["cypress", "run", "--browser", "electron", "--config", `baseUrl=http://localhost:${PORTS.web}`, "--expose", `apiUrl=${API}`], {
    cwd: clientDir,
    stdio: "inherit",
    shell: isWindows,
  });
  exitCode = cypress.status ?? 1;
} catch (err) {
  console.error(`e2e: ${err.message}`);
} finally {
  for (const c of children) c.kill();
  await sleep(1000);
  try {
    await cleanup();
  } catch (err) {
    console.error(`cleanup failed: ${err.message}`);
  }
}
process.exit(exitCode);
