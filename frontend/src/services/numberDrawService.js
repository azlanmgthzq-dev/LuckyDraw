// numberDrawService.js — Number Draw sessions (admin only, protected by RLS)
import { supabase, check } from './supabaseClient';

const numberDrawService = {
    // Prizes assigned to a session, in draw order
    async getSessionPrizes(eventId, session) {
        return check(await supabase
            .from('prizes')
            .select('id, title, image_url, prize_order, is_mystery')
            .eq('event_id', eventId)
            .eq('session_number', session)
            .order('prize_order', { ascending: true }));
    },

    async getSessionResults(eventId, session) {
        return check(await supabase
            .from('number_draw_results')
            .select('id, lucky_number, prize_id, drawn_at, prizes ( title, prize_order )')
            .eq('event_id', eventId)
            .eq('session_number', session)
            .order('id', { ascending: true }));
    },

    // { total, available, max } for the event's lucky number pool
    async getPoolStats(eventId) {
        const rows = check(await supabase
            .from('lucky_numbers')
            .select('number, is_drawn')
            .eq('event_id', eventId));
        return {
            total: rows.length,
            available: rows.filter(r => !r.is_drawn).length,
            max: rows.reduce((m, r) => Math.max(m, r.number), 0),
        };
    },

    // Runs the server-side draw; returns [{ lucky_number, prize_id, prize_title }]
    async drawSession(eventId, session) {
        return check(await supabase.rpc('draw_lucky_numbers', { p_event_id: Number(eventId), p_session: Number(session) }));
    },

    // Every lucky number in the event's pool, ascending
    async getPool(eventId) {
        return check(await supabase
            .from('lucky_numbers')
            .select('number')
            .eq('event_id', eventId)
            .order('number', { ascending: true }));
    },

    // Results for all sessions, in draw order
    async getAllResults(eventId) {
        return check(await supabase
            .from('number_draw_results')
            .select('id, session_number, lucky_number, prize_id, drawn_at, prizes ( title, prize_order )')
            .eq('event_id', eventId)
            .order('session_number', { ascending: true })
            .order('id', { ascending: true }));
    },

    // Final session: record a physically drawn number as the winner of a chosen prize
    async confirmManualWinner(eventId, luckyNumber, prizeId) {
        return check(await supabase.rpc('confirm_manual_number', {
            p_event_id: Number(eventId), p_number: Number(luckyNumber), p_prize_id: Number(prizeId),
        }));
    },

    // ── Scripted (must_win) lucky number per prize ──
    async getMustWin(prizeId) {
        const rows = check(await supabase
            .from('number_draw_scripted')
            .select('lucky_number')
            .eq('prize_id', prizeId)
            .eq('rule', 'must_win')
            .limit(1));
        return rows[0]?.lucky_number ?? null;
    },

    // Throws a readable error if the number can't be used as a must_win for this prize
    async validateMustWin(eventId, luckyNumber, prizeId) {
        const [registered, taken] = await Promise.all([
            supabase.from('lucky_numbers').select('number, is_drawn')
                .eq('event_id', eventId).eq('number', luckyNumber).maybeSingle(),
            supabase.from('number_draw_scripted').select('prize_id, prizes ( title )')
                .eq('event_id', eventId).eq('rule', 'must_win').eq('lucky_number', luckyNumber),
        ]);
        const num = check(registered);
        if (!num) throw new Error(`Nombor ${luckyNumber} belum didaftar / Lucky number ${luckyNumber} is not registered`);
        if (num.is_drawn) throw new Error(`Nombor ${luckyNumber} sudah dicabut / Lucky number ${luckyNumber} has already been drawn`);
        const other = check(taken).find(r => r.prize_id !== prizeId);
        if (other) {
            throw new Error(`Nombor ${luckyNumber} sudah ditetapkan untuk / is already scripted for "${other.prizes?.title ?? 'another prize'}"`);
        }
    },

    // Replaces any must_win row for the prize with one for luckyNumber
    async setMustWin(eventId, prizeId, luckyNumber, session) {
        await this.clearMustWin(prizeId);
        check(await supabase.from('number_draw_scripted').insert([{
            event_id: eventId,
            lucky_number: luckyNumber,
            rule: 'must_win',
            session_number: session,
            prize_id: prizeId,
        }]));
    },

    // Keep a prize's must_win row in step when the prize moves to another session
    async moveMustWinSession(prizeId, session) {
        check(await supabase.from('number_draw_scripted')
            .update({ session_number: session })
            .eq('prize_id', prizeId)
            .eq('rule', 'must_win'));
    },

    async hasResult(prizeId) {
        const rows = check(await supabase.from('number_draw_results').select('id').eq('prize_id', prizeId).limit(1));
        return rows.length > 0;
    },

    async clearMustWin(prizeId) {
        check(await supabase.from('number_draw_scripted').delete().eq('prize_id', prizeId).eq('rule', 'must_win'));
    },

    // ── Per-session blacklist ──
    // [{ lucky_number, session_number }] for the event
    async getBlacklist(eventId) {
        return check(await supabase
            .from('number_draw_scripted')
            .select('lucky_number, session_number')
            .eq('event_id', eventId)
            .eq('rule', 'blacklist'));
    },

    // isBlacklisted = current state; flips it
    async toggleBlacklist(eventId, number, sessionNumber, isBlacklisted) {
        if (isBlacklisted) {
            check(await supabase
                .from('number_draw_scripted')
                .delete()
                .eq('event_id', eventId)
                .eq('lucky_number', number)
                .eq('rule', 'blacklist')
                .eq('session_number', sessionNumber));
        } else {
            check(await supabase.from('number_draw_scripted').insert([{
                event_id: eventId,
                lucky_number: number,
                rule: 'blacklist',
                session_number: sessionNumber,
            }]));
        }
    },

    // Calls onChange whenever a result row is added for this event
    subscribeResults(eventId, onChange) {
        const channel = supabase
            .channel(`number-draw-results-${eventId}-${Math.random().toString(36).slice(2)}`)
            .on(
                'postgres_changes',
                { event: 'INSERT', schema: 'public', table: 'number_draw_results', filter: `event_id=eq.${eventId}` },
                onChange
            )
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    },
};

export default numberDrawService;
