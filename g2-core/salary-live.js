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
                ['salaryMembershipResume', 'Resume Verification'],
                ['salaryMembershipRestart', 'Start Verification']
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
        const onScreen = visible();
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
        text('salaryStatusBadge', cooldownUntil > Date.now() ? 'Please wait' : names[kind]);
        text('userSalaryLevel', data?.salary?.level
            ? data.salary.level + (data.salary.capDisplay ? ' · Limit ' + data.salary.capDisplay : '')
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
                // Keep a single eligible member visible even before a target is assigned.
                bar.style.minWidth = countValid && count > 0 ? 'min(100%, 14px)' : '0px';
                bar.style.width = (valid ? Math.min(100, count / target * 100) : 0) + '%';
                bar.parentElement.setAttribute('role', 'progressbar');
                bar.parentElement.setAttribute('aria-label',
                    key === 'a' ? 'A-Hand membership' : 'B+C membership');
                bar.parentElement.setAttribute('aria-valuetext', description);
            }
        }

        const milestoneNote = data?.salary?.level === 'L1' &&
            display?.progressTargetLevel === 'L2' ? 'L2 milestone.' : '';
        const detail = data?.coverage?.explicitRestartRequired ? 'Start verification again to update your team.' :
            kind === 'stale' ? 'Resume verification to refresh your team.' :
            cooldownUntil > Date.now() ? 'Temporarily paused.' :
            task ? 'Checking team progress…' :
            kind === 'complete' ? 'Team progress verified.' :
            message ? 'Resume to check progress.' :
            live ? 'Some members are still being checked.' : 'Team progress unavailable.';
        reason.textContent = [milestoneNote, detail].filter(Boolean).join(' ');

        // Server entitlement is the only claim authority, including for staff.
        const settlement = data?.settlement;
        // Team display samples can expire before a member enters their authenticator code.
        // Server-side settlement independently rechecks the funded entitlement on every claim.
        const previewLive = !!record && elapsed(record) < CLAIM_PREVIEW_MS;
        const paused = !!window.TCMMaintenance?.salaryPaused?.();
        const ready = previewLive && !paused && !task?.restart && committedPeriod !== data.period &&
            settlement?.enabled === true && settlement.windowOpen === true &&
            settlement.period === data.period && settlement.canClaim === true;
        const escrows = byId('salaryEscrows');
        if (escrows) {
            escrows.replaceChildren();
            if (previewLive && settlement?.enabled && Array.isArray(settlement.upgradeEscrows)) {
                for (const offer of settlement.upgradeEscrows) {
                    const btn = node('button',offer.period+' · '+offer.grossUSDT+' USDT · '+
                        (offer.canClaim === true ? 'Move held salary to Main Balance' : 'Held until you level up'),'salary-link');
                    btn.type='button';
                    btn.disabled=busy || paused || offer.canClaim!==true;
                    btn.onclick=async()=>{
                        if (busy || btn.disabled || data!==record?.data || elapsed(record)>=CLAIM_PREVIEW_MS || !same(owner,context()) ||
                            !visible() || !confirm('Move your '+monthName(offer.period)+' salary to Main Balance after paying any debt?')) return;
                        const session=context();
                        busy=btn.disabled=true;
                        try {
                            const response=await window.fetchAPI('/phase3/salary/claim','POST',{period:offer.period,choice:'MAIN',forceWindow:false});
                            if (!same(session,context())) return;
                            window.showToast?.(response?.success ? 'Your held salary has been released.' : 'Check salary history before retrying.',!response?.success);
                            void window.fetchSalaryHistory();
                            start(true);
                        } finally {busy=false;draw();}
                    };
                    escrows.append(btn);
                }
            }
        }
        const card=byId('salaryReadyCard');
        if (card) {
            card.hidden=!ready;
            text('salaryReadyPeriod',ready ? monthName(data.period) : '');
            text('salaryReadyAmount',ready ? [settlement.level,settlement.grossUSDT+' USDT'].join(' · ') : '');
        }
        for (const [key,choice] of [['salaryClaimButton','DIRECT'],['salaryWalletButton','MAIN']]) {
            const button=byId(key);
            if (!button) continue;
            button.disabled=!ready || busy;
            button.onclick=ready ? ()=>window.openSalaryClaimDialog(data,choice) : null;
        }
        if (previewLive && settlement && settlement.period === data.period) {
            text('userSalaryLevel',[settlement.level, settlement.capUSDT != null && 'Limit '+settlement.capUSDT+' USDT'].filter(Boolean).join(' · ') || 'No level');
            text('userSalaryAmount',settlement.grossUSDT == null ? '—' : settlement.grossUSDT + ' USDT');
            text('salaryStatusBadge', ready ? 'Ready to claim' : paused || !settlement.enabled ? 'Paused' :
                human(settlement.status) || names[kind]);
            reason.textContent = [monthName(data.period), detail,
                settlement.volumeUSDT != null && 'Team activity '+settlement.volumeUSDT+' USDT',
                settlement.windowOpen ? 'Claims are open' : 'Claim from the 1st to the 5th (IST)'].filter(Boolean).join(' · ');
        }
        const volumeBar = byId('salaryVolumeBar47');
        if (volumeBar) {
            const assessed = previewLive && settlement?.period === data?.period &&
                settlement?.status !== 'VOLUME_NOT_SEALED' && settlement?.volumeUSDT != null;
            const volume = assessed ? Number(settlement.volumeUSDT) : NaN;
            const validVolume = Number.isFinite(volume) && volume >= 0;
            const label = validVolume ? volume.toLocaleString('en-US',{maximumFractionDigits:6}) + ' / 1,500 USDT' : 'Awaiting assessment';
            text('salaryVolume47',label);
            volumeBar.style.width = (validVolume ? Math.min(100,100*volume/1500) : 0) + '%';
            volumeBar.parentElement.setAttribute('aria-valuetext',label);
            if(validVolume)volumeBar.parentElement.setAttribute('aria-valuenow',String(Math.min(100,Math.floor(volume/15))));
            else volumeBar.parentElement.removeAttribute?.('aria-valuenow');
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
        resume.disabled = !owner || !onScreen || flight || Date.now() < cooldownUntil;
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
        if (manpowerView.visible) void readManpower();
        if (teamVisible && !teamLoaded && !teamBusy) void teamPage('eligible',[null]);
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
            clearTimeout(manpowerView.timer);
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
        if (manpowerView.visible) void readManpower();
    }
    // Each period is a single entitlement. Neither a local clock nor a profile role can grant one.
    let busy = false, selection = null, historyId = 0, history = [], historyLoaded = false;
    let historyCursor = null, committedPeriod = null;
    let teamBatch='eligible', teamPages=[null], teamNext=null, teamSeq=0;
    let teamLoaded=false, teamBusy=false, teamVisible=false;
    const monthName = period => /^\d{4}-(0[1-9]|1[0-2])$/.test(period)
        ? new Date(period+'-01T00:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'Asia/Kolkata'})
        : 'this month';
    const statusNames = {
        CREDITED:'Added to Main Balance', DEBT_SETTLED:'Used to pay debt', RETURNED:'Returned to Main Balance',
        PENDING:'Awaiting approval', QUEUED:'Waiting for payment', APPROVED:'Approved', SIGNING:'Processing',
        SIGNED:'Payment prepared', CONFIRMING:'Waiting for network confirmation', COMPLETED:'Payment complete',
        REVIEW:'Payment under review', EXPIRED:'Claim period ended', CLAIM_READY:'Eligible',
        ESCROW_AWAITING_LEVEL_UPGRADE:'Held until you level up', SALARY_DISABLED:'Paused',
        VOLUME_NOT_SEALED:'Team activity under review', NO_VERIFIED_VOLUME:'No verified team activity',
        MEMBERSHIP_LEVEL_INELIGIBLE:'Level not eligible', SALARY_MANPOWER_REQUIRED:'Team goal not met',
        VOLUME_BELOW_1500:'Team volume below 1,500 USDT', QUALIFIED:'Team goals met', UPGRADE_REQUIRED:'Level up required'
    };
    const human = value => Object.hasOwn(statusNames,value) ? statusNames[value] : value ? 'Under review' : '';
    const bound = network => window.RAM_STATE?.user?.['Wallet_'+network] || '';
    const selected = () => document.querySelector('input[name="salaryChainSelect"]:checked')?.value;
    function resetClaims() {
        resetManpower();
        committedPeriod=null;
        ++teamSeq;
        teamBatch='eligible'; teamPages=[null]; teamNext=null;
        teamLoaded=teamBusy=false;
        byId('teamSalaryList')?.replaceChildren();
        text('teamEligible','Eligible (–)');
        text('teamPast','Past (–)');
        text('teamSalaryNotice','Open Salary to see your team.');
        teamControls();
        ++historyId;
        history = [];
        historyCursor = null;
        historyLoaded = false;
        selection = null;
        if (byId('salary2FA')) byId('salary2FA').value = '';
        byId('salaryHistoryBox')?.setAttribute('aria-busy','false');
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
            'Allow 24 hours for processing. Confirmation times vary by network.' : 'Add your withdrawal address in Security first.') :
            'Your salary goes to Main Balance after any debt is paid.');
    }
    window.openSalaryClaimDialog = (data, choice = "MAIN") => {
        if (busy || !visible() || !same(owner,context()) || data !== record?.data || !record || elapsed(record)>=CLAIM_PREVIEW_MS ||
            byId('salaryClaimButton')?.disabled || !data?.settlement?.canClaim) return;
        selection = {data,session:context(),BEP20:bound('BEP20'),TRC20:bound('TRC20')};
        text('salaryBoundBep20',selection.BEP20 || 'Add a wallet address first');
        text('salaryBoundTrc20',selection.TRC20 || 'Add a wallet address first');
        text('salaryClaimSummary',monthName(data.period)+' · '+data.settlement.grossUSDT+
            ' USDT before deductions. We pay off salary debt first, then any other debt.');
        const direct = choice==='DIRECT';
        byId('salaryMain').checked = !direct;
        if (direct) byId(!selection.BEP20 && selection.TRC20 ? 'salaryTrc' : 'salaryBep').checked = true;
        choose();
        window.openModal('salaryClaimNetworkModal');
    };
    window.submitFinalSalaryClaim = async () => {
        if (busy) return;
        if (window.TCMMaintenance?.salaryPaused?.()) {
            text('salaryActionNote','Salary claims are paused. Please check again later.');
            return;
        }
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
                    'Check Salary History before trying again.');
                return;
            }
            committedPeriod=order.data.period;
            record=null;
            draw();
            window.closeModal('salaryClaimNetworkModal');
            selection = null;
            window.showToast?.(res.alreadyClaimed || res.replayed ? 'Claim already recorded.' : 'Claim recorded. Check Salary History for payment status.');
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
            !row.id || !row.canCancel || !confirm('Cancel this payment and return the money to Main Balance?')) return;
        const user = context();
        busy = button.disabled = true;
        try {
            const result = await window.fetchAPI('/phase3/salary/cancel','POST',{id:row.id});
            if (!same(user,context())) return;
            window.showToast?.(result?.success?'Payment cancelled. Check Salary History.':'Refresh history to verify the payment status.',!result?.success);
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
    // Current team qualification is independent of monthly salary assessments and payouts.
    const manpowerView={visible:false, busy:false, checkedAt:0, seq:0, timer:null,
        trail:[''], teamVersion:'', delay:60000, pending:false, pageKey:''};
    // Recheck only the visible page. Back off while the index or a member is pending.
    function scheduleManpower() {
        clearTimeout(manpowerView.timer);
        if (!manpowerView.pending || !manpowerView.visible || !visible() || !same(owner,context())) return;
        const wait=Math.max(0,manpowerView.checkedAt+manpowerView.delay-Date.now());
        manpowerView.timer=setTimeout(()=>readManpower(false,manpowerView.trail,manpowerView.teamVersion,true),wait);
    }
    function manpowerGroup(group,rows,session,waitingLabel) {
        const key='salaryManpower'+group, list=byId(key+'List'), more=byId(key+'More');
        if (!list || !more) return;
        list.replaceChildren();
        text(key+'Count', rows ? String(rows.length) : '—');
        more.hidden=true;
        more.onclick=null;
        if (!rows) return;
        if (!rows.length) {
            const empty=node('li','');
            empty.append(node('small',group==='Qualified'?'No confirmed wallets on this page.':'No pending members on this page.'));
            list.append(empty);
            return;
        }
        let shown=0;
        function next() {
            if (!same(session,context()) || !visible()) return;
            for (const row of rows.slice(shown,shown+(shown ? 5 : 3))) {
                const li=node('li',''), details=node('div','');
                details.append(node('strong',row.name),node('small',row.uid+' · LV '+row.rank));
                const status=node('div','');
                status.append(node('small',row.hand+'-Hand'));
                if (row.qualified!==true) status.append(node('b',row.qualified===false?'Not qualified':waitingLabel));
                li.append(details,status);
                list.append(li);
                shown++;
            }
            more.hidden=shown>=rows.length;
            more.textContent='Show more ('+(rows.length-shown)+')';
        }
        more.onclick=next;
        next();
    }
    function resetManpower() {
        clearTimeout(manpowerView.timer);
        manpowerView.seq++;
        Object.assign(manpowerView,{checkedAt:0,busy:false,pending:false,trail:[''],teamVersion:'',delay:60000,pageKey:''});
        const button=byId('salaryManpowerRefresh');
        if (!button) return;
        button.disabled=false;
        byId('salaryManpower')?.setAttribute('aria-busy','false');
        manpowerGroup('Qualified',null);
        manpowerGroup('Pending',null);
        byId('salaryManpowerPages')?.remove();
        text('salaryManpowerNotice','Team qualification updates automatically after sync.');
    }
    async function readManpower(manual=false,trail=manpowerView.trail,teamVersion=manpowerView.teamVersion,automatic=false) {
        const session=context(), panel=byId('salaryManpower'), refresh=byId('salaryManpowerRefresh');
        if (!panel || !refresh || !same(owner,session) || !visible() || manpowerView.busy) return;
        if (!manual && !manpowerView.visible) return;
        if (!manual && manpowerView.checkedAt && Date.now()-manpowerView.checkedAt<manpowerView.delay) {
            scheduleManpower();
            return;
        }
        clearTimeout(manpowerView.timer);
        const seq=++manpowerView.seq;
        manpowerView.checkedAt=0;
        refresh.disabled=manpowerView.busy=true;
        panel.setAttribute('aria-busy','true');
        if (!automatic) text('salaryManpowerNotice','Checking current team qualification…');
        try {
            const query=new URLSearchParams({uid:session.uid,view:'salary',cursor:trail[trail.length-1]});
            if (teamVersion) query.set('teamVersion',teamVersion);
            const response=await window.fetchAPI('/team/network?'+query);
            if (seq!==manpowerView.seq || !same(session,context()) || !visible()) return;
            const {hands,next,teamVersion:version,membershipState}=window.readTeamNetwork(response,teamVersion);
            // Leave expanded rows and keyboard focus intact on unchanged background checks.
            const pageKey=JSON.stringify([hands,next,version,membershipState]);
            if (automatic && pageKey===manpowerView.pageKey) {
                manpowerView.checkedAt=Date.now();
                return;
            }
            manpowerView.pageKey=pageKey;
            manpowerView.trail=trail;
            manpowerView.teamVersion=version;
            byId('salaryManpowerPages')?.remove();
            const paged=next || trail.length>1;
            if (paged) {
                const nav=node('nav','');
                nav.id='salaryManpowerPages';
                nav.setAttribute('aria-label','Member qualification pages');
                window.teamPageNav(nav,{trail,next},path=>readManpower(true,path,version));
                panel.append(nav);
            }
            // Only a positive proof counts. A missing proof is distinct from a negative result.
            const people=new Map();
            for (const row of [...hands.A,...hands.B,...hands.C]) {
                if (!people.has(row.uid) || row.qualified===true) people.set(row.uid,row);
            }
            const members=[...people.values()];
            const pending=members.filter(m=>m.qualified!==true);
            const missing=pending.filter(m=>m.qualified===null).length;
            const waitingLabel=({NOT_STARTED:'Qualification sync pending',BUILDING:'Syncing qualification…',REVIEW:'Sync delayed',
                READY:'Result pending'})[membershipState] || 'Qualification sync pending';
            manpowerGroup('Qualified',members.filter(m=>m.qualified===true),session);
            manpowerGroup('Pending',pending,session,waitingLabel);
            if (missing && missing===members.length) text('salaryManpowerQualifiedCount','\u2014');
            text('salaryManpowerNotice',(paged?'Counts on this page. ':'')+(missing
                ? 'Your deposits and reservations stay recorded. Team qualification updates automatically after sync.'
                : 'Current team eligibility. Salary payments use the assessed month.'));
            manpowerView.pending=pending.length>0;
            manpowerView.checkedAt=Date.now();
        } catch {
            if (seq!==manpowerView.seq || !same(session,context())) return;
            manpowerGroup('Qualified',null);
            manpowerGroup('Pending',null);
            byId('salaryManpowerPages')?.remove();
            manpowerView.pageKey='';
            manpowerView.trail=[''];
            manpowerView.teamVersion='';
            manpowerView.pending=true;
            text('salaryManpowerNotice','Could not load qualification results. Tap refresh to retry.');
            manpowerView.checkedAt=Date.now();
        } finally {
            if (seq===manpowerView.seq) {
                refresh.disabled=manpowerView.busy=false;
                panel.setAttribute('aria-busy','false');
                manpowerView.delay=automatic && manpowerView.pending ? Math.min(300000,manpowerView.delay*2) : 60000;
                if (manpowerView.checkedAt) scheduleManpower();
            }
        }
    }
    function installManpower() {
        const panel=byId('salaryManpower'), refresh=byId('salaryManpowerRefresh');
        if (!panel || !refresh) return;
        refresh.onclick=()=>readManpower(true);
        if (!window.IntersectionObserver) { manpowerView.visible=true; return; }
        new IntersectionObserver(([entry])=>{
            manpowerView.visible=entry.isIntersecting;
            if (manpowerView.visible) void readManpower();
            else clearTimeout(manpowerView.timer);
        }).observe(panel);
    }
    function teamControls() {
        byId('teamSalaryList')?.setAttribute('aria-busy',String(teamBusy && !teamLoaded));
        for (const [id,batch] of [['teamEligible','eligible'],['teamPast','past']]) {
            const btn=byId(id);
            if (!btn) continue;
            btn.setAttribute('aria-pressed',String(teamBatch===batch));
            btn.disabled=teamBusy;
        }
        for (const [id,hide] of [['teamSalaryPrevious',teamPages.length<2],['teamSalaryNext',!teamNext],['teamSalaryRefresh',false]]) {
            const btn=byId(id);
            if (!btn) continue;
            btn.hidden=hide;
            btn.disabled=teamBusy;
        }
    }
    function teamEntry(row,session) {
        const li=node('li','','Withdrawn'===row.status?'rx-withdrawn':'');
        const name=row.member?.name||row.uid, avatar=row.member?.avatar;
        const face=node('span',name.slice(0,1).toUpperCase(),'rx-face');
        if (avatar && /^(?:data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*|https:\/\/tcm-bakend\.onrender\.com\/api\/media\/avatar\/[a-f0-9]{40})$/.test(avatar)) {
            const image=node('img','','rx-face');
            image.loading='lazy'; image.alt='';
            image.onerror=()=>face.replaceChildren(name.slice(0,1).toUpperCase());
            image.src=avatar;
            face.replaceChildren(image);
        }
        const info=node('div','');
        info.append(node('strong',name),node('small',row.uid+' · '+row.level+' · '+monthName(row.period)),
            node('b',row.grossUSDT+' USDT'),node('small',row.status));
        const ask=node('button','Ask','rx-referral-button');
        ask.type='button';
        ask.setAttribute('aria-label','Ask '+name);
        ask.onclick=async()=>{
            if (ask.disabled || !same(session,context()) || !visible()) return;
            if (window.TCMMaintenance?.chatPaused?.() || !window.askTeamMember) {
                window.showToast?.('Chat is unavailable right now.'); return;
            }
            ask.disabled=true;
            try { await window.askTeamMember({uid:row.uid,name,avatar}); }
            catch { window.showToast?.('Please try chat again later.'); }
            finally { ask.disabled=false; }
        };
        li.append(face,info,ask);
        return li;
    }
    async function teamPage(batch,pages) {
        const session=context(), list=byId('teamSalaryList');
        if (teamBusy || !list || !same(owner,session) || !visible()) return;
        const seq=++teamSeq, cursor=pages.at(-1);
        teamBusy=true;
        teamControls();
        text('teamSalaryNotice','Checking team salaries…');
        try {
            const reply=await window.dashboardRequest('/phase3/salary/team?batch='+batch+
                (cursor?'&cursor='+encodeURIComponent(cursor):''),'GET');
            if (teamSeq!==seq || !same(session,context())) return;
            if (!reply?.success || reply.uid!==session.uid || reply.batch!==batch || !Array.isArray(reply.items) ||
                ![reply.eligible,reply.past].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error();
            const rows=reply.items.map(r=>teamEntry(r,session));
            teamLoaded=true; teamBatch=batch; teamPages=pages;
            teamNext=typeof reply.nextCursor==='string'&&!pages.includes(reply.nextCursor)?reply.nextCursor:null;
            text('teamEligible','Eligible ('+reply.eligible+')');
            text('teamPast','Past ('+reply.past+')');
            text('teamSalaryNotice',(batch==='past'?'Before ':'')+monthName(reply.period)+
                (rows.length?' · Before deductions':' · No salaries to show.'));
            list.replaceChildren(...rows);
        } catch {
            if (teamSeq===seq && same(session,context())) text('teamSalaryNotice','Could not refresh. Please try again.');
        } finally {
            if (teamSeq===seq) { teamBusy=false; teamControls(); }
        }
    }
    function installTeam() {
        const panel=byId('teamSalaryPanel');
        if (!panel) return;
        byId('teamEligible').onclick=()=>teamPage('eligible',[null]);
        byId('teamPast').onclick=()=>teamPage('past',[null]);
        byId('teamSalaryRefresh').onclick=()=>teamPage(teamBatch,[null]);
        byId('teamSalaryPrevious').onclick=()=>teamPages.length>1&&teamPage(teamBatch,teamPages.slice(0,-1));
        byId('teamSalaryNext').onclick=()=>teamNext&&teamPage(teamBatch,[...teamPages,teamNext]);
        if (!window.IntersectionObserver) { teamVisible=true; return; }
        new IntersectionObserver(([entry])=>{
            teamVisible=entry.isIntersecting;
            if (teamVisible && !teamLoaded) void teamPage('eligible',[null]);
        }).observe(panel);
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
            const destination = status==='DEBT_SETTLED' ? 'Debt payment' : row.choice==='MAIN' || status==='RETURNED' ? 'Main Balance' : row.payoutChain || 'Salary';
            line.append(node('strong',[monthName(row.period),destination].join(' · ')),
                node('b',human(status) || 'Status unavailable'),
                node('span','Salary '+(row.grossUSDT ?? '—')+' USDT · After deductions '+(row.netUSDT ?? '—')+' USDT'),
                node('small','Reference · '+(row.displayOrderId || row.Order_ID || row.claimId || row.id || '—')));
            if (row.txHash && /^(0x)?[A-Fa-f0-9]{64}$/.test(row.txHash) && ['BEP20','TRC20'].includes(row.payoutChain)) {
                const link=node('a','View transaction ↗');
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
        if (!box.children.length) {
            const label = monthName(month || istMonth());
            box.textContent = !historyLoaded ? 'Refresh to see your salary history.' :
                historyCursor && month && month < history.at(-1)?.period ? 'Load older payouts to check '+label+'.' :
                'No salary payouts recorded for '+label+' yet. Use the month selector above to view previous months.';
        }
        if (historyCursor) {
            const older = node('button','Load older payouts','salary-link');
            older.type='button';
            older.onclick=()=>window.fetchSalaryHistory(historyCursor);
            box.append(older);
        }
    };
    window.fetchSalaryHistory = async (cursor=null) => {
        const user=context();
        if (!same(owner,user) || !visible()) return;
        const request=++historyId, box=byId('salaryHistoryBox');
        box?.setAttribute('aria-busy','true');
        text('salaryHistoryBox','Loading salary history…');
        let response;
        try {
            response=await window.dashboardRequest('/phase3/salary/history'+(cursor?'?cursor='+encodeURIComponent(cursor):''),'GET');
        } catch { response=null; }
        finally { if (request===historyId) box?.setAttribute('aria-busy','false'); }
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
    // A single observer for the five salary/referral actions, including the two created in draw().
    function installHighlights() {
        if (!window.IntersectionObserver || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const targets = new Map();
        const sync = () => {
            const visible = document.visibilityState === 'visible' && !window.modalScrollOwners?.size;
            targets.forEach((state, el) => {
                const play = visible && state.inView && !el.hidden;
                if (play && !state.started) {
                    state.started = true;
                    el.classList.add('rx-sheen');
                }
                el.classList.toggle('rx-playing',play);
            });
        };
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                const state = targets.get(entry.target);
                if (state) state.inView = entry.isIntersecting && entry.intersectionRatio >= .2;
            }
            sync();
        },{threshold:[0,.2]});
        for (const id of ['salaryMembershipResume','salaryMembershipRestart','salaryClaimButton','salaryReceiptButton','salaryReferralInvite']) {
            const el = byId(id);
            if (!el) continue;
            const state = {inView:false, started:false, elapsed:0};
            targets.set(el,state);
            const cycle = e => {
                if (e.animationName !== 'rxVisibleSheen' || e.target !== el) return;
                if (e.type === 'animationcancel') {
                    // display:none destroys CSS animations. A negative delay resumes the same two passes.
                    state.elapsed = Math.max(state.elapsed, e.elapsedTime);
                    el.style.setProperty('--rx-resume', -state.elapsed+'s');
                    return;
                }
                targets.delete(el);
                observer.unobserve(el);
                for (const type of events) el.removeEventListener(type,cycle);
                el.classList.remove('rx-sheen','rx-playing');
                el.style.removeProperty('--rx-resume');
                if (!targets.size) {
                    observer.disconnect();
                    document.removeEventListener('visibilitychange',sync);
                    document.removeEventListener('salary-overlay-change',sync);
                }
            };
            const events = ['animationcancel','animationend'];
            for (const type of events) el.addEventListener(type,cycle);
            observer.observe(el);
        }
        if (targets.size) {
            document.addEventListener('visibilitychange',sync);
            document.addEventListener('salary-overlay-change',sync);
        }
    }
    function install() {
        const month = byId('salaryMonthYear');
        if (month && !month.value) month.value = istMonth();
        for (const radio of document.querySelectorAll('input[name="salaryChainSelect"]')) radio.onchange=choose;
        clear();
        installManpower();
        installTeam();
        window.addEventListener('tcm-maintenance',draw);
        installHighlights();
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
            let wasVisible = visible();
            new MutationObserver(() => {
                const onScreen = visible();
                if (onScreen === wasVisible) return;
                wasVisible = onScreen;
                visibility();
            }).observe(view, {
                attributes: true,
                attributeFilter: ['class', 'style', 'hidden']
            });
        }
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('pagehide', () => {
            clearTimeout(manpowerView.timer);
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
