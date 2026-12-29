/* Local speech-to-text with whisper.cpp. Nothing is sent to the internet while listening.
   The program and the language model are downloaded once, the first time the person turns the transcript on. */
const fs=require('fs'),path=require('path'),https=require('https'),os=require('os');
const {spawn,execFile}=require('child_process');
const MODELS={'tiny.en':{mb:75,label:'Fast (small download)'},'base.en':{mb:148,label:'Balanced (recommended)'},'small.en':{mb:488,label:'Most accurate (slower)'}};
const MODEL_URLS=m=>[`https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${m}.bin`,`https://huggingface.co/ggerganov/whisper.cpp/resolve/main/models/ggml-${m}.bin`,`https://huggingface.co/ggml-org/whisper.cpp/resolve/main/ggml-${m}.bin`];
const ZIP_URLS=['https://github.com/ggml-org/whisper.cpp/releases/latest/download/whisper-bin-x64.zip','https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.2/whisper-bin-x64.zip','https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.2/whisper-bin-x64.zip','https://github.com/ggerganov/whisper.cpp/releases/download/v1.8.2/whisper-bin-x64.zip'];
const REL_API='https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest';
function make(dir,opts={}){
 const bin=path.join(dir,'bin'),mdir=path.join(dir,'models');const o=Object.assign({getJson:null,download:null,bundled:null},opts);const bb=o.bundled?path.join(o.bundled,'bin'):null,bm=o.bundled?path.join(o.bundled,'models'):null;
 const win=process.platform==='win32';
 const findCli=d=>{try{for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory()){const r=findCli(p);if(r)return r;}else if(/^whisper-cli(\.exe)?$/.test(e.name))return p;}}catch{}return null;};
 const cli=()=>(bb&&findCli(bb))||findCli(bin);
 const modelPath=m=>{const b=bm&&path.join(bm,`ggml-${m}.bin`);return b&&fs.existsSync(b)?b:path.join(mdir,`ggml-${m}.bin`);};
 function status(model='base.en'){const c=cli();return{binary:!!c,model:fs.existsSync(modelPath(model)),models:Object.entries(MODELS).map(([id,v])=>({id,...v,have:fs.existsSync(modelPath(id))})),platform:process.platform};}
 function get(url,{json=false,headers={}}={}){return new Promise((res,rej)=>{const go=(u,n)=>{if(n>6)return rej(new Error('Too many redirects'));https.get(u,{headers:{'User-Agent':'ZionPro',...headers}},r=>{if([301,302,303,307,308].includes(r.statusCode)&&r.headers.location){r.resume();return go(new URL(r.headers.location,u).href,n+1);}if(r.statusCode!==200){r.resume();return rej(new Error('Download failed ('+r.statusCode+')'));}res(r);}).on('error',rej);};go(url,0);});}
 async function dl(url,dest,onP){if(o.download)return o.download(url,dest,onP);const r=await get(url);const tot=+r.headers['content-length']||0;let got=0;const tmp=dest+'.part';fs.mkdirSync(path.dirname(dest),{recursive:true});
  await new Promise((res,rej)=>{const w=fs.createWriteStream(tmp);r.on('data',c=>{got+=c.length;onP&&onP(tot?got/tot:0,got,tot);});r.pipe(w);w.on('finish',res);w.on('error',rej);r.on('error',rej);});fs.renameSync(tmp,dest);}
 async function first(urls,dest,onP){let last=null;for(const u of urls){try{await dl(u,dest,onP);return;}catch(e){last=e;}}throw last||new Error('Download failed');}
 function unzip(zip,to){return new Promise((res,rej)=>{fs.mkdirSync(to,{recursive:true});const cb=e=>e?rej(e):res();if(win)execFile('powershell.exe',['-NoProfile','-Command',`Expand-Archive -LiteralPath '${zip.replace(/'/g,"''")}' -DestinationPath '${to.replace(/'/g,"''")}' -Force`],{windowsHide:true},cb);else execFile('unzip',['-o','-q',zip,'-d',to],cb);});}
 async function install(model,onP){model=MODELS[model]?model:'base.en';const say=(p,t)=>onP&&onP({step:t,p});
  if(!cli()){say(0,'Finding the speech program…');let url=null;
   let rel={};try{rel=o.getJson?await o.getJson(REL_API):JSON.parse(await new Promise(async(res,rej)=>{try{const r=await get(REL_API,{headers:{Accept:'application/vnd.github+json'}});let b='';r.on('data',c=>b+=c);r.on('end',()=>res(b));}catch(e){rej(e);}}));}catch{}
   const a=(rel.assets||[]).find(x=>/^whisper-bin-x64\.zip$/.test(x.name))||(rel.assets||[]).find(x=>/bin.*x64.*\.zip$/i.test(x.name)&&!/cublas|blas|cuda/i.test(x.name));
   const urls=(a?[a.browser_download_url]:[]).concat(ZIP_URLS);
   const zip=path.join(os.tmpdir(),'zionpro-whisper.zip');await first(urls,zip,p=>say(p*.3,'Downloading the speech program…'));say(.3,'Unpacking…');await unzip(zip,bin);try{fs.unlinkSync(zip);}catch{}
   if(!cli())throw new Error('The speech program could not be unpacked.');}
  if(!fs.existsSync(modelPath(model))){await first(MODEL_URLS(model),modelPath(model),p=>say(.3+p*.7,'Downloading the language model ('+MODELS[model].mb+' MB)…'));}
  say(1,'Ready');return status(model);}
 let busy=0;
 /* wav: Buffer with a 16 kHz mono PCM WAV. Returns the words as text. */
 function transcribe(wav,{model='base.en',lang='en',prompt=''}={}){return new Promise((res,rej)=>{const c=cli();if(!c||!fs.existsSync(modelPath(model)))return rej(new Error('The transcript is not set up yet.'));if(busy>=2)return res('');busy++;
  const f=path.join(os.tmpdir(),'zp-tr-'+process.pid+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,6)+'.wav');fs.writeFileSync(f,Buffer.from(wav));
  const args=['-m',modelPath(model),'-f',f,'-nt','-np','-t',String(Math.max(2,Math.min(8,(os.cpus().length||4)-1))),'-l',/\.en$/.test(model)?'en':(lang||'auto')];if(prompt)args.push('--prompt',prompt);
  const p=spawn(c,args,{windowsHide:true,cwd:path.dirname(c)});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
  const done=()=>{busy--;try{fs.unlinkSync(f);}catch{}};
  const to=setTimeout(()=>{try{p.kill();}catch{}},60000);
  p.on('error',e=>{clearTimeout(to);done();rej(e);});p.on('close',code=>{clearTimeout(to);done();if(code!==0&&!out.trim())return rej(new Error('Speech program stopped ('+code+'). '+err.slice(-200)));res(out.replace(/\[[^\]]*\]/g,' ').replace(/\s+/g,' ').trim());});});}
 function remove(){try{fs.rmSync(dir,{recursive:true,force:true});}catch{}return status();}
 return{status,install,transcribe,remove,MODELS,cli,modelPath};}
module.exports={make,MODELS};
