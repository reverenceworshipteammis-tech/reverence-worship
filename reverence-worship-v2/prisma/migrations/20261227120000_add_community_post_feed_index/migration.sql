CREATE INDEX "community_posts_deleted_at_created_at_id_idx"
ON "community_posts"("deleted_at", "created_at" DESC, "id" DESC);
