-- Partly known birth / death dates (year, year + month, or full date), an
-- "approximate" flag for each, and "deceased" for deaths with no date.
ALTER TABLE "Member"
  ADD COLUMN "birthYear" INTEGER,
  ADD COLUMN "birthMonth" INTEGER,
  ADD COLUMN "birthDay" INTEGER,
  ADD COLUMN "birthCirca" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "deathYear" INTEGER,
  ADD COLUMN "deathMonth" INTEGER,
  ADD COLUMN "deathDay" INTEGER,
  ADD COLUMN "deathCirca" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "deceased" BOOLEAN NOT NULL DEFAULT false;

-- Existing full dates are copied over unchanged. birthDate / deathDate stay
-- as sortable stand-ins that the app keeps in sync.
UPDATE "Member" SET
  "birthYear" = EXTRACT(YEAR FROM "birthDate")::INTEGER,
  "birthMonth" = EXTRACT(MONTH FROM "birthDate")::INTEGER,
  "birthDay" = EXTRACT(DAY FROM "birthDate")::INTEGER
WHERE "birthDate" IS NOT NULL;

UPDATE "Member" SET
  "deathYear" = EXTRACT(YEAR FROM "deathDate")::INTEGER,
  "deathMonth" = EXTRACT(MONTH FROM "deathDate")::INTEGER,
  "deathDay" = EXTRACT(DAY FROM "deathDate")::INTEGER,
  "deceased" = true
WHERE "deathDate" IS NOT NULL;
