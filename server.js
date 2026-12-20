// Built-in ZionPro server: serves the app, keeps screens, phones and the operator in sync, and passes media to other screens.
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const okId=s=>/^[\w-]{1,40}$/.test(s||'')?s:null;
const lanIps=()=>Object.values(os.networkInterfaces()).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal).map(i=>i.address);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.css':'text/css','.woff2':'font/woff2','.mjs':'text/javascript','.svg':'image/svg+xml','.jpg':'image/jpeg','.ico':'image/x-icon','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.m4v':'video/mp4','.txt':'text/plain; charset=utf-8'};
function serveFile(req,res,f,extra){const st=fs.statSync(f);const ty=types[path.extname(f).toLowerCase()]||'application/octet-stream';const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');let a=0,b=st.size-1,code=200;
 if(m&&st.size){if(m[1]!=='')a=+m[1];if(m[2]!=='')b=Math.min(+m[2],st.size-1);if(m[1]===''&&m[2]!==''){a=Math.max(0,st.size-+m[2]);b=st.size-1;}if(a>b||a>=st.size){res.writeHead(416,{'content-range':'bytes */'+st.size});return res.end();}code=206;}
 const hd={'content-type':ty,'accept-ranges':'bytes','content-length':st.size?b-a+1:0,...extra};if(code===206)hd['content-range']=`bytes ${a}-${b}/${st.size}`;res.writeHead(code,hd);if(!st.size)return res.end();return fs.createReadStream(f,{start:a,end:b}).pipe(res);}

const STATIC=/^\/(manifest\.webmanifest|icons\/[\w.-]+|bibles\/[\w.-]+|fonts\/[\w.-]+|vendor\/[\w.-]+|backgrounds\/[\w.-]+)$/;
const isLocal=a=>a==='127.0.0.1'||a==='::1'||a==='::ffff:127.0.0.1';

/* backup vault: keeps one remote backup per app code, so another computer can restore it */
/* ---- ZionPro cloud backup (Backblaze B2, S3-compatible) ---- */
const _zc=require('crypto'),_zhttps=require('https');
function zsha(b){return _zc.createHash('sha256').update(b).digest('hex');}
function zhmac(k,d){return _zc.createHmac('sha256',k).update(d).digest();}
function zsign(o){const ds=o.amzdate.slice(0,8),hd={...o.headers,host:o.host,'x-amz-date':o.amzdate,'x-amz-content-sha256':o.payloadHash},lc={};
 for(const k in hd)lc[k.toLowerCase()]=String(hd[k]).trim();
 const names=Object.keys(lc).sort(),ch=names.map(n=>n+':'+lc[n]+'\n').join(''),sh=names.join(';');
 const cr=[o.method,o.path,o.query||'',ch,sh,o.payloadHash].join('\n'),scope=ds+'/'+o.region+'/s3/aws4_request';
 const sts=['AWS4-HMAC-SHA256',o.amzdate,scope,zsha(cr)].join('\n');
 let k=zhmac('AWS4'+o.key,ds);k=zhmac(k,o.region);k=zhmac(k,'s3');k=zhmac(k,'aws4_request');
 const sig=_zc.createHmac('sha256',k).update(sts).digest('hex');
 return{sig,headers:{...lc,authorization:'AWS4-HMAC-SHA256 Credential='+o.keyId+'/'+scope+', SignedHeaders='+sh+', Signature='+sig}};}
function zs3(cfg,method,key,o){o=o||{};return new Promise((ok,bad)=>{
 const host=cfg.endpoint,m=/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/.exec(host);if(!m)return bad(new Error('endpoint'));
 const p='/'+cfg.bucket+(key?'/'+key:''),amz=new Date().toISOString().replace(/[:-]|\.\d{3}/g,''),ph=o.hash||zsha(o.buf||'');
 const hdr={};if(o.size!=null)hdr['content-length']=o.size;
 const s=zsign({method,host,path:p,query:'',headers:hdr,payloadHash:ph,amzdate:amz,region:m[1],keyId:cfg.keyId,key:cfg.key});
 const rq=_zhttps.request({host,method,path:p,headers:s.headers,timeout:120000},ok);
 rq.on('error',bad);rq.on('timeout',()=>rq.destroy(new Error('timeout')));
 if(o.file)fs.createReadStream(o.file).pipe(rq);else rq.end(o.buf);});}
function cloudHandle(req,res,u){if(!u.pathname.startsWith('/cloud/'))return false;
 const J=(c,o)=>{res.writeHead(c,{'content-type':'application/json'});res.end(JSON.stringify(o));};
 let cfg;try{cfg=JSON.parse(Buffer.from(String(req.headers['x-zp-cfg']||''),'base64').toString());
  if(!/^s3\.[a-z0-9-]+\.backblazeb2\.com$/.test(cfg.endpoint)||!/^[A-Za-z0-9._-]{3,63}$/.test(cfg.bucket)||!/^[\w-]{4,80}$/.test(cfg.keyId)||!/^[\x21-\x7e]{8,100}$/.test(cfg.key))throw 0;}catch{J(400,{error:'Cloud settings are missing or not valid.'});return true;}
 const code=u.searchParams.get('code')||'',act=u.pathname.slice(7);
 const fail=async(rs)=>{let t='';for await(const c of rs)t+=c;const st=rs.statusCode;
  J(st===403||st===401?403:st===404?404:502,{error:st===403||st===401?'Backblaze refused the keys. Check the key ID, application key and bucket name.':st===404?'Not found (check the bucket name and the code).':'Backblaze error '+st,detail:t.slice(0,200)});};
 const net=e=>J(502,{error:'Could not reach Backblaze. Check the internet connection and the endpoint.',detail:String(e.message||e)});
 if(act==='test'&&req.method==='POST'){zs3(cfg,'PUT','zionpro-test.txt',{buf:Buffer.from('ok'),size:2}).then(async rs=>{if(rs.statusCode<300){rs.resume();J(200,{ok:true});}else fail(rs);}).catch(net);return true;}
 if(!/^ZP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code)){J(400,{error:'Bad backup code.'});return true;}
 const key='zionpro-'+code+'.zpb';
 if(act==='info'){zs3(cfg,'HEAD',key).then(async rs=>{rs.resume();if(rs.statusCode===404)return J(200,{exists:false});if(rs.statusCode>=300)return J(rs.statusCode===403?403:502,{error:rs.statusCode===403?'Backblaze refused the keys. Check the key ID, application key and bucket name.':'Backblaze error '+rs.statusCode});
   J(200,{exists:true,size:+rs.headers['content-length']||0,date:Date.parse(rs.headers['last-modified'])||Date.now()});}).catch(net);return true;}
 if(act==='get'){zs3(cfg,'GET',key).then(rs=>{if(rs.statusCode>=300)return fail(rs);res.writeHead(200,{'content-type':'application/octet-stream','content-length':rs.headers['content-length']});rs.pipe(res);}).catch(net);return true;}
 if(act==='put'&&req.method==='POST'){const tmp=path.join(os.tmpdir(),'zpc-'+_zc.randomBytes(6).toString('hex')),h=_zc.createHash('sha256'),ws=fs.createWriteStream(tmp);let n=0,dead=false;
  const clean=()=>fs.unlink(tmp,()=>{});
  req.on('data',c=>{n+=c.length;if(n>1.5e9&&!dead){dead=true;req.destroy();ws.destroy();clean();return;}h.update(c);});req.pipe(ws);
  req.on('error',()=>{dead=true;ws.destroy();clean();});
  ws.on('finish',()=>{if(dead)return;zs3(cfg,'PUT',key,{file:tmp,size:n,hash:h.digest('hex')}).then(async rs=>{clean();if(rs.statusCode<300){rs.resume();J(200,{ok:true,size:n});}else fail(rs);}).catch(e=>{clean();net(e);});});return true;}
 J(404,{error:'unknown'});return true;}
/* ---- end cloud backup ---- */
const VROOT=process.env.ZP_VAULT||path.join(os.homedir(),'.zionpro-vault'),vrate=new Map();setInterval(()=>vrate.clear(),6e5).unref();
function vaultHandle(req,res,u){if(!u.pathname.startsWith('/vault/'))return false;
 const cors={'access-control-allow-origin':'*','access-control-allow-methods':'GET,PUT,OPTIONS','access-control-allow-headers':'content-type'};
 if(req.method==='OPTIONS'){res.writeHead(204,cors);res.end();return true;}
 const m=/^\/vault\/(ZP-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4})(\/info)?$/.exec(u.pathname);if(!m){res.writeHead(404,cors);res.end();return true;}
 const ip=req.socket.remoteAddress||'?',n=(vrate.get(ip)||0)+1;vrate.set(ip,n);if(n>200){res.writeHead(429,cors);res.end();return true;}
 try{fs.mkdirSync(VROOT,{recursive:true});}catch{res.writeHead(500,cors);res.end();return true;}
 const f=path.join(VROOT,m[1]+'.json');
 if(req.method==='GET'){if(!fs.existsSync(f)){res.writeHead(404,cors);res.end();return true;}const st=fs.statSync(f);
  if(m[2]){res.writeHead(200,{...cors,'content-type':'application/json'});res.end(JSON.stringify({exists:true,size:st.size,date:st.mtimeMs}));return true;}
  res.writeHead(200,{...cors,'content-type':'application/json','content-length':st.size});fs.createReadStream(f).pipe(res);return true;}
 if(req.method==='PUT'&&!m[2]){const tmp=f+'.tmp',ws=fs.createWriteStream(tmp);let sz=0,bad=false;
  req.on('data',c=>{sz+=c.length;if(sz>1.5e9&&!bad){bad=true;ws.destroy();req.destroy();try{fs.unlinkSync(tmp);}catch{}}});
  req.pipe(ws);ws.on('finish',()=>{if(bad)return;try{if(fs.existsSync(f))fs.renameSync(f,f+'.prev');fs.renameSync(tmp,f);}catch{res.writeHead(500,cors);return res.end();}res.writeHead(200,{...cors,'content-type':'application/json'});res.end('{"ok":true}');});
  ws.on('error',()=>{try{res.writeHead(500,cors);res.end();}catch{}});return true;}
 res.writeHead(405,cors);res.end();return true;}
function startServer({dir,port,pin,mediaDir,host='0.0.0.0'}){
 const clients=new Set(),followers=new Set(),istreams=new Set(),inbox=[],rate=new Map();let lastFollow='',acceptSubmit=false;setInterval(()=>rate.clear(),6e5).unref();setInterval(()=>{for(const f of followers)try{f.write(': hb\n\n');}catch{}},20000).unref();try{fs.rmSync(mediaDir,{recursive:true,force:true});}catch{}fs.mkdirSync(mediaDir,{recursive:true});
 const home=path.join(dir,'index.html');
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(cloudHandle(req,res,u))return;if(vaultHandle(req,res,u))return;
  if(req.method==='GET'&&STATIC.test(u.pathname)){const f=path.join(dir,u.pathname);
   if(f.startsWith(dir+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()){return serveFile(req,res,f,{'cache-control':'no-cache'});}
   res.writeHead(404);return res.end();}
  if(u.pathname==='/sw.js'){res.writeHead(404);return res.end();} /* the desktop app is already offline; no service worker needed */
  if(u.pathname==='/'||u.pathname==='/index.html'){
   if(u.searchParams.get('pin')!==pin&&u.searchParams.get('pin')!==pin+'-i'&&!isLocal(req.socket.remoteAddress)){res.writeHead(401,{'content-type':'text/plain'});return res.end('Add ?pin=<PIN> to the address. Open the Wireless and network screens window in ZionPro to see it.');}
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'});return res.end(fs.readFileSync(home));}
  if(u.pathname==='/submit'&&req.method==='POST'){const ip=req.socket.remoteAddress||'?';const now=Date.now();const a=(rate.get(ip)||[]).filter(t=>now-t<6e5);let body='';req.on('data',c=>{body+=c;if(body.length>4096)req.destroy();});
   req.on('end',()=>{let o;try{o=JSON.parse(body);}catch{res.writeHead(400);return res.end();}if(!acceptSubmit){res.writeHead(403);return res.end();}if(a.length>=5){res.writeHead(429);return res.end();}
    const clean=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f\u007f<>]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);const kind=['prayer','question','testimony'].includes(o.kind)?o.kind:'prayer';const text=clean(o.text,400),name=clean(o.name,40);
    if(text.length<2){res.writeHead(400);return res.end();}a.push(now);rate.set(ip,a);const m={type:'submit',id:now.toString(36)+Math.random().toString(36).slice(2,6),kind,name,text,ts:now};inbox.push(m);if(inbox.length>200)inbox.shift();
    const j=JSON.stringify(m);for(const c of clients)try{c.write('data: '+j+'\n\n');}catch{}res.writeHead(204);res.end();});return;}
  {const qp=u.searchParams.get('pin');if(qp===pin+'-i'&&u.pathname!=='/'&&u.pathname!=='/index.html'){ /* interpreter link: it can only send subtitle lines and read the on/off state */
   if(u.pathname==='/events'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache',connection:'keep-alive'});res.write(': ok\n\n');istreams.add(res);req.on('close',()=>istreams.delete(res));return;}
   if(u.pathname==='/send'&&req.method==='POST'){let b='';req.on('data',c=>{b+=c;if(b.length>4096)req.destroy();});req.on('end',()=>{let o;try{o=JSON.parse(b);}catch{res.writeHead(400);return res.end();}if(!o||o.type!=='interp'){res.writeHead(403);return res.end();}const j=JSON.stringify({type:'interp',text:String(o.text==null?'':o.text).slice(0,300),hello:o.hello?1:undefined});for(const c of clients)try{c.write('data: '+j+'\n\n');}catch{}res.writeHead(204);res.end();});return;}
   res.writeHead(401);return res.end();}}
  if(u.pathname==='/follow'||u.pathname==='/follow/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'});return res.end(fs.readFileSync(home));}
  if(u.pathname==='/follow-events'){if(followers.size>=400){res.writeHead(503);return res.end();}res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache',connection:'keep-alive'});res.write(': ok\n\n');if(lastFollow)res.write('data: '+lastFollow+'\n\n');followers.add(res);req.on('close',()=>followers.delete(res));return;}
  if(u.searchParams.get('pin')!==pin){res.writeHead(401);return res.end();}
  if(u.pathname==='/inbox'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify(inbox));}
  if(u.pathname==='/inbox-del'&&req.method==='POST'){const id=u.searchParams.get('id');if(id==='*')inbox.length=0;else{const i=inbox.findIndex(x=>x.id===id);if(i>=0)inbox.splice(i,1);}res.writeHead(204);return res.end();}
  if(u.pathname==='/info'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ips:lanIps(),port,followers:followers.size}));}
  if(u.pathname==='/media'){const id=okId(u.searchParams.get('id'));if(!id){res.writeHead(400);return res.end();}const f=path.join(mediaDir,id);
   if(req.method==='POST'){const ty=u.searchParams.get('type')||'';const tmp=f+'.part';const ws=fs.createWriteStream(tmp);req.pipe(ws);ws.on('finish',()=>{try{fs.renameSync(tmp,f);fs.writeFileSync(f+'.type',/^[\w.+-]+\/[\w.+-]+$/.test(ty)?ty:'application/octet-stream');res.writeHead(204);}catch{res.writeHead(500);}res.end();});ws.on('error',()=>{res.writeHead(500);res.end();});return;}
   if((req.method==='GET'||req.method==='HEAD')&&fs.existsSync(f)){const st=fs.statSync(f);let ty='application/octet-stream';try{ty=fs.readFileSync(f+'.type','utf8');}catch{}
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');let a=0,b=st.size-1,code=200;if(m){if(m[1]!=='')a=+m[1];if(m[2]!=='')b=Math.min(+m[2],st.size-1);if(m[1]===''&&m[2]!==''){a=Math.max(0,st.size-+m[2]);b=st.size-1;}code=206;}
    const hd={'content-type':ty,'accept-ranges':'bytes','content-length':b-a+1};if(code===206)hd['content-range']=`bytes ${a}-${b}/${st.size}`;res.writeHead(code,hd);if(req.method==='HEAD')return res.end();return fs.createReadStream(f,{start:a,end:b}).pipe(res);}
   res.writeHead(404);return res.end();}
  if(u.pathname==='/events'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache',connection:'keep-alive'});res.write(': ok\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;}
  if(u.pathname==='/send'&&req.method==='POST'){let b='';req.on('data',c=>{b+=c;if(b.length>8e6)req.destroy();});req.on('end',()=>{try{JSON.parse(b);}catch{res.writeHead(400);return res.end();}let o={};try{o=JSON.parse(b);}catch{}if(o.type==='follow'){lastFollow=b;acceptSubmit=!!(o.on&&o.submit);for(const f of followers)try{f.write('data: '+b+'\n\n');}catch{}res.writeHead(204);return res.end();}if(o.type==='substat')for(const c of istreams)try{c.write('data: '+b+'\n\n');}catch{}for(const c of clients)c.write('data: '+b+'\n\n');res.writeHead(204);res.end();});return;}
  res.writeHead(404);res.end();});
 return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>resolve(server));});}
module.exports={startServer,lanIps};
