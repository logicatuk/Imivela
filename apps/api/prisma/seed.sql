-- Optional raw seed: feature flags only. Demo profiles are seeded by prisma/seed.ts (labelled Demo).
INSERT INTO "FeatureFlag" ("key","enabled") VALUES ('waitlist',true),('boosts',false),('travelMode',false)
ON CONFLICT ("key") DO NOTHING;
