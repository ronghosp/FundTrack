// ตัวอ่านไฟล์ — สำเนาเดียวกับ parse.js ของหน้าเว็บ (แก้ที่ parse.js แล้วคัดลอกมาวางที่นี่)
/* FundTrack — ตัวอ่านไฟล์ REP / STM ของ สปสช. (ใช้ร่วมกัน: หน้าเว็บ = parse.js, GAS = Parse.gs ไฟล์เดียวกัน)
 * รับ wb = {SheetNames:[...], Sheets:{ชื่อชีต:{__rows:[[...],...]}}} + ชื่อไฟล์
 * ไม่อ่านคอลัมน์ HN / AN / PID / ชื่อ-สกุล — ข้อมูลที่ส่งออกจากตัวอ่านจึงไม่มีข้อมูลระบุตัวผู้ป่วย
 */
var FT = (function () {
  var PARSER = '1.3.0';
  var TH_SM = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  var TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];

  function s(v) { return v == null ? '' : String(v).replace(/[\s\u00a0]+/g, ' ').trim(); }
  function k(v) { return s(v).replace(/\s+/g, '').toLowerCase(); }          // ใช้เทียบหัวคอลัมน์
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : 0;
    var t = s(v).replace(/,/g, ''); if (!t || t === '-') return 0;
    var n = Number(t); return isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }
  function pad(n) { return ('0' + n).slice(-2); }
  function ymd(y, m, d) {
    if (y > 2400) y -= 543;
    if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
    return y + '-' + pad(m) + '-' + pad(d);
  }
  /** วันที่ทุกแบบ → 'yyyy-MM-dd' (ค.ศ.) — รองรับ dd/mm/พ.ศ., dd/mm/ค.ศ., yyyy-mm-dd, เลขวันที่ Excel, Date */
  function toDate(v) {
    if (v && typeof v === 'object' && typeof v.getFullYear === 'function') {
      if (isNaN(v.getTime())) return ''; return ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
    }
    if (typeof v === 'number') {
      if (v > 20000 && v < 300000) { var d = new Date(Math.round((v - 25569) * 864e5)); return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
      return '';
    }
    var t = s(v), m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return ymd(+m[3], +m[2], +m[1]);
    m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = t.match(/^(\d{1,2})\s*([ก-๙.]+)\s*(\d{4})$/);   // '18 ธ.ค. 2569' หรือ '18 ธันวาคม 2569'
    if (m) { var mo = TH_SM.indexOf(m[2]) + 1 || TH_M.indexOf(m[2]) + 1 || TH_SM.indexOf(m[2] + '.') + 1; if (mo) return ymd(+m[3], mo, +m[1]); }
    return '';
  }
  /** เดือน 'yyyy-MM' → ปีงบประมาณ (พ.ศ.) */
  function fy(month) { var y = +String(month).slice(0, 4), m = +String(month).slice(5, 7); if (!y) return 0; return (m >= 10 ? y + 1 : y) + 543; }
  function thMonth(month) { if (!month) return ''; return TH_M[+month.slice(5, 7) - 1] + ' ' + (+month.slice(0, 4) + 543); }

  function rowsOf(wb, name) { var sh = wb.Sheets[name]; return (sh && sh.__rows) || []; }
  function findRow(rows, test, max) {
    for (var i = 0; i < Math.min(rows.length, max || 40); i++) { var r = rows[i] || []; for (var j = 0; j < r.length; j++) if (test(k(r[j]))) return i; }
    return -1;
  }
  /** หัวตารางหลายแถว (merge) → 'หัวหลัก/หัวรอง/หัวย่อย' */
  function heads(rows, hi, depth) {
    var w = 0, L, j, K; for (L = 0; L < depth; L++) w = Math.max(w, (rows[hi + L] || []).length);
    var out = [], carry = [];
    for (j = 0; j < w; j++) {
      var parts = [];
      for (L = 0; L < depth; L++) {
        var c = s((rows[hi + L] || [])[j]), lower = false;
        for (K = L + 1; K < depth; K++) if (s((rows[hi + K] || [])[j])) lower = true;
        if (c) { carry[L] = c; for (K = L + 1; K < depth; K++) carry[K] = ''; }
        else if (lower && carry[L]) c = carry[L];
        if (c) parts.push(c);
      }
      out.push(parts.join('/'));
    }
    return out;
  }
  function col(H, re, from) { for (var j = from || 0; j < H.length; j++) if (re.test(H[j].replace(/\s+/g, ''))) return j; return -1; }
  function cell(r, j) { return j < 0 ? '' : r[j]; }
  function label(rows, re, max) {   // หา "ป้าย : ค่า" ในส่วนหัวรายงาน
    for (var i = 0; i < Math.min(rows.length, max || 12); i++) {
      var r = rows[i] || [];
      for (var j = 0; j < r.length; j++) if (re.test(s(r[j]))) {
        var t = s(r[j]).replace(re, '').replace(/^[\s:：]+/, '');
        if (t) return t;
        for (var x = j + 1; x < r.length; x++) if (s(r[x])) return s(r[x]);
      }
    }
    return '';
  }
  function clip(v, n) { return s(v).slice(0, n || 200); }

  /* ---------------- REP แบบ INDIVIDUAL (e-Claim) ---------------- */
  function isRep(wb) {
    for (var i = 0; i < wb.SheetNames.length; i++) if (findRow(rowsOf(wb, wb.SheetNames[i]), function (x) { return x === 'repno.' || x === 'repno'; }, 30) >= 0
      && findRow(rowsOf(wb, wb.SheetNames[i]), function (x) { return x === 'transid' || x === 'tran_id'; }, 30) >= 0) return wb.SheetNames[i];
    return '';
  }
  function parseRep(wb, fileName, sheet) {
    var rows = rowsOf(wb, sheet), issues = [];
    var hi = findRow(rows, function (x) { return x === 'repno.' || x === 'repno'; }, 30);
    var sub = (rows[hi + 1] || []).map(k).join('|');
    var depth = /รวมเงินที่ขอเบิก|ราคาต่อหน่วย/.test(sub) ? 2 : 1;
    var H = heads(rows, hi, depth);
    var c = {
      rep: col(H, /^REPNo\.?$/i), tran: col(H, /^(TransID|TRAN_ID)$/i), right: col(H, /^สิทธิ/), svc: col(H, /^วันที่เข้ารักษา|วันที่รับบริการ/),
      reg: col(H, /^วันที่ลงทะเบียน/), item: col(H, /^รายการ/), claim: col(H, /รวมเงินที่ขอเบิก$/), paid: col(H, /^ชดเชย\/ชดเชย$/),
      notpaid: col(H, /ไม่ชดเชย$/), extra: col(H, /จ่ายเพิ่ม$/), recall: col(H, /เรียกคืน$/), status: col(H, /^สถานะ$/),
      note: col(H, /^หมายเหตุ$/), stm: col(H, /STMID|^หมายเหตุอื่น/)
    };
    c.seq = c.svc >= 0 ? col(H, /^ลำดับที่$/, c.svc + 1) : -1;
    if (depth === 1) {   // ไฟล์ที่ตัดแถวหัวรองออก: คอลัมน์ในกลุ่ม เรียกเก็บ (4) / ชดเชย (4) อ่านตามตำแหน่ง
      var gC = col(H, /^เรียกเก็บ$/), gP = col(H, /^ชดเชย$/);
      if (c.claim < 0 && gC >= 0) c.claim = gC + 3;
      if (gP >= 0) { if (c.paid < 0) c.paid = gP; if (c.notpaid < 0) c.notpaid = gP + 1; if (c.extra < 0) c.extra = gP + 2; if (c.recall < 0) c.recall = gP + 3; }
    }
    if (c.paid < 0) c.paid = col(H, /(^|\/)ชดเชย$/);
    ['rep', 'tran', 'status', 'claim', 'paid'].forEach(function (x) { if (c[x] < 0) issues.push({lv: 'er', t: 'ไม่พบคอลัมน์ ' + x + ' ในไฟล์ REP'}); });
    var m = String(fileName || '').match(/REP[_\s-]*individual[_\s-]*([A-Za-z0-9]+)[_\s-]/i) || String(fileName || '').match(/REP[_\s-]+([A-Z]{2,6})(?=[_\s.-]|$)/);
    var out = {kind: 'REP', parser: PARSER, file: s(fileName), fund: m ? m[1].toUpperCase() : 'ECLAIM', fundName: label(rows, /^โครงการ\s*:?/, hi),
      round: label(rows, /^รอบ\s*:?/, hi), printed: label(rows, /^วันที่จัดพิมพ์\s*:?/, hi), items: [], issues: issues};
    if (issues.length) return out;
    var lastRep = '', lastTran = '', lastStatus = '', months = {};
    for (var i = hi + depth; i < rows.length; i++) {
      var r = rows[i] || [], rep = s(cell(r, c.rep)), tran = s(cell(r, c.tran)), item = clip(cell(r, c.item), 120);
      if (!rep && !tran && !item) continue;
      if (/^รวม/.test(rep) || /^รวม/.test(s(r[0]))) continue;
      if (tran) { lastTran = tran; lastRep = rep || lastRep; lastStatus = ''; } else if (!lastTran) continue;
      var st = s(cell(r, c.status)); st = st === 'ชดเชย' || st === 'ไม่ชดเชย' ? st : (st ? clip(st, 30) : '');
      if (st) lastStatus = st;
      var note = clip(cell(r, c.note), 200), stmNote = clip(cell(r, c.stm), 200);
      var code = (note.match(/^([A-Z]{1,4}\d{2,4})/) || [])[1] || '';
      var it = {rep: rep || lastRep, tran: lastTran, seq: s(cell(r, c.seq)) || '1', right: clip(cell(r, c.right), 10).toUpperCase(),
        svc: toDate(cell(r, c.svc)), item: item, claim: num(cell(r, c.claim)), paid: num(cell(r, c.paid)), notpaid: num(cell(r, c.notpaid)),
        extra: num(cell(r, c.extra)), recall: num(cell(r, c.recall)), status: st || lastStatus, code: code,
        reason: note.replace(/^[A-Z]{1,4}\d{2,4}\s*/, ''), stmNote: stmNote};
      it.reason = it.reason.replace(/^[#\s]+|[#\s]+$/g, '');
      // บางไฟล์สถานะ "ไม่ชดเชย" แต่ช่องไม่ชดเชยเป็น 0 → ใช้ เรียกเก็บ − ชดเชย
      if (it.status === 'ไม่ชดเชย' && !it.notpaid && it.claim > it.paid) it.notpaid = Math.round((it.claim - it.paid) * 100) / 100;
      if (!it.code && it.recall > 0) { it.code = 'RECALL'; it.reason = 'เรียกคืนเงิน' + (/งวด/.test(stmNote) ? ' (ดูหมายเหตุ STM)' : ''); }
      if (!it.code && it.status === 'ไม่ชดเชย') { it.code = 'NOCODE'; it.reason = it.reason || 'ไม่ระบุสาเหตุ'; }
      if (!it.svc) issues.push({lv: 'wn', t: 'แถว ' + (i + 1) + ': อ่านวันที่รับบริการไม่ได้'});
      else months[it.svc.slice(0, 7)] = 1;
      out.items.push(it);
    }
    if (!out.items.length) issues.push({lv: 'wn', t: 'ไฟล์ REP ไม่มีรายการ'});
    if (issues.length > 20) { var n = issues.length; issues.splice(20); issues.push({lv: 'wn', t: '… และอีก ' + (n - 20) + ' ข้อสังเกต'}); }
    if (!m) {   // ไม่มีรหัสในชื่อไฟล์: ใช้รหัสโครงการจาก REP No. เช่น DKTP69010100001 → KTP
      var pc = {}, best = '';
      out.items.forEach(function (x) { var q = String(x.rep).match(/^D([A-Z]{2,5})\d{6,}$/); if (q) pc[q[1]] = (pc[q[1]] || 0) + 1; });
      Object.keys(pc).forEach(function (q) { if (!best || pc[q] > pc[best]) best = q; });
      if (best) out.fund = best;
    }
    out.months = Object.keys(months).sort();
    out.sum = sumRep(out.items);
    return out;
  }
  function sumRep(items) {
    var t = {n: items.length, cases: 0, claim: 0, paid: 0, notpaid: 0, recall: 0, extra: 0}, seen = {};
    items.forEach(function (x) { if (!seen[x.tran]) { seen[x.tran] = 1; t.cases++; } t.claim += x.claim; t.paid += x.paid; t.notpaid += x.notpaid; t.recall += x.recall; t.extra += x.extra; });
    ['claim', 'paid', 'notpaid', 'recall', 'extra'].forEach(function (x) { t[x] = Math.round(t[x] * 100) / 100; });
    return t;
  }

  /* ---------------- STM (Statement) ---------------- */
  function isStm(wb) {
    var hasSum = false, hasDoc = false;
    wb.SheetNames.forEach(function (n) {
      var rows = rowsOf(wb, n);
      if (/รายงานสรุป|รายละเอียด|รายงานพึงรับ/.test(n)) hasSum = true;
      if (findRow(rows, function (x) { return x.indexOf('เลขที่เอกสาร') === 0; }, 12) >= 0) hasDoc = true;
      if (findRow(rows, function (x) { return x === 'tran_id'; }, 15) >= 0 && findRow(rows, function (x) { return x === 'maininscl'; }, 15) >= 0) hasSum = true;
    });
    return hasSum && hasDoc;
  }
  function docInfo(docNo) {
    var m = String(docNo).match(/(\d{5})_(OP|IP)?([A-Z]{2,5}?)(\d{4})(\d{2})_(\d+)/);
    if (!m) return null;
    return {hcode: m[1], opip: m[2] || '', right: m[3], period: ymd(+m[4], +m[5], 1).slice(0, 7), round: m[6]};
  }
  function parseStm(wb, fileName) {
    var issues = [], docNo = '';
    wb.SheetNames.some(function (n) { var t = label(rowsOf(wb, n), /^เลขที่เอกสาร\s*:?/, 12); var m = t.match(/\d{5}_[A-Z0-9_]+/); if (m) { docNo = m[0]; return true; } return false; });
    if (!docNo) { var fm = String(fileName || '').match(/STM_(\d{5}_[A-Z0-9_]+)/i); if (fm) docNo = fm[1].toUpperCase().replace(/\.XLSX?$/, ''); }
    var info = docInfo(docNo) || {hcode: '', opip: '', right: '', period: '', round: ''};
    if (!docNo) issues.push({lv: 'er', t: 'ไม่พบเลขที่เอกสาร STM'});
    if (docNo && !info.period) issues.push({lv: 'wn', t: 'อ่านงวดจากเลขที่เอกสารไม่ได้: ' + docNo});
    var out = {kind: 'STM', parser: PARSER, file: s(fileName), docNo: docNo, hcode: info.hcode, opip: info.opip, right: info.right, period: info.period,
      round: info.round, fund: (info.right || 'STM') + (info.opip ? '-' + info.opip : ''), fundName: '', reps: [], items: [], total: null, issues: issues};
    out.fundName = (info.right ? info.right + ' ' : 'STM ') + (info.opip === 'OP' ? 'ผู้ป่วยนอก' : info.opip === 'IP' ? 'ผู้ป่วยใน' : '');
    var seenRep = {};
    wb.SheetNames.forEach(function (n) {
      var rows = rowsOf(wb, n), name = s(n);
      // สรุปราย REP
      var hs = findRow(rows, function (x) { return x === 'repno.' || x === 'repno'; }, 20);
      if (hs >= 0 && findRow(rows, function (x) { return x === 'งวด'; }, 20) >= 0) {
        var H = heads(rows, hs, 3), c = {per: col(H, /^งวด$/), rep: col(H, /^REPNO\.?$/i), type: col(H, /^ประเภท$/), cases: col(H, /^ทั้งหมดที่ผ่าน/),
          claim: col(H, /^เรียกเก็บ$/), recv: col(H, /^พึงรับทั้งหมด$/), src: col(H, /^แหล่งข้อมูล$/)};
        if (c.rep < 0 || c.recv < 0) { issues.push({lv: 'wn', t: 'ชีต ' + name + ': ไม่พบคอลัมน์ REP NO. / พึงรับทั้งหมด'}); return; }
        var dup = 0, sheetAppeal = /อุทธรณ์/.test(name);
        for (var i = hs + 3; i < rows.length; i++) {
          var r = rows[i] || [], rep = s(cell(r, c.rep));
          if (!rep || /รวม|#REF|^REPNO/i.test(rep.replace(/\s/g, '')) || /รวม/.test(s(r[0])) || s(cell(r, c.type)) === 'ประเภท') continue;
          var x = {rep: rep, type: clip(cell(r, c.type), 30) || (sheetAppeal ? 'ข้อมูลอุทธรณ์' : 'ข้อมูลปกติ'), stmPer: s(cell(r, c.per)), cases: num(cell(r, c.cases)),
            claim: num(cell(r, c.claim)), recv: num(cell(r, c.recv)), src: clip(cell(r, c.src), 20)};
          var key = [x.rep, /อุทธรณ์/.test(x.type) ? 'A' : 'N', x.stmPer, x.cases, x.claim, x.recv].join('|');
          if (seenRep[key] && seenRep[key] !== name) { dup++; continue; }   // แถวเดียวกันที่ซ้ำในอีกชีต (เช่น ชีตสรุปอุทธรณ์แยก) ไม่นับซ้ำ
          seenRep[key] = name; out.reps.push(x);
        }
        if (dup) issues.push({lv: 'in', t: 'ชีต ' + name + ': ข้ามแถวสรุปที่ซ้ำกับชีตอื่น ' + dup + ' แถว (ไม่นับซ้ำ)'});
        return;
      }
      // รายละเอียดรายราย
      var hd = findRow(rows, function (x) { return x === 'tran_id'; }, 20);
      if (hd >= 0) {
        var Hd = heads(rows, hd, 3), d = {rep: col(Hd, /^REP$/i), tran: col(Hd, /^TRAN_ID$/i), svc: col(Hd, /^วันเข้ารักษา/), right: col(Hd, /^MAININSCL$/i),
          proj: col(Hd, /^PROJCODE$/i), claim: col(Hd, /^เรียกเก็บ$/), paid: col(Hd, /^ยอดชดเชยทั้งสิ้น$/)};
        if (d.paid < 0) { issues.push({lv: 'wn', t: 'ชีต ' + name + ': ไม่พบคอลัมน์ ยอดชดเชยทั้งสิ้น'}); return; }
        var kind = /อุทธรณ์/.test(name + ' ' + label(rows, /^ข้อมูลอุทธรณ์/, 12)) || rows.slice(0, 12).some(function (r) { return /^ข้อมูลอุทธรณ์/.test(s((r || [])[0])); }) ? 'อุทธรณ์' : 'ปกติ';
        var op = /IP/.test(name) ? 'IP' : /OP/.test(name) ? 'OP' : info.opip;
        for (var j = hd + 3; j < rows.length; j++) {
          var q = rows[j] || [], tr = s(cell(q, d.tran)), rp = s(cell(q, d.rep));
          if (!tr || /#REF|รวม/i.test(tr + rp)) continue;
          out.items.push({rep: rp, tran: tr, svc: toDate(cell(q, d.svc)), right: clip(cell(q, d.right), 10).toUpperCase(), proj: clip(cell(q, d.proj), 20),
            claim: num(cell(q, d.claim)), paid: num(cell(q, d.paid)), kind: kind, opip: op});
        }
        return;
      }
      // รายงานพึงรับ (ยอดรวมไว้ตรวจ) — รวมทุกตาราง (ปกติ/อุทธรณ์) ทุกชีต
      if (/พึงรับ/.test(name)) {
        var hs = [];
        for (var q = 0; q < rows.length; q++) if ((rows[q] || []).map(k).indexOf('จ่ายชดเชย') >= 0) hs.push(q);
        hs.forEach(function (hp, bi) {
          var end = bi + 1 < hs.length ? hs[bi + 1] : rows.length, jc = (rows[hp] || []).map(k).indexOf('จ่ายชดเชย'), got = null, t = 0;
          for (var z = hp + 1; z < end; z++) {
            var rr = rows[z] || [];
            if (rr.some(function (v) { return s(v) === 'รวม'; })) { got = num(rr.filter(function (v) { return s(v) !== ''; }).pop()); break; }
            t += num(rr[jc]);
          }
          out.total = Math.round(((out.total || 0) + (got != null ? got : t)) * 100) / 100;
        });
      }
    });
    if (!out.reps.length && out.items.length) {   // ไม่มีชีตสรุป → สรุปจากรายละเอียด
      var g = {}; out.items.forEach(function (x) { var key = x.rep + '|' + x.kind; g[key] = g[key] || {rep: x.rep, type: x.kind === 'อุทธรณ์' ? 'ข้อมูลอุทธรณ์' : 'ข้อมูลปกติ', stmPer: '', cases: 0, claim: 0, recv: 0, src: ''};
        g[key].cases++; g[key].claim += x.claim; g[key].recv += x.paid; });
      out.reps = Object.keys(g).map(function (x) { g[x].claim = Math.round(g[x].claim * 100) / 100; g[x].recv = Math.round(g[x].recv * 100) / 100; return g[x]; });
      issues.push({lv: 'in', t: 'ไม่พบชีตรายงานสรุป — สรุปยอดจากรายละเอียดรายราย'});
    }
    if (!out.reps.length) issues.push({lv: 'er', t: 'ไม่พบข้อมูลในไฟล์ STM'});
    var recv = out.reps.reduce(function (a, x) { return a + x.recv; }, 0);
    out.sum = {reps: out.reps.length, items: out.items.length, cases: out.reps.reduce(function (a, x) { return a + x.cases; }, 0),
      claim: Math.round(out.reps.reduce(function (a, x) { return a + x.claim; }, 0) * 100) / 100, recv: Math.round(recv * 100) / 100};
    var recvNormal = out.reps.filter(function (x) { return !/อุทธรณ์/.test(x.type); }).reduce(function (a, x) { return a + x.recv; }, 0);
    out.sum.recvAppeal = Math.round((recv - recvNormal) * 100) / 100;
    if (out.total != null && Math.abs(out.total - out.sum.recv) > 1 && Math.abs(out.total - recvNormal) > 1) issues.push({lv: 'wn', t: 'ยอดรวมรายงานพึงรับ (' + out.total + ') ไม่เท่ายอดรวมรายงานสรุป (' + out.sum.recv + ')'});
    return out;
  }

  /* ---------- รายงานสรุปการขอเบิกชดเชย รายบุคคล (เช่น อปท. ฟอกเลือด LGO-HD70-M01) = ยอดจ่ายจริง เก็บเป็น STM ---------- */
  function isPay(wb) {
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var rows = rowsOf(wb, wb.SheetNames[i]), h = findRow(rows, function (x) { return x.indexOf('จ่ายชดเชยสุทธิ') === 0; }, 30);
      if (h >= 0 && (rows[h] || []).map(k).indexOf('งวด') >= 0) return wb.SheetNames[i];
    }
    return '';
  }
  /** 'LGO-HD70-M01' → กองทุน LGO-HD, เดือนที่ 1 ของปีงบ 2570 = 2026-10 */
  function payInfo(code) {
    var m = String(code).toUpperCase().match(/^([A-Z]+)[-_]?([A-Z]*?)(\d{2})[-_]?M(\d{2})/);
    if (!m || +m[4] < 1 || +m[4] > 12) return null;
    var fyBE = 2500 + +m[3], mo = (+m[4] + 8) % 12 + 1, y = fyBE - 543 - (mo >= 10 ? 1 : 0);
    return {right: m[1], fund: m[1] + (m[2] ? '-' + m[2] : ''), period: y + '-' + pad(mo)};
  }
  function parsePay(wb, fileName, sheet) {
    var rows = rowsOf(wb, sheet), issues = [];
    var hi = findRow(rows, function (x) { return x.indexOf('จ่ายชดเชยสุทธิ') === 0; }, 30), H = heads(rows, hi, 1);
    var c = {per: col(H, /^งวด$/), type: col(H, /^ประเภทผู้ป่วย/), svc: col(H, /^วันที่/), paid: col(H, /^จ่ายชดเชยสุทธิ/), note: col(H, /^หมายเหตุ/)};
    var out = {kind: 'STM', parser: PARSER, file: s(fileName), docNo: '', hcode: label(rows, /^รหัสหน่วยบริการ\s*:?/, hi), opip: '', right: '', period: '', round: '',
      fund: '', fundName: '', reps: [], items: [], total: null, issues: issues};
    var codes = {}, ops = {}, months = {};
    for (var i = hi + 1; i < rows.length; i++) {
      var r = rows[i] || [], per = s(cell(r, c.per)), paid = cell(r, c.paid);
      if (!per || /รวม/.test(per + s(r[0])) || s(paid) === '') continue;
      var t = s(cell(r, c.type)), op = /นอก/.test(t) ? 'OP' : /ใน/.test(t) ? 'IP' : '';
      var it = {rep: per, tran: '', svc: toDate(cell(r, c.svc)), right: '', proj: '', claim: 0, paid: num(paid), kind: 'ปกติ', opip: op};
      codes[per] = (codes[per] || 0) + 1; if (op) ops[op] = 1; if (it.svc) months[it.svc.slice(0, 7)] = 1;
      out.items.push(it);
    }
    var list = Object.keys(codes);
    out.docNo = list.length === 1 ? list[0] : list.join('+').slice(0, 60);
    if (list.length > 1) issues.push({lv: 'wn', t: 'มีหลายงวดในไฟล์เดียว: ' + list.join(', ')});
    var info = payInfo(list[0] || '');
    if (info) { out.right = info.right; out.fund = info.fund; out.period = info.period; }
    else {
      var ms = Object.keys(months).sort(); out.period = ms[ms.length - 1] || '';
      out.fund = (String(list[0] || 'PAY').toUpperCase().match(/^[A-Z]+/) || ['PAY'])[0];
      if (list.length) issues.push({lv: 'wn', t: 'อ่านเดือนจากงวด ' + list[0] + ' ไม่ได้ — ใช้เดือนรับบริการล่าสุดแทน'});
    }
    var opList = Object.keys(ops); out.opip = opList.length === 1 ? opList[0] : '';
    out.fundName = (out.right === 'LGO' ? 'อปท.' : out.right) + (/HD/.test(out.fund) ? ' ฟอกเลือด' : '') + (out.opip === 'OP' ? ' ผู้ป่วยนอก' : out.opip === 'IP' ? ' ผู้ป่วยใน' : '');
    out.round = list.join(', ');
    list.forEach(function (code) {
      var its = out.items.filter(function (x) { return x.rep === code; }), v = its.reduce(function (a, x) { return a + x.paid; }, 0);
      out.reps.push({rep: code, type: 'ข้อมูลปกติ', stmPer: code, cases: its.length, claim: 0, recv: Math.round(v * 100) / 100, src: 'รายบุคคล'});
    });
    if (!out.items.length) issues.push({lv: 'er', t: 'ไม่พบรายการในรายงานสรุปการขอเบิกชดเชย'});
    out.sum = {reps: out.reps.length, items: out.items.length, cases: out.items.length, claim: 0,
      recv: Math.round(out.reps.reduce(function (a, x) { return a + x.recv; }, 0) * 100) / 100};
    out.months = Object.keys(months).sort();
    return out;
  }

  /* ---------- รายงานการโอนเงินงบกองทุน (Smart Money Transfer: smt.nhso.go.th › Export Excel) = เงินที่โอนเข้าบัญชีจริง ---------- */
  function smtHead(rows) { return findRow(rows, function (x) { return x === 'วันที่โอน'; }, 30); }
  function isSmt(wb) {
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var rows = rowsOf(wb, wb.SheetNames[i]), h = smtHead(rows);
      if (h >= 0 && (rows[h] || []).map(k).some(function (x) { return x.indexOf('เงินโอนเข้าบัญชี') === 0; })) return wb.SheetNames[i];
    }
    return '';
  }
  /** เลขงวดของ SMT → คีย์จับคู่ (ตัดคำว่า อุทธรณ์ ท้ายเลข) เช่น '6911_OP_02_อุทธรณ์' → '6911_OP_02' */
  function smtKey(doc) { return s(doc).toUpperCase().replace(/[\s_\-]*อุทธรณ์$/, '').replace(/\s+/g, ' '); }
  /** เลขที่เอกสาร STM → เลขงวดแบบ SMT (เดาจากรูปแบบ) เช่น '11166_IPUCS256911_06' → '6911_IP_06' */
  function stmToSmt(docNo) {
    var m = String(docNo || '').match(/^\d{5}_(OP|IP)UCS\d{2}(\d{2})(\d{2})_(\d+)$/);   // เฉพาะสิทธิ UC (SMT เป็นเงินของ สปสช.)
    return m ? m[2] + m[3] + '_' + m[1] + '_' + ('0' + (+m[4])).slice(-2) : '';
  }
  function parseSmt(wb, fileName, sheet) {
    var rows = rowsOf(wb, sheet), issues = [], hi = smtHead(rows), H = heads(rows, hi, 1);
    var c = {seq: col(H, /^ลำดับ/), date: col(H, /^วันที่โอน/), batch: col(H, /^batch/i), doc: col(H, /^งวด/), acct: col(H, /^รหัสผังบัญชี/),
      fund: col(H, /^กองทุน$/), sub: col(H, /^กองทุนย่อย/), amt: col(H, /^จำนวนเงิน$/), hold: col(H, /^ชะลอ/), deduct: col(H, /^รายการหัก/),
      guar: col(H, /^หลักประกัน/), tax: col(H, /^ภาษี$/), net: col(H, /^คงเหลือ$/), wait: col(H, /รอหักกลบ/), bank: col(H, /^เงินโอนเข้าบัญชี/)};
    ['date', 'doc', 'amt', 'net'].forEach(function (x) { if (c[x] < 0) issues.push({lv: 'er', t: 'ไม่พบคอลัมน์ ' + x + ' ในรายงานการโอนเงิน (SMT)'}); });
    var hc = '', from = '', to = '';
    for (var i = 0; i < hi; i++) (rows[i] || []).forEach(function (v) {
      var t = s(v), m = t.match(/หน่วยบริการ\s*(\d{5})/); if (m && !hc) hc = m[1];
      m = t.match(/ตั้งแต่\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*ถึง\s*(\d{1,2}\/\d{1,2}\/\d{4})/); if (m) { from = toDate(m[1]); to = toDate(m[2]); }
    });
    var out = {kind: 'SMT', parser: PARSER, file: s(fileName), fund: 'SMT', fundName: 'เงินโอนจริง (SMT)', hcode: hc, from: from, to: to, items: [], total: null, issues: issues};
    var last = {seq: '', date: '', batch: ''}, nums = ['amt', 'hold', 'deduct', 'guar', 'tax', 'net', 'wait', 'bank'];
    for (i = hi + 1; i < rows.length; i++) {
      var r = rows[i] || [], first = s(r[0]);
      if (/^รวม/.test(first) || (!first && /^รวม/.test(s(cell(r, c.doc))))) {
        out.total = {}; nums.forEach(function (x) { out.total[x] = num(cell(r, c[x])); }); continue;
      }
      var doc = s(cell(r, c.doc)); if (!doc && s(cell(r, c.amt)) === '') continue;
      var seq = s(cell(r, c.seq)).replace(/\.0+$/, ''), dt = toDate(cell(r, c.date)), bt = s(cell(r, c.batch));
      if (seq) last = {seq: seq, date: dt, batch: bt};   // แถวต่อของ batch เดิม (เซลล์ merge ว่าง) ใช้ค่าบรรทัดบน
      else { if (dt) last.date = dt; if (bt) last.batch = bt; }
      var it = {seq: last.seq, date: last.date, batch: last.batch, doc: doc, key: smtKey(doc), acct: s(cell(r, c.acct)), fund: s(cell(r, c.fund)), sub: s(cell(r, c.sub))};
      nums.forEach(function (x) { it[x] = num(cell(r, c[x])); });
      if (!it.date) { issues.push({lv: 'wn', t: 'แถว ' + (i + 1) + ': อ่านวันที่โอนไม่ได้ (' + s(cell(r, c.date)) + ')'}); continue; }
      out.items.push(it);
    }
    var sum = {n: out.items.length, batches: 0}, bs = {}, months = {};
    nums.forEach(function (x) { sum[x] = Math.round(out.items.reduce(function (a, y) { return a + y[x]; }, 0) * 100) / 100; });
    out.items.forEach(function (y) { bs[y.date + '|' + y.batch + '|' + y.seq] = 1; months[y.date.slice(0, 7)] = 1; });
    sum.batches = Object.keys(bs).length; out.sum = sum; out.months = Object.keys(months).sort();
    if (!from && out.items.length) { var ds = out.items.map(function (y) { return y.date; }).sort(); out.from = ds[0]; out.to = ds[ds.length - 1]; }
    if (!out.items.length) issues.push({lv: 'er', t: 'ไม่พบรายการโอนเงินในไฟล์ SMT'});
    if (out.total) ['amt', 'net', 'bank'].forEach(function (x) { if (Math.abs(out.total[x] - sum[x]) > 1) issues.push({lv: 'wn', t: 'ยอดรวม ' + x + ' ในไฟล์ (' + out.total[x] + ') ไม่เท่าผลรวมรายการ (' + sum[x] + ')'}); });
    if (Math.abs(sum.net - sum.bank) > 1) issues.push({lv: 'wn', t: 'ยอดคงเหลือรวม (' + sum.net + ') ไม่เท่าเงินโอนเข้าบัญชีรวม (' + sum.bank + ')'});
    return out;
  }

  /* ---------- ไฟล์รูปแบบอื่น: ผู้ใช้เลือกคอลัมน์เอง ---------- */
  var PERSONAL = /^(HN|AN|PID|CID)$|VCTID|เลขบัตร|บัตรประชาชน|ชื่อ|สกุล|ที่อยู่|โทร/i;   // คอลัมน์ข้อมูลส่วนบุคคล: ไม่ให้เลือก ไม่อ่าน
  function guessHead(rows) {
    var best = -1, bn = 0;
    for (var i = 0; i < Math.min(rows.length, 40); i++) {
      var n = (rows[i] || []).filter(function (v) { var t = s(v); return t && isNaN(Number(t.replace(/,/g, ''))); }).length;
      if (n > bn) { bn = n; best = i; }
    }
    return best;
  }
  /** หัวคอลัมน์ที่เลือกได้: [{i, name}] (ตัดคอลัมน์ข้อมูลส่วนบุคคลออก) */
  function mapCols(wb, sheet, head) {
    var r = rowsOf(wb, sheet)[head] || [], out = [];
    for (var j = 0; j < r.length; j++) { var n = s(r[j]); if (n && !PERSONAL.test(n.replace(/\s+/g, ''))) out.push({i: j, name: n}); }
    return out;
  }
  /** เดาการจับคู่จากชื่อหัวคอลัมน์ */
  function mapGuess(wb, sheet) {
    sheet = sheet || wb.SheetNames.filter(function (n) { return rowsOf(wb, n).length > 1; })[0] || wb.SheetNames[0];
    var head = guessHead(rowsOf(wb, sheet)), cols = mapCols(wb, sheet, head);
    function pick(re, not) { for (var x = 0; x < cols.length; x++) { var t = cols[x].name.replace(/\s+/g, ''); if (re.test(t) && !(not && not.test(t))) return cols[x].i; } return -1; }
    var c = {svc: pick(/วันที่(รับบริการ|เข้ารักษา|ฟอก|ให้บริการ)|^วันที่$|date/i),
      amt: pick(/สุทธิ|จ่ายจริง|รับจริง|ได้รับ|ชดเชย|ยอดจ่าย|พึงรับ|ยอดโอน|โอนเงิน|จำนวนเงิน/, /ไม่ชดเชย|^รอบ|^งวด|วันที่/),
      claim: pick(/เรียกเก็บ|ขอเบิก|ยอดเบิก|^เบิก/, /^รายการ/), per: pick(/^งวด|^รอบ|เลขที่เอกสาร|^STM/i), tran: pick(/^(transid|tran_id|tranid)$/i), item: pick(/^รายการ/)};
    if (c.svc < 0) c.svc = pick(/วันที่/);
    return {sheet: sheet, head: head, kind: c.tran >= 0 ? 'REP' : 'STM', fund: '', period: '', cols: c};
  }
  /** ลายมือชื่อหัวตาราง ไว้จำการจับคู่ (ไม่มีชื่อคอลัมน์ข้อมูลส่วนบุคคล) */
  function mapSig(wb, m) { return s(m.sheet) + '|' + mapCols(wb, m.sheet, m.head).map(function (c) { return c.name; }).join('|'); }
  /** หาการจับคู่ที่เคยบันทึกไว้ (maps = {sig: {kind, fund, cols}}) */
  function mapFind(wb, maps) {
    if (!maps) return null;
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var g = mapGuess(wb, wb.SheetNames[i]), m = maps[mapSig(wb, g)];
      if (m) return {sheet: g.sheet, head: g.head, kind: m.kind, fund: m.fund, period: '', cols: Object.assign({}, m.cols)};
    }
    return null;
  }
  /** อ่านตามการจับคู่ m = {sheet, head, kind:'STM'|'REP', fund, period:'yyyy-MM', cols:{svc, amt, claim, per, tran, item}} */
  function parseMapped(wb, fileName, m) {
    var rows = rowsOf(wb, m.sheet), c = m.cols || {}, issues = [], hr = rows[m.head] || [];
    ['svc', 'amt', 'claim', 'per', 'tran', 'item'].forEach(function (x) { if (c[x] >= 0 && PERSONAL.test(s(hr[c[x]]).replace(/\s+/g, ''))) c[x] = -1; });
    var fund = s(m.fund).toUpperCase().replace(/[^A-Z0-9\-_]/g, '').slice(0, 20);
    var base = {parser: PARSER, file: s(fileName), fund: fund, fundName: '', round: '', issues: issues, mapped: true};
    if (!fund) issues.push({lv: 'er', t: 'ต้องใส่รหัสกองทุน (A-Z, 0-9, -)'});
    if (c.amt < 0) issues.push({lv: 'er', t: 'ต้องเลือกคอลัมน์จำนวนเงิน'});
    if (m.kind === 'REP' && c.tran < 0) issues.push({lv: 'er', t: 'แบบเรียกเก็บรายราย ต้องเลือกคอลัมน์ Trans ID'});
    if (c.svc < 0 && !m.period) issues.push({lv: 'er', t: 'ต้องเลือกคอลัมน์วันที่ หรือระบุเดือน'});
    var items = [], months = {}, pers = {};
    for (var i = m.head + 1; i < rows.length; i++) {
      var r = rows[i] || [], amt = cell(r, c.amt);
      if (s(amt) === '' || isNaN(Number(s(amt).replace(/,/g, '')))) continue;
      if (/รวม/.test(s(r[0]) + s(r[1]))) continue;
      var svc = toDate(cell(r, c.svc)), per = s(cell(r, c.per)).slice(0, 40);
      if (svc) months[svc.slice(0, 7)] = 1;
      if (per) pers[per] = 1;
      items.push({svc: svc, per: per, amt: num(amt), claim: c.claim >= 0 ? num(cell(r, c.claim)) : 0, tran: s(cell(r, c.tran)).slice(0, 40), item: clip(cell(r, c.item), 120)});
    }
    if (!items.length) issues.push({lv: 'er', t: 'ไม่พบแถวที่มีจำนวนเงิน — ตรวจแถวหัวตารางและคอลัมน์จำนวนเงิน'});
    var ms = Object.keys(months).sort(), pl = Object.keys(pers);
    if (m.kind === 'REP') {
      var out = Object.assign({kind: 'REP', items: []}, base);
      items.forEach(function (x, n) {
        if (!x.tran) return;
        out.items.push({rep: x.per, tran: x.tran, seq: String(n + 1), right: '', svc: x.svc || (m.period ? m.period + '-01' : ''), item: x.item, claim: x.claim || x.amt, paid: x.amt,
          notpaid: 0, extra: 0, recall: 0, status: x.amt > 0 ? 'ชดเชย' : '', code: '', reason: '', stmNote: ''});
      });
      if (m.period) ms = [m.period];
      out.months = ms; out.sum = sumRep(out.items);
      return out;
    }
    var info = payInfo(pl[0] || '');
    var o = Object.assign({kind: 'STM', docNo: '', hcode: '', opip: '', right: '', period: '', reps: [], items: [], total: null}, base);
    o.period = m.period || (info && info.period) || ms[ms.length - 1] || '';
    if (!o.period) issues.push({lv: 'er', t: 'ระบุเดือนของยอดนี้ไม่ได้ — กรุณาเลือกเดือน'});
    // เลขอ้างอิงไม่ซ้ำข้ามกองทุน/เดือน: นำเข้าไฟล์เดิมซ้ำ = แทนที่ของเดิม
    o.docNo = (fund + '-' + o.period + '-' + (pl.length ? pl.join('+') : String(fileName || '').replace(/\.[^.]+$/, ''))).replace(/[^\w\-+ ก-๙]/g, '').slice(0, 60);
    o.round = pl.join(', ');
    var g = {};
    items.forEach(function (x) { var k2 = x.per || o.docNo; g[k2] = g[k2] || {rep: k2, type: 'ข้อมูลปกติ', stmPer: x.per, cases: 0, claim: 0, recv: 0, src: 'จับคู่เอง'};
      g[k2].cases++; g[k2].claim += x.claim; g[k2].recv += x.amt;
      o.items.push({rep: k2, tran: x.tran, svc: x.svc, right: '', proj: '', claim: x.claim, paid: x.amt, kind: 'ปกติ', opip: ''}); });
    o.reps = Object.keys(g).map(function (k2) { g[k2].claim = Math.round(g[k2].claim * 100) / 100; g[k2].recv = Math.round(g[k2].recv * 100) / 100; return g[k2]; });
    o.sum = {reps: o.reps.length, items: o.items.length, cases: o.items.length, claim: Math.round(o.reps.reduce(function (a, x) { return a + x.claim; }, 0) * 100) / 100,
      recv: Math.round(o.reps.reduce(function (a, x) { return a + x.recv; }, 0) * 100) / 100};
    o.months = ms;
    return o;
  }

  /** อ่านไฟล์ — คืน {kind:'REP'|'STM'|'', ...} */
  function parse(wb, fileName) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return {kind: '', file: s(fileName), issues: [{lv: 'er', t: 'ไฟล์ว่าง'}]};
    var rs = isRep(wb);
    if (rs) return parseRep(wb, fileName, rs);
    if (isStm(wb)) return parseStm(wb, fileName);
    var ps = isPay(wb);
    if (ps) return parsePay(wb, fileName, ps);
    var ms = isSmt(wb);
    if (ms) return parseSmt(wb, fileName, ms);
    return {kind: '', file: s(fileName), issues: [{lv: 'er', t: 'ไม่รู้จักรูปแบบไฟล์ (รองรับ REP แบบ INDIVIDUAL, STM, รายงานสรุปการขอเบิกชดเชยรายบุคคล และรายงานการโอนเงิน SMT ของ สปสช.)'}]};
  }

  return {PARSER: PARSER, parse: parse, toDate: toDate, num: num, fy: fy, thMonth: thMonth, heads: heads, docInfo: docInfo, payInfo: payInfo, smtKey: smtKey, stmToSmt: stmToSmt, mapGuess: mapGuess, mapCols: mapCols, mapSig: mapSig, mapFind: mapFind, parseMapped: parseMapped, TH_M: TH_M};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FT;
