import React, { useState, useRef } from 'react';

// Move item at `from` to index `to`
const move = (list, from, to) => {
    const next = list.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
};

const PrizesTab = ({ selectedEvent, prizes, onAddPrize, onEditPrize, onDeletePrize, onReorderPrizes, onChangePrizeSession }) => {
    const [dragIndex, setDragIndex] = useState(null);   // row being dragged
    const [overIndex, setOverIndex] = useState(null);   // row it would drop onto
    const fromHandle = useRef(false);                   // only start a drag from the ⠿ handle

    if (!selectedEvent) {
        return (
            <div className="text-center py-10 text-gray-500">
                Sila pilih acara dahulu. / Please select an event first.
            </div>
        );
    }

    const isNumberDraw = selectedEvent.draw_method === 'number_draw';
    const maxSession = Math.max(0, ...prizes.map(p => Number(p.session_number) || 0));
    const totalSessions = Math.max(1, Number(selectedEvent.total_sessions) || 1, maxSession);
    const canReorder = !!onReorderPrizes && prizes.length > 1;

    const resetDrag = () => {
        setDragIndex(null);
        setOverIndex(null);
        fromHandle.current = false;
    };

    const commitMove = (from, to) => {
        if (from == null || to == null || from === to) return;
        onReorderPrizes(move(prizes, from, to).map(p => p.id));
    };

    // Keyboard fallback on the handle (also works where HTML5 drag doesn't, e.g. touch)
    const onHandleKeyDown = (e, index) => {
        if (e.key === 'ArrowUp' && index > 0) {
            e.preventDefault();
            commitMove(index, index - 1);
        } else if (e.key === 'ArrowDown' && index < prizes.length - 1) {
            e.preventDefault();
            commitMove(index, index + 1);
        }
    };

    return (
        <div>
            <div className="flex justify-between items-center mb-6">
                <div>
                    <h2 className="text-lg font-bold text-white">Senarai Hadiah / Prize List</h2>
                    {canReorder && (
                        <p className="text-xs text-gray-500 mt-0.5">
                            Seret ⠿ untuk susun semula / Drag ⠿ to reorder
                        </p>
                    )}
                </div>
                <button
                    onClick={onAddPrize}
                    className="bg-yellow-600 hover:bg-yellow-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    + Tambah Hadiah / Add Prize
                </button>
            </div>

            {isNumberDraw && prizes.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-4 text-xs">
                    {Array.from({ length: totalSessions }, (_, i) => i + 1).map(s => (
                        <span key={s} className="bg-amber-900/30 border border-amber-700/40 text-amber-200 px-2 py-1 rounded-md">
                            Sesi {s}: {prizes.filter(p => Number(p.session_number) === s).length} hadiah
                        </span>
                    ))}
                </div>
            )}

            {prizes.length === 0 ? (
                <div className="text-center py-10 text-gray-500 border border-dashed border-gray-700 rounded-xl mb-6">
                    Tiada hadiah didaftarkan. / No prizes added.
                </div>
            ) : (
                <div className="space-y-4">
                    {prizes.map((prize, index) => {
                        const isDragging = dragIndex === index;
                        const isDropTarget = overIndex === index && dragIndex !== null && dragIndex !== index;
                        return (
                            <div
                                key={prize.id}
                                draggable={canReorder}
                                onDragStart={(e) => {
                                    if (!fromHandle.current) { e.preventDefault(); return; }
                                    e.dataTransfer.effectAllowed = 'move';
                                    e.dataTransfer.setData('text/plain', String(prize.id)); // Firefox needs data set
                                    setDragIndex(index);
                                }}
                                onDragOver={(e) => {
                                    if (dragIndex === null) return;
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'move';
                                    if (overIndex !== index) setOverIndex(index);
                                }}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    commitMove(dragIndex, index);
                                    resetDrag();
                                }}
                                onDragEnd={resetDrag}
                                className={`bg-gray-800 border rounded-xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 transition-all ${
                                    isDropTarget
                                        ? (dragIndex < index ? 'border-yellow-500 border-b-4' : 'border-yellow-500 border-t-4')
                                        : 'border-gray-700'
                                } ${isDragging ? 'opacity-40' : ''}`}
                            >
                                <div className="flex items-center gap-4">
                                    {canReorder && (
                                        <button
                                            type="button"
                                            aria-label={`Susun semula / Reorder ${prize.title}. Use arrow keys.`}
                                            title="Seret untuk susun / Drag to reorder (↑↓ keys)"
                                            onMouseDown={() => { fromHandle.current = true; }}
                                            onMouseUp={() => { fromHandle.current = false; }}
                                            onKeyDown={(e) => onHandleKeyDown(e, index)}
                                            className="cursor-grab active:cursor-grabbing text-gray-500 hover:text-yellow-400 focus:text-yellow-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-500 rounded px-1 text-xl leading-none select-none"
                                        >
                                            ⠿
                                        </button>
                                    )}

                                    {/* Prize Image Thumbnail */}
                                    {prize.image_url ? (
                                        <img
                                            src={prize.image_url}
                                            alt={prize.title}
                                            draggable={false}
                                            className="w-14 h-14 rounded-lg object-cover border border-gray-600 flex-shrink-0"
                                        />
                                    ) : (
                                        <div className="w-14 h-14 rounded-lg bg-gray-700 border border-gray-600 flex items-center justify-center flex-shrink-0 text-2xl">
                                            🏆
                                        </div>
                                    )}
                                    <div>
                                        <div className="flex flex-wrap items-center gap-2 mb-1">
                                            <span className="bg-gray-700 text-gray-300 text-xs px-2 py-1 rounded-md font-mono">
                                                #{prize.prize_order}
                                            </span>
                                            <h3 className="font-bold text-white text-lg">{prize.title}</h3>
                                            {isNumberDraw && (
                                                <label className="relative inline-flex items-center" title="Klik untuk tukar sesi / Click to change session">
                                                    <span className="sr-only">Sesi / Session for {prize.title}</span>
                                                    <select
                                                        value={prize.session_number ?? ''}
                                                        disabled={!onChangePrizeSession}
                                                        onChange={(e) => onChangePrizeSession(prize, Number(e.target.value))}
                                                        className={`appearance-none cursor-pointer text-[11px] font-bold uppercase tracking-wider pl-2 pr-5 py-0.5 rounded border focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                                                            prize.session_number
                                                                ? 'bg-amber-600/25 text-amber-200 border-amber-500/50 hover:bg-amber-600/40'
                                                                : 'bg-red-900/40 text-red-200 border-red-600/50'
                                                        }`}
                                                    >
                                                        {!prize.session_number && <option value="" disabled>Tiada sesi</option>}
                                                        {Array.from({ length: totalSessions + 1 }, (_, i) => i + 1).map(s => (
                                                            <option key={s} value={s} className="bg-gray-900 normal-case">
                                                                {s > totalSessions ? `+ Sesi baharu (${s})` : `Sesi ${s}`}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <span className="pointer-events-none absolute right-1.5 text-[8px] text-amber-300">▼</span>
                                                </label>
                                            )}
                                            {prize.is_mystery && (
                                                <span className="bg-purple-600/30 text-purple-300 border border-purple-500/40 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">
                                                    🎁 Misteri
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-sm text-gray-400 flex items-center gap-3">
                                            <span>🏆 {prize.winner_count} Winners</span>
                                            <span className={`px-2 py-0.5 rounded text-xs ${
                                                prize.selection_method === 'scripted'
                                                    ? 'bg-purple-900 text-purple-200'
                                                    : 'bg-blue-900 text-blue-200'
                                            }`}>
                                                {prize.selection_method.toUpperCase()}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex gap-2 w-full sm:w-auto mt-2 sm:mt-0">
                                    <button
                                        onClick={() => onEditPrize(prize)}
                                        className="flex-1 sm:flex-none px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white rounded-md text-sm transition-colors"
                                    >
                                        Edit
                                    </button>
                                    <button
                                        onClick={() => onDeletePrize(prize.id)}
                                        className="flex-1 sm:flex-none px-3 py-1.5 bg-red-900/40 hover:bg-red-600 border border-red-800/50 text-white rounded-md text-sm transition-colors"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default PrizesTab;
