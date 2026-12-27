import { test } from "node:test";
import assert from "node:assert/strict";
import { poolConfig, transactionOptions } from "../lib/dbConfig.js";

const ENV = { DATABASE_URL: "postgresql://u:p@host:5432/db" };

test("defaults keep connections warm and limited", () => {
  const c = poolConfig(ENV);
  assert.equal(c.connectionString, ENV.DATABASE_URL);
  assert.equal(c.max, 5);
  assert.equal(c.min, 1);
  assert.equal(c.idleTimeoutMillis, 300000, "5 minutes, not pg's 10 seconds");
  assert.equal(c.connectionTimeoutMillis, 10000, "10 seconds, not forever");
  assert.equal(c.keepAlive, true);
  assert.equal(c.application_name, "sunshine-health");
});

test("the link is always encrypted", () => {
  assert.deepEqual(poolConfig(ENV).ssl, { rejectUnauthorized: false });
});

test("with a CA certificate, the server identity is checked", () => {
  const c = poolConfig({ ...ENV, DATABASE_CA_CERT: "ca.crt" }, () => "CERT TEXT");
  assert.deepEqual(c.ssl, { ca: "CERT TEXT" });
});

test("settings can be changed in .env", () => {
  const c = poolConfig({ ...ENV, DATABASE_POOL_MAX: "3", DATABASE_IDLE_TIMEOUT_MS: "60000" });
  assert.equal(c.max, 3);
  assert.equal(c.idleTimeoutMillis, 60000);
});

test("bad settings stop start-up with a clear message", () => {
  assert.throws(() => poolConfig({ ...ENV, DATABASE_POOL_MAX: "0" }), /DATABASE_POOL_MAX must be/);
  assert.throws(() => poolConfig({ ...ENV, DATABASE_POOL_MAX: "lots" }), /DATABASE_POOL_MAX must be/);
  assert.throws(() => poolConfig({ ...ENV, DATABASE_CONNECT_TIMEOUT_MS: "5" }), /DATABASE_CONNECT_TIMEOUT_MS/);
});

test("transactions wait 10 s to start and may run 20 s", () => {
  assert.deepEqual(transactionOptions({}), { maxWait: 10000, timeout: 20000 });
});
