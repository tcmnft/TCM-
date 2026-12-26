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
 // One ordered catalogue drives both topic tiles and the User Guide.
 const catalogue=Object.freeze(['deposit','withdrawal','p2p','nft','staking','earn','salary','referral','kyc']);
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
 // Local FAQ entries also supply the expanded User Guide. Keys point to all seven language packs.
 const helpArticles=[
    ['manpower','salary','helpWho','helpPrincipal'],
    ['pending','nft','helpWhen','helpCycle'],
    ['limits','p2p','helpLimits','helpOrdinary','helpVaultRule'],
    ['analytics','analytics','helpFlow','helpAnalysis'],
    ['salary','salary','helpPay','helpSalaryRule','helpUpgrade'],
    ['partners','salary','helpPartner','helpTierRule'],
    ['deposit','deposit','deposit','depositHelp'],
    ['withdrawal','withdrawal','withdrawal','withdrawalHelp','withdrawalSteps'],
    ['security','kyc','kyc','kycHelp','safe'],
    ['trade','nft','nft','nftHelp'],
    ['stake','staking','staking','stakingHelp'],
    ['earn','earn','earn','earnHelp'],
    ['refer','referral','referral','referralHelp','referralFallback'],
    ['login','kyc','login','loginHelp'],
    ['tracking','tracking','tracking','trackingHelp']
 ];
 const helpFilters={all:'helpAll',deposit:'deposit',withdrawal:'withdrawal',salary:'helpSalary',
    p2p:'helpVault',nft:'helpReserve',kyc:'helpSecure',analytics:'helpFlow',staking:'staking',earn:'earn',referral:'referral'};
 const partnerBases=[
    ['Emerald',3,10,500,3],['Sapphire',4,20,1000,5],['Crimson',5,30,2500,8],['Apex',6,40,5000,12]
 ];
 const salaryBands=[['1,500 – <3,500 USDT','3%'],['3,500 – <8,000 USDT','4%'],['≥8,000 USDT','5%']];
 function answerLines(row,w){
    const [id]=row;
    const lines=row.slice(3).map(key=>w[key]);
    if(id==='analytics')lines.push('Salary → View Breakdown → Assets → Breakdown → View Salary');
    return lines;
 }
 function showAnswer(parent,row){
    const [id]=row;
    for(const line of answerLines(row,words))parent.append(text('p',line,'help-copy'));
    if(id==='partners'||id==='limits')listFields(parent,partnerBases.map(([name,level,pct,base,count])=>
        [name+' · L'+level,id==='partners'?pct+'%':base+' USDT · '+count+' ×']));
    if(id==='salary')listFields(parent,salaryBands);
 }
 function helpResults(w,filter,query){
    const terms=query.normalize('NFKC').toLowerCase().trim().split(/\s+/);
    return helpArticles.filter(row=>{
        const [id,category,title]=row;
        if(filter!=='all'&&category!==filter)return false;
        const group=helpFilters[category];
        const content=[id,category,w[title],w[group],...answerLines(row,w),
            ...(['partners','limits'].includes(id)?partnerBases.flat():[]),
            ...(id==='salary'?salaryBands.flat():[])].join(' ').normalize('NFKC').toLowerCase();
        return terms.every(t=>content.includes(t));
    });
 }
 let helpQuery='',helpCategory='all',helpExpanded=false;
 function privateStatus(){
    const b=by('helpPrivate');
    if(!b)return;
    b.disabled=pendingClosure()||!!window.TCMAppControl?.paused('privateChat')||!!window.TCMMaintenance?.chatPaused?.();
    b.textContent=words.helpChat+(b.disabled?' · '+words.paused:'');
 }
 window.addEventListener('tcm-app-control',privateStatus);
 window.addEventListener('tcm-maintenance',privateStatus);
 function privateChat(){
    privateStatus();
    if(!active()||by('helpPrivate').disabled)return;
    // Wait for Supporting Box to unwind its history before Chat creates its own entry.
    const before=ctx;
    let done=false;
    function launch(){
        if(done)return;
        done=true;
        window.removeEventListener('popstate',launch);
        requestAnimationFrame(()=>{
            if(window.supportChatOpen||!same(before,context())||window.TCMAppControl?.paused('privateChat')||
                window.TCMMaintenance?.chatPaused?.())return;
            window.showChatList();
            if(!window.DashboardMotion?.chatOpen?.())window.toggleChatWindow();
        });
    }
    window.addEventListener('popstate',launch,{once:true});
    window.closeSupportChat();
    setTimeout(launch,450);
 }
 function library(){
    const existing=by('helpLibrary');
    const open=new Set(Array.from(existing?.querySelectorAll('details[open]')||[],item=>item.dataset.faq));
    const panel=node('div',{id:'helpLibrary'});
    if(existing)existing.replaceWith(panel);else by('ariaTopics').before(panel);
    const search=node('input',{id:'helpSearch',type:'search','aria-label':words.helpFind,
        placeholder:words.helpFind,maxlength:100,autocomplete:'off',enterkeyhint:'search'});
    search.value=helpQuery;
    const filter=node('div',{id:'helpFilters',role:'group','aria-label':words.topic});
    const actions=node('div',{class:'help-actions'}),tickets=button(words.tickets,()=>openHuman(true),'aria-link');
    const direct=button(words.helpChat,privateChat,'aria-link');
    tickets.id='helpTickets';direct.id='helpPrivate';actions.append(tickets,direct);
    const list=node('div',{id:'helpAnswers'});
    const status=node('p',{role:'status',class:'help-count'});
    panel.append(search,filter,actions,status,list);
    privateStatus();
    function paint(){
        for(const pill of filter.children)pill.setAttribute('aria-pressed',String(pill.dataset.helpCategory===helpCategory));
        const filtered=helpCategory!=='all'||!!helpQuery.trim();
        const matches=helpResults(words,helpCategory,helpQuery);
        const rows=helpExpanded||filtered?matches:matches.slice(0,4);
        status.textContent=matches.length?words.helpQuestions+(filtered?' · '+matches.length:''):words.helpEmpty;
        list.replaceChildren();
        for(const row of rows){
            const [id,category,title]=row;
            const entry=node('details',{'data-faq':id});
            entry.append(text('summary',words[title]));
            showAnswer(entry,row);
            const target=id==='login'?id:category==='analytics'?'manual':category;
            const action=button((category==='analytics'?words.userGuide:words[target])+' →',()=>showTopic(target),'aria-link');
            entry.append(action);
            entry.open=open.has(id);
            entry.ontoggle=()=>entry.open?open.add(id):open.delete(id);
            list.append(entry);
        }
        if(!filtered){
            const more=button(helpExpanded?'− '+words.less:'+ '+words.more,()=>{
                helpExpanded=!helpExpanded;paint();
                (helpExpanded?list.children[4]?.querySelector('summary'):list.lastElementChild)?.focus();
            },'aria-link');
            more.setAttribute('aria-expanded',String(helpExpanded));list.append(more);
        }
        by('ariaTopics').hidden=by('ariaMore').hidden=filtered;
    }
    for(const [category,key] of Object.entries(helpFilters)){
        const pill=button(words[key],()=>{helpCategory=category;paint();},'aria-lang');
        pill.dataset.helpCategory=category;
        filter.append(pill);
    }
    search.oninput=()=>{helpQuery=search.value;paint();};
    paint();
 }
 function home(){
    library();
    const grid=by('ariaTopics');
    grid.replaceChildren();
    for(const k of expanded?[...catalogue,'login','tracking']:catalogue){
        const b=button('',()=>showTopic(k),'aria-topic');
        b.dataset.topic=k;
        b.append(icon(k),text('span',k==='kyc'?words.accountIdentity:words[k]),node('span',{'aria-hidden':'true'},'›'));
        grid.append(b);
    }
    by('ariaMore').textContent=expanded?'− '+words.less:'+ '+words.moreTopics;
    by('ariaMore').setAttribute('aria-expanded',String(expanded));
 }
 // Keep queries, order IDs and scroll positions in this modal's memory only.
 // Android WebView.goBack() and browser gestures use the same history entries.
 function supportStack(browser,capture,restore,close,backButton){
    const route='#modal-userSupportModal',trail=[];
    let session=null,sequence=0,moving=false;
    const owned=()=>session && browser.history.state?.tcmSupport?.session===session;
    function update(){backButton.disabled=!trail.length||moving;}
    function write(method){
        const tcmSupport={session,depth:trail.length};
        browser.history[method]({...browser.history.state,tcmSupport},'',route);
        update();
    }
    function begin(){
        session=Date.now()+'-'+(++sequence);moving=false;trail.length=0;
        const hash=browser.location.hash;
        write(hash==='#menu'||hash===route?'replaceState':'pushState');
    }
    function push(){
        if(!owned()||moving)return false;
        trail.push(capture());
        write('pushState');
        return true;
    }
    function back(root=false){
        if(!owned()||moving||!trail.length)return;
        moving=true;update();
        browser.history.go(root?-trail.length:-1);
    }
    function end(dismiss=false){
        const distance=owned()?trail.length+1:0;
        session=null;moving=false;trail.length=0;update();
        if(dismiss&&distance)browser.history.go(-distance);
    }
    browser.addEventListener('popstate',()=>{
        const target=browser.history.state?.tcmSupport;
        if(!session){
            // Forward after a close never restores an old member's private screen.
            if(target&&browser.location.hash===route){
                const {tcmSupport,...rest}=browser.history.state;
                browser.history.replaceState(rest,'',browser.location.pathname+browser.location.search);
            }
            return;
        }
        moving=false;
        if(!owned()){end();close();return;}
        const depth=target.depth;
        if(depth>trail.length){
            // A discarded forward entry cannot reopen a chat or repeat a lookup.
            browser.history.go(trail.length-depth);return;
        }
        if(depth<trail.length){
            const previous=trail[depth];
            trail.length=depth;
            restore(previous);
        }
        update();
    });
    return {begin,push,back,end,depth:()=>trail.length};
 }
 let recordsOpen=false;
 const backButton=by('ariaBack');
 // Hidden tabs can gain accordions while guidance loads. Restore only this page's entries.
 function pageDetails(){
    const panel=by(topic==='manual'?'ariaManual':topic?'ariaDetail':'ariaHome');
    return Array.from(panel.querySelectorAll('details'),(item,i)=>[item.dataset.faq||item.dataset.guide||i,item]);
 }
 function captureSupport(){
    const human=!chat.hidden;
    return {topic,recordsOpen,human,expanded,helpQuery,helpCategory,helpExpanded,filterLeft:by('helpFilters')?.scrollLeft||0,
        top:human?box.scrollTop:guide.scrollTop,
        reference:by('ariaReference').value,earn:earnSearch?.field.value??earnReference,
        details:new Set(pageDetails().filter(([,item])=>item.open).map(([key])=>key))};
 }
 function restoreSupport(page){
    if(!active())return window.closeSupportChat();
    if(page.human){
        closeDrawer(false);box.scrollTop=page.top;menu.focus({preventScroll:true});return;
    }
    if(!chat.hidden)stopChat();
    guide.hidden=false;
    topic=page.topic;recordsOpen=page.recordsOpen;expanded=page.expanded;earnReference=page.earn;
    helpQuery=page.helpQuery;helpCategory=page.helpCategory;helpExpanded=page.helpExpanded;
    const field=by('ariaReference');
    if(field.value!==page.reference){resetLookup();field.value=page.reference;}
    renderGuide();
    if(topic==='earn'&&earnSearch)earnSearch.field.value=page.earn;
    for(const [key,item] of pageDetails())item.open=page.details.has(key);
    if(!topic&&by('helpFilters'))by('helpFilters').scrollLeft=page.filterLeft;
    guide.scrollTop=page.top;
    (topic?backButton:by('ariaTopicsTab')).focus({preventScroll:true});
 }
 const navigation=supportStack(window,captureSupport,restoreSupport,
    ()=>window.closeModal('userSupportModal',true),backButton);
 function openRecordsLevel(){
    if(!active()||recordsOpen||!navigation.push())return false;
    recordsOpen=true;guide.scrollTop=0;backButton.focus({preventScroll:true});
    return true;
 }
 function showTopic(k){
    if(!active())return;
    if(!k)return navigation.back(true);
    if((topic!==k||recordsOpen)&&!navigation.push())return;
    recordsOpen=false;topic=k;renderGuide();guide.scrollTop=0;
    maybeGuidance(k);
    backButton.focus({preventScroll:true});
 }
 function renderGuide(){
    modal.lang=language.code;
    modal.querySelectorAll('[data-word]').forEach(el=>el.textContent=words[el.dataset.word]);
    closeButton.setAttribute('aria-label',words.close);
    ticketBar.querySelector('.dm-x')?.setAttribute('aria-label',words.close);
    input.placeholder=words.message;
    by('ariaPageTitle').textContent=words.supportName;
    by('ariaLanguages').setAttribute('aria-label',words.language);
    by('ariaGuideTab').parentElement.setAttribute('aria-label',words.supportName);
    order.placeholder=words.orderId+' ('+words.optional+')';
    order.setAttribute('aria-label',order.placeholder);
    category.setAttribute('aria-label',words.topic);
    for(const option of category.options)option.textContent=categoryName(option.value);
    more.textContent=words.olderMessages;
    ticketSelect.setAttribute('aria-label',words.history);
    drawerHint.textContent=words.finishTicket;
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
    }else if(loading||guidanceFailed)states.push(loading?words.loading:words.unavailable);
    banner.hidden=!states.length;
    banner.replaceChildren(...states.map(s=>text('p',s)));
    if(!p&&!loading&&guidanceFailed)banner.append(button(words.refresh,refresh,'aria-link'));
    const reading=topic==='manual';
    by('ariaManual').hidden=!reading;
    by('ariaTopicsTab').setAttribute('aria-pressed',String(!reading));
    by('ariaGuideTab').setAttribute('aria-pressed',String(reading));
    by('ariaHome').hidden=!!topic;by('ariaDetail').hidden=!topic||reading;
    resetLookup.translate?.();
    if(topic==='idTransfer'&&pendingClosure())topic='kyc';
    if(topic==='idTransfer'){
        if(!transferView){
            const panel=node('section',{class:'team-switch'});
            article.replaceChildren(panel);transferView=teamView(panel);
        }else transferView.translate();
        return;
    }
    transferView?.close();transferView=null;
    if(reading){manual();return;}
    if(recordsOpen){showRecordsPanel(topic);return;}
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
            [w.min,usd(p.minWithdrawalUsdt)],[w.requests,p.monthlyWithdrawalCountLimit===null?w.uncapped:amount(p.monthlyWithdrawalCountLimit)],
            [w.fees+' · BEP20',pct(rates.BEP20)],[w.fees+' · TRC20',pct(rates.TRC20)],
            [w.flat,usd(p.flatWithdrawalFeeUsdt)],...(q?[['L0 · '+w.exit,pct(q.exitTaxPct)]]:[]),
            ...Array.from({length:6},(_,i)=>[w.max+' · L'+(i+1),p.maxWithdrawalByLevel[i+1]===null?w.uncapped:usd(p.maxWithdrawalByLevel[i+1])])];
        case 'staking':return [...range(p.minStakeUsdt,p.maxStakeUsdt),[w.cooldown,amount(p.stakeMaturityCooldownMinutes)+' '+w.minutes]];
        case 'nft':{
            const cycle=data.nftCycle;
            const fields=[[w.daily,p.dailyNftReservationLimit===null?w.uncapped:amount(p.dailyNftReservationLimit)]];
            if(Number.isFinite(cycle?.start)){
                const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
                fields.push([w.cycle,clock.format(cycle.start)+' IST']);
            }
            return fields;
        }
        case 'salary':{
            const s=data.salary;
            if(!s)return [];
            const fields=[[w.current,s.current||'—'],[w.period,s.period||'—'],
                [w.claimWindow,s.enabled==null?w.unavailable:!s.enabled?w.paused:s.windowOpen?'1–5 IST':w.windowClosed]];
            if(q)fields.unshift([w.rank,'L'+q.rank]);
            return fields;
        }
        case 'p2p':return q?[[w.p2p,q.canSend?'L'+q.rank:w.restricted],
            [w.activation,usd(q.threshold)],[w.remaining,q.countRemaining+' / '+q.countLimit],
            [w.volume,amount(q.grossRemaining)+' / '+usd(q.grossLimit)],[w.fees,pct(q.feePct)],
            ...(Number.isFinite(Date.parse(q.resetAt))?[[w.resetAt,new Intl.DateTimeFormat('en-GB',{
                timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'
            }).format(new Date(q.resetAt))+' IST']]:[])]:null;
        case 'referral':{
            if(!r||r.levels?.length!==6)return null;
            const min=p.referralSingleDepositMinUsdt;
            return [[w.referral,r.mode==='SHADOW'?w.shadow:r.mode==='OFF'?w.paused:w.active],[w.min,usd(min)],[w.equity,usd(r.equityMinUsdt)],[w.hours,amount(p.referralMaturityHours)],
                [w.windowDays,amount(r.windowDays)],
                ...(data.referralYieldPercent!=null?[[w.fullCycle,pct(data.referralYieldPercent)]]:[]),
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
 const safeAmount=v=>/^\d{1,16}(?:\.\d{1,6})?$/.test(String(v))?
    String(v).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,''):null;
 const usd=v=>safeAmount(v)!==null?safeAmount(v)+' USDT':'—';
 const percent=v=>safeAmount(v)!==null?safeAmount(v)+'%':'—';
 const when=at=>Number.isFinite(at)&&at>0?window.formatDisplayDate(at,{timeZone:'Asia/Kolkata',seconds:true,suffix:' IST'}):'—';
 const stateLabel=(status,w=words)=>w['status_'+String(status).toUpperCase()]||w.status_UNKNOWN;
 const tierName=tier=>String(tier||'').split('_')[0].toLowerCase().replace(/^./,c=>c.toUpperCase())||'—';
 function listFields(parent,pairs){
    const list=node('dl');
    for(const [label,value] of pairs){
        if(label && value!=null)list.append(text('dt',label),text('dd',value));
    }
    if(list.childElementCount)parent.append(list);
 }
 function tierList(parent,tiers){
    if(!tiers?.length)return;
    const section=node('details',{class:'ar-tiers'});
    section.append(text('summary',words.partner+' · '+words.dividendShare));
    for(const t of tiers)listFields(section,[
        [tierName(t.tier)+' · L'+t.level,percent(t.sharePct)],
        [words.monthlyLimit,t.limit!=null?usd(t.limit):null],
        [words.transfers,t.count]
    ]);
    parent.append(section);
 }
 function requirements(parent,salary,tiers){
    if(salary?.requirements?.length){
        const section=node('details',{class:'ar-tiers'});
        section.append(text('summary',words.requirements+' · '+words.monthlySalary));
        for(const r of salary.requirements)listFields(section,[
            [r.level,words.requiredA+' '+r.a+' · '+words.requiredBC+' '+r.bc],
            [words.cap,usd(r.cap)]
        ]);
        parent.append(section);
    }
    tierList(parent,tiers);
 }
 function summary(parent,k,s){
    if(!s)return;
    if(k==='salary'){
        const progress=(n,goal)=>goal==null?null:(n??'—')+' / '+goal;
        listFields(parent,[[words.current,s.current],[words.period,s.period],[words.rank,s.rank==null?'—':'L'+s.rank],
            [words.level,s.level],[words.requiredA,progress(s.a,s.requiredA)],[words.requiredBC,progress(s.bc,s.requiredBC)],
            [words.cap,usd(s.cap)],[words.monthlySalary,stateLabel(s.status)],[words.gross,usd(s.gross)],
            [words.debtPaid,usd(s.debt)],[words.net,usd(s.net)],[words.outstanding,usd(s.outstanding)],
            [words.assessment+(s.assessmentPeriod?' · '+s.assessmentPeriod:''),s.assessment?stateLabel(s.assessment):'—'],
            [words.tier,s.partnerTier?tierName(s.partnerTier):'—']]);
        tierList(parent,s.tiers);
    }else if(k==='kyc'){
        listFields(parent,[[words.account,stateLabel(s.accountStatus)],[words.closure,stateLabel(s.closureStatus||'NONE')],
            [words.date,s.deleteAt?when(s.deleteAt):null]]);
    }
 }
 // Keep each attachment and retry key local to this member's open support session.
 function receiptActions(k,recordId){
    const owner=ctx,key=k+'/'+recordId;
    const state=receiptDrafts.get(key)||{image:'',error:'',busy:false,sent:false};
    receiptDrafts.set(key,state);
    const current=()=>active()&&owner===ctx&&receiptDrafts.get(key)===state;
    const actions=node('div',{class:'ar-send'}),notice=node('small',{role:'status'});
    const picker=node('input',{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:''});
    const photo=button('',()=>{
        if(state.image){
            state.image='';state.error='';state.requestId=null;state.paint();
        }else picker.click();
    },'aria-link ar-photo');
    const send=button(words.sendDetails,submit,'aria-link ar-submit');
    state.paint=()=>{
        send.disabled=state.busy||state.sent;
        send.textContent=state.sent?'✓ '+words.detailsSent:state.busy?words.loading:words.sendDetails;
        photo.hidden=state.sent;photo.disabled=state.busy||!!state.uncertain;
        photo.title=state.image?words.removeImage:words.attachImage+' · 3 MiB';
        photo.setAttribute('aria-label',photo.title);
        photo.textContent=state.image?'×':'📎';
        notice.textContent=words[state.error]||(!state.sent&&state.image?words.attached:'');
    };
    picker.onchange=async()=>{
        const selected=picker.files?.[0];
        if(!current()||state.busy||state.sent||state.uncertain||!selected)return;
        picker.value='';state.busy=true;state.error='uploading';state.paint();
        try{
            if(selected.size>3*1024*1024||!['image/jpeg','image/png','image/webp'].includes(selected.type)){
                state.error='screenshotError';return;
            }
            state.image=await file(selected);state.requestId=null;state.error=state.image?'':'unavailable';
        }catch{state.error='unavailable';}
        finally{state.busy=false;if(current())state.paint();}
    };
    async function submit(){
        if(!current()||state.busy||state.sent||document.hidden)return;
        state.busy=true;state.error='';state.paint();
        const ctl=state.ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),15000);
        try{
            state.requestId??=crypto.randomUUID();
            const response=await fetch(API_BASE_URL+'/support/receipt',{
                method:'POST',headers:{Authorization:'Bearer '+owner.token,'Content-Type':'application/json'},
                body:JSON.stringify({topic:k,recordId,requestId:state.requestId,...(state.image?{image:state.image}:{})}),
                signal:ctl.signal,cache:'no-store'
            });
            const result=await response.json();
            if(!current())return;
            if(response.ok&&result.success===true){
                state.sent=true;state.image='';
            }else if([401,403].includes(response.status)){
                state.error='unavailable';window.handleDashboardAccess?.(response.status,result.message,result.code);
            }else if(response.status===404)state.error='receiptMissing';
            else if(response.status===429)state.error='wait';
            else if(response.status===400)state.error=state.image?'screenshotError':'unavailable';
            else throw Error();
        }catch{state.uncertain=true;state.error='receiptRetry';}
        finally{
            clearTimeout(timeout);state.busy=false;state.ctl=null;
            if(current())state.paint();
        }
    }
    actions.append(send);
    if(k!=='kyc')actions.append(photo,picker);
    actions.append(notice);state.paint();
    return actions;
 }
 function latestRow(k,r){
    const row=node('article',{class:'ar-entry'}),head=node('header');
    const kinds={SENT:words.sent,RECEIVED:words.received,WELCOME_BONUS:words.welcomeBonus,
        LEADER_REFERRAL:words.referralReward,RESERVE:words.nft,SOLD:words.nft};
    head.append(text('strong',kinds[r.kind]||words[k]),text('span',stateLabel(r.status)));
    row.append(head);
    const identifiers=node('div',{class:'ar-identifiers'});
    for(const [label,value] of window.TCMRecordIds.fields(r,words)){
        identifiers.append(text('small',label),window.TCMRecordIds.button(label,value,words));
    }
    if(identifiers.childElementCount)row.append(identifiers);
    const fields=[[words.date,when(r.at)],[words.network,r.network]];
    if(k==='earn'){
        fields.push([words.assetId,r.assetId],[words.vault,r.vault],[words.principal,usd(r.amount)],
            [words.term,r.days+' '+words.days],[words.rate,percent(r.ratePercent)],
            [words.matures,when(r.maturesAt)],[r.settledAt?words.gross:words.expectedProfit,usd(r.gross)]);
        if(r.settledAt)fields.push([words.settled,when(r.settledAt)],[words.debtPaid,usd(r.debt)],
            [words.netProfit,usd(r.net)],[words.totalReturned,usd(r.total)]);
    }else if(k==='salary'){
        fields.push([words.period,r.period],[words.level,r.level],[words.gross,usd(r.gross)],
            [words.debtPaid,usd(r.debt)],[words.net,usd(r.net)]);
    }else if(k==='referral'){
        fields.push([words.principal,usd(r.principal)],[words.yield,usd(r.yield)],[words.total,usd(r.total)],
            [words.net,r.net==null?null:usd(r.net)]);
    }else{
        if(r.amount!=null)fields.push([words.amount,usd(r.amount)]);
        if(r.fee!=null)fields.push([words.feeTax,usd(r.fee)]);
        if(r.net!=null)fields.push([words.net,usd(r.net)]);
        if(r.days!=null)fields.push([words.term,r.days+' '+words.days]);
        if(r.dailyPercent!=null)fields.push([words.dailyRate,percent(r.dailyPercent)]);
        if(r.maturesAt)fields.push([words.matures,when(r.maturesAt)]);
        if(r.assetId)fields.push([words.assetId,r.assetId]);
    }
    listFields(row,fields);
    if(r.recordId)row.append(receiptActions(k,r.recordId));
    return row;
 }
 // Only the button starts a read. Back, translation and guidance rerenders reuse the current page.
 const recordPages=new Map();
 const receiptDrafts=new Map();
 let guidanceFailed=false,earnPanel=null,kycChecked=false;
 const pendingClosure=()=>window.RAM_STATE?.user?.Status==='Pending_Deletion';
 function clearSupportData(){
    for(const page of recordPages.values())page.request?.abort();
    for(const draft of receiptDrafts.values())draft.ctl?.abort();
    receiptDrafts.clear();
    recordPages.clear();guidanceFailed=false;earnPanel=null;kycChecked=false;
    by('ariaManual').replaceChildren();
 }
 function showRecordsPanel(k){
    const page=recordPages.get(k);
    const heading=text('h3',words[k]+' · '+words.latestRecords);
    const status=node('div',{role:'status'}),list=node('div',{class:'ar-entries'});
    article.replaceChildren(heading,status,list);
    if(!page||page.request){status.textContent=words.loading;return;}
    if(page.error)status.textContent=words[page.error];
    else{
        summary(article,k,page.summary);
        if(!page.items.length)status.textContent=words.noRecords;
        for(const r of page.items)list.append(latestRow(k,r));
        article.append(list);
    }
    article.append(button(words.refresh,()=>loadLatest(k),'aria-link'));
 }
 async function loadLatest(k){
    if(!active()||guide.hidden||document.hidden||k!==topic||!catalogue.includes(k))return;
    if(!recordsOpen&&!openRecordsLevel())return;
    if(recordPages.get(k)?.request){showRecordsPanel(k);return;}
    const request=new AbortController(),owner=ctx,page={request};
    recordPages.set(k,page);
    showRecordsPanel(k);
    const timer=setTimeout(()=>request.abort(),12000);
    const current=()=>active()&&ctx===owner&&recordPages.get(k)===page;
    try{
        const response=await fetch(API_BASE_URL+'/support/records?topic='+encodeURIComponent(k)+'&limit=5',{
            headers:{Authorization:'Bearer '+owner.token},cache:'no-store',signal:request.signal
        });
        const result=await response.json();
        if(!current())return;
        if([401,403].includes(response.status)){
            page.error='unavailable';
            return window.handleDashboardAccess?.(response.status,result.message,result.code);
        }
        if(!response.ok||!result.success||result.topic!==k||!Array.isArray(result.items)||
           result.items.length>5||result.items.some(r=>!r||typeof r!=='object')){
            page.error=response.status===429?'wait':'unavailable';return;
        }
        page.items=result.items;page.summary=result.summary;
    }catch{page.error='unavailable';}
    finally{
        clearTimeout(timer);
        page.request=null;
        if(current()&&recordsOpen&&topic===k&&!guide.hidden)showRecordsPanel(k);
    }
 }
 function latestButton(k){
    const control=button(words.latestRecords,()=>loadLatest(k),'aria-link ar-latest');
    control.dataset.records=k;
    return control;
 }
 function maybeGuidance(k){
    if(!pendingClosure() && k && k!=='idTransfer' && k!=='earn' && k!=='login' && k!=='tracking' && !guidance&&!loading&&!guidanceFailed)void refresh();
 }
 let earnReference='',earnSearch=null;
 function earnHelp(){
    if(!earnPanel){
        earnPanel=node('div',{class:'ev-help'});
        earnSearch=window.earnVaults.records(earnPanel,{help:true,initial:earnReference,labels:words,
            contact:id=>openHuman(false,null,id)});
    }else earnSearch.translate(words);
    article.append(earnPanel,button(words.contact,()=>openHuman(false,null,earnSearch.field.value.trim()),'aria-link'));
 }
 function indicators(parent,key){
    if(!guidance)return;
    let fields;
    try{fields=metrics(key,guidance,words);}catch{fields=null;}
    if(!fields)parent.append(text('p',words.unavailable,'aria-safe'));
    else listFields(parent,fields);
    if(key==='salary')requirements(parent,guidance.salary,guidance.partnerTiers);
 }
 function detail(k){
    const heading=text('h3',words[k]);
    heading.prepend(icon(k));
    article.replaceChildren(heading,text('p',words[k+'Help']));
    if(k==='kyc'&&!pendingClosure())article.append(button(words.idTransfer+' →',()=>showTopic('idTransfer'),'aria-link'));
    if(catalogue.includes(k))article.append(latestButton(k));
    if(k==='earn'){earnHelp();return;}
    if(k==='referral')invite();
    if(k==='kyc'&&!pendingClosure()){
        const result=node('p',{role:'status'});
        const displayStatus=()=>{
            const v=guidance?.kyc;
            const policy={DISABLED:words.disabled,OPTIONAL:words.optional,REQUIRED_FOR_WITHDRAWAL:words.required}[v?.mode];
            result.textContent=policy?'KYC · '+policy+' · '+(v.verified?words.verified:words.unverified):words.unavailable;
        };
        const check=button(words.kycStatus,()=>{kycChecked=true;displayStatus();},'aria-link');
        if(kycChecked&&!loading)displayStatus();
        check.disabled=loading;
        article.append(text('p',words.safe,'aria-safe'),check,result);
    }
    if(k==='tracking'||k==='salary')article.append(button(words.check,()=>by('ariaReference').focus(),'aria-link'));
    indicators(article,k);
    if(catalogue.includes(k)&&!pendingClosure()&&!loading&&!guidanceFailed)article.append(button('↻ '+words.refresh,refresh,'aria-link'));
 }
 async function refresh(){
    if(!active()||loading||document.hidden||pendingClosure())return;
    const c=ctx,ctl=policyRequest=new AbortController();
    guidanceFailed=false;loading=true;guidance=null;renderGuide();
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
            loading=false;policyRequest=null;guidanceFailed=!guidance;
            if(active()&&ctx===c)renderGuide();
        }
    }
 }

 function manual(){
    const panel=by('ariaManual');
    const opened=new Set(Array.from(panel.querySelectorAll('details[data-guide][open]'),d=>d.dataset.guide));
    panel.replaceChildren(text('h3',words.userGuide));
    for(const row of helpArticles.filter(([id])=>['analytics','manpower','partners','pending'].includes(id))){
        const [id,,label]=row;
        const item=node('details',{'data-guide':id});
        item.append(text('summary',words[label]));
        showAnswer(item,row);
        item.open=opened.has(id);
        panel.append(item);
    }
    const rate=safeAmount(guidance?.referralYieldPercent);
    for(const key of [...catalogue,'iphone']){
        const entry=node('details',{'data-guide':key});
        const title=words[key]+(key==='referral'&&rate!==null?' · '+rate+'%':'');
        const steps=node('ol');
        const body=key==='referral'&&rate===null?words.referralFallback:
            words[key+'Steps'].replace('{rate}',rate+'%');
        for(const step of body.replace(/([.।])\s+/g,'$1|').split('|'))steps.append(text('li',step));
        entry.append(text('summary',title),steps);
        if(key==='salary'||key==='p2p')showAnswer(entry,helpArticles.find(([id])=>id===(key==='salary'?'salary':'limits')));
        if(key!=='iphone'){
            indicators(entry,key);
            entry.append(button(words[key]+' →',()=>showTopic(key),'aria-link'));
        }
        entry.open=opened.has(key);
        panel.append(entry);
    }
    if(!pendingClosure())panel.append(button(words.refresh,refresh,'aria-link'));
 }
 function receiptCard(output,r,words){
    const complete=['SUCCESS','CONFIRMED','COMPLETED','PAID','CREDITED','RETURNED','DEBT_SETTLED'].includes(r.status);
    const stopped=['REJECTED','CANCELLED','FAILED','REVIEW','REVIEW_REQUIRED','CLAWED_BACK','PURGED','BLOCKED','UNCONFIRMED','REFUNDED','LOCKED'].includes(r.status);
    const status=stateLabel(r.status,words);
    const title={'Salary withdrawal':words.salaryWithdrawal,'Salary to wallet':words.salaryWallet,
        'Salary':words.monthlySalary,'Referral reward':words.referralReward,'Welcome bonus':words.welcomeBonus,
        'P2P sent':words.p2p+' · '+words.sent,'P2P received':words.p2p+' · '+words.received,
        Deposit:words.deposit,Withdrawal:words.withdrawal}[r.type]||words.status;
    const head=text('header','','ar-receipt-head'), details=node('dl'),proof=text('div','','ar-proof');
    head.append(text('strong',title),text('span',status,complete?'ar-good':stopped?'ar-stop':'ar-wait'));
    function copyLine(parent,label,value){
        const row=text('div','','ar-copy');
        const copy=button(words.copyValue,async()=>{
            try{await navigator.clipboard.writeText(value);copy.textContent=words.copiedValue;}
            catch{
                const box=node('input',{readonly:'','aria-label':label});
                box.value=value;row.replaceChildren(box);box.focus();box.select();
            }
        });
        copy.setAttribute('aria-label',words.copyValue+' '+label);
        row.append(text('code',value),copy);parent.append(row);
    }
    copyLine(head,words.orderId,r.orderId);
    const money=v=>typeof v==='string'&&/^\d+(\.\d{1,6})?$/.test(v)?v+' USDT':'—';
    const field=(k,v)=>details.append(text('dt',k),text('dd',v));
    field(words.amount,money(r.amount));
    if(r.network)field(words.network,r.network);
    field(words.feeTax,money(r.fee));
    if(r.deduction!=null&&!/^0(\.0+)?$/.test(r.deduction))field(words.debtPaid,money(r.deduction));
    field(words.net,money(r.net));
    field(words.date,Number.isFinite(r.at)?window.formatDisplayDate(r.at,{timeZone:'Asia/Kolkata',seconds:true,suffix:' IST'}):'—');
    if(r.internal)proof.append(text('strong',words.paidToWallet));
    else if(r.wallet||r.txHash){
        if(r.wallet){proof.append(text('small',words.wallet));copyLine(proof,words.wallet,r.wallet);}
        if(r.txHash){
            proof.append(text('small',words.txId));copyLine(proof,words.txId,r.txHash);
            const url=r.network==='BEP20'&&/^0x[a-f0-9]{64}$/i.test(r.txHash)?'https://bscscan.com/tx/'+r.txHash:
                r.network==='TRC20'&&/^[a-f0-9]{64}$/i.test(r.txHash)?'https://tronscan.org/#/transaction/'+r.txHash:null;
            if(url&&r.explorerUrl===url)proof.append(node('a',{href:url,target:'_blank',rel:'noopener noreferrer'},
                r.network==='BEP20'?'BscScan ↗':'TronScan ↗'));
        }
    }else if(!complete)proof.append(text('small',stopped?words.seeHistory:
        r.status==='MATURED'?words.openReferral:words.tryLater));
    else proof.append(text('small',r.status==='DEBT_SETTLED'?words.applied:words.seeHistory));
    output.replaceChildren(head,details,proof);
 }
 function bindLookup({form,field,output,submit,session,labels,auth,base,quickButtons=[],earnLookup,localized=()=>false}){
    let controller=null,redraw=null;
    function paint(render){redraw=render;render(labels());}
    const hint=key=>paint(w=>{output.textContent=w[key];});
    function reset(){
        redraw=null;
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
        redraw=null;output.hidden=false;
        if(!quick&&(!/^[a-z0-9:_-]{3,160}$/i.test(reference)||/^(otp|password|mnemonic|seed|private.?key|2fa|token)[:-]/i.test(reference))){
            hint('invalid');return;
        }
        const ctl=controller=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
        const current=()=>session()===ctx&&controller===ctl&&field.value.trim()===reference&&!document.hidden;
        busy(true);hint('loading');
        try{
            const resp=await fetch(base+'/support/lookup',{method:'POST',headers:{Authorization:'Bearer '+ctx.token,'Content-Type':'application/json'},
                body:JSON.stringify(quick?{quick}:{reference}),cache:'no-store',signal:ctl.signal});
            const result=await resp.json();
            if(!current())return;
            if([401,403].includes(resp.status)){reset();auth(resp.status,result.message,result.code);return;}
            if(resp.ok&&result.success&&result.found&&result.receipt){
                paint(w=>receiptCard(output,result.receipt,w));return;
            }
            if(resp.ok&&result.success&&typeof result.reply==='string'){
                paint(w=>{
                    output.textContent=!localized()?result.reply:result.found===false?w.noMatch:
                        w['status_'+result.status]||w.seeHistory;
                });
            }else hint(resp.status===429?'wait':resp.status===400?'invalid':'unavailable');
        }catch{if(current())hint('unavailable');}
        finally{clearTimeout(timer);if(ctl===controller){busy(false);controller=null;}}
    }
    reset.translate=()=>{if(!output.hidden&&session())redraw?.(labels());};
    return reset;
 }
 const resetLookup=bindLookup({form:by('ariaCheck'),field:by('ariaReference'),output:by('supportAccountLookup'),
    submit:by('ariaCheckButton'),quickButtons:by('ariaQuick').querySelectorAll('[data-quick]'),session:()=>active()&&!guide.hidden?ctx:null,labels:()=>words,localized:()=>language.code!=='en',
    auth:(...a)=>window.handleDashboardAccess?.(...a),base:API_BASE_URL,earnLookup:reference=>{
      showTopic('earn');if(earnSearch){earnSearch.field.value=reference;earnSearch.submit();}
    }});
 by('ariaTopicsTab').onclick=()=>showTopic(null);
 by('ariaGuideTab').onclick=()=>showTopic('manual');
 by('ariaMore').onclick=()=>{expanded=!expanded;home();};
 backButton.onclick=()=>navigation.back();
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
    if(e.key==='Escape'){e.preventDefault();if(navigation.depth())navigation.back();else window.closeSupportChat();return;}
    if(e.key!=='Tab')return;
    const list=Array.from(modal.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),summary,a[href]')).filter(el=>el.getClientRects().length);
    if(!list.includes(document.activeElement)||document.activeElement===(e.shiftKey?list[0]:list.at(-1))){
        e.preventDefault();(e.shiftKey?list.at(-1):list[0])?.focus();
    }
 });
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();void window.sendUserSupportMessage();}});

 let ctx=null,version=0,loadVersion=0,controller=null,rows=new Map(),cursor=null,picture='',busy=false,liveRevision=0,sendController=null;
 let selectedTicket=null,activeTicket=null,currentConversation=null,viewConversation=null,newDraft=false,ready=false,ticketCursor=null,ticketVersion=0;
 let ticketHistoryLoaded=false,ticketHistoryLoading=false,ticketRequest=null;
 let streamController=null,streamTimer=null,streamVersion=0,streamAttempt=0,streamOnline=false;
 function stopStream(){++streamVersion;streamController?.abort();streamController=null;clearTimeout(streamTimer);streamTimer=null;streamOnline=false;}
 function applyStreamEvent(data){
  if(!valid())return;++liveRevision;
  if(Object.hasOwn(data,'conversation')){const c=data.conversation;if(c&&currentConversation&&c.ticketId===currentConversation.ticketId&&c.revision<currentConversation.revision)return;currentConversation=c;activeTicket=data.activeTicketId||null;if(c){ticketRows.set(c.ticketId,c);drawTickets();}if(!newDraft&&selectedTicket&&selectedTicket!==activeTicket){paintStatus();pendingUI();render();}if(!newDraft&&(!selectedTicket||selectedTicket===activeTicket)){selectedTicket=c?.ticketId||null;viewConversation=c;ready=true;paintStatus();pendingUI();render();}}
  if(Array.isArray(data.items)){
   const op=saved(),confirmed=op&&data.items.find(m=>m.sender==='user'&&m.requestId===op.requestId);
   if(confirmed){acknowledge(op);if(newDraft&&op.newTicket){newDraft=false;selectedTicket=data.ticketId;viewConversation=currentConversation;ready=true;}if(input.value.trim()===op.message)input.value='';if(picture===op.image)media?.clear();paintStatus();pendingUI();}
  }
  if(Array.isArray(data.items)&&!newDraft&&data.ticketId===selectedTicket){if(data.initial){
     const linked=rows.get(unreadReply()?.id);
     rows.clear();cursor=data.nextCursor;
     if(linked?.ticketId===selectedTicket)rows.set(linked.id,linked);
   }else if(!cursor)cursor=data.nextCursor;for(const m of data.items)if(m.ticketId===selectedTicket)rows.set(m.id,m);render();resumeSaved();}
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
 const notice=node('p',{class:'s5-notice',role:'status'}),more=button('Load earlier messages',()=>load(true)),status=node('p',{class:'s5-notice'}),order=node('input',{maxlength:'160',placeholder:'Order ID reference (optional)','aria-label':'Support Order ID reference'}),send=button('Send',()=>sendUserSupportMessage()),retry=button('Retry saved message',()=>sendSaved());
 input.maxLength=4000;input.placeholder=words.message;
 const compose=input.parentElement;compose.classList.add('s5-user-compose');
 const media=window.TCMSupportMedia?.composer(path=>{picture=path;});
 const inputLine=node('div',{class:'s5-input-line sm-line'});
 inputLine.append(input,send);compose.replaceChildren(inputLine,retry);
 if(media)inputLine.before(media.bar);
 box.before(notice,more);more.hidden=true;retry.hidden=true;
 const ticketSelect=node('select',{size:'6','aria-label':'Ticket history',class:'s43-ticket-list'}),ticketBar=node('dialog',{id:'supportTicketDrawer',class:'s43-drawer','aria-labelledby':'supportDrawerTitle'}),newButton=button('+ New Ticket',()=>{beginNew();closeDrawer();}),ticketMore=button('Older tickets',()=>loadTickets(!!ticketCursor));
 const connection=node('p',{class:'s43-connection',role:'status'}),drawerTitle=node('h3',{id:'supportDrawerTitle'},'Your support tickets'),drawerClose=button('← Back to chat',()=>closeDrawer()),ticketRef=button('No active ticket',async()=>{
  const id=currentConversation?.ticketId;if(!id)return;
  try{await navigator.clipboard.writeText(id);ticketRef.textContent=words.copiedValue;}catch{copyValue.hidden=false;copyValue.value=id;copyValue.focus();copyValue.select();}
 }),copyValue=node('input',{readonly:'readonly','aria-label':'Ticket reference — select and copy'}),menu=button('☰',()=>{if(!ticketBar.open&&navigation.push()){if(!ticketHistoryLoaded)void loadTickets();drawTickets();motionAPI?motionAPI.openDialog(ticketBar):ticketBar.showModal();menu.setAttribute('aria-expanded','true');drawerClose.focus();}},'s43-menu');
 copyValue.hidden=true;menu.setAttribute('aria-label','Open ticket menu');menu.setAttribute('aria-controls','supportTicketDrawer');menu.setAttribute('aria-expanded','false');
 const drawerHint=node('p',{class:'s43-hint'},'Finish your active conversation before starting another ticket.');
 const category=node('select',{'aria-label':'Ticket category'});
  const categoryKeys={General:'general',Deposit:'deposit',Withdrawal:'withdrawal',P2P:'p2p','NFT Trading':'nft',
    Staking:'staking','NFT Earn':'earnTitle',Salary:'monthlySalary',Referral:'referral',Account:'account'};
  const categoryName=kind=>words[categoryKeys[kind]]||kind;
  for(const kind of Object.keys(categoryKeys))
    category.append(node('option',{value:kind},kind));
  const routing=node('div',{class:'aria-routing'});
  order.placeholder='Order ID (optional)';order.autocomplete='off';
  routing.append(category,order);compose.prepend(routing);
  category.onchange=()=>{order.value='';};

 ticketBar.append(drawerClose,drawerTitle,ticketRef,copyValue,node('h4',{},'History'),ticketSelect,ticketMore,newButton,drawerHint,connection);
 chat.append(ticketBar);
 const motionAPI=window.DashboardMotion;
 if(motionAPI){
    motionAPI.prepare(ticketBar);motionAPI.controls(ticketBar,()=>window.closeSupportChat());
    ticketBar.querySelector('.dm-foot')?.setAttribute('data-word','closeWindow');
 }
 by('ariaChatState').append(status,menu);status.className='s43-status';status.setAttribute('aria-live','polite');
 const adminBanner=node('p',{class:'s43-admin-banner',role:'status'});adminBanner.hidden=true;compose.before(adminBanner);
 function closeDrawer(restore=true){
    if(!ticketBar.open)return;
    if(restore)return navigation.back();
    motionAPI?.reset(ticketBar);ticketBar.close();
    menu.setAttribute('aria-expanded','false');copyValue.hidden=true;
 }
 ticketBar.addEventListener('click',e=>{const r=ticketBar.getBoundingClientRect();if(e.target===ticketBar&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))closeDrawer();});
 ticketBar.addEventListener('close',()=>{if(valid())observeIncoming([...rows.values()].sort(compareMessages));menu.setAttribute('aria-expanded','false');if(valid())menu.focus();});
 ticketBar.addEventListener('cancel',event=>{event.preventDefault();event.stopImmediatePropagation();closeDrawer();},true);
 const editUnsent=button('Edit unsent message',()=>{const op=saved();if(!op||!sendError||busy)return;if(!pending.clear(key(ctx),op))return;input.value=op.message;order.value=op.orderId;category.value=op.category||'General';media?.clear(op.image);sendError='';editUnsent.hidden=true;pendingUI();render();input.focus();});
 editUnsent.hidden=true;compose.before(editUnsent);
 function choose(id){++version;controller?.abort();selectedTicket=id;
    const alert=unreadReply();replyTarget=alert?.ticketId===id?alert.id:null;
    newDraft=false;ready=false;rows.clear();cursor=null;media?.clear();input.value='';order.value='';category.value='General';render();pendingUI();void load();}
 ticketSelect.addEventListener('change',()=>{choose(ticketSelect.value);closeDrawer();});
 function beginNew(){if(!valid()||busy||saved()||pendingState().blocked||currentConversation&&!isClosed(currentConversation))return;++version;controller?.abort();newDraft=true;ready=true;selectedTicket=null;viewConversation=null;rows.clear();cursor=null;media?.clear();input.value='';order.value='';category.value='General';render();paintStatus();pendingUI();input.focus();}

 function paintStatus(){
    const c=viewConversation,closed=isClosed(c)||!!selectedTicket&&selectedTicket!==activeTicket;
    const waiting=c?.adminWaiting===true&&!closed;
    status.textContent=!ready?words.loading:closed?words.closed:waiting?words.waiting:words.contact;
    if(ready&&c?.category){
        const reference=!closed&&!waiting&&c.orderId?shortTicket(c.orderId):status.textContent;
        status.textContent=categoryName(c.category)+' · '+reference;
    }
    status.dataset.mode=closed?'resolved':'human';
    adminBanner.hidden=closed||!ready;adminBanner.textContent=words.safe;
    drawerHint.hidden=!currentConversation||isClosed(currentConversation);
    ticketRef.textContent=currentConversation?.ticketId?shortTicket(currentConversation.ticketId)+' · '+words.copyValue:words.noActiveTicket;
    ticketRef.disabled=!currentConversation?.ticketId;
 }
 function shortTicket(id){return id?.length>18?id.slice(0,10)+'…'+id.slice(-4):id||'Ticket';}
 function drawTickets(){ticketSelect.replaceChildren();for(const c of ticketRows.values())ticketSelect.append(node('option',{value:c.ticketId},(unreadReply()?.ticketId===c.ticketId?'● ':'')+shortTicket(c.ticketId)+' · '+(c.category?categoryName(c.category)+' · ':'')+(isClosed(c)?words.closed:words.status_ACTIVE)));ticketSelect.value=selectedTicket||'';ticketMore.hidden=!ticketCursor;
    if(!ticketRows.size)ticketSelect.append(node('option',{disabled:'',value:''},ticketHistoryLoaded?words.noTickets:words.loading));
 }
 async function loadTickets(older=false){if(!valid()||ticketHistoryLoading||older&&!ticketCursor)return;ticketHistoryLoading=true;const c=ctx,v=++ticketVersion,ctl=ticketRequest=new AbortController();try{const response=await fetch(API_BASE_URL+'/support/tickets'+(older?'?before='+encodeURIComponent(ticketCursor):''),{headers:{Authorization:'Bearer '+c.token},cache:'no-store',signal:ctl.signal}),r=await response.json();if(!valid()||v!==ticketVersion)return;if(!response.ok||!r.success)throw Error(r.message||'Ticket list unavailable.');ticketHistoryLoaded=true;if(!older)ticketRows.clear();for(const t of r.items)ticketRows.set(t.ticketId,t);ticketCursor=r.nextCursor;drawTickets();}catch(e){if(valid()&&v===ticketVersion){notice.textContent=words.unavailable;connection.textContent=words.unavailable;ticketMore.hidden=false;}}finally{if(v===ticketVersion)ticketHistoryLoading=false;}}
 const context=()=>{const s=window.dashboardSession,uid=localStorage.getItem('uid'),token=localStorage.getItem('token');return s?.verified&&!s.closed&&!s.blocked&&uid&&token?{uid,token,epoch:s.epoch}:null;};
 const same=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.token===b.token&&a.epoch===b.epoch;

 // This workflow is separate from the ticket transport. Private evidence and
 // leader notes stay in the current view, never in history or saved drafts.
 let transferView,accountView;
 function teamView(root,account=false){
    const owner=context(),body=node('div',{class:'team-body'}),notice=node('small',{role:'status'});
    const current=()=>!closed&&same(owner,context());
    let data,lastLanguage,closed=false,busy=false,received=0,clock;
    const inbox=node('section',{class:'team-body team-inbox'});
    const labels=()=>account?languages[0].words:words;
    const now=()=>data.serverNow+performance.now()-received;
    const action=(label,run)=>button(label,run,'team-button');
    const refresh=action(labels().refresh,()=>load());
    root.replaceChildren(body,notice,refresh);
    function close(){
        closed=true;clearTimeout(clock);root.replaceChildren();
    }
    async function load(command=null,before='',afterOffer=''){
        if(!current()||busy)return;
        busy=true;body.inert=true;refresh.disabled=true;notice.textContent=labels().loading;
        try{
            if(command){
                const result=await window.dashboardRequest('/team-switch/action','POST',command);
                if(!current())return;
                if(!result.success){
                    notice.textContent=result.message||labels().unavailable;
                    if(result.outcomeUnknown){clearTimeout(clock);data=null;body.replaceChildren();}
                    return;
                }
                if(command.action==='note'){
                    const member=data.departed.find(d=>d.id===command.id);
                    if(member)member.note=command.note;
                    notice.textContent=labels().teamSaved;
                    return;
                }
                if(command.action==='payDue')void window.fetchWalletData?.(true);
                clearTimeout(clock);data=null;body.replaceChildren();
                window.showToast?.(labels().teamSaved);
            }
            const query=afterOffer?'?afterOffer='+encodeURIComponent(afterOffer):before?'?before='+encodeURIComponent(before):'';
            const result=await window.dashboardRequest('/team-switch'+query);
            if(!current())return;
            if(!result.success){notice.textContent=result.message||labels().unavailable;return;}
            received=performance.now();
            if(afterOffer){
                // Update only the leader list so notes and authorization drafts stay intact.
                data.serverNow=result.serverNow;
                data.nextOffer=result.nextOffer;
                const seen=new Set(data.requests.map(r=>r.id));
                data.requests=data.requests.filter(r=>r.role!=='leader'||r.leaderDeadline>result.serverNow);
                for(const r of result.requests){
                    if(r.role==='leader'&&!seen.has(r.id)){data.requests.push(r);seen.add(r.id);}
                }
                notice.textContent='';
                renderInbox(labels());
                return;
            }
            if(before)result.departed=[...data.departed,...result.departed];
            data=result;
            notice.textContent='';
            render();
        }catch{
            if(current())notice.textContent=labels().unavailable;
        }finally{
            busy=false;body.inert=false;refresh.disabled=false;
        }
    }
    function feePanel(w,locked){
        const fee=data.fee,card=node('section',{class:'team-card team-payment'});
        const signal=text('span',w.teamExternal+' · '+(data.enabled?'ON':'OFF'),'team-label');
        if(locked){
            const counter=text('strong','','team-counter');
            if(fee)card.append(signal);
            card.append(counter,text('small',w.teamUnlock+' · '+when(data.lockUntil)),text('small',w.teamLock));
            function tick(){
                if(!current()||!data)return;
                const seconds=Math.max(0,Math.ceil((data.lockUntil-now())/1000));
                const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds/60)%60;
                counter.textContent=[hours,minutes,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
                if(!seconds&&!busy){void load();return;}
                clock=setTimeout(tick,1000);
            }
            tick();
        }
        // Legacy locks carry no charge. Only an explicit fee record can authorize payment.
        if(!fee)return card;
        const external=fee.status==='EXTERNAL_PAID',settled=external||fee.status==='AUTO_DEDUCTED';
        if(settled){
            card.append(text('span',external?w.teamInstant:w.status_PAID,'team-label'),
                text('strong',external?w.teamReceipt:w.teamFeeDebit),text('div','10 USDT','team-counter'),
                text('small',w.teamPaid),text('small',when(fee.paidAt)));
        }else if(fee.status==='PENDING_FEE_DUE'){
            card.append(text('strong',w.teamIneligible+' · 10 USDT'),text('small',w.teamDueInfo),text('small',w.teamLate));
            const confirm=action(w.teamDuePay,()=>{
                if(current()&&window.confirm(w.teamDuePay+'?'))return load({action:'payDue',id:fee.id,consent:true});
            });
            card.append(confirm);
        }else if(fee.status==='PENDING_VERIFICATION'){
            card.append(text('strong',w.teamVerification),text('small',when(fee.submittedAt)));
        }else if(locked&&fee.status==='LOCKED'){
            card.append(text('strong',w.teamFee));
            if(fee.reason)card.append(text('small',fee.reason));
            if(data.enabled){
                const info=node('details',{class:'team-entry'});
                const form=node('form',{class:'team-proof',autocomplete:'off'});
                const network=node('select',{'aria-label':w.network});
                for(const net of ['BEP20','TRC20'])network.append(node('option',{value:net},net));
                const hash=node('input',{required:'',maxlength:66,spellcheck:'false',autocapitalize:'off','aria-label':w.blockchainHash});
                const consent=node('input',{type:'checkbox',required:''}),label=node('label',{class:'team-consent'});
                label.append(consent,text('span',w.teamPaidConsent));
                form.append(text('small',w.teamAddress),text('small',w.network),network,text('small',w.blockchainHash),hash,label,
                    node('button',{class:'team-button',type:'submit'},w.teamPay));
                form.addEventListener('submit',e=>{
                    e.preventDefault();
                    if(!current()||busy||!consent.checked)return;
                    if(now()>=data.lockUntil)return load();
                    const reference=hash.value.trim();
                    if(!(network.value==='BEP20'?/^0x[a-f0-9]{64}$/i:/^[a-f0-9]{64}$/i).test(reference)){
                        notice.textContent=w.teamInvalid;hash.focus();return;
                    }
                    void load({action:'fee',id:fee.id,reference,network:network.value,consent:true});
                });
                info.append(text('summary',w.teamInstant+' · 10 USDT'),form);
                card.append(text('small',w.teamEarly),info);
            }
            card.append(text('small',w.teamLate));
        }else card.append(text('small',w.status_PROCESSING));
        if(external||fee.status==='PENDING_VERIFICATION'){
            card.append(text('small',w.blockchainHash+' · '+fee.network),text('code',fee.reference));
        }
        card.append(text('small',fee.orderId?w.orderId:w.recordId),text('code',fee.orderId||fee.id));
        return card;
    }
    const feePending=()=>['PENDING_VERIFICATION','PENDING_FEE_DUE','LOCKED'].includes(data.fee?.status);
    function decision(r,w){
        const card=node('section',{class:'team-card'}),pending=r.status==='PENDING';
        card.append(text('strong',r.sourceUid+' → '+r.targetUid),text('small',stateLabel(r.status==='DECLINED'?'REJECTED':r.status,w)+' · '+when(r.createdAt)));
        if(!pending)return card;
        const respond=(name,label)=>card.append(action(label,()=>load({action:name,id:r.id})));
        if(r.role==='downline'){
            card.append(text('small',w.teamBy+' · '+when(r.choiceDeadline)),
                text('small',w.teamChoice),text('small',w.teamLock));
            if(r.choice||now()>=r.choiceDeadline||data.lockUntil>now()||!data.remaining||feePending())card.append(text('strong',r.choice==='FOLLOW'?w.teamFollow:w.teamStay));
            if(now()<r.choiceDeadline){
                if(r.choice!=='STAY')respond('stay',w.teamStay);
                if(r.choice!=='FOLLOW'&&data.lockUntil<=now()&&data.remaining>0&&!feePending()){
                    const consent=node('input',{type:'checkbox'}),label=node('label',{class:'team-consent'});
                    const follow=action(w.teamFollow,()=>{
                        if(!consent.checked||now()>=r.choiceDeadline)return;
                        return load({action:'follow',id:r.id,consent:true,feeVersion:1});
                    });
                    label.append(consent,text('span',w.teamFollowFee));
                    follow.disabled=true;
                    consent.addEventListener('change',()=>{follow.disabled=!consent.checked;});
                    card.append(text('small',w.teamFee));
                    if(data.enabled)card.append(text('small',w.teamEarly));
                    card.append(label,follow);
                }
            }
        }else{
            card.append(text('small',r.leaderAccepted?w.teamApproved:w.teamBy+' · '+when(r.leaderDeadline)));
            if(r.role==='leader'&&!r.leaderAccepted&&now()<r.leaderDeadline){
                respond('accept',w.teamAccept);respond('decline',w.teamDecline);
            }
            if(r.role==='source'){
                if(r.committing)card.append(text('small',w.status_PROCESSING+(r.processed!=null?' · '+r.processed+' / '+r.affectedCount:'')));
                else {
                    if(r.ownerDeadline)card.append(text('small',w.teamOwnerDeadline+' · '+when(r.ownerDeadline)));
                    respond('cancel',w.teamCancel);
                }
            }
        }
        return card;
    }
    function renderInbox(w){
        const leaders=data.requests.filter(r=>r.role==='leader');
        inbox.replaceChildren(text('strong',w.teamInbox+' · '+leaders.length+(data.nextOffer?'+':'')));
        for(const r of leaders)inbox.append(decision(r,w));
        if(data.nextOffer)inbox.append(action(w.teamMoreOffers,()=>load(null,'',data.nextOffer)));
    }
    function requestForm(w){
        const form=node('form',{class:'team-card',autocomplete:'off'});
        const target=node('input',{maxlength:80,required:'',autocapitalize:'characters','aria-label':w.teamTarget});
        const evidence=node('textarea',{rows:3,required:'',minlength:10,maxlength:500,spellcheck:'false','aria-label':w.teamReason});
        const consent=node('input',{type:'checkbox',required:''}),label=node('label',{class:'team-consent'});
        label.append(consent,text('span',w.teamConsent));
        form.append(text('strong',w.teamTarget),target,text('small',w.teamReason),evidence,text('small',w.teamLock),
            text('small',w.teamFee),text('small',w.teamEarly),label,
            node('button',{class:'team-button',type:'submit'},w.teamApply));
        form.addEventListener('submit',e=>{
            e.preventDefault();
            if(!consent.checked||!target.value.trim()){target.focus();return;}
            if(Array.from(evidence.value.trim()).length<10){notice.textContent=w.teamReason;evidence.focus();return;}
            void load({action:'request',targetUid:target.value.trim(),evidence:evidence.value.trim(),consent:true,feeVersion:1});
        });
        return form;
    }
    function departures(){
        const group=node('details',{class:'team-card'});
        group.append(text('summary','Departed Members · '+data.departed.length+(data.nextDeparted?'+':'')));
        if(!data.departed.length)group.append(text('small','No departures recorded.'));
        else group.append(text('small','Private notes are visible only to you. Up to 500 characters each.'));
        for(const d of data.departed){
            const note=node('textarea',{rows:2,maxlength:500,autocomplete:'off',spellcheck:'false','aria-label':'Private note for '+d.uid});
            note.value=d.note||'';
            group.append(text('strong',d.uid),text('small',when(d.at)),note,
                action('Save private note',()=>load({action:'note',id:d.id,note:note.value.trim()})));
        }
        if(data.nextDeparted)group.append(action('Show more',()=>load(null,data.nextDeparted)));
        return group;
    }
    function render(){
        if(!current()||!data)return;
        clearTimeout(clock);
        const w=labels(),locked=data.lockUntil>now();
        lastLanguage=w;
        refresh.textContent=w.refresh;
        body.replaceChildren(text('h3',w.idTransfer));
        if(!account){
            body.append(text('strong',w.teamLeft+' · '+data.remaining+' / 2'));
            if(!locked)body.append(text('span',w.teamExternal+' · '+(data.enabled?'ON':'OFF'),'team-label'));
        }
        if(!data.enabled){
            if(data.nextOffer||data.requests.some(r=>r.status==='PENDING'))body.append(text('small',w.teamPaused));
            else if(!locked&&!data.fee)body.append(text('small',w.paused));
        }
        if(locked||data.fee)body.append(feePanel(w,locked));
        if(!account)body.append(text('p',w.teamRule),text('small',w.teamClock));
        if(data.requests.some(r=>r.role==='downline'))body.append(text('strong',w.teamDecisions));
        for(const r of data.requests){
            if(r.role!=='leader'&&(!account||r.status==='PENDING'))body.append(decision(r,w));
        }
        if(data.nextOffer||data.requests.some(r=>r.role==='leader')){
            renderInbox(w);
            body.append(inbox);
        }
        if(account){
            if(data.departed.length)body.append(text('small','Latest departure · '+data.departed[0].uid+' · '+when(data.departed[0].at)));
            body.append(departures());
        }else if(data.enabled&&!locked&&!feePending()&&data.remaining>0&&!data.requests.some(r=>r.role==='source'&&['PENDING','QUEUED','PROCESSING'].includes(r.status))){
            body.append(requestForm(w));
        }
    }
    void load();
    return {close,translate(){if(lastLanguage!==labels())render();}};
 }
 window.teamAccount={
    open(){
        accountView?.close();
        if(context()&&!pendingClosure())accountView=teamView(by('teamAccount'),true);
    },
    close(){accountView?.close();accountView=null;}
 };
 window.socket?.on('team_switch_changed',event=>{
    if(!context())return;
    const message=event?.kind==='departed'?'Team changed. Review Departed Members in Account Info.':
        event?.kind==='invite'?'ID transfer decision requested. Open Account Info.':'Team switch updated. Check Account Info.';
    window.showToast?.(message);
 });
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
  compose.hidden=!writable;input.disabled=order.disabled=category.disabled=!writable||busy;
  newButton.disabled=!ready||busy||st.blocked||!!st.op||!!currentConversation&&!isClosed(currentConversation);newButton.hidden=newDraft;
  ticketSelect.disabled=busy;send.disabled=!writable||busy||st.blocked||!!st.op;send.textContent=busy?'…':st.op?'…':'➜';send.setAttribute('aria-label',busy?'Sending message':st.op?'Message pending':words.send);if(media)media.disabled=send.disabled;paintStatus();
  if(st.blocked)notice.textContent=st.problem;
  else if(st.op)notice.textContent=sendError|| (busy?'Sending your message…':navigator.onLine===false?'Offline. Your message is saved.':'Your message is saved. Delivery will be checked automatically.');
 }
 // The receipt clock belongs to the opposite participant. Only persisted messages get ticks.
 function receiptTick(row,receipt){
    const state=row.timestamp>0&&row.timestamp<=receipt?.lastReadAt?'read':
        row.timestamp>0&&row.timestamp<=receipt?.lastDeliveredAt?'delivered':'sent';
    const label=state==='read'?words.msgSeen:state==='delivered'?words.msgDelivered:words.sent;
    return node('span',{class:'support-tick','data-delivery-state':state,role:'img',title:label,'aria-label':label},state==='sent'?'✓':'✓✓');
 }
 const confirmations=new Set();
 let readObserver=null;
 async function confirmSupport(ticketId,id,state){
    const c=context();
    if(!c||!id||!ticketId||!/^ADMIN-[a-f0-9]{64}$/.test(id))return;
    const key=[c.uid,c.epoch,ticketId,id,state].join(':');
    if(confirmations.has(key)||confirmations.has([c.uid,c.epoch,ticketId,id,'read'].join(':')))return;
    confirmations.add(key);
    if(confirmations.size>100)confirmations.delete(confirmations.values().next().value);
    try{
        const r=await fetch(API_BASE_URL+'/support/ack',{method:'POST',headers:{Authorization:'Bearer '+c.token,
            'Content-Type':'application/json'},body:JSON.stringify({ticketId,id,state}),cache:'no-store'});
        const result=r.ok&&await r.json();
        if(!result?.success){confirmations.delete(key);return;}
        if(state==='read'&&same(c,context()))window.TCMAnnouncements?.seenSupport?.(ticketId,id,result.supportReply);
    }catch{confirmations.delete(key);}
 }
 // Receiving the private bell is delivery. It is never evidence that the thread was read.
 window.TCMSupportDelivered=reply=>void confirmSupport(reply.ticketId,reply.id,'delivered');
 function observeIncoming(rendered){
    readObserver?.disconnect();readObserver=null;
    const eligible=()=>selectedTicket===activeTicket||selectedTicket===window.TCMAnnouncements?.unreadReply?.()?.ticketId;
    if(!valid()||document.hidden||!selectedTicket||!eligible())return;
    const incoming=rendered.filter(m=>m.sender==='admin'&&m.ticketId===selectedTicket&&m.timestamp>0);
    const latest=incoming.at(-1);
    if(!latest)return;
    const ticket=selectedTicket, prior=viewConversation?.receipts?.user;
    if(!(latest.timestamp<=prior?.lastDeliveredAt))void confirmSupport(ticket,latest.id,'delivered');
    function seen(message){
        if(!valid()||ticket!==selectedTicket||!eligible()||ticketBar.open||document.hidden)return;
        if(!(message.timestamp<=prior?.lastReadAt)||window.TCMAnnouncements?.unreadReply?.()?.id===message.id)
            void confirmSupport(ticket,message.id,'read');
    }
    const visible=new Map();
    if(typeof IntersectionObserver==='function'){
        const observer=new IntersectionObserver(entries=>{
            if(observer!==readObserver)return;
            for(const e of entries){
                if(e.isIntersecting&&e.intersectionRect.height>0)visible.set(e.target,rows.get(e.target.dataset.messageId));
                else visible.delete(e.target);
            }
            const latestVisible=[...visible.values()].filter(Boolean).sort(compareMessages).at(-1);
            if(latestVisible)seen(latestVisible);
        });
        readObserver=observer;
        for(const n of box.children)if(rows.get(n.dataset.messageId)?.sender==='admin')observer.observe(n);
    }else if(box.clientHeight&&box.scrollHeight-box.scrollTop-box.clientHeight<2)seen(latest);
 }
 function render(older=false){
  const h=box.scrollHeight,top=box.scrollTop,nearBottom=h-top-box.clientHeight<70;box.replaceChildren();
  const rendered=[...rows.values()].sort(compareMessages),op=saved();
  for(const row of rendered){const n=bubble(row);if(row.sender==='user')n.append(receiptTick(row,viewConversation?.receipts?.admin));box.append(n);}
  if(op&&(op.ticketId===selectedTicket||op.newTicket&&newDraft)&&!rendered.some(m=>m.requestId===op.requestId)){
   const n=bubble({id:'pending-'+op.requestId,sender:'user',message:op.message,orderId:op.orderId,timestamp:null});
   // The draft has no verified media type until the server binds it. Never prefetch it as a photo.
   if(op.image)n.append(node('small',{},'📎'));
   n.append(node('small',{'data-delivery-state':sendError?'failed':'pending'},sendError|| (busy?'Sending…':'Pending delivery')));box.append(n);
  }
  if(!box.children.length)box.append(node('p',{class:'s5-notice'},words.empty));
  observeIncoming(rendered);
  if(older)box.scrollTop=box.scrollHeight-h+top;else if(nearBottom)box.scrollTop=box.scrollHeight;more.hidden=!cursor;
  revealReply();
 }
 async function load(older=false,refresh=false){if(!valid()||older&&!cursor)return;controller?.abort();controller=new AbortController();const c=ctx,gen=version,v=++loadVersion,events=liveRevision;notice.textContent='';try{const response=await fetch(API_BASE_URL+'/support/messages?uid='+encodeURIComponent(c.uid)+(selectedTicket?'&ticketId='+encodeURIComponent(selectedTicket):'')+(replyTarget&&!older?'&replyId='+encodeURIComponent(replyTarget):'')+(older?'&before='+encodeURIComponent(cursor):''),{headers:{Authorization:'Bearer '+c.token},cache:'no-store',signal:controller.signal}),r=await response.json();if(!valid()||gen!==version||v!==loadVersion)return;if(response.status===401||response.status===403)window.handleDashboardAccess?.(response.status,r.message,r.code);if(!response.ok||!r.success)throw new Error(r.message||'Support unavailable.');if(events!==liveRevision&&r.conversation?.ticketId!==activeTicket&&(!selectedTicket||selectedTicket===activeTicket))return;if(!older&&!refresh&&events===liveRevision)rows.clear();for(const m of r.items||r.data)rows.set(m.id,m);
    if(r.linkedReply?.id===replyTarget&&r.linkedReply?.sender==='admin'&&r.linkedReply.ticketId===selectedTicket)rows.set(replyTarget,r.linkedReply);
    if(!refresh)cursor=r.nextCursor;if(!currentConversation||!r.conversation||r.conversation.revision>=currentConversation.revision)activeTicket=r.activeTicketId;selectedTicket=r.conversation?.ticketId||null;viewConversation=selectedTicket===currentConversation?.ticketId&&currentConversation.revision>r.conversation.revision?currentConversation:r.conversation;ready=true;if(!selectedTicket&&!activeTicket)newDraft=true;if(selectedTicket===activeTicket||!activeTicket)currentConversation=viewConversation;
    if(!refresh&&!older&&viewConversation?.category){
      category.value=viewConversation.category;
      if(category.value==='NFT Earn')order.value=viewConversation.orderId||'';
    }
    // Lay out the composer before positioning a deep link, especially in landscape.
    notice.textContent='';pendingUI();render(older);resumeSaved();}catch(e){if(e.name!=='AbortError'&&gen===version&&valid())notice.textContent=e.message;}}

 function stopChat(){
    readObserver?.disconnect();readObserver=null;
    closeDrawer(false);stopStream();clearTimeout(resendTimer);resendTimer=null;sendError='';
    sendController?.abort();sendController=null;busy=false;
    ++version;++loadVersion;controller?.abort();rows.clear();cursor=null;
    replyTarget=null;selectedTicket=activeTicket=null;currentConversation=viewConversation=null;ready=false;newDraft=false;
    ticketRows.clear();ticketSelect.replaceChildren();ticketCursor=null;
    ticketHistoryLoaded=ticketHistoryLoading=false;++ticketVersion;ticketRequest?.abort();ticketRequest=null;
    compose.hidden=true;media?.clear();input.value='';order.value='';category.value='General';
    notice.textContent='';reset.hidden=true;status.textContent='';box.replaceChildren();
    more.hidden=true;retry.hidden=true;closeImages();adminBanner.hidden=true;
    copyValue.value='';connection.textContent='';chat.hidden=true;resendAttempt=streamAttempt=0;
 }
 function leave(){
    transferView?.close();transferView=null;
    navigation.end();recordsOpen=false;clearSupportData();
    stopChat();resetLookup();by('ariaReference').value='';
    policyRequest?.abort();policyRequest=null;guidance=null;loading=false;
    window.visualViewport?.removeEventListener('resize',fitViewport);
    window.visualViewport?.removeEventListener('scroll',fitViewport);
    window.supportChatOpen=false;window.supportChatVersion=(window.supportChatVersion||0)+1;
    ctx=null;topic=null;earnSearch=null;earnReference='';article.replaceChildren();by('ariaBanner').replaceChildren();
    closeButton.style.translate='';expanded=moreLanguages=false;
    helpQuery='';helpCategory='all';helpExpanded=false;
    by('helpLibrary')?.remove();by('ariaManual').replaceChildren();
 }
 async function openHuman(tickets,replyTicket,linkedEarn,replyId){
    if(!active()||!chat.hidden||!navigation.push())return;
    resetLookup();guide.hidden=true;chat.hidden=false;pendingUI();
    const generation=version;
    if(replyTicket){selectedTicket=replyTicket;replyTarget=replyId||null;}
    if(tickets)menu.click();
    else backButton.focus({preventScroll:true});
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
 window.closeSupportChat=()=>{navigation.end(true);window.closeModal('userSupportModal',true);};

 window.openSupportChat=key=>{
    const c=context();
    if(!c)return window.showToast?.('Please sign in to contact support.',true);
    leave();ctx=c;window.supportChatOpen=true;guide.hidden=false;
    fitViewport();window.visualViewport?.addEventListener('resize',fitViewport);
    window.visualViewport?.addEventListener('scroll',fitViewport);
    navigation.begin();window.openModal('userSupportModal');
    earnReference=typeof key?.earnOrder==='string'?key.earnOrder:'';
    const requested=earnReference?'earn':Object.hasOwn(paths,key)?key:null;
    if(requested&&navigation.push())topic=requested;
    guide.scrollTop=0;renderGuide();closeButton.focus({preventScroll:true});
    if(typeof key==='object'&&key?.replyTicket)void openHuman(false,key.replyTicket,null,key.replyId);
 };
 const acknowledged=new Set();let resendTimer=null,resendAttempt=0,sendError='';
 // The dashboard, ticket picker and support header share the same private alert.
 const replyBanner=by('supportReplyBanner'),helpCount=by('helpCenterUnread');
 const headerReply=by('ariaUnread'),headerCount=by('ariaUnreadCount');
 const unreadReply=()=>window.TCMAnnouncements?.unreadReply?.();
 let arrivalId=null,pulseTimer=null,replyTarget=null;
 function endPulse(){
    clearTimeout(pulseTimer);
    for(const b of [helpCount,headerCount])b.classList.remove('reply-arriving');
 }
 function paintReply(alert){
    const count=alert?(Number.isSafeInteger(alert.unreadCount)&&alert.unreadCount>0?alert.unreadCount:1):0;
    const orderId=typeof alert?.orderId==='string'?alert.orderId.trim().slice(0,160):'';
    const section=alert?.topic==='Account'?'Account & Identity':alert?.topic||'General';
    const topicText=section+(orderId?' · Order ID '+orderId:'');
    const label=count+' unread admin '+(count===1?'reply':'replies');
    replyBanner.hidden=helpCount.hidden=headerReply.hidden=!count;
    helpCount.textContent=headerCount.textContent=count?String(count):'';
    by('supportReplyTopic').textContent=count?topicText:'';
    headerReply.setAttribute('aria-label',count?'Open '+topicText+', '+label:'No unread replies');
    helpCount.closest('.f-item').setAttribute('aria-label',count?'Help Center, '+label:'Help Center');
    if(ticketBar.open)drawTickets();
    if(!count){arrivalId=null;endPulse();return;}
    if(alert.id!==arrivalId){
        arrivalId=alert.id;endPulse();
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
            for(const b of [helpCount,headerCount]){
                b.classList.add('reply-arriving');
                const effect=b.getAnimations?.().find(a=>a.animationName==='support-arrival');
                if(effect)effect.currentTime=0;
            }
            pulseTimer=setTimeout(endPulse,15000);
        }
    }
 }
 function revealReply(){
    if(!replyTarget)return;
    const target=[...box.children].find(el=>el.dataset.messageId===replyTarget);
    if(!target)return;
    box.scrollTop+=target.getBoundingClientRect().top-box.getBoundingClientRect().top-14;
    target.classList.add('support-linked-reply');
    replyTarget=null;
 }
 function jumpToReply(){
    const alert=unreadReply();if(!alert)return;
    if(!active())return window.openSupportChat({replyTicket:alert.ticketId,replyId:alert.id});
    if(chat.hidden)return openHuman(false,alert.ticketId,null,alert.id);
    if(selectedTicket===alert.ticketId&&!newDraft){
        replyTarget=alert.id;revealReply();
        if(replyTarget)void load(false,true);
        else observeIncoming([...rows.values()].sort(compareMessages));
    }else if(busy||saved()||input.value.trim()||picture||order.value.trim()){
        window.showToast?.('Finish your current draft before switching tickets.',true);
    }else choose(alert.ticketId);
 }
 replyBanner.onclick=headerReply.onclick=jumpToReply;
 window.TCMSupportUnread=paintReply;
 paintReply(unreadReply());
 if(unreadReply())window.TCMSupportDelivered(unreadReply());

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
    if(picture===op.image)media?.clear();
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
 window.sendUserSupportMessage=async()=>{if(media?.busy){notice.textContent=words.uploading;return;}if(!valid()||busy||!ready||!newDraft&&(!viewConversation||isClosed(viewConversation)||selectedTicket!==activeTicket))return;if(pendingState().blocked||saved()){pendingUI();return;}const message=input.value.trim();if(!message&&!picture)return;if(category.value==='NFT Earn'&&order.value.trim()&&!/^NFTE-[0-9a-f]{40}$/i.test(order.value.trim())){
      notice.textContent=words.earnOnly;order.focus();return;
    }
    const op={uid:ctx.uid,directAdmin:true,message,category:category.value,image:picture,orderId:order.value.trim(),requestId:crypto.randomUUID(),...(newDraft?{newTicket:true,previousTicketId:activeTicket}:{ticketId:selectedTicket})};const durable=pending.persist(key(ctx),op);if(!durable.ok){pendingUI();notice.textContent=durable.problem;return;}await sendSaved();};


 document.addEventListener('visibilitychange',()=>{
    if(document.hidden){
        resetLookup();clearTimeout(resendTimer);resendTimer=null;stopStream();controller?.abort();closeImages();
    }else if(window.supportChatOpen&&!active())window.closeSupportChat();
    else if(valid()){
        if(!newDraft)void load();startStream();resumeSaved();
    }
 });
 window.addEventListener('online',()=>{if(valid()){startStream();resumeSaved();}});
 window.addEventListener('pagehide',()=>{window.teamAccount.close();if(active())window.closeModal('userSupportModal');else leave();});
 window.addEventListener('storage',e=>{
    if(['uid','token',null].includes(e.key)){window.teamAccount.close();leave();if(modal.style.display!=='none')window.closeModal('userSupportModal');}
 });
})();
