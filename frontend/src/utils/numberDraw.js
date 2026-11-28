// Number Draw helpers shared by admin tabs and the draw screen

const DEFAULT_SESSION_PRIZES = 20;

// Prize count per session as an array of length total_sessions.
// Reads session_config.session_prizes, falling back to prizes_per_session.
export function getSessionPrizeCounts(event) {
    const total = Math.max(1, Number(event?.total_sessions) || 1);
    const fallback = Number(event?.prizes_per_session) || DEFAULT_SESSION_PRIZES;
    // session_config is JSONB (an object), but tolerate a JSON string too
    let config = event?.session_config;
    if (typeof config === 'string') {
        try { config = JSON.parse(config); } catch { config = null; }
    }
    const configured = config?.session_prizes;
    return Array.from({ length: total }, (_, i) => {
        // 0 is a real value (a session with no prizes yet, set by syncSessionConfig)
        const raw = Array.isArray(configured) ? configured[i] : undefined;
        const n = Number(raw);
        return raw != null && raw !== '' && n >= 0 ? n : fallback;
    });
}

export function getSessionPrizeCount(event, session) {
    return getSessionPrizeCounts(event)[session - 1] ?? (Number(event?.prizes_per_session) || DEFAULT_SESSION_PRIZES);
}

// Resize the per-session array when total_sessions changes (new sessions copy the last value)
export function resizeSessionPrizes(list, total) {
    const base = Array.isArray(list) && list.length ? list : [DEFAULT_SESSION_PRIZES];
    return Array.from({ length: Math.max(1, total) }, (_, i) => base[i] ?? base[base.length - 1]);
}
