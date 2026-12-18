// สร้างไฟล์ REP / STM จำลอง (ชื่อและเลขประจำตัวเป็นค่าปลอม ใช้ตรวจว่าไม่รั่วออกจากตัวอ่าน)
function rep({fund='NAP', round='2569/เมษายน 30', rows=[], subHeader=true, withName=true}){
  const H=['ลำดับที่','REP No.','Trans ID','HN','AN','VCTID,NAPNumber,PID'].concat(withName?['ชื่อ-สกุล']:[]).concat(['สิทธิการรักษาพยาบาล','HCODE','วันที่ลงทะเบียน','วันที่เข้ารักษา/วันที่รับบริการ','ลำดับที่','รายการประเภทที่ขอเบิก','เรียกเก็บ','','','','ล่าช้า (PS)','','ชดเชย','','','','สถานะ','หมายเหตุ','หมายเหตุอื่นๆ (STMID)']);
  const off=H.indexOf('เรียกเก็บ');
  const sub=H.map((_,j)=>['จำนวน','ราคาต่อหน่วย','ราคาเพดาน','รวมเงินที่ขอเบิก','PS CODE','%','ชดเชย','ไม่ชดเชย','จ่ายเพิ่ม','เรียกคืน'][j-off]||'');
  const top=subHeader?[[],['','รายงาน : ','REP แบบ INDIVIDUAL'],['','วันที่จัดพิมพ์ : ','04/06/2569 เวลา 08:00'],['','โครงการ : ','โครงการทดสอบ '+fund],['','รอบ : ',round],[],[],H,sub]:[H];
  const data=rows.map((r,i)=>{const a=[String(i+1),r.rep||'REPTEST01',r.tran||'',r.tran?'HN99999':'',' ',r.tran?'1234567890123':''].concat(withName?[r.tran?'นาย ทดสอบ ปลอม':'']:[])
    .concat([r.right||'UCS','11166','',r.svc||'21/04/2569',r.seq||'1',r.item||'Anti-HIV',1,r.claim,0,r.claim,'0','',r.paid||0,r.notpaid||0,0,r.recall||0,r.status||'',r.note||'',r.stm||'']);return a;});
  return {SheetNames:['REP_individual'],Sheets:{REP_individual:{__rows:top.concat(data)}}};
}
function stm({doc='11166_OPUCS256906_01', reps=[], items=[], appeal=[]}){
  const head=[[],['ออกรายงานวันที่ 25/06/2569'],[],['โรงพยาบาล 11166 รพ.ทดสอบ'],['จังหวัด 5400 แพร่'],[],['เลขที่เอกสาร '+doc],[],[],['ข้อมูลปกติ'],[]];
  const per=doc.slice(10,14)+'_'+doc.slice(6,8)+'_'+doc.slice(-2);
  const sumH=[['งวด','HCODE','REP NO.','ประเภท','ทั้งหมดที่ผ่าน','เรียกเก็บ','พรบ.','พึงรับ','','','','','','','','','','','','','','','','พึงรับทั้งหมด','COVID','แหล่งข้อมูล'],
    ['','','','','','','','OP','IP','','HC','','AE','','INST','DMIS','','','Palliative care','DMISHD','PP','FS','OPBKK'],
    ['','','','','','','','','ยอดชดเชยที่คำนวณได้','ยอดชดเชยที่จ่ายจริง','HC','HC_DRUG','AE','AE_DRUG','','ยอดชดเชยที่คำนวณได้','ยอดชดเชยที่จ่ายจริง','DMIS_DRUG']];
  const sumRows=reps.map(r=>[per,'11166',r.rep,r.type||'ข้อมูลปกติ',String(r.cases),Number(r.claim).toLocaleString('en-US',{minimumFractionDigits:2}),'0.00','0.00','0.00','0.00','0','0','0','0','0','0','0','0','0','0','0','0','0',r.recv,0,'FDH']);
  const detH=[['REP','ลำดับที่','TRAN_ID','HN','AN','PID','ชื่อ - สกุล','วันเข้ารักษา','วันจำหน่าย','MAININSCL','PROJCODE','เรียกเก็บ','กองทุน IP','','','','','','','','','พึงรับ','','','','','','','','','','','','','','','','ยอดชดเชยทั้งสิ้น','VA','COVID','แหล่งข้อมูล','SEQ NO'],
    ['','','','','','','','','','','','','พรบ.','AdjRW'],['','','','','','','','','','','','','(2)','(3)']];
  const det=(arr)=>arr.map((x,i)=>{const a=[x.rep,String(i+1),x.tran,'HN88888','','9876543210987','นาง ปลอม ทดสอบ',x.svc||'12/05/2026 13:17:00','','UCS','',x.claim];while(a.length<37)a.push(0);a.push(x.paid,'',0,'FDH','1');return a;});
  const total=reps.filter(r=>!/อุทธรณ์/.test(r.type||'')).reduce((a,r)=>a+r.recv,0);
  return {SheetNames:[' รายงานพึงรับ ',' รายงานสรุป OP',' รายละเอียด(ข้อมูลปกติ) 1 OP',' รายละเอียด(ข้อมูลอุทธรณ์) OP'],Sheets:{
    ' รายงานพึงรับ ':{__rows:head.concat([['ประเภท','จำนวน REP ที่ส่ง','จำนวนราย (ผ่าน A)','ผลรวม ADJRW','จ่ายชดเชย'],['ผู้ป่วยนอก','1','2','0',total],['','','','','รวม',total]])},
    ' รายงานสรุป OP':{__rows:head.concat(sumH,sumRows)},
    ' รายละเอียด(ข้อมูลปกติ) 1 OP':{__rows:[[],detH[0],detH[1],detH[2]].concat(det(items))},
    ' รายละเอียด(ข้อมูลอุทธรณ์) OP':{__rows:head.concat([['ข้อมูลอุทธรณ์']],detH).concat(det(appeal))}}};
}
module.exports={rep,stm};
