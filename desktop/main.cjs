'use strict';
const path=require('node:path');
const {app,BrowserWindow,Menu,session,dialog}=require('electron');
const {productName}=require('./package.json');
app.setName(productName);
app.setAppUserModelId('garden.sprout.defense');
const root=__dirname;
let main;
if(!app.requestSingleInstanceLock()){
 app.quit();
}else{
 app.on('second-instance',()=>{
  if(main){
   if(main.isMinimized())main.restore();
   main.focus();
  }
 });
 app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_details,cb)=>cb({cancel:true}));
  main=new BrowserWindow({
    width:1280,height:768,useContentSize:true,minWidth:850,minHeight:570,
    show:false,title:productName,icon:path.join(root,'icon.ico'),
    backgroundColor:'#548c43',
    webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}
  });
  main.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  main.webContents.on('will-navigate',e=>e.preventDefault());
  main.webContents.on('will-attach-webview',e=>e.preventDefault());
  main.webContents.on('before-input-event',(event,input)=>{
   if(input.type==='keyDown'&&!input.isAutoRepeat&&input.key==='F11'){
     event.preventDefault();main.setFullScreen(!main.isFullScreen());
   }
  });
  main.once('ready-to-show',()=>main.show());
  await main.loadFile(path.join(root,productName+'.html'));
 }).catch(err=>{
  dialog.showErrorBox('游戏未能启动','请完整解压游戏，或重新安装。\n'+err.message);app.quit();
 });
 app.on('window-all-closed',()=>app.quit());
}
