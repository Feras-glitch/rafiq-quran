'use strict';
const ORIGIN='rafiq://app';
function isApp(raw){try{const u=new URL(raw);return u.protocol==='rafiq:'&&u.host==='app'&&!u.username&&!u.password;}catch{return false;}}
function assetPath(raw){if(!isApp(raw))throw Error('Blocked origin');const u=new URL(raw),p=decodeURIComponent(u.pathname);if(p.includes('\\')||p.includes('\0')||p.split('/').some(s=>s==='..'))throw Error('Blocked path');return p==='/'?'index.html':p.replace(/^\/+/, '');}
function microphoneAllowed(permission,details={}){return permission==='media'&&isApp(details.securityOrigin||details.requestingUrl||'')&&Array.isArray(details.mediaTypes)&&details.mediaTypes.length===1&&details.mediaTypes[0]==='audio';}
module.exports={ORIGIN,isApp,assetPath,microphoneAllowed};
