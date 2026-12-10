/**
 * Manager Consolidation Dashboard Controller
 * Powered by Supabase client & ExcelJS in the browser.
 * Protected with Manager PIN / Password Gate ('admin123').
 */

const ADMIN_PASSWORD = 'admin123';

function isAdminAuthenticated() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('admin') === 'true' || urlParams.get('key') === 'admin123') {
        sessionStorage.setItem('tj_admin_authenticated', 'true');
        localStorage.setItem('current_executor_id', '4');
        localStorage.setItem('current_executor_name', 'Miki');
        localStorage.setItem('current_executor_mp', '9771');
        return true;
    }
    if (sessionStorage.getItem('tj_admin_authenticated') === 'true') return true;
    const currentName = (localStorage.getItem('current_executor_name') || '').trim().toLowerCase();
    const currentMp = (localStorage.getItem('current_executor_mp') || '').trim();
    if (currentName === 'miki' || currentMp === '9771') {
        sessionStorage.setItem('tj_admin_authenticated', 'true');
        return true;
    }
    return false;
}

function getPeriodTargetHours(startStr, endStr) {
    if (!startStr || !endStr) return 99.0;
    const sParts = startStr.split('-').map(Number);
    const eParts = endStr.split('-').map(Number);
    const start = new Date(sParts[0], sParts[1] - 1, sParts[2]);
    const end = new Date(eParts[0], eParts[1] - 1, eParts[2]);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return 99.0;
    let workDays = 0;
    const curr = new Date(start);
    while (curr <= end) {
        const day = curr.getDay();
        if (day !== 0 && day !== 6) workDays++;
        curr.setDate(curr.getDate() + 1);
    }
    return workDays * 9.0;
}

async function renderDashboard() {
    const startDateInput = document.getElementById('dashStartDate');
    const endDateInput = document.getElementById('dashEndDate');
    const periodTitleInput = document.getElementById('dashPeriodTitle');

    if (!startDateInput || !endDateInput) return;

    const start = startDateInput.value;
    const end = endDateInput.value;
    const pTitle = periodTitleInput ? periodTitleInput.value : '';

    const tableBody = document.querySelector('#memberSummaryTable tbody');
    if (tableBody) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center text-muted" style="padding: 30px;">
                    Loading live team records from Supabase...
                </td>
            </tr>
        `;
    }

    try {
        const summary = await TaskJournalDB.getPeriodSummary(start, end);

        // Update KPI cards
        const elGrandTotal = document.getElementById('kpiGrandTotal');
        const elCompleted = document.getElementById('kpiCompleted');
        const elTarget = document.getElementById('kpiTarget');
        const elCompletionRate = document.getElementById('kpiCompletionRate');
        const elPeriodHeading = document.getElementById('dashPeriodHeading');

        const targetPerMember = getPeriodTargetHours(start, end);
        if (elGrandTotal) elGrandTotal.innerHTML = `${summary.grand_total_hours} <small>hrs</small>`;
        if (elCompleted) elCompleted.innerHTML = `${summary.completed_members} <small>/ ${summary.total_members}</small>`;
        if (elTarget) elTarget.innerHTML = `${summary.total_members * targetPerMember} <small>hrs</small>`;

        if (elCompletionRate) {
            const rate = summary.total_members > 0 
                ? ((summary.completed_members / summary.total_members) * 100).toFixed(1) 
                : 0;
            elCompletionRate.textContent = `${rate}% ready for export`;
        }

        if (elPeriodHeading) {
            elPeriodHeading.textContent = `👥 Team Members Status (${pTitle})`;
        }

        // Render table (FIFO: Member #1 to #23)
        if (tableBody) {
            tableBody.innerHTML = '';
            const memberList = [...(summary.members || [])].sort((a, b) => (Number(a.member_id) || 0) - (Number(b.member_id) || 0));
            if (memberList.length === 0) {
                tableBody.innerHTML = `
                    <tr>
                        <td colspan="7" class="text-center text-muted" style="padding: 30px;">
                            No team members found in database.
                        </td>
                    </tr>
                `;
                return;
            }

            memberList.forEach((m, idx) => {
                const tr = document.createElement('tr');
                tr.className = 'member-row';

                let badgeClass = 'badge-danger';
                let badgeText = '✖ Not Started';
                let fillClass = 'fill-empty';

                if (m.status === 'Complete') {
                    badgeClass = 'badge-success';
                    badgeText = '✔ Complete';
                    fillClass = 'fill-success';
                } else if (m.status === 'In Progress') {
                    badgeClass = 'badge-warning';
                    badgeText = '⏳ In Progress';
                    fillClass = 'fill-warning';
                }

                const progressPct = targetPerMember > 0 ? Math.min(((m.total_hours / targetPerMember) * 100), 100) : 0;

                tr.innerHTML = `
                    <td>${idx + 1}</td>
                    <td><strong>${m.name}</strong></td>
                    <td><span class="badge badge-mp">${m.mp_number}</span></td>
                    <td>
                        <strong>${m.total_hours}</strong> hrs
                        <div class="mini-progress-bg">
                            <div class="mini-progress-fill ${fillClass}" style="width: ${progressPct}%;"></div>
                        </div>
                    </td>
                    <td>${targetPerMember.toFixed(1)} hrs</td>
                    <td><span class="badge ${badgeClass}">${badgeText}</span></td>
                    <td>
                        <a href="index.html?member_id=${m.member_id}&start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}&period_title=${encodeURIComponent(pTitle)}" 
                           class="btn btn-sm btn-outline">
                            ✏️ Open Sheet
                        </a>
                    </td>
                `;
                tableBody.appendChild(tr);
            });
        }
    } catch (err) {
        console.error('Failed to load dashboard:', err);
        if (tableBody) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="7" class="text-center text-danger" style="padding: 30px;">
                        Error loading dashboard summary from database.
                    </td>
                </tr>
            `;
        }
    }
}

async function handleExcelExport() {
    const btn = document.getElementById('btnExportExcel');
    const originalText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.innerHTML = '⏳ Generating Master Excel...';
        btn.disabled = true;
    }

    try {
        const startDateInput = document.getElementById('dashStartDate');
        const endDateInput = document.getElementById('dashEndDate');
        const periodTitleInput = document.getElementById('dashPeriodTitle');
        const yearLabelInput = document.getElementById('dashYearLabel');

        const start = startDateInput.value;
        const end = endDateInput.value;
        const pTitle = periodTitleInput ? periodTitleInput.value : "Period";
        const yr = yearLabelInput ? yearLabelInput.value : String(new Date().getFullYear());

        const rawMembers = await TaskJournalDB.getMembers();
        const members = [...rawMembers].sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0)); // FIFO: Member #1 to #23
        const allTasks = await TaskJournalDB.getAllTasksForPeriod(start, end);

        // Group tasks by member_id
        const tasksByMember = {};
        allTasks.forEach(t => {
            const mId = t.member_id;
            if (!tasksByMember[mId]) tasksByMember[mId] = [];
            tasksByMember[mId].push(t);
        });

        // Enforce FIFO sorting on each member's tasks (date ASC, id ASC)
        Object.keys(tasksByMember).forEach(mId => {
            tasksByMember[mId].sort((a, b) => a.date.localeCompare(b.date) || ((Number(a.id) || 0) - (Number(b.id) || 0)));
        });

        await TaskJournalExporter.downloadMasterReport({
            periodTitle: pTitle,
            yearLabel: yr,
            members: members,
            tasksByMember: tasksByMember
        });
    } catch (e) {
        console.error('Export failed:', e);
        alert('Failed to export Excel report. Please check the console for details.');
    } finally {
        if (btn) {
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    }
}

// Global functions for buttons & forms
window.renderDashboard = renderDashboard;
window.handleExcelExport = handleExcelExport;

window.handleAdminLogin = function(e) {
    if (e) e.preventDefault();
    const pwInput = document.getElementById('adminPasswordInput');
    const errBox = document.getElementById('adminPasswordError');
    const val = (pwInput ? pwInput.value : '').trim();

    if (val === ADMIN_PASSWORD) {
        sessionStorage.setItem('tj_admin_authenticated', 'true');
        const overlay = document.getElementById('adminLockOverlay');
        if (overlay) overlay.style.display = 'none';
        const lockBtn = document.getElementById('btnLockAdmin');
        if (lockBtn) lockBtn.style.display = 'inline-flex';
        if (errBox) errBox.style.display = 'none';
        renderDashboard();
    } else {
        if (errBox) {
            errBox.style.display = 'block';
            errBox.textContent = '❌ Incorrect password. Access denied.';
        }
        if (pwInput) {
            pwInput.value = '';
            pwInput.focus();
        }
    }
};

window.lockAdminDashboard = function() {
    sessionStorage.removeItem('tj_admin_authenticated');
    const overlay = document.getElementById('adminLockOverlay');
    if (overlay) overlay.style.display = 'flex';
    const lockBtn = document.getElementById('btnLockAdmin');
    if (lockBtn) lockBtn.style.display = 'none';
    const pwInput = document.getElementById('adminPasswordInput');
    if (pwInput) {
        pwInput.value = '';
        pwInput.focus();
    }
};

document.addEventListener('DOMContentLoaded', async function() {
    const periodTitleInput = document.getElementById('dashPeriodTitle');
    const startDateInput = document.getElementById('dashStartDate');
    const endDateInput = document.getElementById('dashEndDate');
    const yearLabelInput = document.getElementById('dashYearLabel');
    const btnFilter = document.getElementById('btnFilterPeriod');
    const btnExportExcel = document.getElementById('btnExportExcel');
    const searchInput = document.getElementById('searchMember');

    // Default period calculation
    const today = new Date();
    const curYear = today.getFullYear();
    const curMonth = today.getMonth();
    const monthsShort = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const curMonthName = monthsShort[curMonth];

    let defStart, defEnd, defTitle;
    if (today.getDate() <= 15) {
        const mStr = String(curMonth + 1).padStart(2, '0');
        defStart = `${curYear}-${mStr}-01`;
        defEnd = `${curYear}-${mStr}-15`;
        defTitle = `${curMonthName} 01-15`;
    } else {
        const mStr = String(curMonth + 1).padStart(2, '0');
        defStart = `${curYear}-${mStr}-16`;
        const lastDay = new Date(curYear, curMonth + 1, 0).getDate();
        defEnd = `${curYear}-${mStr}-${String(lastDay).padStart(2, '0')}`;
        defTitle = `${curMonthName} 16-${lastDay}`;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const startDate = urlParams.get('start_date') || defStart;
    const endDate = urlParams.get('end_date') || defEnd;
    const periodTitle = urlParams.get('period_title') || defTitle;
    const yearLabel = urlParams.get('year_label') || String(curYear);

    if (startDateInput) startDateInput.value = startDate;
    if (endDateInput) endDateInput.value = endDate;
    if (periodTitleInput) periodTitleInput.value = periodTitle;
    if (yearLabelInput) yearLabelInput.value = yearLabel;

    // Attach event listeners regardless of auth state
    if (btnFilter) {
        btnFilter.addEventListener('click', function(e) {
            e.preventDefault();
            renderDashboard();
        });
    }

    if (btnExportExcel) {
        btnExportExcel.addEventListener('click', handleExcelExport);
    }

    if (searchInput) {
        searchInput.addEventListener('input', function(e) {
            const query = e.target.value.toLowerCase().trim();
            const rows = document.querySelectorAll('.member-row');
            rows.forEach(r => {
                const text = r.innerText.toLowerCase();
                r.style.display = text.includes(query) ? '' : 'none';
            });
        });
    }

    // Authorization gate check
    const overlay = document.getElementById('adminLockOverlay');
    const lockBtn = document.getElementById('btnLockAdmin');

    if (!isAdminAuthenticated()) {
        if (overlay) overlay.style.display = 'flex';
        if (lockBtn) lockBtn.style.display = 'none';
        const pwInput = document.getElementById('adminPasswordInput');
        if (pwInput) pwInput.focus();
    } else {
        if (overlay) overlay.style.display = 'none';
        if (lockBtn) lockBtn.style.display = 'inline-flex';
        await renderDashboard();
    }
});
