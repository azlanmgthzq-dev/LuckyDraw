import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

import eventService from '../../services/eventService';
import participantService from '../../services/participantService';
import prizeService from '../../services/prizeService';
import numberDrawService from '../../services/numberDrawService';
import { getSessionPrizeCounts } from '../../utils/numberDraw';
import { supabase, check } from '../../services/supabaseClient';

// Tabs
import EventsTab from './tabs/EventsTab';
import PrizesTab from './tabs/PrizesTab';
import ParticipantsTab from './tabs/ParticipantsTab';
import RegistrationTab from './tabs/RegistrationTab';
import LuckyNumbersTab from './tabs/LuckyNumbersTab';
import DrawControlTab from './tabs/DrawControlTab';

// Modals
import CreateEventModal from './modals/CreateEventModal';
import AddPrizeModal from './modals/AddPrizeModal';
import AddVIPModal from './modals/AddVIPModal';

const TABS = [
    { id: 'events', label: 'Events (Acara)' },
    { id: 'prizes', label: 'Prizes (Hadiah)' },
    { id: 'participants', label: 'Participants (Peserta)', nameDrawOnly: true },
    { id: 'registration', label: 'Registration (Pendaftaran)', nameDrawOnly: true },
    { id: 'lucky_numbers', label: 'Lucky Numbers (Nombor Bertuah)', numberDrawOnly: true },
    { id: 'draw_control', label: '🎰 Draw Control', numberDrawOnly: true },
];

const EMPTY_EVENT_FORM = { name: '', description: '', event_date: '', draw_method: 'name_draw', total_sessions: 3, session_prizes: [20, 20, 20], id: null };

const EMPTY_PRIZE_FORM = { title: '', prize_order: '', winner_count: 1, selection_method: 'random', image_url: '', is_mystery: false, id: null };

const AdminDashboard = () => {
    const { logout } = useAuth();
    const navigate = useNavigate();

    // Core State
    const [events, setEvents] = useState([]);
    const [selectedEvent, setSelectedEvent] = useState(null);
    const [participants, setParticipants] = useState([]);
    const [prizes, setPrizes] = useState([]);
    const [participantCount, setParticipantCount] = useState(0);
    const [activeTab, setActiveTab] = useState('events');

    // UI State
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(false);
    const [message, setMessage] = useState(null);
    const [timeLeft, setTimeLeft] = useState('');

    // Modal visibility
    const [showCreateEvent, setShowCreateEvent] = useState(false);
    const [showAddPrize, setShowAddPrize] = useState(false);
    const [showAddVIP, setShowAddVIP] = useState(false);

    // Form state
    const [eventForm, setEventForm] = useState(EMPTY_EVENT_FORM);
    const [prizeForm, setPrizeForm] = useState(EMPTY_PRIZE_FORM);
    const [prizeModalParticipants, setPrizeModalParticipants] = useState([]);
    const [prizeModalParticipantsLoading, setPrizeModalParticipantsLoading] = useState(false);
    const [vipForm, setVipForm] = useState({ name: '', email: '', phone: '' });
    const [regDuration, setRegDuration] = useState(3);

    // ─── Load Data ───────────────────────────────────────────────
    useEffect(() => { loadEvents(); }, []);

    useEffect(() => {
        if (selectedEvent) loadEventData(selectedEvent.id);
    }, [selectedEvent?.id]);

    const isNumberDraw = selectedEvent?.draw_method === 'number_draw';
    const isTabVisible = (tab) => isNumberDraw ? !tab.nameDrawOnly : !tab.numberDrawOnly;
    const visibleTabs = TABS.filter(isTabVisible);

    // Leave a tab that doesn't apply to the selected event's draw method
    useEffect(() => {
        const tab = TABS.find(t => t.id === activeTab);
        if (tab && !isTabVisible(tab)) setActiveTab('events');
    }, [isNumberDraw, activeTab]);

    // Countdown timer
    useEffect(() => {
        let interval;
        if (selectedEvent?.registration_open && selectedEvent?.registration_closes_at) {
            const tick = () => {
                const distance = new Date(selectedEvent.registration_closes_at) - Date.now();
                if (distance < 0) {
                    setTimeLeft('CLOSED');
                    clearInterval(interval);
                } else {
                    const m = Math.floor((distance % 3600000) / 60000);
                    const s = Math.floor((distance % 60000) / 1000);
                    setTimeLeft(`${m}m ${s}s`);
                }
            };
            tick();
            interval = setInterval(tick, 1000);
        } else {
            setTimeLeft('');
        }
        return () => clearInterval(interval);
    }, [selectedEvent]);

    const showMessage = (type, text) => {
        setMessage({ type, text });
        setTimeout(() => setMessage(null), 3000);
    };

    const loadEvents = async () => {
        try {
            setLoading(true);
            const data = await eventService.getAll();
            setEvents(data);
            if (data.length > 0 && !selectedEvent) {
                setSelectedEvent(data[0]);
            } else if (selectedEvent) {
                const updated = data.find(e => e.id === selectedEvent.id);
                if (updated) setSelectedEvent(updated);
            }
        } catch {
            showMessage('error', 'Gagal memuatkan acara / Failed to load events');
        } finally {
            setLoading(false);
        }
    };

    const loadEventData = async (eventId) => {
        try {
            setLoading(true);
            const [parts, count, przs] = await Promise.all([
                participantService.getAll(eventId),
                participantService.getCount(eventId),
                prizeService.getAll(eventId),
            ]);
            setParticipants(parts);
            setParticipantCount(count);
            setPrizes(przs);
        } catch {
            showMessage('error', 'Gagal memuatkan data acara / Failed to load event data');
        } finally {
            setLoading(false);
        }
    };

    // ─── Event Handlers ──────────────────────────────────────────
    const handleSaveEvent = async (e) => {
        e.preventDefault();
        setActionLoading(true);
        try {
            const { id, ...fields } = eventForm;
            if (id) {
                await eventService.update(id, fields);
                showMessage('success', 'Acara dikemaskini / Event updated');
            } else {
                await eventService.create(fields);
                showMessage('success', 'Acara dicipta / Event created');
            }
            setShowCreateEvent(false);
            setEventForm(EMPTY_EVENT_FORM);
            await loadEvents();
        } catch (err) {
            showMessage('error', err.message || 'Gagal menyimpan acara / Failed to save event');
        } finally {
            setActionLoading(false);
        }
    };

    const openCreateEvent = () => {
        setEventForm(EMPTY_EVENT_FORM);
        setShowCreateEvent(true);
    };

    const handleEditEvent = (event) => {
        setEventForm({
            id: event.id,
            name: event.name || '',
            description: event.description || '',
            event_date: event.event_date ? String(event.event_date).slice(0, 10) : '',
            draw_method: event.draw_method || 'name_draw',
            total_sessions: event.total_sessions || 3,
            session_prizes: getSessionPrizeCounts({ ...event, total_sessions: event.total_sessions || 3 }),
        });
        setShowCreateEvent(true);
    };

    // Open the prize modal (add or edit) and fetch fresh participants for the scripted pickers
    const openPrizeModal = async (form) => {
        setPrizeForm(form);
        setShowAddPrize(true);
        if (!selectedEvent) return;
        setPrizeModalParticipantsLoading(true);
        try {
            setPrizeModalParticipants(await participantService.getAll(selectedEvent.id));
        } catch {
            setPrizeModalParticipants(participants);
        } finally {
            setPrizeModalParticipantsLoading(false);
        }
    };

    // scriptedWinners: [{ winner_index, participant_id }] — only filled slots, sent by AddPrizeModal
    // Name draw: scriptedWinners = [{ winner_index, participant_id }]
    // Number draw: mustWinNumber = scripted lucky number (or null)
    const handleSavePrize = async (e, scriptedWinners = [], mustWinNumber = null) => {
        e.preventDefault();
        if (!selectedEvent) return;
        setActionLoading(true);
        try {
            const isEdit = !!prizeForm.id;
            // session_number only applies to number draw; leave it out for name draw
            const { session_number, ...baseForm } = prizeForm;
            const payload = isNumberDraw ? { ...baseForm, session_number } : baseForm;
            const numberScripted = isNumberDraw && prizeForm.selection_method === 'scripted';

            // Check the scripted number before saving anything
            if (numberScripted) {
                await numberDrawService.validateMustWin(selectedEvent.id, mustWinNumber, prizeForm.id ?? null);
            }

            const saved = isEdit
                ? await prizeService.update(prizeForm.id, payload)
                : await prizeService.create(selectedEvent.id, payload);

            if (isNumberDraw) {
                if (numberScripted) {
                    await numberDrawService.setMustWin(selectedEvent.id, saved.id, mustWinNumber, saved.session_number);
                } else if (isEdit) {
                    await numberDrawService.clearMustWin(saved.id);
                }
                showMessage('success', isEdit ? 'Hadiah dikemaskini / Prize updated' : 'Hadiah ditambah / Prize added');
                setShowAddPrize(false);
                setPrizeForm(EMPTY_PRIZE_FORM);
                await refreshPrizes();
                return;
            }

            // draw_winner uses scripted_winners regardless of selection_method,
            // so always clear old rows on edit, then re-add only if scripted.
            if (prizeForm.selection_method === 'scripted' || isEdit) {
                await prizeService.clearScriptedWinners(saved.id);
            }
            if (prizeForm.selection_method === 'scripted') {
                for (const w of scriptedWinners) {
                    await prizeService.setScriptedWinner(saved.id, w.participant_id, w.winner_index);
                }
            }

            showMessage('success', isEdit ? 'Hadiah dikemaskini / Prize updated' : 'Hadiah ditambah / Prize added');
            setShowAddPrize(false);
            setPrizeForm(EMPTY_PRIZE_FORM);
            await refreshPrizes();
        } catch (err) {
            showMessage('error', err.message || 'Gagal menyimpan hadiah');
        } finally {
            setActionLoading(false);
        }
    };

    const handleDeletePrize = async (id) => {
        if (!window.confirm('Adakah anda pasti? / Are you sure?')) return;
        try {
            await prizeService.delete(id);
            showMessage('success', 'Hadiah dipadam / Prize deleted');
            await refreshPrizes();
        } catch {
            showMessage('error', 'Gagal memadam hadiah / Failed to delete prize');
        }
    };

    // Reload prizes and, for number draw, recount session_config from session_number
    const refreshPrizes = async () => {
        const fresh = await prizeService.getAll(selectedEvent.id);
        setPrizes(fresh);
        if (!isNumberDraw) return;
        const updated = await eventService.syncSessionConfig(selectedEvent, fresh);
        if (updated !== selectedEvent) {
            setSelectedEvent(updated);
            setEvents(evs => evs.map(ev => (ev.id === updated.id ? updated : ev)));
        }
    };

    // orderedIds: every prize id in the new order; prize_order becomes 1..N
    const handleReorderPrizes = async (orderedIds) => {
        const byId = new Map(prizes.map(p => [p.id, p]));
        const next = orderedIds.map((id, i) => ({ ...byId.get(id), prize_order: i + 1 }));
        const changes = next
            .filter(p => byId.get(p.id).prize_order !== p.prize_order)
            .map(({ id, prize_order }) => ({ id, prize_order }));
        if (changes.length === 0) return;
        setPrizes(next); // optimistic
        try {
            await prizeService.reorder(changes);
        } catch {
            showMessage('error', 'Gagal menyusun semula hadiah / Failed to reorder prizes');
            await refreshPrizes();
        }
    };

    const handleChangePrizeSession = async (prize, session) => {
        if (!session || Number(prize.session_number) === session) return;
        try {
            if (await numberDrawService.hasResult(prize.id)) {
                showMessage('error', 'Hadiah ini sudah dicabut / This prize has already been drawn');
                return;
            }
            await prizeService.setSession(prize.id, session);
            if (prize.selection_method === 'scripted') {
                await numberDrawService.moveMustWinSession(prize.id, session);
            }
            await refreshPrizes();
            showMessage('success', `"${prize.title}" → Sesi ${session}`);
        } catch (err) {
            showMessage('error', err.message || 'Gagal menukar sesi / Failed to change session');
            await refreshPrizes().catch(() => {});
        }
    };

    const openNewPrize = () => openPrizeModal({
        ...EMPTY_PRIZE_FORM,
        prize_order: Math.max(0, ...prizes.map(p => Number(p.prize_order) || 0)) + 1,
    });

    const handleEditPrize = (prize) => openPrizeModal({ ...prize });

    const handleAddVIP = async (e) => {
        e.preventDefault();
        if (!selectedEvent) return;
        setActionLoading(true);
        try {
            const vip = await participantService.preRegister(selectedEvent.id, { ...vipForm, is_pre_registered: true });
            showMessage('success', `VIP didaftar. Kod check-in: ${vip.checkin_code ?? '-'}`);
            setShowAddVIP(false);
            setVipForm({ name: '', email: '', phone: '' });
            await loadEventData(selectedEvent.id);
        } catch (err) {
            showMessage('error', err.response?.data?.message || 'Gagal daftar VIP');
        } finally {
            setActionLoading(false);
        }
    };

    const handleCheckIn = async (participantId) => {
        try {
            await participantService.checkIn(selectedEvent.id, participantId);
            showMessage('success', 'Daftar masuk berjaya / Check-in successful');
            await loadEventData(selectedEvent.id);
        } catch {
            showMessage('error', 'Gagal daftar masuk / Failed to check-in');
        }
    };

    const handleDeleteParticipant = async (participantId) => {
        if (!window.confirm('Padam peserta ini? Keputusan cabutan mereka juga akan dipadam.')) return;
        try {
            await participantService.deleteOne(selectedEvent.id, participantId);
            showMessage('success', 'Peserta dipadam / Participant deleted');
            await loadEventData(selectedEvent.id);
        } catch {
            showMessage('error', 'Gagal memadam peserta / Failed to delete participant');
        }
    };

    // Full reset: closes open draw sessions, deletes results and all participants
    const handleDeleteAllParticipants = async () => {
        try {
            await participantService.deleteAll(selectedEvent.id);
            showMessage('success', 'Semua peserta dipadam / All participants deleted');
            await loadEventData(selectedEvent.id);
        } catch {
            showMessage('error', 'Gagal memadam peserta / Failed to delete participants');
        }
    };

    const handleUploadPhoto = async (participantId, file) => {
        try {
            const updated = await participantService.uploadPhoto(participantId, file);
            // Update just this row instead of reloading everything
            setParticipants(prev => prev.map(p => p.id === participantId ? { ...p, photo_url: updated.photo_url } : p));
            showMessage('success', 'Gambar dimuat naik / Photo uploaded');
        } catch (err) {
            showMessage('error', `Gagal muat naik gambar / Photo upload failed: ${err.message}`);
        }
    };

    // Reset Draw: wipe all results + sessions for this event and mark everyone present again.
    // Participants and prizes (incl. scripted winners) are kept.
    const handleResetDraw = async () => {
        if (!selectedEvent) return;
        if (!window.confirm(
            'Reset cabutan? Semua keputusan & sesi cabutan untuk acara ini akan dipadam, dan semua peserta ditandakan hadir.\n\n' +
            'Reset the draw? All draw results & sessions for this event will be deleted, and every participant marked as checked in.'
        )) return;

        const eventId = selectedEvent.id;
        try {
            // Results first — they reference draw_sessions
            check(await supabase.from('draw_results').delete().eq('event_id', eventId));
            check(await supabase.from('draw_sessions').delete().eq('event_id', eventId));
            check(await supabase.from('participants').update({ checked_in: true }).eq('event_id', eventId));
            showMessage('success', 'Cabutan direset / Draw reset');
            await loadEventData(eventId);
        } catch (err) {
            showMessage('error', `Gagal reset cabutan / Failed to reset draw: ${err.message}`);
        }
    };

    const handleOpenRegistration = async () => {
        setActionLoading(true);
        try {
            await eventService.openRegistration(selectedEvent.id, regDuration);
            showMessage('success', 'Pendaftaran dibuka / Registration opened');
            await loadEvents();
        } catch {
            showMessage('error', 'Gagal buka pendaftaran');
        } finally {
            setActionLoading(false);
        }
    };

    const handleCloseRegistration = async () => {
        setActionLoading(true);
        try {
            await eventService.closeRegistration(selectedEvent.id);
            showMessage('success', 'Pendaftaran ditutup / Registration closed');
            await loadEvents();
        } catch {
            showMessage('error', 'Gagal tutup pendaftaran');
        } finally {
            setActionLoading(false);
        }
    };

    const handleArchiveEvent = async (id) => {
        if (!window.confirm('Archive acara ini? / Archive this event?')) return;
        try {
            await eventService.archive(id);
            showMessage('success', 'Acara diarkib / Event archived');
            if (selectedEvent?.id === id) setSelectedEvent(null);
            await loadEvents();
        } catch {
            showMessage('error', 'Gagal arkib acara');
        }
    };

    // ─── Render ───────────────────────────────────────────────────
    return (
        <div className="min-h-screen bg-gray-900 text-white flex flex-col font-sans">

            {/* Navbar */}
            <header className="bg-gray-950 border-b border-gray-800 px-6 py-4 flex items-center justify-between sticky top-0 z-10">
                <div className="flex items-center gap-3">
                    <h1 className="text-xl md:text-2xl font-bold text-yellow-500">
                        🎉 Lucky Draw System
                    </h1>
                    {selectedEvent && (
                        <button
                            onClick={() => navigate(`/lobby/${selectedEvent.id}`)}
                            className="bg-red-600 hover:bg-red-500 text-white px-4 py-2 rounded-lg text-sm font-bold transition-colors animate-pulse"
                        >
                            🎲 Mula Draw / Start Draw
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-4">
                    <span className="text-sm text-gray-400 hidden sm:block">Admin Logged In</span>
                    <button
                        onClick={logout}
                        className="border border-gray-700 hover:bg-gray-800 text-gray-300 px-4 py-2 rounded-lg text-sm transition-colors"
                    >
                        Logout
                    </button>
                </div>
            </header>

            {/* Main */}
            <div className="flex-1 mx-auto w-full max-w-7xl p-4 md:p-6 lg:p-8">

                {/* Global Message */}
                {message && (
                    <div className={`mb-6 p-4 rounded-lg text-sm font-medium ${
                        message.type === 'error'
                            ? 'bg-red-500/10 border border-red-500/50 text-red-500'
                            : 'bg-green-500/10 border border-green-500/50 text-green-500'
                    }`}>
                        {message.text}
                    </div>
                )}

                {/* Event Selector + Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    <div className="bg-gray-950 border border-gray-800 rounded-xl p-5 md:col-span-2">
                        <label className="block text-sm font-medium text-gray-400 mb-2">
                            Acara Aktif / Active Event
                        </label>
                        <select
                            value={selectedEvent?.id || ''}
                            onChange={(e) => setSelectedEvent(events.find(ev => ev.id === parseInt(e.target.value)))}
                            className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-4 py-3 focus:outline-none focus:border-yellow-500"
                        >
                            <option value="" disabled>-- Sila Pilih Acara / Select Event --</option>
                            {events.map(ev => (
                                <option key={ev.id} value={ev.id}>
                                    {ev.name} ({new Date(ev.event_date).toLocaleDateString()})
                                </option>
                            ))}
                        </select>
                        {!isNumberDraw && <div className="mt-4 flex justify-end">
                            <button
                                disabled={!selectedEvent}
                                onClick={() => navigate(`/lobby/${selectedEvent.id}`)}
                                className={`px-4 py-2 font-bold rounded-lg transition-colors ${
                                    selectedEvent
                                        ? 'bg-yellow-600 hover:bg-yellow-500 text-white'
                                        : 'bg-gray-700 text-gray-500 cursor-not-allowed'
                                }`}
                            >
                                🎲 Mula Sesi Cabutan / Start Draw Session
                            </button>
                        </div>}
                    </div>

                    <div className="bg-gray-950 border border-gray-800 rounded-xl p-5 flex flex-col justify-center items-center">
                        <label className="block text-sm font-medium text-gray-400 mb-1">Total Participants</label>
                        <div className="text-4xl font-bold text-yellow-500">{participantCount}</div>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex space-x-2 border-b border-gray-800 mb-6 overflow-x-auto">
                    {visibleTabs.map(tab => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                                activeTab === tab.id
                                    ? 'border-yellow-500 text-yellow-500'
                                    : 'border-transparent text-gray-400 hover:text-white hover:border-gray-600'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Tab Content */}
                <div className="bg-gray-950 border border-gray-800 rounded-xl p-6 min-h-[400px]">
                    {loading ? (
                        <div className="text-center py-10 text-gray-400">Loading data...</div>
                    ) : (
                        <>
                            {activeTab === 'events' && (
                                <EventsTab
                                    events={events}
                                    selectedEvent={selectedEvent}
                                    onSelectEvent={setSelectedEvent}
                                    onCreateEvent={openCreateEvent}
                                    onEditEvent={handleEditEvent}
                                    onArchiveEvent={handleArchiveEvent}
                                />
                            )}
                            {activeTab === 'prizes' && (
                                <PrizesTab
                                    selectedEvent={selectedEvent}
                                    prizes={prizes}
                                    onAddPrize={openNewPrize}
                                    onEditPrize={handleEditPrize}
                                    onDeletePrize={handleDeletePrize}
                                    onReorderPrizes={handleReorderPrizes}
                                    onChangePrizeSession={handleChangePrizeSession}
                                />
                            )}
                            {activeTab === 'participants' && (
                                <ParticipantsTab
                                    selectedEvent={selectedEvent}
                                    participants={participants}
                                    onAddVIP={() => setShowAddVIP(true)}
                                    onCheckIn={handleCheckIn}
                                    onDeleteOne={handleDeleteParticipant}
                                    onDeleteAll={handleDeleteAllParticipants}
                                    onResetDraw={handleResetDraw}
                                    onUploadPhoto={handleUploadPhoto}
                                />
                            )}
                            {activeTab === 'registration' && (
                                <RegistrationTab
                                    selectedEvent={selectedEvent}
                                    timeLeft={timeLeft}
                                    regDuration={regDuration}
                                    setRegDuration={setRegDuration}
                                    onOpenRegistration={handleOpenRegistration}
                                    onCloseRegistration={handleCloseRegistration}
                                    actionLoading={actionLoading}
                                />
                            )}
                            {activeTab === 'draw_control' && isNumberDraw && (
                                <DrawControlTab
                                    selectedEvent={selectedEvent}
                                    showMessage={showMessage}
                                />
                            )}
                            {activeTab === 'lucky_numbers' && isNumberDraw && (
                                <LuckyNumbersTab
                                    selectedEvent={selectedEvent}
                                    showMessage={showMessage}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Modals */}
            {showCreateEvent && (
                <CreateEventModal
                    eventForm={eventForm}
                    setEventForm={setEventForm}
                    onSubmit={handleSaveEvent}
                    onClose={() => setShowCreateEvent(false)}
                    actionLoading={actionLoading}
                />
            )}
            {showAddPrize && (
                <AddPrizeModal
                    prizeForm={prizeForm}
                    setPrizeForm={setPrizeForm}
                    onSubmit={handleSavePrize}
                    onClose={() => setShowAddPrize(false)}
                    actionLoading={actionLoading}
                    participants={prizeModalParticipants}
                    prizes={prizes}
                    participantsLoading={prizeModalParticipantsLoading}
                    selectedEvent={selectedEvent}
                />
            )}
            {showAddVIP && (
                <AddVIPModal
                    vipForm={vipForm}
                    setVipForm={setVipForm}
                    onSubmit={handleAddVIP}
                    onClose={() => setShowAddVIP(false)}
                    actionLoading={actionLoading}
                />
            )}
        </div>
    );
};

export default AdminDashboard;