const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('zionDesktop',{
 version:'1.0.0',
 displays:()=>ipcRenderer.invoke('zp:displays'),
 openDisplay:o=>ipcRenderer.invoke('zp:openDisplay',o),
 closeDisplays:()=>ipcRenderer.invoke('zp:closeDisplays'),
 hasDisplay:()=>ipcRenderer.invoke('zp:hasDisplay'),
 streamInfo:()=>ipcRenderer.invoke('zp:streamInfo')});
