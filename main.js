const {app,BrowserWindow,ipcMain,screen,session,desktopCapturer,Menu,shell,dialog,net}=require('electron');
const path=require('path'),fs=require('fs'),crypto=require('crypto');
const {startServer}=require('./server'),{startStream}=require('./stream');
app.commandLine.appendSwitch('disable-renderer-backgrounding');app.commandLine.appendSwitch('disable-background-timer-throttling');app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
const PORT=47821,SPORT=47822; /* fixed, so the saved songs and settings stay in the same place every time */
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
if(!app.requestSingleInstanceLock()){app.quit();}
let main=null;const displays={};let cfg={};const cfgFile=()=>path.join(app.getPath('userData'),'zionpro-desktop.json');
const streamPin=String(crypto.randomInt(100000,999999));
function loadCfg(){try{cfg=JSON.parse(fs.readFileSync(cfgFile(),'utf8'));}catch{cfg={};}if(!/^\d{4}$/.test(cfg.pin||'')){cfg.pin=String(crypto.randomInt(1000,9999));try{fs.writeFileSync(cfgFile(),JSON.stringify(cfg));}catch{}}}
function ffmpegPath(){try{let p=require('ffmpeg-static');if(p&&app.isPackaged)p=p.replace('app.asar','app.asar.unpacked');return p;}catch{return null;}}
const webPrefs={preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false};
function createMain(){
 main=new BrowserWindow({width:1500,height:920,minWidth:1000,minHeight:640,show:false,title:'ZionPro',backgroundColor:'#12151b',autoHideMenuBar:true,webPreferences:webPrefs,icon:path.join(__dirname,'build','icon.png')});
 main.once('ready-to-show',()=>{main.maximize();main.show();});setTimeout(()=>{if(main&&!main.isDestroyed()&&!main.isVisible()){main.maximize();main.show();}},4000);
 main.loadURL(`http://localhost:${PORT}/?pin=${cfg.pin}`);
 main.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\/localhost:/.test(url))return{action:'allow',overrideBrowserWindowOptions:{autoHideMenuBar:true,webPreferences:webPrefs}};shell.openExternal(url);return{action:'deny'};});
 main.on('closed',()=>{main=null;for(const k in displays){try{displays[k].destroy();}catch{}}app.quit();});}
function currentDisplayId(){try{return screen.getDisplayMatching(main.getBounds()).id;}catch{return screen.getPrimaryDisplay().id;}}
ipcMain.handle('zp:displays',()=>{const cur=currentDisplayId();return screen.getAllDisplays().map((d,i)=>({id:d.id,label:d.label||('Display '+(i+1)),x:d.bounds.x,y:d.bounds.y,w:d.bounds.width,h:d.bounds.height,primary:d.id===screen.getPrimaryDisplay().id,current:d.id===cur}));});
ipcMain.handle('zp:openDisplay',(e,o)=>{const n=[1,2,3,4,5].includes(o&&o.n)?o.n:1;const old=displays[n];if(old&&!old.isDestroyed())old.destroy();
 const d=screen.getAllDisplays().find(x=>x.id===(o&&o.displayId));const url=`http://localhost:${PORT}/#display${n>1?n:''}`;
 let w;
 if(d&&!o.windowed){w=new BrowserWindow({x:d.bounds.x,y:d.bounds.y,width:d.bounds.width,height:d.bounds.height,frame:false,show:false,backgroundColor:'#000',autoHideMenuBar:true,skipTaskbar:false,fullscreenable:true,webPreferences:webPrefs});
  w.once('ready-to-show',()=>{w.setBounds(d.bounds);w.setFullScreen(true);w.show();});}
 else{w=new BrowserWindow({width:960,height:540,x:80+n*40,y:80+n*40,title:'ZionPro display',backgroundColor:'#000',autoHideMenuBar:true,webPreferences:webPrefs});}
 w.setMenuBarVisibility(false);w.loadURL(url);w.webContents.on('before-input-event',(ev,inp)=>{if(inp.type==='keyDown'&&inp.key==='Escape'&&w.isFullScreen()){/* keep the congregation screen locked on */ev.preventDefault();}});
 w.on('closed',()=>{if(displays[n]===w)delete displays[n];});displays[n]=w;return true;});
ipcMain.handle('zp:closeDisplays',()=>{for(const k in displays){try{displays[k].destroy();}catch{}delete displays[k];}return true;});
let capMode='win';ipcMain.handle('zp:capMode',(e,m)=>{capMode=['win','winaudio','screen','loop'].includes(m)?m:'win';return true;});
ipcMain.handle('zp:hasDisplay',()=>!!(displays[1]&&!displays[1].isDestroyed()));
const backupDir=()=>path.join(app.getPath('documents'),'ZionPro Backups');
ipcMain.handle('zp:writeBackup',(e,name,text)=>{try{if(typeof name!=='string'||!/^[\w.\-]+\.json$/.test(name)||typeof text!=='string')return{ok:false};const dir=backupDir();fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,name),text);
  const files=fs.readdirSync(dir).filter(f=>/^zionpro-auto-.*\.json$/.test(f)).sort();while(files.length>14){try{fs.unlinkSync(path.join(dir,files.shift()));}catch{}}return{ok:true,dir};}catch(err){return{ok:false,error:String(err.message||err)};}});
ipcMain.handle('zp:openBackups',()=>{try{fs.mkdirSync(backupDir(),{recursive:true});}catch{}return shell.openPath(backupDir());});
ipcMain.handle('zp:printPdf',async(e,o)=>{try{const w=BrowserWindow.fromWebContents(e.sender);const name=String((o&&o.name)||'ZionPro slides').replace(/[^\w .-]/g,'').trim()||'ZionPro slides';
  const r=await dialog.showSaveDialog(w,{title:'Save slides as PDF',defaultPath:path.join(app.getPath('documents'),name+'.pdf'),filters:[{name:'PDF',extensions:['pdf']}]});if(r.canceled||!r.filePath)return{ok:false,canceled:true};
  const buf=await e.sender.printToPDF({printBackground:true,preferCSSPageSize:true,margins:{marginType:'none'}});fs.writeFileSync(r.filePath,buf);shell.showItemInFolder(r.filePath);return{ok:true,file:r.filePath};}catch(err){return{ok:false,error:String(err.message||err)};}});
const okFolder=f=>typeof f==='string'&&f.length>1&&fs.existsSync(f)&&fs.statSync(f).isDirectory();
const okName=n=>typeof n==='string'&&/^[\w-]+\.\w{1,5}$/.test(n);
ipcMain.handle('zp:appVersion',()=>app.getVersion());
ipcMain.handle('zp:checkUpdates',()=>{checkNow();return true;});
ipcMain.handle('zp:pickFolder',async e=>{const r=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{title:'Choose the shared ZionPro folder',properties:['openDirectory','createDirectory']});return r.canceled||!r.filePaths[0]?null:r.filePaths[0];});
ipcMain.handle('zp:syncRead',(e,f)=>{if(!okFolder(f))throw new Error('The shared folder cannot be reached. Is Google Drive for desktop running?');const p=path.join(f,'zionpro-library.json');return fs.existsSync(p)?fs.readFileSync(p,'utf8'):null;});
ipcMain.handle('zp:syncWrite',(e,f,t)=>{if(!okFolder(f)||typeof t!=='string')throw new Error('The shared folder cannot be reached.');const p=path.join(f,'zionpro-library.json'),tmp=p+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,t);fs.renameSync(tmp,p);return true;});
ipcMain.handle('zp:syncMediaList',(e,f)=>{if(!okFolder(f))return[];const d=path.join(f,'media');return fs.existsSync(d)?fs.readdirSync(d).filter(okName):[];});
ipcMain.handle('zp:syncMediaRead',(e,f,n)=>{if(!okFolder(f)||!okName(n))return null;const p=path.join(f,'media',n);return fs.existsSync(p)?fs.readFileSync(p):null;});
ipcMain.handle('zp:syncMediaWrite',(e,f,n,buf)=>{if(!okFolder(f)||!okName(n))throw new Error('bad name');const d=path.join(f,'media');fs.mkdirSync(d,{recursive:true});const p=path.join(d,n),tmp=p+'.tmp';fs.writeFileSync(tmp,Buffer.from(buf));fs.renameSync(tmp,p);return true;});
ipcMain.handle('zp:fetchJson',async(e,url)=>{const u=new URL(url);if(u.protocol!=='https:'||!(u.hostname==='lrclib.net'||(u.hostname==='zionpro.ambolajide.com.ng'&&/^\/bibles\/[\w.-]+\.json$/.test(u.pathname))))throw new Error('blocked');const r=await require('electron').net.fetch(url,{headers:{'User-Agent':'ZionPro/1.2 (church presentation software)'}});if(!r.ok)throw new Error('The lyrics service answered '+r.status);return r.json();});
let outWin=null;ipcMain.handle('zp:openOutput',()=>{if(outWin&&!outWin.isDestroyed()){outWin.focus();return true;}
 outWin=new BrowserWindow({width:1280,height:720,title:'ZionPro overlay',backgroundColor:'#00b140',autoHideMenuBar:true,webPreferences:webPrefs});outWin.setMenuBarVisibility(false);outWin.loadURL(`http://localhost:${PORT}/?pin=${cfg.pin}#overlay-key`);outWin.on('closed',()=>{outWin=null;});return true;});

/* Live stream studio: the slides, lower thirds and scrolling bar are drawn in a hidden window (no screen capture, so it works with one monitor and with no projector connected). Each picture is handed to the ZionPro window, which mixes it with the camera. */
let studioWin=null;
ipcMain.handle('zp:studioOpen',(e,o)=>{const w=Math.min(1920,Math.max(640,Math.round(+(o&&o.w)||1280))),h=Math.round(w*9/16);
 if(studioWin&&!studioWin.isDestroyed())studioWin.destroy();
 const sw=new BrowserWindow({width:w,height:h,useContentSize:true,show:false,frame:false,transparent:true,backgroundColor:'#00000000',skipTaskbar:true,webPreferences:{...webPrefs,offscreen:true}});studioWin=sw;
 const wc=sw.webContents;try{wc.setAudioMuted(true);}catch{}try{wc.setFrameRate(15);}catch{}
 wc.on('did-finish-load',()=>{try{wc.enableDeviceEmulation({screenPosition:'desktop',screenSize:{width:w,height:h},viewPosition:{x:0,y:0},deviceScaleFactor:1,viewSize:{width:w,height:h},scale:1});}catch{}try{wc.invalidate();}catch{}});
 wc.on('paint',(ev,dirty,image)=>{if(!main||main.isDestroyed())return;try{const sz=image.getSize();main.webContents.send('zp:frame',{w:sz.width,h:sz.height,x:dirty.x,y:dirty.y,dw:dirty.width,dh:dirty.height,fw:w,fh:h,buf:image.toBitmap()});}catch{}});
 sw.on('closed',()=>{if(studioWin===sw)studioWin=null;});
 sw.loadURL(`http://localhost:${PORT}/?clean=1#stream`);return true;});
ipcMain.handle('zp:studioClose',()=>{if(studioWin&&!studioWin.isDestroyed())studioWin.destroy();studioWin=null;return true;});
ipcMain.handle('zp:streamInfo',()=>({port:SPORT,pin:streamPin}));

/* live transcript: local speech-to-text (whisper.cpp), downloaded on demand */
const whisper=require('./whisper').make(path.join(app.getPath('userData'),'whisper'),{bundled:app.isPackaged?path.join(process.resourcesPath,'speech'):path.join(__dirname,'speech')});
ipcMain.handle('zp:whStatus',(e,m)=>whisper.status(m));
ipcMain.handle('zp:whInstall',async(e,m)=>{try{const st=await whisper.install(m,p=>{try{e.sender.send('zp:whProg',p);}catch{}});return{ok:true,st};}catch(err){return{ok:false,error:String(err&&err.message||err)};}});
ipcMain.handle('zp:whTranscribe',async(e,buf,o)=>{try{return{ok:true,text:await whisper.transcribe(Buffer.from(buf),{model:o&&o.model,lang:o&&o.lang,prompt:String((o&&o.prompt)||'').slice(0,400)})};}catch(err){return{ok:false,error:String(err&&err.message||err)};}});
ipcMain.handle('zp:whRemove',()=>whisper.remove());

/* Updates: checks GitHub for a newer version, downloads it quietly, and installs it only when ZionPro is closed, so a service is never interrupted. */
let updater=null,manualCheck=false,pendingUpd=null,checking=false;
function tellApp(ch,p){try{if(main&&!main.isDestroyed())main.webContents.send(ch,p);}catch{}}
function quietCheck(){if(!updater||checking||pendingUpd)return;try{if(net&&net.isOnline&&!net.isOnline())return;}catch{}checking=true;try{updater.checkForUpdates().catch(()=>{}).finally(()=>{checking=false;});}catch{checking=false;}}
ipcMain.handle('zp:updateState',()=>pendingUpd?{state:'ready',version:pendingUpd}:null);
ipcMain.handle('zp:installUpdate',()=>{if(updater&&pendingUpd){try{updater.quitAndInstall();}catch{}}});
ipcMain.on('zp:online',()=>quietCheck());
function setupUpdates(){if(!app.isPackaged)return;try{updater=require('electron-updater').autoUpdater;}catch{return;}
 updater.autoDownload=true;updater.autoInstallOnAppQuit=true;
 updater.on('update-available',i=>{tellApp('zp:update',{state:'downloading',version:i.version});});
 updater.on('update-downloaded',i=>{pendingUpd=i.version;tellApp('zp:update',{state:'ready',version:i.version});if(!main||main.isDestroyed()||main.webContents.isLoading())return;});
 updater.on('update-not-available',()=>{if(manualCheck){manualCheck=false;dialog.showMessageBox(main||undefined,{type:'info',title:'ZionPro update',message:'You have the latest version ('+app.getVersion()+').'});}});
 updater.on('error',e=>{if(manualCheck){manualCheck=false;dialog.showMessageBox(main||undefined,{type:'warning',title:'ZionPro update',message:'Could not check for updates.',detail:'Check the internet connection and try again.\n\n'+(e&&e.message||'')});}});
 setTimeout(quietCheck,15000);setInterval(quietCheck,20*60*1000);}
function checkNow(){if(!updater){dialog.showMessageBox(main||undefined,{type:'info',title:'ZionPro update',message:'Updates work in the installed app only.'});return;}manualCheck=true;try{updater.checkForUpdates().catch(()=>{});}catch{}}
app.on('second-instance',()=>{if(main){if(main.isMinimized())main.restore();main.focus();}});
app.whenReady().then(async()=>{
 loadCfg();
 try{await startServer({dir:path.join(__dirname,'web'),port:PORT,pin:cfg.pin,mediaDir:path.join(app.getPath('temp'),'zionpro-media')});}
 catch(e){require('electron').dialog.showErrorBox('ZionPro could not start','Another program is using port '+PORT+'. Close it and open ZionPro again.\n\n'+e.message);return app.quit();}
 try{await startStream({port:SPORT,pin:streamPin,ffmpeg:ffmpegPath()});}catch{}
 const ok=['media','mediaKeyboardAudio','fullscreen','window-management','display-capture','clipboard-sanitized-write','clipboard-read','notifications'];
 session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(ok.includes(perm)));session.defaultSession.setPermissionCheckHandler((wc,perm)=>ok.includes(perm));
 /* Going live picks the congregation display window by itself, so nobody is asked what to share (and the operator screen can never be streamed by mistake). */
 /* Going live picks the congregation display by itself, so nobody is asked what to share. Three ways are tried, from the best to the safest: the display window with computer sound, the display window without sound, then the whole monitor the display is on. */
 async function capSrc(kind){const w=displays[1];if(!w||w.isDestroyed())return null;
 if(kind==='screen'){const b=w.getBounds(),d=screen.getDisplayNearestPoint({x:b.x+Math.floor(b.width/2),y:b.y+Math.floor(b.height/2)});
  if(main&&!main.isDestroyed()){const md=screen.getDisplayNearestPoint({x:main.getBounds().x+20,y:main.getBounds().y+20});if(md.id===d.id)return null;}
  const srcs=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1,height:1}});return srcs.find(x=>String(x.display_id)===String(d.id))||null;}
 let id='';try{id=w.getMediaSourceId();}catch{}
 const srcs=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:1,height:1}});
 return srcs.find(x=>x.id===id)||srcs.find(x=>/^ZionPro display( 1)?$/.test(x.name))||srcs.find(x=>/^ZionPro display/.test(x.name))||null;}
ipcMain.handle('zp:capSource',async(e,kind)=>{try{const p=await capSrc(kind==='screen'?'screen':'win');return p?p.id:'';}catch{return '';}});
/* Going live picks the congregation display by itself, so nobody is asked what to share. The display window is found by its exact id (not by its title), then the monitor it sits on. */
session.defaultSession.setDisplayMediaRequestHandler(async(req,cb)=>{try{
   /* 'loop': only the computer's sound is wanted (music and videos from ZionPro). Any screen is given as the required video, and the page drops it at once. */
   if(capMode==='loop'){const ss=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1,height:1}});if(!ss.length)return cb({});const r0={video:ss[0]};if(process.platform==='win32')r0.audio='loopback';return cb(r0);}
   const pick=await capSrc(capMode==='screen'?'screen':'win');
   if(!pick)return cb({});const r={video:pick};if(capMode==='winaudio'&&req.audioRequested&&process.platform==='win32')r.audio='loopback';cb(r);}catch{cb({});}});
 Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{role:'editMenu'},{label:'View',submenu:[{role:'zoomIn'},{role:'zoomOut'},{role:'resetZoom'},{type:'separator'},{role:'togglefullscreen'}]},{role:'windowMenu'},{label:'Help',submenu:[{label:'Check for updates…',click:checkNow},{label:'ZionPro version '+app.getVersion(),enabled:false}]}]));
 setupUpdates();
 createMain();});
app.on('window-all-closed',()=>app.quit());
