// luckyNumberService.js — Lucky number pool for Number Draw events (admin only, protected by RLS)
import { supabase, check } from './supabaseClient';

// "1,2,3" / one per line / "1-56" ranges → sorted unique positive integers + rejected tokens
export function parseNumbers(text) {
    const numbers = new Set();
    const invalid = [];
    for (const raw of text.split(/[\s,;]+/)) {
        const token = raw.trim();
        if (!token) continue;
        const range = token.match(/^(\d+)-(\d+)$/);
        if (range) {
            const [a, b] = [Number(range[1]), Number(range[2])].sort((x, y) => x - y);
            if (b - a > 10000) { invalid.push(token); continue; }
            for (let n = a; n <= b; n++) if (n > 0) numbers.add(n);
        } else if (/^\d+$/.test(token) && Number(token) > 0) {
            numbers.add(Number(token));
        } else {
            invalid.push(token);
        }
    }
    return { numbers: [...numbers].sort((a, b) => a - b), invalid };
}

const luckyNumberService = {
    async getAll(eventId) {
        return check(await supabase
            .from('lucky_numbers')
            .select('*, prizes ( title )')
            .eq('event_id', eventId)
            .order('number', { ascending: true }));
    },

    // Already-registered numbers are skipped, not overwritten (keeps draw state intact)
    async register(eventId, numbers) {
        if (numbers.length === 0) return [];
        return check(await supabase
            .from('lucky_numbers')
            .upsert(
                numbers.map(number => ({ event_id: eventId, number })),
                { onConflict: 'event_id,number', ignoreDuplicates: true }
            )
            .select());
    },

    async deleteAll(eventId) {
        check(await supabase.from('lucky_numbers').delete().eq('event_id', eventId));
    },
};

export default luckyNumberService;
