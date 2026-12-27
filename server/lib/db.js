// One shared Prisma client for the whole server.
// Prisma 7 needs a "driver adapter". We use the pg one for PostgreSQL.

// Load .env here too. ES modules run imports before app.js
// calls dotenv.config(), so this file would see an empty env otherwise.
import "dotenv/config";
import fs from "fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";
import { fieldEncryption } from "./fieldCrypto.js";

// Health data must travel encrypted (spec rule A3).
// If DATABASE_CA_CERT points to Supabase's certificate file, we also check
// that we are talking to the real server. Without it, the link is still
// encrypted, but the server's identity is not checked.
const caPath = process.env.DATABASE_CA_CERT;
const ssl = caPath
  ? { ca: fs.readFileSync(caPath, "utf8") }
  : { rejectUnauthorized: false };

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
  ssl,
});

// Marked fields are encrypted on save and decrypted on read (design 7.3).
const prisma = new PrismaClient({ adapter }).$extends(fieldEncryption());

export default prisma;
