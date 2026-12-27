// Prisma settings (Prisma 7 reads the database URL from here).
// Prisma does not load .env by itself, so we load it first.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // The Supabase session pooler URL. Used by "prisma migrate".
  datasource: { url: process.env.DATABASE_URL },
});
