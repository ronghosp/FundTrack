// ทดสอบหน้าเว็บ index.html ใน jsdom ต่อกับ Code.gs จำลอง (ต้องมี jsdom + xlsx: NODE_PATH=... node tests/web.js)
const fs=require('fs'),vm=require('vm'),path=require('path');
const {JSDOM}=require('jsdom'),XLSX=require('xlsx');
const G=require('./gas'),M=require('./mock'),root=path.join(__dirname,'..');
const ctx=vm.createContext(Object.assign({},G.g));
vm.runInContext(fs.readFileSync(path.join(root,'gas/Parse.gs'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8')+';this.__=({setup,doPost});',ctx);
ctx.__.setup();
let html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  .replace(/<script src="[^"]+"><\/script>/g,'').replace(/<link [^>]+>/,'')
  .replace(/const API_URL='[^']*';/,"const API_URL='https://script.google.com/macros/s/TEST/exec';");
const errs=[];
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://ronghosp.github.io/FundTrack/',beforeParse(w){
  w.XLSX=XLSX; w.Chart=class{constructor(){} destroy(){}};
  w.eval(fs.readFileSync(path.join(root,'parse.js'),'utf8'));
  w.fetch=(u,o)=>Promise.resolve().then(()=>{const out=ctx.__.doPost({postData:{contents:o.body}}).getContent();return {ok:true,status:200,text:()=>Promise.resolve(out)}});
  w.confirm=()=>true; w.scrollTo=()=>{};
  w.addEventListener('error',e=>errs.push(e.message));
  w.URL.createObjectURL=()=>'blob:x'; w.URL.revokeObjectURL=()=>{};
}});
const w=dom.window,d=w.document,$=id=>d.getElementById(id),tick=(ms=30)=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log('  ✗',m))};
const v=n=>w.eval(n);
const pageText=()=>$('page').textContent;
function toFile(wb,name){const x=XLSX.utils.book_new();wb.SheetNames.forEach(n=>XLSX.utils.book_append_sheet(x,XLSX.utils.aoa_to_sheet(wb.Sheets[n].__rows),n.slice(0,31)));
  const buf=XLSX.write(x,{type:'array',bookType:'xlsx'});return new w.File([new Uint8Array(buf)],name);}
// จำลองไฟล์จาก e-Claim ที่ <dimension> บอกขนาดแค่ส่วนหัว (แถวข้อมูลมีจริงแต่อยู่นอกช่วง)
function shortDim(wb,name,ref){const x=XLSX.utils.book_new();wb.SheetNames.forEach(n=>XLSX.utils.book_append_sheet(x,XLSX.utils.aoa_to_sheet(wb.Sheets[n].__rows),n.slice(0,31)));
  const z=XLSX.CFB.read(XLSX.write(x,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
  const e=XLSX.CFB.find(z,'/xl/worksheets/sheet1.xml');e.content=Buffer.from(Buffer.from(e.content).toString('utf8').replace(/<dimension ref="[^"]*"/,'<dimension ref="'+ref+'"'));
  const buf=XLSX.CFB.write(z,{type:'buffer',fileType:'zip'});return {buf,file:new w.File([new Uint8Array(buf)],name)};}
(async()=>{
  await tick();
  ok(/v1\.2\.0/.test($('ver').textContent),'แสดงเลข version');
  ok(/ต้องเข้าสู่ระบบ/.test(pageText()),'หน้าแรกให้เข้าสู่ระบบ');
  w.openAuth(); $('ae').value='owner@gmail.com'; w.sendOtp(); await tick();
  const code=G.mails[G.mails.length-1].subject.match(/(\d{6})$/)[1];
  $('ao').value=code; w.checkOtp(); await tick();
  ok(!!$('p1'),'ขอตั้ง PIN');
  [...$('p1').children].forEach((x,i)=>x.value='147258'[i]); [...$('p2').children].forEach((x,i)=>x.value='147258'[i]);
  w.savePin(); await tick(60);
  ok($('auth').classList.contains('hide'),'เข้าระบบแล้ว');
  ok(/ยังไม่มีข้อมูล/.test(pageText()),'ยังไม่มีข้อมูล');
  w.go('upload'); await tick();
  const rep=M.rep({fund:'NAP',rows:[{tran:'T1',claim:140,paid:140,status:'ชดเชย',svc:'21/04/2569'},{tran:'T2',claim:140,notpaid:140,status:'ไม่ชดเชย',note:'NA001 ไม่มีสิทธิ',svc:'22/04/2569'}]});
  const stm=M.stm({doc:'11166_OPUCS256905_01',reps:[{rep:'R1',cases:1,claim:140,recv:140}],items:[{rep:'R1',tran:'T1',claim:140,paid:140}]});
  w.readFiles([toFile(rep,'REP_individual_NAP_1.xlsx'),toFile(stm,'STM_11166_OPUCS256905_01.xlsx'),toFile({SheetNames:['a'],Sheets:{a:{__rows:[['x']]}}},'other.xlsx')]);
  await tick(300);
  ok(/กองทุน NAP/.test($('upq').textContent)&&/STM · 11166_OPUCS256905_01/.test($('upq').textContent),'อ่านไฟล์ในเบราว์เซอร์');
  ok(/ไม่ใช่ไฟล์|ไม่รู้จัก/.test($('upq').textContent),'แจ้งไฟล์ที่ไม่รู้จัก');
  ok(!/HN99999|1234567890123|ปลอม/.test(JSON.stringify(v("UPQ").map(u=>u.p))),'ข้อมูลที่จะส่งไม่มี HN/PID/ชื่อ');
  await w.saveAll(); await tick(60);
  ok(v("UPQ").filter(u=>u.done).length===2,'บันทึก 2 ไฟล์');
  ok(/ข้อมูลอยู่ในปีงบ 2569/.test($('upq').textContent),'บอกว่าข้อมูลอยู่ปีงบอื่น');
  { const rep2=M.rep({fund:'ESRD',rows:[{tran:'E1',claim:1500,paid:1500,status:'ชดเชย',svc:'18/08/2569'},{tran:'E2',claim:180,paid:180,status:'ชดเชย',svc:'22/08/2569'},{tran:'E3',claim:180,paid:180,status:'ชดเชย',svc:'02/09/2569'}]});
    const {buf,file:f}=shortDim(rep2,'REP_individual_ESRD_2.xlsx','A1:Z9');
    const raw=XLSX.read(buf,{type:'buffer'});
    ok(XLSX.utils.sheet_to_json(raw.Sheets[raw.SheetNames[0]],{header:1}).length<=9,'ไฟล์ทดสอบมี dimension สั้นจริง');
    w.eval("UPQ=[]"); w.readFiles([f]); await tick(300);
    const q=v("UPQ")[0]; ok(q&&q.p&&q.p.items.length===3,'อ่านไฟล์ที่ dimension สั้นได้ครบ 3 รายการ '+(q&&q.p?q.p.items.length:'-')); }
  { // ไฟล์รูปแบบอื่น → เลือกคอลัมน์เอง
    const odd=M.odd([{svc:'05/11/2569',claim:1000,paid:900},{svc:'12/11/2569',claim:500,paid:500}]);
    w.eval("UPQ=[]"); w.readFiles([toFile(odd,'โอนเงิน.xlsx')]); await tick(300);
    ok(/เลือกคอลัมน์เอง/.test($('upq').textContent) && $('upq').querySelectorAll('select').length>=6,'ไฟล์ไม่รู้จัก → ขึ้นหน้าจับคู่คอลัมน์');
    ok(![...$('upq').querySelectorAll('option')].some(o=>/HN|ชื่อผู้ป่วย|เลขบัตร/.test(o.textContent)) && !/HN99999|1234567890123|ปลอม/.test($('upq').innerHTML),'หน้าจับคู่ไม่แสดงคอลัมน์/ค่า HN ชื่อ เลขบัตร');
    w.mapApply(0); await tick(); ok(/รหัสกองทุน/.test($('upq').textContent) && !v("UPQ")[0].ok,'ยังไม่ใส่กองทุน → แจ้งเตือน');
    w.mapEdit(0); w.mapSet(0,'fund','odd-fund'); w.mapApply(0); await tick(120);
    const q=v("UPQ")[0]; ok(q.ok && q.p.fund==='ODD-FUND' && q.p.sum.recv===1400 && q.p.mapped,'อ่านตามที่เลือก '+JSON.stringify(q.p&&q.p.sum));
    ok(v("D").maps && Object.keys(v("D").maps).length===1,'จำการจับคู่ไว้ที่เซิร์ฟเวอร์');
    ok(!/HN99999|1234567890123|ปลอม/.test(JSON.stringify(q.p)),'ข้อมูลที่จะส่งไม่มี HN/PID/ชื่อ');
    await w.saveOne(0); await tick(60); ok(v("UPQ")[0].done,'บันทึกไฟล์ที่เลือกคอลัมน์เอง');
    w.eval("UPQ=[]"); w.readFiles([toFile(M.odd([{svc:'03/12/2569',claim:200,paid:200}]),'โอนเงิน2.xlsx')]); await tick(300);
    const q2=v("UPQ")[0]; ok(q2.p && q2.p.mapped && q2.ok && q2.p.sum.recv===200,'ไฟล์รูปแบบเดิมครั้งต่อไป อ่านได้เองตามที่จำไว้');
    w.eval("UPQ=[]"); }
  w.eval("FY=2569"); w.loadData(); await tick(60);
  for(const p of ['dash','funds','units','notpaid','recon','upload','manual','files','setup','users','set','log']){w.go(p);await tick(60);ok(pageText().length>50,'เปิดหน้า '+p);}
  w.go('dash'); await tick();
  ok(/ปีงบ 2569 ข้อมูลถึง พ\.ค\. 69/.test(pageText()),'ภาพรวมปีงบ 2569 ข้อมูลถึงงวด STM พ.ค. 69');
  ok(v("X").T.claim===280 && v("X").T.notpaid===140 && v("X").T.stm===140 && v("X").T.repNoStm===0 && v("X").T.actual===140,'ตัวเลขภาพรวม '+JSON.stringify(v("X").T));
  w.go('notpaid'); await tick(); ok(/NA001/.test(pageText()),'หน้าไม่ชดเชยมีรหัส NA001');
  w.go('setup'); await tick(); const i=v("D").funds.findIndex(f=>f.code==='NAP'); $('fu'+i).value='Lab'; $('ft'+i).value='1000'; w.saveF(i); await tick(80);
  ok(v("D").funds.find(f=>f.code==='NAP').unit==='Lab' && v("D").plans.some(p=>p.code==='NAP'&&p.target===1000),'ตั้งหน่วยงาน + เป้า');
  w.go('units'); await tick(); ok(/Lab/.test(pageText()),'รายหน่วยงาน');
  w.go('manual'); await tick(); $('mc').value='NAP'; $('md').value='โอนเพิ่ม'; $('mr').value='50'; w.saveMan(); await tick(60);
  ok(v("D").manual.length===1 && v("X").T.actual===190,'บันทึกเอง นับเข้าผลงาน');
  w.go('users'); await tick(); $('ue').value='ins@gmail.com'; $('unm').value='ประกัน'; w.addUser(); await tick(60); ok(v("D").users.length===2,'เพิ่มผู้ใช้');
  w.eval("LOG=null"); w.go('log'); await tick(80); ok(/นำเข้า REP/.test(pageText()) && /ตั้งเป้ารายได้/.test(pageText()),'หน้า log');
  w.go('set'); await tick(); $('sH').value='30'; w.saveSet(); await tick(); ok(/ค่าไม่ถูกต้อง/.test($('sm2').textContent),'ตรวจค่าตั้งค่า');
  w.go('files'); await tick(); const nf=v("D").files.length, fid=v("D").files[0].id; w.delFile(fid,'x'); await tick(60); ok(v("D").files.length===nf-1 && !v("D").files.some(f=>f.id===fid),'ลบไฟล์');
  // ผู้ใช้งานประกัน: เห็น dashboard แต่ไม่มีเมนูผู้ดูแล/ปุ่มลบ
  w.logout(); await tick(60); w.forgotPin(); await tick();
  $('ae').value='ins@gmail.com'; w.sendOtp(); await tick();
  $('ao').value=G.mails[G.mails.length-1].subject.match(/(\d{6})$/)[1]; w.checkOtp(); await tick();
  [...$('p1').children].forEach((x,i)=>x.value='369147'[i]); [...$('p2').children].forEach((x,i)=>x.value='369147'[i]);
  w.savePin(); await tick(80);
  ok(v('W').role==='insurance' && v('CUR')==='dash','งานประกันเข้าหน้าภาพรวม');
  ok(/ภาพรวม/.test($('nav').textContent) && !/ผู้ใช้|ตั้งค่า|กองทุน หน่วยงาน เป้า/.test($('nav').textContent),'งานประกันไม่มีเมนูผู้ดูแล');
  w.go('files'); await tick(); ok(!/>ลบ</.test($('page').innerHTML),'งานประกันไม่มีปุ่มลบไฟล์');
  w.go('manual'); await tick(); ok(!/>แก้</.test($('page').innerHTML),'งานประกันแก้รายการบันทึกเองไม่ได้');
  w.go('setup'); await tick(); ok(v('CUR')==='dash','เปิดหน้าผู้ดูแลไม่ได้');
  w.localStorage.clear();
  ok(errs.length===0,'ไม่มี JS error '+errs.join(' | '));
  console.log(`\nหน้าเว็บ ผ่าน ${pass} / ${pass+fail}`); process.exit(fail?1:0);
})().catch(e=>{console.log('CRASH',e);process.exit(1)});
