import React, { useState, useEffect, useCallback } from 'react';
import luckyNumberService, { parseNumbers } from '../../../services/luckyNumberService';
import numberDrawService from '../../../services/numberDrawService';

const blKey = (number, session) => `${number}:${session}`;

const LuckyNumbersTab = ({ selectedEvent, showMessage }) => {
    const [numbers, setNumbers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [input, setInput] = useState('');
    const [saving, setSaving] = useState(false);
    const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
    const [blacklist, setBlacklist] = useState(() => new Set()); // "number:session"
    const [pendingChips, setPendingChips] = useState(() => new Set());

    const eventId = selectedEvent?.id;
    const totalSessions = Math.max(1, Number(selectedEvent?.total_sessions) || 1);
    const sessions = Array.from({ length: totalSessions }, (_, i) => i + 1);

    const load = useCallback(async () => {
        if (!eventId) return;
        setLoading(true);
        try {
            const [nums, bl] = await Promise.all([
                luckyNumberService.getAll(eventId),
                numberDrawService.getBlacklist(eventId),
            ]);
            setNumbers(nums);
            setBlacklist(new Set(bl.map(r => blKey(r.lucky_number, r.session_number))));
        } catch (err) {
            showMessage('error', `Gagal memuatkan nombor / Failed to load numbers: ${err.message}`);
        } finally {
            setLoading(false);
        }
    }, [eventId]);

    useEffect(() => { load(); }, [load]);

    const parsed = parseNumbers(input);
    const existing = new Set(numbers.map(n => n.number));
    const newCount = parsed.numbers.filter(n => !existing.has(n)).length;

    const handleRegister = async () => {
        if (parsed.numbers.length === 0) return;
        setSaving(true);
        try {
            await luckyNumberService.register(eventId, parsed.numbers);
            const skipped = parsed.numbers.length - newCount;
            showMessage('success',
                `${newCount} nombor didaftar / numbers registered` +
                (skipped ? ` (${skipped} sudah wujud / already existed)` : ''));
            setInput('');
            await load();
        } catch (err) {
            showMessage('error', `Gagal daftar nombor / Failed to register numbers: ${err.message}`);
        } finally {
            setSaving(false);
        }
    };

    const handleToggleBlacklist = async (number, session) => {
        const key = blKey(number, session);
        if (pendingChips.has(key)) return;
        const isBlacklisted = blacklist.has(key);
        setPendingChips(prev => new Set(prev).add(key));
        try {
            await numberDrawService.toggleBlacklist(eventId, number, session, isBlacklisted);
            setBlacklist(prev => {
                const next = new Set(prev);
                isBlacklisted ? next.delete(key) : next.add(key);
                return next;
            });
        } catch (err) {
            showMessage('error', `Gagal kemaskini senarai hitam / Failed to update blacklist: ${err.message}`);
        } finally {
            setPendingChips(prev => { const next = new Set(prev); next.delete(key); return next; });
        }
    };

    const handleDeleteAll = async () => {
        setConfirmDeleteAll(false);
        try {
            await luckyNumberService.deleteAll(eventId);
            showMessage('success', 'Semua nombor dipadam / All numbers deleted');
            await load();
        } catch (err) {
            showMessage('error', `Gagal memadam nombor / Failed to delete numbers: ${err.message}`);
        }
    };

    if (!selectedEvent) {
        return <div className="text-center py-10 text-gray-500">Sila pilih acara / Please select an event</div>;
    }

    const drawnCount = numbers.filter(n => n.is_drawn).length;
    const availableCount = numbers.length - drawnCount;

    return (
        <div className="space-y-6">
            {/* Header + count */}
            <div className="flex flex-wrap justify-between items-center gap-4">
                <div>
                    <h2 className="text-lg font-bold text-white">Nombor Bertuah / Lucky Numbers</h2>
                    <p className="text-sm text-gray-400 mt-1">
                        <span className="text-yellow-500 font-bold">{availableCount} / {numbers.length}</span>{' '}
                        nombor tersedia / numbers available
                        {drawnCount > 0 && <span className="text-gray-500"> · {drawnCount} dicabut / drawn</span>}
                    </p>
                </div>
                {numbers.length > 0 && (
                    confirmDeleteAll ? (
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-red-400">Padam semua {numbers.length} nombor?</span>
                            <button
                                onClick={handleDeleteAll}
                                className="bg-red-600 hover:bg-red-500 text-white px-3 py-2 rounded-lg text-sm font-medium"
                            >
                                Ya, Padam / Yes, Delete
                            </button>
                            <button
                                onClick={() => setConfirmDeleteAll(false)}
                                className="px-3 py-2 text-sm text-gray-400 hover:text-white"
                            >
                                Batal / Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setConfirmDeleteAll(true)}
                            className="border border-red-700 text-red-400 hover:bg-red-900/30 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                        >
                            🗑️ Padam Semua / Delete All
                        </button>
                    )
                )}
            </div>

            {/* Bulk input */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-3">
                <label className="block text-sm font-medium text-gray-400">
                    Tampal nombor / Paste numbers
                    <span className="text-gray-600"> — dipisah koma atau baris baru, julat seperti 1-56 juga diterima / comma or newline separated, ranges like 1-56 allowed</span>
                </label>
                <textarea
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    rows="4"
                    placeholder={'1,2,3,4,5\nor\n1-56'}
                    className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 font-mono text-sm focus:outline-none focus:border-yellow-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-gray-500">
                        {input.trim() && (
                            <>
                                {parsed.numbers.length} nombor dikesan / numbers detected
                                {parsed.numbers.length > 0 && ` · ${newCount} baru / new`}
                                {parsed.invalid.length > 0 && (
                                    <span className="text-red-400">
                                        {' '}· diabaikan / ignored: {parsed.invalid.slice(0, 5).join(', ')}
                                        {parsed.invalid.length > 5 && '…'}
                                    </span>
                                )}
                            </>
                        )}
                    </div>
                    <button
                        onClick={handleRegister}
                        disabled={saving || parsed.numbers.length === 0}
                        className="bg-yellow-600 hover:bg-yellow-500 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                        {saving ? 'Mendaftar...' : 'Daftar Nombor / Register Numbers'}
                    </button>
                </div>
            </div>

            {/* Table */}
            {loading ? (
                <div className="text-center py-10 text-gray-400">Loading numbers...</div>
            ) : numbers.length === 0 ? (
                <div className="text-center py-10 text-gray-500 border border-dashed border-gray-700 rounded-xl">
                    Tiada nombor didaftar. / No numbers registered.
                </div>
            ) : (
                <div className="overflow-x-auto border border-gray-800 rounded-xl">
                    <table className="w-full text-sm text-left">
                        <thead className="bg-gray-900 text-gray-400 text-xs uppercase">
                            <tr>
                                <th className="px-4 py-3">Nombor / Number</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3">Sesi / Drawn Session</th>
                                <th className="px-4 py-3">Hadiah / Prize Won</th>
                                <th className="px-4 py-3">Blacklist Sesi / Session Blacklist</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-800">
                            {numbers.map(n => (
                                <tr key={n.id} className="hover:bg-gray-900/50">
                                    <td className="px-4 py-2 font-mono font-bold text-white">{n.number}</td>
                                    <td className="px-4 py-2">
                                        {n.is_drawn ? (
                                            <span className="bg-yellow-500/20 text-yellow-400 text-xs px-2 py-1 rounded-md">Drawn</span>
                                        ) : (
                                            <span className="bg-green-500/20 text-green-400 text-xs px-2 py-1 rounded-md">Available</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-2 text-gray-300">{n.drawn_session ?? '—'}</td>
                                    <td className="px-4 py-2 text-gray-300">{n.prizes?.title ?? '—'}</td>
                                    <td className="px-4 py-2">
                                        <div className="flex flex-wrap gap-1.5">
                                            {sessions.map(sess => {
                                                const key = blKey(n.number, sess);
                                                const on = blacklist.has(key);
                                                const disabled = n.is_drawn || pendingChips.has(key);
                                                return (
                                                    <button
                                                        key={sess}
                                                        type="button"
                                                        onClick={() => handleToggleBlacklist(n.number, sess)}
                                                        disabled={disabled}
                                                        title={n.is_drawn
                                                            ? 'Sudah dicabut / Already drawn'
                                                            : on ? 'Akan diskip / Will be skipped — klik untuk buang / click to remove'
                                                                 : 'Klik untuk senarai hitam / Click to blacklist'}
                                                        className={`text-xs px-2 py-1 rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed ${
                                                            on
                                                                ? 'bg-red-700 text-white hover:bg-red-600'
                                                                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                                        } ${n.is_drawn ? 'opacity-40 hover:bg-inherit' : ''} ${pendingChips.has(key) ? 'opacity-60' : ''}`}
                                                    >
                                                        {on ? '✗ ' : ''}Sesi {sess}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default LuckyNumbersTab;
