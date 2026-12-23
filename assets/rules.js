// Source selection under the 2569 guideline, clause 9 (regional case). No DOM code here.
const PROVINCES = ['บึงกาฬ', 'หนองคาย', 'สกลนคร', 'นครพนม']; // index 0 = site province

const num = v => (v === '' || v === null || v === undefined || !isFinite(+v) || +v < 0) ? null : +v;

// prices: [BuengKan, NongKhai, SakonNakhon, NakhonPhanom] (null = not published)
// entry:  { transport: {idx: value}, manual: bool, mSource, mPrice, mTransport, reason }
function evaluate(prices, entry = {}, ctx = {}) {
  const transport = entry.transport || {};
  if (entry.manual) {
    const price = num(entry.mPrice);
    const ok = price !== null && (entry.mSource || '').trim() && (entry.reason || '').trim();
    return {
      status: ok ? 'manual' : 'pending', price, source: (entry.mSource || '').trim(),
      transport: num(entry.mTransport), clause: ctx.clause95 ? '9.5' : 'สืบราคา (9.3.3 / 9.3.4 / 9.5)', candidates: [],
      message: ok ? '' : 'กรอกแหล่งที่สืบ ราคา และเหตุผลความจำเป็น'
    };
  }
  const far = !!ctx.use934 && num(ctx.distance) > 80;
  const has = i => prices[i] !== null && prices[i] !== undefined;
  if (has(0) && !far) {
    return { status: 'ok', idx: 0, source: PROVINCES[0], price: prices[0], transport: num(transport[0]), clause: '9.3.1', candidates: [0] };
  }
  const candidates = [0, 1, 2, 3].filter(i => has(i) && (far || i > 0));
  const clause = far ? '9.3.4' : '9.3.2';
  if (!candidates.length) {
    return { status: 'survey', price: null, source: '', clause: '9.3.3', candidates, message: 'ไม่มีราคาเผยแพร่ ต้องสืบราคาเอง' };
  }
  if (candidates.length === 1) {
    const i = candidates[0];
    return { status: 'ok', idx: i, source: PROVINCES[i], price: prices[i], transport: num(transport[i]), clause, candidates };
  }
  const missing = candidates.filter(i => num(transport[i]) === null);
  if (missing.length) {
    return { status: 'pending', price: null, source: '', clause, candidates, message: 'รอกรอกค่าขนส่ง: ' + missing.map(i => PROVINCES[i]).join(', ') };
  }
  const total = i => prices[i] + num(transport[i]);
  const best = candidates.reduce((a, b) => total(b) < total(a) - 1e-9 ? b : a);
  return { status: 'ok', idx: best, source: PROVINCES[best], price: prices[best], transport: num(transport[best]), clause, candidates };
}

function isNatural(code, name) {
  const cat = code.slice(0, 2);
  if (code.startsWith('X')) return /(หิน|ทราย|ดินถม|ดินลูกรัง|ลูกรัง|กรวด)/.test(name) && !/(กระดาษทราย|ใยหิน)/.test(name);
  return (cat === '16' || cat === '17') && /(หิน|ทราย|ดิน|ลูกรัง|กรวด)/.test(name);
}
