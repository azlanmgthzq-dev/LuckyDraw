-- ============================================================
-- NUMBER DRAW — Phase 1: schema + draw function
-- Safe to re-run (idempotent). Run AFTER supabase_setup.sql.
-- ============================================================

-- Draw method + session config on events
ALTER TABLE events ADD COLUMN IF NOT EXISTS draw_method VARCHAR(20) DEFAULT 'name_draw'
    CHECK (draw_method IN ('name_draw', 'number_draw'));
ALTER TABLE events ADD COLUMN IF NOT EXISTS total_sessions INT DEFAULT 1;
ALTER TABLE events ADD COLUMN IF NOT EXISTS prizes_per_session INT DEFAULT 20;
-- Per-session prize counts: {"session_prizes": [20, 20, 15]} (falls back to prizes_per_session)
ALTER TABLE events ADD COLUMN IF NOT EXISTS session_config JSONB DEFAULT '{}';

-- Which session a prize belongs to (number draw only; NULL for name draw)
ALTER TABLE prizes ADD COLUMN IF NOT EXISTS session_number INT;

-- Lucky numbers pool
CREATE TABLE IF NOT EXISTS lucky_numbers (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    number INT NOT NULL,
    is_drawn BOOLEAN DEFAULT FALSE,
    drawn_session INT,
    drawn_at TIMESTAMPTZ,
    prize_id INT REFERENCES prizes(id) ON DELETE SET NULL,
    UNIQUE(event_id, number)
);

-- Session results for number draw
CREATE TABLE IF NOT EXISTS number_draw_results (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    session_number INT NOT NULL,
    lucky_number INT NOT NULL,
    prize_id INT REFERENCES prizes(id) ON DELETE SET NULL,
    drawn_at TIMESTAMPTZ DEFAULT NOW()
);

-- Scripted rules for number draw
CREATE TABLE IF NOT EXISTS number_draw_scripted (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    lucky_number INT,
    rule VARCHAR(20) NOT NULL CHECK (rule IN ('must_win', 'blacklist')),
    session_number INT,
    prize_id INT REFERENCES prizes(id) ON DELETE CASCADE
);

-- RLS (admin only)
ALTER TABLE lucky_numbers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE number_draw_results  ENABLE ROW LEVEL SECURITY;
ALTER TABLE number_draw_scripted ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['lucky_numbers','number_draw_results','number_draw_scripted']
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS admin_all ON %I', t);
        EXECUTE format(
            'CREATE POLICY admin_all ON %I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t);
    END LOOP;
END $$;

-- ------------------------------------------------------------
-- draw_lucky_numbers(event, session)
-- Draws one number per remaining prize in the session, up to the session's prize
-- count: session_config.session_prizes[session-1], else prizes_per_session.
-- must_win rules for that prize win first; otherwise a random available number
-- that is not blacklisted for this session and not reserved as must_win for another prize.
-- Table aliases are used everywhere because the OUT columns (lucky_number,
-- prize_id) share names with table columns.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION draw_lucky_numbers(p_event_id INT, p_session INT)
RETURNS TABLE(lucky_number INT, prize_id INT, prize_title VARCHAR)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_prizes_per_session INT;
    v_prize RECORD;
    v_number INT;
BEGIN
    IF NOT is_admin() THEN RAISE EXCEPTION 'Access denied'; END IF;

    -- Lock the event row so two concurrent draws can't pick the same numbers
    SELECT COALESCE(
               (e.session_config -> 'session_prizes' ->> (p_session - 1))::INT,
               e.prizes_per_session
           )
    INTO v_prizes_per_session
    FROM events e WHERE e.id = p_event_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

    FOR v_prize IN
        SELECT p.id, p.title
        FROM prizes p
        WHERE p.event_id = p_event_id
          AND p.session_number = p_session
          AND NOT EXISTS (
              SELECT 1 FROM number_draw_results r
              WHERE r.event_id = p_event_id AND r.prize_id = p.id
          )
        ORDER BY p.prize_order
        LIMIT COALESCE(v_prizes_per_session, 20)
    LOOP
        v_number := NULL;

        -- Scripted must_win for this prize/session
        SELECT ln.number INTO v_number
        FROM lucky_numbers ln
        JOIN number_draw_scripted nds
          ON nds.lucky_number = ln.number AND nds.event_id = p_event_id
        WHERE ln.event_id = p_event_id
          AND ln.is_drawn = FALSE
          AND nds.rule = 'must_win'
          AND nds.session_number = p_session
          AND nds.prize_id = v_prize.id
        LIMIT 1;

        -- Otherwise random: skip blacklisted and numbers reserved for other must_win prizes
        IF v_number IS NULL THEN
            SELECT ln.number INTO v_number
            FROM lucky_numbers ln
            WHERE ln.event_id = p_event_id
              AND ln.is_drawn = FALSE
              AND NOT EXISTS (
                  SELECT 1 FROM number_draw_scripted nds
                  WHERE nds.event_id = p_event_id
                    AND nds.lucky_number = ln.number
                    AND (
                        nds.rule = 'must_win'
                        -- blacklist applies to its session only (NULL = every session)
                        OR (nds.rule = 'blacklist' AND (nds.session_number IS NULL OR nds.session_number = p_session))
                    )
              )
            ORDER BY RANDOM()
            LIMIT 1;
        END IF;

        IF v_number IS NOT NULL THEN
            UPDATE lucky_numbers ln
            SET is_drawn = TRUE, drawn_session = p_session, drawn_at = NOW(), prize_id = v_prize.id
            WHERE ln.event_id = p_event_id AND ln.number = v_number;

            INSERT INTO number_draw_results (event_id, session_number, lucky_number, prize_id)
            VALUES (p_event_id, p_session, v_number, v_prize.id);

            lucky_number := v_number;
            prize_id := v_prize.id;
            prize_title := v_prize.title;
            RETURN NEXT;
        END IF;
    END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION draw_lucky_numbers(INT, INT) FROM anon, public;
GRANT EXECUTE ON FUNCTION draw_lucky_numbers(INT, INT) TO authenticated;
