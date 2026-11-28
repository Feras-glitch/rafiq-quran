'use strict';
const {app,BrowserWindow,protocol,net,session,dialog,shell}=require('electron');
const path=require('node:path'),{pathToFileURL}=require('node:url'),P=require('./policy.cjs');
app.setName('Rafiq Quran');
protocol.registerSchemesAsPrivileged([{scheme:'rafiq',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
const root=path.resolve(__dirname,'dist');let window;
if(!app.requestSingleInstanceLock())app.quit();else{
app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
app.whenReady().then(()=>{
 protocol.handle('rafiq',request=>{try{const file=path.resolve(root,P.assetPath(request.url));if(!file.startsWith(root+path.sep))throw Error('Blocked path');return net.fetch(pathToFileURL(file).href);}catch{return new Response('Unavailable',{status:404});}});
 session.defaultSession.webRequest.onHeadersReceived((details,callback)=>{const headers={...details.responseHeaders};if(P.isApp(details.url))headers['Content-Security-Policy']=["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob: https:; connect-src 'self' https:; object-src 'none'; base-uri 'none'; frame-src 'none'"];callback({responseHeaders:headers});});
 session.defaultSession.setPermissionCheckHandler((contents,permission,origin,details)=>P.microphoneAllowed(permission,{...details,securityOrigin:origin,mediaTypes:details.mediaType?[details.mediaType]:details.mediaTypes}));
 session.defaultSession.setPermissionRequestHandler(async(contents,permission,callback,details)=>{
  if(contents!==window?.webContents||!P.microphoneAllowed(permission,details))return callback(false);
  const r=await dialog.showMessageBox(window,{type:'question',buttons:['السماح بالتسجيل','إلغاء'],defaultId:1,cancelId:1,title:'الميكروفون',message:'هل تسمح لرفيق القرآن بتسجيل الصوت على هذا الجهاز؟',detail:'لا تُرسل التسجيلات تلقائيًا. يشرف أحد الكبار على تسجيل الطفل ونقل ملفاته.'});callback(r.response===0&&!contents.isDestroyed()&&P.isApp(contents.getURL()));
 });
 window=new BrowserWindow({width:1200,height:850,minWidth:360,minHeight:500,backgroundColor:'#faf8f1',autoHideMenuBar:true,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,spellcheck:false}});
 const openExternal=async raw=>{try{const u=new URL(raw);if(u.protocol!=='https:')return;const r=await dialog.showMessageBox(window,{type:'question',buttons:['فتح في المتصفح','إلغاء'],defaultId:1,cancelId:1,message:'فتح رابط خارجي؟',detail:u.origin});if(r.response===0)await shell.openExternal(u.href);}catch{}};
 window.webContents.setWindowOpenHandler(({url})=>{void openExternal(url);return {action:'deny'};});
 window.webContents.on('will-navigate',(event,url)=>{if(!P.isApp(url)){event.preventDefault();void openExternal(url);}});
 window.webContents.on('will-attach-webview',event=>event.preventDefault());
 session.defaultSession.on('will-download',(event,item,contents)=>{if(contents!==window.webContents){event.preventDefault();return;}item.setSaveDialogOptions({title:'حفظ ملف رفيق القرآن',defaultPath:path.basename(item.getFilename())});});
 window.loadURL(P.ORIGIN+'/index.html');
 });
 app.on('window-all-closed',()=>app.quit());
}
