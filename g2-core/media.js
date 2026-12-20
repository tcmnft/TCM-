/* Member media. Authorization stays on the API origin and never enters a URL. */
(() => {
    'use strict';
    // The server imports these exact limits through lib/chat-storage-policy.cjs.
    // The browser uses its own local copy only for preflight and display.
    const MB=1024*1024;
    const free=Object.freeze({
        maxImageBytes:5*MB, maxAudioBytes:5*MB, maxDocumentBytes:25*MB,
        maxPdfBytes:25*MB, maxVideoBytes:20*MB, mediaRetentionDays:60,
        storageBudgetBytes:5*1024*MB, // Planning reference only, never an enforced bucket quota.
        autoDelete:false, pricesMinor:Object.freeze({INR:0,USD:0})
    });
    // Retained files stay downloadable after an Owner lowers new-upload limits.
    const hard=Object.freeze({maxImageBytes:10*MB,maxAudioBytes:10*MB,
        maxDocumentBytes:50*MB,maxPdfBytes:50*MB,maxVideoBytes:50*MB});
    function limitBytes(mime,policy=free) {
        switch(String(mime).split(';')[0].trim().toLowerCase()){
            case 'application/pdf': return policy.maxPdfBytes;
            case 'video/mp4': case 'video/webm': return policy.maxVideoBytes;
            case 'audio/webm': case 'audio/ogg': case 'audio/mp4': case 'audio/mpeg': return policy.maxAudioBytes;
            case 'image/gif': // Legacy downloads only. Uploads use the server's restricted format list.
            case 'image/png': case 'image/jpeg': case 'image/webp': return policy.maxImageBytes;
            case 'text/plain': case 'application/msword':
            case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': return policy.maxDocumentBytes;
            default: return 0;
        }
    }
    if(typeof module==='object' && module.exports){
        module.exports=Object.freeze({free,hard,limitBytes});
        return;
    }
    const origin=['localhost','127.0.0.1'].includes(location.hostname)?
        'http://localhost:5000':'https://tcm-bakend.onrender.com';
    const token=()=>localStorage.getItem('token');
    async function request(path,options={},timeout=120000){
        const session=token();
        if(!session)throw Error('Please sign in again.');
        const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
        try{
            const response=await fetch(origin+path,{...options,signal:ctrl.signal,cache:'no-store',
                credentials:'omit',redirect:'error',headers:{...options.headers,Authorization:'Bearer '+session}});
            const json=response.headers.get('content-type')?.includes('application/json');
            if(!response.ok){
                const data=json?await response.json().catch(()=>null):null;
                throw Object.assign(Error(data?.message||'File unavailable. Please try again.'),{status:response.status});
            }
            const result=json?await response.json():await response.blob();
            if(session!==token())throw Error('Please sign in again.');
            return result;
        }finally{clearTimeout(timer);}
    }
    let current=free,expires=0,scope='',flight=null;
    const sessionKey=()=>JSON.stringify([localStorage.getItem('uid'),token()]);
    const policyError=message=>Object.assign(Error(message),{publicMessage:message});
    const unavailable=()=>policyError('Cannot check upload limits. Reopen attachments to try again.');
    function refreshPolicy(force=false){
        const key=sessionKey();
        if(key!==scope){current=free;scope=key;expires=0;flight=null;}
        if(!force&&Date.now()<expires)return Promise.resolve(current);
        if(flight)return flight;
        const pending=request('/api/media/chat/policy',{},10000).then(data=>{
            const p=data?.policy;
            if(!data?.success||scope!==key||sessionKey()!==key||flight!==pending||!p||
                Object.entries(hard).some(([field,max])=>!Number.isSafeInteger(p[field])||
                    p[field]<MB||p[field]>max||p[field]%MB!==0)||
                p.maxDocumentBytes!==p.maxPdfBytes||typeof p.pressureActive!=='boolean'||
                !(p.dailyLimit===null&&p.remaining===null||Number.isInteger(p.dailyLimit)&&p.dailyLimit>=1&&
                    p.dailyLimit<=500&&Number.isInteger(p.remaining)&&p.remaining>=0&&p.remaining<=p.dailyLimit))
                throw unavailable();
            current=Object.freeze(p);
            expires=Date.now()+15000;
            return current;
        }).catch(()=>{throw unavailable();}).finally(()=>{if(flight===pending)flight=null;});
        flight=pending;
        return pending;
    }
    const dailyMessage='Daily upload limit reached. Try again after midnight IST.';
    async function checkUpload(file){
        const cached=scope===sessionKey()&&Date.now()<expires;
    let p=await refreshPolicy();
        const cap=()=>limitBytes(file.type,p);
        // Retry a cached denial once, including after a midnight reset or a limit increase.
        if(cached&&(p.remaining===0||file.size>cap()))p=await refreshPolicy(true);
        if(p.remaining===0)throw policyError(dailyMessage);
        if(!cap())throw policyError('Please choose a supported file.');
        if(file.size>cap())throw policyError((p.pressureActive&&file.type.startsWith('video/')?
            'Storage is busy. Choose a video':'Choose a file')+' up to '+cap()/MB+' MB.');
    }
    async function upload(kind,file,active=()=>true){
        const chat=/^chat\/(?:images|videos|docs|audio)$/.test(kind);
        if(!file?.size||!file.name||!file.type)throw Error('Please choose a supported file.');
        if(chat){
      const session=sessionKey();
      await checkUpload(file);
      if(session!==sessionKey()||!active())throw Error('Upload cancelled.');
    }
        else{
            const limit=kind==='support'?3*MB:kind==='avatars'?300*1024:0;
            if(!limit||file.size>limit)throw Error('Please choose a supported file within the size limit.');
        }
        let data;
        try{
            data=await request('/api/media/'+kind,{method:'POST',body:file,headers:{
                'Content-Type':file.type.split(';')[0],'X-File-Name':encodeURIComponent(file.name)
            }});
        }catch(error){
            if(chat){
                expires=0;
                if(error.status===429)throw policyError(error.message===dailyMessage?dailyMessage:'Too many uploads. Please wait and try again.');
                if(error.status===413)throw policyError(/^Choose a file up to \d{1,2} MB\.$/.test(error.message)?
                    error.message:'File too large. Reopen attachments to check the latest limits.');
            }
            throw error;
        }
        if(chat&&current.dailyLimit!=null)expires=0;
        if(!data?.success||!/^[a-f0-9]{40}$/.test(data.media?.id))throw Error('Please try uploading again.');
        return data.media;
    }
    async function blob(path){
        if(!/^\/api\/(?:chat\/media|media\/(?:support|maintenance))\/[a-f0-9]{40}$/.test(path))
            throw Error('File unavailable.');
        const result=await request(path);
        if(!(result instanceof Blob))throw Error('File unavailable.');
        return result;
    }
    async function compressAvatar(file){
        if(!file?.size||file.size>8*MB||!/^image\/(jpeg|webp|png)$/.test(file.type))
            throw Error('Choose a JPEG, PNG or WebP photo up to 8 MB.');
        const image=new Image(),src=URL.createObjectURL(file);
        try{
            image.src=src;
            if(image.decode)await image.decode();
            else await new Promise((yes,no)=>{image.onload=yes;image.onerror=no;});
            const w=image.naturalWidth,h=image.naturalHeight;
            if(!w||!h)throw Error('Choose another photo.');
            const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
            // Re-encode pixels only. The original metadata and EXIF never leave this device.
            for(const [edge,q] of [[1024,.89],[960,.80],[800,.73],[640,.66],[480,.55]]){
                const scale=Math.min(1,edge/Math.max(w,h));
                canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
                ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
                ctx.drawImage(image,0,0,canvas.width,canvas.height);
                const bytes=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
                if(bytes?.size&&bytes.size<=300*1024&&bytes.type==='image/jpeg')
                    return new File([bytes],'profile.jpg',{type:bytes.type});
            }
            throw Error('Try a smaller photo.');
        }finally{URL.revokeObjectURL(src);}
    }
    async function setAvatar(file){
        const uid=localStorage.getItem('uid'),session=token();
        const media=await upload('avatars',file);
        if(session!==token()||uid!==localStorage.getItem('uid'))throw Error('Please sign in again.');
        const result=await request('/api/user/upload-avatar',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({uid,mediaId:media.id})},20000);
        if(!result.success||media.url!=='https://tcm-bakend.onrender.com/api/media/avatar/'+media.id)
            throw Error('Please try uploading again.');
        return media.url;
    }
    window.TCMedia=Object.freeze({upload,blob,compressAvatar,setAvatar,refreshPolicy,checkUpload,
        get policy(){return current;},limitBytes:mime=>limitBytes(mime,current),
        downloadLimit:mime=>limitBytes(mime,hard)});
})();
