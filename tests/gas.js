const quoted=[];
// Google Apps Script จำลองในหน่วยความจำ — ใช้ทดสอบ Code.gs ด้วยข้อมูลจำลองเท่านั้น
const crypto = require('crypto');
class Range {
  constructor(sh,r,c,nr,nc){this.sh=sh;this.r=r;this.c=c;this.nr=nr;this.nc=nc;}
  getValues(){const o=[];for(let i=0;i<this.nr;i++){const row=this.sh.rows[this.r-1+i]||[];const a=[];for(let j=0;j<this.nc;j++){const v=row[this.c-1+j];a.push(v===undefined||v===null?'':v);}o.push(a);}return o;}
  setValues(v){if(v.length!==this.nr||v.some(r=>r.length!==this.nc))throw new Error('setValues size mismatch');for(let i=0;i<this.nr;i++){const ri=this.r-1+i;this.sh.rows[ri]=this.sh.rows[ri]||[];for(let j=0;j<this.nc;j++){let x=v[i][j];if(typeof x==='string'&&x.startsWith("'")){x=x.slice(1);quoted.push(x);}this.sh.rows[ri][this.c-1+j]=x;}}return this;}
  clearContent(){for(let i=0;i<this.nr;i++){const row=this.sh.rows[this.r-1+i];if(row)for(let j=0;j<this.nc;j++)row[this.c-1+j]='';}this.sh.trim();return this;}
  setNumberFormat(){return this;} setFontWeight(){return this;}
}
class Sheet {
  constructor(n){this.n=n;this.rows=[];}
  trim(){while(this.rows.length&&(this.rows[this.rows.length-1]||[]).every(v=>v===''||v==null))this.rows.pop();}
  getName(){return this.n;}
  getLastRow(){return this.rows.length;}
  getLastColumn(){return this.rows.reduce((m,r)=>Math.max(m,(r||[]).length),0);}
  getMaxRows(){return Math.max(1000,this.rows.length);}
  insertRowsAfter(){return this;}
  getRange(r,c,nr,nc){return new Range(this,r,c,nr||1,nc||1);}
  appendRow(a){this.rows.push(a);return this;}
  deleteRow(r){this.rows.splice(r-1,1);return this;}
  deleteRows(r,n){this.rows.splice(r-1,n);return this;}
  setFrozenRows(){return this;} hideSheet(){return this;}
}
const book = {sheets:{}}, mails=[], otpLog=[], extBooks={};
const SS = {getSheetByName:n=>book.sheets[n]||null, insertSheet:n=>(book.sheets[n]=new Sheet(n)), getSheets:()=>Object.values(book.sheets), deleteSheet:s=>{delete book.sheets[s.n];}, getUrl:()=>'https://docs.google.com/spreadsheets/d/MOCK', getId:()=>'MOCK'};
let cache={}, props={};
function fmt(d,tz,p){const t=new Date(d.getTime()+7*3600e3);const P=x=>('0'+x).slice(-2);
  return p.replace('yyyy',t.getUTCFullYear()).replace('MM',P(t.getUTCMonth()+1)).replace('dd',P(t.getUTCDate())).replace('HH',P(t.getUTCHours())).replace('mm',P(t.getUTCMinutes())).replace('ss',P(t.getUTCSeconds()));}
// Drive จำลอง
const folders={}, driveFiles={};
let fid=0;
function mkFolder(name){const id='fo'+(++fid);const f={id,name,files:[],editors:[],sub:[],getId:()=>id,getName:()=>name,getUrl:()=>'https://drive.google.com/drive/folders/'+id,setDescription(){},
  createFolder:n=>{const s=mkFolder(n);f.sub.push(s);return s;},getFoldersByName:n=>{const a=f.sub.filter(s=>s.name===n);let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]};},
  getFiles:()=>{const a=f.files.slice();let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]};},addEditor:e=>f.editors.push(e),removeEditor:e=>{f.editors=f.editors.filter(x=>x!==e);}};folders[id]=f;return f;}
function mkFile(folder,name,wb,mime){const id='fi'+(++fid);const x={id,name,wb,folder,trashed:false,getId:()=>id,getName:()=>x.name,setName:n=>{x.name=n;},getMimeType:()=>mime||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  isTrashed:()=>x.trashed,getLastUpdated:()=>new Date(),setTrashed:t=>{x.trashed=t;},moveTo:d=>{x.folder.files=x.folder.files.filter(z=>z!==x);d.files.push(x);x.folder=d;}};folder.files.push(x);driveFiles[id]=x;return x;}
function bookFor(wb){return{getSpreadsheetTimeZone:()=>'Asia/Bangkok',getSheets:()=>wb.SheetNames.map(n=>{const rows=wb.Sheets[n].__rows;const w=rows.reduce((m,r)=>Math.max(m,r.length),0);
  return{getName:()=>n,getLastRow:()=>rows.length,getLastColumn:()=>w,getRange:(r,c,nr,nc)=>({getValues:()=>rows.slice(r-1,r-1+nr).map(row=>{const a=[];for(let j=0;j<nc;j++)a.push(row[c-1+j]===undefined?'':row[c-1+j]);return a;})})};})};}
const g = {
  SpreadsheetApp:{flush(){},getActiveSpreadsheet:()=>SS, openById:id=>{if(id==='BAD')throw new Error('no access');if(extBooks[id]){const b=extBooks[id];return{getName:()=>id,getSheetByName:n=>{if(!b[n])return null;const sh=new Sheet(n);sh.rows=b[n];return sh;}};}if(driveFiles[id])return bookFor(driveFiles[id].wb);return{getName:()=>'OTP Monitor',getSheetByName:()=>({appendRow:a=>otpLog.push(a)})};}},
  Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:(d,tz,p)=>fmt(d,tz,p),DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
    computeDigest:(a,s)=>[...crypto.createHash(a).update(String(s),'utf8').digest()].map(b=>b>127?b-256:b)},
  CacheService:{getScriptCache:()=>({get:k=>cache[k]===undefined?null:cache[k],put:(k,v)=>{cache[k]=String(v);},remove:k=>{delete cache[k];}})},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]===undefined?null:props[k],setProperty:(k,v)=>{props[k]=String(v);},setProperties:o=>Object.assign(props,o),deleteProperty:k=>{delete props[k];}})},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  Session:{getEffectiveUser:()=>({getEmail:()=>'owner@gmail.com'})},
  ContentService:{createTextOutput:s=>({s,setMimeType(){return this;},getContent(){return s;}}),MimeType:{JSON:'json'}},
  MailApp:{sendEmail:o=>mails.push(o),getRemainingDailyQuota:()=>99},
  GmailApp:{getAliases:()=>['noreply@pscloudlab.com'],sendEmail:(to,subject,body,opt)=>mails.push(Object.assign({to,subject,body},opt||{}))},
  DriveApp:{createFolder:n=>mkFolder(n),getFolderById:id=>{if(!folders[id])throw new Error('no folder');return folders[id];},getFileById:id=>driveFiles[id]},
  Drive:{Files:{copy:(meta,id)=>{const src=driveFiles[id];const t=mkFile(folders[meta.parents[0]],meta.name,src.wb,'application/vnd.google-apps.spreadsheet');return{id:t.getId()};}}},
  MimeType:{GOOGLE_SHEETS:'application/vnd.google-apps.spreadsheet'}, Logger:{log:()=>{}}, console,
};
module.exports={extBooks,quoted,g,book,mails,otpLog,folders,driveFiles,mkFile,cache:()=>cache,props:()=>props};
