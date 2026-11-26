-- ============================================================
-- NUMBER DRAW — manual winner (final / Grand Prize session)
-- The admin draws a number physically from a bowl, then records it in
-- Draw Control with the prize it won. confirm_manual_number() awards that
-- number the chosen prize; the session comes from the prize. The blacklist is
-- NOT applied here: whatever number comes out of the bowl wins. Safe to re-run.
-- ============================================================

-- Earlier version took (event, session, number) and picked the prize itself
DROP FUNCTION IF EXISTS confirm_manual_number(INT, INT, INT);

CREATE OR REPLACE FUNCTION confirm_manual_number(p_event_id INT, p_number INT, p_prize_id INT)
RETURNS TABLE(lucky_number INT, prize_id INT, prize_title VARCHAR)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
    v_prize RECORD;
    v_drawn BOOLEAN;
BEGIN
    IF NOT is_admin() THEN RAISE EXCEPTION 'Access denied'; END IF;

    -- Same lock as draw_lucky_numbers so the two can't race
    PERFORM 1 FROM events e WHERE e.id = p_event_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Event not found'; END IF;

    SELECT ln.is_drawn INTO v_drawn
    FROM lucky_numbers ln
    WHERE ln.event_id = p_event_id AND ln.number = p_number;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lucky number % is not registered', p_number; END IF;
    IF v_drawn THEN RAISE EXCEPTION 'Lucky number % has already won', p_number; END IF;

    SELECT p.id, p.title, p.session_number INTO v_prize
    FROM prizes p
    WHERE p.id = p_prize_id AND p.event_id = p_event_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Prize not found for this event'; END IF;
    IF v_prize.session_number IS NULL THEN RAISE EXCEPTION 'Prize "%" has no session', v_prize.title; END IF;
    IF EXISTS (
        SELECT 1 FROM number_draw_results r
        WHERE r.event_id = p_event_id AND r.prize_id = p_prize_id
    ) THEN
        RAISE EXCEPTION 'Prize "%" has already been awarded', v_prize.title;
    END IF;

    UPDATE lucky_numbers ln
    SET is_drawn = TRUE, drawn_session = v_prize.session_number, drawn_at = NOW(), prize_id = v_prize.id
    WHERE ln.event_id = p_event_id AND ln.number = p_number;

    INSERT INTO number_draw_results (event_id, session_number, lucky_number, prize_id)
    VALUES (p_event_id, v_prize.session_number, p_number, v_prize.id);

    lucky_number := p_number;
    prize_id := v_prize.id;
    prize_title := v_prize.title;
    RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION confirm_manual_number(INT, INT, INT) FROM anon, public;
GRANT EXECUTE ON FUNCTION confirm_manual_number(INT, INT, INT) TO authenticated;
