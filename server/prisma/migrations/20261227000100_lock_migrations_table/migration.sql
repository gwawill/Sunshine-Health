-- Prisma makes this table itself, so the first migration could not lock it.
-- Turn on RLS here too, so every table is locked (spec rule A3).
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
