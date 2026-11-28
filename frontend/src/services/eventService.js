// eventService.js — Events via supabase-js (admin only, protected by RLS)
import { supabase, check } from './supabaseClient';

// Registration has no countdown; a far-future close time keeps time checks working
const FAR_FUTURE = '2099-12-31T23:59:59Z';

// Draw method config; session fields only matter for number draw
// session_prizes: [20, 20, 15] — prize count per session, saved as session_config
function toDrawConfig({ draw_method, total_sessions, session_prizes }) {
    if (draw_method === undefined) return {};
    if (draw_method !== 'number_draw') return { draw_method: 'name_draw' };
    const total = Math.max(1, Number(total_sessions) || 1);
    const counts = Array.from({ length: total }, (_, i) => Math.max(1, Number(session_prizes?.[i]) || 1));
    return {
        draw_method,
        total_sessions: total,
        session_config: { session_prizes: counts },
    };
}

const eventService = {
    async getAll() {
        return check(await supabase
            .from('events')
            .select('*')
            .eq('is_archived', false)
            .order('created_at', { ascending: false }));
    },

    async getById(id) {
        return check(await supabase.from('events').select('*').eq('id', id).single());
    },

    async create({ name, description, event_date, ...drawConfig }) {
        return check(await supabase
            .from('events')
            .insert([{
                name,
                description: description || null,
                event_date: event_date || null,
                status: 'draft',
                // name_draw is the column default; omit it so name-draw creates don't depend on the migration
                ...(drawConfig.draw_method === 'number_draw' ? toDrawConfig(drawConfig) : {}),
            }])
            .select()
            .single());
    },

    async update(id, { name, description, event_date, status, ...drawConfig }) {
        const fields = Object.fromEntries(
            Object.entries({ name, description, event_date, status, ...toDrawConfig(drawConfig) })
                .filter(([, v]) => v !== undefined)
        );
        return check(await supabase.from('events').update(fields).eq('id', id).select().single());
    },

    // Number draw: set session_config.session_prizes to the prize count of each session,
    // growing total_sessions if a prize sits in a higher session (it never shrinks).
    // Returns the event row (unchanged event if nothing differs).
    async syncSessionConfig(event, prizes) {
        if (event?.draw_method !== 'number_draw') return event;
        const counts = new Map();
        for (const p of prizes) {
            const s = Number(p.session_number);
            if (s > 0) counts.set(s, (counts.get(s) || 0) + 1);
        }
        const total = Math.max(1, Number(event.total_sessions) || 1, ...counts.keys());
        const session_prizes = Array.from({ length: total }, (_, i) => counts.get(i + 1) || 0);

        let config = event.session_config;
        if (typeof config === 'string') {
            try { config = JSON.parse(config); } catch { config = null; }
        }
        config = config && typeof config === 'object' ? config : {};
        if (total === Number(event.total_sessions)
            && JSON.stringify(config.session_prizes) === JSON.stringify(session_prizes)) {
            return event;
        }
        return check(await supabase
            .from('events')
            .update({ total_sessions: total, session_config: { ...config, session_prizes } })
            .eq('id', event.id)
            .select()
            .single());
    },

    async openRegistration(id) {
        return check(await supabase
            .from('events')
            .update({ registration_open: true, registration_closes_at: FAR_FUTURE, status: 'registration' })
            .eq('id', id)
            .select()
            .single());
    },

    async closeRegistration(id) {
        return check(await supabase
            .from('events')
            .update({ registration_open: false, status: 'ready' })
            .eq('id', id)
            .select()
            .single());
    },

    async archive(id) {
        return check(await supabase.from('events').update({ is_archived: true }).eq('id', id).select().single());
    },
};

export default eventService;
