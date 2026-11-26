import React from 'react';
import { resizeSessionPrizes } from '../../../utils/numberDraw';

const CreateEventModal = ({ eventForm, setEventForm, onSubmit, onClose, actionLoading }) => {
    const drawMethod = eventForm.draw_method || 'name_draw';
    const isEditing = !!eventForm.id;
    return (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
            <div className="bg-gray-900 border border-gray-700 rounded-xl w-full max-w-md p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
                <h3 className="text-xl font-bold text-white mb-4">
                    {isEditing ? 'Kemaskini Acara / Edit Event' : 'Cipta Acara / Create Event'}
                </h3>
                <form onSubmit={onSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">
                            Nama Acara / Event Name
                        </label>
                        <input
                            required
                            value={eventForm.name}
                            onChange={e => setEventForm({ ...eventForm, name: e.target.value })}
                            type="text"
                            className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-yellow-500"
                            placeholder="e.g. Annual Dinner 2026"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">
                            Deskripsi / Description
                        </label>
                        <textarea
                            value={eventForm.description}
                            onChange={e => setEventForm({ ...eventForm, description: e.target.value })}
                            className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-yellow-500"
                            rows="3"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-1">
                            Tarikh / Date
                        </label>
                        <input
                            required
                            value={eventForm.event_date}
                            onChange={e => setEventForm({ ...eventForm, event_date: e.target.value })}
                            type="date"
                            className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-yellow-500"
                        />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-400 mb-2">
                            Kaedah Cabutan / Draw Method
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            {[
                                { value: 'name_draw', label: 'Name Draw', hint: 'Cabutan nama peserta' },
                                { value: 'number_draw', label: 'Number Draw', hint: 'Cabutan nombor bertuah' },
                            ].map(opt => (
                                <label
                                    key={opt.value}
                                    className={`flex items-start gap-2 border rounded-lg px-3 py-2 cursor-pointer transition-colors ${
                                        drawMethod === opt.value
                                            ? 'border-yellow-500 bg-yellow-500/10'
                                            : 'border-gray-700 bg-gray-800 hover:border-gray-500'
                                    }`}
                                >
                                    <input
                                        type="radio"
                                        name="draw_method"
                                        value={opt.value}
                                        checked={drawMethod === opt.value}
                                        onChange={() => setEventForm({ ...eventForm, draw_method: opt.value })}
                                        className="mt-1 accent-yellow-500"
                                    />
                                    <span>
                                        <span className="block text-sm text-white font-medium">{opt.label}</span>
                                        <span className="block text-xs text-gray-500">{opt.hint}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    </div>
                    {drawMethod === 'number_draw' && (
                        <div className="space-y-3">
                            <div>
                                <label className="block text-sm font-medium text-gray-400 mb-1">
                                    Jumlah Sesi / Total Sessions
                                </label>
                                <input
                                    required
                                    value={eventForm.total_sessions ?? 3}
                                    onChange={e => {
                                        const total = parseInt(e.target.value) || '';
                                        setEventForm({
                                            ...eventForm,
                                            total_sessions: total,
                                            session_prizes: total ? resizeSessionPrizes(eventForm.session_prizes, total) : eventForm.session_prizes,
                                        });
                                    }}
                                    type="number"
                                    min="1"
                                    max="20"
                                    className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-yellow-500"
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-400 mb-1">
                                    Bil. Hadiah Setiap Sesi / Prizes Per Session
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {resizeSessionPrizes(eventForm.session_prizes, Number(eventForm.total_sessions) || 1).map((count, i) => (
                                        <label key={i} className="block">
                                            <span className="block text-xs text-gray-500 mb-1">Session {i + 1} Prizes</span>
                                            <input
                                                required
                                                value={count}
                                                onChange={e => {
                                                    const next = resizeSessionPrizes(eventForm.session_prizes, Number(eventForm.total_sessions) || 1);
                                                    next[i] = parseInt(e.target.value) || '';
                                                    setEventForm({ ...eventForm, session_prizes: next });
                                                }}
                                                type="number"
                                                min="1"
                                                className="w-full bg-gray-800 text-white border border-gray-700 rounded-lg px-3 py-2 focus:outline-none focus:border-yellow-500"
                                            />
                                        </label>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                    <div className="flex justify-end gap-3 mt-6">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-sm text-gray-400 hover:text-white"
                        >
                            Batal / Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={actionLoading}
                            className="px-4 py-2 bg-[#DC2626] hover:bg-red-700 text-white rounded-lg text-sm font-medium disabled:opacity-50"
                        >
                            {actionLoading ? 'Menyimpan...' : 'Simpan / Save'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default CreateEventModal;