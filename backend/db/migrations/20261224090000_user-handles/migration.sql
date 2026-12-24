-- Everybody can be mentioned: give each account without a handle one derived from its email address
WITH base AS (
  SELECT id, lower(regexp_replace(split_part("email", '@', 1), '[^A-Za-z0-9_-]', '', 'g')) AS stem
  FROM "users"
  WHERE "handle" IS NULL AND "isSystem" = false AND "isActive" = true
), padded AS (
  SELECT id, left(CASE WHEN length(stem) < 3 THEN 'user' || stem ELSE stem END, 24) AS stem FROM base
), ranked AS (
  SELECT id, stem, row_number() OVER (PARTITION BY stem ORDER BY id) AS n FROM padded
)
UPDATE "users" u
SET "handle" = CASE
  WHEN r.n = 1 AND NOT EXISTS (SELECT 1 FROM "users" x WHERE lower(x."handle") = r.stem) THEN r.stem
  ELSE r.stem || '-' || left(replace(u.id::text, '-', ''), 6)
END
FROM ranked r
WHERE u.id = r.id;
