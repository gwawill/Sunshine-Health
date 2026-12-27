// One shared Prisma client for the whole server.
// Prisma 7 needs a "driver adapter". We use the pg one for PostgreSQL,
// with our own connection pool, so we control its settings (task T07a).

// Load .env here too. ES modules run imports before app.js
// calls dotenv.config(), so this file would see an empty env otherwise.
import "dotenv/config";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";
import { fieldEncryption } from "./fieldCrypto.js";
import { poolConfig, transactionOptions } from "./dbConfig.js";

export const pool = new pg.Pool(poolConfig());

// Supabase may close a connection, for example one that sits idle.
// The adapter catches that, so the server keeps running, and the pool
// opens a new connection on the next request. By default the adapter
// stays silent, so we log it. Only the message: pg errors hold no
// patient data.
const logDbError = (err) => {
  console.error(`Database connection dropped: ${err.message}`);
};

const adapter = new PrismaPg(pool, {
  // prisma.$disconnect() also closes our pool.
  // Without it, the warm connection keeps scripts running forever.
  disposeExternalPool: true,
  // An idle connection in the pool dropped.
  onPoolError: logDbError,
  // A connection in use by a transaction dropped.
  onConnectionError: logDbError,
});

// Marked fields are encrypted on save and decrypted on read (design 7.3).
const prisma = new PrismaClient({
  adapter,
  transactionOptions: transactionOptions(),
}).$extends(fieldEncryption());

export default prisma;
