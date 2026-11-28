import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import eventService from '../services/eventService';
import numberDrawService from '../services/numberDrawService';
import { exportNumberDrawReport } from '../utils/numberDrawReport';
import { getSessionPrizeCount } from '../utils/numberDraw';

// ── Timing ──────────────────────────────────────────────────────
const SPIN_MS = 80;                // slot number change while spinning
const MIN_SPIN_MS = 2000;         // all slots spin at least this long before the first lands
const REVEAL_WINDOW_MS = 4000;     // first → last slot landing, spread evenly (ends at 4s)
const REALTIME_DEBOUNCE_MS = 400;  // the draw inserts rows one by one; wait for the batch

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const DRUMROLL_SRC = '/sounds/drumroll.mp3';

// ── Text size (presenter control) ───────────────────────────────
const TEXT_SCALE_KEY = 'numberDraw.textScale';
const TEXT_SCALE_MIN = 80;
const TEXT_SCALE_MAX = 150;
const TEXT_SCALE_DEFAULT = 100;

const readTextScale = () => {
    const v = Number(typeof window !== 'undefined' && window.localStorage.getItem(TEXT_SCALE_KEY));
    return v >= TEXT_SCALE_MIN && v <= TEXT_SCALE_MAX ? v : TEXT_SCALE_DEFAULT;
};

// Sized in px so the control itself doesn't scale with the rem-based content.
const TextSizeControl = ({ value, onChange }) => {
    const [open, setOpen] = useState(false);
    return (
        <div className="fixed z-50 flex flex-col items-end" style={{ top: 12, right: 12, gap: 8 }}>
            <button
                type="button"
                onClick={() => setOpen(o => !o)}
                aria-label="Display settings"
                aria-expanded={open}
                className={`rounded-full bg-black/40 border border-white/10 transition-opacity hover:opacity-100 ${open ? 'opacity-100' : 'opacity-30'}`}
                style={{ width: 32, height: 32, fontSize: 16, lineHeight: '30px' }}
            >
                ⚙️
            </button>
            {open && (
                <div
                    className="rounded-lg bg-gray-950/85 border border-amber-500/30 text-west-cream font-oswald shadow-lg"
                    style={{ padding: '10px 12px', width: 200, fontSize: 12 }}
                >
                    <div className="flex justify-between uppercase tracking-widest text-west-muted" style={{ marginBottom: 6 }}>
                        <span>Text Size</span>
                        <span className="text-amber-300">{value}%</span>
                    </div>
                    <input
                        type="range"
                        min={TEXT_SCALE_MIN}
                        max={TEXT_SCALE_MAX}
                        step={5}
                        value={value}
                        onChange={e => onChange(Number(e.target.value))}
                        onDoubleClick={() => onChange(TEXT_SCALE_DEFAULT)}
                        className="w-full accent-amber-400 cursor-pointer"
                        title="Double-click to reset"
                    />
                </div>
            )}
        </div>
    );
};

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Full-screen gold confetti for ~3 seconds (same palette as DrawScreen)
const fireConfetti = () => {
    const end = Date.now() + 3000;
    const colors = ['#FFD700', '#D4A017', '#F5E6C8', '#C0392B', '#2D7D6F'];
    confetti({ particleCount: 160, spread: 100, origin: { y: 0.6 }, colors, zIndex: 9999 });
    (function frame() {
        confetti({ particleCount: 6, angle: 60, spread: 70, origin: { x: 0 }, colors, zIndex: 9999 });
        confetti({ particleCount: 6, angle: 120, spread: 70, origin: { x: 1 }, colors, zIndex: 9999 });
        if (Date.now() < end) requestAnimationFrame(frame);
    })();
};

// Pseudo-random 1..range from (tick, slot index) — keeps render pure while looking random
const spinNumber = (tick, index, range) => {
    let h = (tick * 374761393 + index * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) % range + 1;
};

// ── Spin slot ───────────────────────────────────────────────────
// state: idle (???) | spinning | landed | manual
const SpinSlot = ({ state, number, spinValue }) => {
    const base = 'w-28 md:w-36 h-full max-h-12 min-h-0 rounded-lg flex items-center justify-center font-rye tabular-nums';
    if (state === 'landed') {
        return (
            <div className={`${base} border-2 border-amber-400 bg-amber-500/10 shadow-[0_0_22px_rgba(251,191,36,0.55)] animate-winner-pulse motion-reduce:animate-none`}>
                <span key={number} className="text-lg md:text-2xl text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.6)] animate-number-land">
                    #{number} <span className="text-sm md:text-base">✨</span>
                </span>
            </div>
        );
    }
    if (state === 'manual') {
        return (
            <div className={`${base} border-2 border-green-500/70 bg-green-900/20 text-green-300 font-oswald font-semibold uppercase tracking-wider text-[10px] md:text-xs`}>
                🏆 Manual Draw
            </div>
        );
    }
    if (state === 'spinning') {
        return (
            <div className={`${base} border-2 border-amber-500/50 bg-gray-900/90 text-lg md:text-2xl text-amber-200/80`}>
                {spinValue}
            </div>
        );
    }
    return (
        <div className={`${base} border border-gray-600 bg-gray-800/90 text-base md:text-xl text-gray-500`}>
            ???
        </div>
    );
};

// ── Pool chip ───────────────────────────────────────────────────
const CHIP_STYLES = {
    available: 'bg-gray-800 border border-gray-600 text-gray-200',
    winner: 'bg-amber-500/20 border-2 border-amber-400 text-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.6)] scale-110',
    eliminated: 'bg-gray-900 border border-gray-700 text-gray-500 opacity-20',
    eligible: 'bg-gray-800 border-2 border-green-500 text-green-200 shadow-[0_0_10px_rgba(34,197,94,0.5)] animate-eligible-pulse motion-reduce:animate-none',
};

const PoolChip = ({ number, state }) => (
    <div className={`w-11 h-11 md:w-12 md:h-12 rounded-md flex items-center justify-center font-oswald font-bold text-sm md:text-base transition-all duration-300 ${CHIP_STYLES[state]}`}>
        {state === 'winner' ? <span className="animate-number-land">#{number}</span> : `#${number}`}
    </div>
);

const NumberDrawScreen = () => {
    const { eventId, session: sessionParam } = useParams();
    const session = Number(sessionParam);
    const navigate = useNavigate();

    const [eventData, setEventData] = useState(null);
    const [pool, setPool] = useState([]);           // [number]
    const [results, setResults] = useState([]);     // all sessions
    const [prizes, setPrizes] = useState([]);       // this session, by prize_order
    const [loading, setLoading] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');

    // idle → spinning → revealing → done (non-final). Final session is display only.
    const [phase, setPhase] = useState('idle');
    const [landed, setLanded] = useState(() => new Set()); // prize ids whose slot has landed
    const [tick, setTick] = useState(0);
    const [exporting, setExporting] = useState(false);
    const [textScale, setTextScale] = useState(readTextScale);

    // Tailwind sizes are rem-based, so scale the root font size while this screen is mounted.
    useEffect(() => {
        const root = document.documentElement;
        root.style.fontSize = `${textScale}%`;
        localStorage.setItem(TEXT_SCALE_KEY, String(textScale));
    }, [textScale]);
    useEffect(() => () => { document.documentElement.style.fontSize = ''; }, []);

    const phaseRef = useRef(phase);
    phaseRef.current = phase;
    const landedRef = useRef(landed);
    landedRef.current = landed;
    const timersRef = useRef([]);
    const drumrollRef = useRef(null);   // HTMLAudioElement for drumroll.mp3
    const reducedMotion = prefersReducedMotion();

    const stopDrumRoll = () => {
        const audio = drumrollRef.current;
        if (!audio) return;
        audio.pause();
        audio.currentTime = 0;
    };

    // Plays from the start; no loop, so it stops by itself if it ends early
    const startDrumRoll = () => {
        if (!drumrollRef.current) drumrollRef.current = new Audio(DRUMROLL_SRC);
        const audio = drumrollRef.current;
        audio.currentTime = 0;
        audio.play().catch(() => {}); // missing file / blocked autoplay: draw continues silently
        audio.playbackRate = 0.80;
    };

    const totalSessions = Number(eventData?.total_sessions) || 1;
    const isFinal = !!eventData && session >= totalSessions;
    const sessionPrizeCount = eventData ? getSessionPrizeCount(eventData, session) : 0;

    const clearTimers = () => {
        timersRef.current.forEach(clearTimeout);
        timersRef.current = [];
    };

    // ── Load (also on session change — same component instance) ──
    useEffect(() => {
        let cancelled = false;
        clearTimers();
        setLoading(true);
        setErrorMsg('');
        setPhase('idle');
        setLanded(new Set());
        (async () => {
            try {
                const [ev, poolRows, res, przs] = await Promise.all([
                    eventService.getById(eventId),
                    numberDrawService.getPool(eventId),
                    numberDrawService.getAllResults(eventId),
                    numberDrawService.getSessionPrizes(eventId, session),
                ]);
                if (cancelled) return;
                setEventData(ev);
                setPool(poolRows.map(r => r.number));
                setResults(res);
                setPrizes(przs);
                const current = res.filter(r => r.session_number === session);
                if (current.length > 0) {
                    // Already drawn: show the numbers straight away
                    setLanded(new Set(current.map(r => r.prize_id)));
                    if (session < (Number(ev.total_sessions) || 1)) setPhase('done');
                }
            } catch (err) {
                if (!cancelled) setErrorMsg(`Failed to load session: ${err.message}`);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [eventId, session]);

    useEffect(() => () => {
        clearTimers();
        confetti.reset();
        stopDrumRoll();
        if (drumrollRef.current) {
            drumrollRef.current.removeAttribute('src');
            drumrollRef.current.load();
            drumrollRef.current = null;
        }
    }, []);

    // ── Spin ticker ──
    const spinning = phase === 'spinning' || phase === 'revealing';
    useEffect(() => {
        if (!spinning || reducedMotion) return;
        const id = setInterval(() => setTick(t => t + 1), SPIN_MS);
        return () => clearInterval(id);
    }, [spinning, reducedMotion]);

    // Land slots one by one (top to bottom), lighting the pool chip at the same moment
    const landSlots = useCallback((prizeIds) => {
        clearTimers();
        if (prizeIds.length === 0) { setPhase('done'); return; }
        setPhase('revealing');
        // Stagger scales with prize count so the last slot always lands REVEAL_WINDOW_MS after the first
        const stagger = prizeIds.length > 1 ? REVEAL_WINDOW_MS / (prizeIds.length - 1) : 0;
        prizeIds.forEach((id, i) => {
            timersRef.current.push(setTimeout(() => {
                setLanded(prev => new Set(prev).add(id));
            }, i * stagger));
        });
        timersRef.current.push(setTimeout(() => {
            setPhase('done');
            fireConfetti();
        }, (prizeIds.length - 1) * stagger + 600));
    }, []);

    // This session's results whose slot hasn't landed, in prize order
    const unlandedPrizeIds = useCallback((res) => {
        const ids = new Set(res.filter(r => r.session_number === session).map(r => r.prize_id));
        return prizes.filter(p => ids.has(p.id) && !landedRef.current.has(p.id)).map(p => p.id);
    }, [prizes, session]);

    // Spin everything, wait for the results, then land
    const runDraw = useCallback(async (getResults) => {
        setErrorMsg('');
        setPhase('spinning');
        const started = Date.now();
        let res;
        try {
            res = await getResults();
        } catch (err) {
            stopDrumRoll();
            setPhase('idle');
            setErrorMsg(`Draw failed: ${err.message}`);
            return;
        }
        await sleep(Math.max(0, MIN_SPIN_MS - (Date.now() - started)));
        setResults(res);
        const ids = unlandedPrizeIds(res);
        if (ids.length === 0) {
            stopDrumRoll();
            setPhase('idle');
            setErrorMsg('No numbers were drawn — check that lucky numbers are registered and prizes are assigned to this session.');
            return;
        }
        landSlots(ids);
    }, [unlandedPrizeIds, landSlots]);

    const handleDraw = () => {
        startDrumRoll(); // inside the click so the browser allows playback
        return runDrawRequest();
    };

    const runDrawRequest = () => runDraw(async () => {
        await numberDrawService.drawSession(eventId, session);
        return numberDrawService.getAllResults(eventId);
    });

    // ── Realtime: draw triggered from the dashboard ──
    useEffect(() => {
        let debounce;
        const unsubscribe = numberDrawService.subscribeResults(eventId, (payload) => {
            if (Number(payload.new?.session_number) !== session) return;
            clearTimeout(debounce);
            debounce = setTimeout(async () => {
                if (phaseRef.current !== 'idle') return; // already animating its own draw
                if (isFinal) {
                    // Display only: just show what was recorded
                    try {
                        const res = await numberDrawService.getAllResults(eventId);
                        setResults(res);
                        setLanded(new Set(res.filter(r => r.session_number === session).map(r => r.prize_id)));
                    } catch { /* keep current state */ }
                    return;
                }
                runDraw(() => numberDrawService.getAllResults(eventId));
            }, REALTIME_DEBOUNCE_MS);
        });
        return () => { clearTimeout(debounce); unsubscribe(); };
    }, [eventId, session, isFinal, runDraw]);

    const handleExport = async () => {
        setExporting(true);
        try {
            await exportNumberDrawReport(eventData);
        } catch (err) {
            setErrorMsg(`Export failed: ${err.message}`);
        } finally {
            setExporting(false);
        }
    };

    // ── Derived view state ──
    const resultByNumber = new Map(results.map(r => [r.lucky_number, r]));
    const resultByPrize = new Map(results.filter(r => r.session_number === session).map(r => [r.prize_id, r]));
    // Prizes this session draws (session's prize count), plus any that already have a result
    const rows = prizes.filter((p, i) => i < sessionPrizeCount || resultByPrize.has(p.id));
    const poolMax = Math.max(1, ...pool);
    // Left table gets the extra row when the count is odd
    const halfCount = Math.ceil(rows.length / 2);

    const slotState = (prize) => {
        if (landed.has(prize.id) && resultByPrize.has(prize.id)) return 'landed';
        if (isFinal) return 'manual';
        if (spinning) return 'spinning';
        return 'idle';
    };

    const chipState = (number) => {
        const r = resultByNumber.get(number);
        if (r && r.session_number !== session) return 'eliminated';
        if (r && landed.has(r.prize_id)) return 'winner';
        return isFinal ? 'eligible' : 'available';
    };

    const eligibleCount = pool.filter(n => !resultByNumber.has(n)).length;

    return (
        <div
            className="western-screen h-screen flex flex-col overflow-hidden"
            style={{
                backgroundImage: 'url(/bg1.webp)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
            }}
        >
            <div className="absolute inset-0 bg-black/60 z-0 pointer-events-none" />

            <TextSizeControl value={textScale} onChange={setTextScale} />

            {/* Title */}
            <header className="relative z-10 shrink-0 px-4 md:px-8 pt-5 pb-3 text-center">
                <button
                    onClick={() => navigate('/admin')}
                    className="absolute left-4 top-4 font-oswald text-xs uppercase tracking-widest text-west-muted hover:text-amber-400 transition-colors"
                >
                    ← Dashboard
                </button>
                <h1 className="font-rye text-3xl md:text-5xl text-amber-400 drop-shadow-[0_0_20px_rgba(251,191,36,0.35)]">
                    🤠 LUCKY DRAW — SESSION {session} OF {eventData ? totalSessions : '?'} 🤠
                </h1>
            </header>

            {loading ? (
                <div className="relative z-10 flex-1 flex items-center justify-center font-rye text-2xl text-amber-500/70 animate-pulse">
                    Loading...
                </div>
            ) : (
                <>
                    {/* Prize tables (~55%): two side-by-side halves that always fit, no scroll */}
                    <section className="relative z-10 flex-[55] min-h-0 px-4 md:px-8 pb-3">
                        {rows.length === 0 ? (
                            <div className="h-full max-w-7xl mx-auto rounded-xl border border-amber-500/30 bg-gray-900/70 flex flex-col items-center justify-center gap-2">
                                <div className="text-5xl opacity-30">🌵</div>
                                <p className="font-oswald uppercase tracking-widest text-west-muted">
                                    No prizes assigned to session {session}.
                                </p>
                            </div>
                        ) : (
                            <div className="h-full max-w-7xl mx-auto grid grid-cols-2 gap-3 md:gap-4">
                                {[rows.slice(0, halfCount), rows.slice(halfCount)].map((half, col) => (
                                    <div key={col} className="min-h-0 flex flex-col rounded-xl border border-amber-500/30 bg-gray-900/70 overflow-hidden">
                                        <div className="shrink-0 grid grid-cols-[1fr_auto] border-b border-amber-500/30 bg-gray-950/80 font-oswald text-[10px] md:text-xs uppercase tracking-[0.25em] text-west-muted">
                                            <div className="px-3 md:px-4 py-1.5">Prize</div>
                                            <div className="px-3 md:px-4 py-1.5 w-28 md:w-36 box-content text-center">No.</div>
                                        </div>
                                        {/* Same row count in both halves so rows line up */}
                                        <div
                                            className="flex-1 min-h-0 grid divide-y divide-gray-800/80"
                                            style={{ gridTemplateRows: `repeat(${halfCount}, minmax(0, 1fr))` }}
                                        >
                                            {half.map((prize, j) => {
                                                const index = col * halfCount + j;
                                                const state = slotState(prize);
                                                return (
                                                    <div
                                                        key={prize.id}
                                                        className={`min-h-0 grid grid-cols-[1fr_auto] items-center transition-colors duration-500 ${state === 'landed' ? 'bg-amber-500/5' : ''}`}
                                                    >
                                                        <div className="px-3 md:px-4 font-oswald text-xs md:text-sm lg:text-base uppercase tracking-wide text-west-cream truncate">
                                                            🎁 {prize.title}
                                                        </div>
                                                        <div className="h-full min-h-0 px-3 md:px-4 py-0.5 md:py-1 flex items-center justify-center">
                                                            <SpinSlot
                                                                state={state}
                                                                number={resultByPrize.get(prize.id)?.lucky_number}
                                                                spinValue={reducedMotion ? '???' : spinNumber(tick, index, poolMax)}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Lucky number pool (~25%) */}
                    <section className="relative z-10 flex-[25] min-h-0 px-4 md:px-8 flex flex-col">
                        <div className="shrink-0 flex items-center justify-center gap-3 pb-2">
                            <span className="font-oswald text-xs md:text-sm uppercase tracking-[0.3em] text-west-muted">
                                Lucky Number Pool
                            </span>
                            {isFinal && (
                                <span className="font-oswald text-sm md:text-base uppercase tracking-widest text-green-300">
                                    🏆 {eligibleCount} nombor layak untuk Grand Prize
                                </span>
                            )}
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto">
                            {pool.length === 0 ? (
                                <p className="text-center font-oswald uppercase tracking-widest text-west-muted py-4">
                                    No lucky numbers registered.
                                </p>
                            ) : (
                                <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-1.5 md:gap-2 p-2">
                                    {pool.map(n => <PoolChip key={n} number={n} state={chipState(n)} />)}
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Controls */}
                    <footer className="relative z-10 shrink-0 px-4 py-4 flex flex-col items-center gap-3">
                        {errorMsg && (
                            <div className="bg-west-danger/15 border border-west-danger/50 text-[#F1A198] px-4 py-2 rounded-lg text-sm max-w-2xl text-center">
                                ⚠️ {errorMsg}
                            </div>
                        )}
                        {!isFinal && phase === 'idle' && (
                            <button
                                onClick={handleDraw}
                                disabled={rows.length === 0 || pool.length === 0}
                                className="western-btn font-rye text-2xl md:text-4xl px-10 md:px-16 py-3 md:py-4 tracking-wider"
                            >
                                🎰 DRAW SESSION {session}
                            </button>
                        )}
                        {spinning && (
                            <div className="font-rye text-2xl md:text-3xl text-amber-400 tracking-widest animate-pulse py-3">
                                🎲 DRAWING FATE...
                            </div>
                        )}
                        {!isFinal && phase === 'done' && (
                            <div className="flex flex-wrap items-center justify-center gap-3">
                                <button
                                    onClick={handleExport}
                                    disabled={exporting}
                                    className="western-btn-secondary px-6 py-3 text-base"
                                >
                                    {exporting ? 'Exporting...' : '📊 Export Report'}
                                </button>
                                <button
                                    onClick={() => navigate(`/number-draw/${eventId}/${session + 1}`)}
                                    className="western-btn px-6 py-3 text-base"
                                >
                                    Session {session + 1} →
                                </button>
                            </div>
                        )}
                    </footer>
                </>
            )}
        </div>
    );
};

export default NumberDrawScreen;
