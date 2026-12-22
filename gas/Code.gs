/**
 * FundTrack — ติดตามการรับเงินกองทุน (REP / STM สปสช.) — รพ.ร้องกวาง
 * หน้าเว็บบน GitHub Pages + GAS เป็น JSON API (doPost) + Google Sheet เก็บข้อมูล (แบบเดียวกับ CashDash)
 * งานประกัน: วางไฟล์ REP/STM ในโฟลเดอร์ Google Drive หรืออัปโหลดผ่านหน้าเว็บ · ผอ. (admin) ดู dashboard และแก้ไขทุกอย่างผ่านหน้าเว็บ
 * Login: Gmail + OTP ทางอีเมล → จำเครื่อง 30 วัน → PIN 6 หลัก (ตั้งเอง) ใช้ได้ครั้งละ 4 ชั่วโมง · ทุกการกระทำบันทึกในชีต AuditLog
 * ต้องเปิด Services › Drive API และใช้ไฟล์ Parse.gs คู่กัน
 * PDPA: ตัวอ่านไฟล์ไม่เก็บ HN / AN / เลขบัตรประชาชน / ชื่อผู้ป่วย — เก็บเฉพาะ Trans ID, REP No., วันที่รับบริการ, สิทธิ, ยอดเงิน, สาเหตุ
 */
const VERSION = '1.6.2';   // 1.6.2: ตรวจรหัสหน่วยบริการของไฟล์ SMT · เตือนก่อนแทนที่ถ้าข้อมูลเดิมจะหาย · เขียนชีตครั้งเดียว (หลุดกลางทางข้อมูลเดิมไม่หาย) · กันบันทึกรายรับซ้ำ · 1.6.0: หน้ากระแสเงิน อ่านชีต CashDash + แผนเงินบำรุง (อ่านอย่างเดียว ผู้บริหารเท่านั้น) · 1.3.0: นำเข้ารายงานการโอนเงิน SMT (เงินโอนเข้าบัญชีจริง) · 1.2.4: ส่งเมลในชื่อ noreply@pscloudlab.com
const TZ = 'Asia/Bangkok';
const APP = 'ติดตามรับเงินกองทุน รพ.ร้องกวาง';
const HCODE = '11166';   // รหัสหน่วยบริการของโรงพยาบาล — เปลี่ยนได้ที่ Script Properties ชื่อ HCODE

/* ======================= SCHEMA ======================= */
const S = {
  Files:    {h:['id','เวลา','ชนิด','ไฟล์','กองทุน','งวด/เดือน','เลขที่เอกสาร STM','รอบ','ผู้นำเข้า','ช่องทาง','จำนวนรายการ','เรียกเก็บ','ชดเชย/พึงรับ','ไม่ชดเชย','ข้อสังเกต (JSON)'],
             k:['id','ts','kind','file','fund','period','docNo','round','by','source','n','claim','paid','notpaid','issues']},
  Claims:   {h:['key','id ไฟล์','REP No.','Trans ID','ลำดับ','กองทุน','สิทธิ','วันที่รับบริการ','เดือน','รายการ','เรียกเก็บ','ชดเชย','ไม่ชดเชย','จ่ายเพิ่ม','เรียกคืน','สถานะ','รหัสสาเหตุ','สาเหตุ'],
             k:['key','fileId','rep','tran','seq','fund','right','svc','month','item','claim','paid','notpaid','extra','recall','status','code','reason']},
  StmRep:   {h:['id ไฟล์','เลขที่เอกสาร','งวด (เดือน)','กองทุน','สิทธิ','OP/IP','REP No.','ประเภท','จำนวนราย','เรียกเก็บ','พึงรับทั้งหมด','แหล่งข้อมูล'],
             k:['fileId','docNo','period','fund','right','opip','rep','type','cases','claim','recv','src']},
  StmItems: {h:['id ไฟล์','เลขที่เอกสาร','งวด (เดือน)','กองทุน','REP No.','Trans ID','วันที่รับบริการ','สิทธิ','PROJCODE','เรียกเก็บ','ยอดชดเชยทั้งสิ้น','ประเภท'],
             k:['fileId','docNo','period','fund','rep','tran','svc','right','proj','claim','paid','kind']},
  Smt:      {h:['id ไฟล์','วันที่โอน','Batch No.','ลำดับ','งวด/เลขที่เบิกจ่าย','คีย์จับคู่','รหัสผังบัญชี สป.สธ.','กองทุน','กองทุนย่อยเฉพาะด้าน','จำนวนเงิน','ชะลอการโอน','หักจากยอดโอน','หลักประกันสัญญา','ภาษี','คงเหลือ','เงินรอหักกลบ','เงินโอนเข้าบัญชี'],
             k:['fileId','date','batch','seq','doc','key','acct','fund','sub','amt','hold','deduct','guar','tax','net','wait','bank']},
  Funds:    {h:['รหัสกองทุน','ชื่อกองทุน','กลุ่มสิทธิ','หน่วยงานรับผิดชอบ','ฐานนับรายได้ (auto/STM/REP/บันทึกเอง)','ใช้งาน','หมายเหตุ'], k:['code','name','group','unit','basis','active','note']},
  Units:    {h:['หน่วยงาน','ลำดับ'], k:['name','ord']},
  Plans:    {h:['ปีงบ (พ.ศ.)','รหัสกองทุน','เป้ารายได้ทั้งปี (บาท)','บันทึกโดย','เวลา'], k:['fy','code','target','by','ts']},
  Manual:   {h:['id','เดือน','รหัสกองทุน','รายการ','เรียกเก็บ','ได้รับ','หมายเหตุ','บันทึกโดย','เวลา'], k:['id','month','code','desc','claim','recv','note','by','ts']},
  Users:    {h:['อีเมล','ชื่อ','บทบาท','ใช้งาน','pinHash','pinSalt','pinFail','pinSetAt'], k:['email','name','role','active','pinHash','pinSalt','pinFail','pinSetAt']},
  Devices:  {h:['tokenHash','อีเมล','จำเครื่องถึง(ms)','PIN ถึง(ms)','OTP ยืนยันเมื่อ(ms)','สร้างเมื่อ','ใช้ล่าสุด'], k:['tokenHash','email','deviceUntil','sessionUntil','otpAt','created','lastUsed']},
  AuditLog: {h:['เวลา','ผู้ใช้','การกระทำ','รายละเอียด'], k:['ts','email','action','detail']}
};
const TEXT_COLS = {Files:['id','file','fund','period','docNo','round'], Claims:['key','fileId','rep','tran','seq','fund','right','svc','month','code'],
  StmRep:['fileId','docNo','period','fund','rep'], StmItems:['fileId','docNo','period','fund','rep','tran','svc','proj'], Smt:['fileId','date','batch','seq','doc','key','acct'], Funds:['code'], Plans:['code'], Manual:['id','month','code']};
const DT_KEYS = ['ts','created','lastUsed','pinSetAt'];
const ROLES = {admin:'ผู้บริหาร (ผอ.)', insurance:'งานประกัน (นำเข้าไฟล์)'};
const UNITS_DEFAULT = ['LR','ER','OPD','IPD+โภชนากร','บปอ.+ควบคุมโรค','แผนไทย','กายภาพบำบัด','เภสัชกร','ทันตกรรม','Lab','ประกัน'];
const GROUPS = {UCS:'UC', WEL:'UC', SSS:'ประกันสังคม', SSI:'ประกันสังคม', OFC:'กรมบัญชีกลาง', LGO:'อปท.', BKK:'อื่น ๆ', BMT:'อื่น ๆ', STP:'อื่น ๆ'};

function setup() {
  let ss = db_();
  if (!ss) { ss = SpreadsheetApp.create('FundTrack รพ.ร้องกวาง (ข้อมูล)'); PropertiesService.getScriptProperties().setProperty('SHEET_ID', ss.getId()); }
  Object.keys(S).forEach(n => {
    let sh = ss.getSheetByName(n);
    if (!sh) { sh = ss.insertSheet(n); sh.getRange(1,1,1,S[n].h.length).setValues([S[n].h]).setFontWeight('bold'); sh.setFrozenRows(1); }
    else if (sh.getLastColumn() < S[n].h.length) sh.getRange(1,1,1,S[n].h.length).setValues([S[n].h]).setFontWeight('bold');
    (TEXT_COLS[n]||[]).forEach(k => { const c = S[n].k.indexOf(k)+1; sh.getRange(1,c,sh.getMaxRows(),1).setNumberFormat('@'); });
  });
  const d = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1'); if (d && ss.getSheets().length > 1 && d.getLastRow() === 0) ss.deleteSheet(d);
  const owner = (Session.getEffectiveUser().getEmail()||'').toLowerCase();
  if (owner && !rows_('Users').length) append_('Users', [{email:owner,name:'ผู้อำนวยการ',role:'admin',active:true,pinFail:0}]);
  if (!rows_('Units').length) append_('Units', UNITS_DEFAULT.map((u,i)=>({name:u,ord:i+1})));
  ['Devices','AuditLog','Users'].forEach(n => ss.getSheetByName(n).hideSheet());
  const p = PropertiesService.getScriptProperties();
  const def = {DEVICE_DAYS:'30', PIN_HOURS:'4', PIN_MAX:'5'};
  Object.keys(def).forEach(k => { if (!p.getProperty(k)) p.setProperty(k, def[k]); });
  const f = setupDrive_();
  rows_('Users').filter(u=>u.role==='insurance' && isTrue_(u.active)).forEach(u=>shareFolder_(u.email,true));
  audit_(owner,'setup','ติดตั้ง v'+VERSION);
  const msg = 'ติดตั้งเรียบร้อย — admin คนแรก: ' + owner + ' · ชีตข้อมูล: ' + ss.getUrl() + ' · โฟลเดอร์รับไฟล์: ' + f.getUrl();
  Logger.log(msg);
  return msg;
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ok:true, app:APP, version:VERSION, note:'API นี้ใช้คู่กับหน้าเว็บบน GitHub Pages'})).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- JSON API ---------- */
function doPost(e) {
  const API = {requestOtp, verifyOtp, setPin, unlock, whoami, logout, forgetDevice, loadAll, getAudit,
    importFile, saveMap, processDriveNow, deleteFile, saveFund, deleteFund, saveUnits, savePlan, addManual, updateManual, deleteManual,
    addUser, updateUser, deleteUser, resetPin, saveSettings, forceLogoutAll, getCash};
  let out;
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!Object.prototype.hasOwnProperty.call(API, b.fn)) err_('ไม่รู้จักคำสั่ง');
    out = {ok:true, result: API[b.fn].apply(null, Array.isArray(b.args) ? b.args : [])};
  } catch (x) { out = {ok:false, error: String(x && x.message || x).replace(/^Error:\s*/,'')}; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ======================= SHEET HELPERS ======================= */
/* ใช้ได้ทั้งสคริปต์ที่ผูกกับชีต และสคริปต์แยก (standalone: setup สร้างชีตใหม่แล้วเก็บ SHEET_ID) */
function db_(){
  let a = null; try { a = SpreadsheetApp.getActiveSpreadsheet(); } catch(e){}
  if (a) return a;
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : null;
}
function sh_(n){ const ss = db_(); if (!ss) throw new Error('ยังไม่ได้รัน setup');
  let sh = ss.getSheetByName(n);
  if (!sh && S[n] && n === 'Smt') {   // ชีตที่เพิ่มในรุ่นใหม่: สร้างให้เองโดยไม่ต้องรัน setup ซ้ำ
    sh = ss.insertSheet(n); sh.getRange(1,1,1,S[n].h.length).setValues([S[n].h]).setFontWeight('bold'); sh.setFrozenRows(1);
    (TEXT_COLS[n]||[]).forEach(k => { const c = S[n].k.indexOf(k)+1; sh.getRange(1,c,sh.getMaxRows(),1).setNumberFormat('@'); });
  }
  return sh; }
function rows_(n){
  const sh = sh_(n), K = S[n].k; if (!sh || sh.getLastRow()<2) return [];
  return sh.getRange(2,1,sh.getLastRow()-1,K.length).getValues().map((v,i)=>{
    const o = {_r:i+2}; K.forEach((k,j)=>{ let x = v[j];
      if (x instanceof Date) x = Utilities.formatDate(x,TZ, DT_KEYS.indexOf(k)>=0?'yyyy-MM-dd HH:mm:ss':(k==='period'||k==='month'?'yyyy-MM':'yyyy-MM-dd'));
      else if (typeof x === 'string' && /^'[=+\-@]/.test(x)) x = x.slice(1);
      o[k] = x; }); return o;
  }).filter(o => o[K[0]] !== '' && o[K[0]] != null);
}
function safe_(v){ return (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v; }   // กันข้อความถูกตีความเป็นสูตร
function toRow_(n,o){ const T=TEXT_COLS[n]||[]; return S[n].k.map(k => o[k]==null ? '' : (T.indexOf(k)>=0 ? o[k] : safe_(o[k]))); }
function textFmt_(n, sh, r0, cnt){
  if (sh.getMaxRows() < r0+cnt-1) sh.insertRowsAfter(sh.getMaxRows(), r0+cnt-1-sh.getMaxRows());
  (TEXT_COLS[n]||[]).forEach(k => sh.getRange(r0, S[n].k.indexOf(k)+1, cnt, 1).setNumberFormat('@'));
}
function append_(n, list){ if (!list.length) return; const sh=sh_(n), r0=sh.getLastRow()+1; textFmt_(n,sh,r0,list.length); sh.getRange(r0,1,list.length,S[n].k.length).setValues(list.map(o=>toRow_(n,o))); }
function write_(n,o){ sh_(n).getRange(o._r,1,1,S[n].k.length).setValues([toRow_(n,o)]); }
function delRow_(n,r){ sh_(n).deleteRow(r); }
function find_(n,k,v){ return rows_(n).find(o => String(o[k])===String(v)); }
/** เขียนทั้งชีตใหม่ด้วย setValues ครั้งเดียว (แถวเก่าที่เกินเติมช่องว่างในคำสั่งเดียวกัน) — ไม่ล้างชีตก่อน ถ้าหลุดกลางทางข้อมูลเดิมยังอยู่ครบ */
function rewrite_(n, list){
  const sh = sh_(n), w = S[n].k.length, cnt = Math.max(list.length, sh.getLastRow()-1);
  if (cnt < 1) return;
  const vals = list.map(o=>toRow_(n,o)); while (vals.length < cnt) vals.push(new Array(w).fill(''));
  textFmt_(n,sh,2,cnt); sh.getRange(2,1,cnt,w).setValues(vals);
}
const strip_ = o => { const x = Object.assign({}, o); delete x._r; return x; };
function lock_(fn){ const l=LockService.getScriptLock(); try { l.waitLock(30000); } catch(e) { err_('มีคนกำลังบันทึกข้อมูลอยู่ — รอสักครู่แล้วลองใหม่'); }
  try { const r = fn(); SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); } }   // flush ก่อนปลดล็อก: คนถัดไปอ่านได้ข้อมูลที่เขียนเสร็จแล้ว
function nowTxt_(){ return Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd HH:mm:ss'); }
function audit_(email,action,detail){ try { append_('AuditLog',[{ts:nowTxt_(),email:email||'',action:action,detail:String(detail||'').slice(0,4000)}]); } catch(e){} }
function sha_(s){ return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join(''); }
function cfg_(){ const p=PropertiesService.getScriptProperties();
  return {DEVICE_DAYS:+p.getProperty('DEVICE_DAYS')||30, PIN_HOURS:+p.getProperty('PIN_HOURS')||4, PIN_MAX:+p.getProperty('PIN_MAX')||5}; }
function hcode_(){ return str_(PropertiesService.getScriptProperties().getProperty('HCODE')) || HCODE; }
function str_(v){ return String(v==null?'':v).trim(); }
function num_(v){ const n=Number(String(v==null?'':v).replace(/,/g,'')); return isFinite(n)?Math.round(n*100)/100:0; }
function txt_(v,n){ return str_(v).replace(/[\u0000-\u001f]/g,' ').slice(0,n||200); }
function err_(m){ throw new Error(m); }
function isTrue_(v){ return v===true || String(v).toUpperCase()==='TRUE'; }
function newId_(p){ return p + Date.now().toString(36) + Math.floor(Math.random()*1e6).toString(36); }
function isMonth_(m){ return /^\d{4}-(0[1-9]|1[0-2])$/.test(str_(m)); }
function isDate_(d){ return /^\d{4}-\d{2}-\d{2}$/.test(str_(d)); }

/* ======================= AUTH ======================= */
function user_(email){ const u = find_('Users','email',str_(email).toLowerCase()); return u && isTrue_(u.active) ? u : null; }
function device_(token){
  if (!token) return null;
  const d = find_('Devices','tokenHash',sha_(token));
  return d && Number(d.deviceUntil) > Date.now() ? d : null;
}
function auth_(token, roles){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (!u.pinHash || Number(d.sessionUntil) < Date.now()) err_('AUTH_PIN');
  if (roles && roles.indexOf(u.role)<0) err_('ไม่มีสิทธิ์ทำรายการนี้');
  return u;
}
function requestOtp(email){
  email = str_(email).toLowerCase();
  if (!/^[^@\s]+@gmail\.com$/.test(email)) err_('กรุณาใช้อีเมล @gmail.com');
  const u = user_(email); if (!u) err_('อีเมลนี้ยังไม่มีสิทธิ์ใช้งาน — ติดต่อผู้ดูแลระบบ');
  const c = CacheService.getScriptCache();
  if (c.get('otpwait_'+email)) err_('เพิ่งส่ง OTP ไปแล้ว — รอ 1 นาทีก่อนขอใหม่');
  const code = String(Math.floor(100000 + Math.random()*900000));
  c.put('otp_'+email, JSON.stringify({h:sha_(code+email), tries:0}), 600);
  c.put('otpwait_'+email, '1', 60);
  otpSendEmail_({to:email, subject:'รหัส OTP '+APP+': '+code,
    htmlBody:'<div style="font-family:Sarabun,Tahoma,sans-serif;font-size:16px">รหัส OTP สำหรับเข้าสู่ระบบ '+APP+'<br><br><b style="font-size:28px;letter-spacing:6px">'+code+'</b><br><br>รหัสมีอายุ 10 นาที — หากคุณไม่ได้ขอรหัสนี้ ไม่ต้องดำเนินการใด ๆ</div>'});
  audit_(email,'ขอ OTP','');
  return {ok:true};
}
function verifyOtp(email, code, remember){
  email = str_(email).toLowerCase();
  const c = CacheService.getScriptCache(), raw = c.get('otp_'+email);
  if (!raw) err_('OTP หมดอายุ — กรุณาขอรหัสใหม่');
  const o = JSON.parse(raw);
  if (o.h !== sha_(str_(code)+email)) {
    o.tries++; if (o.tries>=5) { c.remove('otp_'+email); audit_(email,'OTP ผิดครบ 5 ครั้ง',''); err_('OTP ผิดเกิน 5 ครั้ง — กรุณาขอรหัสใหม่'); }
    c.put('otp_'+email, JSON.stringify(o), 600); err_('OTP ไม่ถูกต้อง');
  }
  c.remove('otp_'+email);
  const u = user_(email); if (!u) err_('อีเมลนี้ยังไม่มีสิทธิ์ใช้งาน');
  const C = cfg_(), now = Date.now();
  const token = Utilities.getUuid().replace(/-/g,'') + Utilities.getUuid().replace(/-/g,'');
  return lock_(() => {
    cleanDevices_();
    append_('Devices',[{tokenHash:sha_(token), email:email, deviceUntil: now + (remember ? C.DEVICE_DAYS*864e5 : C.PIN_HOURS*36e5),
      sessionUntil:0, otpAt:now, created:nowTxt_(), lastUsed:nowTxt_()}]);
    if (Number(u.pinFail)) { u.pinFail = 0; write_('Users',u); }
    audit_(email,'เข้าระบบด้วย OTP', remember?'จำเครื่อง '+C.DEVICE_DAYS+' วัน':'ไม่จำเครื่อง');
    return {token:token, needPin: !u.pinHash};
  });
}
function setPin(token, pin){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (Date.now() - Number(d.otpAt) > 15*60e3) err_('AUTH_OTP');
  pin = str_(pin);
  if (!/^\d{6}$/.test(pin)) err_('PIN ต้องเป็นตัวเลข 6 หลัก');
  if (/^(\d)\1{5}$/.test(pin) || '0123456789'.indexOf(pin)>=0 || '9876543210'.indexOf(pin)>=0) err_('PIN ง่ายเกินไป (เช่น 111111, 123456)');
  return lock_(() => {
    const salt = Utilities.getUuid();
    u.pinSalt = salt; u.pinHash = sha_(salt+pin); u.pinFail = 0; u.pinSetAt = nowTxt_(); write_('Users',u);
    startSession_(d); audit_(u.email,'ตั้ง PIN','');
    return whoami(token);
  });
}
function unlock(token, pin){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (!u.pinHash) err_('AUTH_OTP');
  const C = cfg_();
  return lock_(() => {
    if (sha_(u.pinSalt + str_(pin)) !== u.pinHash) {
      u.pinFail = num_(u.pinFail)+1; write_('Users',u);
      audit_(u.email,'PIN ผิด','ครั้งที่ '+u.pinFail);
      if (u.pinFail >= C.PIN_MAX) { removeDevicesOf_(u.email); audit_(u.email,'ล็อก PIN','PIN ผิดครบ '+C.PIN_MAX+' ครั้ง — ต้องยืนยัน OTP ใหม่'); err_('AUTH_OTP:PIN ผิดครบ '+C.PIN_MAX+' ครั้ง — กรุณายืนยันด้วย OTP ใหม่'); }
      err_('PIN ไม่ถูกต้อง (เหลือ '+(C.PIN_MAX-u.pinFail)+' ครั้ง)');
    }
    if (num_(u.pinFail)) { u.pinFail = 0; write_('Users',u); }
    startSession_(d); audit_(u.email,'เข้าใช้ด้วย PIN','');
    return whoami(token);
  });
}
function startSession_(d){ d.sessionUntil = Math.min(Date.now() + cfg_().PIN_HOURS*36e5, Number(d.deviceUntil)); d.lastUsed = nowTxt_(); write_('Devices',d); }
function whoami(token){
  const d = device_(token); if (!d) return {state:'none'};
  const u = user_(d.email); if (!u) return {state:'none'};
  const base = {email:u.email, name:u.name, role:u.role, deviceUntil:Number(d.deviceUntil), sessionUntil:Number(d.sessionUntil)};
  if (!u.pinHash) return Object.assign(base,{state: Date.now()-Number(d.otpAt) < 15*60e3 ? 'setpin' : 'none'});
  if (Number(d.sessionUntil) < Date.now()) return Object.assign(base,{state:'pin'});
  return Object.assign(base,{state:'ok'});
}
function logout(token){ const d=device_(token); if (d) lock_(()=>{ d.sessionUntil=0; write_('Devices',d); audit_(d.email,'ออกจากระบบ',''); }); return {ok:true}; }
function forgetDevice(token){ const d=device_(token); if (d) lock_(()=>{ delRow_('Devices',d._r); audit_(d.email,'ลืมเครื่องนี้',''); }); return {ok:true}; }
function removeDevicesOf_(email){ rows_('Devices').filter(d=>d.email===email).reverse().forEach(d=>delRow_('Devices',d._r)); }
function cleanDevices_(){ const now=Date.now(); rows_('Devices').filter(d=>Number(d.deviceUntil)<now).reverse().forEach(d=>delRow_('Devices',d._r)); }

/* ======================= DATA OUT ======================= */
function fyOf_(m){ return FT.fy(m); }
function curFy_(){ return FT.fy(Utilities.formatDate(new Date(),TZ,'yyyy-MM')); }
function funds_(){ return rows_('Funds').map(f=>({code:str_(f.code),name:str_(f.name),group:str_(f.group),unit:str_(f.unit),basis:str_(f.basis)||'auto',active:f.active===''?true:isTrue_(f.active),note:str_(f.note)})); }
function files_(){ return rows_('Files').map(r=>{ const x=strip_(r); x.ts=str_(r.ts); x.period=str_(r.period); try{ x.issues=JSON.parse(r.issues||'[]'); }catch(e){ x.issues=[]; } return x; }).reverse(); }
function boot_(u, fy){
  const C = cfg_(), admin = u.role === 'admin';
  const out = {me:{email:u.email,name:u.name,role:u.role}, version:VERSION, parser:FT.PARSER,
    settings:{DEVICE_DAYS:C.DEVICE_DAYS, PIN_HOURS:C.PIN_HOURS, PIN_MAX:C.PIN_MAX, FOLDER_ID:PropertiesService.getScriptProperties().getProperty('FOLDER_ID')||'', HCODE:hcode_()},
    cashLinked: admin ? !!PropertiesService.getScriptProperties().getProperty('CASH_SHEET_ID') : false,
    funds: funds_(), units: rows_('Units').sort((a,b)=>num_(a.ord)-num_(b.ord)).map(x=>str_(x.name)),
    files: files_().slice(0, 400), drive: driveInfo_(), maps: maps_()};
  // ---------- dashboard ปีงบที่เลือก: ผู้บริหารและงานประกันเห็นเหมือนกัน (งานประกันดูอย่างเดียว) ----------
  const claimsAll = rows_('Claims'), stmItems = rows_('StmItems'), stmRep = rows_('StmRep');
  const fys = {}; [curFy_()].forEach(y=>fys[y]=1);
  claimsAll.forEach(c=>{ const y=fyOf_(str_(c.month)); if (y) fys[y]=1; });
  stmRep.forEach(r=>{ const y=fyOf_(str_(r.period)); if (y) fys[y]=1; });
  fy = Number(fy) || curFy_();
  // กระทบยอด: รวมยอด STM ราย Trans ID (ทุกปีงบ)
  const stmBy = {}; stmItems.forEach(x=>{ const t=str_(x.tran); if (!t) return; const o = stmBy[t] = stmBy[t] || {paid:0, per:'', n:0}; o.paid += num_(x.paid); o.n++; if (str_(x.period) > o.per) o.per = str_(x.period); });
  const repTran = {};
  const cols = ['rep','tran','fund','right','svc','item','claim','paid','notpaid','extra','recall','status','code','reason','fileId','stmPaid','stmPer'];
  const rows = [];
  claimsAll.forEach(c=>{ const t=str_(c.tran); repTran[t]=1; if (fyOf_(str_(c.month)) !== fy) return;
    const m = stmBy[t]; rows.push([str_(c.rep),t,str_(c.fund),str_(c.right),str_(c.svc),str_(c.item),num_(c.claim),num_(c.paid),num_(c.notpaid),num_(c.extra),num_(c.recall),
      str_(c.status),str_(c.code),str_(c.reason),str_(c.fileId), m ? Math.round(m.paid*100)/100 : null, m ? m.per : '']); });
  out.claims = {cols:cols, rows:rows};
  out.stmRep = stmRep.filter(r=>fyOf_(str_(r.period))===fy).map(r=>({docNo:str_(r.docNo),period:str_(r.period),fund:str_(r.fund),right:str_(r.right),opip:str_(r.opip),rep:str_(r.rep),type:str_(r.type),cases:num_(r.cases),claim:num_(r.claim),recv:num_(r.recv),fileId:str_(r.fileId)}));
  // STM ที่ไม่มี REP ในระบบ (ปีงบนี้)
  out.stmOnly = stmItems.filter(x=>fyOf_(str_(x.period))===fy && str_(x.tran) && !repTran[str_(x.tran)]).slice(0,3000)
    .map(x=>({tran:str_(x.tran),rep:str_(x.rep),fund:str_(x.fund),period:str_(x.period),svc:str_(x.svc),claim:num_(x.claim),paid:num_(x.paid),kind:str_(x.kind)}));
  out.stmItemsCount = stmItems.filter(x=>fyOf_(str_(x.period))===fy).length;
  // ---------- เงินโอนจริง (SMT): ส่งทุกปีงบเพื่อจับคู่งวดที่โอนข้ามปีงบ ----------
  const smtCols = ['date','batch','seq','doc','key','fund','sub','amt','hold','deduct','tax','net','wait'];
  const smt = rows_('Smt');
  smt.forEach(r=>{ const y=fyOf_(str_(r.date).slice(0,7)); if (y) fys[y]=1; });
  out.smt = {cols:smtCols, rows:smt.map(r=>smtCols.map(k=>['amt','hold','deduct','tax','net','wait'].indexOf(k)>=0 ? num_(r[k]) : str_(r[k])))};
  // ยอดพึงรับตาม STM ราย เลขที่เอกสาร (ทุกปีงบ) และยอดชดเชยราย REP No. (ทุกปีงบ) ไว้เทียบกับ SMT
  const stmDocs = {}; stmRep.forEach(r=>{ const d=str_(r.docNo); const o=stmDocs[d]=stmDocs[d]||{docNo:d, period:str_(r.period), fund:str_(r.fund), recv:0}; o.recv+=num_(r.recv); });
  out.stmDocs = Object.keys(stmDocs).map(d=>{ const o=stmDocs[d]; o.recv=r2_(o.recv); return o; });
  const repSum = {}; claimsAll.forEach(c=>{ const k=str_(c.rep).toUpperCase(); if (!k) return; const o=repSum[k]=repSum[k]||{paid:0, fund:str_(c.fund)}; o.paid+=num_(c.paid)-num_(c.recall); });
  out.repSum = Object.keys(repSum).map(k=>({rep:k, fund:repSum[k].fund, paid:r2_(repSum[k].paid)}));
  out.manual = rows_('Manual').map(m=>manualOut_(m)).filter(m=>fyOf_(m.month)===fy);
  out.plans = rows_('Plans').map(p=>({fy:num_(p.fy),code:str_(p.code),target:num_(p.target),by:str_(p.by),ts:str_(p.ts)}));
  out.fy = fy; out.fys = Object.keys(fys).map(Number).sort((a,b)=>b-a);
  if (admin) { const pp = PropertiesService.getScriptProperties(); out.settings.CASH_SHEET_ID = pp.getProperty('CASH_SHEET_ID')||''; out.settings.PLAN_SHEET_ID = pp.getProperty('PLAN_SHEET_ID')||''; }
  if (admin) out.users = rows_('Users').map(r=>({email:r.email,name:r.name,role:r.role,active:isTrue_(r.active),hasPin:!!r.pinHash}));
  return out;
}
function manualOut_(m){ return {id:str_(m.id),month:str_(m.month),code:str_(m.code),desc:str_(m.desc),claim:num_(m.claim),recv:num_(m.recv),note:str_(m.note),by:str_(m.by),ts:str_(m.ts)}; }
function loadAll(token, webUrl, fy){
  const u = auth_(token,['admin','insurance']);
  const p = PropertiesService.getScriptProperties();
  if (webUrl && /^https:\/\//.test(webUrl) && p.getProperty('WEB_URL') !== webUrl) p.setProperty('WEB_URL', String(webUrl).slice(0,300));
  return boot_(u, fy);
}
function getAudit(token){ auth_(token,['admin']); return rows_('AuditLog').slice(-1500).reverse().map(a=>({ts:str_(a.ts),email:a.email,action:a.action,detail:a.detail})); }

/* ======================= นำเข้าไฟล์ ======================= */
/** ตรวจ/ทำความสะอาดผลอ่านไฟล์ (มาจากหน้าเว็บหรือจาก Parse.gs) — เก็บเฉพาะฟิลด์ที่กำหนด */
function clean_(p){
  if (!p || (p.kind!=='REP' && p.kind!=='STM' && p.kind!=='SMT')) err_('ไฟล์ไม่ใช่ REP, STM หรือรายงานการโอนเงิน SMT');
  if (p.kind==='SMT') return cleanSmt_(p);
  const fund = txt_(p.fund,20).toUpperCase().replace(/[^A-Z0-9\-_]/g,'') || (p.kind==='REP'?'ECLAIM':'STM');
  const o = {kind:p.kind, file:txt_(p.file,200), fund:fund, fundName:txt_(p.fundName,120), round:txt_(p.round,60),
    issues:(Array.isArray(p.issues)?p.issues:[]).slice(0,30).map(x=>({lv:txt_(x&&x.lv,4),t:txt_(x&&x.t,300)}))};
  if (p.kind==='REP') {
    if (!Array.isArray(p.items) || !p.items.length) err_('ไฟล์ REP ไม่มีรายการ');
    if (p.items.length > 60000) err_('ไฟล์ใหญ่เกินไป');
    o.items = p.items.map(x=>({rep:txt_(x.rep,40), tran:txt_(x.tran,40), seq:txt_(x.seq,10)||'1', right:txt_(x.right,10).toUpperCase(), svc:isDate_(x.svc)?str_(x.svc):'',
      item:txt_(x.item,120), claim:num_(x.claim), paid:num_(x.paid), notpaid:num_(x.notpaid), extra:num_(x.extra), recall:num_(x.recall),
      status:txt_(x.status,30), code:txt_(x.code,12), reason:txt_(x.reason,200)})).filter(x=>x.tran);
    if (!o.items.length) err_('ไฟล์ REP ไม่มี Trans ID');
  } else {
    o.docNo = txt_(p.docNo,60); if (!o.docNo) err_('ไฟล์ STM ไม่มีเลขที่เอกสาร');
    o.period = isMonth_(p.period) ? str_(p.period) : ''; if (!o.period) err_('อ่านงวดของ STM ไม่ได้ — ตรวจเลขที่เอกสาร '+o.docNo);
    o.right = txt_(p.right,6).toUpperCase(); o.opip = /^(OP|IP)$/.test(p.opip)?p.opip:'';
    o.reps = (Array.isArray(p.reps)?p.reps:[]).slice(0,5000).map(x=>({rep:txt_(x.rep,40), type:txt_(x.type,30), cases:num_(x.cases), claim:num_(x.claim), recv:num_(x.recv), src:txt_(x.src,20)}));
    o.items = (Array.isArray(p.items)?p.items:[]).slice(0,60000).map(x=>({rep:txt_(x.rep,40), tran:txt_(x.tran,40), svc:isDate_(x.svc)?str_(x.svc):'', right:txt_(x.right,10).toUpperCase(),
      proj:txt_(x.proj,20), claim:num_(x.claim), paid:num_(x.paid), kind:txt_(x.kind,12)})).filter(x=>x.tran || x.paid || x.svc);   // รายงานบางแบบไม่มี Trans ID (เช่น อปท.) เก็บยอดรายรายไว้
    if (!o.reps.length) err_('ไฟล์ STM ไม่มียอดสรุป');
  }
  return o;
}
function cleanSmt_(p){
  const o = {kind:'SMT', file:txt_(p.file,200), fund:'SMT', fundName:'เงินโอนจริง (SMT)', round:txt_(p.hcode,10),
    issues:(Array.isArray(p.issues)?p.issues:[]).slice(0,30).map(x=>({lv:txt_(x&&x.lv,4),t:txt_(x&&x.t,300)}))};
  if (!Array.isArray(p.items) || !p.items.length) err_('ไฟล์ SMT ไม่มีรายการโอนเงิน');
  if (p.items.length > 20000) err_('ไฟล์ใหญ่เกินไป');
  if (!/^\d{5}$/.test(o.round)) err_('ไฟล์ SMT ไม่มีรหัสหน่วยบริการในหัวรายงาน — ใช้ไฟล์จากปุ่ม Export Excel ของหน้า SMT โดยไม่ลบแถวหัวรายงาน');
  if (o.round !== hcode_()) err_('ไฟล์ SMT นี้เป็นของหน่วยบริการ '+o.round+' ไม่ใช่ '+hcode_()+' — ไม่ได้นำเข้า ข้อมูลเดิมยังอยู่ครบ');
  o.items = p.items.map(x=>{ const it = {date:isDate_(x.date)?str_(x.date):'', batch:txt_(x.batch,20), seq:txt_(x.seq,10), doc:txt_(x.doc,80), acct:txt_(x.acct,30), fund:txt_(x.fund,120), sub:txt_(x.sub,160)};
    it.key = FT.smtKey(it.doc); ['amt','hold','deduct','guar','tax','net','wait','bank'].forEach(k=>it[k]=num_(x[k])); return it; }).filter(x=>x.date);
  if (!o.items.length) err_('ไฟล์ SMT ไม่มีวันที่โอน');
  const ds = o.items.map(x=>x.date).sort();
  o.from = isDate_(p.from) ? str_(p.from) : ds[0]; o.to = isDate_(p.to) ? str_(p.to) : ds[ds.length-1];
  if (o.from > ds[0]) o.from = ds[0]; if (o.to < ds[ds.length-1]) o.to = ds[ds.length-1];
  return o;
}
function ensureFund_(code, name, right){
  const f = find_('Funds','code',code);
  if (f) { if (!str_(f.name) && name) { f.name = name; write_('Funds',f); } return; }
  append_('Funds',[{code:code, name:name||code, group:GROUPS[right]||(right?right:''), unit:'', basis:'auto', active:true, note:'เพิ่มอัตโนมัติจากไฟล์'}]);
}
/** ลายมือแถว SMT ไว้เทียบว่าแถวเดิมยังอยู่ในไฟล์ใหม่ไหม (ไม่ใช้ลำดับ เพราะเปลี่ยนตามช่วงวันที่ที่ส่งออก) */
function smtSig_(r){ return [str_(r.date),str_(r.batch),str_(r.doc),str_(r.fund),str_(r.sub)].concat(['amt','hold','deduct','net','wait'].map(k=>num_(r[k]).toFixed(2))).join('|'); }
/** ก่อนแทนที่: ถ้ามีข้อมูลเดิมที่จะหาย คืนรายละเอียดไว้ถามผู้ใช้ · ไม่มีอะไรหาย (นำเข้าช่วงเดิมซ้ำ/ข้อมูลเพิ่ม) คืน null */
function lossOf_(p){
  if (p.kind==='SMT') {
    const have = {}; p.items.forEach(x=>{ const k=smtSig_(x); have[k]=(have[k]||0)+1; });
    const old = rows_('Smt').filter(r=>{ const d=str_(r.date); return d>=p.from && d<=p.to; });
    const lost = old.filter(r=>{ const k=smtSig_(r); if (have[k]>0) { have[k]--; return false; } return true; });
    if (!lost.length) return null;
    const nf = {}; p.items.forEach(x=>nf[x.fund]=1); const gone = {}; old.forEach(r=>{ if (!nf[str_(r.fund)]) gone[str_(r.fund)]=1; });
    return {kind:'SMT', from:p.from, to:p.to, oldN:old.length, oldSum:r2_(old.reduce((a,r)=>a+num_(r.net),0)), newN:p.items.length, newSum:r2_(p.items.reduce((a,x)=>a+x.net,0)),
      lostN:lost.length, lostSum:r2_(lost.reduce((a,r)=>a+num_(r.net),0)), goneFunds:Object.keys(gone).slice(0,20)};
  }
  if (p.kind==='STM') {
    const old = rows_('StmRep').filter(r=>str_(r.docNo)===p.docNo), oldIt = rows_('StmItems').filter(r=>str_(r.docNo)===p.docNo).length; if (!old.length) return null;
    const a = r2_(old.reduce((t,r)=>t+num_(r.recv),0)), b = r2_(p.reps.reduce((t,x)=>t+x.recv,0));
    if (Math.abs(a-b) < 0.01 && p.reps.length >= old.length && p.items.length >= oldIt) return null;
    return {kind:'STM', docNo:p.docNo, oldN:oldIt||old.length, oldSum:a, newN:p.items.length||p.reps.length, newSum:b, lostN:Math.max(0, oldIt ? oldIt-p.items.length : old.length-p.reps.length), lostSum:r2_(a-b), goneFunds:[]};
  }
  return null;   // REP แทนที่ราย Trans ID จึงไม่มีรายการอื่นหาย
}
function lossTxt_(L){ return 'ข้อมูลเดิมจะหาย '+L.lostN+' รายการ ('+(L.kind==='SMT' ? 'โอนวันที่ '+L.from+' ถึง '+L.to : L.docNo)+' เดิม '+L.oldN+' รายการ '+L.oldSum+' บาท → ใหม่ '+L.newN+' รายการ '+L.newSum+' บาท)'; }
/** บันทึกผลอ่านไฟล์ 1 ไฟล์ — REP: แทนที่ราย Trans ID+ลำดับ+รายการ · STM: แทนที่ทั้งเลขที่เอกสารเดิม */
function importCore_(by, source, p){
  const id = newId_('F'), ts = nowTxt_();
  let sum;
  if (p.kind==='SMT') {   // แทนที่ข้อมูลโอนเงินเดิมในช่วงวันที่ของไฟล์นี้ทั้งหมด (ดาวน์โหลดซ้ำช่วงเดิมได้ ไม่ซ้ำซ้อน)
    const inRange = r => { const d = str_(r.date); return d >= p.from && d <= p.to; };
    const old = rows_('Smt'), keep = old.filter(r=>!inRange(r)).map(strip_);
    rewrite_('Smt', keep.concat(p.items.map(x=>Object.assign({fileId:id}, x))));
    sum = {n:p.items.length, replaced:old.length-keep.length, claim:0, paid:0, notpaid:0};
    p.items.forEach(x=>{ sum.claim+=x.amt; sum.paid+=x.net; sum.notpaid+=x.hold+x.deduct; });
    append_('Files',[{id:id, ts:ts, kind:'SMT', file:p.file, fund:'SMT', period:p.from+' ถึง '+p.to, docNo:'', round:p.round, by:by, source:source,
      n:p.items.length, claim:r2_(sum.claim), paid:r2_(sum.paid), notpaid:r2_(sum.notpaid), issues:JSON.stringify(p.issues)}]);
  } else if (p.kind==='REP') {
    const items = p.items.map(x=>Object.assign({key:x.tran+'|'+x.seq+'|'+x.item, fileId:id, fund:p.fund, month:x.svc?x.svc.slice(0,7):''}, x));
    const keys = {}; items.forEach(x=>keys[x.key]=1);
    const old = rows_('Claims'), keep = old.filter(r=>!keys[str_(r.key)]).map(strip_);
    rewrite_('Claims', keep.concat(items));
    const months = Array.from(new Set(items.map(x=>x.month).filter(String))).sort();
    sum = {n:items.length, replaced:old.length-keep.length, claim:0, paid:0, notpaid:0};
    items.forEach(x=>{ sum.claim+=x.claim; sum.paid+=x.paid; sum.notpaid+=x.notpaid+x.recall; });
    ensureFund_(p.fund, p.fundName, '');
    append_('Files',[{id:id, ts:ts, kind:'REP', file:p.file, fund:p.fund, period:months.length>1?months[0]+' ถึง '+months[months.length-1]:(months[0]||''), docNo:'', round:p.round,
      by:by, source:source, n:items.length, claim:r2_(sum.claim), paid:r2_(sum.paid), notpaid:r2_(sum.notpaid), issues:JSON.stringify(p.issues)}]);
  } else {
    const sameDoc = r => str_(r.docNo)===p.docNo;
    const oldRep = rows_('StmRep'), oldIt = rows_('StmItems');
    const replaced = oldRep.filter(sameDoc).length;
    const base = {fileId:id, docNo:p.docNo, period:p.period, fund:p.fund};
    rewrite_('StmItems', oldIt.filter(r=>!sameDoc(r)).map(strip_).concat(p.items.map(x=>Object.assign({}, base, x))));
    rewrite_('StmRep', oldRep.filter(r=>!sameDoc(r)).map(strip_).concat(p.reps.map(x=>Object.assign({}, base, {right:p.right, opip:p.opip}, x))));
    sum = {n:p.items.length||p.reps.length, replaced:replaced, claim:0, paid:0, notpaid:0};
    p.reps.forEach(x=>{ sum.claim+=x.claim; sum.paid+=x.recv; });
    ensureFund_(p.fund, p.fundName, p.right);
    append_('Files',[{id:id, ts:ts, kind:'STM', file:p.file, fund:p.fund, period:p.period, docNo:p.docNo, round:p.round, by:by, source:source,
      n:sum.n, claim:r2_(sum.claim), paid:r2_(sum.paid), notpaid:0, issues:JSON.stringify(p.issues)}]);
  }
  audit_(by,'นำเข้า '+p.kind, p.file+' · '+p.fund+' · '+sum.n+' รายการ'+(sum.replaced?' (แทนที่ของเดิม '+sum.replaced+')':'')+' · '+source);
  return {id:id, kind:p.kind, file:p.file, fund:p.fund, n:sum.n, replaced:sum.replaced, claim:r2_(sum.claim), paid:r2_(sum.paid), notpaid:r2_(sum.notpaid), issues:p.issues};
}
function r2_(v){ return Math.round(v*100)/100; }
/** อัปโหลดผ่านหน้าเว็บ: หน้าเว็บอ่านไฟล์ด้วย parse.js แล้วส่งผลที่อ่านแล้ว (ไม่มีข้อมูลระบุตัวผู้ป่วย) มาเก็บ */
function importFile(token, parsed, fy, confirmed){
  const u = auth_(token,['admin','insurance']);
  const p = clean_(parsed);
  return lock_(()=>{
    const L = lossOf_(p);
    if (L && confirmed !== true) return {ok:true, needConfirm:L};   // ยังไม่เขียนอะไร รอผู้ใช้ยืนยันที่หน้าเว็บ
    if (L) audit_(u.email,'ยืนยันแทนที่ข้อมูลเดิม', p.file+' · '+lossTxt_(L));
    return {ok:true, result:importCore_(u.email,'หน้าเว็บ',p), data:boot_(u,fy)};
  });
}
/* ---------- การจับคู่คอลัมน์ของไฟล์รูปแบบอื่น (ใช้ทั้งหน้าเว็บและไฟล์ใน Drive) ---------- */
function maps_(){ try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('MAPS')||'{}'); } catch(e){ return {}; } }
function saveMap(token, sig, m){
  const u = auth_(token,['admin','insurance']);
  sig = str_(sig).slice(0,1500); if (!sig || !m) err_('ข้อมูลการจับคู่ไม่ครบ');
  const fund = txt_(m.fund,20).toUpperCase().replace(/[^A-Z0-9\-_]/g,''); if (!fund) err_('ต้องมีรหัสกองทุน');
  const cols = {}; ['svc','amt','claim','per','tran','item'].forEach(k=>{ const v = Number(m.cols && m.cols[k]); cols[k] = Number.isInteger(v) && v>=0 && v<500 ? v : -1; });
  if (cols.amt < 0) err_('ต้องเลือกคอลัมน์จำนวนเงิน');
  const o = {kind: m.kind==='REP'?'REP':'STM', fund:fund, cols:cols, by:u.email, ts:nowTxt_()};
  return lock_(()=>{
    const all = maps_(); all[sig] = o;
    const keys = Object.keys(all); if (keys.length > 40) keys.sort((a,b)=>String(all[a].ts).localeCompare(String(all[b].ts))).slice(0, keys.length-40).forEach(k=>delete all[k]);
    let txt = JSON.stringify(all); while (txt.length > 8500 && Object.keys(all).length > 1) { delete all[Object.keys(all).sort((a,b)=>String(all[a].ts).localeCompare(String(all[b].ts)))[0]]; txt = JSON.stringify(all); }
    PropertiesService.getScriptProperties().setProperty('MAPS', txt);
    audit_(u.email,'บันทึกการจับคู่คอลัมน์', o.kind+' '+fund+' · '+sig.split('|')[0]);
    return {ok:true, maps:all};
  });
}
function deleteFile(token, id, fy){
  const u = auth_(token,['admin']); id = str_(id);
  return lock_(()=>{
    const f = find_('Files','id',id); if (!f) err_('ไม่พบไฟล์');
    let n = 0;
    ['Claims','StmRep','StmItems','Smt'].forEach(s=>{ const all=rows_(s), keep=all.filter(r=>str_(r.fileId)!==id); if (keep.length!==all.length){ n+=all.length-keep.length; rewrite_(s, keep.map(strip_)); } });
    delRow_('Files', find_('Files','id',id)._r);
    audit_(u.email,'ลบข้อมูลไฟล์', str_(f.file)+' ('+str_(f.kind)+' '+str_(f.fund)+') · '+n+' แถว');
    return {ok:true, data:boot_(u,fy)};
  });
}

/* ======================= กระแสเงิน: อ่านชีต CashDash + แผนเงินบำรุง (อ่านอย่างเดียว · ผู้บริหารเท่านั้น) ======================= */
function vals_(ss, name){ const sh = ss.getSheetByName(name); if (!sh || sh.getLastRow() < 2) return []; return sh.getRange(2,1,sh.getLastRow()-1,sh.getLastColumn()).getValues(); }
function isD_(v){ return !!v && typeof v.getTime==='function' && !isNaN(v.getTime()); }
function dStr_(v){ return isD_(v) ? Utilities.formatDate(v,TZ,'yyyy-MM-dd') : str_(v).replace(/^'/,'').slice(0,10); }
function mStr_(v){ return isD_(v) ? Utilities.formatDate(v,TZ,'yyyy-MM') : str_(v).replace(/^'/,'').slice(0,7); }
function readCash_(ss){
  const o = {};
  // เงินคงเหลือรายบัญชีจาก 407 (ชีต Bal: วันที่ บัญชี กลุ่ม ยอดคงเหลือ)
  const bal = vals_(ss,'Bal').map(r=>({d:dStr_(r[0]), g:str_(r[2]), v:num_(r[3])})).filter(x=>x.d);
  const bd = bal.reduce((m,x)=>x.d>m?x.d:m,'');
  if (bd) { const L = bal.filter(x=>x.d===bd); o.balDate = bd; o.usable = r2_(L.filter(x=>x.g==='ใช้ได้จริง').reduce((a,x)=>a+x.v,0)); o.total = r2_(L.reduce((a,x)=>a+x.v,0)); o.restricted = r2_(L.filter(x=>x.g==='ผูกวัตถุประสงค์').reduce((a,x)=>a+x.v,0)); }
  // ฐานะจากรายงานการเงินรายสัปดาห์ (MSnap)
  const ms = vals_(ss,'MSnap').map(r=>({a:dStr_(r[0]), sec:str_(r[2]), item:str_(r[3]), g:str_(r[4]), v:num_(r[5])})).filter(x=>x.a);
  const ma = ms.reduce((m,x)=>x.a>m?x.a:m,'');
  if (ma) { const L = ms.filter(x=>x.a===ma), g = k=>r2_(L.filter(x=>x.sec==='fund'&&x.g===k).reduce((a,x)=>a+x.v,0)), dt = L.find(x=>x.sec==='debt_total');
    o.snap = {asof:ma, usable:g('เงินบำรุง (ใช้ได้)'), pending:g('เงินรอจัดสรร (UC)'), restricted:g('เงินวัตถุประสงค์เฉพาะ'), debt: dt ? dt.v : r2_(L.filter(x=>x.sec==='debt').reduce((a,x)=>a+x.v,0))}; }
  // รับ-จ่ายเงินบำรุงรายเดือน (MTx: ไม่รวมเงินบัญชีอื่น และไม่นับรับโอนระหว่างบัญชี)
  const M = {}; vals_(ss,'MTx').forEach(r=>{ const m = mStr_(r[1]), t = str_(r[2]), other = r[7]===true || str_(r[7]).toUpperCase()==='TRUE'; if (!/^\d{4}-\d{2}$/.test(m) || other) return;
    const x = M[m] = M[m] || {month:m, rec:0, pay:0}; if (t==='รับ' && str_(r[5])!=='โอนจากบัญชีอื่น') x.rec += num_(r[6]); else if (t==='จ่าย') x.pay += num_(r[6]); });
  o.months = Object.keys(M).sort().map(k=>({month:k, rec:r2_(M[k].rec), pay:r2_(M[k].pay)}));
  // หนี้ค้างชำระ ณ วันที่ล่าสุด (AP)
  const ap = vals_(ss,'AP').map(r=>({a:dStr_(r[0]), cat:str_(r[5]), v:num_(r[6])})).filter(x=>x.a);
  const aa = ap.reduce((m,x)=>x.a>m?x.a:m,'');
  if (aa) { const L = ap.filter(x=>x.a===aa), c = {}; L.forEach(x=>c[x.cat||'อื่น ๆ']=(c[x.cat||'อื่น ๆ']||0)+x.v);
    o.ap = {asof:aa, n:L.length, total:r2_(L.reduce((a,x)=>a+x.v,0)), cats:Object.keys(c).map(k=>({cat:k, v:r2_(c[k])})).sort((a,b)=>b.v-a.v)}; }
  // แผนรับ/จ่ายเงินที่ยังไม่เสร็จ (Plans)
  o.plans = vals_(ss,'Plans').map(r=>({kind:str_(r[1]), title:txt_(r[2],120), amount:num_(r[3]), due:dStr_(r[4]), status:str_(r[5])}))
    .filter(x=>(x.kind==='แผนรับเงิน'||x.kind==='แผนจ่ายเงิน') && x.amount && /^\d{4}-\d{2}-\d{2}$/.test(x.due) && (x.status==='รอดำเนินการ'||x.status==='กำลังดำเนินการ'));
  return o;
}
function readPlan_(ss){
  const z = ()=>[0,0,0,0,0,0,0,0,0,0,0,0], o = {budget:0, plan:z(), actual:z(), off:z(), lastMo:0, n:0};
  vals_(ss,'Plan').forEach(r=>{ if (!str_(r[0])) return; o.n++; o.budget += num_(r[5]); for (let i=0;i<12;i++) o.plan[i] += num_(r[6+i]); });
  vals_(ss,'Actual').forEach(r=>{ const mo = +r[1], v = num_(r[2]); if (str_(r[0]) && mo>=1 && mo<=12) { o.actual[mo-1] += v; if (v>0 && mo>o.lastMo) o.lastMo = mo; } });
  vals_(ss,'OffPlan').forEach(r=>{ const mo = +r[1]; if (str_(r[0]) && mo>=1 && mo<=12 && str_(r[8])!=='ยกเลิก') { o.off[mo-1] += num_(r[4]); if (mo>o.lastMo) o.lastMo = mo; } });
  ['plan','actual','off'].forEach(k=>o[k]=o[k].map(r2_)); o.budget = r2_(o.budget);
  return o;
}
/** ข้อมูลหน้ากระแสเงิน — ผู้บริหารเท่านั้น · อ่านชีตอื่นอย่างเดียว ไม่เขียน */
function getCash(token){
  auth_(token,['admin']);
  const p = PropertiesService.getScriptProperties(), cid = p.getProperty('CASH_SHEET_ID')||'', pid = p.getProperty('PLAN_SHEET_ID')||'';
  const out = {linked:{cash:!!cid, plan:!!pid}, errors:[]};
  if (cid) try { out.cash = readCash_(SpreadsheetApp.openById(cid)); } catch(e){ out.errors.push('อ่านชีต CashDash ไม่ได้: '+e.message); }
  if (pid) try { out.plan = readPlan_(SpreadsheetApp.openById(pid)); } catch(e){ out.errors.push('อ่านชีตแผนเงินบำรุงไม่ได้: '+e.message); }
  return out;
}

/* ======================= ตั้งค่ากองทุน / หน่วยงาน / แผน ======================= */
function saveFund(token, f, fy){
  const u = auth_(token,['admin']);
  const code = txt_(f&&f.code,20).toUpperCase().replace(/[^A-Z0-9\-_]/g,''); if (!code) err_('ต้องมีรหัสกองทุน (A-Z, 0-9, -)');
  const basis = ['auto','STM','REP','บันทึกเอง'].indexOf(f.basis)>=0 ? f.basis : 'auto';
  return lock_(()=>{
    const r = find_('Funds','code',code), o = {code:code, name:txt_(f.name,120)||code, group:txt_(f.group,40), unit:txt_(f.unit,60), basis:basis, active:f.active!==false, note:txt_(f.note,200)};
    if (r) { o._r = r._r; write_('Funds',o); } else append_('Funds',[o]);
    audit_(u.email, r?'แก้กองทุน':'เพิ่มกองทุน', JSON.stringify(strip_(o)));
    return {ok:true, data:boot_(u,fy)};
  });
}
function deleteFund(token, code, fy){
  const u = auth_(token,['admin']);
  return lock_(()=>{ const r = find_('Funds','code',str_(code)); if (!r) err_('ไม่พบกองทุน'); delRow_('Funds',r._r); audit_(u.email,'ลบกองทุน (เฉพาะการตั้งค่า ข้อมูลยังอยู่)',str_(code)); return {ok:true, data:boot_(u,fy)}; });
}
function saveUnits(token, list, fy){
  const u = auth_(token,['admin']);
  const names = (Array.isArray(list)?list:[]).map(x=>txt_(x,60)).filter(String);
  if (!names.length) err_('ต้องมีอย่างน้อย 1 หน่วยงาน');
  if (new Set(names).size !== names.length) err_('ชื่อหน่วยงานซ้ำ');
  return lock_(()=>{ rewrite_('Units', names.map((n,i)=>({name:n,ord:i+1}))); audit_(u.email,'แก้รายชื่อหน่วยงาน',names.join(', ')); return {ok:true, data:boot_(u,fy)}; });
}
function savePlan(token, pfy, code, target, fy){
  const u = auth_(token,['admin']);
  pfy = Number(pfy); code = str_(code);
  if (!(pfy>2500 && pfy<2700)) err_('ปีงบไม่ถูกต้อง');
  if (!find_('Funds','code',code)) err_('ไม่พบกองทุน '+code);
  return lock_(()=>{
    const r = rows_('Plans').find(p=>num_(p.fy)===pfy && str_(p.code)===code);
    if (target==='' || target==null) { if (r) { delRow_('Plans',r._r); audit_(u.email,'ลบเป้ารายได้',pfy+' '+code); } return {ok:true, data:boot_(u,fy)}; }
    const t = num_(target); if (t<0) err_('เป้าต้องไม่ติดลบ');
    const o = {fy:pfy, code:code, target:t, by:u.email, ts:nowTxt_()};
    if (r) { o._r = r._r; write_('Plans',o); } else append_('Plans',[o]);
    audit_(u.email,'ตั้งเป้ารายได้',pfy+' '+code+' = '+t+(r?' (เดิม '+num_(r.target)+')':''));
    return {ok:true, data:boot_(u,fy)};
  });
}

/* ======================= บันทึกรายรับเอง (สิทธิที่ไม่มีไฟล์ REP/STM) ======================= */
function manualIn_(m){
  const o = {month:str_(m&&m.month), code:str_(m&&m.code), desc:txt_(m&&m.desc,200), claim:num_(m&&m.claim), recv:num_(m&&m.recv), note:txt_(m&&m.note,200)};
  if (!isMonth_(o.month)) err_('เดือนไม่ถูกต้อง');
  if (!find_('Funds','code',o.code)) err_('เลือกกองทุน');
  if (!o.desc) err_('ใส่รายการ');
  return o;
}
function addManual(token, m, fy){
  const u = auth_(token,['admin','insurance']); const o = manualIn_(m);
  const cid = /^[a-z0-9]{8,40}$/.test(str_(m&&m.cid)) ? 'M'+str_(m.cid) : '';   // รหัสของแบบฟอร์ม: ส่งซ้ำ (กดสองครั้ง/เน็ตหลุดแล้วกดใหม่) ไม่บันทึกซ้ำ
  return lock_(()=>{ if (cid && find_('Manual','id',cid)) return {ok:true, duplicate:true, data:boot_(u,fy)};
    o.id = cid || newId_('M'); o.by = u.email; o.ts = nowTxt_(); append_('Manual',[o]); audit_(u.email,'บันทึกรายรับเอง',JSON.stringify(o)); return {ok:true, data:boot_(u,fy)}; });
}
function updateManual(token, id, m, fy){
  const u = auth_(token,['admin']); const o = manualIn_(m);
  return lock_(()=>{ const r = find_('Manual','id',str_(id)); if (!r) err_('ไม่พบรายการ');
    const before = JSON.stringify(strip_(r)); Object.assign(r, o, {ts:nowTxt_()}); write_('Manual',r);
    audit_(u.email,'แก้รายรับที่บันทึกเอง',before+' → '+JSON.stringify(o)); return {ok:true, data:boot_(u,fy)}; });
}
function deleteManual(token, id, fy){
  const u = auth_(token,['admin']);
  return lock_(()=>{ const r = find_('Manual','id',str_(id)); if (!r) err_('ไม่พบรายการ'); delRow_('Manual',r._r); audit_(u.email,'ลบรายรับที่บันทึกเอง',JSON.stringify(strip_(r))); return {ok:true, data:boot_(u,fy)}; });
}

/* ======================= ผู้ใช้ / ตั้งค่า ======================= */
function role_(r){ return r==='admin' ? 'admin' : 'insurance'; }
function addUser(token, email, name, role, fy){
  const u = auth_(token,['admin']); email = str_(email).toLowerCase();
  return lock_(()=>{
    if (!/^[^@\s]+@gmail\.com$/.test(email)) err_('ต้องเป็นอีเมล @gmail.com');
    if (find_('Users','email',email)) err_('มีอีเมลนี้แล้ว');
    append_('Users',[{email:email,name:txt_(name,80)||email,role:role_(role),active:true,pinFail:0}]);
    if (role_(role)==='insurance') shareFolder_(email,true);
    audit_(u.email,'เพิ่มผู้ใช้',email+' '+role_(role)); return {ok:true,data:boot_(u,fy)};
  });
}
function updateUser(token, email, field, value, fy){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    const admins = () => rows_('Users').filter(x=>x.role==='admin' && isTrue_(x.active));
    if (field==='name') r.name = txt_(value,80);
    else if (field==='role' || field==='active'){
      if (field==='role') r.role = role_(value); else r.active = !!value;
      write_('Users',r);
      if (!admins().length){ if (field==='role') r.role='admin'; else r.active=true; write_('Users',r); err_('ต้องมีผู้บริหาร (admin) ที่ใช้งานอย่างน้อย 1 คน'); }
      if (field==='active' && !value) removeDevicesOf_(r.email);
      shareFolder_(r.email, r.role==='insurance' && isTrue_(r.active));
    } else err_('field ไม่ถูกต้อง');
    write_('Users',r); audit_(u.email,'แก้ผู้ใช้',email+' '+field+' → '+value);
    return {ok:true,data:boot_(u,fy)};
  });
}
function deleteUser(token, email, fy){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    if (email===u.email) err_('ลบบัญชีตัวเองไม่ได้');
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    if (r.role==='admin' && rows_('Users').filter(x=>x.role==='admin' && isTrue_(x.active)).length<2) err_('ต้องมีผู้บริหาร (admin) อย่างน้อย 1 คน');
    removeDevicesOf_(email); shareFolder_(email,false); delRow_('Users', find_('Users','email',email)._r); audit_(u.email,'ลบผู้ใช้',email);
    return {ok:true,data:boot_(u,fy)};
  });
}
function resetPin(token, email, fy){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    r.pinHash=''; r.pinSalt=''; r.pinFail=0; write_('Users',r); removeDevicesOf_(email);
    audit_(u.email,'รีเซ็ต PIN',email); return {ok:true,data:boot_(u,fy)};
  });
}
function saveSettings(token, s, fy){
  const u = auth_(token,['admin']);
  const d=Number(s.DEVICE_DAYS), h=Number(s.PIN_HOURS), m=Number(s.PIN_MAX);
  if (!(d>=1&&d<=90) || !(h>=1&&h<=24) || !(m>=3&&m<=10)) err_('ค่าไม่ถูกต้อง (จำเครื่อง 1–90 วัน, PIN 1–24 ชม., ผิดได้ 3–10 ครั้ง)');
  const p = PropertiesService.getScriptProperties(), before = JSON.stringify(cfg_());
  const fid = str_(s.FOLDER_ID).replace(/^.*\/folders\//,'').replace(/[?#].*$/,'');
  if (fid && fid !== (p.getProperty('FOLDER_ID')||'')) {
    let f; try { f = DriveApp.getFolderById(fid); f.getName(); } catch(e){ err_('เปิดโฟลเดอร์นี้ไม่ได้ — ตรวจ ID/ลิงก์ และสิทธิ์ของบัญชีเจ้าของสคริปต์'); }
    const it = f.getFoldersByName('ประมวลผลแล้ว'), done = it.hasNext() ? it.next() : f.createFolder('ประมวลผลแล้ว');
    p.setProperty('FOLDER_ID', fid); p.setProperty('DONE_ID', done.getId());
    rows_('Users').filter(x=>x.role==='insurance' && isTrue_(x.active)).forEach(x=>shareFolder_(x.email,true));
    audit_(u.email,'เปลี่ยนโฟลเดอร์รับไฟล์', fid);
  }
  [['CASH_SHEET_ID','CashDash'],['PLAN_SHEET_ID','แผนเงินบำรุง']].forEach(([key,name])=>{
    if (s[key] === undefined) return;
    const id = str_(s[key]).replace(/^.*\/spreadsheets\/d\//,'').replace(/[\/?#].*$/,'');
    if (id === (p.getProperty(key)||'')) return;
    if (id) { try { SpreadsheetApp.openById(id).getName(); } catch(e){ err_('เปิดชีต'+name+'ไม่ได้ — ตรวจลิงก์ และสิทธิ์ของบัญชีเจ้าของสคริปต์ (อาจต้องกดอนุญาตสิทธิ์ใหม่ใน Apps Script)'); } p.setProperty(key, id); }
    else p.deleteProperty(key);
    audit_(u.email,'เชื่อมชีต'+name, id||'(ยกเลิก)');
  });
  p.setProperties({DEVICE_DAYS:String(d),PIN_HOURS:String(h),PIN_MAX:String(m)});
  audit_(u.email,'ตั้งค่า', before+' → '+JSON.stringify({DEVICE_DAYS:d,PIN_HOURS:h,PIN_MAX:m}));
  return {ok:true,data:boot_(u,fy)};
}
function forceLogoutAll(token){
  const u = auth_(token,['admin']);
  return lock_(()=>{ const sh=sh_('Devices'); if (sh.getLastRow()>1) sh.deleteRows(2, sh.getLastRow()-1); audit_(u.email,'บังคับออกจากระบบทุกเครื่อง',''); return {ok:true}; });
}

/* ======================= รับไฟล์ผ่าน Google Drive ======================= */
const XL_MIME = ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel','application/vnd.google-apps.spreadsheet'];
const MAX_PER_RUN = 15;
function folder_(key){ const id = PropertiesService.getScriptProperties().getProperty(key); if (!id) return null; try { return DriveApp.getFolderById(id); } catch(e){ return null; } }
function setupDrive_(){
  if (typeof Drive === 'undefined') err_('ยังไม่ได้เปิด Drive API — ใน Apps Script กด Services (+) › เลือก Drive API › Add แล้วรัน setup ใหม่');
  const p = PropertiesService.getScriptProperties();
  let inbox = folder_('FOLDER_ID'), done = folder_('DONE_ID');
  if (!inbox) { inbox = DriveApp.createFolder('FundTrack รับไฟล์ REP-STM รพ.ร้องกวาง'); p.setProperty('FOLDER_ID', inbox.getId());
    inbox.setDescription('งานประกันวางไฟล์ REP (e-Claim) และ STM ของ สปสช. ไว้ที่นี่ — กด “ประมวลผลไฟล์ใน Drive” ที่หน้าเว็บ แล้วระบบย้ายไฟล์ไปโฟลเดอร์ ประมวลผลแล้ว'); }
  if (!done) { done = inbox.createFolder('ประมวลผลแล้ว'); p.setProperty('DONE_ID', done.getId()); }
  return inbox;
}
function shareFolder_(email, on){
  const f = folder_('FOLDER_ID'); if (!f || !email) return;
  try { if (on) f.addEditor(email); else f.removeEditor(email); } catch(e) {}
}
function inboxFiles_(){
  const f = folder_('FOLDER_ID'); if (!f) return [];
  const out = [], it = f.getFiles();
  while (it.hasNext()) { const x = it.next(); if (XL_MIME.indexOf(x.getMimeType())>=0 && !x.isTrashed() && !/^_tmp_/.test(x.getName())) out.push(x); }
  return out.sort((a,b)=>a.getLastUpdated()-b.getLastUpdated());
}
function driveInfo_(){
  const f = folder_('FOLDER_ID'); if (!f) return {ready:false};
  let last = null; try { last = JSON.parse(PropertiesService.getScriptProperties().getProperty('DRIVE_LAST')||'null'); } catch(e){}
  return {ready:true, url:f.getUrl(), files: inboxFiles_().map(x=>({name:x.getName(), updated:Utilities.formatDate(x.getLastUpdated(),TZ,'yyyy-MM-dd HH:mm')})), last:last};
}
/** อ่านค่าทุกชีต — Excel แปลงเป็น Google Sheet ชั่วคราวแล้วทิ้ง · Google Sheet อ่านตรง · วันที่ → yyyy-MM-dd */
function readBook_(file){
  const isG = file.getMimeType()==='application/vnd.google-apps.spreadsheet';
  let tmpId = null;
  try {
    let ss;
    if (isG) ss = SpreadsheetApp.openById(file.getId());
    else { const done = folder_('DONE_ID'); const meta = {name:'_tmp_'+file.getName(), mimeType:MimeType.GOOGLE_SHEETS}; if (done) meta.parents = [done.getId()];
      tmpId = Drive.Files.copy(meta, file.getId()).id; ss = SpreadsheetApp.openById(tmpId); }
    const tz = ss.getSpreadsheetTimeZone(), wb = {SheetNames:[], Sheets:{}};
    ss.getSheets().forEach(sh => { const n = sh.getName(), r = sh.getLastRow(), c = sh.getLastColumn();
      wb.SheetNames.push(n);
      wb.Sheets[n] = {__rows: r && c ? sh.getRange(1,1,r,c).getValues().map(row=>row.map(v=>v instanceof Date ? Utilities.formatDate(v,tz,'yyyy-MM-dd') : v)) : []}; });
    return wb;
  } finally { if (tmpId) try { DriveApp.getFileById(tmpId).setTrashed(true); } catch(e){} }
}
function processDriveNow(token, fy){
  const u = auth_(token,['admin','insurance']);
  const rep = lock_(()=>processDrive_(u.email));
  return {ok:true, report:rep, data:boot_(u,fy)};
}
function processDrive_(by){
  const files = inboxFiles_(), done = folder_('DONE_ID'), rep = {ts:nowTxt_(), by:by, processed:[], errors:[], left:0};
  files.slice(0, MAX_PER_RUN).forEach(f=>{
    const name = f.getName();
    try {
      const wb = readBook_(f);
      let p = FT.parse(wb, name);
      if (!p.kind || (p.kind==='REP' && !p.items.length)) { const m = FT.mapFind(wb, maps_()); if (m) p = FT.parseMapped(wb, name, m); }
      if (!p.kind) { rep.errors.push({file:name, error:((p.issues[0]||{}).t||'ไม่รู้จักรูปแบบไฟล์')+' — อัปโหลดไฟล์นี้ที่หน้าเว็บแล้วเลือกคอลัมน์ 1 ครั้ง ไฟล์รูปแบบเดียวกันใน Drive จะอ่านได้เอง'}); return; }
      const bad = (p.issues||[]).filter(x=>x.lv==='er'); if (bad.length) { rep.errors.push({file:name, error:bad.map(x=>x.t).join(' · ')}); return; }
      const cp = clean_(p), L = lossOf_(cp);
      if (L) { rep.errors.push({file:name, error:'ยังไม่นำเข้า — '+lossTxt_(L)+' ถ้าต้องการแทนที่ ให้อัปโหลดไฟล์นี้ที่หน้าเว็บแล้วกดยืนยัน'}); return; }
      const r = importCore_(by, 'Google Drive', cp);
      rep.processed.push({file:name, kind:r.kind, fund:r.fund, n:r.n, replaced:r.replaced, paid:r.paid});
      if (done) { f.moveTo(done); f.setName(Utilities.formatDate(new Date(),TZ,'yyyyMMdd-HHmm')+'_'+name); }
    } catch(e) { rep.errors.push({file:name, error:String(e && e.message || e)}); }
  });
  rep.left = Math.max(0, files.length - MAX_PER_RUN);
  saveLast_(rep);
  audit_(by,'ประมวลผลไฟล์ใน Drive','สำเร็จ '+rep.processed.length+' · ไม่สำเร็จ '+rep.errors.length+(rep.left?' · เหลือ '+rep.left:''));
  return rep;
}
function saveLast_(rep){ try { PropertiesService.getScriptProperties().setProperty('DRIVE_LAST', JSON.stringify(rep).slice(0,8000)); } catch(e){} }

/* ===== OTP Monitor — บันทึกการส่ง OTP ลงชีต "OTP Monitor" (ชีตเปิดได้เฉพาะเจ้าของ) =====
 * ใช้ otpSendEmail_(...) แทน MailApp.sendEmail(...) เฉพาะจุดที่ส่งรหัส OTP (อาร์กิวเมนต์เหมือนกันทุกอย่าง)
 * ถ้าบันทึก log ไม่สำเร็จ OTP ยังส่งตามปกติ · หลังวางโค้ดครั้งแรก ให้รัน otpMonitorTest 1 ครั้งเพื่อกดอนุญาตสิทธิ์ */
const OTP_MON = { sheetId: '1gNdu-DP1LwM6Kui4dQOPzCvQBOvHOSagKPGkVmsxLZw', app: 'FundTrack (ติดตามรับเงินกองทุน)' };
function otpSendEmail_(a, b, c, d) {
  const to = (a && typeof a === 'object') ? a.to : a;
  try {
    if (d !== undefined) sendMail_(a, b, c, d);
    else if (b !== undefined) sendMail_(a, b, c);
    else sendMail_(a);
  } catch (e) { otpLog_(to, false); throw e; }
  otpLog_(to, true);
}
function otpLog_(to, ok) {
  try {
    const s = String(to || ''), i = s.indexOf('@');
    const masked = i < 1 ? '***' : s.slice(0, 1) + '***' + s.slice(i);
    let remaining = '', sender = '';
    try { remaining = MailApp.getRemainingDailyQuota(); } catch (e) {}
    try { sender = Session.getEffectiveUser().getEmail(); } catch (e) {}
    SpreadsheetApp.openById(OTP_MON.sheetId).getSheetByName('Log')
      .appendRow([new Date(), OTP_MON.app, sender, masked, ok ? 'OK' : 'FAIL', remaining]);
  } catch (e) { console.warn('OTP Monitor: บันทึก log ไม่สำเร็จ ' + e); }
}
/** รันจาก editor 1 ครั้ง: ขอสิทธิ์และตรวจว่าเข้าชีต OTP Monitor ได้ (ไม่เขียนข้อมูล) */
function otpMonitorTest() {
  const name = SpreadsheetApp.openById(OTP_MON.sheetId).getName();
  Logger.log('เข้าชีต ' + name + ' ได้ · บัญชี ' + Session.getEffectiveUser().getEmail() + ' · โควตาเหลือ ' + MailApp.getRemainingDailyQuota());
}

/* ===== ส่งเมลในชื่อ noreply@pscloudlab.com (18 ธ.ค. 2569) =====
 * ใช้ sendMail_(...) แทน MailApp.sendEmail(...) (อาร์กิวเมนต์เหมือนกันทุกแบบ)
 * ส่งผ่าน GmailApp ในชื่อ noreply ถ้าบัญชีที่รันสคริปต์ตั้ง "Send mail as" ไว้แล้ว ไม่งั้นส่งจากบัญชีเดิมตามปกติ */
const MAIL_FROM = 'noreply@pscloudlab.com';
const MAIL_FROM_NAME = 'รพ.ร้องกวาง (ไม่ต้องตอบกลับ)';
function sendMail_(a, b, c, d) {
  let to, subject, body, opt = {};
  if (a && typeof a === 'object') {
    to = a.to; subject = a.subject || ''; body = a.body || '';
    ['cc', 'bcc', 'htmlBody', 'attachments', 'inlineImages', 'replyTo'].forEach(k => { if (a[k] !== undefined) opt[k] = a[k]; });
    if (!body && a.htmlBody) body = String(a.htmlBody).replace(/<br\s*\/?>|<\/(p|div|li|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
  } else {
    to = a; subject = b || ''; body = c || '';
    Object.keys(d || {}).forEach(k => { opt[k] = d[k]; });
  }
  delete opt.noReply; delete opt.from;
  opt.name = MAIL_FROM_NAME;
  let aliases = [];
  try { aliases = GmailApp.getAliases(); } catch (e) { console.warn('อ่าน alias ไม่ได้ ' + e); }
  if (aliases.indexOf(MAIL_FROM) >= 0) opt.from = MAIL_FROM;
  else console.warn('บัญชีนี้ยังไม่มี Send mail as ' + MAIL_FROM + ' — ส่งจากบัญชีเดิม');
  GmailApp.sendEmail(to, subject, body, opt);
}
/** รันจาก editor 1 ครั้งหลังวางโค้ด: กดอนุญาตสิทธิ์ Gmail แล้วส่งเมลทดสอบถึงเจ้าของสคริปต์ */
function noreplyTest() {
  const me = Session.getEffectiveUser().getEmail();
  const ok = GmailApp.getAliases().indexOf(MAIL_FROM) >= 0;
  sendMail_(me, 'ทดสอบเมล noreply · FundTrack', 'ถ้าเมลนี้แสดงผู้ส่งเป็น ' + MAIL_FROM + ' แปลว่า FundTrack ส่งเมลในชื่อใหม่ได้แล้ว');
  Logger.log((ok ? 'ส่งในชื่อ ' + MAIL_FROM : 'ยังไม่มี Send mail as ' + MAIL_FROM + ' ส่งจากบัญชีเดิม') + ' ถึง ' + me);
}
