(function () {
    'use strict';
    const byId = id => document.getElementById(id);
    let owner = null, revision = -1, generation = 0, task = null, flight = false;
    let budget = null, record = null, message = '', cooldownUntil = 0;
    let burstTimer = null, expiryTimer = null, wakeTimer = null;
    const MAX_REQUESTS = 12, MAX_BURST_MS = 20000, CLAIM_PREVIEW_MS = 60000;

    function istMonth(offset = 0) {
        const parts = new Intl.DateTimeFormat('en', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit'
        }).formatToParts(new Date());
        const year = Number(parts.find(x => x.type === 'year').value);
        const month = Number(parts.find(x => x.type === 'month').value);
        return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0,7);
    }
    function context() {
        const uid = window.RAM_STATE?.user?.UID, session = window.dashboardSession;
        const localUid = localStorage.getItem('uid'), token = localStorage.getItem('token');
        return typeof uid === 'string' && uid === localUid && token && session &&
            !session.closed && !session.blocked ? { uid, epoch: session.epoch, token } : null;
    }
    function same(a, b) {
        return !!a && !!b && a.uid === b.uid && a.epoch === b.epoch && a.token === b.token;
    }
    function visible() {
        const view = (byId('view-rewards') || byId('view-earn'));
        return !document.hidden && !!view && getComputedStyle(view).display !== 'none' &&
            getComputedStyle(view).visibility !== 'hidden';
    }
    function elapsed(x) {
        return Math.max(0, performance.now() - x.perf, Date.now() - x.wall);
    }
    function cancelTask() {
        generation++;
        if (task) clearTimeout(task.timer);
        task = null;
        clearTimeout(burstTimer);
        burstTimer = null;
    }
    function clear() {
        cancelTask();
        clearTimeout(expiryTimer);
        clearTimeout(wakeTimer);
        expiryTimer = wakeTimer = null;
        owner = null;
        record = null;
        budget = null;
        revision = -1;
        message = '';
        cooldownUntil = 0;
        window.G2SalaryClaim?.clear();
        resetClaims();
        draw();
    }
    function text(id, value) {
        const node = byId(id);
        if (node) node.textContent = value;
    }
    function readControls(reason) {
        let box = byId('salaryMembershipReadControls');
        if (!box) {
            box = document.createElement('div');
            box.id = 'salaryMembershipReadControls';
            box.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;margin:12px 0;';
            for (const [id, label] of [
                ['salaryMembershipResume', 'Resume verification'],
                ['salaryMembershipRestart', 'Restart verification']
            ]) {
                const button = document.createElement('button');
                button.id = id;
                button.type = 'button';
                button.className = 'act-btn';
                button.textContent = label;
                button.style.cssText = 'width:auto;min-height:44px;white-space:normal;flex:1 1 160px;';
                box.append(button);
            }
            reason.after(box);
        }
        return box;
    }
    function draw() {
        if (owner && !same(owner, context())) {
            cancelTask();
            clearTimeout(expiryTimer);
            clearTimeout(wakeTimer);
            owner = null;
            record = null;
            budget = null;
            revision = -1;
            cooldownUntil = 0;
            window.G2SalaryClaim?.clear();
            resetClaims();
            message = 'Account changed; verification required.';
        }
        const level = byId('userSalaryLevel');
        if (!level) return;
        let reason = byId('salaryEligibilityReason');
        if (!reason) {
            reason = document.createElement('p');
            reason.id = 'salaryEligibilityReason';
            reason.setAttribute('role', 'status');
            reason.setAttribute('aria-live', 'polite');
            reason.style.cssText = 'font-size:.75rem;color:var(--text-sub);overflow-wrap:anywhere;line-height:1.7;';
            level.parentElement.parentElement.after(reason);
        }
        const data = record?.data, display = data?.membershipDisplay;
        const live = !!record && display.expiresAt !== null && elapsed(record) < record.ttl;
        const kind = display && display.expiresAt !== null && !live
            ? 'stale' : display?.kind || 'incomplete';
        const names = {
            complete: 'Verified',
            partial: 'Partial',
            'review-required': 'Review needed',
            paused: 'Paused',
            stale: 'Expired',
            incomplete: 'Checking'
        };
        text('salaryStatusBadge', cooldownUntil > Date.now() ? 'Paused · cooldown' : names[kind]);
        text('userSalaryLevel', data?.salary?.level
            ? data.salary.level + (data.salary.capDisplay ? ' · cap ' + data.salary.capDisplay : '')
            : 'Unavailable');
        text('userSalaryAmount', 'Unavailable');

        for (const [prefix, key] of [['aHand', 'a'], ['bcHand', 'bc']]) {
            const count = display?.verifiedQualifyingSubtotals?.[key];
            const target = display?.progressTargets?.[key] ?? data?.salary?.targets?.[key];
            const countValid = live && Number.isSafeInteger(count) && count >= 0;
            const targetValid = Number.isSafeInteger(target) && target > 0;
            const valid = countValid && targetValid;
            const label = countValid ? count + (targetValid ? ' / ' + target : '') : '—';
            const milestone = targetValid && display?.progressTargetLevel === 'L2' &&
                data?.salary?.level === 'L1' ? ' · L2 milestone' : '';
            const description = countValid
                ? label + milestone + (display.countsAreComplete ? '' : ' · partial')
                : kind === 'stale' ? 'Verification expired' : 'Unavailable';
            text(prefix + 'Count', label);
            const bar = byId(prefix + 'Bar');
            if (bar) {
                bar.style.width = (valid ? Math.min(100, count / target * 100) : 0) + '%';
                bar.parentElement.setAttribute('role', 'progressbar');
                bar.parentElement.setAttribute('aria-label',
                    key === 'a' ? 'A-Hand membership' : 'B+C membership');
                bar.parentElement.setAttribute('aria-valuetext', description);
            }
        }

        const milestoneNote = data?.salary?.level === 'L1' &&
            display?.progressTargetLevel === 'L2' ? 'L2 milestone.' : '';
        const detail = data?.coverage?.explicitRestartRequired ? 'Review needed. Restart when ready.' :
            kind === 'stale' ? 'Progress expired. Resume to refresh.' :
            cooldownUntil > Date.now() ? 'Temporarily paused.' :
            task ? 'Checking team progress…' :
            kind === 'complete' ? 'Team progress verified.' :
            message ? 'Resume to check progress.' :
            live ? 'Partial team progress.' : 'Team progress unavailable.';
        reason.textContent = [milestoneNote, detail].filter(Boolean).join(' ');

        // Server entitlement is the only claim authority, including for staff.
        const settlement = data?.settlement;
        // Team display samples can expire before a member enters their authenticator code.
        // Server-side settlement independently rechecks the funded entitlement on every claim.
        const previewLive = !!record && elapsed(record) < CLAIM_PREVIEW_MS;
        const ready = previewLive && !task?.restart &&
            settlement?.enabled === true && settlement.windowOpen === true &&
            settlement.period === data.period && settlement.canClaim === true;
        const escrows = byId('salaryEscrows');
        if (escrows) {
            escrows.replaceChildren();
            if (previewLive && settlement?.enabled && Array.isArray(settlement.upgradeEscrows)) {
                for (const offer of settlement.upgradeEscrows) {
                    const btn = node('button',offer.period+' · '+offer.grossUSDT+' USDT · '+
                        (offer.canClaim === true ? 'Release upgrade escrow to Main' : 'Upgrade escrow held'),'salary-link');
                    btn.type='button';
                    btn.disabled=busy || offer.canClaim!==true;
                    btn.onclick=async()=>{
                        if (busy || btn.disabled || data!==record?.data || elapsed(record)>=CLAIM_PREVIEW_MS || !same(owner,context()) ||
                            !visible() || !confirm('Release '+offer.period+' salary to Main Balance after debt settlement?')) return;
                        const session=context();
                        busy=btn.disabled=true;
                        try {
                            const response=await window.fetchAPI('/phase3/salary/claim','POST',{period:offer.period,choice:'MAIN',forceWindow:false});
                            if (!same(session,context())) return;
                            window.showToast?.(response?.success ? 'Escrow release recorded.' : 'Check salary history before retrying.',!response?.success);
                            void window.fetchSalaryHistory();
                            start(true);
                        } finally {busy=false;draw();}
                    };
                    escrows.append(btn);
                }
            }
        }
        const button = byId('salaryClaimButton');
        if (button) {
            button.disabled = !ready || busy;
            button.onclick = ready ? () => window.openSalaryClaimDialog(data) : null;
        }
        if (previewLive && settlement && settlement.period === data.period) {
            text('userSalaryLevel',[settlement.level, settlement.capUSDT != null && 'cap '+settlement.capUSDT+' USDT'].filter(Boolean).join(' · ') || 'No level');
            text('userSalaryAmount',settlement.grossUSDT == null ? '—' : settlement.grossUSDT + ' USDT');
            text('salaryStatusBadge', ready ? 'Ready to claim' : !settlement.enabled ? 'Paused' :
                human(settlement.status) || names[kind]);
            reason.textContent = [data.period, detail,
                settlement.volumeUSDT != null && 'Volume '+settlement.volumeUSDT+' USDT',
                settlement.windowOpen ? 'Claim window open' : 'Claims open 1–5 IST'].filter(Boolean).join(' · ');
        }
        const receipt = byId('salaryReceiptButton');
        if (receipt) {
            receipt.disabled = false;
            receipt.onclick = () => window.scrollToSalaryHistory?.();
        }

        const box = readControls(reason);
        const resume = box.querySelector('#salaryMembershipResume');
        const restart = box.querySelector('#salaryMembershipRestart');
        const restartNeeded = data?.coverage?.explicitRestartRequired === true;
        resume.hidden = !!task || (kind === 'complete' && live && !message);
        restart.hidden = !restartNeeded;
        resume.disabled = !owner || !visible() || flight || Date.now() < cooldownUntil;
        restart.disabled = resume.disabled;
        resume.onclick = () => start(true, false);
        restart.onclick = () => start(true, true);
    }
    function armExpiry() {
        clearTimeout(expiryTimer);
        expiryTimer = null;
        if (!record || !visible()) return;
        const shown = record, age=elapsed(shown);
        const next = [shown.ttl,CLAIM_PREVIEW_MS].filter(n=>n>age);
        if (!next.length) { draw(); return; }
        expiryTimer = setTimeout(() => {
            if (record === shown && same(owner, context()) && visible()) {
                draw();
                armExpiry();
            }
        }, Math.ceil(Math.min(...next) - age) + 1);
    }
    function pause(reason, seconds = 0) {
        cancelTask();
        message = reason;
        if (seconds > 0) {
            cooldownUntil = Math.max(cooldownUntil, Date.now() + seconds * 1000);
        }
        clearTimeout(wakeTimer);
        wakeTimer = null;
        draw();
        if (cooldownUntil > Date.now()) {
            wakeTimer = setTimeout(() => {
                if (same(owner, context()) && visible()) draw();
            }, cooldownUntil - Date.now() + 1);
        }
    }
    function validTask(t) {
        return task === t && t.generation === generation &&
            same(t.context, context()) && visible() &&
            !budget.stopped && elapsed(budget) < MAX_BURST_MS;
    }
    function checked(data, t) {
        const m = data?.membershipDisplay, c = data?.coverage;
        if (!data || data.uid !== t.context.uid || data.period !== t.period ||
            data.schemaVersion !== 1 ||
            data.sourceContractVersion !== 'salary-membership-v4' ||
            !Number.isSafeInteger(data.revision) || data.revision < revision ||
            !m || m.contractVersion !== 1 || !c ||
            !['complete', 'partial', 'review-required', 'paused', 'stale', 'incomplete'].includes(m.kind) ||
            typeof m.countsAreComplete !== 'boolean' ||
            m.countsAreComplete !== c.complete ||
            typeof c.continuation !== 'boolean' ||
            typeof c.explicitRestartRequired !== 'boolean' ||
            !Number.isSafeInteger(m.serverNowMs) ||
            !(m.expiresAt === null || Number.isSafeInteger(m.expiresAt) &&
                m.expiresAt - m.serverNowMs <= 60000) ||
            !['unresolvedMembers', 'remainingKnownMembers', 'expiredVerifiedMembers'].every(
                key => Number.isSafeInteger(m[key]) && m[key] >= 0) ||
            !['a', 'bc'].every(key =>
                m.verifiedQualifyingSubtotals?.[key] === null ||
                Number.isSafeInteger(m.verifiedQualifyingSubtotals?.[key]) &&
                m.verifiedQualifyingSubtotals[key] >= 0)) return false;
        return true;
    }
    async function pump(t) {
        if (!validTask(t)) return;
        if (flight) {
            t.waiting = true;
            return;
        }
        if (budget.requests >= MAX_REQUESTS) {
            budget.stopped = true;
            pause('Burst limit reached. Use Resume to continue.');
            return;
        }
        flight = true;
        t.waiting = false;
        budget.requests++;
        const sent = performance.now();
        draw();
        try {
            const restart = t.restart;
            t.restart = false;
            const result = await window.dashboardRequest(
                '/phase3/salary/read?period=' + encodeURIComponent(t.period) +
                (restart ? '&restart=1' : ''), 'GET'
            );
            if (!validTask(t)) return;
            const status = Number(result?.status);
            if (status === 429 || status === 503) {
                const own = result?.uid === t.context.uid &&
                    result?.period === t.period &&
                    result?.sourceContractVersion === 'salary-membership-v4';
                const seconds = own && Number.isSafeInteger(result.retryAfterSeconds) &&
                    result.retryAfterSeconds > 0 && result.retryAfterSeconds <= 300
                    ? result.retryAfterSeconds : status === 429 ? 60 : 30;
                pause('Server paused verification. Resume after the cooldown.', seconds);
                return;
            }
            if (status !== 200 || result?.success !== true) {
                if (status === 401 || status === 403 || status === 409) {
                    clear();
                    message = 'Session/account verification required.';
                    draw();
                } else {
                    pause('Read failed. Resume verification when the connection is available.', 15);
                }
                return;
            }
            if (!checked(result, t)) {
                pause('Membership response requires review.');
                return;
            }
            revision = result.revision;
            const m = result.membershipDisplay;
            record = {
                data: result,
                perf: performance.now(),
                wall: Date.now(),
                ttl: m.expiresAt === null ? 0 :
                    Math.max(0, m.expiresAt - m.serverNowMs -
                        (performance.now() - sent))
            };
            message = '';
            draw();
            armExpiry();
            if (result.coverage.explicitRestartRequired) {
                pause('Verification paused or has unresolved evidence. Restart is explicit.');
                return;
            }
            if (!result.coverage.continuation) {
                cancelTask();
                draw();
                return;
            }
            const retry = result.coverage.retryAfterSeconds;
            const seconds = Number.isSafeInteger(retry) && retry > 0 && retry <= 300
                ? retry : 1;
            if (budget.requests >= MAX_REQUESTS ||
                elapsed(budget) + seconds * 1000 >= MAX_BURST_MS) {
                budget.stopped = true;
                pause('Burst limit reached. Use Resume to continue.');
                return;
            }
            t.timer = setTimeout(() => { void pump(t); }, seconds * 1000);
        } catch {
            if (validTask(t)) pause('Connection unavailable. Resume verification later.', 15);
        } finally {
            flight = false;
            const queued = task;
            if (queued?.waiting && validTask(queued)) void pump(queued);
            else if (same(owner, context()) && visible()) draw();
        }
    }
    function start(manual = false, restart = false) {
        const current = context();
        if (!current) {
            clear();
            return;
        }
        if (!same(owner, current)) {
            clear();
            owner = current;
        }
        cancelTask();
        if (!visible()) {
            clearTimeout(expiryTimer);
            draw();
            return;
        }
        if (Date.now() < cooldownUntil) {
            pause('Cooldown active; no request was sent.');
            return;
        }
        if (restart &&
            (!manual || record?.data.coverage.explicitRestartRequired !== true)) {
            message = 'An explicit server restart signal is required.';
            draw();
            return;
        }
        if (!budget || manual) {
            budget = {
                perf: performance.now(),
                wall: Date.now(),
                requests: 0,
                stopped: false
            };
        }
        if (budget.stopped || budget.requests >= MAX_REQUESTS ||
            elapsed(budget) >= MAX_BURST_MS) {
            budget.stopped = true;
            message = 'Burst limit reached. Use Resume to continue.';
            draw();
            armExpiry();
            return;
        }
        const period = istMonth(-1); // Claims still use the previous completed month.
        if (record && record.data.period !== period) {
            record = null;
            revision = -1;
            resetClaims();
        }
        task = {
            context: owner,
            generation,
            period,
            restart,
            waiting: false,
            timer: null
        };
        message = 'Reading authoritative membership evidence.';
        draw();
        armExpiry();
        burstTimer = setTimeout(() => {
            if (task) {
                budget.stopped = true;
                pause('Burst time limit reached. Use Resume to continue.');
            }
        }, Math.max(1, MAX_BURST_MS - elapsed(budget)));
        void pump(task);
    }
    function visibility() {
        if (!visible()) {
            cancelTask();
            clearTimeout(expiryTimer);
            clearTimeout(wakeTimer);
            expiryTimer = wakeTimer = null;
            return;
        }
        if (!same(owner, context())) {
            clear();
            start();
            return;
        }
        draw();
        armExpiry();
        start();
    }
    // Each period is a single entitlement. Neither a local clock nor a profile role can grant one.
    let busy = false, selection = null, historyId = 0, history = [], historyLoaded = false;
    let historyCursor = null;
    const human = value => String(value || '').toLowerCase().replace(/_/g,' ').replace(/^\w/,v=>v.toUpperCase());
    const bound = network => window.RAM_STATE?.user?.['Wallet_'+network] || '';
    const selected = () => document.querySelector('input[name="salaryChainSelect"]:checked')?.value;
    function resetClaims() {
        ++historyId;
        history = [];
        historyCursor = null;
        historyLoaded = false;
        selection = null;
        if (byId('salary2FA')) byId('salary2FA').value = '';
        byId('salaryHistoryBox')?.replaceChildren();
    }
    function choose() {
        const chain = selected();
        const direct = chain === 'BEP20' || chain === 'TRC20';
        const code = byId('salary2FA');
        if (code) {
            code.disabled = !direct;
            code.value = '';
            byId('salarySecurity').hidden = !direct;
        }
        const button = byId('confirmSalaryClaimBtn');
        button.disabled = busy || (direct && !bound(chain));
        text('salaryActionNote',direct ? (bound(chain) ?
            'Allow 24 hours for processing. Confirmation times vary by network.' : 'Bind your withdrawal address in Security first.') :
            'Your available net salary goes to Main Balance.');
    }
    window.openSalaryClaimDialog = data => {
        if (busy || !visible() || !same(owner,context()) || data !== record?.data || !record || elapsed(record)>=CLAIM_PREVIEW_MS ||
            byId('salaryClaimButton')?.disabled || !data?.settlement?.canClaim) return;
        selection = {data,session:context(),BEP20:bound('BEP20'),TRC20:bound('TRC20')};
        text('salaryBoundBep20',selection.BEP20 || 'Address not bound');
        text('salaryBoundTrc20',selection.TRC20 || 'Address not bound');
        text('salaryClaimSummary',data.period+' · Gross '+data.settlement.grossUSDT+
            ' USDT. Salary debt, then other debt, is settled before payment.');
        byId('salaryMain').checked = true;
        choose();
        window.openModal('salaryClaimNetworkModal');
    };
    window.submitFinalSalaryClaim = async () => {
        if (busy) return;
        const order = selection, chain = selected(), code=byId('salary2FA');
        if (!order || !same(order.session,context()) || !visible() || order.data!==record?.data ||
            elapsed(record)>=CLAIM_PREVIEW_MS || byId('salaryClaimButton').disabled ||
            !['MAIN','BEP20','TRC20'].includes(chain)) {
            text('salaryActionNote','Refresh salary and review the current terms.');
            return;
        }
        const body = {period:order.data.period,choice:chain==='MAIN'?'MAIN':'DIRECT',forceWindow:false};
        if (body.choice==='DIRECT') {
            if (!order[chain] || bound(chain)!==order[chain] || !/^\d{6}$/.test(code.value.trim())) {
                text('salaryActionNote','Verify the linked address and enter your six-digit 2FA code.');
                return;
            }
            Object.assign(body,{payoutChain:chain,address:order[chain],code2FA:code.value.trim()});
        }
        code.value = '';
        busy = true;
        byId('confirmSalaryClaimBtn').disabled = true;
        text('salaryActionNote','Confirming your salary claim…');
        try {
            const res = await window.fetchAPI('/phase3/salary/claim','POST',body);
            if (!same(order.session,context())) return;
            if (!res?.success) {
                text('salaryActionNote',res?.status>=400 && res.status<500 && res.message ||
                    'Outcome unknown. Check salary history before trying again.');
                return;
            }
            window.closeModal('salaryClaimNetworkModal');
            selection = null;
            window.showToast?.(res.alreadyClaimed || res.replayed ? 'Claim already recorded.' : 'Claim recorded. Check Salary History for payment status.');
            record = null;
            // History is indexed by earning period. Keep this receipt visible after a claim.
            window.scrollToSalaryHistory(order.data.period);

            start(true);
        } catch {
            if (same(order.session,context())) text('salaryActionNote','Check salary history before trying again.');
        } finally {
            busy = false;
            byId('confirmSalaryClaimBtn').disabled = false;
            draw();
        }
    };
    async function cancel(row,button) {
        if (busy || button.disabled || !visible() || !same(owner,context()) || !history.includes(row) ||
            !row.id || !row.canCancel || !confirm('Return this unsigned salary payment to Main Balance?')) return;
        const user = context();
        busy = button.disabled = true;
        try {
            const result = await window.fetchAPI('/phase3/salary/cancel','POST',{id:row.id});
            if (!same(user,context())) return;
            window.showToast?.(result?.success?'Cancellation recorded. Check the receipt.':'Refresh history to verify the payment status.',!result?.success);
            if (result?.success) {

                start(true);
            }
            void window.fetchSalaryHistory();
        } finally {busy = false;draw();}
    }
    function node(tag,label,cls='') {
        const item = document.createElement(tag);
        item.textContent = label;
        item.className = cls;
        return item;
    }
    window.applySalaryHistoryFilter = () => {
        const box=byId('salaryHistoryBox');
        if (!box || !same(owner,context())) return;
        box.replaceChildren();
        const month=byId('salaryMonthYear')?.value;
        for (const row of history) {
            if (month && row.period!==month) continue;
            const line = node('article','','salary-receipt');
            const status = row.payoutStatus || row.status;
            const destination = row.choice==='MAIN' ? 'Main Balance' : row.payoutChain || 'Salary';
            line.append(node('strong',[row.period,destination].join(' · ')),
                node('b',human(status) || 'Status unavailable'),
                node('span','Gross '+(row.grossUSDT ?? '—')+' · Net '+(row.netUSDT ?? '—')+' USDT'),
                node('small',row.Order_ID || row.claimId || row.id || ''));
            if (row.txHash && /^(0x)?[A-Fa-f0-9]{64}$/.test(row.txHash) && ['BEP20','TRC20'].includes(row.payoutChain)) {
                const link=node('a','Blockchain receipt ↗');
                link.href=(row.payoutChain==='TRC20'?'https://tronscan.org/#/transaction/':'https://bscscan.com/tx/')+row.txHash;
                link.target='_blank';
                link.rel='noopener noreferrer';
                line.append(link);
            }
            if (row.canCancel === true && row.id) {
                const btn=node('button','Cancel and return to Main','salary-link');
                btn.type='button';
                btn.onclick=()=>cancel(row,btn);
                line.append(btn);
            }
            box.append(line);
        }
        if (!box.children.length) box.textContent = historyLoaded ? 'No matching salary records on this page.' : 'Refresh to see salary records.';
        if (historyCursor) {
            const older = node('button','Older salary records','salary-link');
            older.type='button';
            older.onclick=()=>window.fetchSalaryHistory(historyCursor);
            box.append(older);
        }
    };
    window.fetchSalaryHistory = async (cursor=null) => {
        const user=context(), request=++historyId;
        if (!same(owner,user) || !visible()) return;
        text('salaryHistoryBox','Reading salary records…');
        const response=await window.dashboardRequest('/phase3/salary/history'+(cursor?'?cursor='+encodeURIComponent(cursor):''),'GET');
        if (!same(user,context()) || request!==historyId) return;
        historyLoaded = response?.success === true && Array.isArray(response.records);
        history = historyLoaded ? response.records.filter(r=>r && (!r.uid || r.uid===user.uid)) : [];
        historyCursor = historyLoaded && typeof response.nextCursor==='string' ? response.nextCursor : null;
        if (historyLoaded) window.applySalaryHistoryFilter();
        else text('salaryHistoryBox','History unavailable. Tap Refresh to try again.');
    };
    window.scrollToSalaryHistory = period => {
        const month = byId('salaryMonthYear');
        if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(period)) month.value = period;
        byId('salaryHistoryPanel')?.scrollIntoView({behavior:'smooth',block:'start'});
        return window.fetchSalaryHistory();
    };
    function install() {
        const month = byId('salaryMonthYear');
        if (month && !month.value) month.value = istMonth();
        for (const radio of document.querySelectorAll('input[name="salaryChainSelect"]')) radio.onchange=choose;
        clear();
        const snapshot = window.applyDashboardSnapshot;
        if (typeof snapshot === 'function') {
            window.applyDashboardSnapshot = function () {
                const result = snapshot.apply(this, arguments);
                start();
                return result;
            };
        }
        const logout = window.clearDashboardSession;
        if (typeof logout === 'function') {
            window.clearDashboardSession = function () {
                clear();
                return logout.apply(this, arguments);
            };
        }
        const view = (byId('view-rewards') || byId('view-earn'));
        if (view) {
            new MutationObserver(visibility).observe(view, {
                attributes: true,
                attributeFilter: ['class', 'style', 'hidden']
            });
        }
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('pagehide', () => {
            cancelTask();
            clearTimeout(expiryTimer);
            clearTimeout(wakeTimer);
        });
        window.addEventListener('pageshow', visibility);
        window.addEventListener('storage', e => {
            if (e.key === null || ['uid', 'token'].includes(e.key)) {
                clear();
                if (visible()) start();
            }
        });
        if (visible()) start();
    }
    window.SalaryLiveBinding = Object.freeze({
        refresh: () => start(),
        clear
    });
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', install, { once: true });
    } else {
        install();
    }
})();
