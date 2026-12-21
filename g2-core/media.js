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
            case 'video/mp4': case 'video/quicktime': case 'video/webm': return policy.maxVideoBytes;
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
            const response=await fetch(origin+path,{...options,signal:ctrl.signal,
                cache:!options.method&&(validPath(path)||/^\/api\/chat\/media\/[a-f0-9]{40}$/.test(path))?'default':'no-store',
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
    async function upload(kind,file,active=()=>true,transfer){
        const chat=/^chat\/(?:images|videos|docs|audio)$/.test(kind);
        if(!file?.size||!file.name||!file.type)throw Error('Please choose a supported file.');
        if(chat){
      const session=sessionKey();
      await checkUpload(file);
      if(session!==sessionKey()||!active())throw Error('Upload cancelled.');
    }
        else{
            const limit=kind==='support'?(Object.values(clipTypes).includes(file.type)?clipLimit:3*MB):kind==='avatars'?300*1024:0;
            if(!limit||file.size>limit)throw Error('Please choose a supported file within the size limit.');
        }
        let data;
        try{
            data=chat&&transfer?await post(file,transfer.signal,transfer.progress,null,kind):await request('/api/media/'+kind,{method:'POST',body:file,headers:{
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
    const compressAvatar=file=>compressPhoto(file,false);
    async function compressPhoto(file,support){
        if(!support&&(!file?.size||file.size>8*MB||!/^image\/(jpeg|webp|png)$/.test(file.type)))
            throw Error('Choose a JPEG, PNG or WebP photo up to 8 MB.');
        const image=new Image(),src=URL.createObjectURL(file);
        try{
            image.src=src;
            if(image.decode)await image.decode();
            else await new Promise((yes,no)=>{image.onload=yes;image.onerror=no;});
            const w=image.naturalWidth,h=image.naturalHeight;
            if(!w||!h||support&&w*h>64000000)throw Error('Choose a smaller photo.');
            const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
            // Re-encode pixels only. The original metadata and EXIF never leave this device.
            const sizes=support?[[1920,.88],[1600,.82],[1280,.78],[1024,.72],[850,.65],[640,.60]]:
                [[1024,.89],[960,.80],[800,.73],[640,.66],[480,.55]];
            for(const [edge,q] of sizes){
                const scale=Math.min(1,edge/Math.max(w,h));
                canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
                ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
                ctx.drawImage(image,0,0,canvas.width,canvas.height);
                const bytes=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
                if(bytes?.size&&bytes.size<=(support?500:300)*1024&&bytes.type==='image/jpeg')
                    return new File([bytes],support?'photo.jpg':'profile.jpg',{type:bytes.type});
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

    // Both composers prepare media locally. Private chat still enforces the current upload policy.
    const clipTypes={mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'};
    const clipLimit=15*MB;
    const clipHint='Choose a 720p or smaller MP4, MOV or WebM up to 15 MB.';
    const validPath=path=>typeof path==='string'&&/^\/api\/media\/support\/[a-f0-9]{40}$/.test(path);
    const sizeLabel=n=>n>=MB?(n/MB).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';
    function make(tag,cls,text){
        const n=document.createElement(tag);
        n.className=cls;
        if(text)n.textContent=text;
        if(tag==='button')n.type='button';
        return n;
    }
    function visual(video){
        if(video){
            const v=make('video','sm-visual');
            v.playsInline=true;v.preload='metadata';v.controls=true;
            return v;
        }
        const img=make('img','sm-visual');
        img.alt='Support attachment';img.loading='lazy';img.decoding='async';
        return img;
    }
    async function prepare(file,preview,signal){
        if(!file.size)throw Error('This file is empty.');
        const ext=file.name.split('.').pop().toLowerCase();
        const type=file.type.split(';')[0].trim().toLowerCase();
        const fallback={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
        const mime=Object.hasOwn(clipTypes,ext)?clipTypes[ext]:
            (!type||type==='application/octet-stream'||type==='image/jpg')&&Object.hasOwn(fallback,ext)?fallback[ext]:type;
        if(!Object.values(clipTypes).includes(mime)){
            if(!/^image\/(?:jpeg|png|webp|heic|heif|avif)$/.test(mime)||file.size>25*MB)
                throw Error('Choose a photo up to 25 MB or a video up to 15 MB.');
            return compressPhoto(file,true);
        }
        if(file.size>clipLimit)throw Error(clipHint);
        const video=preview(file,true);
        await new Promise((resolve,reject)=>{
            const fail=()=>finish(Error('Cannot preview this video. Try an H.264 MP4 at 720p.'));
            const timer=setTimeout(fail,12000);
            function finish(error){
                clearTimeout(timer);video.onloadedmetadata=video.onerror=null;
                signal.removeEventListener('abort',fail);
                if(error)reject(error);else resolve();
            }
            video.onloadedmetadata=()=>finish();
            video.onerror=fail;
            signal.addEventListener('abort',fail,{once:true});
        });
        const w=video.videoWidth,h=video.videoHeight;
        if(!w||!h||Math.max(w,h)>1280||Math.min(w,h)>720)throw Error(clipHint);
        // Preserve the original audio and video tracks, including on devices without a video encoder.
        return new File([file],'clip.'+Object.keys(clipTypes).find(k=>clipTypes[k]===mime),{type:mime});
    }
    function post(file,signal,progress,admin,kind='support'){
        const session=admin?admin.token:token();
        if(!session||signal.aborted)throw Error('Please sign in again.');
        return new Promise((resolve,reject)=>{
            const xhr=new XMLHttpRequest();
            const abort=()=>xhr.abort();
            xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total)progress(Math.floor(100*e.loaded/e.total));};
            xhr.open('POST',admin?admin.origin+'/api/admin/support/media':origin+'/api/media/'+kind);
            xhr.responseType='json';xhr.timeout=120000;
            xhr.setRequestHeader('Authorization','Bearer '+session);
            xhr.setRequestHeader('Content-Type',file.type);
            xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));
            xhr.onload=()=>{
                const data=xhr.response;
                if(!(admin?admin.current():session===token()))return reject(Error('Please sign in again.'));
                if(admin&&xhr.status===401)admin.expired();
                if(kind!=='support'){
                    if(xhr.status<200||xhr.status>=300||data?.success!==true)
                        return reject(Object.assign(Error(data?.message||'Upload failed.'),{status:xhr.status}));
                    if(data.media?.kind!==kind.slice(5))return reject(Error('Invalid attachment.'));
                    return resolve(data);
                }
                if(xhr.status<200||xhr.status>=300||data?.success!==true||!validPath(data.media?.url)||
                    data.media.url!=='/api/media/support/'+data.media.id)
                    return reject(Error(data?.message||'Upload failed. Choose the file again.'));
                resolve(data.media.url);
            };
            xhr.onerror=xhr.ontimeout=()=>reject(Error('Upload interrupted. Check your connection and try again.'));
            xhr.onabort=()=>reject(Error('Upload cancelled.'));
            xhr.onloadend=()=>signal.removeEventListener('abort',abort);
            signal.addEventListener('abort',abort,{once:true});
            xhr.send(file);
        });
    }
    function composer(onChange,getAdminSession,chat){
        const bar=make('div','sm-compose'),panel=make('div','sm-preview'),info=make('div','sm-info');
        const remove=make('button','sm-remove','×'),progress=make('progress','sm-progress');
        progress.max=100;progress.setAttribute('aria-label','Upload progress');
        remove.setAttribute('aria-label','Remove attachment');
        info.setAttribute('role','status');
        const summary=make('div','sm-summary');
        summary.append(info,progress);panel.append(summary,remove);panel.hidden=true;
        let draft=null,source='',thumb=null,open=null,uploading=false;
        const submit=chat?make('button','sm-send','Send'):null;
        if(chat){submit.hidden=true;panel.insertBefore(submit,remove);}
        function dispose(){
            if(thumb){if(thumb.tagName==='VIDEO')thumb.pause();thumb.removeAttribute('src');thumb.remove();thumb=null;}
            if(open){open.remove();open=null;}
            if(source)URL.revokeObjectURL(source);
            source='';
        }
        function clear(path=''){
            draft?.abort();draft=null;uploading=false;dispose();
            panel.hidden=!path;info.textContent=path?'Attachment ready':'';progress.hidden=true;
            if(chat){submit.onclick=null;submit.hidden=true;remove.disabled=false;chat.drafting(false);}
            else onChange(path);
        }
        remove.addEventListener('click',()=>clear());
        async function select(file){
            clear();
            let session;
            try{session=getAdminSession?.();}catch{panel.hidden=false;info.textContent='Please sign in again.';return;}
            const memberKey=session?null:sessionKey();
            const current=()=>session?session.current():memberKey===sessionKey();
            const {signal}=draft=new AbortController();
            uploading=true;panel.hidden=false;info.textContent='Preparing preview…';
            chat?.drafting(true);
            function preview(blob,video){
                thumb=visual(video);source=URL.createObjectURL(blob);thumb.src=source;
                if(video)thumb.controls=false;
                open=make('button',video?'sm-thumb sm-clip':'sm-thumb');
                open.setAttribute('aria-label',video?'Preview video':'Preview photo');
                open.addEventListener('click',()=>showMedia(video,()=>blob,signal,!!chat));
                open.append(thumb);panel.prepend(open);return thumb;
            }
            try{
                const output=await prepare(file,preview,signal);
                if(signal.aborted)return;
                if(!current())throw Error('Please sign in again.');
                if(!thumb)preview(output,false);
                const size=sizeLabel(output.size);
                const label=output.type.startsWith('video/')?'Video':output.size<file.size?'Compressed':'Photo';
                progress.hidden=false;
                function update(n){
                    progress.value=n;
                    info.textContent=size+' · '+(n<100?'Uploading '+n+'%':'Saving…');
                }
                if(chat){
                    // Never spend an upload slot until the member taps Send.
                    progress.hidden=true;
                    await checkUpload(output);
                    if(signal.aborted)return;
                    if(!current()||!chat.active())return clear();
                    const kind=output.type.startsWith('video/')?'videos':'images';
                    const operation={transfer:{signal,progress:update,binding(){
                        remove.disabled=true;info.textContent='Sending…';
                    }}};
                    info.textContent=label+' · '+size;
                    submit.hidden=submit.disabled=false;
                    submit.onclick=async()=>{
                        if(uploading||signal.aborted||!current()||!chat.active())return;
                        uploading=submit.disabled=true;progress.hidden=false;update(0);
                        const sent=await chat.send(kind,output,operation);
                        if(signal.aborted)return;
                        if(sent)return clear();
                        // Retry the same media ID even if the send acknowledgement was lost.
                        uploading=false;progress.hidden=true;remove.disabled=submit.disabled=false;
                        info.textContent=size+' · Try again';
                    };
                    return;
                }
                update(0);
                const path=await post(output,signal,update,session);
                if(signal.aborted)return;
                if(!current())throw Error('Please sign in again.');
                info.textContent=label+' · '+size+' · Ready';
                onChange(path);
            }catch(e){
                if(!signal.aborted){
                    dispose();info.textContent=e.name==='EncodingError'?'Cannot open this photo. Choose a JPEG or PNG.':e.message||'Choose another file.';
                }
            }finally{
                if(!signal.aborted){progress.hidden=true;uploading=false;}
            }
        }
        function picker(camera){
            const button=make('button','sm-pick',camera?'📷 Camera':'📎 Gallery/Video');
            if(chat){
                button.addEventListener('click',()=>chat.pick(camera?'camera':'gallery'));
                bar.append(button);return;
            }
            const input=make('input','sm-source');
            input.type='file';input.hidden=true;
            input.accept=camera?'image/*':'image/*,.mp4,.mov,.webm,video/mp4,video/quicktime,video/webm';
            if(camera)input.setAttribute('capture','environment');
            button.addEventListener('click',()=>input.click());
            input.addEventListener('change',()=>{
                const file=input.files?.[0];input.value='';
                if(file&&!button.disabled)void select(file);
            });
            bar.append(button,input);
        }
        picker(true);picker(false);bar.append(panel);
        return {bar,clear,select,get busy(){return uploading;},set disabled(value){
            for(const el of bar.querySelectorAll('button,input'))el.disabled=value;
        }};
    }

    // Observe private photos only until visible. Video bytes are fetched on explicit play.
    const waiting=new Map();
    let visible,cleanup;
    function forget(btn){
        waiting.delete(btn);visible.unobserve(btn);
        if(!waiting.size)cleanup.disconnect();
    }
    function lazyPhoto(btn,show){
        if(!window.IntersectionObserver)return void show();
        if(!visible){
            visible=new IntersectionObserver(entries=>{
                for(const item of entries){
                    const render=waiting.get(item.target);
                    if(item.isIntersecting&&render){forget(item.target);void render();}
                }
            });
            cleanup=new MutationObserver(()=>{
                for(const n of waiting.keys())if(!n.isConnected)forget(n);
            });
        }
        if(!waiting.size)cleanup.observe(document.body,{childList:true,subtree:true});
        waiting.set(btn,show);visible.observe(btn);
    }
    function attachment(record,fetchBlob){
        const video=record.mediaType==='video',btn=make('button','sm-attachment');
        const label=make('span','sm-caption',video?'▶  Play video':'View photo');
        btn.append(label);
        if(!video)btn.classList.add('sm-photo');
        if(!video)lazyPhoto(btn,async()=>{
            if(!btn.isConnected)return;
            try{
                const file=await fetchBlob();
                if(!btn.isConnected||!file.type.startsWith('image/'))return;
                const img=visual(false),url=URL.createObjectURL(file);
                try{
                    img.src=url;btn.prepend(img);
                    await img.decode();
                }finally{URL.revokeObjectURL(url);}
            }catch{/* Keep the explicit open action for retry. */}
        });
        btn.addEventListener('click',()=>showMedia(video,fetchBlob));
        return btn;
    }
    async function showMedia(video,fetchBlob,signal,privateChat=false){
            if(signal?.aborted)return;
            const dialog=make('dialog','s5-image-dialog sm-viewer');
            const close=make('button','sm-exit','×'),hint=make('span','sm-hint','Opening…');
            close.setAttribute('aria-label','Close media');close.onclick=()=>dialog.close();
            dialog.setAttribute('aria-label',privateChat?'Private attachment preview':video?'Support video':'Support photo');
            dialog.append(close,hint);document.body.append(dialog);
            const media=visual(video);
            let url='';
            const dismiss=()=>dialog.close();
            signal?.addEventListener('abort',dismiss,{once:true});
            dialog.onclose=()=>{
                signal?.removeEventListener('abort',dismiss);
                if(video)media.pause();
                media.removeAttribute('src');if(url)URL.revokeObjectURL(url);
                dialog.remove();
            };
            dialog.showModal();
            try{
                const file=await fetchBlob();
                if(!dialog.open)return;
                const isClip=file.type.startsWith('video/');
                if(isClip!==video||!isClip&&!file.type.startsWith('image/'))throw Error();
                media.onerror=()=>{media.remove();hint.textContent='This device cannot display the file.';};
                url=URL.createObjectURL(file);media.src=url;dialog.append(media);hint.textContent='';
                if(video)media.play().catch(()=>{ /* Native play controls remain available. */ });
            }catch{hint.textContent='Attachment unavailable. Close and try again.';}
    }
    window.TCMSupportMedia=Object.freeze({composer,attachment});

    window.TCMedia=Object.freeze({privateComposer:actions=>composer(null,null,actions),upload,blob,compressAvatar,setAvatar,refreshPolicy,checkUpload,
        get policy(){return current;},limitBytes:mime=>limitBytes(mime,current),
        downloadLimit:mime=>limitBytes(mime,hard)});
})();
