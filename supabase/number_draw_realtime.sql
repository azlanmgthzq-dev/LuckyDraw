-- ============================================================
-- NUMBER DRAW — Phase 2: realtime for the draw screen
-- The Number Draw screen listens for new number_draw_results rows so it
-- updates when the admin triggers a draw. RLS still applies: only admins
-- (admin_all policy) receive the changes. Safe to re-run.
-- ============================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'number_draw_results'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE number_draw_results;
    END IF;
END $$;
