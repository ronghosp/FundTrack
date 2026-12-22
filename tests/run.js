// ทดสอบ FundTrack ด้วยข้อมูลจำลอง: node tests/run.js
const fs=require('fs'), vm=require('vm'), path=require('path');
const G=require('./gas'), M=require('./mock');
const root=path.join(__dirname,'..');
const ctx=vm.createContext(Object.assign({}, G.g));
vm.runInContext(fs.readFileSync(path.join(root,'gas/Parse.gs'),'utf8'),ctx,{filename:'Parse.gs'});
vm.runInContext(fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8')+'\n;this.__api={setup,requestOtp,verifyOtp,setPin,unlock,whoami,loadAll,importFile,saveMap,processDriveNow,deleteFile,saveFund,savePlan,saveUnits,addManual,updateManual,deleteManual,addUser,updateUser,deleteUser,resetPin,saveSettings,getCash,getAudit,logout,doPost,rows_,FT};',ctx,{filename:'Code.gs'});
const A=ctx.__api, FT=A.FT;
if(fs.readFileSync(path.join(root,'gas/Parse.gs'),'utf8').split('\n').slice(1).join('\n')!==fs.readFileSync(path.join(root,'parse.js'),'utf8')){console.log('✗ gas/Parse.gs ไม่ตรงกับ parse.js');process.exit(1);}
let pass=0, fail=0;
function ok(c,m){ if(c){pass++;} else {fail++; console.log('  ✗',m);} }
function throws(fn,re,m){ try{fn(); ok(false,m+' (ไม่ error)');}catch(e){ ok(re.test(e.message), m+' → '+e.message); } }
const sec=t=>console.log('•',t);

sec('setup');
const msg=A.setup(); ok(/owner@gmail.com/.test(msg),'setup admin คนแรก');
ok(G.props().PIN_HOURS==='4' && G.props().DEVICE_DAYS==='30','ค่าเริ่มต้น PIN 4 ชม. / จำเครื่อง 30 วัน');
ok(A.rows_('Units').length===11,'หน่วยงาน 11 หน่วย');

sec('login: OTP → ตั้ง PIN → PIN');
function login(email,pin,remember=true){
  A.requestOtp(email); const m=G.mails[G.mails.length-1]; const code=m.subject.match(/(\d{6})$/)[1];
  const v=A.verifyOtp(email,code,remember); const w=v.needPin?A.setPin(v.token,pin):A.unlock(v.token,pin); return {token:v.token,w};
}
throws(()=>A.requestOtp('x@hotmail.com'),/gmail/,'ปฏิเสธอีเมลที่ไม่ใช่ gmail');
throws(()=>A.requestOtp('nobody@gmail.com'),/ยังไม่มีสิทธิ์/,'ปฏิเสธอีเมลที่ไม่ได้ลงทะเบียน');
A.requestOtp('owner@gmail.com'); throws(()=>A.requestOtp('owner@gmail.com'),/รอ 1 นาที/,'กันขอ OTP ถี่');
throws(()=>A.verifyOtp('owner@gmail.com','000000',true),/ไม่ถูกต้อง/,'OTP ผิด');
G.cache()['otpwait_owner@gmail.com']=undefined; delete G.cache()['otpwait_owner@gmail.com'];
const code=G.mails[G.mails.length-1].subject.match(/(\d{6})$/)[1];
const v=A.verifyOtp('owner@gmail.com',code,true); ok(v.needPin,'ครั้งแรกต้องตั้ง PIN');
throws(()=>A.setPin(v.token,'123456'),/ง่ายเกินไป/,'ปฏิเสธ PIN ง่าย');
let w=A.setPin(v.token,'258147'); ok(w.state==='ok','ตั้ง PIN แล้วเข้าได้');
const T=v.token;
const dev=A.rows_('Devices')[0]; ok(Math.abs(Number(dev.deviceUntil)-Date.now()-30*864e5)<6e4,'จำเครื่อง 30 วัน');
ok(Math.abs(Number(dev.sessionUntil)-Date.now()-4*36e5)<6e4,'PIN อยู่ได้ 4 ชั่วโมง');
ok(!JSON.stringify(A.rows_('Devices')).includes(T),'ไม่เก็บ token ตรง ๆ (เก็บ hash)');
ok(G.otpLog.length>=1 && /FundTrack/.test(G.otpLog[0][1]) && /\*\*\*/.test(G.otpLog[0][3]),'ส่ง log เข้า OTP Monitor (อีเมลปิดบัง)');
// หมดเวลา PIN
const d0=A.rows_('Devices')[0]; G.book.sheets.Devices.rows[d0._r-1][3]=Date.now()-1;
throws(()=>A.loadAll(T,'',0),/AUTH_PIN/,'หมด 4 ชม. ต้องใส่ PIN');
throws(()=>A.unlock(T,'111222'),/ไม่ถูกต้อง/,'PIN ผิด');
w=A.unlock(T,'258147'); ok(w.state==='ok','ใส่ PIN ถูกเข้าได้');

sec('ผู้ใช้งานประกัน');
A.addUser(T,'ins@gmail.com','งานประกัน','insurance',0);
const tIns=(function(){ delete G.cache()['otpwait_ins@gmail.com']; return login('ins@gmail.com','369258').token; })();
const dIns=A.loadAll(tIns,'',0); ok(!!dIns.claims && !!dIns.stmRep && !dIns.users,'งานประกันเห็น dashboard แต่ไม่เห็นรายชื่อผู้ใช้');
throws(()=>A.savePlan(tIns,2569,'X',1,0),/ไม่มีสิทธิ์/,'งานประกันตั้งเป้าไม่ได้');
throws(()=>A.saveUnits(tIns,['A'],0),/ไม่มีสิทธิ์/,'งานประกันแก้หน่วยงานไม่ได้');
throws(()=>A.updateManual(tIns,'x',{},0),/ไม่มีสิทธิ์/,'งานประกันแก้รายการบันทึกเองไม่ได้');
throws(()=>A.saveSettings(tIns,{DEVICE_DAYS:30,PIN_HOURS:4,PIN_MAX:5},0),/ไม่มีสิทธิ์/,'งานประกันตั้งค่าไม่ได้');
throws(()=>A.getAudit(tIns),/ไม่มีสิทธิ์/,'งานประกันดู log ไม่ได้');
throws(()=>A.saveFund(tIns,{code:'X'},0),/ไม่มีสิทธิ์/,'งานประกันแก้กองทุนไม่ได้');
throws(()=>A.deleteFile(tIns,'x',0),/ไม่มีสิทธิ์/,'งานประกันลบไฟล์ไม่ได้');
const inbox=G.folders[G.props().FOLDER_ID]; ok(inbox.editors.includes('ins@gmail.com'),'แชร์โฟลเดอร์รับไฟล์ให้งานประกัน');

sec('ตัวอ่าน REP');
const rep1=M.rep({fund:'NAP',rows:[
  {tran:'T001',claim:140,paid:140,status:'ชดเชย',svc:'21/04/2569'},
  {tran:'T002',claim:140,notpaid:140,status:'ไม่ชดเชย',note:'NA001 ไม่มีสิทธิ UC',svc:'23/04/2569',right:'WEL'},
  {tran:'T003',claim:500,paid:300,notpaid:200,status:'ชดเชย',svc:'02/05/2569'},
  {tran:'',seq:'2',item:'ค่ายา',claim:100,paid:100,svc:'02/05/2569'},
  {tran:'T004',claim:7,recall:7,status:'ไม่ชดเชย',stm:'เรียกคืนจากงวด X',svc:'05/10/2568'}]});
const p1=FT.parse(rep1,'REP_individual_NAP_20260604.xlsx');
ok(p1.kind==='REP' && p1.fund==='NAP','รู้จักไฟล์ REP และกองทุนจากชื่อไฟล์');
ok(p1.items.length===5 && p1.sum.cases===4,'อ่านได้ 5 แถว 4 ราย');
ok(p1.items[3].tran==='T003' && p1.items[3].seq==='2','แถวต่อเนื่องใช้ Trans ID เดิม');
ok(p1.items[1].code==='NA001' && /ไม่มีสิทธิ/.test(p1.items[1].reason),'แยกรหัสสาเหตุไม่ชดเชย');
ok(p1.items[4].code==='RECALL','เรียกคืนเงิน');
ok(p1.items[0].svc==='2026-04-21' && p1.items[4].svc==='2025-10-05','แปลงวันที่ พ.ศ. → ค.ศ.');
const leak=s=>/HN99999|1234567890123|ทดสอบ ปลอม|HN88888|9876543210987|ปลอม ทดสอบ/.test(JSON.stringify(s));
ok(!leak(p1),'ผลอ่าน REP ไม่มี HN/PID/ชื่อ');
const p1b=FT.parse(M.rep({fund:'CKD',subHeader:false,withName:false,rows:[{tran:'Z1',claim:50,paid:50,status:'ชดเชย'}]}),'REP_individual_CKD_x.xlsx');
ok(p1b.kind==='REP' && p1b.items[0].claim===50 && p1b.items[0].paid===50,'REP แบบตัดหัวรอง (อ่านตามตำแหน่ง)');

sec('ตัวอ่าน STM');
const stm1=M.stm({reps:[{rep:'REPTEST01',cases:2,claim:640,recv:400},{rep:'R9',type:'ข้อมูลอุทธรณ์',cases:1,claim:100,recv:80}],
  items:[{rep:'REPTEST01',tran:'T001',claim:140,paid:140},{rep:'REPTEST01',tran:'T003',claim:500,paid:260}], appeal:[{rep:'R9',tran:'T900',claim:100,paid:80}]});
const p2=FT.parse(stm1,'STM_11166_OPUCS256906_01.xlsx');
ok(p2.kind==='STM' && p2.docNo==='11166_OPUCS256906_01' && p2.period==='2026-06' && p2.fund==='UCS-OP','อ่านเลขที่เอกสาร/งวด/กองทุน');
ok(p2.reps.length===2 && p2.sum.recv===480,'สรุปราย REP '+JSON.stringify(p2.sum));
ok(p2.items.length===3 && p2.items.filter(i=>i.kind==='อุทธรณ์').length===1,'รายละเอียด ปกติ+อุทธรณ์');
ok(!p2.issues.length,'ยอดรายงานพึงรับตรง '+JSON.stringify(p2.issues));
ok(!leak(p2),'ผลอ่าน STM ไม่มี HN/PID/ชื่อ');
ok(p2.sum.recvAppeal===80,'แยกยอดอุทธรณ์ '+p2.sum.recvAppeal);
const stm2=JSON.parse(JSON.stringify(stm1)); const sumRows2=stm2.Sheets[' รายงานสรุป OP'].__rows;
stm2.SheetNames.push(' รายงานสรุป อุทธรณ์ OP'); stm2.Sheets[' รายงานสรุป อุทธรณ์ OP']={__rows:sumRows2.filter(r=>!/^R9$|^REPTEST01$/.test(String(r[2]||''))).concat(sumRows2.filter(r=>r[2]==='R9'))};
const p2b=FT.parse(stm2,'STM_11166_OPUCS256906_01.xlsx');
ok(p2b.reps.length===2 && p2b.sum.recv===480 && p2b.sum.recvAppeal===80 && p2b.issues.some(x=>/ซ้ำ/.test(x.t)),'ชีตสรุปอุทธรณ์ที่ซ้ำ ไม่นับซ้ำ '+JSON.stringify([p2b.sum,p2b.issues]));
const stm3=JSON.parse(JSON.stringify(stm1)); stm3.Sheets[' รายงานสรุป OP'].__rows=stm3.Sheets[' รายงานสรุป OP'].__rows.filter(r=>r[2]!=='R9');
stm3.SheetNames.push(' รายงานสรุป อุทธรณ์ OP'); stm3.Sheets[' รายงานสรุป อุทธรณ์ OP']={__rows:stm1.Sheets[' รายงานสรุป OP'].__rows.filter(r=>r[2]!=='REPTEST01')};
const p2c=FT.parse(stm3,'STM_11166_OPUCS256906_01.xlsx');
ok(p2c.reps.length===2 && p2c.sum.recv===480 && p2c.sum.recvAppeal===80,'ชีตสรุปอุทธรณ์แยก นับครั้งเดียว '+JSON.stringify(p2c.sum));
// รายงานพึงรับมีตารางปกติ+อุทธรณ์ และมีชีตพึงรับ/สรุปของกลุ่มผู้พิการแยกอีกชุด (ข้อมูลสมมติ)
const stm4=JSON.parse(JSON.stringify(stm1)); const ph=['ประเภท','จำนวน REP ที่ส่ง','จำนวนราย (ผ่าน A)','ผลรวม ADJRW','จ่ายชดเชย'];
stm4.Sheets[' รายงานพึงรับ '].__rows=[['เลขที่เอกสาร 11166_OPUCS256906_01'],['ข้อมูลปกติ'],ph,['ผู้ป่วยนอก',1,2,0,400],['','','','','รวม',400],['ข้อมูลอุทธรณ์'],ph,['ผู้ป่วยนอก',1,1,0,80],['','','','','รวม',80]];
stm4.SheetNames.push(' รายงานพึงรับ (ผู้พิการ D1) ',' รายงานสรุป (ผู้พิการ D1) OP');
stm4.Sheets[' รายงานพึงรับ (ผู้พิการ D1) ']={__rows:[['ข้อมูลปกติ (ผู้พิการ D1)'],ph,['ผู้ป่วยนอก',1,1,0,50],['','','','รวม',50],['ข้อมูลอุทธรณ์ (ผู้พิการ D1)'],ph,['','','','รวม',0]]};
stm4.Sheets[' รายงานสรุป (ผู้พิการ D1) OP']={__rows:stm1.Sheets[' รายงานสรุป OP'].__rows.map(r=>r[2]==='REPTEST01'?r.map((v,j)=>j===4?1:j===5?60:j===23?50:v):r).filter(r=>r[2]!=='R9')};
const p2d=FT.parse(stm4,'STM_11166_OPUCS256906_01.xlsx');
ok(p2d.total===530 && p2d.sum.recv===530 && p2d.sum.recvAppeal===80 && !p2d.issues.some(x=>x.lv==='wn'),'รวมยอดพึงรับทุกตาราง ทุกชีต '+JSON.stringify([p2d.total,p2d.sum,p2d.issues]));
ok(FT.parse({SheetNames:['a'],Sheets:{a:{__rows:[['x']]}}},'a.xlsx').kind==='','ไฟล์อื่นไม่รับ');
const pz=FT.parse(M.rep({fund:'ESRD',rows:[{tran:'Z1',claim:180,paid:0,notpaid:0,status:'ไม่ชดเชย',note:'CK035##'}]}),'REP_individual_ESRD_1.xlsx');
ok(pz.items[0].notpaid===180 && pz.items[0].code==='CK035' && pz.items[0].reason==='' && pz.sum.notpaid===180,'สถานะไม่ชดเชยแต่ช่องไม่ชดเชยเป็น 0 → นับไม่ชดเชย '+JSON.stringify(pz.items[0]));

const blankId=w=>{w.Sheets.REP_individual.__rows.forEach((r,i)=>{if(i>8){r[3]='';r[4]='';r[5]='';r[6]='';}});return w;};
const pk=FT.parse(blankId(M.rep({fund:'KTP',rows:[{rep:'DKTP69010100001',tran:'K1',claim:'50.0',paid:'50.0',status:'ชดเชย'},{rep:'DKTP69010100001',tran:'K2',claim:50,paid:0,status:'ไม่ชดเชย',note:'ERR006## '}]})),'test2.xlsx');
ok(pk.fund==='KTP' && pk.items.length===2 && pk.sum.claim===100 && pk.sum.paid===50 && pk.sum.notpaid===50 && pk.items[1].code==='ERR006','HN/เลขบัตร/ชื่อว่าง + ตัวเลข 50.0 + กองทุนจาก REP No. '+JSON.stringify([pk.fund,pk.sum]));
ok(!JSON.stringify(pk).includes('1234567890123') && !JSON.stringify(pk).includes('HN99999'),'ไม่มีข้อมูลระบุตัวในผลอ่าน');
ok(FT.parse(M.rep({fund:'DOW',rows:[{tran:'W1',claim:100,paid:100,status:'ชดเชย'}]}),'REP_DOW.xlsx').fund==='DOW','กองทุนจากชื่อไฟล์ REP_DOW.xlsx');
ok(FT.parse(M.rep({rows:[{rep:'690900001',tran:'W1',claim:100,paid:100,status:'ชดเชย'}]}),'x.xlsx').fund==='ECLAIM','REP No. ที่ไม่มีรหัสโครงการ → ECLAIM');

sec('ตัวอ่าน รายงานสรุปการขอเบิกชดเชย (อปท. ฟอกเลือด)');
const pay1=M.pay({rows:[{paid:2712,svc:'16/09/2026'},{paid:2356,svc:'18/09/2026'},{paid:2000,svc:'21/10/2026'}]});
const p3=FT.parse(pay1,'LGO-HD70-M01.xlsx');
ok(p3.kind==='STM' && p3.docNo==='LGO-HD70-M01' && p3.fund==='LGO-HD' && p3.right==='LGO' && p3.opip==='OP' && p3.period==='2026-10','อ่านงวด/กองทุน '+JSON.stringify([p3.kind,p3.docNo,p3.fund,p3.period]));
ok(p3.reps.length===1 && p3.sum.recv===7068 && p3.sum.cases===3 && p3.items.length===3,'ยอดจ่ายรวม '+JSON.stringify(p3.sum));
ok(!leak(p3),'ผลอ่านไม่มี HN/PID/ชื่อ');
const odd1=M.odd([{svc:'05/11/2569',claim:1000,paid:900},{svc:'12/11/2569',claim:500,paid:500}]);
ok(FT.parse(odd1,'odd.xlsx').kind==='','ไฟล์รูปแบบอื่น อ่านอัตโนมัติไม่ได้');
const g1=FT.mapGuess(odd1);
ok(g1.head===2 && g1.cols.svc===4 && g1.cols.amt===7 && g1.cols.claim===6 && g1.cols.per===5 && g1.cols.tran===-1 && g1.kind==='STM','เดาแถวหัวและคอลัมน์ '+JSON.stringify(g1));
ok(!FT.mapCols(odd1,g1.sheet,g1.head).some(c=>/HN|ชื่อ|เลขบัตร/.test(c.name)),'ไม่ให้เลือกคอลัมน์ HN/ชื่อ/เลขบัตร');
g1.fund='test-fund'; let pm=FT.parseMapped(odd1,'odd.xlsx',g1);
ok(pm.issues.some(x=>x.lv==='er')===false && pm.fund==='TEST-FUND' && pm.sum.recv===1400 && pm.sum.claim===1500 && pm.period==='2026-11' && pm.mapped,'อ่านตามคอลัมน์ที่เลือก '+JSON.stringify([pm.sum,pm.period,pm.issues]));
ok(!leak(pm),'ผลอ่านแบบเลือกคอลัมน์ไม่มี HN/PID/ชื่อ');
const g2=JSON.parse(JSON.stringify(g1)); g2.cols.amt=1; ok(FT.parseMapped(odd1,'odd.xlsx',g2).issues.some(x=>/จำนวนเงิน/.test(x.t)),'เลือกคอลัมน์ HN มาเป็นจำนวนเงินไม่ได้');
const g3=JSON.parse(JSON.stringify(g1)); g3.fund=''; ok(FT.parseMapped(odd1,'odd.xlsx',g3).issues.some(x=>/รหัสกองทุน/.test(x.t)),'ต้องมีรหัสกองทุน');
ok(JSON.stringify(FT.payInfo('LGO-HD70-M04'))==='{"right":"LGO","fund":"LGO-HD","period":"2027-01"}' && FT.payInfo('LGO-HD69-M12').period==='2026-09','แปลงงวด M01–M12 เป็นเดือน');

sec('นำเข้าผ่านหน้าเว็บ + dashboard');
let r=A.importFile(T,JSON.parse(JSON.stringify(p1)),2569);
ok(r.result.n===5 && A.rows_('Claims').length===5,'บันทึก REP');
ok(!leak(G.book.sheets.Claims.rows),'ชีต Claims ไม่มี HN/PID/ชื่อ');
ok(A.rows_('Funds').some(f=>f.code==='NAP' && /ทดสอบ/.test(f.name)),'เพิ่มกองทุนใหม่อัตโนมัติ');
r=A.importFile(T,JSON.parse(JSON.stringify(p1)),2569);
ok(A.rows_('Claims').length===5 && r.result.replaced===5,'นำเข้าซ้ำ = แทนที่ ไม่ซ้ำซ้อน');
r=A.importFile(T,JSON.parse(JSON.stringify(p2)),2569);
ok(A.rows_('StmRep').length===2 && A.rows_('StmItems').length===3,'บันทึก STM');
ok(!leak(G.book.sheets.StmItems.rows),'ชีต StmItems ไม่มี HN/PID/ชื่อ');
const D=r.data; ok(D.fy===2569 && D.claims.rows.length===5,'dashboard ปีงบ 2569 มีครบ 5 แถว (ต.ค. 68 นับเป็นปีงบ 2569) '+D.claims.rows.length);
const ci=D.claims.cols.indexOf('stmPaid'), ti=D.claims.cols.indexOf('tran');
ok(D.claims.rows.find(x=>x[ti]==='T001')[ci]===140 && D.claims.rows.find(x=>x[ti]==='T002')[ci]===null,'กระทบยอดราย Trans ID');
ok(D.stmOnly.length===1 && D.stmOnly[0].tran==='T900','STM ที่ไม่มี REP');
r=A.importFile(T,JSON.parse(JSON.stringify(p3)),2570);
ok(r.result.kind==='STM' && r.data.stmRep.some(x=>x.fund==='LGO-HD' && x.recv===7068) && A.rows_('Funds').some(f=>f.code==='LGO-HD'),'บันทึกรายงาน อปท. เป็นยอดรับจริง ปีงบ 2570');
ok(!leak(G.book.sheets.StmRep.rows) && !leak(G.book.sheets.StmItems.rows),'ชีตไม่มี HN/PID/ชื่อ');
r=A.importFile(T,JSON.parse(JSON.stringify(pm)),2570);
ok(r.result.kind==='STM' && A.rows_('StmRep').some(x=>x.fund==='TEST-FUND' && Number(x.recv)===1400),'บันทึกไฟล์ที่เลือกคอลัมน์เอง');
throws(()=>A.saveMap(T,'x',{fund:'',cols:{amt:1}}),/รหัสกองทุน/,'saveMap ต้องมีกองทุน');
const sm=A.saveMap(T,FT.mapSig(odd1,g1),g1); ok(sm.ok && Object.keys(sm.maps).length===1 && A.loadAll(T,2570).maps,'บันทึกการจับคู่ไว้ที่เซิร์ฟเวอร์');
throws(()=>A.importFile(T,{kind:'REP',items:[]},0),/ไม่มีรายการ/,'ปฏิเสธ REP ว่าง');
throws(()=>A.importFile(T,{kind:'XXX'},0),/ไม่ใช่ REP/,'ปฏิเสธชนิดอื่น');
const inj=JSON.parse(JSON.stringify(p1)); inj.items=[Object.assign({},inj.items[0],{tran:'T777',item:'=HYPERLINK("http://x")'})];
A.importFile(T,inj,0); ok(G.quoted.includes('=HYPERLINK("http://x")'),'ข้อความขึ้นต้น = ถูกบันทึกเป็นข้อความ ไม่ใช่สูตร');

sec('Drive');
G.mkFile(inbox,'REP_individual_TLM_1.xlsx',M.rep({fund:'TLM',rows:[{tran:'D1',claim:200,paid:200,status:'ชดเชย'}]}));
G.mkFile(inbox,'STM_11166_IPUCS256906_02',M.stm({doc:'11166_IPUCS256906_02',reps:[{rep:'R5',cases:1,claim:1000,recv:700}],items:[{rep:'R5',tran:'D1',claim:1000,paid:700}]}),'application/vnd.google-apps.spreadsheet');
G.mkFile(inbox,'อื่น ๆ.xlsx',{SheetNames:['a'],Sheets:{a:{__rows:[['hello']]}}});
G.mkFile(inbox,'โอนรอบใหม่.xlsx',M.odd([{svc:'01/12/2569',claim:300,paid:250}]));
r=A.processDriveNow(tIns,0);
ok(r.report.processed.length===3 && r.report.errors.length===1,'Drive: สำเร็จ 3 (รวมไฟล์ที่จำการจับคู่ไว้) ไม่รู้จัก 1 '+JSON.stringify(r.report));
ok(/เลือกคอลัมน์/.test(r.report.errors[0].error),'Drive แนะนำให้เลือกคอลัมน์ที่หน้าเว็บ');
ok(A.rows_('StmRep').some(x=>x.fund==='TEST-FUND' && Number(x.recv)===250) && A.rows_('StmRep').some(x=>x.fund==='TEST-FUND' && Number(x.recv)===1400),'Drive อ่านไฟล์รูปแบบเดิมด้วยการจับคู่ที่บันทึกไว้ (ไม่ทับเดือนอื่น)');
ok(inbox.files.length===1 && inbox.sub[0].files.filter(f=>!/^_tmp_/.test(f.name)).length===3,'ย้ายไฟล์ที่ประมวลผลแล้ว ไฟล์ที่ไม่รู้จักยังอยู่');
ok(inbox.sub[0].files.filter(f=>/^_tmp_/.test(f.name)).every(f=>f.trashed),'ลบไฟล์ชั่วคราว');

sec('รายงานการโอนเงิน SMT');
const smt1=M.smt({rows:[
  {seq:1,date:'18 ธ.ค. 2569',batch:'0533',doc:'6906_OP_01',amt:300,net:300,bank:380},
  {seq:'',doc:'6906_OP_01_อุทธรณ์',amt:80,net:80},
  {seq:2,date:'15 ธ.ค. 2569',batch:'0474',doc:'DKTP7099100001',amt:500,hold:500,net:0,bank:0},
  {seq:3,date:'08 ต.ค. 2569',batch:'0002',doc:'6909_IP_04',amt:1000,deduct:100,net:900,wait:50,bank:900}]});
const ps=FT.parse(smt1,'nhso_1.xlsx');
ok(ps.kind==='SMT' && ps.hcode==='11166' && ps.from==='2026-10-01' && ps.to==='2026-12-20','อ่านหัวรายงาน SMT '+JSON.stringify([ps.kind,ps.hcode,ps.from,ps.to]));
ok(ps.items.length===4 && ps.sum.batches===3 && ps.sum.net===1280 && ps.sum.hold===500 && ps.sum.deduct===100 && ps.sum.wait===50 && !ps.issues.length,'อ่านรายการ SMT + ยอดรวมตรง '+JSON.stringify(ps.sum)+JSON.stringify(ps.issues));
ok(ps.items[1].date==='2026-12-18' && ps.items[1].batch==='0533' && ps.items[1].key==='6906_OP_01','แถวต่อของ batch ใช้วันที่/batch ของแถวบน และตัดคำว่า อุทธรณ์ ในคีย์');
ok(FT.stmToSmt('11166_OPUCS256906_01')==='6906_OP_01' && FT.stmToSmt('11166_IPUCS256911_6')==='6911_IP_06' && FT.stmToSmt('11166_OPSSS256906_01')==='','แปลงเลข STM (UC) เป็นเลขงวด SMT');
ok(FT.toDate('5 พ.ย. 2569')==='2026-11-05' && FT.toDate('5 พฤศจิกายน 2569')==='2026-11-05','อ่านวันที่แบบ 5 พ.ย. 2569');
const smtBad=M.smt({rows:[{seq:1,date:'18 ธ.ค. 2569',batch:'1',doc:'X',amt:10,net:10,bank:10}]}); smtBad.Sheets['Report Data'].__rows.slice(-1)[0][12]=999;
ok(FT.parse(smtBad,'x.xlsx').issues.some(x=>/ยอดรวม net/.test(x.t)),'เตือนเมื่อยอดรวมในไฟล์ไม่ตรง');
r=A.importFile(T,JSON.parse(JSON.stringify(ps)),2570);
ok(r.result.kind==='SMT' && A.rows_('Smt').length===4 && r.data.smt.rows.length===4 && r.data.fys.includes(2570),'บันทึก SMT');
ok(r.data.stmDocs.some(x=>x.docNo==='11166_OPUCS256906_01' && x.recv===480) && Array.isArray(r.data.repSum),'ส่งยอด STM ราย เลขที่เอกสาร ไว้เทียบ SMT '+JSON.stringify(r.data.stmDocs));
const ps2=FT.parse(M.smt({from:'01/12/2569',to:'20/12/2569',rows:[{seq:1,date:'18 ธ.ค. 2569',batch:'0533',doc:'6906_OP_01',amt:300,net:300,bank:300},{seq:2,date:'19 ธ.ค. 2569',batch:'0600',doc:'6911_IP_06',amt:700,net:700,bank:700}]}),'nhso_2.xlsx');
r=A.importFile(T,JSON.parse(JSON.stringify(ps2)),2570);
ok(r.needConfirm && r.needConfirm.lostN===2 && !r.result && A.rows_('Smt').length===4,'รายการเดิมจะหาย → ถามก่อน ยังไม่เขียน '+JSON.stringify(r.needConfirm));
r=A.importFile(T,JSON.parse(JSON.stringify(ps2)),2570,true);
ok(r.result.replaced===3 && A.rows_('Smt').length===3 && A.rows_('Smt').some(x=>x.date==='2026-10-08'),'นำเข้าช่วงวันที่ซ้อน = แทนที่เฉพาะช่วงนั้น (ต.ค. ยังอยู่) '+r.result.replaced);
throws(()=>A.importFile(T,{kind:'SMT',items:[]},0),/ไม่มีรายการ/,'ปฏิเสธ SMT ว่าง');
const fS=A.loadAll(T,'',2570).files.find(f=>f.kind==='SMT' && f.file==='nhso_2.xlsx');
A.deleteFile(T,fS.id,2570); ok(A.rows_('Smt').length===1,'ลบไฟล์ SMT ลบรายการของไฟล์นั้น');
ok(A.getAudit(T).some(x=>x.action==='นำเข้า SMT'),'log: นำเข้า SMT');

sec('1.6.2: กันนำเข้าไฟล์ผิด / ข้อมูลหาย / บันทึกซ้ำ');
{const cl=x=>JSON.parse(JSON.stringify(x)),sm=()=>JSON.stringify(A.rows_('Smt').map(x=>[x.date,x.doc,x.net]));
ok(A.getAudit(T).some(x=>x.action==='ยืนยันแทนที่ข้อมูลเดิม'),'log: ผู้ใช้ยืนยันแทนที่');
A.importFile(T,cl(ps),2570,true); const before=sm();
r=A.importFile(T,cl(ps),2570); ok(r.result && r.result.replaced===4 && sm()===before,'ไฟล์เดิมซ้ำ: ไม่ถาม ไม่บวกซ้ำ');
const more=cl(ps); more.items.push({seq:'9',date:'2026-12-19',batch:'0700',doc:'6911_IP_07',fund:'กองทุนทดสอบ',sub:'ย่อยทดสอบ',amt:70,hold:0,deduct:0,net:70,wait:0,bank:70}); more.items.forEach((x,i)=>x.seq=String(i+50));
r=A.importFile(T,more,2570); ok(r.result && A.rows_('Smt').length===5,'ไฟล์ช่วงเดิมที่มีรายการเพิ่ม (ลำดับเปลี่ยน): ไม่ถาม'); const b5=sm();
const oth=cl(ps); oth.hcode='10999'; throws(()=>A.importFile(T,oth,2570,true),/หน่วยบริการ 10999/,'ไฟล์ของ รพ.อื่น ไม่รับแม้กดยืนยัน');
const noh=cl(ps); noh.hcode=''; throws(()=>A.importFile(T,noh,2570),/ไม่มีรหัสหน่วยบริการ/,'ไม่มีรหัสหน่วยบริการ ไม่รับ'); ok(sm()===b5,'ข้อมูลเดิมไม่เปลี่ยน');
const one=cl(more); one.items=one.items.slice(0,1); one.items[0].fund='กองทุนเดียว'; r=A.importFile(tIns,one,2570); ok(r.needConfirm && r.needConfirm.lostN===5 && r.needConfirm.goneFunds.includes('กองทุนทดสอบ') && sm()===b5,'ไฟล์กรองกองทุนเดียว: ถามก่อน บอกกองทุนที่หาย');
// เขียนไม่สำเร็จกลางทาง (จำลองหมดเวลา ทุกจังหวะที่เขียน)
for(const [name,mk] of [['Smt',()=>A.importFile(T,cl(more),2570)],['Claims',()=>A.importFile(T,cl(p1),0)],['StmRep',()=>A.importFile(T,cl(p2),0,true)],['StmItems',()=>A.importFile(T,cl(p2),0,true)]]){
  const sh=G.book.sheets[name],o=sh.getRange,n0=JSON.stringify(A.rows_(name).map(x=>x[Object.keys(x)[2]])); let cleared=0;
  sh.getRange=function(...a){const g=o.apply(sh,a);const cc=g.clearContent.bind(g);g.clearContent=()=>{cleared++;return cc()};if(a[0]>=2)g.setValues=()=>{throw new Error('Exceeded maximum execution time')};return g;};
  throws(mk,/maximum execution/,name+' เขียนไม่สำเร็จ'); sh.getRange=o; ok(!cleared && JSON.stringify(A.rows_(name).map(x=>x[Object.keys(x)[2]]))===n0,name+': ข้อมูลเดิมอยู่ครบ');}
const s2=cl(p2); s2.reps=s2.reps.slice(0,1); s2.items=s2.items.slice(0,1); const nI=A.rows_('StmItems').length; r=A.importFile(T,s2,0); ok(r.needConfirm && r.needConfirm.kind==='STM' && A.rows_('StmItems').length===nI,'STM เลขเดิมแต่รายการน้อยลง: ถามก่อน');
r=A.importFile(T,cl(p2),0); ok(r.result && A.rows_('StmItems').length===nI,'STM เดิมซ้ำ: ไม่ถาม ไม่บวกซ้ำ');
// Drive: ถามไม่ได้ → ไม่นำเข้า ไฟล์ยังอยู่
const f1=M.smt({rows:[{seq:1,date:'18 ธ.ค. 2569',batch:'0533',doc:'6906_OP_01',amt:300,net:300,bank:300}]}); G.mkFile(inbox,'smt_part.xlsx',f1); r=A.processDriveNow(T,2570);
ok(r.report.errors.some(e=>/ข้อมูลเดิมจะหาย/.test(e.error)) && inbox.files.some(f=>f.name==='smt_part.xlsx') && sm()===b5,'Drive: ไฟล์ที่จะทำข้อมูลหาย ไม่นำเข้า ไฟล์ยังอยู่'); inbox.files=inbox.files.filter(f=>f.name!=='smt_part.xlsx');
// บันทึกเองซ้ำ
A.saveFund(T,{code:'DUP',name:'x',basis:'auto',active:true},0); const mm={month:'2026-11',code:'DUP',desc:'ทดสอบ',claim:0,recv:100,note:'',cid:'abc12345xyz'}, n1=A.rows_('Manual').length;
A.addManual(tIns,mm,2570); r=A.addManual(tIns,mm,2570); ok(r.duplicate && A.rows_('Manual').length===n1+1,'บันทึกเองส่งซ้ำ (รหัสเดิม) เก็บครั้งเดียว'); A.addManual(tIns,Object.assign({},mm,{cid:'other567890'}),2570); ok(A.rows_('Manual').length===n1+2,'รายการเหมือนกันที่ตั้งใจบันทึกใหม่ เก็บได้');
A.rows_('Manual').filter(x=>x.code==='DUP').reverse().forEach(x=>A.deleteManual(T,x.id,0)); A.deleteFile(T,A.loadAll(T,'',2570).files.find(f=>f.kind==='SMT').id,2570);
const lk=G.g.LockService.getScriptLock; G.g.LockService.getScriptLock=()=>({waitLock(){throw new Error('Lock timeout: another process was holding the lock')},releaseLock(){}}); throws(()=>A.saveUnits(T,['ก'],0),/มีคนกำลังบันทึก/,'ล็อกไม่ว่าง แจ้งเป็นภาษาไทย'); G.g.LockService.getScriptLock=lk;}

sec('admin แก้ไข + log');
A.saveFund(T,{code:'NAP',name:'HIV (NAP)',group:'UC',unit:'Lab',basis:'auto'},0);
ok(A.rows_('Funds').find(f=>f.code==='NAP').unit==='Lab','ผูกกองทุนกับหน่วยงาน');
A.savePlan(T,2569,'NAP',120000,0); ok(A.rows_('Plans').length===1,'ตั้งเป้ารายได้');
A.savePlan(T,2569,'NAP','',0); ok(A.rows_('Plans').length===0,'ลบเป้า');
A.savePlan(T,2569,'NAP',150000,0);
let d=A.addManual(tIns,{month:'2026-03',code:'NAP',desc:'ประกันสังคม OP เดือน มี.ค.',claim:1000,recv:900},2569);
const mid=A.rows_('Manual')[0].id; ok(d.data.manual.length===1,'งานประกันบันทึกรายรับเอง');
throws(()=>A.deleteManual(tIns,mid,0),/ไม่มีสิทธิ์/,'งานประกันลบรายการไม่ได้');
A.updateManual(T,mid,{month:'2026-03',code:'NAP',desc:'แก้',claim:1000,recv:950},0); ok(A.rows_('Manual')[0].recv===950,'admin แก้รายการ');
A.saveUnits(T,['ER','OPD','Lab'],0); ok(A.rows_('Units').length===3,'แก้รายชื่อหน่วยงาน');
throws(()=>A.saveSettings(T,{DEVICE_DAYS:30,PIN_HOURS:30,PIN_MAX:5},0),/ค่าไม่ถูกต้อง/,'ตรวจค่าตั้งค่า');
A.saveSettings(T,{DEVICE_DAYS:30,PIN_HOURS:4,PIN_MAX:5,FOLDER_ID:''},0);
const fid0=Object.keys(D.files||{}).length; const files=A.loadAll(T,'',2569).files; const f1=files.find(f=>f.kind==='REP'&&f.fund==='TLM');
A.deleteFile(T,f1.id,2569); ok(!A.rows_('Claims').some(c=>c.tran==='D1'),'ลบข้อมูลไฟล์');
throws(()=>A.updateUser(T,'owner@gmail.com','role','insurance',0),/อย่างน้อย 1 คน/,'ต้องมี admin เหลือ 1 คน');
A.updateUser(T,'ins@gmail.com','active',false,0); ok(!inbox.editors.includes('ins@gmail.com'),'ปิดสิทธิ์ = เอาออกจากโฟลเดอร์');
throws(()=>A.loadAll(tIns,'',0),/AUTH_OTP/,'ผู้ใช้ถูกปิดสิทธิ์เข้าไม่ได้');
const log=A.getAudit(T); const acts=new Set(log.map(x=>x.action));
['เข้าระบบด้วย OTP','ตั้ง PIN','PIN ผิด','เข้าใช้ด้วย PIN','นำเข้า REP','นำเข้า STM','ประมวลผลไฟล์ใน Drive','แก้กองทุน','ตั้งเป้ารายได้','บันทึกรายรับเอง','แก้รายรับที่บันทึกเอง','แก้รายชื่อหน่วยงาน','ตั้งค่า','ลบข้อมูลไฟล์','แก้ผู้ใช้','เพิ่มผู้ใช้']
  .forEach(a=>ok(acts.has(a),'log: '+a));

sec('กระแสเงิน (ชีตจำลอง อ่านอย่างเดียว)');
{const E=G.extBooks, d=(y,m,dd)=>new Date(Date.UTC(y,m-1,dd,5));
E.CASHX={Bal:[['date','acct','group','bal','month'],[d(2026,11,30),'A1','ใช้ได้จริง',1000000,'2026-11'],[d(2026,12,15),'A1','ใช้ได้จริง',1200000,'2026-12'],[d(2026,12,15),'A2','ใช้ได้จริง',300000,'2026-12'],[d(2026,12,15),'A3','ผูกวัตถุประสงค์',500000,'2026-12']],
 MSnap:[['asof','sheet','sec','item','group','amount','ord'],[d(2026,12,12),'s','fund','ก','เงินบำรุง (ใช้ได้)',1400000,1],[d(2026,12,12),'s','fund','ข','เงินรอจัดสรร (UC)',800000,2],[d(2026,12,12),'s','debt_total','รวม','',650000,3]],
 MTx:[['fy','month','type','group','item','cat','amount','other'],[2570,'2026-10','รับ','g','i','เงินโอน',3000000,false],[2570,'2026-10','รับ','g','i','โอนจากบัญชีอื่น',999999,false],[2570,'2026-10','จ่าย','g','i','ค่ายา',2500000,false],[2570,'2026-10','รับ','g','i','x',777,true],[2570,'2026-11','จ่าย','g','i','ค่ายา',2700000,false]],
 AP:[['asof','no','date','doc','vendor','cat','amount'],[d(2026,11,1),1,'','','v','ยา',1],[d(2026,12,10),1,'','','v','ยา',400000],[d(2026,12,10),2,'','','v','วัสดุ',250000]],
 Plans:[['id','kind','title','amount','due','status'],['p1','แผนจ่ายเงิน','จ่ายค่าตอบแทน',500000,'2027-01-15','รอดำเนินการ'],['p2','แผนรับเงิน','รับคืน',100000,'2027-02-01','เสร็จแล้ว'],['p3','งานที่ต้องทำ','ทำรายงาน',0,'2027-01-01','รอดำเนินการ']]};
const pr=['id','unit','code','name','type','budget',1,2,3,4,5,6,7,8,9,10,11,12,'owner'];
E.PLANX={Plan:[pr,['a','u','c','n','t',1200,100,100,100,100,100,100,100,100,100,100,100,100,'o'],['b','u','c','n','t',600,50,50,50,50,50,50,50,50,50,50,50,50,'o']],
 Actual:[['id','mo','amt'],['a',1,90],['a',2,120],['b',1,50]], OffPlan:[['id','mo','x','y','amt','','','','status'],['o1',2,'','',30,'','','',''],['o2',3,'','',999,'','','','ยกเลิก']]};
throws(()=>A.getCash(tIns),/ไม่มีสิทธิ์|AUTH/,'งานประกันดูหน้ากระแสเงินไม่ได้');
let c0=A.getCash(T); ok(!c0.linked.cash&&!c0.linked.plan&&!c0.cash,'ยังไม่เชื่อมชีต');
throws(()=>A.saveSettings(T,{DEVICE_DAYS:30,PIN_HOURS:4,PIN_MAX:5,CASH_SHEET_ID:'BAD'},0),/เปิดชีตCashDashไม่ได้/,'ลิงก์ชีตเปิดไม่ได้ → แจ้ง');
A.saveSettings(T,{DEVICE_DAYS:30,PIN_HOURS:4,PIN_MAX:5,CASH_SHEET_ID:'https://docs.google.com/spreadsheets/d/CASHX/edit#gid=0',PLAN_SHEET_ID:'PLANX'},0);
ok(G.props().CASH_SHEET_ID==='CASHX'&&G.props().PLAN_SHEET_ID==='PLANX','เก็บ ID ชีตจากลิงก์');
ok(A.loadAll(T,'',0).settings.CASH_SHEET_ID==='CASHX','admin เห็น ID ชีตในตั้งค่า');
const c=A.getCash(T), C=c.cash, P=c.plan;
ok(c.errors.length===0,'อ่านได้ไม่มีข้อผิดพลาด');
ok(C.balDate==='2026-12-15'&&C.usable===1500000&&C.restricted===500000&&C.total===2000000,'เงินใช้ได้จริงวันล่าสุด');
ok(C.snap.asof==='2026-12-12'&&C.snap.pending===800000&&C.snap.debt===650000,'ฐานะจากรายงานการเงิน');
ok(C.months.length===2&&C.months[0].rec===3000000&&C.months[0].pay===2500000&&C.months[1].pay===2700000,'รับ-จ่ายรายเดือน ไม่นับโอนระหว่างบัญชีและเงินบัญชีอื่น');
ok(C.ap.asof==='2026-12-10'&&C.ap.n===2&&C.ap.total===650000&&C.ap.cats[0].cat==='ยา','หนี้ค้างชำระวันล่าสุด');
ok(C.plans.length===1&&C.plans[0].due==='2027-01-15','แผนรับ/จ่ายที่ยังไม่เสร็จเท่านั้น');
ok(P.budget===1800&&P.n===2&&P.plan[0]===150&&P.actual[0]===140&&P.actual[1]===120&&P.off[1]===30&&P.off[2]===0&&P.lastMo===2,'แผนเทียบใช้จริง ไม่นับนอกแผนที่ยกเลิก');
const snap=JSON.stringify(E);A.getCash(T);ok(JSON.stringify(E)===snap,'ไม่แก้ข้อมูลในชีตต้นทาง');
const o3=JSON.parse(A.doPost({postData:{contents:JSON.stringify({fn:'getCash',args:[T]})}}).getContent()); ok(o3.ok&&o3.result.cash.usable===1500000,'เรียกผ่าน doPost');
A.saveSettings(T,{DEVICE_DAYS:30,PIN_HOURS:4,PIN_MAX:5,PLAN_SHEET_ID:''},0); ok(!G.props().PLAN_SHEET_ID&&A.getCash(T).linked.cash,'ยกเลิกเชื่อมชีตแผน');}

sec('PIN ผิดครบ 5 ครั้ง');
for(let i=0;i<4;i++) throws(()=>A.unlock(T,'000111'),/เหลือ/,'PIN ผิดครั้งที่ '+(i+1));
throws(()=>A.unlock(T,'000111'),/AUTH_OTP/,'ครั้งที่ 5 ต้อง OTP ใหม่');

sec('doPost');
const out=JSON.parse(A.doPost({postData:{contents:JSON.stringify({fn:'evil',args:[]})}}).getContent()); ok(!out.ok && /ไม่รู้จัก/.test(out.error),'ปฏิเสธคำสั่งที่ไม่มี');
const o2=JSON.parse(A.doPost({postData:{contents:JSON.stringify({fn:'loadAll',args:['bad']})}}).getContent()); ok(o2.error==='AUTH_OTP','token ผิด → AUTH_OTP');

console.log(`\nผ่าน ${pass} / ${pass+fail}`); process.exit(fail?1:0);
