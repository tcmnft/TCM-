/* TCM Aria. Local guides and explicitly requested account data only.
   The ticket transport stays dormant until the user chooses human help. */
(() => {
 'use strict';
 const {node,button,file,bubble,closeImages,compareMessages}=window.TCMSupportKit;
 const by=id=>document.getElementById(id);
 const modal=by('userSupportModal'), box=by('userSupportMessages'), input=by('userSupportInput');
 const guide=by('ariaGuide'),chat=by('ariaChat'),article=by('ariaArticle');
 const languages=window.TCMSupportLanguages, closeButton=by('ariaClose');
 let language=languages[0],words=language.words,topic=null,expanded=false,moreLanguages=false;
 let guidance=null,loading=false,policyRequest=null;
 const active=()=>window.supportChatOpen&&same(ctx,context());
 const text=(tag,value,cls='')=>node(tag,{class:cls},value);
 const paths={
    deposit:'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M12 3v13m-5-5 5 5 5-5',
    withdrawal:'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4M12 16V3M7 8l5-5 5 5',
    p2p:'M3 7h17l-4-4m5 14H4l4 4M3 7l4 4m14 6-4-4',
    nft:'M12 2 2.8 7v10l9.2 5 9.2-5V7L12 2Zm0 20V12L3 7m9 5 9-5M7 4.7l9.2 5v5',
    staking:'M4 7c0-5 16-5 16 0s-16 5-16 0Zm0 0v10c0 5 16 5 16 0V7M4 12c0 5 16 5 16 0',
    earn:'M3 8l9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5',
    salary:'M3 9h18v11H3zM8 9V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v4M3 12q9 5 18 0m-9 1v3',
    referral:'M3 21v-2c0-6 12-6 12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm6 0v6m-3-3h6',
    kyc:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5l-8-3Zm-4 9 3 3 5-6',
    login:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    tracking:'M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0Zm-2 5 6 6'
 };
 function icon(k){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',paths[k]);svg.append(path);
    return svg;
 }
 function languageMenu(){
    const group=by('ariaLanguages');
    group.replaceChildren();
    languages.forEach((lang,i)=>{
        if(i>=3&&!moreLanguages&&language!==lang)return;
        const b=button(lang.name,()=>{
            language=lang;words=lang.words;renderGuide();
            group.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
        },'aria-lang');
        b.lang=lang.code;b.setAttribute('aria-pressed',String(language===lang));group.append(b);
    });
    const more=button((moreLanguages?'− ':'+ ')+(moreLanguages?words.less:words.more),()=>{
        moreLanguages=!moreLanguages;languageMenu();group.lastElementChild.focus({preventScroll:true});
    },'aria-lang');
    more.setAttribute('aria-expanded',String(moreLanguages));group.append(more);
 }
 function home(){
    const grid=by('ariaTopics');
    grid.replaceChildren();
    for(const k of Object.keys(paths).slice(0,expanded?undefined:9)){
        const b=button('',()=>showTopic(k),'aria-topic');
        b.dataset.topic=k;
        b.append(icon(k),text('span',words[k]),node('span',{'aria-hidden':'true'},'›'));
        grid.append(b);
    }
    by('ariaMore').textContent=expanded?'− '+words.less:'+ '+words.moreTopics;
    by('ariaMore').setAttribute('aria-expanded',String(expanded));
 }
 function showTopic(k){
    topic=k;renderGuide();guide.scrollTop=0;
    (topic?by('ariaBack'):by('ariaTopics').firstElementChild).focus({preventScroll:true});
 }
 function renderGuide(){
    modal.lang=language.code;
    modal.querySelectorAll('[data-word]').forEach(el=>el.textContent=words[el.dataset.word]);
    closeButton.setAttribute('aria-label',words.close);
    input.placeholder=words.message;
    drawerTitle.textContent=words.tickets;drawerClose.textContent='← '+words.toChat;
    newButton.textContent='+ '+words.newTicket;ticketMore.textContent=words.older;
    ticketBar.querySelector('h4').textContent=words.history;menu.setAttribute('aria-label',words.tickets);
    by('ariaReference').placeholder=words.reference;
    languageMenu();
    const p=guidance?.policy,banner=by('ariaBanner');
    const states=[];
    if(p){
        if(p.maintenanceMode)states.push(words.maintenance+' · '+p.maintenanceMessage);
        const disabled=Object.entries({depositsEnabled:'deposit',withdrawalsEnabled:'withdrawal',autoPayoutEnabled:'auto',
            p2pEnabled:'p2p',stakingEnabled:'staking',nftTradingEnabled:'nft'}).filter(([k])=>p[k]===false).map(([,k])=>words[k]);
        if(guidance.referral?.mode==='OFF')disabled.push(words.referral);
        if(disabled.length)states.push(words.paused+' · '+disabled.join(' / '));
        if(guidance.referral?.mode==='SHADOW')states.push(words.referral+' · '+words.shadow+' (SHADOW)');
    }else states.push(loading?words.loading:words.unavailable);
    banner.hidden=!states.length;
    banner.replaceChildren(...states.map(s=>text('p',s)));
    if(!p&&!loading)banner.append(button(words.refresh,refresh,'aria-link'));
    const reading=topic==='manual';
    by('ariaManual').hidden=!reading;
    by('ariaTopicsTab').setAttribute('aria-pressed',String(!reading));
    by('ariaGuideTab').setAttribute('aria-pressed',String(reading));
    by('ariaHome').hidden=!!topic;by('ariaDetail').hidden=!topic||reading;
    if(reading){manual();return;}
    if(topic)detail(topic);else home();
 }
 // Keep presentation exact for micro amounts and zero-minute cooldowns.
 function metrics(key,data,w){
    const {policy:p,quota:q,withdrawalRates:rates,referral:r}=data;
    const amount=v=>{
        if(!/^\d+(\.\d{1,6})?$/.test(String(v)))throw Error('Policy value unavailable');
        return String(v).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
    };
    const usd=v=>amount(v)+' USDT',pct=v=>amount(v)+'%';
    const range=(low,high)=>[[w.min,usd(low)],[w.max,high===null?w.uncapped:usd(high)]];
    switch(key){
        case 'deposit':return [...range(p.minDepositUsdt,p.maxSingleDepositUsdt),[w.activation,usd(p.activationThresholdUsdt)]];
        case 'withdrawal':return [
            [w.min,usd(p.minWithdrawalUsdt)],[w.requests,amount(p.monthlyWithdrawalCountLimit)],
            [w.fees+' · BEP20',pct(rates.BEP20)],[w.fees+' · TRC20',pct(rates.TRC20)],
            [w.flat,usd(p.flatWithdrawalFeeUsdt)],...(q?[['L0 · '+w.exit,pct(q.exitTaxPct)]]:[]),
            ...Array.from({length:6},(_,i)=>[w.max+' · L'+(i+1),usd(p.maxWithdrawalByLevel[i+1])])];
        case 'staking':return [...range(p.minStakeUsdt,p.maxStakeUsdt),[w.cooldown,amount(p.stakeMaturityCooldownMinutes)+' '+w.minutes]];
        case 'nft':return [[w.daily,amount(p.dailyNftReservationLimit)]];
        case 'p2p':return q?[[w.p2p,q.canSend?'L'+q.rank:w.restricted],
            [w.activation,usd(q.threshold)],[w.remaining,q.countRemaining+' / '+q.countLimit],
            [w.volume,amount(q.grossRemaining)+' / '+usd(q.grossLimit)],[w.fees,pct(q.feePct)]]:null;
        case 'referral':{
            if(!r||r.levels?.length!==6)return null;
            const min=p.referralSingleDepositMinUsdt;
            return [[w.referral,r.mode==='SHADOW'?w.shadow:r.mode==='OFF'?w.paused:r.mode],[w.min,usd(min)],[w.equity,usd(r.equityMinUsdt)],[w.hours,amount(p.referralMaturityHours)],
                [w.windowDays,amount(r.windowDays)],
                ...(Number(min)<100?[[w.welcome+' · < 100 USDT',usd(r.welcomeLow)]]:[]),
                [w.welcome+' · ≥ 100 USDT',usd(r.welcomeHigh)],
                ...r.levels.map(({base,max},i)=>['L'+(i+1),base===max?usd(base):amount(base)+' – '+usd(max)])];
        }
        default:return [];
    }
 }
 function invite(){
    const line=text('div','','aria-actions'), result=node('p',{role:'status'});
    async function send(share){
        if(!active())return;
        const original=ctx,link='https://tcmnft.in/Signup.html?sponsor='+encodeURIComponent(ctx.uid);
        const ok=()=>active()&&same(original,ctx)&&topic==='referral'&&line.isConnected;
        if(share&&navigator.share){
            try{await navigator.share({title:'TCM NFT',url:link});return;}
            catch(e){if(e.name==='AbortError'||!ok())return;}
        }
        try{await navigator.clipboard.writeText(link);if(ok())result.textContent=words.copied;}
        catch{
            if(!ok())return;
            const fallback=node('input',{readonly:'','aria-label':words.copy});
            fallback.value=link;result.replaceChildren(fallback);fallback.focus();fallback.select();
        }
    }
    line.append(button(words.copy,()=>send(false),'aria-link'),button(words.share,()=>send(true),'aria-link'));
    article.append(line,result);
 }
 let earnReference='', earnSearch=null;
  function earnHelp(){
    const panel=node('div',{class:'ev-help'});
    const header=text('h3',words.earn);
    header.prepend(icon('earn'));
    article.replaceChildren(header,text('p',words.earnHelp),panel);
    earnSearch=window.earnVaults.records(panel,{help:true,initial:earnReference,contact:id=>openHuman(false,null,id)});
    article.append(button(words.contact,()=>openHuman(false,null,earnSearch.field.value.trim()),'aria-link'));
  }
  function detail(k){
    if(k==='earn'){
      // A guidance refresh must not clear the member's search or rerun it.
      if(!article.querySelector('.ev-help'))earnHelp();
      else article.querySelector('p').textContent=words.earnHelp;
      return;
    }
    const heading=text('h3',words[k]);
    heading.prepend(icon(k));
    article.replaceChildren(heading,text('p',words[k+'Help']));
    if(k==='referral')invite();
    if(k==='kyc'){
        const result=node('p',{role:'status'});
        const check=button(words.kycStatus,()=>{
            const v=guidance?.kyc;
            const policy={DISABLED:words.disabled,OPTIONAL:words.optional,REQUIRED_FOR_WITHDRAWAL:words.required}[v?.mode];
            result.textContent=policy?'KYC · '+policy+' · '+(v.verified?words.verified:words.unverified):words.unavailable;
        },'aria-link');
        check.disabled=loading;
        article.append(text('p',words.safe,'aria-safe'),check,result);
    }
    if(k==='tracking'||k==='salary'){
        article.append(button(words.check,()=>by('ariaReference').focus(),'aria-link'));
    }
    if(guidance){
        let fields;
        try{fields=metrics(k,guidance,words);}catch{fields=null;}
        if(!fields)article.append(text('p',words.unavailable,'aria-safe'));
        if(fields?.length){
            const dl=node('dl');
            for(const [label,value] of fields)dl.append(text('dt',label),text('dd',value));
            article.append(dl);
        }
        if(!['tracking','salary','login'].includes(k))article.append(button('↻ '+words.refresh,refresh,'aria-link'));
    }
 }
 async function refresh(){
    if(!active()||loading||document.hidden)return;
    const c=ctx,ctl=policyRequest=new AbortController();
    loading=true;guidance=null;renderGuide();
    const timeout=setTimeout(()=>ctl.abort(),12000);
    try{
        const response=await fetch(API_BASE_URL+'/support/guidance',{headers:{Authorization:'Bearer '+c.token},cache:'no-store',signal:ctl.signal});
        const r=await response.json();
        if(!active()||ctx!==c||policyRequest!==ctl)return;
        if([401,403].includes(response.status))return window.handleDashboardAccess?.(response.status,r.message,r.code);
        if(response.ok&&r.success&&r.policy)guidance=r;
    }catch{ /* Render unavailable. Never inject a guessed minimum or cooldown. */ }
    finally{
        clearTimeout(timeout);
        if(policyRequest===ctl){
            loading=false;policyRequest=null;
            if(active()&&ctx===c)renderGuide();
        }
    }
 }

 function manual(){
    const panel=by('ariaManual'),opened=panel.querySelector('details[open]')?.dataset.guide;
    panel.replaceChildren(text('h3',words.userGuide));
    for(const key of ['deposit','withdrawal','referral','salary','earn','iphone']){
        const entry=node('details',{'data-guide':key});
        const title=key==='salary'?words.monthlySalary:key==='referral'?words.referral+' · 8.4%':words[key];
        const steps=node('ol');
        for(const step of (words[key+'Steps']||words[key+'Help']).replace(/([.।])\s+/g,'$1|').split('|'))steps.append(text('li',step));
        entry.append(text('summary',title),steps);
        if(key==='earn')entry.append(button(words.check,()=>showTopic('earn'),'aria-link'));
      else if(key!=='iphone'&&guidance){
            const indicators=node('dl');
            if(key==='salary'){
                const s=guidance.salary;
                entry.append(text('p',s?.enabled==null?words.unavailable:s.period+' · '+(!s.enabled?words.paused:s.windowOpen?'1–5 IST · '+words.monthlySalary:words.closed)));
            }else{
                try{
                    const pairs=metrics(key,guidance,words);
                    if(!pairs)throw Error();
                    for(const [label,value] of pairs)indicators.append(text('dt',label),text('dd',value));
                    entry.append(indicators);
                }catch{entry.append(text('p',words.unavailable));}
            }
        }
        entry.open=opened===key;
        panel.append(entry);
    }
    panel.append(button(words.refresh,refresh,'aria-link'));
 }
 function receiptCard(output,r,words){
    const complete=['SUCCESS','CONFIRMED','COMPLETED','PAID','CREDITED','RETURNED','DEBT_SETTLED'].includes(r.status);
    const stopped=['REJECTED','CANCELLED','FAILED','REVIEW','REVIEW_REQUIRED','CLAWED_BACK','PURGED','BLOCKED','UNCONFIRMED','REFUNDED','LOCKED'].includes(r.status);
    const status={RETURNED:'Returned to wallet',REVIEW_REQUIRED:'Under review',SIGNED:'Processing',SIGNING:'Processing',
        DEBT_SETTLED:'Debt paid',SUSPENDED_HOLDING:'On hold',PENDING_TREASURY_FUNDING:'Waiting for funds',
        UNCONFIRMED:'Needs review',PENDING_SPONSOR_ACTIVATION:'Waiting for sponsor',BROADCAST:'Sent for confirmation',
        CLAIM_RECORDED:'Claim received',CLAWED_BACK:'Reversed',PURGED:'Expired',CREDITED:'Credited'}[r.status]||String(r.status).replaceAll('_',' ').toLowerCase();
    const head=text('header','','ar-receipt-head'), details=node('dl'),proof=text('div','','ar-proof');
    head.append(text('strong',r.type),text('span',status,complete?'ar-good':stopped?'ar-stop':'ar-wait'));
    function copyLine(parent,label,value){
        const row=text('div','','ar-copy');
        const copy=button(words.copyValue,async()=>{
            try{await navigator.clipboard.writeText(value);copy.textContent=words.copied;}
            catch{
                const box=node('input',{readonly:'','aria-label':label});
                box.value=value;row.replaceChildren(box);box.focus();box.select();
            }
        });
        copy.setAttribute('aria-label',words.copyValue+' '+label);
        row.append(text('code',value),copy);parent.append(row);
    }
    copyLine(head,'Order ID',r.orderId);
    const money=v=>typeof v==='string'&&/^\d+(\.\d{1,6})?$/.test(v)?v+' USDT':'—';
    const field=(k,v)=>details.append(text('dt',k),text('dd',v));
    field('Amount',money(r.amount));
    if(r.network)field('Network',r.network);
    field('Fee / tax',money(r.fee));
    if(r.deduction!=null&&!/^0(\.0+)?$/.test(r.deduction))field('Debt paid',money(r.deduction));
    field('Net',money(r.net));
    field('Date',Number.isFinite(r.at)?window.formatDisplayDate(r.at,{timeZone:'Asia/Kolkata',seconds:true,suffix:' IST'}):'—');
    if(r.internal)proof.append(text('strong',words.paidToWallet));
    else if(r.wallet||r.txHash){
        if(r.wallet){proof.append(text('small','Wallet'));copyLine(proof,'Wallet',r.wallet);}
        if(r.txHash){
            proof.append(text('small','Transaction ID'));copyLine(proof,'Transaction ID',r.txHash);
            const url=r.network==='BEP20'&&/^0x[a-f0-9]{64}$/i.test(r.txHash)?'https://bscscan.com/tx/'+r.txHash:
                r.network==='TRC20'&&/^[a-f0-9]{64}$/i.test(r.txHash)?'https://tronscan.org/#/transaction/'+r.txHash:null;
            if(url&&r.explorerUrl===url)proof.append(node('a',{href:url,target:'_blank',rel:'noopener noreferrer'},
                r.network==='BEP20'?'BscScan ↗':'TronScan ↗'));
        }
    }else if(!complete)proof.append(text('small',stopped?'Check your order history for details.':
        r.status==='MATURED'?'Open Referral Staking to check your bonus.':'Check again later.'));
    else proof.append(text('small',r.status==='DEBT_SETTLED'?'Applied to your balance.':'See your order history for details.'));
    output.replaceChildren(head,details,proof);
 }
 function bindLookup({form,field,output,submit,session,labels,auth,base,quickButtons=[],earnLookup}){
    let controller=null;
    function reset(){
        controller?.abort();controller=null;
        output.textContent='';output.hidden=true;busy(false);
    }
    field.addEventListener('input',reset);
    const busy=value=>{submit.disabled=value;for(const b of quickButtons)b.disabled=value;};
    for(const b of quickButtons)b.addEventListener('click',()=>{
        if(controller)return;
        field.value='';void lookup(b.dataset.quick);
    });
    form.addEventListener('submit',event=>{event.preventDefault();return lookup();});
    async function lookup(quick){
        const ctx=session(),reference=field.value.trim();
        if(controller||!ctx||document.hidden)return;
      if(!quick && earnLookup && /^(?:NFTE-[a-f0-9]{40}|TCM-[A-Z0-9-]{1,48}|BSC_56_[a-f0-9]{40}_[1-9]\d{0,3})$/i.test(reference)){
        reset();earnLookup(reference);return;
      }
        output.hidden=false;
        if(!quick&&(!/^[a-z0-9:_-]{3,160}$/i.test(reference)||/^(otp|password|mnemonic|seed|private.?key|2fa|token)[:-]/i.test(reference))){
            output.textContent=labels().invalid;return;
        }
        const ctl=controller=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
        const current=()=>session()===ctx&&controller===ctl&&field.value.trim()===reference&&!document.hidden;
        busy(true);output.textContent=labels().loading;
        try{
            const resp=await fetch(base+'/support/lookup',{method:'POST',headers:{Authorization:'Bearer '+ctx.token,'Content-Type':'application/json'},
                body:JSON.stringify(quick?{quick}:{reference}),cache:'no-store',signal:ctl.signal});
            const result=await resp.json();
            if(!current())return;
            if([401,403].includes(resp.status)){reset();auth(resp.status,result.message,result.code);return;}
            if(resp.ok&&result.success&&result.found&&result.receipt){
                receiptCard(output,result.receipt,labels());return;
            }
            output.textContent=resp.ok&&result.success&&typeof result.reply==='string'?result.reply:
                resp.status===429?labels().wait:resp.status===400?labels().invalid:labels().unavailable;
        }catch{if(current())output.textContent=labels().unavailable;}
        finally{clearTimeout(timer);if(ctl===controller){busy(false);controller=null;}}
    }
    return reset;
 }
 const resetLookup=bindLookup({form:by('ariaCheck'),field:by('ariaReference'),output:by('supportAccountLookup'),
    submit:by('ariaCheckButton'),quickButtons:by('ariaQuick').querySelectorAll('[data-quick]'),session:()=>active()&&!guide.hidden?ctx:null,labels:()=>words,
    auth:(...a)=>window.handleDashboardAccess?.(...a),base:API_BASE_URL,earnLookup:reference=>{
      showTopic('earn');earnSearch.field.value=reference;earnSearch.submit();
    }});
 by('ariaTopicsTab').onclick=()=>showTopic(null);
 by('ariaGuideTab').onclick=()=>{topic='manual';renderGuide();guide.scrollTop=0;};
 by('ariaMore').onclick=()=>{expanded=!expanded;home();};
 by('ariaBack').onclick=()=>showTopic(null);
 by('ariaHomeButton').onclick=()=>{if(active())openGuide();};
 by('ariaContact').onclick=()=>openHuman(false,null,topic==='earn'?earnSearch?.field.value.trim():'');
 by('ariaTickets').onclick=()=>openHuman(true);
 const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
 closeButton.onpointermove=e=>{
    if(motion.matches||e.pointerType!=='mouse')return;
    const r=closeButton.getBoundingClientRect();
    closeButton.style.translate=((e.clientX-r.left-r.width/2)*.19)+'px '+((e.clientY-r.top-r.height/2)*.19)+'px';
 };
 closeButton.onpointerleave=()=>{closeButton.style.translate='';};
 modal.addEventListener('keydown',e=>{
    if(!active()||ticketBar.open||document.querySelector('.s5-image-dialog[open]'))return;
    if(e.key==='Escape'){e.preventDefault();window.closeSupportChat();return;}
    if(e.key!=='Tab')return;
    const list=Array.from(modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled)')).filter(el=>el.getClientRects().length);
    if(!list.includes(document.activeElement)||document.activeElement===(e.shiftKey?list[0]:list.at(-1))){
        e.preventDefault();(e.shiftKey?list.at(-1):list[0])?.focus();
    }
 });
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void window.sendUserSupportMessage();}});

 let ctx=null,version=0,loadVersion=0,controller=null,rows=new Map(),cursor=null,picture='',fileVersion=0,busy=false,liveRevision=0,sendController=null;
 let selectedTicket=null,activeTicket=null,currentConversation=null,viewConversation=null,newDraft=false,ready=false,ticketCursor=null,ticketVersion=0;
 let ticketHistoryLoaded=false,ticketHistoryLoading=false,ticketRequest=null;
 let streamController=null,streamTimer=null,streamVersion=0,streamAttempt=0,streamOnline=false;
 function stopStream(){++streamVersion;streamController?.abort();streamController=null;clearTimeout(streamTimer);streamTimer=null;streamOnline=false;}
 function applyStreamEvent(data){
  if(!valid())return;++liveRevision;
  if(Object.hasOwn(data,'conversation')){const c=data.conversation;if(c&&currentConversation&&c.ticketId===currentConversation.ticketId&&c.revision<currentConversation.revision)return;currentConversation=c;activeTicket=data.activeTicketId||null;if(c){ticketRows.set(c.ticketId,c);drawTickets();}if(!newDraft&&selectedTicket&&selectedTicket!==activeTicket){paintStatus();pendingUI();render();}if(!newDraft&&(!selectedTicket||selectedTicket===activeTicket)){selectedTicket=c?.ticketId||null;viewConversation=c;ready=true;paintStatus();pendingUI();render();}}
  if(Array.isArray(data.items)){
   const op=saved(),confirmed=op&&data.items.find(m=>m.sender==='user'&&m.requestId===op.requestId);
   if(confirmed){acknowledge(op);if(newDraft&&op.newTicket){newDraft=false;selectedTicket=data.ticketId;viewConversation=currentConversation;ready=true;}if(input.value.trim()===op.message)input.value='';if(picture===op.image){picture='';attach.value='';attachment.textContent='';remove.hidden=true;}paintStatus();pendingUI();}
  }
  if(Array.isArray(data.items)&&!newDraft&&data.ticketId===selectedTicket){if(data.initial){rows.clear();cursor=data.nextCursor;}else if(!cursor)cursor=data.nextCursor;for(const m of data.items)if(m.ticketId===selectedTicket)rows.set(m.id,m);render();resumeSaved();}
 }
 function startStream(){
  if(!valid()||document.hidden||streamController)return;clearTimeout(streamTimer);streamTimer=null;
  const c=ctx,g=++streamVersion,active=new AbortController();streamController=active;
  void(async()=>{
   try{
    const response=await fetch(API_BASE_URL+'/support/events',{headers:{Authorization:'Bearer '+c.token,Accept:'text/event-stream'},signal:active.signal,cache:'no-store'});
    if(!response.ok){if([401,403].includes(response.status)){const r=await response.json();window.handleDashboardAccess?.(response.status,r.message,r.code);return;}throw Error('Support stream unavailable.');}
    if(!response.body?.getReader||!response.headers?.get('content-type')?.includes('text/event-stream'))throw Error('Support stream unavailable.');
    if(!valid()||g!==streamVersion)return;streamOnline=true;const openedAt=Date.now();pendingUI();const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
    while(valid()&&g===streamVersion){const part=await reader.read();if(part.done||g!==streamVersion||!valid())break;if(Date.now()-openedAt>=20000)streamAttempt=0;buffer+=decoder.decode(part.value,{stream:true}).replace(/\r\n/g,'\n');if(buffer.length>10000000)throw Error('Support stream exceeded limit.');let end;
     while((end=buffer.indexOf('\n\n'))>=0){const frame=buffer.slice(0,end);buffer=buffer.slice(end+2);const type=frame.split('\n').find(x=>x.startsWith('event:'))?.slice(6).trim(),text=frame.split('\n').filter(x=>x.startsWith('data:')).map(x=>x.slice(5).trimStart()).join('\n');if(!text)continue;const data=JSON.parse(text);if(!valid()||g!==streamVersion)return;if(type==='session'){window.handleDashboardAccess?.(data.status,data.message);return;}if(type==='retry')throw Error('Reconnecting support.');if(type==='support')applyStreamEvent(data);}
    }
   }catch(e){if(e.name!=='AbortError'&&valid()&&g===streamVersion)connection.textContent='Reconnecting live support…';}
   finally{active.abort();if(g===streamVersion){streamController=null;streamOnline=false;if(valid()){pendingUI();if(!document.hidden){const delay=Math.min(60000,1000*2**Math.min(streamAttempt++,6));streamTimer=setTimeout(startStream,delay);}}}}
  })();
 }
 const ticketRows=new Map(),isClosed=c=>['Resolved','Closed'].includes(c?.status);
 const notice=node('p',{class:'s5-notice',role:'status'}),more=button('Load earlier messages',()=>load(true)),status=node('p',{class:'s5-notice'}),order=node('input',{maxlength:'160',placeholder:'Order ID reference (optional)','aria-label':'Support Order ID reference'}),attach=node('input',{type:'file',accept:'image/png,image/jpeg,image/webp','aria-label':'Attach support image'}),attachment=node('p',{class:'s5-notice'}),remove=button('Remove image',()=>{picture='';remove.hidden=true;attach.value='';attachment.textContent='';++fileVersion;}),send=button('Send',()=>sendUserSupportMessage()),retry=button('Retry saved message',()=>sendSaved());
 input.maxLength=4000;input.placeholder=words.message;
 remove.hidden=true;const compose=input.parentElement;compose.classList.add('s5-user-compose');
 const inputLine=node('div',{class:'s5-input-line'}),clip=button('📎',()=>attach.click(),'s43-clip');clip.setAttribute('aria-label','Attach screenshot');clip.title='Attach screenshot';
 attach.hidden=true;inputLine.append(clip,input,send);compose.replaceChildren(inputLine,attach,attachment,remove,retry);box.before(notice,more);more.hidden=true;retry.hidden=true;
 const ticketSelect=node('select',{size:'6','aria-label':'Ticket history',class:'s43-ticket-list'}),ticketBar=node('dialog',{id:'supportTicketDrawer',class:'s43-drawer','aria-labelledby':'supportDrawerTitle'}),newButton=button('+ New Ticket',()=>{beginNew();closeDrawer();}),ticketMore=button('Older tickets',()=>loadTickets(!!ticketCursor));
 const connection=node('p',{class:'s43-connection',role:'status'}),drawerTitle=node('h3',{id:'supportDrawerTitle'},'Your support tickets'),drawerClose=button('← Back to chat',()=>closeDrawer()),ticketRef=button('No active ticket',async()=>{
  const id=currentConversation?.ticketId;if(!id)return;
  try{await navigator.clipboard.writeText(id);ticketRef.textContent='Copied';}catch{copyValue.hidden=false;copyValue.value=id;copyValue.focus();copyValue.select();}
 }),copyValue=node('input',{readonly:'readonly','aria-label':'Ticket reference — select and copy'}),menu=button('☰',()=>{if(!ticketBar.open){if(!ticketHistoryLoaded)void loadTickets();drawTickets();motionAPI?motionAPI.openDialog(ticketBar):ticketBar.showModal();menu.setAttribute('aria-expanded','true');drawerClose.focus();}},'s43-menu');
 copyValue.hidden=true;menu.setAttribute('aria-label','Open ticket menu');menu.setAttribute('aria-controls','supportTicketDrawer');menu.setAttribute('aria-expanded','false');
 const drawerHint=node('p',{class:'s43-hint'},'Finish your active conversation before starting another ticket.');
 const category=node('select',{'aria-label':'Ticket category'});
  for(const kind of ['General','Deposit','Withdrawal','P2P','NFT Trading','Staking','NFT Earn','Salary','Referral','Account'])
    category.append(node('option',{value:kind},kind));
  const routing=node('div',{class:'aria-routing'});
  order.placeholder='Order ID (optional)';order.autocomplete='off';
  routing.append(category,order);compose.prepend(routing);
  category.onchange=()=>{order.value='';};

 ticketBar.append(drawerClose,drawerTitle,ticketRef,copyValue,node('h4',{},'History'),ticketSelect,ticketMore,newButton,drawerHint,connection);
 chat.append(ticketBar);
 const motionAPI=window.DashboardMotion;
 if(motionAPI){motionAPI.prepare(ticketBar);motionAPI.controls(ticketBar,()=>closeDrawer());}
 by('ariaChatState').append(status,menu);status.className='s43-status';status.setAttribute('aria-live','polite');
 const adminBanner=node('p',{class:'s43-admin-banner',role:'status'});adminBanner.hidden=true;compose.before(adminBanner);
 function closeDrawer(restore=true){if(ticketBar.open){if(restore&&motionAPI)motionAPI.closeDialog(ticketBar);else{motionAPI?.reset(ticketBar);ticketBar.close();}}menu.setAttribute('aria-expanded','false');copyValue.hidden=true;if(restore&&window.supportChatOpen)menu.focus();}
 ticketBar.addEventListener('click',e=>{const r=ticketBar.getBoundingClientRect();if(e.target===ticketBar&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))closeDrawer();});
 ticketBar.addEventListener('close',()=>{menu.setAttribute('aria-expanded','false');if(valid())menu.focus();});
 ticketBar.addEventListener('cancel',()=>menu.setAttribute('aria-expanded','false'));
 const editUnsent=button('Edit unsent message',()=>{const op=saved();if(!op||!sendError||busy)return;if(!pending.clear(key(ctx),op))return;input.value=op.message;order.value=op.orderId;category.value=op.category||'General';picture=op.image;sendError='';editUnsent.hidden=true;pendingUI();render();input.focus();});
 editUnsent.hidden=true;compose.before(editUnsent);
 function choose(id){++version;++fileVersion;controller?.abort();selectedTicket=id;newDraft=false;ready=false;rows.clear();cursor=null;picture='';input.value='';order.value='';category.value='General';attach.value='';attachment.textContent='';remove.hidden=true;render();pendingUI();void load();}
 ticketSelect.addEventListener('change',()=>{choose(ticketSelect.value);closeDrawer();});
 function beginNew(){if(!valid()||busy||saved()||pendingState().blocked||currentConversation&&!isClosed(currentConversation))return;++version;controller?.abort();newDraft=true;ready=true;selectedTicket=null;viewConversation=null;rows.clear();cursor=null;picture='';++fileVersion;input.value='';order.value='';category.value='General';attach.value='';attachment.textContent='';remove.hidden=true;render();paintStatus();pendingUI();input.focus();}

 function paintStatus(){
    const c=viewConversation,closed=isClosed(c)||!!selectedTicket&&selectedTicket!==activeTicket;
    const waiting=c?.adminWaiting===true&&!closed;
    status.textContent=!ready?words.loading:closed?words.closed:waiting?words.waiting:words.contact;
    status.dataset.mode=closed?'resolved':'human';
    adminBanner.hidden=closed||!ready;adminBanner.textContent=words.safe;
    drawerHint.hidden=!currentConversation||isClosed(currentConversation);
    ticketRef.textContent=currentConversation?.ticketId?shortTicket(currentConversation.ticketId)+' · Copy':'No active ticket';
    ticketRef.disabled=!currentConversation?.ticketId;
 }
 function shortTicket(id){return id?.length>18?id.slice(0,10)+'…'+id.slice(-4):id||'Ticket';}
 function drawTickets(){ticketSelect.replaceChildren();for(const c of ticketRows.values())ticketSelect.append(node('option',{value:c.ticketId},shortTicket(c.ticketId)+' · '+(c.category?c.category+' · ':'')+c.status));ticketSelect.value=selectedTicket||'';ticketMore.hidden=!ticketCursor;
    if(!ticketRows.size)ticketSelect.append(node('option',{disabled:'',value:''},ticketHistoryLoaded?words.noTickets:words.loading));
 }
 async function loadTickets(older=false){if(!valid()||ticketHistoryLoading||older&&!ticketCursor)return;ticketHistoryLoading=true;const c=ctx,v=++ticketVersion,ctl=ticketRequest=new AbortController();try{const response=await fetch(API_BASE_URL+'/support/tickets'+(older?'?before='+encodeURIComponent(ticketCursor):''),{headers:{Authorization:'Bearer '+c.token},cache:'no-store',signal:ctl.signal}),r=await response.json();if(!valid()||v!==ticketVersion)return;if(!response.ok||!r.success)throw Error(r.message||'Ticket list unavailable.');ticketHistoryLoaded=true;if(!older)ticketRows.clear();for(const t of r.items)ticketRows.set(t.ticketId,t);ticketCursor=r.nextCursor;drawTickets();}catch(e){if(valid()&&v===ticketVersion){notice.textContent=words.unavailable;connection.textContent=words.unavailable;ticketMore.hidden=false;}}finally{if(v===ticketVersion)ticketHistoryLoading=false;}}
 const context=()=>{const s=window.dashboardSession,uid=localStorage.getItem('uid'),token=localStorage.getItem('token');return s?.verified&&!s.closed&&!s.blocked&&uid&&token?{uid,token,epoch:s.epoch}:null;};
 const same=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.token===b.token&&a.epoch===b.epoch;

 const valid=()=>active()&&!chat.hidden;
 const key=c=>'tcm_support_user_send_'+c.uid;
 const pending=window.TCMSupportPending(op=>op&&typeof op.uid==='string'&&/^[\w-]{1,128}$/.test(op.uid)&&typeof op.message==='string'&&op.message.length<=4000&&typeof op.image==='string'&&op.image.length<=245800&&typeof op.orderId==='string'&&op.orderId.length<=160);
 const pendingState=()=>{const state=ctx?pending.read(key(ctx)):{op:null,blocked:false,problem:''};return state.op&&acknowledged.has(state.op.requestId)?{op:null,blocked:state.blocked,problem:state.blocked?state.problem:''}:state;};
 const saved=()=>pendingState().op;
 const reset=button('Reset unreadable saved state',()=>{if(!ctx||!pendingState().blocked)return;if(!confirm('Check conversation history first: a previous send may already exist. Reset only this browser state? Server messages will remain.'))return;if(pending.reset(key(ctx))){notice.textContent='Browser state reset. Your current draft is retained.';pendingUI();}else notice.textContent='Browser storage is still unavailable. No message was sent.';});compose.before(reset);reset.hidden=true;
 function pendingUI(){
  if(!ctx)return;connection.textContent=navigator.onLine===false?'Offline. Messages will resume when connected.':streamOnline?'Live support connected.':'Connecting live support. You can still send messages.';
  const st=pendingState();if(!st.op&&!st.blocked&&!sendError&&/^Sending|^Offline|^Your message is saved/.test(notice.textContent))notice.textContent='';reset.hidden=!st.blocked;retry.hidden=true;editUnsent.hidden=!st.op||!sendError;
  const writable=ready&&(newDraft||viewConversation&&!isClosed(viewConversation)&&selectedTicket===activeTicket);
  compose.hidden=!writable;input.disabled=order.disabled=category.disabled=attach.disabled=!writable||busy;
  newButton.disabled=!ready||busy||st.blocked||!!st.op||!!currentConversation&&!isClosed(currentConversation);newButton.hidden=newDraft;
  ticketSelect.disabled=busy;send.disabled=!writable||busy||st.blocked||!!st.op;send.textContent=busy?'…':st.op?'…':'➜';send.setAttribute('aria-label',busy?'Sending message':st.op?'Message pending':words.send);clip.disabled=attach.disabled;paintStatus();
  if(st.blocked)notice.textContent=st.problem;
  else if(st.op)notice.textContent=sendError|| (busy?'Sending your message…':navigator.onLine===false?'Offline. Your message is saved.':'Your message is saved. Delivery will be checked automatically.');
 }
 function render(older=false){
  const h=box.scrollHeight,top=box.scrollTop,nearBottom=h-top-box.clientHeight<70;box.replaceChildren();
  const rendered=[...rows.values()].sort(compareMessages),op=saved();
  for(const row of rendered){const n=bubble(row);if(row.sender==='user')n.append(node('small',{'data-delivery-state':'sent','aria-label':'Message delivered'},'✓'));box.append(n);}
  if(op&&(op.ticketId===selectedTicket||op.newTicket&&newDraft)&&!rendered.some(m=>m.requestId===op.requestId)){
   const n=bubble({id:'pending-'+op.requestId,sender:'user',message:op.message,image:op.image,orderId:op.orderId,timestamp:null});
   n.append(node('small',{'data-delivery-state':sendError?'failed':'pending'},sendError|| (busy?'Sending…':'Pending delivery')));box.append(n);
  }
  if(!box.children.length)box.append(node('p',{class:'s5-notice'},words.empty));
  if(valid()&&!document.hidden&&selectedTicket)window.TCMAnnouncements?.seenSupport?.(selectedTicket,rows);
  if(older)box.scrollTop=box.scrollHeight-h+top;else if(nearBottom)box.scrollTop=box.scrollHeight;more.hidden=!cursor;
 }
 async function load(older=false,refresh=false){if(!valid()||older&&!cursor)return;controller?.abort();controller=new AbortController();const c=ctx,gen=version,v=++loadVersion,events=liveRevision;notice.textContent='';try{const response=await fetch(API_BASE_URL+'/support/messages?uid='+encodeURIComponent(c.uid)+(selectedTicket?'&ticketId='+encodeURIComponent(selectedTicket):'')+(older?'&before='+encodeURIComponent(cursor):''),{headers:{Authorization:'Bearer '+c.token},cache:'no-store',signal:controller.signal}),r=await response.json();if(!valid()||gen!==version||v!==loadVersion)return;if(response.status===401||response.status===403)window.handleDashboardAccess?.(response.status,r.message,r.code);if(!response.ok||!r.success)throw new Error(r.message||'Support unavailable.');if(events!==liveRevision&&r.conversation?.ticketId!==activeTicket&&(!selectedTicket||selectedTicket===activeTicket))return;if(!older&&!refresh&&events===liveRevision)rows.clear();for(const m of r.items||r.data)rows.set(m.id,m);if(!refresh)cursor=r.nextCursor;if(!currentConversation||!r.conversation||r.conversation.revision>=currentConversation.revision)activeTicket=r.activeTicketId;selectedTicket=r.conversation?.ticketId||null;viewConversation=selectedTicket===currentConversation?.ticketId&&currentConversation.revision>r.conversation.revision?currentConversation:r.conversation;ready=true;if(!selectedTicket&&!activeTicket)newDraft=true;if(selectedTicket===activeTicket||!activeTicket)currentConversation=viewConversation;
    if(!refresh&&!older&&viewConversation?.category){
      category.value=viewConversation.category;
      if(category.value==='NFT Earn')order.value=viewConversation.orderId||'';
    }
    paintStatus();render(older);notice.textContent='';pendingUI();resumeSaved();}catch(e){if(e.name!=='AbortError'&&gen===version&&valid())notice.textContent=e.message;}}

 function stopChat(){
    closeDrawer(false);stopStream();clearTimeout(resendTimer);resendTimer=null;sendError='';
    sendController?.abort();sendController=null;busy=false;
    ++version;++loadVersion;controller?.abort();rows.clear();cursor=null;
    selectedTicket=activeTicket=null;currentConversation=viewConversation=null;ready=false;newDraft=false;
    ticketRows.clear();ticketSelect.replaceChildren();ticketCursor=null;
    ticketHistoryLoaded=ticketHistoryLoading=false;++ticketVersion;ticketRequest?.abort();ticketRequest=null;
    compose.hidden=true;picture='';remove.hidden=true;input.value='';order.value='';category.value='General';attach.value='';
    attachment.textContent='';notice.textContent='';reset.hidden=true;status.textContent='';box.replaceChildren();
    more.hidden=true;retry.hidden=true;++fileVersion;closeImages();adminBanner.hidden=true;
    copyValue.value='';connection.textContent='';chat.hidden=true;resendAttempt=streamAttempt=0;
 }
 function leave(){
    stopChat();resetLookup();by('ariaReference').value='';
    policyRequest?.abort();policyRequest=null;guidance=null;loading=false;
    window.visualViewport?.removeEventListener('resize',fitViewport);
    window.visualViewport?.removeEventListener('scroll',fitViewport);
    window.supportChatOpen=false;window.supportChatVersion=(window.supportChatVersion||0)+1;
    ctx=null;topic=null;earnSearch=null;earnReference='';article.replaceChildren();by('ariaBanner').replaceChildren();
    closeButton.style.translate='';expanded=moreLanguages=false;
 }
 function openGuide(){
    stopChat();guide.hidden=false;showTopic(null);if(!guidance)void refresh();
 }
 async function openHuman(tickets,replyTicket,linkedEarn){
    if(!active()||!chat.hidden)return;
    resetLookup();guide.hidden=true;chat.hidden=false;pendingUI();
    const generation=version;
    if(replyTicket)selectedTicket=replyTicket;
    if(tickets)menu.click();
    else by('ariaHomeButton').focus({preventScroll:true});
    await load();
    if(!valid()||generation!==version)return;
    startStream();
    if(!tickets&&!replyTicket&&ready&&isClosed(currentConversation))beginNew();
    if(!tickets&&!replyTicket && (topic==='earn'||linkedEarn)){
      category.value='NFT Earn';
      if(/^NFTE-[a-f0-9]{40}$/i.test(linkedEarn||''))order.value=linkedEarn;
    }else if(!tickets&&!replyTicket&&topic==='staking')category.value='Staking';
 }
 function fitViewport(){const v=window.visualViewport;modal.style.setProperty('--s5-visible-height',Math.round(v?.height||innerHeight)+'px');modal.style.setProperty('--s5-visible-top',Math.round(v?.offsetTop||0)+'px');}
 window.leaveSupportChat=leave;
 window.closeSupportChat=()=>window.closeModal('userSupportModal');

 window.openSupportChat=key=>{
    const c=context();
    if(!c)return window.showToast?.('Please sign in to contact support.',true);
    leave();ctx=c;window.supportChatOpen=true;guide.hidden=false;
    fitViewport();window.visualViewport?.addEventListener('resize',fitViewport);
    window.visualViewport?.addEventListener('scroll',fitViewport);
    window.openModal('userSupportModal');
    earnReference=typeof key?.earnOrder==='string'?key.earnOrder:'';
    topic=earnReference?'earn':Object.hasOwn(paths,key)?key:null;
    guide.scrollTop=0;renderGuide();closeButton.focus({preventScroll:true});
    if(typeof key==='object'&&key?.replyTicket)void openHuman(false,key.replyTicket);
    else void refresh();
 };
 const acknowledged=new Set();let resendTimer=null,resendAttempt=0,sendError='';
 function acknowledge(op){acknowledged.add(op.requestId);pending.clear(key(ctx),op);clearTimeout(resendTimer);resendTimer=null;resendAttempt=0;sendError='';if(busy)sendController?.abort();}
 function resumeSaved(){
  clearTimeout(resendTimer);resendTimer=null;
  if(!valid()||document.hidden||navigator.onLine===false||busy||!saved()||sendError)return;
  resendTimer=setTimeout(()=>{resendTimer=null;if(!document.hidden&&navigator.onLine!==false)void sendSaved();},Math.min(15000,1000*2**Math.min(resendAttempt++,4)));
 }
 async function sendSaved(){
  if(!valid()||busy)return;const c=ctx,gen=version,op=saved();if(!op)return;
  // Preserve legacy pending IDs for history review without auto-sending to AI.
  if(op.directAdmin!==true||op.supportAction||op.promptId){
    sendError='Review ticket history before editing this earlier unsent message for an admin.';pendingUI();return;
  }
  const durable=pending.persist(key(c),op);if(!durable.ok){pendingUI();notice.textContent=durable.problem;return;}
  clearTimeout(resendTimer);resendTimer=null;busy=true;sendError='';
  sendController=new AbortController();const active=sendController,timer=setTimeout(()=>active.abort(),20000);pendingUI();render();
  try{
   const response=await fetch(API_BASE_URL+'/support/direct-admin',{method:'POST',headers:{Authorization:'Bearer '+c.token,'Content-Type':'application/json'},body:JSON.stringify(op),signal:active.signal,cache:'no-store'}),r=await response.json();
   if(!response.ok||r?.success!==true){if([401,403].includes(response.status)&&valid()&&gen===version)window.handleDashboardAccess?.(response.status,r?.message,r?.code);throw Object.assign(new Error(r?.message||'Message could not be confirmed.'),{status:response.status});}
   // A saved HTTP response is authoritative even if the SSE stream arrived first or the ticket view changed.
   acknowledged.add(op.requestId);pending.clear(key(c),op);clearTimeout(resendTimer);resendTimer=null;resendAttempt=0;sendError='';
   if(!valid()||!same(c,ctx)||gen!==version)return;
   const delivered=r.data?.conversation,applyHere=delivered&&(selectedTicket===delivered.ticketId||newDraft&&op.newTicket===true);
   if(applyHere){
    newDraft=false;selectedTicket=delivered.ticketId;
    const latest=currentConversation?.ticketId===delivered.ticketId&&currentConversation.revision>delivered.revision?currentConversation:delivered;
    activeTicket=r.data.activeTicketId||latest.ticketId;viewConversation=latest;if(selectedTicket===activeTicket)currentConversation=latest;ready=true;
    const m=r.data?.message;if(m&&typeof m.id==='string')rows.set(m.id,{...m,requestId:op.requestId,deliveryState:'sent'});
    if(r.data?.actionReply?.id)rows.set(r.data.actionReply.id,r.data.actionReply);
    if(input.value.trim()===op.message)input.value='';
    if(picture===op.image){picture='';remove.hidden=true;attach.value='';attachment.textContent='';++fileVersion;}
    paintStatus();render();box.scrollTop=box.scrollHeight;
   }
   // No history reload is required to confirm a successful send.
   pendingUI();notice.textContent=applyHere?'':'Message sent to its original ticket.';
  }catch(e){
   if(acknowledged.has(op.requestId))return;
   if(valid()&&gen===version){
    if([400,401,403,404,409,413].includes(e.status)){
     sendError=e.message;notice.textContent=e.message;
     if(e.status===409){newDraft=false;selectedTicket=null;void load();}
    }else notice.textContent=navigator.onLine===false?'Offline. Your message is saved and will send when connected.':'Sending is delayed. Your saved message will be checked automatically.';
   }
  }finally{
   clearTimeout(timer);if(sendController!==active)return;sendController=null;busy=false;
   if(valid()){pendingUI();render();resumeSaved();}
  }
 }
 window.sendUserSupportMessage=async()=>{if(attaching===fileVersion){notice.textContent='Your photo is still uploading.';return;}if(!valid()||busy||!ready||!newDraft&&(!viewConversation||isClosed(viewConversation)||selectedTicket!==activeTicket))return;if(pendingState().blocked||saved()){pendingUI();return;}const message=input.value.trim();if(!message&&!picture)return;if(category.value==='NFT Earn'&&order.value.trim()&&!/^NFTE-[0-9a-f]{40}$/i.test(order.value.trim())){
      notice.textContent='Use your NFT Earn order ID from History.';order.focus();return;
    }
    const op={uid:ctx.uid,directAdmin:true,message,category:category.value,image:picture,orderId:order.value.trim(),requestId:crypto.randomUUID(),...(newDraft?{newTicket:true,previousTicketId:activeTicket}:{ticketId:selectedTicket})};const durable=pending.persist(key(ctx),op);if(!durable.ok){pendingUI();notice.textContent=durable.problem;return;}await sendSaved();};
 let attaching=false;
 attach.addEventListener('change',async()=>{
    const gen=version,v=++fileVersion;
    picture='';remove.hidden=true;attaching=v;attachment.textContent='Uploading…';
    try{
        const upload=await file(attach.files[0]);
        if(gen===version&&v===fileVersion){picture=upload;remove.hidden=!upload;attachment.textContent=upload?'Screenshot attached':'';}
    }catch(e){
        if(gen===version&&v===fileVersion){attach.value='';attachment.textContent='';notice.textContent=e.message||'Please try again.';}
    }finally{if(v===fileVersion)attaching=false;}
 });

 document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
        resetLookup();clearTimeout(resendTimer);resendTimer=null;stopStream();controller?.abort();closeImages();
    }else if(window.supportChatOpen&&!active())window.closeSupportChat();
    else if(valid()){
        if(!newDraft)void load();startStream();resumeSaved();
    }
 });
 window.addEventListener('online',()=>{if(valid()){startStream();resumeSaved();}});
 window.addEventListener('pagehide',()=>{if(active())window.closeSupportChat();else leave();});
 window.addEventListener('storage',e=>{
    if(['uid','token',null].includes(e.key)){leave();if(modal.style.display!=='none')window.closeModal('userSupportModal');}
 });
})();
