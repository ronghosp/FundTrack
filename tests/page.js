// ทดสอบการคำนวณและข้อความบนหน้าเว็บ index.html ด้วย DOM จำลองแบบย่อ (ไม่ต้องติดตั้งอะไร): node tests/page.js — ข้อมูลสมมติทั้งหมด
const fs=require('fs'),vm=require('vm'),path=require('path'),root=path.join(__dirname,'..');
const G=require('./gas'),M=require('./mock');
const ctx=vm.createContext(Object.assign({},G.g));
vm.runInContext(fs.readFileSync(path.join(root,'gas/Parse.gs'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(root,'gas/Code.gs'),'utf8')+';this.__=({setup,doPost,rows_,FT});',ctx);
const A=ctx.__,FT=A.FT;A.setup();
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log('  ✗',m))};const sec=t=>console.log('•',t);
const call=(fn,...args)=>{const r=JSON.parse(A.doPost({postData:{contents:JSON.stringify({fn,args})}}).getContent());if(!r.ok)throw new Error(r.error);return r.result};
call('requestOtp','owner@gmail.com');const v0=call('verifyOtp','owner@gmail.com',G.mails.at(-1).subject.match(/(\d{6})$/)[1],true);call('setPin',v0.token,'258147');const T=v0.token;
const script=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
function web(D,fy){const els={};const mk=()=>({innerHTML:'',textContent:'',value:'',className:'',dataset:{},style:{},children:[],classList:{add(){},remove(){},toggle(){}},addEventListener(){},appendChild(){},focus(){},remove(){},click(){}});
  const sent=[],doc={getElementById:i=>els[i]=els[i]||mk(),createElement:mk,body:mk()};
  const c=vm.createContext({document:doc,localStorage:{getItem:()=>'',setItem(){},removeItem(){}},location:{origin:'x',pathname:'/'},setInterval(){},setTimeout(){},Chart:function(){this.destroy=()=>{}},FT,console,Blob:function(){},URL:{},confirm:()=>true,XLSX:{},scrollTo(){},
    fetch:(u,o)=>new Promise((res,rej)=>setImmediate(()=>{const b=JSON.parse(o.body);sent.push(b);const s=A.doPost({postData:{contents:o.body}}).getContent();c.__drop?(c.__drop=false,rej(new Error('net'))):res({ok:true,status:200,text:()=>Promise.resolve(s)})}))});
  c.window=c;vm.runInContext(script+';this.w={go,set(d,fy){W={state:"ok",role:d.me.role,name:"t",sessionUntil:Date.now(),deviceUntil:Date.now()};FY=fy;TOKEN='+JSON.stringify(T)+';setData(d)},smt(t){SMF=t;go("smt")},rc(t){RCF=t;go("recon")},cash(x){CASHD=x;go("cash")},repSmt,X:()=>X,D:()=>D,saveMan,push(u){UPQ.push(u)},saveOne,upq:()=>UPQ,chkHosp,html:upqHtml}',c);
  c.w.set(D,fy);c.els=els;c.sent=sent;
  c.txt=()=>els.page.innerHTML.replace(/<\/(td|th|div|span|tr|h3|p|b|small)>|<br>/g,' ').replace(/<[^>]+>/g,'').replace(/\s+/g,' ');
  c.val=t=>{const x=els.page.innerHTML.split('<div class="kpi ').find(k=>k.replace(/^[^>]*>/,'').startsWith(t))||'';return (x.match(/class="v">([\d,.\-]+)/)||[])[1]};return c}
const imp=p=>call('importFile',T,p,2570,true);
let q=0;const R=(date,doc,o)=>Object.assign({seq:++q,date,batch:'B'+q,doc,amt:0,net:0,bank:0},o),pay=(d,doc,v,o)=>R(d,doc,Object.assign({amt:v,net:v,bank:v},o)),hold=(d,doc,v,o)=>R(d,doc,Object.assign({amt:v,hold:v},o));
const smtImp=rows=>imp(Object.assign(FT.parse(M.smt({rows,to:'31/12/2569'}),'s.xlsx'),{file:'s.xlsx'})).data;
const rep=(no,list)=>({kind:'REP',file:no,fund:no.slice(1,4),items:list.map((x,i)=>({rep:no,tran:no+'-'+i,seq:'1',right:'UCS',svc:x.svc||'2026-10-05',item:'x',claim:x.v,paid:x.v,notpaid:0,extra:0,recall:0,status:'ชดเชย',code:'',reason:''})),issues:[]});

sec('ชะลอ → โอนแล้ว');
let D=smtImp([hold('4 พ.ย. 2569','6908_OP_05',1000),pay('20 พ.ย. 2569','6908_OP_05',1000),   // โอนแล้ว
  hold('4 พ.ย. 2569','6908_OP_06',500),hold('5 พ.ย. 2569','6908_OP_06',500),pay('20 พ.ย. 2569','6908_OP_06',500),   // ชะลอ 2 โอน 1
  hold('4 พ.ย. 2569','6908_OP_07',300,{sub:'ก'}),pay('20 พ.ย. 2569','6908_OP_07',300,{sub:'ข'}),   // คนละกองทุนย่อย
  pay('1 พ.ย. 2569','6908_OP_08',200),hold('4 พ.ย. 2569','6908_OP_08',200),   // โอนก่อนชะลอ ไม่ใช่การคืน
  R('4 พ.ย. 2569','6908_OP_09',{amt:900,hold:400,net:500,bank:500}),pay('9 พ.ย. 2569','6908_OP_09',400),   // ชะลอบางส่วน
  pay('23 พ.ย. 2569','6908_OP_10',150),hold('23 พ.ย. 2569','6908_OP_10',150)]);   // ชะลอกับจ่ายวันเดียวกัน (คนละ Batch)
let w=web(D,2570);w.w.smt('follow');
ok(w.val('ชะลอการโอน')==='1,000.00','การ์ดนับเฉพาะที่ยังไม่โอน 500+300+200 → '+w.val('ชะลอการโอน'));
ok((w.els.page.innerHTML.match(/>โอนแล้ว 20 พ\.ย\. 69</g)||[]).length===2 && w.txt().includes('โอนแล้ว 9 พ.ย. 69'),'ติดป้ายโอนแล้ว');
w.w.smt('fund');ok(/กองทุนทดสอบ 13 4,050\.00 1,000\.00/.test(w.txt()),'รายกองทุนไม่นับยอดชะลอซ้ำ '+(w.txt().match(/กองทุนทดสอบ [^a]{0,60}/)||[])[0]);

sec('REP โครงการ ↔ SMT');
for(const p of [rep('DAAA69100500071',[{v:400},{v:500}]),            // ตรงทั้งโครงการ เดือน ยอดรวม
  rep('DBBB69100100001',[{v:100}]),rep('DBBB69101600002',[{v:100}]),   // 2 REP ยอดเท่ากัน โอนครบ 2
  rep('DCCC69100100001',[{v:70}]),rep('DCCC69101600002',[{v:70}]),     // 2 REP ยอดเท่ากัน โอนแค่ 1
  rep('DDDD69100100001',[{v:60}]),                                      // ยอดตรง แต่คนละเดือน
  rep('DEEE69100100001',[{v:50}]),                                      // ถูกชะลอ ยังไม่โอน
  rep('DFFF69100100001',[{v:40}]),                                      // ยอดไม่ตรง
  rep('DGGG69093000001',[{v:30,svc:'2026-09-20'}])])D=imp(p).data;   // REP เดือน 9 = ปีงบ 69
D=smtImp([pay('19 พ.ย. 2569','DAAA7001100001',900),pay('19 พ.ย. 2569','DBBB7001100001',100),pay('25 พ.ย. 2569','DBBB7002100002',100),pay('19 พ.ย. 2569','DCCC7001100001',70),
  pay('19 พ.ย. 2569','DDDD7002110002',60),hold('19 พ.ย. 2569','DEEE7001100001',50),pay('19 พ.ย. 2569','DFFF7001100001',41),pay('19 พ.ย. 2569','DGGG6930090030',30)]);
w=web(D,2570);const S=w.w.repSmt(),X=w.w.X();
ok(S.DAAA69100500071.key==='DAAA7001100001'&&!S.DAAA69100500071.amb,'จับคู่ด้วยยอดรวมทั้ง REP');
ok(S.DBBB69100100001.key==='DBBB7001100001'&&S.DBBB69101600002.key==='DBBB7002100002'&&!S.DBBB69101600002.amb,'2 REP ยอดเท่ากัน โอน 2 ครั้ง จับตามลำดับ');
ok(S.DCCC69100100001.st==='ok'&&S.DCCC69100100001.amb&&!S.DCCC69101600002,'2 REP ยอดเท่ากัน โอนครั้งเดียว: เหลือรอโอน 1 และบอกว่ากำกวม');
ok(!S.DDDD69100100001.st&&S.DDDD69100100001.near[0]==='DDDD7002110002','ยอดตรงแต่คนละเดือน: ไม่นับว่าโอนแล้ว แค่บอกไว้');
ok(S.DEEE69100100001.st==='hold'&&!S.DFFF69100100001,'ถูกชะลอ / ยอดไม่ตรง ไม่นับว่าโอน');
ok(X.T.repSmt===900+200+70&&X.T.repNoStm===70+60+50+40,'ภาพรวม: โอนแล้ว '+X.T.repSmt+' รอโอน '+X.T.repNoStm);
ok(X.T.actual===1390,'ผลงานรายได้รวมเท่าเดิม ไม่เปลี่ยนจากการย้ายช่อง '+X.T.actual);
w.w.go('dash');ok(w.val('รอโอน')==='220'&&w.val('โอนแล้วตาม SMT')==='1,170','การ์ดภาพรวม '+w.val('รอโอน'));
w.w.rc('wait');ok(!w.txt().includes('DAAA')&&w.txt().includes('DFFF'),'แท็บรอโอนเหลือเฉพาะที่ยังไม่โอน');w.w.rc('sent');ok(w.txt().includes('DAAA7001100001'),'แท็บโอนแล้วตาม SMT');
w.w.smt('none');ok(w.txt().includes('DFFF69100100001')&&w.txt().includes('คนละเดือน')&&!w.txt().includes('DAAA'),'แท็บยังไม่เห็นเงินโอนมี REP โครงการแล้ว');
w.w.smt('nomatch');ok(!w.txt().includes('DAAA7001100001')&&w.txt().includes('DFFF7001100001'),'แท็บ SMT ไม่มีในระบบ');w.w.smt('match');ok(w.txt().includes('ถูกชะลอ 50.00'),'บอกว่าถูกชะลอ');
const w69=web(call('loadAll',T,'',2569),2569);ok(w69.w.X().T.repSmt===30&&w69.w.X().T.repNoStm===0,'REP ก.ย. นับเป็นปีงบ 69');

sec('กระแสเงิน 2 แบบ');
const cash=(o,pl)=>({linked:{cash:true,plan:!!pl},errors:[],plan:pl,cash:Object.assign({balDate:'2026-12-31',usable:10000,months:[{month:'2026-10',rec:0,pay:1000},{month:'2026-11',rec:0,pay:1000}],plans:[],ap:{asof:'2026-11-30',n:1,total:5000,cats:[]}},o)});
const PL={budget:24000,plan:Array(12).fill(2000),actual:Array(12).fill(0),off:Array(12).fill(0),lastMo:2,n:1};
const E0=JSON.parse(JSON.stringify(D));E0.smt.rows=[];
w=web(E0,2570);w.w.cash(cash({},PL));let t=w.txt();
ok(/ก\.ย\. 0 0 1,000 1,000 (ตึง )?2,000 -8,000 ติดลบ/.test(t),'10,000−9×1,000 = 1,000 · ตามแผน 10,000−9×2,000 = −8,000 → '+(t.match(/ก\.ย\. 0 0.{0,60}/)||[])[0]);
ok(t.includes('เฉลี่ยจ่ายจริง 2 เดือนล่าสุด')&&!t.includes('3 เดือน'),'บอกจำนวนเดือนที่เฉลี่ยจริง');
w=web(E0,2570);w.w.cash(cash({plans:[{kind:'แผนจ่ายเงิน',title:'ค่ายาค้าง',amount:300,due:'2026-12-10',status:'รอดำเนินการ'},{kind:'แผนจ่ายเงิน',title:'ข้ามปีงบก่อน',amount:50,due:'2026-08-10',status:'รอดำเนินการ'},{kind:'แผนรับเงิน',title:'รับ',amount:10,due:'2027-03-10',status:'รอดำเนินการ'}]},PL));t=w.txt();
ok(/ธ\.ค\. 0 0 350 0 9,650/.test(t)&&t.includes('เลยกำหนดแต่ยังไม่ปิด 2 รายการ')&&/มี\.ค\. 0 0 10 /.test(t),'แผนเลยกำหนดนับในเดือนแรก '+(t.match(/ธ\.ค\. 0 0.{0,50}/)||[])[0]);
w=web(E0,2570);w.w.cash(cash({}));t=w.txt();ok(t.includes('แสดงได้แบบเดียว')&&!t.includes('NaN')&&!t.includes('คงเหลือ (ตามแผน)'),'ไม่มีชีตแผน แสดงแบบเดียว');
w=web(E0,2570);w.w.cash(cash({months:[],ap:null},PL));ok(!/NaN|Infinity|undefined/.test(w.txt()),'ไม่มีข้อมูลรับจ่าย ไม่พัง');

(async()=>{
sec('กดบันทึกซ้ำ');
call('saveFund',T,{code:'DUP',name:'x',basis:'auto',active:true},2570);w=web(call('loadAll',T,'',2570),2570);
const form=v=>{w.els.mm={value:'2026-11'};w.els.mc={value:'DUP'};w.els.md={value:'ทดสอบ'};w.els.mn={value:''};w.els.mcl={value:''};w.els.mr={value:v}},wait=()=>new Promise(r=>setTimeout(r,60)),n=()=>A.rows_('Manual').length;
form('100');w.w.saveMan();w.w.saveMan();w.w.saveMan();await wait();ok(n()===1&&w.sent.length===1,'กด 3 ครั้งติดกัน บันทึกครั้งเดียว ส่งครั้งเดียว '+n());
form('100');w.w.saveMan();await wait();ok(n()===2,'ตั้งใจบันทึกรายการเหมือนเดิมอีกครั้ง ทำได้');
form('200');w.__drop=true;w.w.saveMan();await wait();ok(n()===3,'เซิร์ฟเวอร์บันทึกแล้วแต่เน็ตหลุด');w.w.saveMan();await wait();ok(n()===3,'กดใหม่หลังเน็ตหลุด ไม่เบิ้ล '+n());
sec('อัปโหลด: ถามก่อนแทนที่');
const part=Object.assign(FT.parse(M.smt({rows:[pay('19 พ.ย. 2569','DAAA7001100001',900)],to:'31/12/2569'}),'p.xlsx'),{file:'p.xlsx'}),n0=A.rows_('Smt').length;
w.w.chkHosp(part);w.w.push({name:'p.xlsx',p:part,ok:true});await w.w.saveOne(0);ok(w.w.upq()[0].need&&!w.w.upq()[0].done&&A.rows_('Smt').length===n0&&/ข้อมูลเดิมจะหาย/.test(w.w.html()),'แสดงคำเตือน ยังไม่บันทึก');
await w.w.saveOne(0,true);ok(w.w.upq()[0].done&&A.rows_('Smt').length===1,'กดยืนยันแล้วจึงแทนที่');
const o=JSON.parse(JSON.stringify(part));o.hcode='10999';w.w.chkHosp(o);ok(o.issues.some(x=>x.lv==='er'&&/10999/.test(x.t)),'หน้าเว็บบอกว่าเป็นไฟล์ รพ.อื่น');
for(const id of ['dash','funds','units','notpaid','recon','smt','upload','manual','files','setup','users','set'])w.w.go(id),ok(!/undefined|NaN/.test(w.txt()),'หน้า '+id+' ไม่มี undefined/NaN');
console.log(`\nผ่าน ${pass} / ${pass+fail}`);process.exit(fail?1:0);
})();
