const {app,BrowserWindow,ipcMain,screen,session,desktopCapturer,Menu,shell}=require('electron');
const path=require('path'),fs=require('fs'),crypto=require('crypto');
const {startServer}=require('./server'),{startStream}=require('./stream');
const PORT=47821,SPORT=47822; /* fixed, so the saved songs and settings stay in the same place every time */
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
if(!app.requestSingleInstanceLock()){app.quit();}
let main=null;const displays={};let cfg={};const cfgFile=()=>path.join(app.getPath('userData'),'zionpro-desktop.json');
const streamPin=String(crypto.randomInt(100000,999999));
function loadCfg(){try{cfg=JSON.parse(fs.readFileSync(cfgFile(),'utf8'));}catch{cfg={};}if(!/^\d{4}$/.test(cfg.pin||'')){cfg.pin=String(crypto.randomInt(1000,9999));try{fs.writeFileSync(cfgFile(),JSON.stringify(cfg));}catch{}}}
function ffmpegPath(){try{let p=require('ffmpeg-static');if(p&&app.isPackaged)p=p.replace('app.asar','app.asar.unpacked');return p;}catch{return null;}}
const webPrefs={preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false};
function createMain(){
 main=new BrowserWindow({width:1500,height:920,minWidth:1000,minHeight:640,title:'ZionPro',backgroundColor:'#12151b',autoHideMenuBar:true,webPreferences:webPrefs,icon:path.join(__dirname,'build','icon.png')});
 main.loadURL(`http://localhost:${PORT}/?pin=${cfg.pin}`);
 main.webContents.setWindowOpenHandler(({url})=>{if(/^https?:\/\/localhost:/.test(url))return{action:'allow',overrideBrowserWindowOptions:{autoHideMenuBar:true,webPreferences:webPrefs}};shell.openExternal(url);return{action:'deny'};});
 main.on('closed',()=>{main=null;for(const k in displays){try{displays[k].destroy();}catch{}}app.quit();});}
function currentDisplayId(){try{return screen.getDisplayMatching(main.getBounds()).id;}catch{return screen.getPrimaryDisplay().id;}}
ipcMain.handle('zp:displays',()=>{const cur=currentDisplayId();return screen.getAllDisplays().map((d,i)=>({id:d.id,label:d.label||('Display '+(i+1)),x:d.bounds.x,y:d.bounds.y,w:d.bounds.width,h:d.bounds.height,primary:d.id===screen.getPrimaryDisplay().id,current:d.id===cur}));});
ipcMain.handle('zp:openDisplay',(e,o)=>{const n=[1,2,3].includes(o&&o.n)?o.n:1;const old=displays[n];if(old&&!old.isDestroyed())old.destroy();
 const d=screen.getAllDisplays().find(x=>x.id===(o&&o.displayId));const url=`http://localhost:${PORT}/#display${n>1?n:''}`;
 let w;
 if(d&&!o.windowed){w=new BrowserWindow({x:d.bounds.x,y:d.bounds.y,width:d.bounds.width,height:d.bounds.height,frame:false,show:false,backgroundColor:'#000',autoHideMenuBar:true,skipTaskbar:false,fullscreenable:true,webPreferences:webPrefs});
  w.once('ready-to-show',()=>{w.setBounds(d.bounds);w.setFullScreen(true);w.show();});}
 else{w=new BrowserWindow({width:960,height:540,x:80+n*40,y:80+n*40,title:'ZionPro display',backgroundColor:'#000',autoHideMenuBar:true,webPreferences:webPrefs});}
 w.setMenuBarVisibility(false);w.loadURL(url);w.webContents.on('before-input-event',(ev,inp)=>{if(inp.type==='keyDown'&&inp.key==='Escape'&&w.isFullScreen()){/* keep the congregation screen locked on */ev.preventDefault();}});
 w.on('closed',()=>{if(displays[n]===w)delete displays[n];});displays[n]=w;return true;});
ipcMain.handle('zp:closeDisplays',()=>{for(const k in displays){try{displays[k].destroy();}catch{}delete displays[k];}return true;});
ipcMain.handle('zp:hasDisplay',()=>!!(displays[1]&&!displays[1].isDestroyed()));
ipcMain.handle('zp:streamInfo',()=>({port:SPORT,pin:streamPin}));
app.on('second-instance',()=>{if(main){if(main.isMinimized())main.restore();main.focus();}});
app.whenReady().then(async()=>{
 loadCfg();
 try{await startServer({dir:path.join(__dirname,'web'),port:PORT,pin:cfg.pin,mediaDir:path.join(app.getPath('temp'),'zionpro-media')});}
 catch(e){require('electron').dialog.showErrorBox('ZionPro could not start','Another program is using port '+PORT+'. Close it and open ZionPro again.\n\n'+e.message);return app.quit();}
 try{await startStream({port:SPORT,pin:streamPin,ffmpeg:ffmpegPath()});}catch{}
 const ok=['media','mediaKeyboardAudio','fullscreen','window-management','display-capture','clipboard-sanitized-write','clipboard-read','notifications'];
 session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(ok.includes(perm)));session.defaultSession.setPermissionCheckHandler((wc,perm)=>ok.includes(perm));
 /* Going live picks the congregation display window by itself, so nobody is asked what to share (and the operator screen can never be streamed by mistake). */
 session.defaultSession.setDisplayMediaRequestHandler(async(req,cb)=>{try{const srcs=await desktopCapturer.getSources({types:['window']});const pick=srcs.find(s=>/^ZionPro display$/.test(s.name));
   if(!pick)return cb({});const r={video:pick};if(process.platform==='win32')r.audio='loopback';cb(r);}catch{cb({});}});
 Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform==='darwin'?[{role:'appMenu'}]:[]),{role:'editMenu'},{label:'View',submenu:[{role:'zoomIn'},{role:'zoomOut'},{role:'resetZoom'},{type:'separator'},{role:'togglefullscreen'}]},{role:'windowMenu'}]));
 createMain();});
app.on('window-all-closed',()=>app.quit());
