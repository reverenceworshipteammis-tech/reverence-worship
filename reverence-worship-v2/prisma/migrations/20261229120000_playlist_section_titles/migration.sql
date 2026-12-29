ALTER TABLE "playlists" ADD COLUMN "section_titles" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
