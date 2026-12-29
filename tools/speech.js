/* Build step: puts the speech program (whisper.cpp) and the Balanced language model inside the Windows installer,
   so the live transcript works offline right after install. Runs on the build machine only. */
const fs=require('fs'),path=require('path'),https=require('https'),{execFileSync}=require('child_process');
const out=path.join(__dirname,'..','speech');fs.mkdirSync(path.join(out,'bin'),{recursive:true});fs.mkdirSync(path.join(out,'models'),{recursive:true});
fs.writeFileSync(path.join(out,'README.txt'),'Speech files for the ZionPro live transcript.\n');
if(process.platform!=='win32'){console.log('speech: not Windows, nothing to bundle');process.exit(0);}
const get=(url,dest)=>new Promise((res,rej)=>{const go=(u,n)=>{if(n>8)return rej(new Error('redirects'));https.get(u,{headers:{'User-Agent':'ZionPro-build'}},r=>{if([301,302,303,307,308].includes(r.statusCode)&&r.headers.location){r.resume();return go(new URL(r.headers.location,u).href,n+1);}if(r.statusCode!==200){r.resume();return rej(new Error(url+' -> '+r.statusCode));}const w=fs.createWriteStream(dest);r.pipe(w);w.on('finish',()=>res());w.on('error',rej);}).on('error',rej);};go(url,0);});
const tryGet=async(us,d)=>{let e0;for(const u of us){try{await get(u,d);return;}catch(e){e0=e;console.log('speech: failed '+u+' ('+e.message+')');}}throw e0;};
(async()=>{try{
 const zip=path.join(out,'w.zip');console.log('speech: downloading program');await tryGet(['https://github.com/ggml-org/whisper.cpp/releases/latest/download/whisper-bin-x64.zip','https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip','https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.2/whisper-bin-x64.zip'],zip);
 execFileSync('powershell.exe',['-NoProfile','-Command',`Expand-Archive -LiteralPath '${zip}' -DestinationPath '${path.join(out,'bin')}' -Force`]);fs.unlinkSync(zip);
 const m=path.join(out,'models','ggml-base.en.bin');console.log('speech: downloading model');await tryGet(['https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin','https://huggingface.co/ggml-org/whisper.cpp/resolve/main/ggml-base.en.bin'],m);
 if(fs.statSync(m).size<50e6)throw new Error('model download looks incomplete');
 console.log('speech: ready');
}catch(e){console.log('speech: could not bundle ('+e.message+'). The app will offer to download it instead.');try{fs.rmSync(path.join(out,'bin'),{recursive:true,force:true});fs.rmSync(path.join(out,'models'),{recursive:true,force:true});fs.mkdirSync(path.join(out,'bin'));fs.mkdirSync(path.join(out,'models'));}catch{}}})();
