// Built-in streaming helper: receives the picture from ZionPro and sends it to YouTube, Facebook or any RTMP service with ffmpeg.
const http=require('http'),crypto=require('crypto'),{spawn,spawnSync}=require('child_process');
const WS_GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const okDest=(u,allowFile)=>/^rtmps?:\/\/[^\s"'|\[\]]+$/i.test(u)||(allowFile&&/^\/[^\s|\[\]]+$/.test(u));
const frame=(op,payload)=>{const len=payload.length;let h;if(len<126)h=Buffer.from([0x80|op,len]);else if(len<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(len,2);}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(len),2);}return Buffer.concat([h,payload]);};
function startStream({port,pin,ffmpeg,allowFile=false}){
 const FF=ffmpeg||'ffmpeg';const probe=spawnSync(FF,['-version']);const haveFF=!probe.error&&probe.status===0;
 const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'text/plain'});res.end('ZionPro stream service.\n');});
 server.on('upgrade',(req,sock)=>{
  const u=new URL(req.url,'http://x');
  if(u.pathname!=='/stream'||u.searchParams.get('pin')!==pin||!req.headers['sec-websocket-key']){sock.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return sock.destroy();}
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(req.headers['sec-websocket-key']+WS_GUID).digest('base64')+'\r\n\r\n');
  let buf=Buffer.alloc(0),ff=null,msgParts=[],msgOp=0,tail=[],closed=false;
  const send=o=>{if(!closed)try{sock.write(frame(1,Buffer.from(JSON.stringify(o))));}catch{}};
  const stop=()=>{if(ff){try{ff.stdin.end();}catch{}const p=ff;ff=null;setTimeout(()=>{try{p.kill('SIGTERM');}catch{}},2500);}};
  const start=cfg=>{
   if(!haveFF)return send({type:'error',text:'The streaming engine (ffmpeg) could not start on this computer.'});
   const dests=(cfg.dests||[]).filter(d=>okDest(d,allowFile));if(!dests.length)return send({type:'error',text:'No valid destination. Addresses must start with rtmp:// or rtmps://'});
   const h=Math.min(1080,Math.max(360,+cfg.height||720)),fps=Math.min(60,Math.max(10,+cfg.fps||30)),vb=Math.min(12000,Math.max(500,+cfg.kbps||3500));
   const a=['-hide_banner','-loglevel','info','-fflags','+genpts','-i','pipe:0','-vf',`fps=${fps},scale=-2:${h}:flags=bicubic,format=yuv420p`,'-af','aresample=async=1000','-c:v','libx264','-preset','veryfast','-tune','zerolatency','-b:v',vb+'k','-minrate',vb+'k','-maxrate',vb+'k','-bufsize',(vb*2)+'k','-x264-params',`nal-hrd=cbr:force-cfr=1:keyint=${fps*2}:min-keyint=${fps*2}:scenecut=0`,'-g',String(fps*2),'-c:a','aac','-b:a','128k','-ar','44100','-ac','2'];
   if(dests.length===1)a.push('-f','flv',dests[0]);else a.push('-map','0:v','-map','0:a?','-f','tee',dests.map(d=>'[f=flv:onfail=ignore]'+d).join('|'));
   ff=spawn(FF,a,{stdio:['pipe','ignore','pipe'],windowsHide:true});ff.stdin.on('error',()=>{});
   ff.stderr.on('data',d=>{for(const l of d.toString().split(/[\r\n]+/)){if(!l)continue;tail.push(l);if(tail.length>12)tail.shift();const m=/frame=\s*(\d+).*?fps=\s*([\d.]+).*?bitrate=\s*([\d.]+)kbits\/s/.exec(l);if(m){const sp=/speed=\s*([\d.]+)x/.exec(l);send({type:'stats',frames:+m[1],fps:+m[2],kbps:+m[3],speed:sp?+sp[1]:null});}}});
   ff.on('exit',code=>{ff=null;send({type:'ended',code,tail:tail.slice(-6).map(x=>x.replace(/(rtmps?:\/\/[^\s]*\/)[^\s\/]+/gi,'$1****'))});});
   send({type:'started',dests:dests.length});};
  const onMsg=(op,data)=>{
   if(op===1){let j;try{j=JSON.parse(data.toString());}catch{return;}if(j.cmd==='start'){if(ff)stop();start(j);}else if(j.cmd==='stop')stop();else if(j.cmd==='hello')send({type:'hello',ffmpeg:haveFF});}
   else if(op===2&&ff&&ff.stdin.writable)ff.stdin.write(data);};
  sock.on('data',d=>{buf=Buffer.concat([buf,d]);
   for(;;){if(buf.length<2)break;const fin=buf[0]&0x80,op=buf[0]&15,masked=buf[1]&0x80;let len=buf[1]&0x7f,p=2;
    if(len===126){if(buf.length<4)break;len=buf.readUInt16BE(2);p=4;}else if(len===127){if(buf.length<10)break;len=Number(buf.readBigUInt64BE(2));p=10;}
    const mk=masked?4:0;if(buf.length<p+mk+len)break;let payload=buf.subarray(p+mk,p+mk+len);
    if(masked){const m=buf.subarray(p,p+4);const o=Buffer.alloc(len);for(let i=0;i<len;i++)o[i]=payload[i]^m[i&3];payload=o;}
    buf=buf.subarray(p+mk+len);
    if(op===8){stop();closed=true;try{sock.write(frame(8,Buffer.alloc(0)));}catch{}return sock.end();}
    if(op===9){sock.write(frame(10,payload));continue;}if(op===10)continue;
    if(op!==0){msgOp=op;msgParts=[payload];}else msgParts.push(payload);
    if(fin){const m=msgParts.length===1?msgParts[0]:Buffer.concat(msgParts);msgParts=[];onMsg(msgOp,m);}}});
  const end=()=>{closed=true;stop();};sock.on('close',end);sock.on('error',end);
  send({type:'hello',ffmpeg:haveFF});});
 return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',()=>resolve(server));});}
module.exports={startStream};
