-- A display setting of the site's theme, on: whether the page header offers an Export menu, to
-- download a page as a PDF or a Word document (see `models/pageExport.ts`).
--
-- A data migration because a site's settings are read back from the `config` JSONB column verbatim,
-- so a key added in the code is missing from every site that already exists. On as it is for a new
-- site, the way the Print button is.
--
-- Only where the key is absent, so that running it again changes nothing.
UPDATE "sites"
SET "config" = jsonb_set(
		"config",
		'{theme}',
		'{"showExportBtn":true}'::jsonb || coalesce("config" -> 'theme', '{}'::jsonb),
		true
	)
WHERE "config" -> 'theme' -> 'showExportBtn' IS NULL;
