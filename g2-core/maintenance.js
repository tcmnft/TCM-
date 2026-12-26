// Member maintenance and reviews share the existing policy snapshot.
(() => {
    'use strict';
    const $=id=>document.getElementById(id);
    const signal=$('statusDot'), popover=$('servicePopover'), dialog=$('platformPause');
    const guest=dialog?.hasAttribute('data-guest');
    if(!dialog || (!guest&&!signal))return;
    const publicRoute='https://tcm-bakend.onrender.com/api/auth/maintenance';
    const guestOptions={cache:'no-store',credentials:'omit',redirect:'error'};
    let videoRequest,leaving=false;
    const video=$('pauseVideo'),sound=$('pauseSound'),note=$('pauseReview');
    let state=null,quota=null,mediaId=null,objectUrl=null,generation=0,slowTimer;
    function clearVideo(){
        generation++;
        clearTimeout(slowTimer);
        videoRequest?.abort();videoRequest=null;
        video.pause();video.muted=true;
        video.removeAttribute('src');video.load();
        if(objectUrl)URL.revokeObjectURL(objectUrl);
        objectUrl=mediaId=null;
        dialog.classList.remove('has-video');sound.hidden=true;
    }
    function showSound(){
        if(!state?.sound)video.muted=true;
        sound.hidden=!state?.sound || !dialog.classList.contains('has-video');
        sound.textContent=video.muted?'🔇':'🔊';
        sound.setAttribute('aria-label',video.muted?'Turn sound on':'Mute sound');
    }
    async function play(id){
        if(id && id===mediaId)return showSound();
        clearVideo();
        if(!id || !/^[a-f0-9]{40}$/.test(id))return;
        mediaId=id;
        const current=generation;
        slowTimer=setTimeout(()=>{if(current===generation)clearVideo();},8000);
        try{
            let blob;
            if(guest){
                videoRequest=new AbortController();
                const response=await fetch(publicRoute+'/video/'+id,{...guestOptions,signal:videoRequest.signal});
                if(!response.ok)throw Error();
                blob=await response.blob();
            }else blob=await window.TCMedia.blob('/api/media/maintenance/'+id);
            if(generation!==current || !dialog.open)return;
            objectUrl=URL.createObjectURL(blob);
            video.src=objectUrl;
            video.muted=true;
            await video.play();
            if(generation!==current)return;
            clearTimeout(slowTimer);
            dialog.classList.add('has-video');showSound();
        }catch{if(generation===current)clearVideo();}
    }
    sound.onclick=()=>{video.muted=!video.muted;showSound();};
    video.onerror=()=>{if(video.getAttribute('src'))clearVideo();};
    const full=()=>!quota||quota.used>=quota.quota;
    function updateQuota(next){
        if(!next || quota && (next.version<quota.version || next.seq<quota.seq))return;
        quota=next;
        document.querySelectorAll('.platform-review').forEach(box=>{box.hidden=full()&&!box.dataset.sent;});
    }
    function thankReviewer(){
        // A native dialog lives in the top layer, above ordinary page toasts.
        $('reviewThankYou')?.remove();
        const toast=document.createElement('div');
        toast.id='reviewThankYou';
        toast.setAttribute('role','status');
        toast.textContent='Thank you! We received your feedback.';
        (dialog.open?dialog:document.body).append(toast);
        setTimeout(()=>toast.remove(),3200);
    }
    function review(container,source,reference){
        if(!container||!reference)return;
        const form=document.createElement('form'),comment=source==='ANNOUNCEMENT_BOX';
        form.className='platform-review';
        form.hidden=full();
        const action=document.createElement('button'),area=document.createElement('textarea');
        const row=document.createElement('div'),send=document.createElement('button'),notice=document.createElement('small');
        action.type='button';action.textContent=comment?'Add Note / Comment':'Share Your Feedback / Review';
        action.setAttribute('aria-expanded','false');
        area.placeholder='Write a short note…';area.setAttribute('aria-label','Your feedback');area.rows=2;
        area.maxLength=200;area.required=true;
        send.type='submit';send.textContent='Send';
        notice.setAttribute('role','status');
        row.hidden=true;row.append(area,send);form.append(action,row,notice);
        action.onclick=()=>{row.hidden=!row.hidden;action.setAttribute('aria-expanded',String(!row.hidden));if(!row.hidden)area.focus();};
        form.onsubmit=async e=>{
            e.preventDefault();
            if(send.disabled||!area.value.trim()||full())return;
            send.disabled=true;notice.textContent='Sending…';
            try{
                const r=await window.dashboardRequest('/platform-feedback','POST',{source,reference,message:area.value.trim()});
                if(!r.success){
                    notice.textContent=r.message||'Please try again.';
                    if(r.status===409)void refresh();
                    return;
                }
                form.dataset.sent='true';action.hidden=row.hidden=true;
                notice.textContent='Thank you for your note.';
                form.hidden=false;updateQuota(r.quota);thankReviewer();
            }catch{notice.textContent='Please try again.';}
            finally{send.disabled=false;}
        };
        container.append(form);
    }
    function paintSignal(){
        const featurePause=state.features?.privateChat===false||state.features?.pendingCalls===false;
        const level=state.full?'maintenance':!state.deposits||!state.withdrawals||featurePause||!state.p2p?'paused':'online';
        const label=state.full?'Maintenance':!state.deposits&&!state.withdrawals?'Deposits and withdrawals paused':
            !state.deposits?'Deposits paused':!state.withdrawals?'Withdrawals paused':
            featurePause||state.chatPaused||state.salaryPaused||!state.p2p||!state.nft?'Some services are paused':'All services available';
        signal.dataset.level=level;
        signal.setAttribute('aria-label',label);
        popover.textContent=label+(state.note&&!/^We['’]ll be back soon\.$/.test(state.note)?' · '+state.note:'');
    }
    // A modal <dialog> makes the rest of the document inert. Bring only the
    // existing cancellation form and its feedback into that top layer.
    const restoreNodes=new Map();
    let cancelAction,deadlineTimer,sessionTimer;
    function cancellationAccess(full){
        clearTimeout(deadlineTimer);
        const user=window.RAM_STATE?.user,session=window.dashboardSession;
        const deadline=user?.Delete_At;
        const pending=full && session?.verified && !session.closed && !session.blocked &&
            user?.Status==='Pending_Deletion' && Number.isFinite(deadline) && deadline>Date.now();
        if(!pending){
            if(cancelAction){
                if(full && user?.Status==='Active'){
                    $('pauseNotice').textContent='Deletion cancelled. Account restored.';
                }else if(full && user?.Status==='Pending_Deletion' && deadline<=Date.now()){
                    $('pauseNotice').textContent='The cancellation window has ended.';
                    window.closeModal('cancelDeleteModal');
                    window.deletionCancelOTP=null;
                }
                cancelAction.remove();
                cancelAction=null;
                for(const [node,marker] of restoreNodes)marker.replaceWith(node);
                restoreNodes.clear();
            }
            return false;
        }
        if(!cancelAction){
            cancelAction=document.createElement('button');
            cancelAction.id='pauseCancelDeletion';
            cancelAction.type='button';
            cancelAction.textContent='Cancel account deletion';
            cancelAction.onclick=()=>window.openModal('cancelDeleteModal');
            $('pauseCheck').before(cancelAction);
            for(const node of [$('cancelDeleteModal'),$('toast')]){
                if(!node)continue;
                const marker=document.createComment('maintenance');
                node.before(marker);
                restoreNodes.set(node,marker);
                dialog.append(node);
            }
        }
        deadlineTimer=setTimeout(closureChanged,Math.min(86400000,Math.max(1,deadline-Date.now())));
        return true;
    }
    function closureChanged(){
        if(state?.full)apply(state);
    }
    function signOut(){
        if(!leaving){leaving=true;window.logout();}
    }
    function apply(next) {
        if(!next || state&&(next.version<state.version || next.economyVersion<state.economyVersion))return;
        const previous=state;
        state=next;
        if(!guest){
            const pending=cancellationAccess(next.full);
            // Never sign out between an admitted closure request and its bounded response.
            if(next.full && next.fullAction==='FORCE_LOGOUT' && !pending && !window.deletionVerification?.scheduling){
                // A socket event can precede the first authenticated dashboard snapshot.
                // Keep the pause locked during that single request, then fail closed.
                if(window.dashboardSession?.verified || window.dashboardSession?.closed)return signOut();
                if(!sessionTimer)sessionTimer=setTimeout(signOut,25000);
            }else{
                clearTimeout(sessionTimer);
                sessionTimer=null;
            }
            paintSignal();updateQuota(next);
        }
        if(next.full){
            $('pauseTitle').textContent=next.title;
            $('pauseNote').textContent=next.note;
            $('pauseReturn').textContent=next.returnAt?'Expected back '+new Date(next.returnAt).toLocaleString('en-IN',{
                day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kolkata'})+' IST':'';
            if(!guest && previous?.reference!==next.reference){
                note.replaceChildren();review(note,'MAINTENANCE_MODAL',next.reference);
                $('pauseNotice').textContent='';
            }
            if(!dialog.open){
                if(dialog.showModal)dialog.showModal();
                else dialog.setAttribute('open','');
                document.documentElement.classList.add('platform-locked');
            }
            if(!document.hidden)void play(next.videoId);
        }else if(dialog.open){
            clearVideo();note.replaceChildren();
            if(dialog.close)dialog.close();else dialog.removeAttribute('open');
            document.documentElement.classList.remove('platform-locked');
            $('pauseNotice').textContent='';
        }
        if(!previous||previous.version!==next.version||previous.economyVersion!==next.economyVersion)
            window.dispatchEvent(new CustomEvent('tcm-maintenance',{detail:next}));
    }
    async function refresh(event){
        if(document.hidden || !guest && (!window.dashboardSession?.verified || window.dashboardSession.closed))return;
        const retry=$('pauseCheck');
        if(retry.disabled)return;
        retry.disabled=true;
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
        let ok=false;
        try{
            if(guest){
                const response=await fetch(publicRoute,{...guestOptions,signal:controller.signal});
                if(!response.ok)return;
                const result=await response.json();
                if(!result.success || typeof result.maintenance?.full!=='boolean')return;
                apply(result.maintenance);
                ok=true;
            }else{
                window.economyDisplay.expire();
                ok=!!(await window.economyDisplay.refresh());
            }
        }catch{ /* Preserve the current screen on network errors. */ }
        finally{
            clearTimeout(timer);
            retry.disabled=false;
            if(state?.full && (event?.type==='click'||!ok))
                $('pauseNotice').textContent=ok?'We are still working on it.':'Check your connection and try again.';
        }
    }
    dialog.addEventListener('cancel',event=>event.preventDefault());
    dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.preventDefault();event.stopPropagation();});
    $('pauseCheck').onclick=refresh;
    window.addEventListener('pagehide',clearVideo);
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden){if(state?.full)clearVideo();return;}
        if(guest||state?.full)void refresh();
        else if(window.dashboardSession?.verified)void window.economyDisplay?.refresh();
    });
    if(guest){
        // Reuse the member presentation without loading a member session or allowing reviews.
        window.TCMMaintenance={apply,refresh};
        window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
        void refresh();
        return;
    }
    signal.onclick=e=>{
        e.stopPropagation();
        popover.hidden=!popover.hidden;signal.setAttribute('aria-expanded',String(!popover.hidden));
        if(!popover.hidden){
            const box=signal.getBoundingClientRect();
            popover.style.left=Math.max(8,Math.min(window.innerWidth-popover.offsetWidth-8,box.left-6))+'px';
            popover.style.top=Math.max(8,Math.min(window.innerHeight-popover.offsetHeight-8,box.bottom+9))+'px';
        }
    };
    const hide=()=>{popover.hidden=true;signal.setAttribute('aria-expanded','false');};
    document.addEventListener('click',hide);
    document.addEventListener('scroll',hide,true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')hide();});
    window.addEventListener('tcm:dashboard-ready',closureChanged);
    window.TCMMaintenance={apply,refresh,review,closureChanged,chatPaused:()=>!!state?.chatPaused,salaryPaused:()=>!!state?.salaryPaused};
    window.socket?.on('platform_maintenance',m=>{
        window.economyDisplay?.expire();
        apply(m);
        if(!m.full&&!document.hidden)void window.economyDisplay?.refresh();
    });
    window.socket?.on('feedback_quota',updateQuota);
    window.socket?.on('connect',()=>{if(state)void refresh();});
    apply(window.economyDisplay?.maintenance?.());
})();
