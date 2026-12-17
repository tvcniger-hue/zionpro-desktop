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
function startServer({dir,port,pin,mediaDir,host='0.0.0.0'}){
 const clients=new Set(),followers=new Set();let lastFollow='';setInterval(()=>{for(const f of followers)try{f.write(': hb\n\n');}catch{}},20000).unref();try{fs.rmSync(mediaDir,{recursive:true,force:true});}catch{}fs.mkdirSync(mediaDir,{recursive:true});
 const home=path.join(dir,'index.html');
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  if(req.method==='GET'&&STATIC.test(u.pathname)){const f=path.join(dir,u.pathname);
   if(f.startsWith(dir+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()){return serveFile(req,res,f,{'cache-control':'no-cache'});}
   res.writeHead(404);return res.end();}
  if(u.pathname==='/sw.js'){res.writeHead(404);return res.end();} /* the desktop app is already offline; no service worker needed */
  if(u.pathname==='/'||u.pathname==='/index.html'){
   if(u.searchParams.get('pin')!==pin&&!isLocal(req.socket.remoteAddress)){res.writeHead(401,{'content-type':'text/plain'});return res.end('Add ?pin=<PIN> to the address. Open the Wireless and network screens window in ZionPro to see it.');}
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'});return res.end(fs.readFileSync(home));}
  if(u.pathname==='/follow'||u.pathname==='/follow/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-cache'});return res.end(fs.readFileSync(home));}
  if(u.pathname==='/follow-events'){if(followers.size>=400){res.writeHead(503);return res.end();}res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache',connection:'keep-alive'});res.write(': ok\n\n');if(lastFollow)res.write('data: '+lastFollow+'\n\n');followers.add(res);req.on('close',()=>followers.delete(res));return;}
  if(u.searchParams.get('pin')!==pin){res.writeHead(401);return res.end();}
  if(u.pathname==='/info'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ips:lanIps(),port,followers:followers.size}));}
  if(u.pathname==='/media'){const id=okId(u.searchParams.get('id'));if(!id){res.writeHead(400);return res.end();}const f=path.join(mediaDir,id);
   if(req.method==='POST'){const ty=u.searchParams.get('type')||'';const tmp=f+'.part';const ws=fs.createWriteStream(tmp);req.pipe(ws);ws.on('finish',()=>{try{fs.renameSync(tmp,f);fs.writeFileSync(f+'.type',/^[\w.+-]+\/[\w.+-]+$/.test(ty)?ty:'application/octet-stream');res.writeHead(204);}catch{res.writeHead(500);}res.end();});ws.on('error',()=>{res.writeHead(500);res.end();});return;}
   if((req.method==='GET'||req.method==='HEAD')&&fs.existsSync(f)){const st=fs.statSync(f);let ty='application/octet-stream';try{ty=fs.readFileSync(f+'.type','utf8');}catch{}
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');let a=0,b=st.size-1,code=200;if(m){if(m[1]!=='')a=+m[1];if(m[2]!=='')b=Math.min(+m[2],st.size-1);if(m[1]===''&&m[2]!==''){a=Math.max(0,st.size-+m[2]);b=st.size-1;}code=206;}
    const hd={'content-type':ty,'accept-ranges':'bytes','content-length':b-a+1};if(code===206)hd['content-range']=`bytes ${a}-${b}/${st.size}`;res.writeHead(code,hd);if(req.method==='HEAD')return res.end();return fs.createReadStream(f,{start:a,end:b}).pipe(res);}
   res.writeHead(404);return res.end();}
  if(u.pathname==='/events'){res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache',connection:'keep-alive'});res.write(': ok\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;}
  if(u.pathname==='/send'&&req.method==='POST'){let b='';req.on('data',c=>{b+=c;if(b.length>8e6)req.destroy();});req.on('end',()=>{try{JSON.parse(b);}catch{res.writeHead(400);return res.end();}let o={};try{o=JSON.parse(b);}catch{}if(o.type==='follow'){lastFollow=b;for(const f of followers)try{f.write('data: '+b+'\n\n');}catch{}res.writeHead(204);return res.end();}for(const c of clients)c.write('data: '+b+'\n\n');res.writeHead(204);res.end();});return;}
  res.writeHead(404);res.end();});
 return new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>resolve(server));});}
module.exports={startServer,lanIps};
