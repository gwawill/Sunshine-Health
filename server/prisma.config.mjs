// Prisma settings (Prisma 7 reads the database URL from here).
// Prisma does not load .env by itself, so we load it first.
import "dotenv/config";
import { defineConfig } from "prisma/config";
import { migrationUrl } from "./lib/dbConfig.js";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Used by "prisma migrate": the session pooler (see lib/dbConfig.js).
  // The running app uses DATABASE_URL (the transaction pooler).
  datasource: { url: migrationUrl() },
});
