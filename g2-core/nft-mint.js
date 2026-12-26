'use strict';
(function(){
const fields=['assetId','name','metadataURI','imageURI'];
const ensure=(ok,msg)=>{if(!ok)throw Error(msg);};
const uri=s=>!s||s.startsWith('ipfs://')?s:'ipfs://'+s;
const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toUpperCase();
function sequence(tag,start,count){
    tag=tag.trim().toUpperCase();
    ensure(/^[A-Z0-9]{0,40}$/.test(tag)&&/^\d{1,9}$/.test(start)&&Number(start)>0&&
        /^[1-9]\d*$/.test(count)&&Number.isSafeInteger(Number(count)),'Use an optional tag, positive start and count.');
    return i=>{
        const n=String(Number(start)+i).padStart(Math.max(3,start.length),'0');
        const suffix=(tag?tag+'-':'')+n;
        return {assetId:'TCM-'+suffix,name:'TCM NFT '+suffix,n};
    };
}
function csv(s){
    const rows=[];let row=[],field='',quoted=false;
    for(let i=0;i<=s.length;i++){
        const c=s[i]??'\n';
        if(c==='"'){
            if(quoted&&s[i+1]==='"'){field+='"';i++;}
            else quoted=!quoted;
        }else if(!quoted&&(c===','||c==='\n'||c==='\r')){
            row.push(field.trim());field='';
            if(c!==','){if(row.some(Boolean))rows.push(row);row=[];}
        }else field+=c;
    }
    ensure(!quoted&&rows.length>1,'Check CSV quotes and header.');
    const header=rows.shift();
    ensure(new Set(header).size===header.length&&['metadataURI','imageURI'].every(k=>header.includes(k)),
        'CSV needs metadataURI and imageURI columns.');
    return rows.map(values=>{
        ensure(header.length===values.length,'CSV columns do not match.');
        return Object.fromEntries(header.map((k,i)=>[k,values[i]]));
    });
}
function parseFile(text){
    const s=text.trim();
    const result=/^[\[{]/.test(s)?JSON.parse(s):csv(s);
    return (Array.isArray(result)?result:result.items||[result]).map(x=>{
        if(x.kind==='Gallery_Candidate_Only')return {assetId:x.Asset_ID,name:x.Name,metadataURI:x.Blockchain.Metadata_URI,
            imageURI:x.Image_URI,hash:x.Blockchain.Mint_TxHash,contract:x.Blockchain.Contract_Address};
        return x;
    });
}
function prepare(data,auto,contract){
    const seen=new Set();
    return data.map((row,i)=>{
        const seq=auto?.(i);
        const fill=v=>String(v??'').trim().replaceAll('{NNN}',seq?.n||'{NNN}');
        const item={assetId:seq?.assetId||fill(row.assetId),name:seq?.name||fill(row.name),
            metadataURI:uri(fill(row.metadataURI)),imageURI:uri(fill(row.imageURI))};
        ensure(!seq||(!row.assetId||row.assetId===item.assetId)&&(!row.name||row.name===item.name),'Imported identity differs from the sequence.');
        ensure(!row.contract||row.contract===contract,'Choose the matching contract first.');
        ensure(fields.every(k=>item[k]&&!item[k].includes('{NNN}')),'Complete the four fields or choose a file.');
        if(row.price!=null&&row.price!==''||row.level!=null&&row.level!==''){
            item.level=Number(row.level);item.price=String(row.price??'').trim();
        }
        if(row.hash){ensure(/^0x[a-f0-9]{64}$/i.test(row.hash),'Invalid recovery hash.');item.recoveryHash=row.hash;}
        for(const k of ['assetId','name']){
            const sig=k+':'+normalize(item[k]);
            ensure(!seen.has(sig),'Duplicate ID or name in file.');seen.add(sig);
        }
        return item;
    });
}
function candidate(d,c){
    ensure(['Verified','Published'].includes(d.state),'Verify the receipt first.');
    return {kind:'Gallery_Candidate_Only',readyForProduction:false,Asset_ID:d.assetId,Name:d.name,Image_URI:d.imageURI,
        Blockchain:{Chain_ID:56,Contract_Address:c.contract,Custody_Address:c.custody,Token_ID:d.tokenId,
            Metadata_URI:d.metadataURI,Mint_TxHash:d.hash,Asset_Key:d.proof.assetKey}};
}
function identityTag(id){
    return /^TCM-(.+)-\d+$/.exec(id)?.[1]||'MAIN';
}
function matches(row,filter){
    const text=filter.search.trim().toUpperCase(),tag=filter.tag.trim().toUpperCase();
    return (!tag||identityTag(row.assetId)===tag)&&
        (!filter.level||(filter.level==='none'?!row.level:String(row.level)===filter.level))&&
        (!text||[row.assetId,row.name,row.tokenId].some(s=>String(s||'').toUpperCase().includes(text)));
}
function assignment(d,values=d){
    const collectionTag=String(values.collectionTag||'').trim().toUpperCase();
    ensure(collectionTag.length<=40&&/^(?:[A-Z0-9]+(?:-[A-Z0-9]+)*)?$/.test(collectionTag),'Use letters, numbers or separating hyphens in the collection tag.');
    const level=Number(values.level),price=String(values.price??'').trim();
    ensure(Number.isInteger(level)&&level>=1&&level<=6&&/^\d{1,10}(?:\.\d{1,6})?$/.test(price),'Enter a level and base price for '+d.assetId+'.');
    return {assetId:d.assetId,position:d.position,revision:d.revision,level,price,collectionTag};
}
// Mirror the Gallery's inclusive price bands. The server rechecks each actual listing.
const splitBands=[[50,500],[500,2000],[2000,5000],[5000,10000],[10000,20000],[20000,null]];
const priceRange=([low,high])=>low.toLocaleString('en-US')+(high?'–'+high.toLocaleString('en-US'):'+');
function splitPriceError(price,index){
    if(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,6})?$/.test(price))return price?'Use up to 6 decimal places.':'Enter a price.';
    const [whole,fraction='']=price.split('.'),[low,high]=splitBands[index];
    const micro=BigInt(whole)*1000000n+BigInt(fraction.padEnd(6,'0'));
    if(micro<BigInt(low)*1000000n||high&&micro>BigInt(high)*1000000n)return 'Use '+priceRange(splitBands[index])+' USDT.';
    if(micro>BigInt(Number.MAX_SAFE_INTEGER)||BigInt(Math.round(Number(micro)/1e6*1e6))!==micro)return 'Use a smaller amount or fewer decimals.';
    return '';
}
function splitState(total,entries){
    ensure(Number.isSafeInteger(total)&&total>=0&&entries.length===6,'Check the selection and six levels.');
    let assigned=0;
    const rows=entries.map(({qty,price},index)=>{
        const quantity=Number(qty||0);
        const valid=(!qty||/^\d+$/.test(qty))&&Number.isSafeInteger(quantity)&&Number.isSafeInteger(assigned+quantity);
        if(valid)assigned+=quantity;
        return {level:index+1,quantity:valid?quantity:0,price,qtyError:valid?'':'Use whole numbers only.',
            priceError:valid&&quantity>0?splitPriceError(price,index):''};
    });
    const remaining=total-assigned;
    if(remaining<0)for(const row of rows)if(row.quantity)
        row.qtyError='Maximum '+Math.max(0,row.quantity+remaining).toLocaleString('en-US')+' with other levels unchanged.';
    const complete=total>0&&remaining===0&&!rows.some(r=>r.qtyError);
    const percent=total?Math.min(assigned<total?99.9:100,Math.floor(assigned*1000/total)/10):0;
    return {total,assigned,remaining,percent,complete,rows,valid:complete&&!rows.some(r=>r.priceError)};
}
function splitSelection(selected,split,tag){
    ensure(split.valid&&split.total===selected.length,'Assign every selected NFT and check each price.');
    const sorted=selected.slice().sort((a,b)=>a.position-b.position);
    const allocations=split.rows.filter(r=>r.quantity).map(({level,quantity,price})=>({level,quantity,price}));
    const rows=[];
    for(const group of allocations){
        for(let n=0;n<group.quantity;n++){
            const d=sorted[rows.length];
            rows.push(assignment(d,{...group,collectionTag:tag}));
        }
    }
    return {rows,split:{total:rows.length,allocations,collectionTag:rows[0].collectionTag}};
}
if(typeof window==='undefined'){module.exports={sequence,parseFile,prepare,candidate,identityTag,matches,assignment,splitState,splitSelection};return;}
function download(name,data,raw=false){
    const url=URL.createObjectURL(new Blob([raw?data:JSON.stringify(data,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=name+'.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const short=v=>v.slice(0,6)+'…'+v.slice(-4);
function mount(root,{api,current,restricted=false,request=window.fetch.bind(window)}){
    root._mintLeave?.();
    root.innerHTML=`
    <div class="mx">
      <div class="mx-row" role="tablist" aria-label="NFT Minting">
        <button type="button" role="tab" id="mx-tab-collections" data-tab="collections" aria-controls="mx-pane-collections">Collections &amp; Inventory</button>
        <button type="button" role="tab" id="mx-tab-prepare" data-tab="prepare" aria-controls="mx-pane-prepare">Upload &amp; Prepare</button>
        <button type="button" role="tab" id="mx-tab-queue" data-tab="queue" aria-controls="mx-pane-queue">Mint Queue</button>
        <button type="button" role="tab" id="mx-tab-publish" data-tab="publish" aria-controls="mx-pane-publish">Verified · Awaiting Publication</button>
        <button type="button" role="tab" id="mx-tab-downloads" data-tab="downloads" aria-controls="mx-pane-downloads">Downloads &amp; History</button>
      </div>
      <div class="mx-row" data-part="batchBar" hidden>
        <label>Batch<select id="mx-history" aria-label="Batch history"></select></label>
        <button data-act="older">Older</button><button data-act="refresh">Refresh</button>
      </div>
      <div class="mx-row" data-part="runButtons" hidden><button data-act="pause">Pause</button><button data-act="resume">Resume</button></div>
      <p data-part="notice" role="status"></p>
      <div class="mx" role="tabpanel" id="mx-pane-collections" aria-labelledby="mx-tab-collections">
      <section class="o-card">
        <div class="mx-row"><h3>Collection</h3><span class="o-flag">BSC Mainnet</span><button data-act="settings">+ Add / Switch Contract</button></div>
        <small data-part="assignment" hidden></small>
        <div data-part="contracts" hidden>
            <div class="mx-row"><select aria-label="Collection" id="mx-contract"></select><button data-act="switch">Switch contract</button></div>
            <div class="mx-grid">
                <label>Collection name<input id="mx-label" maxlength="60"></label><label>Contract<input id="mx-address"></label>
                <label>Minter<input id="mx-minter"></label><label>Custody<input id="mx-custody"></label>
            </div>
            <div class="mx-row"><button data-act="add">Verify &amp; activate</button><small>Compatible mintOnce collections only</small></div>
        </div>
        <div class="mx-row"><strong data-part="collection"></strong><span data-part="supply"></span><button data-act="inspect">Check chain</button></div>
        <div class="mx-row"><select id="mx-provider" aria-label="Wallet"></select><button data-act="connect">Connect wallet</button><span data-part="wallet" class="o-flag">Disconnected</span></div>
        <details><summary>Existing collections</summary><div data-part="catalog"></div></details>
      </section>
      <section class="o-card">
        <div class="mx-row"><h3>Folder inventory</h3><button data-act="inventory">Refresh</button>
          <button data-act="firstFolder" hidden>First folders</button><button data-act="nextFolder" hidden>Next folders</button></div>
        <div data-part="inventory"></div>
      </section>
      </div>
      <div class="mx" role="tabpanel" id="mx-pane-prepare" aria-labelledby="mx-tab-prepare" hidden>
      <div class="mx-grid mx-panels">
      <section class="o-card" data-part="folders">
        <div class="mx-row"><h3>Folder pre-flight</h3><span class="o-flag" data-part="coverage">Duplicate check incomplete</span></div>
        <div class="mx-row">
          <label>Image folder CID<input id="mx-cid" placeholder="ipfs://bafy…" autocomplete="off"></label>
          <label>Identity tag<input id="mx-folderTag" maxlength="40" placeholder="MAIN if blank"></label>
          <button data-act="scan" class="o-primary">Read folder</button>
        </div>
        <p data-part="mapping" role="status"></p>
        <p class="o-note" data-part="issues"></p>
        <div data-part="results" hidden>
          <div class="mx-row"><strong data-part="range"></strong>
            <button data-act="earlier">Previous files</button><button data-act="later">Next files</button>
          </div>
          <div data-part="files"></div>
          <p class="o-note">Pin the exact JSON files as raw CIDs before signing. Queueing does not mint.</p>
          <label data-part="gap" hidden><input type="checkbox" id="mx-gap"> Keep these gaps and the original numbers</label>
          <div class="mx-row"><button data-act="jsons">Generate metadata JSONs</button>
            <button data-act="mapped" class="o-primary">Queue mapped artwork</button></div>
        </div>
      </section>
        <section class="o-card">
          <div class="mx-row"><h3>Auto-pin to Pinata</h3><span class="o-flag" data-part="pinState">Off</span>
            <button data-act="pinToggle">Enable · 2FA</button></div>
          <small data-part="pinInfo">Manual CID entry is available.</small>
          <div class="mx-row" data-part="drop">
            <input type="file" id="mx-art" accept=".png,.jpg,.jpeg,.gif,.webp" multiple hidden>
            <input type="file" id="mx-dir" webkitdirectory multiple hidden>
            <button data-act="files">Choose files</button><button data-act="dir">Choose folder</button>
            <small>or drop numbered artwork here</small>
          </div>
          <label>Identity tag<input id="mx-pinTag" maxlength="40" placeholder="MAIN if blank"></label>
          <small data-part="pinFiles"></small>
          <label data-part="pinGaps" hidden><input id="mx-allowGaps" type="checkbox"> Keep the original numbers</label>
          <div class="mx-row"><button class="o-primary" data-act="pinStart">Upload &amp; queue</button>
            <button data-act="pinRetry" hidden>Retry Failed Uploads</button>
            <button data-act="pinStatus">Refresh</button><button data-act="pinCancel" hidden>Cancel upload</button></div>
          <small role="status" data-part="pinProgress"></small>
        </section>
      </div>
        <section class="o-card">
          <h3>Single NFT &amp; bulk import</h3>
          <div class="mx-grid">
            <label>Stable Asset ID<input id="mx-assetId" placeholder="TCM-F-001"></label>
            <label>NFT Name<input id="mx-name" placeholder="TCM NFT F-001"></label>
            <label>Metadata URI / CID<input id="mx-metadataURI" placeholder="bafkrei… or bafy…/001.json"></label>
            <label>Image URI / CID<input id="mx-imageURI" placeholder="ipfs://…"></label>
          </div>
          <details><summary>Auto-sequence &amp; CSV / JSON import</summary>
            <label><input id="mx-auto" type="checkbox"> Generate names and IDs</label>
            <div class="mx-row"><label>Identity tag<input id="mx-tag" placeholder="Optional"></label><label>Start<input id="mx-start" value="001" inputmode="numeric"></label><label>Count<input id="mx-count" value="1" inputmode="numeric"></label></div>
            <p data-part="sequence"></p>
            <label>Import CSV / JSON<input type="file" id="mx-file" accept=".csv,.json"></label>
            <small>assetId, name, metadataURI, imageURI. With generated IDs, supply both URIs per row or use {NNN} in folder paths.</small>
          </details>
          <button data-act="stage"></button>
        </section>
      </div>
      <div class="mx" role="tabpanel" id="mx-pane-queue" aria-labelledby="mx-tab-queue" hidden>
        <div class="mx-grid mx-panels">
          <section class="o-card">
            <div class="mx-row"><h3>Mint queue</h3><button data-act="walletTab">Wallet &amp; supply</button></div>
          <div data-part="job" hidden>
            <strong data-part="status" role="status"></strong>
            <div data-part="totals"></div>
            <div class="mx-row">
              <button data-act="hold">Pause job</button><button data-act="continue">Resume job</button>
              <button data-act="retry">Retry Failed Only</button>
            </div>
            <div data-part="failure"></div>
          </div>
          <div data-part="selected"></div>
            <div class="mx-row"><button data-act="discard" hidden>Discard unsigned draft</button></div>
          <details><summary>Recover one transaction</summary>
            <label>Transaction hash<input id="mx-hash" placeholder="0x…"></label>
            <button data-act="recover">Verify without signing</button>
          </details>
          </section>
          <section class="o-card">
            <div class="mx-row"><h3>Gas &amp; signing</h3><span class="o-flag" data-part="signer"></span></div>
            <button data-act="quote"></button>
          <div class="mx-row"><button data-act="estimate">Check batch gas</button><span data-part="budget" role="status"></span></div>
          <p data-part="gas"></p>
          <div class="mx-row"><label>Confirm<input id="mx-phrase" autocomplete="off" placeholder="MINT MAINNET"></label><button data-act="copy">Copy "MINT MAINNET"</button></div>
          <div class="mx-grid"><button data-act="mint"></button><button data-act="verify"></button></div>
          <p data-part="timer" role="status"></p>
          <label><input type="checkbox" id="mx-next"> Continue queue · one signature per NFT</label>
          <label><input type="checkbox" id="mx-download"> Auto-download evidence on pass</label>
        </section>
        </div>
      </div>
      <div class="mx" role="tabpanel" id="mx-pane-publish" aria-labelledby="mx-tab-publish" hidden>
        <section class="o-card">
          <div class="mx-row"><h3>Verified · Awaiting Publication</h3><span class="o-flag" data-part="readyRange"></span></div>
          <div class="mx-row">
            <label>Find NFT<input id="mx-search" type="search" placeholder="ID, name or token" maxlength="120"></label>
            <label>Identity tag<input id="mx-origin" placeholder="All tags" maxlength="40"></label>
            <label>Saved level<select id="mx-filterLevel"><option value="">All levels</option><option value="none">No level</option></select></label>
            <button data-act="filter">Filter</button><button data-act="resetFilters">Clear filters</button>
          </div>
          <div class="mx-row">
            <button data-act="filtered">Select All Filtered</button>
            <label><input id="mx-all" type="checkbox"> Select Current Page</label>
            <button data-act="clear">Unselect All</button>
            <span class="o-flag" data-part="picked" aria-live="polite"></span>
          </div>
        </section>
        <section class="o-card">
          <div class="mx-row"><h3>Bulk Pre-Publish Assignment</h3>
            <label>Method<select id="mx-method"><option value="split">Smart price split</option><option value="manual">Single price / manual</option></select></label>
            <label>Collection tag<input id="mx-bulkTag" maxlength="40" placeholder="Optional"></label>
          </div>
          <div id="mx-split">
            <div class="mx-tally" role="status" aria-live="polite" aria-atomic="true">
              <div><span>Total</span><strong data-part="splitTotal">0</strong></div>
              <div><span>Assigned</span><strong data-part="splitAssigned">0</strong> <small data-part="splitPercent">0%</small></div>
              <div><span>Remaining</span><strong data-part="splitRemaining">0</strong></div>
              <progress aria-label="Quantity assigned" max="100" value="0"></progress>
            </div>
            <div class="mx-split-head" aria-hidden="true"><span>Level</span><span>Quantity</span><span>Base price ($)</span></div>
            ${splitBands.map((band,i)=>`
              <div class="mx-split-row" role="group" aria-label="Level ${i+1}">
                <strong>Level ${i+1}</strong>
                <label><span>Quantity</span><input id="mx-qty${i}" aria-label="Level ${i+1} quantity" inputmode="numeric" placeholder="0" autocomplete="off" aria-describedby="mx-qerr${i}">
                  <small id="mx-qerr${i}" hidden></small></label>
                <label><span>Base price ($)</span><input id="mx-cost${i}" aria-label="Level ${i+1} base price" inputmode="decimal" placeholder="${priceRange(band)}" autocomplete="off" aria-describedby="mx-perr${i}">
                  <small id="mx-perr${i}" hidden></small></label>
                <button type="button" data-fill="${i}" aria-label="Fill remaining at Level ${i+1}">Fill Remaining</button>
              </div>`).join('')}
            <div class="mx-row mx-split-tip">
              <small data-part="splitTip"></small>
              <button id="mx-anyLevel" type="button">Choose any level</button>
              <button id="mx-clearSplit" type="button">Clear split</button>
            </div>
            <div class="mx-row mx-split-submit">
              <small>Assigned in batch order, from Level 1 to Level 6.</small>
              <button class="o-primary" data-act="splitPreview" disabled>Continue / Preview &amp; Publish</button>
            </div>
          </div>
          <div id="mx-manual" class="mx-row" hidden>
            <label>Level<select id="mx-bulkLevel"><option value="">Choose level</option></select></label>
            <label>Base price (USDT)<input id="mx-bulkPrice" inputmode="decimal" placeholder="50.00"></label>
            <label>Apply to<select id="mx-scopeAssign"><option value="selected">Selected NFTs</option><option value="matches">All filtered NFTs</option></select></label>
            <button class="o-primary" data-act="assign">Apply &amp; preview</button>
          </div>
          <div id="mx-reviewPanel" hidden>
            <div class="mx-row"><h3>Publication Preview</h3><button data-act="preview">Preview selection</button>
              <button data-act="priced">Preview all priced in batch</button></div>
            <div data-part="review" role="status"></div>
            <div class="mx-row"><button data-act="publish" class="o-primary" disabled>Publish selected · 2FA</button></div>
          </div>
        </section>
        <section class="o-card">
          <div class="mx-row"><h3>Verified NFTs</h3><select id="mx-readyLimit" aria-label="Verified rows per page"><option value="20">20 per page</option><option value="50">50 per page</option></select><button data-act="backPage">Previous</button><button data-act="nextPage">Next</button></div>
          <div data-part="readyRows"></div>
        </section>
      </div>
      <div class="mx" role="tabpanel" id="mx-pane-downloads" aria-labelledby="mx-tab-downloads" hidden>
        <div class="mx-grid mx-panels">
        <section class="o-card">
          <div class="mx-row"><h3>Download &amp; Backup Center</h3><button data-act="zipCheck">Refresh</button></div>
          <div class="mx-grid">
            <label>Current batch<select id="mx-scope"><option value="all">All</option><option value="single">Single</option><option value="selected">Selected</option><option value="failed">Failed Only</option></select></label>
            <label>ZIP contents<select id="mx-kind"><option value="backup">Full backup</option><option value="metadata">Metadata JSON</option><option value="candidates">Gallery candidates</option><option value="receipts">Receipts</option><option value="audit">Audit history</option></select></label>
          </div>
          <small data-part="zipScope"></small>
          <div data-part="zipChoices" hidden></div>
          <label><input id="mx-artwork" type="checkbox"> Include artwork</label>
          <div class="mx-row"><button data-act="zip" class="o-primary">Prepare ZIP</button>
            <button data-act="zipRetry" hidden>Retry backup</button></div>
          <small role="status" data-part="zipStatus"></small>
          <div data-part="zipLinks"></div>
          <div class="mx-row"><button data-act="zipPrev" hidden>Previous parts</button><button data-act="zipNext" hidden>Next parts</button></div>
        </section>
          <section class="o-card">
            <div class="mx-row"><h3>Processing history</h3><button data-act="historyRefresh">Refresh history</button></div>
            <div data-part="receipts"></div>
            <div class="mx-row"><button data-act="historyPrev">Previous jobs</button><button data-act="historyNext">Next jobs</button></div>
            <h3>Evidence &amp; receipts</h3>
          <div class="mx-row"><button data-act="evidence">Export local recovery evidence</button><button data-act="candidate">Export verified Gallery candidate</button></div>
          <div class="mx-row"><button data-act="bulk">Bulk evidence</button><button data-act="candidates">Bulk candidates</button></div>
          </section>
        </div>
      </div>
      <section class="o-card" data-part="queueItems" hidden>
        <div class="mx-row"><h3>Batch items</h3><span class="o-flag" data-part="count"></span><select id="mx-limit" aria-label="Rows per page"><option value="20">20 per page</option><option value="50">50 per page</option></select><button data-act="prev">Previous</button><button data-act="more">Next</button></div>
        <div data-part="list"></div>
      </section>
    </div>`;
    const $=s=>root.querySelector(s),input=id=>$('#mx-'+id),val=id=>input(id).value.trim();
    const node=k=>$('[data-part="'+k+'"]'),btn=k=>$('[data-act="'+k+'"]');
    const msg=(key,text)=>{node(key).textContent=text;};
    for(const el of root.querySelectorAll('button')){el.classList.add('o-btn');el.type='button';}
    const tip=(s,bad=false)=>{msg('notice',s);node('notice').classList.toggle('o-error',bad);};
    const providers=[],watchers=[];
    let state,batch,items=[],selected,more=false,older=null,review,estimate,wallet,account,after=-1,network;
    let paused=false,dead=false,busy='',clock,timeout,run=0,queued=null,activeHash;
    const picked=new Map();
    let job,watch,pageSize=20;
    const running=()=>['Running','Queued'].includes(job?.status);
    function paintJob(){
        node('job').hidden=!job;
        btn('hold').disabled=!!busy||!running();
        btn('continue').disabled=!!busy||job?.status!=='Paused';
        btn('retry').disabled=!!busy||job?.status!=='Failed'||!job.failed||!!job.expired;
        if(!job)return;
        if(job.kind==='Publication'&&state?.operator&&!state.operator.publish)
            btn('hold').disabled=btn('continue').disabled=btn('retry').disabled=true;
        msg('status',job.kind+' · '+job.status);
        msg('totals','Completed '+job.completed+' / '+job.total+' · Failed '+job.failed+' · Pending '+job.pending);
        msg('failure',job.status==='Uploading'?'Uploaded '+job.received+' · Choose the same file or sequence to continue.':job.message||'');
    }
    function follow(){
        clearTimeout(watch);
        if(!valid()||!running())return;
        const id=batch.batchId,prior=job.id;
        watch=setTimeout(async()=>{
            if(!valid())return;
            if(busy||document.hidden)return follow();
            try{
                const result=await call('workspace?progress=1&batchId='+id);
                if(busy||batch?.batchId!==id||job?.id!==prior)return;
                const changed=job.completed!==result.job?.completed||job.failed!==result.job?.failed;
                job=result.job;paintJob();
                if(changed&&running())void refreshInventory();
                if(!running())return perform('refresh',()=>load(id,after,null,selected?.assetId));
            }catch{if(valid())msg('status','Progress delayed · Retrying');}
            finally{if(valid()&&running())follow();}
        },3000);
    }
    const valid=()=>!dead&&current();
    const cfg=()=>state.items.find(c=>c.contract===state.active);
    const batchCfg=()=>state.items.find(c=>c.contract===batch?.contract);
    const active=()=>state&&state.operator?.active!==false&&batch&&batch.contract===state.active;
    function stop(){
        run++;clearInterval(clock);clearTimeout(timeout);paused=true;
    }
    function leave(){
        if(dead)return;dead=true;clearTimeout(watch);clearTimeout(zipTimer);clearTimeout(reviewTimer);stop();wake?.();for(const off of watchers)off();
        root.replaceChildren();root._mintLeave=null;
    }
    root._mintLeave=leave;
    function listen(obj,event,fn){
        obj.addEventListener(event,fn);watchers.push(()=>obj.removeEventListener(event,fn));
    }
    for(const e of ['tcm:admin-page-leave','tcm:admin-session-reset'])listen(document,e,leave);
    function announce(provider,name){
        if(!provider?.request||providers.some(p=>p===provider))return;
        if(!providers.length)input('provider').replaceChildren();
        providers.push(provider);input('provider').add(new Option(name||'Injected wallet',providers.length-1));
    }
    listen(window,'eip6963:announceProvider',e=>announce(e.detail?.provider,e.detail?.info?.name));
    input('provider').add(new Option('No injected wallet detected',''));
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    for(const p of window.ethereum?.providers||[window.ethereum])announce(p,p?.isMetaMask?'MetaMask':'Injected wallet');
    function disconnect(){
        account=null;estimate=null;network=null;msg('wallet','Disconnected');msg('gas','');msg('supply','');draw();
    }
    input('provider').onchange=disconnect;
    async function call(name,data){
        ensure(valid(),'Page changed.');
        const out=await api('nft-mint/'+name,data);
        ensure(valid(),'Page changed.');return out;
    }
    function guidance(action,n,title,status){
        const el=btn(action),progress=busy===action;
        el.dataset.cue=progress?'busy':status;
        el.disabled=!!busy||status!=='active';
        el.textContent=n+' · '+title+(progress?' …':status==='done'?' ✓ Completed':status==='active'?' · Next →':'');
    }
    const pending=d=>d.state!=='Discarded'&&!confirmed(d);
    const exportsDone=new Set();
    const confirmed=d=>['Verified','Published'].includes(d?.state);
    function draw(){
        if(dead)return;
        const d=selected,done=confirmed(d),started=done||['Signing','Confirming'].includes(d?.state);
        for(const el of root.querySelectorAll('button,input,select'))el.disabled=!!busy;
        btn('pause').disabled=!['verify','mint','quote','recover','resume','stage','mapped'].includes(busy);
        btn('resume').disabled=!!busy||!paused||!queued&&!activeHash&&!input('next').checked;
        guidance('stage',1,'Queue',!state?'locked':d&&!input('assetId').value&&!input('file').files.length&&!input('auto').checked?'done':'active');
        guidance('quote',2,'Gas',estimate||started?'done':active()&&account&&d?.state==='Queued'?'active':'locked');
        guidance('mint',3,'Start mint',done?'done':estimate&&account?'active':'locked');
        guidance('verify',4,done?'Export':'Verify',done?exportsDone.has(d.assetId)?'done':'active':d?.hash||activeHash?'active':'locked');
        btn('discard').hidden=d?.state!=='Queued'||!!d.intent||!!d.hash;
        for(const k of ['evidence','recover'])btn(k).disabled=!!busy||!d||d.state==='Discarded';
        btn('candidate').disabled=!!busy||!done;
        paintJob();drawMapping();
        publicationControls();
        msg('signer',account?'Connected · '+short(account):'Wallet disconnected');
        if(tab==='prepare')node('runButtons').hidden=!['stage','mapped','resume'].includes(busy)&&!queued;
        btn('prev').disabled=!!busy||after<0;btn('more').disabled=!!busy||!more;
        btn('older').disabled=!!busy||!older;
        mediaDraw();
        btn('bulk').disabled=btn('candidates').disabled=!!busy||!batch;
        if(!state)return;
        msg('collection',cfg().label+' · '+state.active);
        if(!network)msg('supply',cfg().cap?'Supply cap · '+cfg().cap:'Check chain for supply');
        msg('selected',d?d.assetId+' · '+d.name+' · '+d.state+(active()?'':' · Inactive contract')+
            (d.hash||activeHash?' · '+(d.hash||activeHash):''):'Queue your first NFT.');
        if(estimate)msg('gas',d.assetId+' · Estimated gas '+estimate.gas.fee+' BNB · Balance '+estimate.gas.balance+' BNB');
    }
    function clearReview(){
        clearTimeout(reviewTimer);review=null;msg('review','');btn('publish').disabled=true;
    }
    function choose(d){
        msg('budget',batch?.gasPaused?'Batch paused · Check BNB balance and recheck gas.':'');
        estimate=null;activeHash=d?.hash||d?.recoveryHash||null;selected=d;input('hash').value=activeHash||'';
        msg('gas','');msg('timer','');draw();
    }
    function render(){
        node('list').replaceChildren();
        msg('count',items.length?String(after+2)+'–'+String(after+1+items.length)+' of '+batch.count:'Empty');
        for(const d of items){
            const row=document.createElement('div');row.className='mx-item';row.dataset.asset=d.assetId;
            const pick=document.createElement('button');pick.className='o-btn';pick.type='button';
            pick.textContent=d.assetId+' · '+d.name;pick.onclick=()=>{if(!busy){paused=false;choose(d);}};
            const flag=document.createElement('span');flag.className='o-flag';
            flag.textContent=d.state==='Verified'?'Verified · Awaiting Publication':d.state;
            row.append(pick,flag);
            if(d.state==='Published')row.append('L'+d.level+' · '+d.price+' USDT'+(d.collectionTag?' · '+d.collectionTag:''));
            node('list').append(row);
        }
        choices();showPicked();draw();
    }
    function query(id,cursor,before){
        const q=new URLSearchParams({after:String(cursor),limit:String(pageSize)});
        if(id)q.set('batchId',id);if(before)q.set('before',before);
        return call('workspace?'+q);
    }
    async function load(id,cursor=-1,before,focus){
        const data=await query(id,cursor,before);
        if(state?.active!==data.state.active)disconnect();
        resetReady(batch?.batchId!==data.batch?.batchId);
        state=data.state;projectRole(state.operator);batch=data.batch;items=data.items;more=data.next;after=cursor;job=data.job;
        for(const d of items)if(d.state!=='Verified')picked.delete(d.assetId);
        follow();
        older=data.more?data.history.at(-1).batchId:null;
        input('contract').replaceChildren(...state.items.map(c=>new Option(c.label,c.contract)));
        input('contract').value=state.active;
        const list=data.history.slice();
        if(batch&&!list.some(b=>b.batchId===batch.batchId))list.unshift(batch);
        input('history').replaceChildren(...list.map(b=>new Option(state.items.find(c=>c.contract===b.contract).label+' · '+b.count+' · '+b.batchId.slice(0,8),b.batchId)));
        input('history').value=batch?.batchId||'';
        catalog();clearReview();choose(items.find(d=>d.assetId===focus)||items.find(pending)||items[0]);render();
        if(tab==='publish')await readyPage();
        if(tab==='downloads')await historyPage();
        if(tab==='collections')await refreshInventory();
    }
    async function inspect(){
        network=(await call('inspect',{contract:state.active})).network;
        msg('supply',network.minted+' minted · '+(network.cap===null?'No declared cap':'Cap '+network.cap)+
            ' · Minter '+short(cfg().minter)+' · Custody '+short(cfg().custody)+' · Verified at block '+network.blockTag);
    }
    async function checkWallet(connect=false){
        const p=wallet,c=cfg();
        ensure(p,'Choose an injected wallet.');
        const addresses=await p.request({method:connect?'eth_requestAccounts':'eth_accounts'});
        ensure(BigInt(await p.request({method:'eth_chainId'}))===56n,'Switch to BSC Mainnet.');
        ensure(p===wallet&&valid()&&addresses[0]?.toLowerCase()===c.minter.toLowerCase(),'Connect the authorized minter.');
        return c.minter;
    }
    function auto(){return input('auto').checked?sequence(val('tag'),val('start'),val('count')):null;}
    function autoPreview(){
        try{
            const make=auto();
            msg('sequence',make?make(0).assetId+' → '+make(Number(val('count'))-1).assetId+' · '+make(0).name:'');
        }catch(e){msg('sequence',e.message);}
        draw();
    }
    for(const id of ['tag','start','count','auto','file','assetId'])input(id).oninput=autoPreview;
    fields.slice(0,-1).forEach((id,i)=>input(id).addEventListener('paste',()=>setTimeout(()=>{
        if(valid()&&val(id))input(fields[i+1]).focus();
    },0)));
    let mapping,inventoryAfter='',inventoryNext='',inventoryRequest=0;
    function coverage(full){msg('coverage',full?'Artwork index ready':'Duplicate check incomplete');}
    async function inventory(after=''){
        const ticket=++inventoryRequest;
        const data=await call('workspace?inventory=1&after='+encodeURIComponent(after));
        if(ticket!==inventoryRequest)return;
        inventoryAfter=after;inventoryNext=data.more?data.folders.at(-1).name:'';
        btn('nextFolder').hidden=!inventoryNext;btn('firstFolder').hidden=!after;
        const box=node('inventory');box.replaceChildren();coverage(data.coverage);
        if(!data.folders.length)box.textContent='No queued folders yet.';
        for(const f of data.folders){
            const row=document.createElement('div');row.className='mx-item';
            const name=document.createElement('strong');name.textContent=f.name;row.append(name);
            for(const [key,title] of Object.entries({total:'Total files',minted:'Minted',published:'Published',pending:'Pending',failed:'Failed'})){
                const s=document.createElement('span');s.className='o-flag';s.textContent=title+' '+f[key].toLocaleString('en-US');row.append(s);
            }
            box.append(row);
        }
    }
    function refreshInventory(){
        return inventory(inventoryAfter).catch(()=>{if(valid()){msg('inventory','Refresh folder inventory.');coverage(false);}});
    }
    function clearMapping(){
        mapping=null;input('gap').checked=false;node('results').hidden=true;
        msg('issues','');msg('mapping','');node('files').replaceChildren();
    }
    function drawMapping(){
        const m=mapping;
        btn('estimate').disabled=!!busy||!account||!active()||selected?.state!=='Queued'||running();
        btn('jsons').hidden=typeof window.showDirectoryPicker!=='function';
        btn('mapped').disabled=!!busy||!m||m.blocked||m.queued||m.contract!==state?.active||!!m.gaps.length&&!input('gap').checked;
        btn('earlier').disabled=!!busy||!m?.offset;
        btn('later').disabled=!!busy||!m||m.offset+20>=m.rows.length;
    }
    function files(){
        const {rows,offset}=mapping;
        const box=node('files');box.replaceChildren();
        msg('range',(offset+1)+'–'+Math.min(offset+20,rows.length)+' of '+rows.length);
        for(const d of rows.slice(offset,offset+20)){
            const line=document.createElement('div');line.className='mx-item o-between';
            const label=document.createElement('span');label.textContent=d.file+' → '+d.assetId+' · '+d.name;
            const save=document.createElement('button');save.className='o-btn';save.type='button';save.textContent='Save JSON';
            save.onclick=()=>download(d.file.replace(/\.[^.]+$/,''),d.json,true);
            const actions=document.createElement('span');actions.append(save);
            line.append(label,actions);
            if(d.issue){const error=document.createElement('strong');error.textContent=d.issue;error.className='o-error';line.append(error);}
            box.append(line);
        }
        drawMapping();
    }
    async function scan(){
        clearMapping();coverage(false);
        const cid=val('cid'),tag=val('folderTag'),rows=[],seen=new Map();
        let first,part,blocked=0,offset=0;
        do{
            msg('mapping',offset?'Checking files · '+offset+' of '+first.total:'Reading folder and checking existing artwork…');
            part=await call('folder',{cid,tag,offset});
            if(part.indexing)continue;
            first??=part;
            for(const row of part.rows){
                if(row.imageSHA256&&seen.has(row.imageSHA256))row.issue='Duplicate artwork · '+seen.get(row.imageSHA256);
                if(row.imageSHA256)seen.set(row.imageSHA256,row.file);
                if(row.issue)blocked++;
                rows.push(row);
            }
            offset=rows.length;
        }while(part.indexing||part.next);
        const issues=first.errors.slice();
        if(first.gaps.length)issues.unshift('Missing numbers · '+first.gaps.slice(0,25).join(', ')+(first.gaps.length>25?' …':''));
        if(blocked)issues.push(blocked+' conflicts · Check the marked files.');
        mapping={rows,offset:0,gaps:first.gaps,contract:state.active,blocked:!rows.length||blocked||first.invalid};
        coverage(part.coverage);
        msg('mapping',(first.tag||'MAIN')+' · '+first.total+' files · '+rows.length+' mapped · '+(blocked+first.invalid)+' conflicts');
        msg('issues',issues.join(' / '));
        node('gap').hidden=!first.gaps.length;node('results').hidden=!rows.length;
        if(rows.length)files();
        await refreshInventory();
    }
    async function jsons(){
        const directory=await window.showDirectoryPicker({mode:'readwrite'});
        for(const row of mapping.rows){
            const name=row.file.replace(/\.[^.]+$/, '')+'.json';
            let existing;
            try{existing=await directory.getFileHandle(name);}catch(e){if(e.name!=='NotFoundError')throw e;}
            if(existing){
                ensure(await (await existing.getFile()).text()===row.json,'Choose an empty folder. Different file exists · '+name);
                continue;
            }
            const handle=await directory.getFileHandle(name,{create:true}),writer=await handle.createWritable();
            try{await writer.write(row.json);await writer.close();}catch(e){await writer.abort().catch(()=>{});throw e;}
        }
        msg('mapping','Saved '+mapping.rows.length+' metadata files.');
    }
    async function mapped(){
        ensure(mapping&&!mapping.blocked&&!mapping.queued&&mapping.contract===state.active&&
            (!mapping.gaps.length||input('gap').checked),'Recheck the mapped folder.');
        await stage(mapping.rows.map(({assetId,name,imageURI,metadataURI})=>({assetId,name,imageURI,metadataURI})));
        mapping.queued=true;msg('mapping','Sent to validation · '+mapping.rows.length+' files');
    }
    function showBudget(plan){
        msg('budget',(plan.sufficient?'Estimated':'Paused · Insufficient BNB')+' · '+plan.count+
            ' unsigned × current mint estimate · '+plan.required+' BNB incl. '+plan.allowance+'% margin · Wallet '+plan.balance+
            ' BNB'+(plan.sufficient?'':' · Short '+plan.shortfall+' BNB'));
        node('budget').classList.toggle('o-error',!plan.sufficient);
        if(batch)batch.gasPaused=!plan.sufficient;
        if(!plan.sufficient){paused=true;estimate=null;msg('gas','');}
    }
    async function checkGas(){
        estimate=null;msg('gas','');
        const data=await call('estimate',{...target(),account:await checkWallet()});
        showBudget(data.plan);
    }
    function target(){return {batchId:batch.batchId,assetId:selected.assetId};}
    async function stage(mappedRows){
        const make=mappedRows?null:auto(),file=mappedRows||input('file').files[0];
        const data=mappedRows||(file?parseFile(await file.text()):[Object.fromEntries(fields.map(k=>[k,val(k)]))]);
        const count=make?Number(val('count')):data.length;
        ensure(count>0&&(!file||data.length===count),'Match the sequence count to the file.');
        ensure(file||count===1||['metadataURI','imageURI'].every(k=>val(k).includes('{NNN}')),'Use {NNN} for both paths or supply a file.');
        const contract=state.active;
        const resume=batch&&job?.status==='Uploading'&&batch.contract===contract&&job.total===count;
        const batchId=resume?batch.batchId:crypto.randomUUID();
        const rows=file?prepare(data,make,contract):null;
        const append=async offset=>{
            for(;offset<count;offset+=100){
                if(paused){queued=()=>append(offset);return;}
                const payload={batchId,contract,offset,rows:rows?rows.slice(offset,offset+100):
                    prepare(Array.from({length:Math.min(count-offset,100)},()=>data[0]),make?i=>make(i+offset):null,contract)};
                if(count>1)payload.total=count;
                let out;
                do{
                    if(paused){queued=()=>append(offset);return;}
                    out=await call('stage',payload);
                    if(out.indexing)tip('Checking existing identities…');
                }while(out.indexing);
                tip('Queued '+Math.min(count,offset+100)+' of '+count);
            }
            queued=null;fields.forEach(k=>input(k).value='');input('file').value='';input('auto').checked=false;autoPreview();
            showTab('queue');await load(batchId);
        };
        await append(0);
    }
    async function quote(){
        const account=await checkWallet();
        estimate=null;
        const result=await call('quote',{...target(),account});
        showBudget(result.plan);
        if(!result.plan.sufficient)return;
        estimate=result;
        ensure(estimate.gas.tx.to===cfg().contract&&estimate.gas.tx.from===account&&estimate.gas.tx.value==='0x0','Invalid mint transaction.');
        draw();
    }
    function evidence(d){return {...d,batchId:batch.batchId,contract:batch.contract,hash:d.hash||(d===selected?activeHash:null)};}
    async function poll(){
        const d=selected,tx=activeHash||d.hash,start=Date.now(),token=run;
        let count=0,next=0;
        const paint=()=>msg('timer','Confirmations: '+count+'/3 · '+(next>Date.now()?'Auto-checking in '+Math.ceil((next-Date.now())/1000)+'s':'Checking')+' · Elapsed: '+Math.floor((Date.now()-start)/1000)+'s');
        busy='mint';draw();paint();clock=setInterval(paint,500);
        try{
            while(valid()&&!paused&&token===run){
                const response=await call('sync',{...target(),hash:tx});
                count=response.confirmations;
                if(response.row){
                    Object.assign(d,response.row);
                    msg('timer','✓ '+count+' confirmations · Synced to registry');
                    resetReady(false);clearReview();render();await refreshInventory();
                    if(input('download').checked){download(d.assetId+'-verified',evidence(d));exportsDone.add(d.assetId);}
                    return true;
                }
                if(paused||token!==run)break;
                next=Date.now()+4000;paint();
                await new Promise(resolve=>{wake=resolve;timeout=setTimeout(resolve,4000);});
            }
        }finally{clearInterval(clock);wake=null;if(!confirmed(d))msg('timer','Verification paused · Resume with the saved hash');}
        return false;
    }
    async function sign(){
        ensure(val('phrase')==='MINT MAINNET','Type MINT MAINNET to authorize.');
        const account=await checkWallet(),p=wallet,id=estimate.id,base={...target(),id};
        if(paused)return;
        const {tx,row}=await call('intent',{...base,phrase:val('phrase'),account});
        Object.assign(selected,row);
        ensure(['to','from','data','gas','value'].every(k=>tx[k]===estimate.gas.tx[k]),'Gas preview changed.');
        estimate=null;
        try{
            if(paused||await checkWallet().catch(()=>null)!==account||paused||p!==wallet)throw Object.assign(Error('Paused before signing.'),{code:4001});
            if(state.operator){
                const result=await call('workspace?signing=1&'+new URLSearchParams(base));
                ensure(result.allowed&&valid()&&!paused&&wallet===p,'Mint permission changed.');
            }
            activeHash=await p.request({method:'eth_sendTransaction',params:[{...tx,chainId:'0x38'}]});
            ensure(/^0x[a-f0-9]{64}$/i.test(activeHash),'Save the wallet receipt for recovery.');
            input('hash').value=activeHash;
        }catch(e){
            if(e.code===4001&&valid())Object.assign(selected,(await call('record',{...base,declined:true})).row);
            throw Error(e.code===4001?'Signature cancelled.':'Check the wallet history and recover the hash. No automatic resend.');
        }
        Object.assign(selected,(await call('record',{...base,hash:activeHash})).row);
        render();
    }
    async function cycle(){
        do{
            if(!valid()||paused)return;
            ensure(selected,'Choose an item.');
            if(!activeHash&&pending(selected)){
                ensure(active()&&selected.state==='Queued','Recover the transaction hash first.');
                if(!estimate){busy='quote';draw();await quote();if(!input('next').checked)return;}
                if(paused)return;busy='mint';draw();await sign();
            }
            if(paused||pending(selected)&&!await poll())return;
            if(paused||!input('next').checked)return;
            const d=items.find(pending);
            if(d)choose(d);
            else if(more)await load(batch.batchId,after+pageSize);
            else{tip(state.operator&&!state.operator.publish?'Queue complete.':'Queue complete. Review level and base price.');return;}
        }while(valid());
    }
    async function exportAll(candidates){
        let page=-1;const all=[];
        while(valid()){
            const data=await query(batch.batchId,page);
            for(const d of data.items){
                if(!candidates)all.push(evidence(d));
                else if(confirmed(d))all.push(candidate(d,batchCfg()));
            }
            if(!data.next)break;
            page+=pageSize;
        }
        ensure(all.length,'No verified NFTs yet.');
        download(batch.batchId+(candidates?'-candidates':'-evidence'),all);
    }
    const tabs=Array.from(root.querySelectorAll('[role=tab]'));
    let tab='collections',historyAfter=null,historyTrail=[''],reviewTimer;
    function projectRole(op){
        const staff=restricted||!!op;
        btn('settings').hidden=btn('pinToggle').hidden=staff;
        if(staff)node('contracts').hidden=true;
        input('tab-publish').hidden=staff&&!op?.publish;
        btn('pinToggle').closest('section').hidden=staff&&!op?.autoPin;
        node('assignment').hidden=!op;
        if(op){
            msg('assignment',op.tag+' · Worker '+short(op.wallet)+' · Publishing '+(op.publish?'ON':'OFF')+
                ' · Auto-Pinning '+(op.autoPin?'allowed':'OFF')+(op.active?'':' · Collection inactive'));
            for(const id of ['folderTag','pinTag','tag']){
                input(id).readOnly=true;input(id).value=op.tag==='MAIN'?'':op.tag;
            }
        }
    }
    function showTab(id){
        tab=id;
        for(const button of tabs){
            const on=button.dataset.tab===id;
            button.classList.toggle('o-primary',on);
            button.setAttribute('aria-selected',String(on));button.tabIndex=on?0:-1;
            input('pane-'+button.dataset.tab).hidden=!on;
        }
        node('queueItems').hidden=id!=='queue'&&id!=='downloads';
        node('batchBar').hidden=id==='prepare'||id==='collections';
        node('runButtons').hidden=id!=='queue'&&id!=='prepare';
        draw();
    }
    async function switchPane(id){
        showTab(id);
        if(id==='publish')await readyPage(readyStart);
        if(id==='downloads')await Promise.all([historyPage(),zipCheck()]);
        if(id==='collections')await refreshInventory();
    }
    for(const [i,t] of tabs.entries()){
        t.onclick=()=>perform('tab',()=>switchPane(t.dataset.tab));
        t.onkeydown=e=>{
            const visibleTabs=tabs.filter(el=>!el.hidden),pos=visibleTabs.indexOf(t),count=visibleTabs.length;
            const next={ArrowRight:(pos+1)%count,ArrowLeft:(pos+count-1)%count,Home:0,End:count-1}[e.key];
            if(next===undefined)return;
            e.preventDefault();const button=visibleTabs[next];
            perform('tab',()=>switchPane(button.dataset.tab)).then(()=>{if(valid())button.focus();});
        };
    }
    function catalog(){
        const box=node('catalog');box.replaceChildren();
        for(const c of state.items){
            const line=document.createElement('div'),name=document.createElement('strong'),address=document.createElement('small');
            name.textContent=c.label+(c.contract===state.active?' · Active':'');
            line.className='mx-item';address.append(c.contract.slice(0,22),document.createElement('wbr'),c.contract.slice(22));
            line.append(name,address);
            if(c.contract!==state.active){
                const pick=document.createElement('button');pick.className='o-btn';pick.type='button';pick.textContent='Choose';
                pick.onclick=()=>{input('contract').value=c.contract;node('contracts').hidden=false;input('contract').focus();};
                line.append(pick);
            }
            box.append(line);
        }
    }
    async function historyPage(cursor=''){
        const box=node('receipts');
        historyAfter=null;box.replaceChildren();
        if(!cursor)historyTrail=[''];
        if(!batch){box.textContent='No batch yet.';return;}
        const data=await call('workspace?history=1&batchId='+batch.batchId+'&cursor='+encodeURIComponent(cursor));
        historyAfter=data.next;
        if(!data.entries.length)box.textContent='No background jobs for this batch.';
        for(const j of data.entries){
            const line=document.createElement('div'),head=document.createElement('strong'),note=document.createElement('small');
            line.className='mx-item';head.textContent=j.kind+' · '+j.status;
            note.textContent=new Date(j.createdAt).toLocaleString()+' · '+j.completed+'/'+j.total+' completed · '+j.failed+' failed';
            const receipt=document.createElement('button');receipt.className='o-btn';receipt.type='button';
            receipt.textContent=j.approval?'Approval receipt':'Job record';
            receipt.onclick=()=>download(j.id+'-receipt',j);
            line.append(head,note,receipt);box.append(line);
        }
    }
    const levels=select=>{for(let i=1;i<=6;i++)select.add(new Option('L'+i,String(i)));};
    levels(input('bulkLevel'));levels(input('filterLevel'));
    let ready=[],readyCursor='',readyEnd=false,readyStart=0,visible=[],applied={search:'',tag:'',level:''};
    function resetReady(changed){
        ready=[];readyCursor='';readyEnd=false;readyStart=0;visible=[];
        node('readyRows').replaceChildren();msg('readyRange','');
        if(changed){
            picked.clear();zipPicks.clear();historyTrail=[''];historyAfter=null;
            clearSplit();
            for(const id of ['search','origin','filterLevel','bulkPrice','bulkLevel','bulkTag'])input(id).value='';
            applied=filters();input('scopeAssign').value='selected';
        }
    }
    function filters(){return {search:val('search'),tag:val('origin'),level:val('filterLevel')};}
    const dirty=()=>JSON.stringify(filters())!==JSON.stringify(applied);
    const pageLength=()=>Number(val('readyLimit'));
    const filteredRows=()=>ready.filter(d=>matches(d,applied));
    const smart=()=>val('method')==='split';
    const builder=input('split'),tally=builder.querySelector('.mx-tally');
    const rowsUI=splitBands.map((_,i)=>({qty:input('qty'+i),cost:input('cost'+i),
        qe:input('qerr'+i),pe:input('perr'+i),fill:builder.querySelector('[data-fill="'+i+'"]')}));
    const countText=n=>n.toLocaleString('en-US');
    const readSplit=()=>splitState(picked.size,rowsUI.map(({qty,cost})=>({qty:qty.value,price:cost.value.trim()})));
    const tagOK=()=>val('bulkTag').length<=40&&/^(?:[A-Z0-9]+(?:-[A-Z0-9]+)*)?$/i.test(val('bulkTag'));
    let anyLevel=false,lastQuantity=-1,previousTotal=0;
    function clearSplit(){
        anyLevel=false;lastQuantity=-1;
        for(const {qty,cost} of rowsUI)qty.value=cost.value='';
    }
    function errorAt(el,out,message){
        el.setAttribute('aria-invalid',String(!!message));
        out.textContent=message;out.hidden=!message;
    }
    function drawSplit(locked){
        const s=readSplit(),invalid=s.rows.some(r=>r.qtyError),over=s.remaining<0;
        const disabled=locked||dirty()||!s.total;
        if(s.assigned||!s.total)anyLevel=false;
        msg('splitTotal',countText(s.total));msg('splitAssigned',countText(s.assigned));
        if(previousTotal!==s.total)lastQuantity=-1;
        previousTotal=s.total;
        const editedOver=over&&s.rows[lastQuantity]?.quantity>=-s.remaining;
        const percent=over&&s.total?Math.ceil(s.assigned*1000/s.total)/10:s.percent;
        msg('splitRemaining',countText(s.remaining));msg('splitPercent',s.total?percent+'%':'0%');
        tally.querySelector('progress').value=s.percent;
        tally.dataset.state=over?'over':s.complete?'full':'partial';
        for(const [i,r] of s.rows.entries()){
            const {qty,cost,qe,pe,fill}=rowsUI[i];
            const enabled=!!r.quantity||!!r.qtyError||s.remaining>0&&(i===0||anyLevel||s.assigned>0);
            qty.disabled=cost.disabled=disabled||!enabled;
            qty.closest('.mx-split-row').dataset.locked=String(!enabled||!s.total);
            fill.disabled=qty.disabled||invalid||s.remaining<=0;
            errorAt(qty,qe,editedOver&&r.quantity&&i!==lastQuantity?'':r.qtyError);
            errorAt(cost,pe,r.priceError);
        }
        input('anyLevel').hidden=!!s.assigned||anyLevel;
        input('anyLevel').disabled=disabled;
        input('clearSplit').disabled=!!busy||!anyLevel&&!rowsUI.some(r=>r.qty.value||r.cost.value);
        const tagInvalid=!tagOK();
        btn('splitPreview').disabled=disabled||!s.valid||tagInvalid;
        node('splitTip').dataset.error=String(invalid||tagInvalid);
        msg('splitTip',dirty()?'Apply or clear the filters first.':!s.total?'Select verified NFTs above or below.':
            tagInvalid?'Use letters, numbers or hyphens in the collection tag.':
            over?'Reduce the split by '+countText(-s.remaining)+'.':invalid?'Check the highlighted quantities.':
            s.valid?'Ready to preview.':s.complete?'Check prices for all assigned levels.':
            s.assigned?countText(s.remaining)+' left to assign.':'Start at Level 1 or choose another level.');
        return s.valid&&!tagInvalid&&!dirty();
    }
    function editSplit(){clearReview();publicationControls();}
    for(const [i,{qty,cost,fill}] of rowsUI.entries()){
        qty.oninput=()=>{lastQuantity=i;editSplit();};
        cost.oninput=editSplit;
        fill.onclick=()=>{
            const s=readSplit();
            if(fill.disabled||s.remaining<=0)return;
            lastQuantity=i;
            qty.value=String(s.rows[i].quantity+s.remaining);
            editSplit();cost.focus();
        };
    }
    input('anyLevel').onclick=()=>{anyLevel=true;editSplit();};
    input('clearSplit').onclick=()=>{clearSplit();editSplit();};
    input('method').onchange=editSplit;
    const header=document.querySelector('#consoleMain>header');
    if(header){
        const align=()=>builder.style.setProperty('--mx-top',Math.ceil(header.getBoundingClientRect().height)+'px');
        align();
        if(window.ResizeObserver){
            const observer=new ResizeObserver(align);
            observer.observe(header);watchers.push(()=>observer.disconnect());
        }else listen(window,'resize',align);
    }
    async function splitPreview(){
        clearReview();
        ensure(smart()&&!dirty()&&batch,'Refresh the selection first.');
        const plan=splitSelection([...picked.values()],readSplit(),val('bulkTag'));
        msg('review','Checking '+countText(plan.rows.length)+' selected NFTs…');
        await preview(false,plan);
        input('reviewPanel').hidden=false;
        input('reviewPanel').scrollIntoView({block:'nearest'});
    }
    function publicationControls(){
        const locked=!!busy||!batch||!!job&&!['Completed','Failed'].includes(job.status);
        btn('historyPrev').disabled=!!busy||historyTrail.length<2;
        btn('historyNext').disabled=!!busy||!historyAfter;
        btn('backPage').disabled=!!busy||dirty()||!readyStart;
        btn('nextPage').disabled=!!busy||dirty()||readyEnd&&readyStart+visible.length>=filteredRows().length;
        btn('filtered').disabled=!!busy||!batch||readyEnd&&!dirty()&&!visible.length;
        input('all').disabled=!!busy||dirty()||!visible.length;
        const split=smart();
        builder.hidden=!split;input('manual').hidden=split;
        input('reviewPanel').hidden=split&&!review&&!node('review').textContent&&busy!=='splitPreview';
        btn('preview').hidden=btn('priced').hidden=split;
        const readyToPublish=!split||drawSplit(locked);
        btn('assign').disabled=split||locked||val('scopeAssign')==='selected'&&!picked.size;
        btn('preview').disabled=split||locked||!picked.size;
        btn('priced').disabled=split||locked||!!picked.size||dirty()||!!(applied.search||applied.tag||applied.level);
        btn('clear').disabled=!!busy||!picked.size;
        btn('publish').disabled=locked||!review||!readyToPublish;
        node('readyRows').querySelectorAll('input,select').forEach(el=>{
            el.hidden=split&&el.type!=='checkbox';
            el.disabled=el.hidden||!!busy||dirty();
        });
    }
    function showPicked(){
        const visibleCount=visible.filter(d=>picked.has(d.assetId)).length;
        msg('picked',picked.size+' selected'+(picked.size>visibleCount?' · '+(picked.size-visibleCount)+' off page':''));
        input('all').checked=!!visible.length&&visibleCount===visible.length;
        input('all').indeterminate=!input('all').checked&&visibleCount>0;
        publicationControls();
    }
    function drawReady(){
        const box=node('readyRows'),rows=filteredRows();
        box.replaceChildren();
        visible=rows.slice(readyStart,readyStart+pageLength());
        msg('readyRange',visible.length?(readyStart+1)+'–'+(readyStart+visible.length)+(readyEnd?' of '+rows.length:' · More available'):'No matches');
        if(!visible.length)box.textContent=batch?'No verified NFTs match these filters.':'Choose a batch in Mint Queue.';
        for(const d of visible){
            const row=document.createElement('div'),label=document.createElement('label'),yes=document.createElement('input');
            row.className='mx-item';row.dataset.asset=d.assetId;yes.type='checkbox';yes.checked=picked.has(d.assetId);
            yes.setAttribute('aria-label','Select '+d.assetId);
            label.append(yes,' '+d.assetId+' · '+d.name+' · #'+d.tokenId);
            const level=document.createElement('select'),price=document.createElement('input'),tag=document.createElement('input');
            level.add(new Option('Level',''));levels(level);price.placeholder='Base USDT';price.inputMode='decimal';tag.placeholder='Collection tag';tag.maxLength=40;
            for(const [el,key] of [[level,'Level'],[price,'Base USDT'],[tag,'Collection tag']])el.setAttribute('aria-label',key+' for '+d.assetId);
            const saved=picked.get(d.assetId)||d;
            level.value=String(saved.level||'');price.value=saved.price??'';tag.value=saved.collectionTag||'';
            const edit=()=>{
                clearReview();
                if(yes.checked)picked.set(d.assetId,{...d,level:Number(level.value),price:price.value.trim(),collectionTag:tag.value.trim()});
                else picked.delete(d.assetId);
                showPicked();
            };
            yes.onchange=edit;
            for(const el of [level,price,tag])el.oninput=()=>{yes.checked=true;edit();};
            row.append(label,level,price,tag);
            if(d.publicationFailed){const flag=document.createElement('small');flag.textContent='Publication failed';row.append(flag);}
            box.append(row);
        }
        showPicked();
    }
    async function readyPage(start=0,all=false){
        if(dirty()){applied=filters();start=0;clearReview();}
        let hits=filteredRows().length;
        const size=pageLength();
        while(batch&&!readyEnd&&(all||hits<start+size)){
            const limit=all||applied.search||applied.tag||applied.level?100:size;
            const part=await call('workspace?verified=1&batchId='+batch.batchId+'&limit='+limit+'&cursor='+encodeURIComponent(readyCursor));
            ensure(!part.next||part.next!==readyCursor,'Registry changed. Refresh.');
            for(const d of part.items){
                const saved=picked.get(d.assetId);
                if(saved&&saved.revision!==d.revision){picked.delete(d.assetId);clearReview();}
                ready.push(d);if(matches(d,applied))hits++;
            }
            readyCursor=part.next;readyEnd=!part.next;
            msg('readyRange',hits+' matched · '+ready.length+' checked');
        }
        readyStart=Math.min(start,Math.floor(Math.max(0,hits-1)/size)*size);
        drawReady();
    }
    async function selectFiltered(){
        await readyPage(readyStart,true);
        const rows=filteredRows().map(d=>picked.get(d.assetId)||d);
        clearReview();picked.clear();
        for(const d of rows)picked.set(d.assetId,d);
        drawReady();
    }
    async function assign(){
        clearReview();
        const values={level:val('bulkLevel'),price:val('bulkPrice'),collectionTag:val('bulkTag')};
        assignment({assetId:'the selection'},values);
        if(val('scopeAssign')==='matches')await selectFiltered();
        else ensure(!dirty(),'Apply the filter or clear it first.');
        ensure(picked.size,'Choose at least one verified NFT.');
        for(const [id,d] of picked)picked.set(id,{...d,...assignment(d,values)});
        drawReady();await preview();
    }
    async function preview(all=false,plan=null){
        clearReview();
        const rows=plan?.rows||Array.from(picked.values(),d=>assignment(d)).sort((a,b)=>a.position-b.position);
        if(all){
            ensure(!picked.size,'Clear the selection to preview saved prices for the whole batch.');
            const end=batch.count;
            for(let cursor=-1;cursor+1<end;){
                const data=await call('workspace?priced=1&batchId='+batch.batchId+'&after='+cursor);
                ensure(data.after>cursor,'Registry changed. Refresh and try again.');
                for(const d of data.items)if(d.position<end)
                    rows.push(assignment(d));
                cursor=data.after;
                msg('review','Reading verified items · '+rows.length+' priced');
            }
        }
        ensure(rows.length>0,'Select verified NFTs and enter levels and prices, or import level and price columns.');
        let part;
        const manifest=[];
        for(let end=rows.length;end>0;end-=100){
            part=await call('preview',{batchId:batch.batchId,id:part?.id,offset:rows.length-end,
                rows:rows.slice(Math.max(0,end-100),end),more:end>100,...(plan?{split:plan.split}:{})});
            manifest.push(part.rows);
            msg('review','Checking '+part.total+' of '+rows.length);
        }
        ensure(part.total===rows.length&&part.planSHA256,'Preview incomplete.');
        review=part;clearTimeout(reviewTimer);
        reviewTimer=setTimeout(()=>{
            if(valid()&&review===part){clearReview();msg('review','Preview expired. Preview again to approve.');}
        },90000);
        const breakdown=plan?plan.split.allocations.map(g=>'L'+g.level+' · '+countText(g.quantity)+' × '+g.price+' USDT').join('\n')+'\n':'';
        msg('review',part.total+' verified · '+part.planSHA256.slice(0,16)+'…\n'+breakdown+
            part.rows.slice(0,5).map(d=>d.assetId+' · '+d.name+' · L'+d.level+' · '+d.price+' USDT'+(d.collectionTag?' · '+d.collectionTag:'')).join('\n'));
        if(rows.length>5){
            const exportBtn=document.createElement('button');
            exportBtn.className='o-btn';exportBtn.type='button';exportBtn.textContent='Review all '+rows.length+' rows (JSON)';
            exportBtn.onclick=()=>download(part.id+'-review',{batchId:batch.batchId,planSHA256:part.planSHA256,rows:manifest.slice().reverse().flat()});
            node('review').append(document.createElement('br'),exportBtn);
        }
    }
    async function publish(){
        ensure(review&&(!smart()||!dirty()&&readSplit().valid&&tagOK()&&review.total===picked.size),'Preview this selection first.');
        const {id,planSHA256,total}=review;clearReview();
        await call('publish',{id,planSHA256,batchId:batch.batchId,confirmedCount:total});
        clearSplit();picked.clear();showTab('queue');await load(batch.batchId,after);
    }
    async function control(action){
        const data=await call('control',{batchId:batch.batchId,id:job.id,action});
        job=data.job;paintJob();follow();
    }
    let wake=null;
    const actions={
        walletTab:()=>switchPane('collections'),
        historyRefresh:()=>historyPage(),
        historyPrev:()=>{historyTrail.pop();return historyPage(historyTrail.at(-1));},
        historyNext:()=>{historyTrail.push(historyAfter);return historyPage(historyAfter);},
        filter:()=>readyPage(),resetFilters:()=>{for(const id of ['origin','search','filterLevel'])input(id).value='';return readyPage();},
        backPage:()=>readyPage(Math.max(0,readyStart-pageLength())),nextPage:()=>readyPage(readyStart+pageLength()),
        filtered:selectFiltered,assign,splitPreview,
        scan,mapped,jsons,estimate:checkGas,inventory:()=>inventory(inventoryAfter),
        firstFolder:()=>inventory(),nextFolder:()=>inventory(inventoryNext),
        earlier:()=>{mapping.offset-=20;files();},later:()=>{mapping.offset+=20;files();},
        settings:()=>node('contracts').hidden=!node('contracts').hidden,
        async switch(){await call('configure',{contract:val('contract'),revision:state.revision});await load();},
        async add(){
            const add={label:val('label'),contract:val('address'),minter:val('minter'),custody:val('custody')};
            await call('configure',{add,revision:state.revision});await load();node('contracts').hidden=true;
        },
        inspect,async connect(){
            disconnect();wallet=providers[input('provider').selectedIndex];const a=await checkWallet(true);
            await inspect();account=await checkWallet();ensure(account===a,'Account changed.');
            msg('wallet',(state.operator?'Worker':'Admin Owner')+' · Minter verified · '+short(account));
            const p=wallet;
            for(const event of ['chainChanged','accountsChanged','disconnect']){
                const fn=()=>{if(wallet===p){stop();wake?.();disconnect();}};
                p.on?.(event,fn);watchers.push(()=>p.removeListener?.(event,fn));
            }
        },
        stage,quote,async copy(){await navigator.clipboard.writeText('MINT MAINNET');input('phrase').focus();tip('Copied');},
        mint:cycle,verify:()=>{
            if(!confirmed(selected))return poll();
            download(selected.assetId+'-candidate',candidate(selected,batchCfg()));exportsDone.add(selected.assetId);
        },async discard(){
            await call('discard',{...target(),revision:selected.revision});await load(batch.batchId,after);
        },async recover(){activeHash=val('hash');ensure(/^0x[a-f0-9]{64}$/i.test(activeHash),'Enter the transaction hash.');await poll();},
        older:()=>load(null,-1,older),refresh:()=>load(batch?.batchId,after,null,selected?.assetId),
        prev:()=>load(batch.batchId,Math.max(-1,after-pageSize)),more:()=>load(batch.batchId,after+pageSize),
        hold:()=>control('pause'),continue:()=>control('resume'),retry:()=>control('retry'),
        clear:()=>{picked.clear();clearReview();drawReady();},priced:()=>preview(true),
        evidence:()=>download(selected.assetId+'-recovery',evidence(selected)),
        candidate:()=>download(selected.assetId+'-candidate',candidate(selected,batchCfg())),
        bulk:()=>exportAll(false),candidates:()=>exportAll(true),
        preview,publish,resume:()=>queued?queued():cycle()
    };
    // Local files remain in memory until sent. Only checksums and job cursors cross refreshes.
    const checksum=async blob=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
    const zipPicks=new Set();
    let media,upload,art=[],gaps=false,archive,zipTimer,zipStart=0,refreshVersion=0;
    const incomplete=()=>upload&&!['Queued','Cancelled'].includes(upload.status);
    function mediaDraw(){
        const enabled=media?.enabled&&media.configured,work=incomplete();
        msg('pinState',enabled?'On':'Off');
        msg('pinInfo',!media?.configured?'Pinata is not configured. Manual CIDs are available.':
            enabled?'Verified folders enter the queue. Signing stays manual.':'Manual CID entry stays available.');
        btn('pinToggle').textContent=media?.enabled?'Disable · 2FA':'Enable · 2FA';
        btn('pinToggle').disabled=!!busy||!media?.configured&&!media?.enabled;
        for(const k of ['files','dir'])btn(k).disabled=!!busy||!enabled;
        input('pinTag').disabled=!!busy||!!work||!enabled;
        btn('pinStart').hidden=!!work;btn('pinCancel').hidden=btn('pinRetry').hidden=!work;
        btn('pinStart').disabled=!!busy||!enabled||!art.length||gaps&&!input('allowGaps').checked;
        btn('pinRetry').disabled=!!busy||!enabled||!!upload?.busy||upload?.status==='Cancelling';
        btn('pinCancel').disabled=!!busy||!!upload?.busy;
        const scope=val('scope');
        msg('zipScope',!batch?'Choose a mint batch.':scope==='single'?'Current NFT · '+(selected?.assetId||'Choose an item'):
            scope==='selected'?zipPicks.size+' selected · Use the registry pages to choose more.':'Batch '+batch.batchId.slice(0,8)+' · '+batch.count+' items');
        node('zipChoices').hidden=scope!=='selected';
        btn('zip').disabled=!!busy||!batch||scope==='single'&&!selected||scope==='selected'&&!zipPicks.size||['Queued','Running'].includes(archive?.status);
        btn('zipRetry').hidden=archive?.status!=='Failed'||archive.expired;
    }
    function choices(){
        const box=node('zipChoices');box.replaceChildren();
        if(val('scope')==='selected')for(const row of items){
            const line=document.createElement('label'),cb=document.createElement('input');
            line.className='mx-item';cb.type='checkbox';cb.checked=zipPicks.has(row.assetId);
            cb.onchange=()=>{if(cb.checked)zipPicks.add(row.assetId);else zipPicks.delete(row.assetId);mediaDraw();};
            line.append(cb,row.assetId);box.append(line);
        }
        mediaDraw();
    }
    function showPin(){
        if(incomplete())input('pinTag').value=upload.tag;
        msg('pinProgress',upload?upload.status+' · '+upload.offset+' / '+upload.total+' verified'+
            (upload.message?' · '+upload.message:upload.needsFiles&&!art.length?' · Reselect the original files to resume.':''):'');
        mediaDraw();
    }
    async function pinStatus(){
        media=await call('workspace?media=1');upload=media.upload;showPin();
    }
    function pickFiles(list){
        art=[];gaps=false;input('allowGaps').checked=false;node('pinGaps').hidden=true;
        const files=Array.from(list).sort((a,b)=>parseInt(a.name,10)-parseInt(b.name,10));
        let last=0;const missing=[];
        for(const file of files){
            const n=parseInt(file.name,10);
            if(!/^\d{1,9}\.(png|jpe?g|gif|webp)$/i.test(file.name)||!n||n===last||!file.size||file.size>15728640){
                msg('pinFiles','Check numbering, format or size · '+file.name);mediaDraw();return;
            }
            if(last&&n!==last+1)missing.push(last+2===n?last+1:(last+1)+'–'+(n-1));
            last=n;
        }
        art=files;gaps=!!missing.length;node('pinGaps').hidden=!gaps;
        msg('pinFiles',files.length+' files'+(gaps?' · Missing numbers · '+missing.slice(0,12).join(', '):''));mediaDraw();
    }
    for(const k of ['art','dir'])input(k).onchange=()=>{pickFiles(input(k).files);input(k).value='';};
    input('allowGaps').onchange=mediaDraw;input('scope').onchange=choices;
    const drop=node('drop');
    drop.ondragover=e=>e.preventDefault();
    drop.ondrop=async e=>{
        e.preventDefault();if(busy||!media?.enabled)return;
        const entries=Array.from(e.dataTransfer.items||[],i=>i.webkitGetAsEntry?.()).filter(Boolean);
        if(!entries.some(i=>i.isDirectory))return pickFiles(e.dataTransfer.files);
        try{
            ensure(entries.length===1,'Choose one folder.');
            const reader=entries[0].createReader(),files=[];
            for(;;){
                const group=await new Promise((ok,no)=>reader.readEntries(ok,no));
                if(!group.length)break;
                for(const entry of group){
                    ensure(entry.isFile,'Select a folder of numbered images.');
                    files.push(await new Promise((ok,no)=>entry.file(ok,no)));
                }
            }
            if(valid()&&!busy)pickFiles(files);
        }catch{pickFiles([]);msg('pinFiles','Use Choose folder to select one numbered folder.');}
    };
    async function pinRun(){
        if(!incomplete())upload=null;
        try{
            while(valid()&&upload?.status!=='Queued'){
                const offset=upload?.offset||0,tag=upload?.tag??val('pinTag');
                if(!upload||upload.needsFiles){
                    ensure(art.length&&(!upload||upload.total===art.length),'Reselect the same artwork to resume.');
                    ensure(!gaps||input('allowGaps').checked,'Confirm the sequence gaps.');
                    const group=[];let bytes=0;
                    for(const file of art.slice(offset,offset+100)){
                        if(bytes+file.size>33554432)break;
                        group.push(file);bytes+=file.size;
                    }
                    ensure(group.length,'Check the original files.');
                    if(upload?.status!=='Upload'){
                        const files=[];
                        for(const f of group)files.push({file:f.name,size:f.size,sha256:await checksum(f)});
                        let result;
                        do{
                            result=await call('pinplan',{id:upload?.id,contract:state.active,tag,offset,total:art.length,files,keepGaps:input('allowGaps').checked});
                        }while(result.indexing);
                        upload=result.upload;
                    }
                    msg('pinProgress','Uploading '+(offset+1)+'–'+(offset+group.length)+' of '+art.length);
                    const body=new Blob(group,{type:'application/octet-stream'});
                    const response=await request('/api/admin/nft-mint/pinbytes?id='+upload.id+'&part='+upload.part,
                        {method:'POST',body,cache:'no-store',signal:AbortSignal.timeout(120000)});
                    const result=await response.json();
                    ensure(response.ok&&result.success,result.message||'Retry the upload.');
                    upload=result.upload;
                }else upload=(await call('pincontinue',{id:upload.id,part:upload.part})).upload;
                showPin();
            }
            if(valid()){
                art=[];msg('pinFiles','');node('pinGaps').hidden=true;
                showTab('queue');await load(upload.id);
            }
        }catch(e){
            await pinStatus().catch(()=>{});msg('pinProgress',e.publicText||e.message||'Retry failed uploads.');throw e;
        }
    }
    async function pinCancel(){
        if(!confirm('Release unqueued claims? Existing pins will be kept.'))return;
        do{upload=(await call('pincancel',{id:upload.id})).upload;}while(upload.status==='Cancelling');
        showPin();
    }
    async function saveZip(link){
        const res=await request(link.url,{cache:'no-store'});
        ensure(res.ok,'Archive unavailable. Refresh or prepare a new ZIP.');
        const blob=await res.blob();
        ensure(blob.size===link.bytes&&await checksum(blob)===link.sha256,'Checksum mismatch. Regenerate this part.');
        const a=document.createElement('a'),url=URL.createObjectURL(blob);
        a.href=url;a.download=link.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
        msg('zipStatus','SHA-256 verified · '+link.name);
    }
    async function zipCheck(start=0){
        clearTimeout(zipTimer);
        const v=++refreshVersion,data=await call('workspace?download=1&start='+start);
        if(v!==refreshVersion)return;
        archive=data.archive;zipStart=start;
        const box=node('zipLinks');box.replaceChildren();
        btn('zipPrev').hidden=!start;btn('zipNext').hidden=!(archive?.status==='Ready'&&archive.parts>start+20);
        if(archive){
            const j=archive;
            msg('zipStatus',j.expired?'Backup expired. Prepare a new ZIP.':
                j.status+' · '+j.processed+' / '+j.total+' checked · '+j.matched+' matched'+
                (j.status==='Ready'?' · Expires '+new Date(j.expires).toLocaleTimeString():'')+(j.message?' · '+j.message:''));
            for(const link of data.links||[]){
                const row=document.createElement('div'),save=document.createElement('button'),sum=document.createElement('small');
                row.className='mx-item';save.type='button';save.className='o-btn';save.textContent='Download '+link.name;
                save.onclick=()=>perform('saveZip',()=>saveZip(link));
                sum.textContent='SHA-256 · '+link.sha256.match(/.{1,12}/g).join(' ');
                row.append(save,sum);box.append(row);
            }
            if(!j.expired&&['Running','Queued'].includes(j.status))zipTimer=setTimeout(()=>{
                if(valid())zipCheck().catch(()=>msg('zipStatus','Refresh to check your backup.'));
            },3500);
        }
        mediaDraw();
    }
    async function startZip(){
        const mode=val('scope'),ids=mode==='selected'?[...zipPicks]:mode==='single'?[selected.assetId]:[];
        let id;
        for(let i=0;i<Math.max(1,ids.length);i+=100){
            const result=await call('backup',{mode,kind:val('kind'),batchId:batch.batchId,artwork:input('artwork').checked,
                ids:ids.slice(i,i+100),id,offset:i,more:i+100<ids.length});
            id=result.archive.id;
        }
        await zipCheck();
    }
    Object.assign(actions,{
        files:()=>input('art').click(),dir:()=>input('dir').click(),pinStatus,pinStart:pinRun,pinRetry:pinRun,pinCancel,
        async pinToggle(){await call('pinpolicy',{enabled:!media.enabled,revision:media.revision});await pinStatus();},
        zip:startZip,zipCheck:()=>zipCheck(),zipPrev:()=>zipCheck(Math.max(0,zipStart-20)),zipNext:()=>zipCheck(zipStart+20),
        async zipRetry(){await call('backupretry',{id:archive.id});await zipCheck();}
    });
    async function perform(name,fn){
        if(busy||!valid())return;
        busy=name;paused=false;tip('');draw();
        try{await fn();}
        catch(e){
            if(valid()){
                stop();if(!['stage','quote','mint','verify','recover','resume'].includes(name))paused=false;estimate=null;queued=null;msg('gas','');
                const reason=e.publicText||e.message||'Check this item before retrying.';
                if(name==='splitPreview'||name==='publish'&&smart()){
                    clearReview();msg('review',reason);
                    input('reviewPanel').hidden=false;
                    input('reviewPanel').scrollIntoView({block:'nearest'});
                }
                if(['scan','mapped','jsons'].includes(name))msg('mapping',reason);
                if(['estimate','quote','mint'].includes(name))msg('budget',reason);
                tip(reason,true);
                if(name==='stage')await load().catch(()=>{});
            }
        }finally{busy='';draw();}
    }
    for(const [name,fn] of Object.entries(actions))btn(name).onclick=()=>perform(name,fn);
    btn('pause').onclick=()=>{stop();wake?.();tip('Paused · Any open wallet prompt still needs a decision.');draw();};
    input('history').onchange=()=>perform('history',()=>load(val('history')));
    input('cid').oninput=input('folderTag').oninput=clearMapping;
    input('gap').onchange=drawMapping;
    input('limit').onchange=()=>perform('limit',()=>{pageSize=Number(val('limit'));return load(batch?.batchId);});
    input('all').onchange=()=>{
        clearReview();
        for(const d of visible){
            if(input('all').checked)picked.set(d.assetId,picked.get(d.assetId)||d);else picked.delete(d.assetId);
        }
        drawReady();
    };
    input('readyLimit').onchange=()=>perform('page',()=>readyPage());
    for(const id of ['search','origin','filterLevel','bulkPrice','bulkLevel','bulkTag','scopeAssign']){
        input(id).oninput=()=>{clearReview();publicationControls();};
        if(['search','origin','filterLevel'].includes(id))input(id).onkeydown=e=>{
            if(e.key==='Enter'){e.preventDefault();perform('filter',()=>readyPage());}
        };
    }
    projectRole(null);showTab('collections');
    // Keep native file pickers on the direct user gesture, before the busy-state lock.
    btn('files').onclick=()=>input('art').click();btn('dir').onclick=()=>input('dir').click();
    return perform('load',async()=>{
        await load();
        await Promise.all([pinStatus().catch(()=>msg('pinInfo','Auto-pin unavailable. Manual CIDs are available.')),
            zipCheck().catch(()=>msg('zipStatus','Refresh backup status.'))]);
    });
}
window.tcmMint={mount};
})();
