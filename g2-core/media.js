/* Member media. Authorization stays on the API origin and never enters a URL. */
(() => {
    'use strict';
    const origin=['localhost','127.0.0.1'].includes(location.hostname)?
        'http://localhost:5000':'https://tcm-bakend.onrender.com';
    const MB=1024*1024;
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
                throw Error(data?.message||'File unavailable. Please try again.');
            }
            const result=json?await response.json():await response.blob();
            if(session!==token())throw Error('Please sign in again.');
            return result;
        }finally{clearTimeout(timer);}
    }
    async function upload(kind,file){
        const limit=({'chat/images':3,'chat/videos':15,'chat/docs':5,'chat/audio':5,support:3,avatars:300/1024})[kind];
        if(!limit||!file?.size||!file.name||!file.type)throw Error('Please choose a supported file.');
        if(file.size>limit*MB)throw Error('Choose a file up to '+limit+' MB.');
        const data=await request('/api/media/'+kind,{method:'POST',body:file,headers:{
            'Content-Type':file.type.split(';')[0],'X-File-Name':encodeURIComponent(file.name)
        }});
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
    window.TCMedia=Object.freeze({upload,blob,compressAvatar,setAvatar});
})();
