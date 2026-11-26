// Winner report (CSV) for Number Draw events
import numberDrawService from '../services/numberDrawService';

const pad = (n) => String(n).padStart(2, '0');

// Local time "YYYY-MM-DD HH:mm:ss"
const formatDateTime = (value) => {
    const d = new Date(value);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

const csvCell = (value) => {
    const s = String(value ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function buildReportCsv(results, totalSessions) {
    const rows = [['Session', 'Lucky Number', 'Prize', 'Drawn At']];
    for (const r of results) {
        rows.push([r.session_number, `#${r.lucky_number}`, r.prizes?.title ?? '', formatDateTime(r.drawn_at)]);
    }

    const sessionCount = Math.max(Number(totalSessions) || 0, ...results.map(r => r.session_number), 0);
    rows.push([]);
    rows.push(['Total Winners', results.length]);
    for (let s = 1; s <= sessionCount; s++) {
        rows.push([`Session ${s} Winners`, results.filter(r => r.session_number === s).length]);
    }

    return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}

// Fetches all results for the event and downloads the CSV
export async function exportNumberDrawReport(event) {
    const results = await numberDrawService.getAllResults(event.id);
    const csv = buildReportCsv(results, event.total_sessions);

    const now = new Date();
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const filename = `LuckyDraw_GTA_CowboyInTheSky_Results_${date}.csv`;

    // BOM so Excel opens it as UTF-8
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return results.length;
}
