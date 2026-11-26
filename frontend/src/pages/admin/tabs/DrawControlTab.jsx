import React, { useState, useEffect, useCallback } from 'react';
import numberDrawService from '../../../services/numberDrawService';
import { exportNumberDrawReport } from '../../../utils/numberDrawReport';
import { getSessionPrizeCount } from '../../../utils/numberDraw';

const screenUrl = (eventId, session) => `/number-draw/${eventId}/${session}`;

const ResultsTable = ({ results }) => (
    <div className="overflow-x-auto border border-gray-800 rounded-lg max-h-80 overflow-y-auto">
        <table className="w-full text-sm text-left">
            <thead className="bg-gray-950 text-gray-400 text-xs uppercase sticky top-0">
                <tr>
                    <th className="px-3 py-2">Lucky Number</th>
                    <th className="px-3 py-2">Prize</th>
                    <th className="px-3 py-2">Drawn At</th>
                </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
                {results.map(r => (
                    <tr key={r.id}>
                        <td className="px-3 py-2 font-mono font-bold text-yellow-400">#{r.lucky_number}</td>
                        <td className="px-3 py-2 text-gray-200">{r.prizes?.title ?? '—'}</td>
                        <td className="px-3 py-2 text-gray-400">{new Date(r.drawn_at).toLocaleString()}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

const DrawControlTab = ({ selectedEvent, showMessage }) => {
    const eventId = selectedEvent?.id;
    const totalSessions = Math.max(1, Number(selectedEvent?.total_sessions) || 1);

    const [session, setSession] = useState(1);
    const [prizes, setPrizes] = useState([]);
    const [results, setResults] = useState([]);
    const [pool, setPool] = useState({ total: 0, available: 0 });
    const [loading, setLoading] = useState(true);
    const [drawing, setDrawing] = useState(false);
    const [justDrawn, setJustDrawn] = useState(false);
    const [exporting, setExporting] = useState(false);
    // Final session: manual Grand Prize entry
    const [manualNumber, setManualNumber] = useState('');
    const [manualPrizeId, setManualPrizeId] = useState('');
    const [savingManual, setSavingManual] = useState(false);
    const isFinal = session === totalSessions;
    const perSession = getSessionPrizeCount(selectedEvent, session);

    // Event switched or sessions reduced: stay in range
    useEffect(() => {
        if (session > totalSessions) setSession(1);
    }, [totalSessions, session]);

    // silent: refresh without swapping the panel for the loading text
    const load = useCallback(async ({ silent = false } = {}) => {
        if (!eventId) return;
        if (!silent) setLoading(true);
        try {
            const [przs, res, stats] = await Promise.all([
                numberDrawService.getSessionPrizes(eventId, session),
                numberDrawService.getSessionResults(eventId, session),
                numberDrawService.getPoolStats(eventId),
            ]);
            setPrizes(przs);
            setResults(res);
            setPool(stats);
        } catch (err) {
            showMessage('error', `Gagal memuatkan sesi / Failed to load session: ${err.message}`);
        } finally {
            setLoading(false);
        }
    }, [eventId, session]);

    useEffect(() => {
        setJustDrawn(false);
        setManualNumber('');
        setManualPrizeId('');
        load();
    }, [load]);

    // Final-session prizes with no winner yet, by prize_order
    const awardedPrizeIds = new Set(results.map(r => r.prize_id));
    const unawardedPrizes = prizes.filter(p => !awardedPrizeIds.has(p.id));
    const selectedManualPrize = unawardedPrizes.some(p => String(p.id) === String(manualPrizeId))
        ? manualPrizeId
        : (unawardedPrizes[0]?.id ?? '');

    const handleSaveManual = async (e) => {
        e.preventDefault();
        if (!manualNumber || !selectedManualPrize) return;
        setSavingManual(true);
        try {
            await numberDrawService.confirmManualWinner(eventId, manualNumber, selectedManualPrize);
            showMessage('success', '✅ Grand Prize winner recorded!');
            setManualNumber('');
            setManualPrizeId('');
            await load({ silent: true });
        } catch (err) {
            showMessage('error', `Gagal simpan pemenang / Failed to record winner: ${err.message}`);
        } finally {
            setSavingManual(false);
        }
    };

    const handleDraw = async () => {
        if (!window.confirm(
            `Cabut Sesi ${session}? Nombor bertuah akan ditetapkan dan tidak boleh diubah.\n\n` +
            `Draw Session ${session}? Lucky numbers will be assigned and cannot be undone.`
        )) return;
        setDrawing(true);
        try {
            const drawn = await numberDrawService.drawSession(eventId, session);
            if (!drawn || drawn.length === 0) {
                showMessage('error', 'Tiada nombor dicabut / No numbers drawn — check lucky numbers and prizes');
            } else {
                showMessage('success', `${drawn.length} nombor dicabut / numbers drawn`);
                setJustDrawn(true);
            }
            await load();
        } catch (err) {
            showMessage('error', `Cabutan gagal / Draw failed: ${err.message}`);
        } finally {
            setDrawing(false);
        }
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            const count = await exportNumberDrawReport(selectedEvent);
            showMessage('success', `Laporan dimuat turun / Report downloaded (${count} pemenang / winners)`);
        } catch (err) {
            showMessage('error', `Gagal eksport / Export failed: ${err.message}`);
        } finally {
            setExporting(false);
        }
    };

    if (!selectedEvent) {
        return <div className="text-center py-10 text-gray-500">Sila pilih acara / Please select an event</div>;
    }

    const alreadyDrawn = results.length > 0;
    const toDraw = perSession ? Math.min(prizes.length, perSession) : prizes.length;
    const notEnoughNumbers = !alreadyDrawn && pool.available < toDraw;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-4">
                <h2 className="text-lg font-bold text-white">🎰 Kawalan Cabutan / Draw Control</h2>
                <div className="flex flex-wrap items-center gap-4">
                    <div className="text-sm text-gray-400">
                        Nombor bertuah / Lucky numbers:{' '}
                        <span className="text-yellow-500 font-bold">{pool.available}</span> tersedia / available
                        <span className="text-gray-600"> · {pool.total} didaftar / registered</span>
                    </div>
                    <button
                        onClick={handleExport}
                        disabled={exporting}
                        className="border border-gray-600 hover:border-yellow-500 hover:text-yellow-400 text-gray-200 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                    >
                        {exporting ? 'Exporting...' : '📊 Export Report'}
                    </button>
                </div>
            </div>

            {/* Session tabs */}
            <div className="flex flex-wrap gap-2">
                {Array.from({ length: totalSessions }, (_, i) => i + 1).map(n => (
                    <button
                        key={n}
                        onClick={() => setSession(n)}
                        className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                            session === n
                                ? 'bg-yellow-600 border-yellow-500 text-white'
                                : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-gray-500'
                        }`}
                    >
                        Session {n}
                    </button>
                ))}
            </div>

            {loading ? (
                <div className="text-center py-10 text-gray-400">Loading session...</div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Prizes */}
                    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
                        <h3 className="text-sm font-medium text-gray-400 mb-3">
                            Hadiah Sesi {session} / Session {session} Prizes ({prizes.length})
                        </h3>
                        {prizes.length === 0 ? (
                            <p className="text-sm text-gray-500">
                                Tiada hadiah untuk sesi ini. Tetapkan sesi dalam tab Prizes. / No prizes in this session — set the session in the Prizes tab.
                            </p>
                        ) : (
                            <ol className="space-y-1 text-sm max-h-80 overflow-y-auto">
                                {prizes.map((p, i) => (
                                    <li key={p.id} className={`flex gap-2 ${perSession && i >= perSession ? 'text-gray-600' : 'text-gray-200'}`}>
                                        <span className="text-gray-500 w-8 shrink-0">#{p.prize_order}</span>
                                        <span className="truncate">{p.title}</span>
                                        {p.is_mystery && <span>🎁</span>}
                                        {perSession > 0 && i >= perSession && <span className="text-xs">(melebihi had / over limit)</span>}
                                    </li>
                                ))}
                            </ol>
                        )}
                    </div>

                    {/* Draw / results */}
                    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex flex-col gap-4">
                        {isFinal ? (
                            <>
                                <div className="bg-green-900/20 border border-green-700/40 rounded-lg p-4 text-sm text-green-200 space-y-3">
                                    <div>
                                        <p className="font-semibold text-base">🏆 Grand Prize — Manual Draw</p>
                                        <p className="text-xs text-gray-400 mt-1">
                                            Cabut nombor dari balang, kemudian rekod pemenang di sini. /
                                            Draw from the bowl, then record the winner here.
                                        </p>
                                    </div>
                                    {prizes.length === 0 ? (
                                        <p className="text-xs text-gray-400">
                                            Tiada hadiah untuk sesi ini. Tetapkan sesi dalam tab Prizes. / No prizes in this session — set the session in the Prizes tab.
                                        </p>
                                    ) : unawardedPrizes.length === 0 ? (
                                        <p className="text-sm font-medium text-green-300">
                                            ✅ Semua hadiah Grand Prize telah dimenangi / All Grand Prize prizes awarded
                                        </p>
                                    ) : (
                                        <form onSubmit={handleSaveManual} className="space-y-3">
                                            <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
                                                <label htmlFor="manual-number" className="text-xs text-gray-400">Lucky Number</label>
                                                <input
                                                    id="manual-number"
                                                    required
                                                    type="number"
                                                    min="1"
                                                    step="1"
                                                    value={manualNumber}
                                                    onChange={e => setManualNumber(e.target.value)}
                                                    placeholder="e.g. 42"
                                                    className="w-32 bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-green-500"
                                                />
                                                <label htmlFor="manual-prize" className="text-xs text-gray-400">Prize</label>
                                                <select
                                                    id="manual-prize"
                                                    required
                                                    value={selectedManualPrize}
                                                    onChange={e => setManualPrizeId(e.target.value)}
                                                    className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-green-500"
                                                >
                                                    {unawardedPrizes.map(p => (
                                                        <option key={p.id} value={p.id}>#{p.prize_order} {p.title}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="flex justify-center">
                                                <button
                                                    type="submit"
                                                    disabled={savingManual || !manualNumber}
                                                    className="bg-green-600 hover:bg-green-500 text-white px-6 py-2.5 rounded-lg text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                                >
                                                    {savingManual ? 'Menyimpan...' : '✔ Simpan Pemenang'}
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </div>
                                <a
                                    href={screenUrl(eventId, session)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-center bg-yellow-600 hover:bg-yellow-500 text-white px-4 py-3 rounded-lg text-sm font-medium transition-colors"
                                >
                                    Buka Skrin Grand Prize / Open Grand Prize Screen →
                                </a>
                                {alreadyDrawn && <ResultsTable results={results} />}
                            </>
                        ) : alreadyDrawn ? (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <span className="text-sm font-medium text-green-400">
                                        {justDrawn ? '✅ Draw complete!' : '✔ Already drawn'}
                                    </span>
                                    <a
                                        href={screenUrl(eventId, session)}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="bg-yellow-600 hover:bg-yellow-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                                    >
                                        {justDrawn ? 'Open screen →' : 'View Results →'}
                                    </a>
                                </div>
                                <ResultsTable results={results} />
                            </>
                        ) : (
                            <>
                                <p className="text-sm text-gray-400">
                                    {toDraw} hadiah akan dicabut / prizes will be drawn.
                                </p>
                                {notEnoughNumbers && (
                                    <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
                                        ⚠️ Hanya {pool.available} nombor tersedia untuk {toDraw} hadiah. / Only {pool.available} numbers available for {toDraw} prizes — some prizes won't get a number.
                                    </p>
                                )}
                                <button
                                    onClick={handleDraw}
                                    disabled={drawing || toDraw === 0 || pool.available === 0}
                                    className="w-full bg-red-600 hover:bg-red-500 text-white py-5 rounded-xl text-2xl font-bold tracking-wide disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                                >
                                    {drawing ? '🎲 Drawing...' : `🎰 DRAW SESSION ${session}`}
                                </button>
                                <a
                                    href={screenUrl(eventId, session)}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-center text-xs text-gray-500 hover:text-yellow-400 transition-colors"
                                >
                                    Buka skrin dahulu / Open the screen first (it updates live) →
                                </a>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default DrawControlTab;
