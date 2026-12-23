const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => v === null || v === undefined ? '–' : v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const CATEGORIES = ['วัสดุเทหล่อกับที่', 'วัสดุก่อ', 'ชิ้นส่วนโครงสร้างสำเร็จรูป', 'วัสดุชิ้นส่วนหน้าตัดรูปต่างๆ', 'วัสดุท่อ', 'วัสดุลวดตาข่าย มุ้งลวด ลวดหนาม', 'วัสดุฉนวน', 'วัสดุแผ่นซ้อนทับ', 'วัสดุแผ่นแข็ง', 'วัสดุตกแต่งผิว', 'วัสดุไม้', 'วัสดุฉาบผิว', 'วัสดุขัดผิว', 'วัสดุชิ้นส่วนสำเร็จรูป', 'วัสดุผลิตภัณฑ์', 'วัสดุผสมคอนกรีต', 'วัสดุถม/รองพื้น', 'วัสดุและอุปกรณ์งานประปา', 'วัสดุและอุปกรณ์งานสุขาภิบาล', 'วัสดุและอุปกรณ์งานไฟฟ้า', 'เครื่องสุขภัณฑ์'];
const STORE = 'seka-price-v1';
const FIELDS = ['workType', 'distance', 'budget', 'project', 'site'];

let state = { picked: {}, form: {}, opt934: false, month: null };
try { state = Object.assign(state, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { /* start fresh */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } };

let rows = [];          // [code, name, unit, p0..p3] of the chosen month
let byCode = new Map();
let published = {};

const ctx = code => ({ distance: $('#distance').value, use934: state.opt934, natural: !!code && isNatural(code, byCode.get(code)?.[1] ?? state.picked[code]?.name ?? '') });
const pricesOf = code => { const r = byCode.get(code); return r ? r.slice(3, 7) : [null, null, null, null]; };
const thaiDate = iso => iso ? new Date(iso).toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' }) : '–';
const monthLabel = key => { const [y, m] = key.split('-'); return MONTHS[+m - 1] + ' ' + y; };

function loadMonth(key) {
  return new Promise((resolve, reject) => {
    if (window.PRICE_DATA && PRICE_DATA[key]) return resolve(PRICE_DATA[key]);
    const s = document.createElement('script');
    s.src = `data/${key}.js?v=${encodeURIComponent(PRICE_INDEX.fetchedAt)}`;
    s.onload = () => resolve(PRICE_DATA[key]);
    s.onerror = () => { s.remove(); reject(new Error('load')); };
    document.head.appendChild(s);
  });
}

async function showMonth(key) {
  state.month = key; save();
  $('#status').textContent = 'กำลังโหลดข้อมูล…';
  try {
    const data = await loadMonth(key);
    if (state.month !== key) return;
    rows = data.rows; published = data.published;
  } catch (e) {
    rows = []; published = {};
    byCode = new Map(); renderTable(); renderPicked();
    $('#status').textContent = 'โหลดข้อมูลเดือนนี้ไม่สำเร็จ ลองรีเฟรชหน้าเว็บ';
    return;
  }
  byCode = new Map(rows.map(r => [r[0], r]));
  $('#noNatural').hidden = rows.some(r => isNatural(r[0], r[1]));
  const ids = [38, 43, 47, 48];
  $('#status').textContent = `ราคาเดือน${monthLabel(key)} · เผยแพร่: ` +
    ids.map((id, i) => `${PROVINCES[i]} ${published[id] ? thaiDate(published[id]) : 'ยังไม่เผยแพร่'}`).join(' · ') +
    ` · ระบบดึงข้อมูลล่าสุด ${thaiDate(PRICE_INDEX.fetchedAt)}`;
  renderTable(); renderPicked();
}

function visibleRows() {
  const words = $('#search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const cat = $('#category').value, filter = $('#filter').value;
  return rows.filter(r =>
    (!cat || r[0].startsWith(cat)) &&
    (filter === 'all' || (filter === 'own') === (r[3] !== null)) &&
    words.every(w => (r[1] + ' ' + r[0]).toLowerCase().includes(w)));
}

function badge(res) {
  if (res.status === 'ok') return `<span class="badge ${res.idx === 0 ? 'ok' : 'alt'}">${esc(res.source)} · ${res.clause}</span>`;
  if (res.status === 'manual') return `<span class="badge alt">สืบราคาเอง</span>`;
  if (res.status === 'survey') return `<span class="badge bad">ต้องสืบเอง · 9.3.3</span>`;
  return `<span class="badge wait">${res.candidates.length ? 'เทียบค่าขนส่ง' : 'รอสืบราคา'} · ${res.clause}</span>`;
}

function renderTable() {
  const list = visibleRows();
  $('#count').textContent = `${list.length.toLocaleString('th-TH')} รายการ`;
  $('#prices tbody').innerHTML = list.length ? list.map(r => {
    const code = r[0], res = state.picked[code] ? judge(code, state.picked[code]) : evaluate(r.slice(3, 7), {}, ctx(code));
    return `<tr class="${state.picked[code] ? 'picked' : ''}">
      <td><input type="checkbox" data-pick="${esc(code)}" ${state.picked[code] ? 'checked' : ''} aria-label="เลือก ${esc(r[1])}"></td>
      <td class="name">${esc(r[1])}</td><td>${esc(r[2])}</td>
      ${[0, 1, 2, 3].map(i => `<td class="num${i === 0 ? ' home' : ''}${res.status === 'ok' && res.idx === i ? ' chosen' : ''}">${money(r[3 + i])}</td>`).join('')}
      <td>${!state.picked[code] && ctx(code).natural ? '<span class="badge wait">ธรรมชาติ · จำนวนมากสืบจากแหล่ง</span>' : badge(res)}</td></tr>`;
  }).join('') : '<tr><td colspan="8" class="empty">ไม่พบรายการ</td></tr>';
}

const itemName = (code, e) => byCode.get(code)?.[1] ?? e.name ?? '';
const itemUnit = (code, e) => byCode.get(code)?.[2] ?? e.unit ?? '';

// Share of the project budget, estimated from the first published price (or the surveyed one).
function budgetShare(code, e) {
  const budget = num($('#budget').value), qty = num(e.qty);
  const price = pricesOf(code).find(p => p !== null) ?? num(e.mPrice);
  return budget > 0 && qty !== null && price !== null ? price * qty / budget * 100 : null;
}

// Quantity decides where the contractor buys: small -> shop in the province (commerce price),
// large -> quarry, factory or major dealer. Natural materials and >= 10% items default to large.
function quantitySize(code, e) {
  if (e.size) return e.size;
  return ctx(code).natural || budgetShare(code, e) >= 10 ? 'large' : 'small';
}

const published934 = code => pricesOf(code).some(p => p !== null);

function effective(code, e = {}) {
  const manual = code.startsWith('X') || quantitySize(code, e) === 'large' || !published934(code);
  return Object.assign({}, e, { manual });
}

const judge = (code, e) => evaluate(pricesOf(code), effective(code, e), Object.assign(ctx(code), { clause95: ctx(code).natural || budgetShare(code, e || {}) >= 10 }));

function notesFor(code, e) {
  const notes = [];
  const pct = budgetShare(code, e), natural = isNatural(code, itemName(code, e)), size = quantitySize(code, e);
  if (pct >= 10) notes.push(`มูลค่าประมาณ ${pct.toFixed(1)}% ของงบ (ตั้งแต่ร้อยละ 10) เข้าเงื่อนไขข้อ 9.5`);
  if (natural) notes.push('วัสดุจากแหล่งธรรมชาติ เข้าเงื่อนไขข้อ 9.5');
  if (size === 'large') notes.push('จำนวนมาก ใช้ราคาจากแหล่งผลิต โรงงาน หรือตัวแทนจำหน่ายรายใหญ่');
  if (size === 'large' && !natural && !(pct >= 10)) notes.push('ยังไม่พบว่าเข้าเงื่อนไขข้อ 9.5 (ตรวจวงเงินและปริมาณ) ให้บันทึกเหตุผลให้คณะกรรมการพิจารณา');
  if (size === 'small' && (natural || pct >= 10)) notes.push('เลือกเป็นจำนวนน้อย ซื้อจากร้านค้าในจังหวัด ให้คณะกรรมการพิจารณา');
  return notes;
}

function resultHtml(code, e) {
  const res = judge(code, e);
  const line = res.status === 'ok' || res.status === 'manual'
    ? `ราคาที่ใช้ <b>${money(res.price)}</b> บาท จาก <b>${esc(res.source)}</b> (${res.clause})`
    : esc(res.message);
  return badge(res) + ' <span>' + line + '</span>' + notesFor(code, e).map(n => `<div class="hint">${esc(n)}</div>`).join('');
}

function renderPicked() {
  const codes = Object.keys(state.picked);
  if (!codes.length) { $('#picked').innerHTML = '<p class="empty">ยังไม่ได้เลือกวัสดุ — ติ๊กช่องหน้ารายการในตารางด้านบน</p>'; return; }
  $('#picked').innerHTML = codes.map(code => {
    const e = state.picked[code], prices = pricesOf(code), isCustom = code.startsWith('X');
    const manual = effective(code, e).manual, size = quantitySize(code, e);
    const res = evaluate(prices, Object.assign({}, e, { manual: false }), ctx(code));
    const field = (f, label, type = 'number', cls = '') =>
      `<label class="${cls}">${label}<input type="${type}" ${type === 'number' ? 'min="0" step="0.01"' : 'maxlength="300"'} data-code="${esc(code)}" data-field="${f}" value="${esc(e[f] ?? '')}"></label>`;
    const trans = !manual ? res.candidates.map(i =>
      `<label>ค่าขนส่งจาก${PROVINCES[i]} (บาท/หน่วย)<small>ราคา ${money(prices[i])}</small><input type="number" min="0" step="0.01" data-code="${esc(code)}" data-trans="${i}" value="${esc(e.transport?.[i] ?? '')}"></label>`).join('') : '';
    return `<article class="item">
      <div class="item-head">
        <div>${isCustom ? '<b>วัสดุเพิ่มเอง</b>' : `<b>${esc(itemName(code, e))}</b> <span class="muted">(${esc(itemUnit(code, e))})</span>`}</div>
        <button type="button" data-remove="${esc(code)}" aria-label="ลบรายการ">ลบ</button>
      </div>
      <div class="form">
        ${isCustom ? field('name', 'ชื่อวัสดุและคุณลักษณะ', 'text', 'wide') + field('unit', 'หน่วย', 'text') : ''}
        ${field('qty', 'ปริมาณโดยประมาณ')}
        ${trans}
      </div>
      ${isCustom ? '' : `<label class="size">ปริมาณที่ต้องซื้อ<select data-code="${esc(code)}" data-field="size">
        <option value="small" ${size === 'small' ? 'selected' : ''}>จำนวนน้อย — ซื้อร้านค้าในจังหวัด (ราคาพาณิชย์)</option>
        <option value="large" ${size === 'large' ? 'selected' : ''}>จำนวนมาก — ซื้อจากแหล่งผลิต โรงงาน หรือยี่ปั๊ว (ต้องสืบราคา)</option></select></label>`}
      ${manual ? `<div class="form">${field('mSource', 'แหล่งที่สืบ (ร้าน/โรงงาน ที่ตั้ง วันที่)', 'text', 'wide')}${field('mPrice', 'ราคาไม่รวม VAT และค่าขนส่ง')}${field('mTransport', 'ค่าขนส่งต่อหน่วย')}${field('reason', 'เหตุผลและความจำเป็น', 'text', 'wide')}</div>` : ''}
      <div class="result" data-result="${esc(code)}">${resultHtml(code, e)}</div>
    </article>`;
  }).join('');
}

function reportData() {
  return Object.entries(state.picked).map(([code, e]) => {
    const res = judge(code, e);
    const done = res.status === 'ok' || res.status === 'manual';
    return { code, e: effective(code, e), res, done, name: itemName(code, e), unit: itemUnit(code, e), prices: pricesOf(code), notes: notesFor(code, e) };
  });
}

const workName = () => $('#workType').selectedOptions[0].text;
const transportNote = () => $('#workType').value === 'building'
  ? 'งานอาคาร: ราคาวัสดุลงในค่างานต้นทุนโดยไม่รวมค่าขนส่ง หากมีเหตุผลความจำเป็นต้องคิดค่าขนส่ง ให้คิดเป็นค่าใช้จ่ายพิเศษตามข้อกำหนด (ปร.3) (ข้อ 9.6)'
  : 'ราคาวัสดุเป็นราคาต้นทุนไม่รวมค่าขนส่ง ค่าขนส่งให้คิดในค่างานต้นทุนต่อหน่วยตามตารางค่าขนส่งของกรมบัญชีกลาง';

function buildReport() {
  const list = reportData();
  const cell = (d, i) => d.prices[i] === null ? '–' : money(d.prices[i]) + (num(d.e.transport?.[i]) !== null ? `<br><small>ขนส่ง ${money(num(d.e.transport[i]))}</small>` : '');
  const reasons = list.filter(d => d.e.manual).map(d => `<li>${esc(d.name)}: ${esc(d.e.reason || '')}</li>`).join('');
  const notes = list.flatMap(d => d.notes.map(n => `<li>${esc(d.name)}: ${esc(n)}</li>`)).join('');
  const sign = role => `<div class="sign">ลงชื่อ ......................................<br>(......................................)<br>${role}</div>`;
  $('#report').innerHTML = `
    <div class="rhead"><img src="assets/logo.png" alt="" width="80" height="80">
      <h2>บันทึกการสืบและกำหนดราคาวัสดุก่อสร้าง</h2><p>เทศบาลตำบลเซกา จังหวัดบึงกาฬ</p></div>
    <p>โครงการ: ${esc($('#project').value || '................................................')}<br>
    สถานที่ก่อสร้าง: ${esc($('#site').value || '................................................')}<br>
    ประเภทงาน: ${esc(workName())} · ระยะถึงศาลากลางจังหวัด: ${esc($('#distance').value || '.........')} กม. · วงเงินงบประมาณ: ${num($('#budget').value) === null ? '.........' : money(num($('#budget').value))} บาท<br>
    ราคาประจำเดือน${monthLabel(state.month)} · พิมพ์วันที่ ${thaiDate(new Date().toISOString())}</p>
    <table><thead><tr><th>ที่</th><th>รายการ</th><th>หน่วย</th><th>ปริมาณ</th><th>บึงกาฬ</th><th>หนองคาย</th><th>สกลนคร</th><th>นครพนม</th><th>ราคาที่ใช้</th><th>แหล่ง / ข้อ</th><th>ค่าขนส่ง/หน่วย</th></tr></thead>
    <tbody>${list.map((d, n) => `<tr><td>${n + 1}</td><td class="name">${esc(d.name)}</td><td>${esc(d.unit)}</td><td>${esc(d.e.qty ?? '')}</td>
      ${[0, 1, 2, 3].map(i => `<td class="num">${cell(d, i)}</td>`).join('')}
      <td class="num"><b>${d.done ? money(d.res.price) : 'ยังไม่สรุป'}</b></td><td>${d.done ? esc(d.res.source) + '<br>' : ''}${esc(d.res.clause)}</td>
      <td class="num">${d.done && d.res.transport !== null ? money(d.res.transport) : '–'}</td></tr>`).join('')}</tbody></table>
    <p>ราคาจากสำนักงานพาณิชย์จังหวัดเป็นราคาเงินสด ไม่รวมภาษีมูลค่าเพิ่มและค่าขนส่ง · ${esc(transportNote())}</p>
    <p>หลักเกณฑ์: แนวทางและวิธีปฏิบัติเกี่ยวกับหลักเกณฑ์การคำนวณราคากลางงานก่อสร้าง (ประกาศ 19 พ.ค. 2569) ข้อ 9</p>
    ${reasons ? `<p><b>เหตุผลและความจำเป็นในการสืบราคา</b></p><ul>${reasons}</ul>` : ''}
    ${notes ? `<p><b>ข้อสังเกตประกอบการพิจารณา</b></p><ul>${notes}</ul>` : ''}
    <div class="signs">${sign('ประธานกรรมการกำหนดราคากลาง')}${sign('กรรมการ')}${sign('กรรมการ')}</div>`;
  return list;
}

function exportCsv() {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ['ที่', 'รหัส', 'รายการ', 'หน่วย', 'ปริมาณ', ...PROVINCES, 'ราคาที่ใช้', 'แหล่ง', 'ข้อ', 'ค่าขนส่ง/หน่วย'];
  const lines = [head, ...reportData().map((d, n) => [n + 1, d.code.startsWith('X') ? '' : d.code, d.name, d.unit, d.e.qty, ...d.prices,
    d.done ? d.res.price : 'ยังไม่สรุป', d.res.source, d.res.clause, d.done ? d.res.transport : ''])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map(l => l.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `ราคาวัสดุ-เซกา-${state.month}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function update934() {
  const far = num($('#distance').value) > 80;
  $('#opt934Box').hidden = !far;
  $('#opt934').checked = state.opt934;
}

function init() {
  if (!window.PRICE_INDEX) { $('#status').textContent = 'ยังไม่มีข้อมูลราคา ให้รันสคริปต์ scripts/fetch-prices.ps1 ก่อน'; return; }
  FIELDS.forEach(f => { if (state.form[f] !== undefined) $('#' + f).value = state.form[f]; });
  const months = PRICE_INDEX.months;
  const current = months.includes(state.month) && state.pinned ? state.month : months[months.length - 1];
  const years = [...new Set(months.map(k => k.slice(0, 4)))].reverse();
  $('#year').innerHTML = years.map(y => `<option>${y}</option>`).join('');
  const fillMonths = (year, want) => {
    const list = months.filter(k => k.startsWith(year));
    $('#month').innerHTML = list.map(k => `<option value="${k}">${MONTHS[+k.slice(5) - 1]}</option>`).join('');
    $('#month').value = list.includes(want) ? want : list[list.length - 1];
  };
  const pick = () => { state.pinned = $('#month').value !== months[months.length - 1]; showMonth($('#month').value); };
  $('#year').value = current.slice(0, 4);
  fillMonths($('#year').value, current);
  $('#year').onchange = () => { fillMonths($('#year').value, $('#year').value + $('#month').value.slice(4)); pick(); };
  $('#month').onchange = pick;
  $('#category').innerHTML = '<option value="">ทุกหมวด</option>' + CATEGORIES.map((c, i) => `<option value="${String(i + 1).padStart(2, '0')}">${c}</option>`).join('');
  ['search', 'category', 'filter'].forEach(id => $('#' + id).addEventListener('input', renderTable));
  FIELDS.forEach(f => $('#' + f).addEventListener('change', () => {
    state.form[f] = $('#' + f).value;
    if (f === 'distance' && !(num($('#distance').value) > 80)) state.opt934 = false;
    save(); update934(); renderTable(); renderPicked();
  }));
  $('#opt934').onchange = () => { state.opt934 = $('#opt934').checked; save(); renderTable(); renderPicked(); };

  $('#prices').addEventListener('change', ev => {
    const code = ev.target.dataset.pick;
    if (!code) return;
    if (ev.target.checked) state.picked[code] = { name: byCode.get(code)[1], unit: byCode.get(code)[2], transport: {} };
    else delete state.picked[code];
    ev.target.closest('tr').classList.toggle('picked', ev.target.checked);
    save(); renderPicked();
  });
  // Typing only refreshes the result line, so the focused input is never rebuilt.
  $('#picked').addEventListener('input', ev => {
    const { code, field, trans } = ev.target.dataset;
    if (!code || field === 'size') return;
    const e = state.picked[code];
    if (field === 'name') e.name = ev.target.value;
    if (trans !== undefined) (e.transport = e.transport || {})[trans] = ev.target.value;
    else e[field] = ev.target.value;
    save();
    ev.target.closest('article').querySelector('[data-result]').innerHTML = resultHtml(code, e);
    renderTable();
  });
  $('#picked').addEventListener('change', ev => {
    const { code, field } = ev.target.dataset;
    // qty can flip the automatic small/large choice, so rebuild once the field is left.
    if (field !== 'size' && field !== 'qty') return;
    if (field === 'size') state.picked[code].size = ev.target.value;
    else if (state.picked[code].size || code.startsWith('X')) return;
    save(); renderPicked(); renderTable();
  });
  $('#picked').addEventListener('click', ev => {
    const code = ev.target.dataset.remove;
    if (!code) return;
    delete state.picked[code];
    save(); renderPicked(); renderTable();
  });
  $('#addManual').onclick = () => { state.picked['X' + Date.now()] = { manual: true, name: '', unit: '' }; save(); renderPicked(); };
  $('#clear').onclick = () => { if (confirm('ล้างรายการในใบสืบราคาทั้งหมด?')) { state.picked = {}; save(); renderPicked(); renderTable(); } };
  $('#print').onclick = () => {
    if (!Object.keys(state.picked).length) return alert('ยังไม่ได้เลือกวัสดุ');
    const open = reportData().filter(d => !d.done).length;
    if (open && !confirm(`มี ${open} รายการที่ยังสรุปราคาไม่ได้ ต้องการพิมพ์ต่อหรือไม่`)) return;
    window.print();
  };
  window.addEventListener('beforeprint', buildReport);
  $('#csv').onclick = () => Object.keys(state.picked).length ? exportCsv() : alert('ยังไม่ได้เลือกวัสดุ');

  update934();
  showMonth(current);
}
init();
