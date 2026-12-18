// ตัวอ่านไฟล์ — สำเนาเดียวกับ parse.js ของหน้าเว็บ (แก้ที่ parse.js แล้วคัดลอกมาวางที่นี่)
/* FundTrack — ตัวอ่านไฟล์ REP / STM ของ สปสช. (ใช้ร่วมกัน: หน้าเว็บ = parse.js, GAS = Parse.gs ไฟล์เดียวกัน)
 * รับ wb = {SheetNames:[...], Sheets:{ชื่อชีต:{__rows:[[...],...]}}} + ชื่อไฟล์
 * ไม่อ่านคอลัมน์ HN / AN / PID / ชื่อ-สกุล — ข้อมูลที่ส่งออกจากตัวอ่านจึงไม่มีข้อมูลระบุตัวผู้ป่วย
 */
var FT = (function () {
  var PARSER = '1.0.0';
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
    var m = String(fileName || '').match(/REP[_\s-]*individual[_\s-]*([A-Za-z0-9]+)[_\s-]/i) || String(fileName || '').match(/REP[_\s-]+([A-Z]{2,6})[_\s-]/);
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
      if (!it.code && it.recall > 0) { it.code = 'RECALL'; it.reason = 'เรียกคืนเงิน' + (/งวด/.test(stmNote) ? ' (ดูหมายเหตุ STM)' : ''); }
      if (!it.code && it.status === 'ไม่ชดเชย') { it.code = 'NOCODE'; it.reason = it.reason || 'ไม่ระบุสาเหตุ'; }
      if (!it.svc) issues.push({lv: 'wn', t: 'แถว ' + (i + 1) + ': อ่านวันที่รับบริการไม่ได้'});
      else months[it.svc.slice(0, 7)] = 1;
      out.items.push(it);
    }
    if (!out.items.length) issues.push({lv: 'wn', t: 'ไฟล์ REP ไม่มีรายการ'});
    if (issues.length > 20) { var n = issues.length; issues.splice(20); issues.push({lv: 'wn', t: '… และอีก ' + (n - 20) + ' ข้อสังเกต'}); }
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
    wb.SheetNames.forEach(function (n) {
      var rows = rowsOf(wb, n), name = s(n);
      // สรุปราย REP
      var hs = findRow(rows, function (x) { return x === 'repno.' || x === 'repno'; }, 20);
      if (hs >= 0 && findRow(rows, function (x) { return x === 'งวด'; }, 20) >= 0) {
        var H = heads(rows, hs, 3), c = {per: col(H, /^งวด$/), rep: col(H, /^REPNO\.?$/i), type: col(H, /^ประเภท$/), cases: col(H, /^ทั้งหมดที่ผ่าน/),
          claim: col(H, /^เรียกเก็บ$/), recv: col(H, /^พึงรับทั้งหมด$/), src: col(H, /^แหล่งข้อมูล$/)};
        if (c.rep < 0 || c.recv < 0) { issues.push({lv: 'wn', t: 'ชีต ' + name + ': ไม่พบคอลัมน์ REP NO. / พึงรับทั้งหมด'}); return; }
        for (var i = hs + 3; i < rows.length; i++) {
          var r = rows[i] || [], rep = s(cell(r, c.rep));
          if (!rep || /รวม|#REF|^REPNO/i.test(rep.replace(/\s/g, '')) || /รวม/.test(s(r[0])) || s(cell(r, c.type)) === 'ประเภท') continue;
          out.reps.push({rep: rep, type: clip(cell(r, c.type), 30) || 'ข้อมูลปกติ', stmPer: s(cell(r, c.per)), cases: num(cell(r, c.cases)),
            claim: num(cell(r, c.claim)), recv: num(cell(r, c.recv)), src: clip(cell(r, c.src), 20)});
        }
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
      // รายงานพึงรับ (ยอดรวมไว้ตรวจ)
      if (/พึงรับ/.test(name)) {
        var hp = findRow(rows, function (x) { return x === 'จ่ายชดเชย'; }, 20);
        if (hp >= 0) {
          var jc = (rows[hp] || []).map(k).indexOf('จ่ายชดเชย');
          for (var z = hp + 1; z < rows.length; z++) { var rr = rows[z] || []; if (rr.some(function (v) { return s(v) === 'รวม'; })) { var last = rr.filter(function (v) { return s(v) !== ''; }).pop(); out.total = num(last); break; } }
          if (out.total == null) { var t = 0; for (var y = hp + 1; y < rows.length; y++) t += num((rows[y] || [])[jc]); out.total = Math.round(t * 100) / 100; }
        }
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
    if (out.total != null && Math.abs(out.total - out.sum.recv) > 1 && Math.abs(out.total - recvNormal) > 1) issues.push({lv: 'wn', t: 'ยอดรวมรายงานพึงรับ (' + out.total + ') ไม่เท่ายอดรวมรายงานสรุป (' + out.sum.recv + ')'});
    return out;
  }

  /** อ่านไฟล์ — คืน {kind:'REP'|'STM'|'', ...} */
  function parse(wb, fileName) {
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return {kind: '', file: s(fileName), issues: [{lv: 'er', t: 'ไฟล์ว่าง'}]};
    var rs = isRep(wb);
    if (rs) return parseRep(wb, fileName, rs);
    if (isStm(wb)) return parseStm(wb, fileName);
    return {kind: '', file: s(fileName), issues: [{lv: 'er', t: 'ไม่รู้จักรูปแบบไฟล์ (รองรับ REP แบบ INDIVIDUAL และ STM ของ สปสช.)'}]};
  }

  return {PARSER: PARSER, parse: parse, toDate: toDate, num: num, fy: fy, thMonth: thMonth, heads: heads, docInfo: docInfo, TH_M: TH_M};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = FT;
