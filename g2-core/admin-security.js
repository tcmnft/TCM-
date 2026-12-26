/* The admin UI never uses the consumer token, storage or recovery handlers. */
const adminSecurityUI = (() => {
    'use strict';
    const byId = id => document.getElementById(id);
    const dialog = byId('tcm-inline-admin-auth');
    const signIn = byId('tcm-inline-admin-auth-form');
    const status = byId('tcm-inline-admin-auth-message');
    const setup = byId('as-setup');
    const request = byId('as-request');
    const reset = byId('as-reset');
    const emergency = byId('as-emergency');
    const gmail = byId('as-gmail');
    const phone = byId('as-phone');
    const canvas = byId('as-qr');
    const code = byId('as-reset-code');
    const key = byId('as-reset-key');

    function notice(node, text, error = false) {
        node.textContent = text;
        node.classList.toggle('as-error',error);
    }
    function message(text, error = false) {
        notice(status,text,error);
        dialog.scrollTop = 0;
    }
    function show(form, title, text) {
        for (const node of dialog.querySelectorAll('form')) node.hidden = node !== form;
        byId('tcm-inline-admin-auth-title').textContent = title;
        message(text);
        if (dialog.open) form.querySelector('input:not([readonly]):enabled')?.focus({preventScroll:true});
    }

    // These values only exist during the active, modal flow. No URL or storage transfer.
    let enrollmentToken, challengeId, pendingSession, expiry, flight, sentTo;
    function clear() {
        flight?.abort();
        flight = null;
        clearTimeout(expiry);
        enrollmentToken = challengeId = pendingSession = sentTo = null;
        byId('as-secret').textContent = byId('as-cold-key').textContent = '';
        canvas.width = canvas.height = 0;
        for (const form of [signIn, setup, request, reset, emergency]) form.reset();
        for (const button of dialog.querySelectorAll('button')) button.disabled = false;
        switchFactor();
    }
    function login(text) {
        clear();
        byId('tcm-inline-admin-auth-retry').hidden = !adminAuthState.token;
        show(signIn,'Admin Terminal Sign In',text);
    }
    function switchFactor() {
        const useKey = byId('as-use-key').checked;
        for (const field of [key,code]) {
            const enabled = field === key ? useKey : !useKey;
            field.disabled = field.parentElement.hidden = !enabled;
            field.required = enabled;
            field.value = '';
        }
    }
    function setupScreen(result) {
        const left = Number(result.expiresAt) - Date.now();
        if (!result.enrollmentToken || !(left > 0) || !/^[A-Z2-7]{16,128}$/.test(result.secret) ||
            new URL(result.otpauthUri).searchParams.get('secret') !== result.secret)
            throw Error('Setup is unavailable or expired. Sign in again.');
        clear();
        enrollmentToken = result.enrollmentToken;
        gmail.value = result.gmail || '';
        phone.value = result.phone || '';
        gmail.readOnly = !!gmail.value;
        phone.readOnly = !!phone.value;
        byId('as-secret').textContent = result.secret;
        show(setup,'Owner/Staff Security & Profile Setup',
            'Complete setup for '+result.uid+' within '+Math.ceil(left / 60000)+' minutes. Setup locks after verification.');
        try {
            TCM2FAQR.render(canvas,result.otpauthUri);
        } catch {
            message('QR unavailable. Use the Secret Backup Key to add this account manually.',true);
        }
        expiry = setTimeout(() => login('Setup expired. Sign in again for a new key.'),left);
    }

    async function finish(result) {
        if (!result?.success || result.role !== 'Admin' || typeof result.uid !== 'string' ||
            typeof result.token !== 'string' || !result.token || typeof result.isOwner !== 'boolean')
            throw Error('The backend did not return a valid administrator session.');
        const {emergencyKey,...session} = result;
        clear();
        if (session.isOwner && emergencyKey) {
            pendingSession = session;
            byId('as-cold-key').textContent = emergencyKey;
            show(emergency,'Master Emergency Recovery Key','Owner setup verified. Save your one-time key before continuing.');
            return;
        }
        adminAuthState.token = session.token;
        await resumeAdminSession(session);
    }
    async function submit(path, payload, done) {
        if (flight || adminAuthState.ready) return;
        const current = flight = new AbortController();
        const timer = setTimeout(() => current.abort(),30000);
        const buttons = dialog.querySelectorAll('button:not([data-as-back])');
        for (const button of buttons) button.disabled = true;
        message('Checking your request…');
        try {
            // Public enrollment and recovery endpoints deliberately bypass the bearer/approval bridge.
            const response = await _rawAdminFetch(BACKEND_URL+'/api/admin/'+path,{
                method:'POST',redirect:'error',cache:'no-store',credentials:'omit',signal:current.signal,
                headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(payload)
            });
            const result = await readAdminAuthJson(response);
            if (flight !== current) return;
            if (!response.ok || result.success !== true) throw Error(result.message || 'Verification failed. Try again.');
            await done(result);
        } catch (error) {
            if (flight === current && path === 'setup/complete') {
                sentTo = null;
                byId('as-otp').value = '';
                message(error.message+' Request fresh codes before retrying.',true);
            } else if (flight === current && path === 'forgot/reset') {
                show(request,'Forgot Admin Password?','Verification failed. Request a new email OTP and use fresh verification details.');
                reset.reset();
                switchFactor();
                challengeId = null;
            } else if (flight === current) message(current.signal.aborted ? 'Request timed out. Check your sign-in before retrying.' : error.message,true);
        } finally {
            clearTimeout(timer);
            if (flight === current) {
                flight = null;
                for (const button of buttons) button.disabled = false;
            }
        }
    }
    dialog.oncancel = event => event.preventDefault();
    for (const button of dialog.querySelectorAll('[data-as-back]')) button.onclick = () => login('Sign in to continue.');
    byId('as-copy').onclick = async () => {
        const token = enrollmentToken;
        try {
            await navigator.clipboard.writeText(byId('as-secret').textContent);
            if (token === enrollmentToken) message('Backup key copied. Store it offline and clear your clipboard.');
        } catch {
            if (token === enrollmentToken) message('Select the backup key and copy it manually.',true);
        }
    };
    gmail.oninput = () => { sentTo = null; byId('as-otp').value = ''; };
    byId('as-verify').onclick = () => {
        if (!enrollmentToken || !gmail.reportValidity()) return;
        const address = gmail.value.trim().toLowerCase();
        void submit('setup/send-otp',{enrollmentToken,gmail:address},result => {
            if (gmail.value.trim().toLowerCase() !== address) return message('Send a new OTP for the updated address.',true);
            sentTo = address;
            message(result.message || 'Check your recovery Gmail for the 6-digit OTP.');
            byId('as-otp').focus();
        });
    };
    setup.onsubmit = event => {
        event.preventDefault();
        if (!enrollmentToken || sentTo !== gmail.value.trim().toLowerCase()) return message('Send a verification OTP to your recovery Gmail first.',true);
        const payload = {enrollmentToken,gmail:sentTo,phone:phone.value.trim(),otp:byId('as-otp').value,code:byId('as-code').value};
        byId('as-code').value = '';
        void submit('setup/complete',payload,finish);
    };
    emergency.onsubmit = event => {
        event.preventDefault();
        if (pendingSession && byId('as-confirm').checked) void finish(pendingSession);
    };
    byId('as-forgot').onclick = () => {
        if (adminAuthState.signingIn || adminAuthState.verifying) return;
        const identifier = byId('tcm-inline-admin-auth-uid').value.trim();
        clear();
        byId('as-identifier').value = identifier;
        show(request,'Forgot Admin Password?','Request an OTP for the recovery Gmail bound to this terminal account.');
    };
    request.onsubmit = event => {
        event.preventDefault();
        void submit('forgot/send-otp',{identifier:byId('as-identifier').value.trim()},result => {
            if (!result.challengeId) throw Error('Unable to start recovery. Try again later.');
            challengeId = result.challengeId;
            request.reset();
            show(reset,'Reset admin password','If this account is eligible, an OTP will be sent to its recovery Gmail.');
        });
    };
    byId('as-use-key').onchange = switchFactor;
    reset.onsubmit = event => {
        event.preventDefault();
        const newPassword = byId('as-new').value;
        if (!challengeId || newPassword !== byId('as-repeat').value) return message('Enter the same new password twice.',true);
        const payload = {challengeId,otp:byId('as-reset-otp').value,newPassword,
            ...(code.disabled ? {emergencyKey:key.value.trim()} : {code:code.value})};
        code.value = key.value = byId('as-new').value = byId('as-repeat').value = '';
        void submit('forgot/reset',payload,result => {
            adminAuthState.token = null;
            login(result.needsRebind ? 'Password changed and sessions revoked. Sign in without a code to reconnect Google Authenticator.' :
                'Password changed and sessions revoked. Sign in with a fresh authenticator code.');
        });
    };
    window.addEventListener('pagehide',() => {
        if (dialog.open) login('Sign in to continue.');
    });

    // Every unmapped page, including new pages, defaults to Owner. The server independently
    // enforces each endpoint. A preview never starts the protected module's readers.
    const routes = Object.freeze({
        minting:'nft_mint', mainnet:'nft', import:'nft', reservations:'nft', settlements:'nft', testnet:'nft',
        support:'support', deposits:'finance', withdrawals:'finance', tracking:'finance', rejected:'finance',
        members:'users', lifecycle:'users', account:'users', kyc:'users', p2p:'p2p',
        salary:'rewards', referrals:'rewards', audit:'audit', reconciliation:'audit'
    });
    function allows(page, actor = adminAuthState) {
        return actor.isOwner === true || (Object.hasOwn(routes,page) &&
            Array.isArray(actor.permissions) && actor.permissions.includes(routes[page]));
    }
    const toolTip = 'Owner Permission Required';
    const controls = 'input,button,select,textarea,a,summary,[role=button],[contenteditable]';
    const preview = byId('as-preview');
    function disable(node) {
        if ('disabled' in node && !node.disabled) node.disabled = true;
        if (node.title !== toolTip) node.title = toolTip;
        node.setAttribute('aria-disabled','true');
        if (node.tabIndex !== -1) node.tabIndex = -1;
        if (node.isContentEditable) node.contentEditable = 'false';
    }
    const observer = new MutationObserver(records => {
        for (const record of records) {
            if (record.type === 'attributes' && record.target.matches(controls)) disable(record.target);
            for (const child of record.addedNodes) {
                if (child.nodeType !== 1) continue;
                if (child.matches(controls)) disable(child);
                child.querySelectorAll(controls).forEach(disable);
            }
        }
    });
    function lock(root) {
        if (root.classList.contains('as-readonly')) return;
        root.classList.add('as-readonly');
        root.title = toolTip;
        root.querySelectorAll(controls).forEach(disable);
        for (const type of ['click','submit','keydown','drop']) root.addEventListener(type,event => {
            if (type === 'keydown' && event.key === 'Tab') return;
            event.preventDefault();
            event.stopImmediatePropagation();
        },true);
        observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','title']});
    }
    const outlines = {
        salary:['Salary settlement','Member activity','Current progress','Eligible members','Direct withdrawals'],
        referrals:['Referral management','Referral rates','Reward contracts','Shadow simulations'],
        kyc:['Identity verification','Withdrawal eligibility','Save KYC policy'],
        reconciliation:['Balance reconciliation','Run Full Balance Scan'],
        jobs:['Pipeline health','Background tasks','Execution receipts','Refresh'],
        p2p:['P2P policy','Transfer limits','Fee settings']
    };
    function apply(session) {
        adminAuthState.isOwner = session.isOwner === true;
        adminAuthState.permissions = Array.isArray(session.permissions) ? [...session.permissions] : [];
        for (const link of document.querySelectorAll('[data-console-route]')) {
            const page = link.dataset.consoleRoute;
            if (allows(page) || link.querySelector('.as-locked')) continue;
            const badge = document.createElement('span');
            badge.className = 'as-locked';
            badge.textContent = '🔒 LOCKED · PREVIEW ONLY';
            link.title = toolTip;
            link.append(badge);
            const section = byId('section-'+page);
            if (Object.hasOwn(outlines,page)) {
                const [title,...labels] = outlines[page];
                const panel = document.createElement('div');
                panel.className = 'o-card o-work';
                const heading = document.createElement('h3');
                heading.textContent = title;
                const row = document.createElement('div');
                row.className = 'o-links';
                for (const label of labels) {
                    const control = document.createElement('button');
                    control.className = 'o-btn';
                    control.type = 'button';
                    control.textContent = label;
                    row.append(control);
                }
                panel.append(heading,row);
                section.prepend(panel);
            }
            lock(section);
        }
        if (!allows('support')) {
            disable(byId('adminAiToggleBtn'));
            byId('adminAiToggleBtn').dataset.asDisabled = '';
            disable(byId('as-ask-tracking'));
            disable(byId('as-ask-order'));
        }
        if (!adminAuthState.isOwner) {
            byId('oPartnerVault').hidden = byId('oDeletionQueue').hidden = true;
            for (const panel of document.querySelectorAll('[data-as-owner-policy]')) lock(panel);
            byId('as-portal-heading').textContent = 'Staff portal';
        } else {
            portal(session.portalLocked === true);
        }
        alertOwner(session);
    }
    function previewOnly(page) {
        preview.hidden = allows(page);
        if (!preview.hidden) preview.querySelector('span').textContent =
            consolePages[page][0]+' · Owner Permission Required. Live records and actions are unavailable.';
        return !preview.hidden;
    }
    const alert = byId('as-alert');
    function alertOwner(data) {
        if (adminAuthState.isOwner && typeof data.alert === 'boolean') alert.hidden = !data.alert;
    }
    alert.onclick = () => {
        if (!adminAuthState.ready || !adminAuthState.isOwner) return;
        if (consoleCurrentPage === 'account') void logs();
        else switchTab('account');
        byId('as-log-title').focus();
    };

    // The Owner-only controls share the Access Control route and its existing page lifetime.
    const staff = byId('as-staff');
    const mintPanel=byId('as-mint'),general=byId('as-modules'),contract=byId('as-contract');
    let contracts=[],logUid='';
    contract.onchange=()=>{byId('as-wallet').value=contracts.find(c=>c.contract===contract.value)?.minter||'';};
    const editor = byId('as-editor');
    const directory = byId('as-directory');
    const rows = byId('as-log-rows');
    const lockButton = byId('as-lock');
    const suspended = byId('as-staff-suspended');
    const permissions = [...editor.querySelectorAll('input[name=permission]')];
    const fields = ['uid','name','gmail','phone','level','password'];
    const input = key => byId('as-staff-'+key);
    const directoryStatus = byId('as-staff-status');
    const logStatus = byId('as-log-status');
    const editorStatus = byId('as-editor-status');
    let locked = false, saving = false, listVersion = 0, logsVersion = 0, expectedVersion = null;
    const current = epoch => consoleViewCurrent(epoch) && consoleCurrentPage === 'account' && adminAuthState.isOwner;
    function portal(value) {
        locked = value;
        byId('as-create').disabled = byId('as-create-mint').disabled = value;
        lockButton.textContent = value ? 'Unlock staff portal' : 'Revoke All Staff & Lock Portal';
        byId('as-portal-heading').textContent = value ? 'Staff portal locked' : 'Staff portal open';
        byId('as-portal-note').textContent = value ?
            'Unlocking keeps staff suspended. Review each profile before restoring access.' :
            'Locking immediately suspends all staff and revokes their sessions. Owner access stays active.';
        suspended.disabled = value;
        if (value) suspended.checked = true;
    }
    function closeEditor() {
        expectedVersion = null;
        editor.hidden = true;
        editor.reset();
        for (const key of fields) input(key).value = '';
        byId('as-editor-title').textContent = '';
        notice(editorStatus,'');
    }
    function edit(person,mint=!!person?.mintAccess) {
        if (saving || !current(consolePageEpoch)) return;
        closeEditor();
        if (person && !person.version) return notice(directoryStatus,'Refresh before editing this staff profile.',true);
        expectedVersion = person?.version || null;
        byId('as-editor-title').textContent = person ? 'Edit '+person.uid : 'New staff profile';
        for (const key of fields) if (key !== 'password') input(key).value = person?.[key] || '';
        input('uid').readOnly = !!person;
        input('uid').placeholder=mint?'MINT_01':'SUPPORT_01';
        input('gmail').readOnly = person?.enrolled === true;
        input('password').required = !person;
        input('password').placeholder = person ? 'Leave blank to keep password' : '12 to 128 characters';
        for (const check of permissions) check.checked = person?.permissions?.includes(check.value) === true;
        mintPanel.hidden=mintPanel.disabled=!mint;
        general.hidden=general.disabled=mint;
        if(mint){
            if(!contracts.length)return notice(directoryStatus,'Refresh staff to load the available collections.',true);
            const m=person?.mintAccess;
            byId('as-editor-title').textContent=person?'Manage '+person.uid:'Create Minting Sub-Admin';
            input('level').value=person?.level||'Minting Sub-Admin';
            contract.replaceChildren(...contracts.map(c=>new Option(c.label+' · '+c.contract.slice(-6),c.contract)));
            if(m)contract.value=m.contract;
            contract.onchange();
            if(m)byId('as-wallet').value=m.wallet;
            byId('as-tag').value=m?.tag||'';
            byId('as-publish').checked=person?.permissions?.includes('nft_publish')===true;
            byId('as-pin').checked=m?.autoPin===true;
        }
        suspended.checked = locked || !!person?.suspended;
        editor.hidden = false;
        byId('as-editor-title').focus();
    }
    async function api(suffix, payload) {
        const path = '/api/admin/staff'+suffix;
        const response = payload === undefined ? await consoleReadFetch(path,{cache:'no-store'}) :
            await adminApiFetch(path,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
        const data = await readAdminAuthJson(response);
        if (!response.ok || data.success !== true) throw Error(data.message || 'Request failed. Refresh before retrying.');
        return data;
    }
    function profile(person) {
        const line = document.createElement('article');
        line.className = 'as-row as-person';
        const info = document.createElement('div');
        const name = document.createElement('strong');
        name.textContent = person.name?person.name+' · '+person.uid:person.uid;
        const state = document.createElement('small');
        state.textContent = [person.level,person.suspended ? 'Suspended' : person.enrolled ? 'Active' : 'Setup pending',
            person.permissions.length+' permissions'].join(' · ');
        info.append(name,state);
        const editButton = document.createElement('button');
        editButton.type = 'button';
        editButton.textContent = 'Edit permissions';
        editButton.setAttribute('aria-label','Edit '+person.uid);
        editButton.onclick = () => edit(person);
        line.append(info);
        if(!person.mintAccess)line.append(editButton);
        else{
            const m=person.mintAccess;
            state.textContent=[person.revoked?'Revoked':person.suspended?'Paused':person.enrolled?'Active':'Setup pending',
                m.tag, 'Minting', 'Publishing '+(person.permissions.includes('nft_publish')?'ON':'OFF'),
                'Auto-Pinning '+(m.autoPin?'ON':'OFF')].join(' · ');
            const actions=document.createElement('div');actions.className='as-row';
            const button=(text,run)=>{
                const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=run;actions.append(b);
            };
            const change=action=>save('/operator',{uid:person.uid,expectedVersion:person.version,action},'Access updated for '+person.uid+'.');
            if(!person.revoked){
                editButton.textContent='Manage access';actions.append(editButton);
                if(!locked)button(person.suspended?'Resume Operator':'Pause Operator',()=>change(person.suspended?'resume':'pause'));
                button('Revoke Access',()=>change('revoke'));
            }
            button('View Activity',()=>{logUid=person.uid;void logs();byId('as-log-title').focus();});
            line.append(actions);
        }
        return line;
    }
    async function list(receipt = '') {
        const epoch = consolePageEpoch, version = ++listVersion;
        if (!current(epoch)) return;
        byId('as-refresh').disabled = true;
        notice(directoryStatus,'Loading staff profiles…');
        try {
            const data = await api('');
            if (!current(epoch) || version !== listVersion) return;
            contracts=data.mintContracts||[];
            portal(data.portalLocked === true);
            directory.replaceChildren(...data.staff.map(profile));
            notice(directoryStatus,receipt || (data.staff.length ? 'Choose Edit permissions to change or suspend an account.' : 'No staff profiles yet.'));
        } catch (error) {
            if (!current(epoch) || version !== listVersion) return;
            directory.replaceChildren();
            notice(directoryStatus,receipt+' Staff list unavailable. Refresh to retry.',true);
        } finally {
            if (version === listVersion) byId('as-refresh').disabled = false;
        }
    }
    const previousLogPage=byId('as-prev-logs'),nextLogPage=byId('as-next-logs');
    const logCursors=[''];
    let logPage=0;
    previousLogPage.onclick=()=>void logs(logPage-1);
    nextLogPage.onclick=()=>void logs(logPage+1);
    async function logs(index=0) {
        if(index<0 || index && !logCursors[index])return;
        const epoch = consolePageEpoch, version = ++logsVersion;
        if (!current(epoch)) return;
        previousLogPage.disabled=nextLogPage.disabled=byId('as-refresh-logs').disabled=true;
        notice(logStatus,'Checking recent staff activity…');
        try {
            byId('as-all-logs').hidden=!logUid;
            byId('as-log-title').textContent=logUid?'Activity · '+logUid:'Staff Activity Logs';
            const params=new URLSearchParams();
            if(logUid)params.set('uid',logUid);
            if(index)params.set('after',logCursors[index]);
            const result=await api('/logs'+(params.toString()?'?'+params:''));
            if (!current(epoch) || version !== logsVersion) return;
            // An older activity page must never clear the current session alert.
            if(result.alert) alertOwner(result);
            logPage=index;
            logCursors.length=index+1;
            if(result.nextCursor) logCursors.push(result.nextCursor);
            previousLogPage.disabled=index===0;
            nextLogPage.disabled=!result.nextCursor;
            rows.replaceChildren(...result.logs.map(entry => {
                const row = document.createElement('tr');
                if (entry.alert === true) row.className = 'as-alert-row';
                for (const text of [window.tcmFormatIST(entry.at),entry.uid,entry.event,[entry.path,entry.target,...(entry.mint||[])].filter(Boolean).join(' · ')]) {
                    const cell = document.createElement('td');
                    cell.textContent = text || '—';
                    row.append(cell);
                }
                return row;
            }));
            notice(logStatus,result.alert ? 'Security Alert · Repeated unauthorized access attempts detected.' :
                result.logs.length ? 'Page '+(index+1)+' · Sign-ins, actions and denied requests.' : 'No recent activity.',result.alert === true);
        } catch {
            if (!current(epoch) || version !== logsVersion) return;
            rows.replaceChildren();
            notice(logStatus,'Activity unavailable. Refresh logs to retry.',true);
        } finally {
            if (version === logsVersion) byId('as-refresh-logs').disabled = false;
        }
    }
    async function save(suffix, payload, receipt) {
        const epoch = consolePageEpoch;
        if (saving || !current(epoch)) return;
        saving = true;
        const destination = suffix ? directoryStatus : editorStatus;
        staff.inert = true;
        ++listVersion;
        notice(destination,'Waiting for confirmation…');
        try {
            await api(suffix,payload);
            if (!current(epoch)) return;
            if (suffix === '/lock') portal(payload.locked);
            closeEditor();
            void list(receipt);
            void logs();
        } catch (error) {
            if (current(epoch)) notice(destination,error.message || 'Change unconfirmed. Refresh before retrying.',true);
        } finally {
            saving = false;
            staff.inert = false;
            if (current(epoch)) byId('as-refresh').disabled = false;
        }
    }
    byId('as-refresh').onclick = () => void list();
    byId('as-refresh-logs').onclick = () => void logs();
    byId('as-create').onclick = () => edit(null);
    byId('as-create-mint').onclick=()=>edit(null,true);
    byId('as-all-logs').onclick=()=>{logUid='';void logs();};
    byId('as-cancel').onclick = closeEditor;
    editor.onsubmit = event => {
        event.preventDefault();
        const payload = {expectedVersion,permissions:permissions.filter(check => check.checked).map(check => check.value),suspended:suspended.checked};
        for (const field of fields) {
            const value = input(field).value;
            if (field !== 'password') payload[field] = value.trim();
            else if (value) payload.password = value;
        }
        if(!mintPanel.hidden){
            payload.permissions=['nft_mint'];
            if(byId('as-publish').checked)payload.permissions.push('nft_publish');
            payload.mintAccess={contract:contract.value,tag:byId('as-tag').value.trim().toUpperCase(),
                wallet:byId('as-wallet').value.trim(),autoPin:byId('as-pin').checked};
        }
        payload.gmail = payload.gmail.toLowerCase();
        input('password').value = '';
        void save('',payload,'Profile saved for '+payload.uid+'.');
    };
    lockButton.onclick = () => {
        const question = locked ? 'Unlock the portal? Suspended accounts will stay suspended.' :
            'Suspend every staff account and revoke all staff sessions now? Your Owner session stays active.';
        if (!confirm(question)) return;
        void save('/lock',{locked:!locked},locked ? 'Staff portal unlocked. Review suspensions individually.' : 'All staff suspended. Portal locked.');
    };
    function open() {
        if (!current(consolePageEpoch)) return;
        staff.hidden = false;
        void list();
        void logs();
    }
    function leave() {
        ++listVersion;
        ++logsVersion;
        logUid='';contracts=[];logPage=0;logCursors.length=1;
        previousLogPage.disabled=nextLogPage.disabled=true;
        staff.hidden = true;
        closeEditor();
        rows.replaceChildren();
        directory.replaceChildren();
        notice(logStatus,'');
        notice(directoryStatus,'');
    }
    document.addEventListener('tcm:admin-page-leave',event => {
        if (event.detail.page === 'account') leave();
    });
    document.addEventListener('tcm:admin-session-reset', () => {
        alert.hidden = true;
        leave();
    });
    return Object.freeze({login,setupScreen,finish,allows,apply,previewOnly,alertOwner,open});
})();

