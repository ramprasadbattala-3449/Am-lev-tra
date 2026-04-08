/* ═══════════════════════════════════════════════════════════
   MSS Pharma Leave Tracker v3.0 — Frontend JS
═══════════════════════════════════════════════════════════ */

const COLORS = {
  office:'#2dd4bf', wfh:'#60a5fa', shift:'#a78bfa',
  leave:'#f0b429',  sick:'#f87171', halfday:'#34d399', od:'#fb923c'
};
const LABELS = {
  office:'Office', wfh:'Work from Home', shift:'Shift Change',
  leave:'Planned Leave', sick:'Sick Leave', halfday:'Half Day', od:'On Duty'
};
const MODES = ['office','wfh','shift','leave','sick','halfday','od'];

let donutInst=null, barInst=null, trendInst=null;
let selectedShift='', selectedMode='';
let allEntries = [];

// ── Init ─────────────────────────────────────────────────

window.addEventListener('DOMContentLoaded', () => {
  updateClock();
  setInterval(updateClock, 60000);
  updateDateHint();
  loadTodayRoster();
  renderDash();
  document.getElementById('f-from').addEventListener('change', updateDateHint);
  document.getElementById('f-to').addEventListener('change', updateDateHint);
  document.getElementById('cal-month').addEventListener('change', renderCalendar);
});

function updateClock() {
  const now = new Date();
  const opts = { weekday:'short', month:'short', day:'numeric', year:'numeric' };
  const str  = now.toLocaleDateString('en-IN', opts);
  document.getElementById('topbar-date').textContent = str;
  const todayStr = str.replace(/(\w+), /,'');
  document.getElementById('today-chip').textContent = todayStr;
  const heading = document.getElementById('today-heading');
  if (heading) heading.textContent = now.toLocaleDateString('en-IN',{weekday:'long', day:'numeric', month:'long'});
}

// ── Sidebar & Nav ─────────────────────────────────────────

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

const PAGE_TITLES = {
  log:'Log Attendance', calendar:'Calendar', visual:'Analytics',
  dashboard:'Dashboard', history:'History', balance:'Leave Balance'
};

document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    document.getElementById('panel-'+tab).classList.add('active');
    document.getElementById('page-title').textContent = PAGE_TITLES[tab] || tab;
    if (tab==='visual')    renderVisual();
    if (tab==='dashboard') renderDash();
    if (tab==='history')   renderHistory();
    if (tab==='calendar')  renderCalendar();
    if (tab==='balance')   renderBalance();
    if (window.innerWidth < 900) document.getElementById('sidebar').classList.remove('open');
  });
});

// ── Date helpers ─────────────────────────────────────────

function countWD(from, to) {
  let count=0, d=new Date(from+'T00:00:00'), end=new Date(to+'T00:00:00');
  while(d<=end){ if(d.getDay()>0&&d.getDay()<6) count++; d.setDate(d.getDate()+1); }
  return count;
}

function updateDateHint() {
  const from=document.getElementById('f-from').value;
  const to  =document.getElementById('f-to').value;
  const h   =document.getElementById('date-hint');
  if(!from||!to){ h.innerHTML=''; return; }
  if(to<from){ h.innerHTML='<span class="er">⚠ To date must be after From date</span>'; return; }
  const wd=countWD(from,to);
  const cal=Math.round((new Date(to)-new Date(from))/86400000)+1;
  h.innerHTML=`<b>${wd}</b> working day${wd!==1?'s':''} &nbsp;·&nbsp; ${cal} calendar day${cal!==1?'s':''}`;
}

// ── Mode selection ────────────────────────────────────────

function selectMode(mode) {
  selectedMode = mode;
  document.getElementById('f-mode').value = mode;
  document.querySelectorAll('.mode-chip').forEach(c => {
    c.classList.toggle('active', c.dataset.mode===mode);
  });
  document.getElementById('shift-panel').style.display = mode==='shift' ? 'block' : 'none';
  if(mode!=='shift'){ selectedShift=''; document.querySelectorAll('.shift-card').forEach(c=>c.classList.remove('active')); }
}

function selectShift(shift) {
  selectedShift = shift;
  document.querySelectorAll('.shift-card').forEach(c=>c.classList.toggle('active', c.dataset.shift===shift));
}

// ── Submit ────────────────────────────────────────────────

async function submitEntry() {
  const name  = document.getElementById('f-name').value;
  const from  = document.getElementById('f-from').value;
  const to    = document.getElementById('f-to').value;
  const mode  = document.getElementById('f-mode').value;
  const notes = document.getElementById('f-notes').value;
  const sr    = document.getElementById('f-shift-reason').value;
  const ok=document.getElementById('ok-msg'), er=document.getElementById('er-msg');
  ok.style.display='none'; er.style.display='none';

  if(!name||!from||!to||!mode){ showToast(er,'Please fill in all required fields.'); return; }
  if(to<from){ showToast(er,'To date must be on or after From date.'); return; }
  if(mode==='shift'&&!selectedShift){ showToast(er,'Please select a shift type.'); return; }

  const btn = document.getElementById('submit-btn');
  btn.disabled=true; btn.textContent='Submitting…';

  try {
    const res  = await fetch('/api/entries',{ method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({from,to,name,mode,notes,shift:selectedShift,shiftReason:sr}) });
    const data = await res.json();
    if(!res.ok){ showToast(er, data.error||'Submission failed.'); return; }
    showToast(ok,`✓ Saved — ${name}, ${LABELS[mode]}, ${data.days} working day${data.days!==1?'s':''}.`);
    document.getElementById('f-name').value='';
    document.getElementById('f-notes').value='';
    document.getElementById('f-shift-reason').value='';
    document.getElementById('shift-panel').style.display='none';
    document.querySelectorAll('.mode-chip').forEach(c=>c.classList.remove('active'));
    document.querySelectorAll('.shift-card').forEach(c=>c.classList.remove('active'));
    selectedMode=''; selectedShift=''; updateDateHint();
    loadTodayRoster();
  } catch(e) {
    showToast(er,'Network error. Please try again.');
  } finally {
    btn.disabled=false; btn.innerHTML='<span>+</span> Submit Entry';
  }
}

function showToast(el, text) {
  el.textContent=text; el.style.display='block';
  setTimeout(()=>el.style.display='none', 5000);
}

// ── Today roster ─────────────────────────────────────────

async function loadTodayRoster() {
  const today = new Date().toISOString().split('T')[0];
  const res   = await fetch(`/api/calendar?month=${today.slice(0,7)}`);
  const cal   = await res.json();
  const todays= cal[today] || [];
  const roster= document.getElementById('today-roster');
  const qs    = document.getElementById('quick-stats');

  if(!todays.length) {
    roster.innerHTML='<div class="loading-pulse">No entries today</div>';
  } else {
    roster.innerHTML = todays.map(e=>`
      <div class="roster-row">
        <span class="roster-name">${e.name}</span>
        <span class="roster-mode badge ${e.mode}">${LABELS[e.mode]||e.mode}</span>
      </div>`).join('');
  }

  const counts={office:0,wfh:0,leave:0,sick:0,absent:0};
  todays.forEach(e=>{
    if(e.mode==='office') counts.office++;
    else if(e.mode==='wfh') counts.wfh++;
    else if(['leave','sick','halfday'].includes(e.mode)) counts.leave++;
  });
  qs.innerHTML=`
    <div class="qs-item"><div class="qs-val" style="color:var(--office)">${counts.office}</div><div class="qs-lbl">In Office</div></div>
    <div class="qs-item"><div class="qs-val" style="color:var(--wfh)">${counts.wfh}</div><div class="qs-lbl">WFH</div></div>
    <div class="qs-item"><div class="qs-val" style="color:var(--leave)">${counts.leave}</div><div class="qs-lbl">On Leave</div></div>`;
}

// ── Calendar ─────────────────────────────────────────────

async function renderCalendar() {
  const month  = document.getElementById('cal-month').value;
  const person = document.getElementById('cal-person').value;
  const res    = await fetch(`/api/calendar?month=${month}`);
  const cal    = await res.json();
  const today  = new Date().toISOString().split('T')[0];

  // Legend
  const leg = document.getElementById('cal-legend');
  leg.innerHTML = MODES.map(m=>`<span><span class="legend-dot" style="background:${COLORS[m]}"></span>${LABELS[m]}</span>`).join('');

  // Build grid
  const [yr,mo] = month.split('-').map(Number);
  const firstDay = new Date(yr,mo-1,1).getDay();
  const daysInMonth = new Date(yr,mo,0).getDate();
  const dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  let html = `<div class="cal-header">${dayNames.map(d=>`<div class="cal-day-label">${d}</div>`).join('')}</div><div class="cal-body">`;
  for(let i=0;i<firstDay;i++) html+=`<div class="cal-cell empty"></div>`;
  for(let d=1;d<=daysInMonth;d++) {
    const dateStr = `${month}-${String(d).padStart(2,'0')}`;
    const entries = (cal[dateStr]||[]).filter(e=>!person||e.name===person);
    const isToday = dateStr===today;
    const isWknd  = new Date(yr,mo-1,d).getDay()%6===0;
    html += `<div class="cal-cell${isToday?' today-cell':''}${isWknd?' empty':''}">
      <div class="cal-date">${d}</div>
      ${entries.map(e=>`<div class="cal-dot" style="background:${COLORS[e.mode]}22;color:${COLORS[e.mode]}">
        <span style="width:6px;height:6px;border-radius:50%;background:${COLORS[e.mode]};flex-shrink:0;display:inline-block"></span>
        ${e.name.split(' ')[0]}
      </div>`).join('')}
    </div>`;
  }
  html+='</div>';
  document.getElementById('calendar-grid').innerHTML=html;
}

// ── Analytics ─────────────────────────────────────────────

async function renderVisual() {
  const month = document.getElementById('viz-month').value;
  const view  = document.getElementById('viz-view').value;
  const [sRes,tRes] = await Promise.all([fetch(`/api/summary?month=${month}`), fetch('/api/summary/trend?months=6')]);
  const data  = await sRes.json();
  const trend = await tRes.json();
  const t     = data.totals;
  const grand = data.grand_total||1;

  // KPIs
  const kpiDefs=[
    {label:'Total Days',  val:data.grand_total, color:'var(--teal)'},
    {label:'In Office',   val:t.office,          color:'var(--office)'},
    {label:'WFH',         val:t.wfh,             color:'var(--wfh)'},
    {label:'Shift',       val:t.shift,           color:'var(--shift)'},
    {label:'All Leaves',  val:t.leave+t.sick,    color:'var(--leave)'},
    {label:'Half Day',    val:t.halfday||0,       color:'var(--halfday)'},
    {label:'On Duty',     val:t.od||0,            color:'var(--od)'},
  ];
  document.getElementById('viz-stats').innerHTML = kpiDefs.map(k=>
    `<div class="kpi-card" style="--accent-color:${k.color}">
      <div class="kpi-lbl">${k.label}</div>
      <div class="kpi-val" style="color:${k.color}">${k.val}</div>
    </div>`).join('');

  // Donut legend
  document.getElementById('donut-legend').innerHTML = MODES.map(m=>
    `<span><span class="legend-dot" style="background:${COLORS[m]}"></span>${LABELS[m]} ${Math.round((t[m]||0)/grand*100)}%</span>`).join('');

  // Donut chart
  if(donutInst) donutInst.destroy();
  donutInst = new Chart(document.getElementById('donutChart'),{
    type:'doughnut',
    data:{ labels:MODES.map(m=>LABELS[m]),
      datasets:[{data:MODES.map(m=>t[m]||0), backgroundColor:MODES.map(m=>COLORS[m]), borderWidth:0, hoverOffset:6}]},
    options:{ responsive:true, maintainAspectRatio:false, cutout:'65%',
      plugins:{ legend:{display:false},
        tooltip:{callbacks:{label:ctx=>` ${ctx.label}: ${ctx.parsed}d`}},
      }}
  });

  // Bar chart
  document.getElementById('bar-legend').innerHTML = MODES.map(m=>
    `<span><span class="legend-dot" style="background:${COLORS[m]}"></span>${LABELS[m]}</span>`).join('');
  const names = data.persons.map(p=>p.name.split(' ')[0]);
  const bh    = Math.max(240, data.persons.length*50+60);
  document.getElementById('bar-wrap').style.height = bh+'px';
  if(barInst) barInst.destroy();
  barInst = new Chart(document.getElementById('barChart'),{
    type:'bar',
    data:{ labels:names,
      datasets:MODES.map(m=>({label:LABELS[m], data:data.persons.map(p=>p[m]||0),
        backgroundColor:COLORS[m], borderWidth:0, borderRadius:3}))},
    options:{ responsive:true, maintainAspectRatio:false, indexAxis:'y',
      scales:{ x:{stacked:true, grid:{color:'rgba(255,255,255,0.05)'}, ticks:{color:'#8b949e'}},
                y:{stacked:true, grid:{display:false}, ticks:{color:'#8b949e', autoSkip:false}}},
      plugins:{ legend:{display:false}, tooltip:{mode:'index',intersect:false}}}
  });

  // Trend chart
  if(trendInst) trendInst.destroy();
  trendInst = new Chart(document.getElementById('trendChart'),{
    type:'line',
    data:{ labels:trend.map(t=>t.label.split(' ')[0]+" '"+t.label.split(' ')[1].slice(2)),
      datasets:[
        {label:'Office', data:trend.map(t=>t.office), borderColor:COLORS.office, backgroundColor:'transparent', tension:0.4, pointRadius:4},
        {label:'WFH',    data:trend.map(t=>t.wfh),    borderColor:COLORS.wfh,    backgroundColor:'transparent', tension:0.4, pointRadius:4},
        {label:'Leave',  data:trend.map(t=>(t.leave||0)+(t.sick||0)), borderColor:COLORS.leave, backgroundColor:'transparent', tension:0.4, pointRadius:4},
      ]},
    options:{ responsive:true, maintainAspectRatio:false,
      scales:{ x:{grid:{color:'rgba(255,255,255,0.05)'}, ticks:{color:'#8b949e'}},
                y:{grid:{color:'rgba(255,255,255,0.05)'}, ticks:{color:'#8b949e'}}},
      plugins:{ legend:{labels:{color:'#8b949e', boxWidth:12, usePointStyle:true}}, tooltip:{mode:'index',intersect:false}}}
  });

  // Person cards
  const pc = document.getElementById('person-cards');
  if(view==='person') {
    pc.innerHTML = data.persons.map(p=>{
      const total=p.total||1;
      const segs=MODES.map(m=>({m,v:p[m]||0,pct:Math.round((p[m]||0)/total*100)})).filter(s=>s.v>0);
      return `<div class="person-card">
        <div class="person-card-header">
          <div class="avatar">${p.initials}</div>
          <div><div class="person-name">${p.name}</div><div class="person-total">${p.total} days · WFH ${p.wfh_pct}%</div></div>
        </div>
        <div class="seg-bar">${segs.map(s=>`<div class="seg-part" style="width:${s.pct}%;background:${COLORS[s.m]}" title="${LABELS[s.m]}:${s.v}d"></div>`).join('')}</div>
        <div class="seg-labels">${segs.map(s=>`<span class="seg-lbl"><span class="legend-dot" style="background:${COLORS[s.m]}"></span>${LABELS[s.m]}: <b>${s.v}d</b></span>`).join('')}</div>
      </div>`;
    }).join('');
  } else { pc.innerHTML=''; }
}

// ── Dashboard ─────────────────────────────────────────────

async function renderDash() {
  const month = document.getElementById('dash-month').value;
  const res   = await fetch(`/api/summary?month=${month}`);
  const data  = await res.json();
  const t     = data.totals;

  const kpiDefs=[
    {label:'Total',   val:data.grand_total, color:'var(--teal)'},
    {label:'Office',  val:t.office,          color:'var(--office)'},
    {label:'WFH',     val:t.wfh,             color:'var(--wfh)'},
    {label:'Leaves',  val:t.leave+t.sick,    color:'var(--leave)'},
    {label:'Shifts',  val:t.shift,           color:'var(--shift)'},
  ];
  document.getElementById('dash-stats').innerHTML = kpiDefs.map(k=>
    `<div class="kpi-card" style="--accent-color:${k.color}">
      <div class="kpi-lbl">${k.label}</div>
      <div class="kpi-val" style="color:${k.color}">${k.val}</div>
    </div>`).join('');

  document.getElementById('dash-tbody').innerHTML = data.persons.map(p=>{
    const pct=p.wfh_pct;
    const barColor = pct>60?'var(--wfh)':pct>30?'var(--office)':'var(--text2)';
    return `<tr>
      <td><b>${p.name}</b></td>
      <td>${p.office}</td><td>${p.wfh}</td><td>${p.shift}</td>
      <td>${p.leave}</td><td>${p.sick}</td>
      <td>${p.halfday||0}</td><td>${p.od||0}</td>
      <td>
        <div class="mini-bar-wrap">
          <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%;background:${barColor}"></div></div>
          <span style="font-size:12px;color:#8b949e">${pct}%</span>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function exportCSV() {
  const month=document.getElementById('dash-month').value;
  window.location.href=`/api/export/csv?month=${month}`;
}
function exportJSON() {
  const month=document.getElementById('dash-month').value;
  window.location.href=`/api/export/json?month=${month}`;
}

// ── History ───────────────────────────────────────────────

async function renderHistory() {
  const name = document.getElementById('hist-filter').value;
  const mode = document.getElementById('hist-mode').value;
  let url='/api/entries';
  const params=[];
  if(name) params.push(`name=${encodeURIComponent(name)}`);
  if(params.length) url+='?'+params.join('&');

  const res     = await fetch(url);
  let entries   = await res.json();
  allEntries    = entries;
  if(mode) entries=entries.filter(e=>e.mode===mode);

  const tb=document.getElementById('hist-tbody');
  if(!entries.length){ tb.innerHTML='<tr><td class="empty-cell" colspan="7">No entries found.</td></tr>'; return; }

  const shiftL={morning:'Morning 6–2',general:'General 9–6',afternoon:'Afternoon 2–10',night:'Night 10–6'};
  tb.innerHTML=entries.map((e,idx)=>{
    const detail=e.mode==='shift'
      ?`${shiftL[e.shift]||''}${e.shiftReason?' · '+e.shiftReason:''}`
      :(e.notes||'—');
    return `<tr>
      <td>${e.from}</td><td>${e.to}</td>
      <td><span class="days-pill">${e.days}d</span></td>
      <td><b>${e.name}</b></td>
      <td><span class="badge ${e.mode}">${LABELS[e.mode]||e.mode}</span></td>
      <td style="color:#8b949e;font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${detail}</td>
      <td style="white-space:nowrap">
        <button class="tbl-btn" onclick="openEdit(${idx})">Edit</button>
        <button class="tbl-btn del" onclick="deleteEntry(${idx})" style="margin-left:4px">Delete</button>
      </td>
    </tr>`;
  }).join('');
}

// ── Leave Balance ─────────────────────────────────────────

async function renderBalance() {
  const res  = await fetch('/api/summary');
  const data = await res.json();
  const leaves=[
    {key:'casual', label:'Casual Leave',  max:12, color:'var(--teal)'},
    {key:'sick',   label:'Sick Leave',    max:12, color:'var(--sick)'},
    {key:'earned', label:'Earned Leave',  max:15, color:'var(--gold)'},
    {key:'comp',   label:'Comp Off',      max:10, color:'var(--shift)'},
  ];
  document.getElementById('balance-grid').innerHTML = data.persons.map(p=>{
    const bal=p.leave_balance||{casual:12,sick:12,earned:15,comp:0};
    const used={casual:p.leave||0, sick:p.sick||0, earned:0, comp:0};
    return `<div class="balance-card">
      <div class="balance-header">
        <div class="avatar">${p.initials}</div>
        <div>
          <div class="balance-name">${p.name}</div>
          <div class="balance-sub">Leave Balance — ${new Date().toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</div>
        </div>
      </div>
      <div class="balance-items">
        ${leaves.map(l=>{
          const total=bal[l.key]||l.max;
          const usedV=used[l.key]||0;
          const remaining=Math.max(0,total-usedV);
          const pct=Math.min(100,Math.round((remaining/total)*100));
          return `<div class="balance-item-row">
            <div class="balance-item-top">
              <span class="balance-item-label">${l.label}</span>
              <span class="balance-item-val">${remaining}/${total}</span>
            </div>
            <div class="balance-track">
              <div class="balance-fill" style="width:${pct}%;background:${l.color}"></div>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

// ── Edit modal ────────────────────────────────────────────

function openEdit(idx) {
  fetch('/api/entries').then(r=>r.json()).then(entries=>{
    const e=entries[idx];
    document.getElementById('edit-idx').value=idx;
    document.getElementById('edit-from').value=e.from;
    document.getElementById('edit-to').value=e.to;
    document.getElementById('edit-mode').value=e.mode;
    document.getElementById('edit-notes').value=e.notes||'';
    document.getElementById('edit-overlay').classList.add('open');
  });
}

async function saveEdit() {
  const idx=document.getElementById('edit-idx').value;
  const payload={
    from:document.getElementById('edit-from').value,
    to:document.getElementById('edit-to').value,
    mode:document.getElementById('edit-mode').value,
    notes:document.getElementById('edit-notes').value,
  };
  const er=document.getElementById('edit-er');
  er.style.display='none';
  const res=await fetch(`/api/entries/${idx}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const data=await res.json();
  if(!res.ok){ showToast(er, data.error||'Update failed.'); return; }
  closeEditModal();
  renderHistory();
}

function closeEditModal(e) {
  if(e&&e.target!==document.getElementById('edit-overlay')) return;
  document.getElementById('edit-overlay').classList.remove('open');
}

async function deleteEntry(idx) {
  if(!confirm('Delete this entry? This cannot be undone.')) return;
  await fetch(`/api/entries/${idx}`,{method:'DELETE'});
  renderHistory();
}

// ── Global search ─────────────────────────────────────────

function globalSearch(val) {
  if(!val.trim()) return;
  document.getElementById('hist-filter').value='';
  document.querySelectorAll('.nav-item').forEach(b=>b.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));
  document.querySelector('[data-tab="history"]').classList.add('active');
  document.getElementById('panel-history').classList.add('active');
  document.getElementById('page-title').textContent='History';
  fetch(`/api/entries`).then(r=>r.json()).then(entries=>{
    const filtered=entries.filter(e=>e.name.toLowerCase().includes(val.toLowerCase()));
    allEntries=filtered;
    const shiftL={morning:'Morning 6–2',general:'General 9–6',afternoon:'Afternoon 2–10',night:'Night 10–6'};
    const tb=document.getElementById('hist-tbody');
    if(!filtered.length){ tb.innerHTML='<tr><td class="empty-cell" colspan="7">No results for "'+val+'".</td></tr>'; return; }
    tb.innerHTML=filtered.map((e,idx)=>{
      const detail=e.mode==='shift'?`${shiftL[e.shift]||''}${e.shiftReason?' · '+e.shiftReason:''}`:(e.notes||'—');
      return `<tr>
        <td>${e.from}</td><td>${e.to}</td>
        <td><span class="days-pill">${e.days}d</span></td>
        <td><b>${e.name}</b></td>
        <td><span class="badge ${e.mode}">${LABELS[e.mode]||e.mode}</span></td>
        <td style="color:#8b949e;font-size:12px">${detail}</td>
        <td><button class="tbl-btn" onclick="openEdit(${idx})">Edit</button>
            <button class="tbl-btn del" onclick="deleteEntry(${idx})" style="margin-left:4px">Delete</button></td>
      </tr>`;
    }).join('');
  });
}
