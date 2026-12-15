/* FEV Proje Takip – proje alt sayfaları (Genel bakış, Proje zaman çizelgesi, Tasarım rehberi, not sayfaları).
   Görev panosu şablonun kendi kodudur; bu dosya yalnızca diğer sayfaları çizer.
   Veri: her proje için tek belge  plans/<projeId>  (docs tablosu, görevlerle aynı erişim kuralı). */
(function () {
  'use strict';
  var COLORS = [['#B9052D','#fff'],['#3F3F3F','#fff'],['#0087A0','#fff'],['#ADC646','#000'],['#E67319','#000'],['#99CFD9','#000'],['#8A0321','#fff'],['#797979','#fff'],
    ['#1E5AA8','#fff'],['#6A4C93','#fff'],['#2E8B57','#fff'],['#00897B','#fff'],['#C2185B','#fff'],['#F2A900','#000'],
    ['#F4B6C2','#000'],['#FFCBA4','#000'],['#FFE29A','#000'],['#B8E0C8','#000'],['#B5D8F5','#000'],['#C9B6E4','#000'],['#D9C7B8','#000'],['#CFD8DC','#000']];
  var MON = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
  var MONF = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
  var PAGE = {
    overview: { label: 'Genel Bakış', icon: 'over' },
    board: { label: 'Görev Panosu', icon: 'board', desc: 'Günlük görev takibi (Kanban)' },
    timeline: { label: 'Proje Zaman Çizelgesi', icon: 'time', desc: 'Gantt ve V-döngüsü: fazlar, iş paketleri, kilometre taşları' },
    guide: { label: 'Sistem Tasarımı', icon: 'guide', desc: 'Sistem ve komponent kartları: gereksinimler, kurallar, clearance' },
    note: { label: 'Boş Sayfa', icon: 'page', desc: 'Notlar, toplantı tutanakları, kararlar' }
  };
  var TEMPLATES = ['board', 'timeline', 'guide', 'note'];
  var VSTEPS = [
    { id: 'vehreq', l: 'Araç gereksinimleri', s: 'Müşteri / mevzuat', side: 'L', pair: 'vehval' },
    { id: 'sysreq', l: 'Sistem gereksinimleri', s: 'Sistem şartnamesi', side: 'L', pair: 'sysval' },
    { id: 'sysdes', l: 'Sistem tasarımı', s: 'Mimari, paketleme, simülasyon', side: 'L', pair: 'sysint' },
    { id: 'compdes', l: 'Komponent tasarımı', s: 'CAD, çizim, DFMEA', side: 'L', pair: 'comptest' },
    { id: 'impl', l: 'Prototip üretimi', s: 'Prototip parçaları', side: 'B' },
    { id: 'comptest', l: 'Komponent testleri', s: 'Basınç, sızdırmazlık, titreşim', side: 'R' },
    { id: 'sysint', l: 'Sistem entegrasyon testi', s: 'Test standı / HiL', side: 'R' },
    { id: 'sysval', l: 'Sistem validasyonu', s: 'İklim odası, performans', side: 'R' },
    { id: 'vehval', l: 'Araç validasyonu', s: 'Yol ve dayanım testleri', side: 'R' }
  ];
  var DSTAT = { draft: { l: 'Taslak', bg: '#DBDBDB', fg: '#3F3F3F' }, review: { l: 'İncelemede', bg: '#E67319', fg: '#fff' }, ok: { l: 'Onaylı', bg: '#2E8B57', fg: '#fff' } };
  var PCOLS = [['#797979','Gri'],['#0087A0','Petrol'],['#B9052D','Kırmızı'],['#E67319','Turuncu'],['#2E8B57','Yeşil'],['#ADC646','Limon'],['#1E5AA8','Mavi'],['#6A4C93','Mor']];
  var SEGMENTS = ['Binek araç', 'Ticari araç', 'Diğer'];

  /* ---------- durum ---------- */
  var remote = {}, local = {}, lbase = {}, writeT = {}, dbObj = null, started = false;
  var UI = { vs: (function () { try { return localStorage.getItem('kb-vs') || 'manual'; } catch (e) { return 'manual'; } })(), tl: 'gantt', zoom: 'month', hol: (function () { try { return localStorage.getItem('kb-hol') !== '0'; } catch (e) { return true; } })(), vSel: null, dg: {}, dgQ: '', modal: null, pop: null };
  var subOf = {};
  try { subOf = JSON.parse(localStorage.getItem('kb-sub') || '{}') || {}; } catch (e) { subOf = {}; }

  function app() { return window.__kbApp; }
  function st() { var a = app(); return (a && a.state) || {}; }
  function proj(pid) { return (st().projects || []).find(function (p) { return p.id === pid; }); }
  function tasksOf(pid) { return (st().tasks || []).filter(function (t) { return t.projectId === pid; }); }
  // İş paketi ilerlemesi: pakete bağlı görev varsa tamamlanan görev oranı, yoksa elle girilen yüzde
  function wpTasks(w) { return (st().tasks || []).filter(function (t) { return t.wp === w.id; }); }
  function wpProg(w) {
    var ts = wpTasks(w);
    if (!ts.length) return +w.pct || 0;
    var d = ts.filter(function (t) { return t.status === doneId(t.projectId); }).length;
    return Math.round(d / ts.length * 100);
  }
  // Güncel faz: elle seçilmiş (ve hâlâ var olan) faz, yoksa bugünün tarihine göre otomatik
  function curPhase(p) {
    var I = p.info || {}, ph = (p.phases || []).filter(function (x) { return x.name; });
    if (!ph.length) return I.phase ? { name: I.phase, auto: false } : null;
    if (I.phase && ph.some(function (x) { return x.name === I.phase; })) return { name: I.phase, auto: false };
    var T = todayStr(), on = ph.find(function (x) { return x.start && x.end && x.start <= T && T <= x.end; });
    if (on) return { name: on.name, auto: true };
    var dated = ph.filter(function (x) { return x.start; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
    if (dated.length && T < dated[0].start) return { name: 'Başlamadı (ilk faz: ' + dated[0].name + ', ' + fmtD(dated[0].start) + ')', auto: true };
    var ended = ph.filter(function (x) { return x.end && x.end < T; }).sort(function (a, b) { return a.end < b.end ? 1 : -1; });
    if (ended.length) return { name: ended[0].name + ' (tamamlandı)', auto: true };
    return null;
  }
  // WP için "Otomatik" faz: WP tarih aralığıyla en çok örtüşen faz (eşitlikte önceki faz).
  // Örtüşme yoksa başlangıcını içeren faz, o da yoksa faz yok.
  function autoPhaseOf(p, w) {
    if (!w.start) return '';
    var ws = Date.parse(w.start), we = Date.parse(w.end || w.start), best = null, bestD = 0;
    (p.phases || []).forEach(function (x) {
      if (!x.start || !x.end) return;
      var d = Math.min(we, Date.parse(x.end)) - Math.max(ws, Date.parse(x.start));
      if (d >= 0 && (best === null || d > bestD)) { best = x; bestD = d; }
    });
    return best ? best.id : '';
  }
  // Gantt: görevleri açılmış iş paketleri (tarayıcıda hatırlanır)
  var GX = null;
  function gxSet() {
    if (!GX) { GX = {}; try { (JSON.parse(localStorage.getItem('kb-gx') || '[]') || []).forEach(function (id) { GX[id] = 1; }); } catch (x) {} }
    return GX;
  }
  function gxToggle(id) {
    var g = gxSet(); if (g[id]) delete g[id]; else g[id] = 1;
    try { localStorage.setItem('kb-gx', JSON.stringify(Object.keys(g))); } catch (x) {}
  }
  function person(id) { return (st().people || []).find(function (p) { return p.id === id; }); }
  function pname(id) {
    var p = person(id); if (!p) return '';
    var em = p.email || ''; return p.name || (em ? em.split('@')[0].replace(/[._-]+/g, ' ') : '') || (id === st().me ? 'Sen' : 'Ekip üyesi');
  }
  function ini(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toLocaleUpperCase('tr'); }).join('') || '?'; }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function toast(m) { try { var a = app(); if (a && a.toast) a.toast(m); } catch (e) {} }
  function rerenderApp() { try { if (window.__kbRerender) window.__kbRerender(); } catch (e) {} }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function canEdit(pid) {
    var a = app(); if (!a) return false; if (a._isOwner) return true;
    var p = proj(pid), me = st().me; var m = p && (p.members || []).find(function (x) { return x.id === me; });
    return !!m && m.role !== 'view';
  }
  function statuses(pid) {
    var p = proj(pid); var s = (p && p.statuses) || null;
    if (!s) { try { s = app().statuses(); } catch (e) { s = []; } }
    return s || [];
  }
  function doneId(pid) { var s = statuses(pid); var d = s.find(function (x) { return x.done; }) || s[s.length - 1]; return d && d.id; }
  function members(pid) { var p = proj(pid); return ((p && p.members) || []).map(function (m) { return m.id; }); }

  function norm(d, pid) {
    d = d || {};
    var o = { projectId: pid, infoU: d.infoU || 0, infoUb: d.infoUb || '', vcU: d.vcU || 0, vcUb: d.vcUb || '', info: d.info || {}, roles: d.roles || {}, systems: d.systems || [], wps: d.wps || [], phases: d.phases || [], milestones: d.milestones || [], vcycle: d.vcycle || {}, components: d.components || [], pages: d.pages || [] };
    o.wps.forEach(function (w) { if (isYM(w.start)) w.start = w.start + '-01'; if (isYM(w.end)) w.end = lastOfMonth(w.end); if (w.start && w.end && w.end < w.start) w.end = addDays(w.start, 6); });
    o.phases.forEach(function (x) { if (isYM(x.start)) x.start = x.start + '-01'; if (isYM(x.end)) x.end = addDays(x.end + '-01', -1); if (x.start && x.end && x.end < x.start) x.end = lastOfMonth(x.start.slice(0, 7)); });
    o.components.forEach(function (k) { k.reqs = k.reqs || []; k.rules = k.rules || []; k.clear = k.clear || []; k.std = k.std || []; });
    return o;
  }
  function plan(pid) {
    if (local[pid]) return local[pid];
    if (remote[pid]) return remote[pid];
    var d = norm(null, pid);
    if (tasksOf(pid).length) d.pages = [{ id: 'board', type: 'board' }];   // eski projeler: görev panosu açık kalsın
    return d;
  }
  function hasPage(pid, type) { return plan(pid).pages.some(function (p) { return p.type === type; }); }

  /* ---------- kayıt ---------- */
  function patch(pid, fn, opt) {
    opt = opt || {};
    var before = plan(pid), cur = clone(before); fn(cur); cur.projectId = pid; stamp(before, cur);
    if (!local[pid]) lbase[pid] = remote[pid] ? clone(remote[pid]) : null;   // birleştirme tabanı: değişikliğin başladığı sürüm
    local[pid] = cur;
    clearTimeout(writeT[pid]);
    writeT[pid] = setTimeout(function () { flush(pid); }, opt.now ? 0 : 600);
    if (opt.nav) rerenderApp();
    if (opt.render) refresh(true);
  }
  /* ---------- görmediğin değişiklikler ---------- */
  var COLLS = ['systems', 'wps', 'phases', 'milestones', 'components', 'pages'];
  function bare(o) { var c = {}; Object.keys(o || {}).forEach(function (k) { if (k !== 'u' && k !== 'ub') c[k] = o[k]; }); return JSON.stringify(c); }
  function stamp(a, b) {
    var me = st().me, now = Date.now(); if (!me) return;
    COLLS.forEach(function (c) {
      var old = {}; (a[c] || []).forEach(function (x) { old[x.id] = x; });
      (b[c] || []).forEach(function (x) { var o = old[x.id]; if (!o || bare(o) !== bare(x)) { x.u = now; x.ub = me; } });
    });
    if (JSON.stringify(a.info || {}) !== JSON.stringify(b.info || {}) || JSON.stringify(a.roles || {}) !== JSON.stringify(b.roles || {})) { b.infoU = now; b.infoUb = me; }
    if (JSON.stringify(a.vcycle || {}) !== JSON.stringify(b.vcycle || {})) { b.vcU = now; b.vcUb = me; }
  }
  var seen = null, seenBase = 0;
  function loadSeen() {
    var me = st().me; if (!me) return {};
    if (seen && seen.__me === me) return seen;
    try { seen = JSON.parse(localStorage.getItem('kb-pseen-' + me) || '{}') || {}; } catch (e) { seen = {}; }
    var synced = !window.__kb || !window.__kb.seenSynced || window.__kb.seenSynced(), tmp = false;
    try { seenBase = +localStorage.getItem('kb-pseen0-' + me) || 0; if (!seenBase) { seenBase = Date.now(); if (synced) localStorage.setItem('kb-pseen0-' + me, String(seenBase)); else tmp = true; } } catch (e) { seenBase = Date.now(); }
    try { var g = +localStorage.getItem('kb-seen-' + me) || 0; if (g > seenBase) seenBase = g; } catch (e) {}
    if (!tmp) seen.__me = me;   // sunucu kaydı gelmeden varsayılan taban kalıcı yazılmaz; bir sonraki okumada tekrar denenir
    return seen;
  }
  function seenAt(pid, page) { var m = loadSeen(); return Math.max(seenBase, m[pid + '|' + page] || 0); }
  function setSeen(pid, page, ts) {
    var m = loadSeen(), k = pid + '|' + page; if ((m[k] || 0) >= ts) return false;
    m[k] = ts; try { var c = {}; Object.keys(m).forEach(function (x) { if (x !== '__me') c[x] = m[x]; }); localStorage.setItem('kb-pseen-' + st().me, JSON.stringify(c)); } catch (e) {}
    return true;
  }
  // öğe bazında "gördüm" (görev panosundaki gibi: öğe açılınca ya da Gördüm'e basılınca işaret kalkar)
  function itemSeen(pid, key) { var m = loadSeen(); return m[pid + '|i|' + key] || 0; }
  function markItem(pid, key) { if (setSeen(pid, 'i|' + key, Date.now())) { rerenderApp(); refresh(true); } }
  // değişiklik bilgisi: başkası değiştirdiyse ve henüz görülmediyse {renk, baş harf, ad}
  function chgInfo(pid, page, u, ub, key) {
    var me = st().me; if (!me || !ub || ub === me || !u) return null;
    if (u <= Math.max(seenAt(pid, page), key ? itemSeen(pid, key) : 0)) return null;
    var pp = person(ub), c = COLORS[((pp && pp.color) || 0) % COLORS.length];
    return { bg: c[0], fg: c[1], ini: ini(pname(ub) || '?'), name: pname(ub) || 'Bir ekip üyesi', at: u };
  }
  function chgOf(pid, page, it) { return it ? chgInfo(pid, page, it.u, it.ub, it.id) : null; }
  // canlı: başka biri bu öğeyi şu an açmış / düzenliyor (görev panosundaki kesikli çerçeve)
  function liveOf(key) {
    var k = window.__kb && window.__kb.planEditorsOf ? window.__kb.planEditorsOf(key).filter(function (e) { return e.pid !== st().me; }) : [];
    if (!k.length) return null;
    var pp = person(k[0].pid), c = COLORS[((pp && pp.color) || 0) % COLORS.length];
    return { bg: c[0], fg: c[1], ini: ini(pname(k[0].pid) || '?'), name: pname(k[0].pid) || 'Bir ekip üyesi', more: k.length - 1 };
  }
  function liveAv(li, inl) { return li ? '<span class="pl-liveav' + (inl ? ' inl' : '') + '" style="color:' + li.bg + ';border-color:' + li.bg + '" title="' + esc(li.name + ' şu an bunun üzerinde çalışıyor') + '">' + esc(li.ini) + '</span>' : ''; }
  function chgAttr(ci, cls, li) {
    var c = (cls || '') + (ci ? ' pl-chg' : '') + (li ? ' pl-live' : ''), st0 = (ci ? '--cc:' + ci.bg + ';' : '') + (li ? '--lc:' + li.bg + ';' : '');
    return (c.trim() ? ' class="' + c.trim() + '"' : '') + (st0 ? ' style="' + st0 + '"' : '');
  }
  function chgAv(ci, inl) { if (!ci) return ''; var d = new Date(ci.at); return '<span class="pl-chgav' + (inl ? ' inl' : '') + '" style="background:' + ci.bg + ';color:' + ci.fg + '" title="' + esc(ci.name + ' değiştirdi · ' + d.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '">' + esc(ci.ini) + '</span>'; }
  function chgFor(pid, pg) {
    var p = plan(pid), me = st().me; if (!me) return 0;
    if (pg.type === 'board') { var a = app(); if (!a || !a.hlOf) return 0; return tasksOf(pid).reduce(function (n, t) { try { return n + (a.hlOf(t) ? 1 : 0); } catch (e) { return n; } }, 0); }
    var n = 0;
    function cnt(list) { (list || []).forEach(function (x) { if (chgOf(pid, pg.id, x)) n++; }); }
    if (pg.type === 'overview') { cnt(p.systems); cnt(p.wps); if (chgInfo(pid, pg.id, p.infoU, p.infoUb, 'info')) n++; }
    else if (pg.type === 'timeline') { cnt(p.phases); cnt(p.milestones); cnt(p.wps); if (chgInfo(pid, pg.id, p.vcU, p.vcUb, 'vc')) n++; }
    else if (pg.type === 'guide') cnt(p.components);
    else if (pg.type === 'note') cnt([pg]);
    return n;
  }
  function chgBar(pid, pg) {
    var n = chgFor(pid, pg); if (!n) return '';
    return '<div class="pl-chgbar"><b>' + n + ' görmediğin değişiklik</b><span>Başkalarının değiştirdikleri, değiştiren kişinin renginde çerçeveyle işaretli.</span><button type="button" class="pl-btn sm" data-pa="seenpage" data-id="' + esc(pg.id) + '">Gördüm</button></div>';
  }
  function chgTotal(pid) { return pagesOf(pid).reduce(function (n, pg) { return n + (pg.type === 'board' ? 0 : chgFor(pid, pg)); }, 0); }
  function markSeen(pids) {
    var now = Date.now();
    (pids || (st().projects || []).map(function (p) { return p.id; })).forEach(function (pid) { pagesOf(pid).forEach(function (pg) { setSeen(pid, pg.id, now); }); });
    rerenderApp(); refresh(true);
  }
  function flush(pid) {
    var data = local[pid]; if (!data || !dbObj) return;
    var sent = JSON.stringify(data), base = lbase[pid] === undefined ? null : lbase[pid];
    dbObj.doc('plans/' + pid).set(clone(data), { base: clone(base) }).then(function (merged) {
      if (merged == null) { delete local[pid]; delete lbase[pid]; return; }
      merged = norm(merged, pid);
      remote[pid] = clone(merged);
      if (local[pid] && JSON.stringify(local[pid]) === sent) { delete local[pid]; delete lbase[pid]; }
      else if (local[pid]) { local[pid] = norm(window.__kbMerge3(JSON.parse(sent), local[pid], merged, 'a'), pid); lbase[pid] = clone(merged); }
      if (JSON.stringify(merged) !== sent) { rerenderApp(); refresh(); }
    }, function (e) {
      toast('Proje sayfası kaydedilemedi' + (e && e.code === 'permission_denied' ? ' (yetki yok)' : ''));
    });
  }
  window.addEventListener('beforeunload', function () { Object.keys(writeT).forEach(function (k) { clearTimeout(writeT[k]); flush(k); }); });

  function start() {
    if (started || !window.claude) return; started = true;
    window.claude.use('db').then(function (db) {
      if (!db) { started = false; return; }
      dbObj = db;
      db.collection('plans').onSnapshot(function (snap) {
        var next = {};
        snap.docs.forEach(function (d) { next[d.id] = norm(d.data(), d.id); });
        remote = next;
        rerenderApp(); refresh();
      }, function () {});
    });
  }

  /* ---------- gezinme ---------- */
  function pagesOf(pid) {   // Genel bakış da sıralanabilir: listede yoksa en başta
    var pg = plan(pid).pages;
    return pg.some(function (x) { return x.type === 'overview'; }) ? pg.slice() : [{ id: 'overview', type: 'overview' }].concat(pg);
  }
  // sayfa adları: her kelimenin baş harfi büyük (Türkçe kurallarıyla)
  function tc(v) { return String(v || '').split(/(\s+)/).map(function (w) { return w ? w.charAt(0).toLocaleUpperCase('tr') + w.slice(1) : w; }).join(''); }
  function pageLabel(pg) { return tc(pg.title) || (pg.type === 'note' ? 'Başlıksız Sayfa' : PAGE[pg.type].label); }
  function getSub(pid) {
    var s = subOf[pid] || 'overview';
    return pagesOf(pid).some(function (p) { return p.id === s; }) ? s : 'overview';
  }
  function setSub(pid, id) {
    subOf[pid] = id; try { localStorage.setItem('kb-sub', JSON.stringify(subOf)); } catch (e) {}
    UI.pop = null; closePop();
    var a = app(); if (a) a.setState({ currentProject: pid, page: 'project', projMenu: null, confirmDel: null, _sub: Date.now() });
  }
  function navFor(pid) {
    var cur = getSub(pid);
    return pagesOf(pid).map(function (pg) {
      var on = pg.id === cur, n = chgFor(pid, pg);
      return { chg: n, hasChg: n > 0, chgTitle: n + ' görmediğin değişiklik', id: pg.id, pid: pid, drag: canEdit(pid) ? 'true' : 'false', label: pageLabel(pg), icon: PAGE[pg.type].icon, bg: on ? 'var(--surface-page)' : 'transparent',
        border: on ? 'var(--border-default)' : 'transparent', color: on ? 'var(--text-accent)' : 'var(--text-secondary)', weight: on ? 600 : 400,
        title: canEdit(pid) ? 'Çift tıkla: yeniden adlandır · Sürükle: sırala' : '', onClick: function () { setSub(pid, pg.id); } };
    });
  }

  /* ---------- görev penceresi / kartlar için ---------- */
  function sysOpts(pid) { return [{ id: '', label: '—' }].concat(plan(pid).systems.map(function (s) { return { id: s.id, label: s.name || 'Adsız sistem' }; })); }
  function wpOpts(pid) { return [{ id: '', label: '—' }].concat(plan(pid).wps.map(function (w) { return { id: w.id, label: (w.code ? w.code + ' · ' : '') + (w.name || '') }; })); }
  function chipsFor(t) {
    var p = plan(t.projectId), out = [];
    var w = t.wp && p.wps.find(function (x) { return x.id === t.wp; });
    var s = t.sys && p.systems.find(function (x) { return x.id === t.sys; });
    if (w) out.push({ label: w.code || w.name, title: 'İş paketi: ' + (w.code ? w.code + ' · ' : '') + (w.name || '') });
    if (s) out.push({ label: s.name, title: 'Sistem: ' + s.name });
    return out;
  }

  /* ---------- yardımcı çizimler ---------- */
  function avatar(id, size) {
    var p = person(id); if (!p) return '';
    size = size || 24; var c = COLORS[(p.color || 0) % COLORS.length];
    return '<span class="pl-av" title="' + esc(pname(id)) + '" style="width:' + size + 'px;height:' + size + 'px;background:' + c[0] + ';color:' + c[1] + ';font-size:' + Math.round(size * .38) + 'px">' + esc(ini(pname(id))) + '</span>';
  }
  function pill(o) { return '<span class="pl-pill" style="background:' + o.bg + ';color:' + o.fg + '">' + esc(o.l) + '</span>'; }
  // gün bazlı tarih yardımcıları (iş paketi ve faz tarihleri YYYY-MM-DD; bitiş dahil)
  function dParse(v) { var p = String(v).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +(p[2] || 1))); }
  function dFmt(d) { return d.toISOString().slice(0, 10); }
  function addDays(v, n) { var d = dParse(v); d.setUTCDate(d.getUTCDate() + n); return dFmt(d); }
  function dDiff(a, b) { return Math.round((dParse(b) - dParse(a)) / 864e5); }
  function isYM(v) { return /^\d{4}-\d{2}$/.test(v || ''); }
  function lastOfMonth(ym) { var p = ym.split('-'); return dFmt(new Date(Date.UTC(+p[0], +p[1], 0))); }
  // iş günü ölçeği (cumartesi-pazar çizelgede yok)
  function wdc(a, b) { var n = dDiff(a, b); if (n <= 0) return 0; var w = Math.floor(n / 7) * 5, r = n % 7, dw = (dParse(a).getUTCDay() + 6) % 7; for (var i = 0; i < r; i++) if ((dw + i) % 7 < 5) w++; return w; }
  function fromWd(gs, n) { var st = gs, dw = (dParse(st).getUTCDay() + 6) % 7; if (dw > 4) { st = addDays(st, 7 - dw); dw = 0; } var t = dw + Math.max(0, n); return addDays(addDays(st, -dw), Math.floor(t / 5) * 7 + t % 5); }
  function mondayOf(v) { return addDays(v, -((dParse(v).getUTCDay() + 6) % 7)); }
  function isoW(v) { var t = dParse(v), dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn); var y1 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y1) / 864e5 + 1) / 7); }
  function fmtR(a, b) { if (!a) return ''; return fmtDs(a) + (a.slice(0, 4) !== (b || a).slice(0, 4) ? ' ' + a.slice(0, 4) : '') + ' – ' + fmtDs(b || a) + ' ' + (b || a).slice(0, 4); }
  function mIdx(ym) { var p = String(ym).split('-'); return (+p[0]) * 12 + (+p[1] - 1); }
  // eski ay biçimindeki (YYYY-MM) proje tarihlerini takvim kutusu için güne çevirir (bitişte ayın son günü)
  function dayOf(v, last) { v = String(v || ''); if (/^\d{4}-\d{2}$/.test(v)) { if (!last) return v + '-01'; var d = new Date(Date.UTC(+v.slice(0, 4), +v.slice(5, 7), 0)); return v + '-' + String(d.getUTCDate()).padStart(2, '0'); } return v; }
  /* ---------- Türkiye resmi tatilleri ve dini bayramlar (yalnızca görsel; iş günü sayımını etkilemez) ----------
     Dini bayramlar Diyanet takvimine göre; 2029–2030 tarihleri Ümmü'l-Kurâ hesabıyla, Diyanet ile bir gün fark edebilir. */
  var HOL_FIX = [['01-01', 'Yılbaşı'], ['04-23', 'Ulusal Egemenlik ve Çocuk Bayramı'], ['05-01', 'Emek ve Dayanışma Günü'], ['05-19', 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı'], ['07-15', 'Demokrasi ve Millî Birlik Günü'], ['08-30', 'Zafer Bayramı'], ['10-29', 'Cumhuriyet Bayramı']];
  var HOL_REL = [['Ramazan Bayramı', '2025-03-30', 3], ['Kurban Bayramı', '2025-06-06', 4], ['Ramazan Bayramı', '2026-03-20', 3], ['Kurban Bayramı', '2026-05-27', 4],
    ['Ramazan Bayramı', '2027-03-09', 3], ['Kurban Bayramı', '2027-05-16', 4], ['Ramazan Bayramı', '2028-02-26', 3], ['Kurban Bayramı', '2028-05-05', 4],
    ['Ramazan Bayramı', '2029-02-14', 3], ['Kurban Bayramı', '2029-04-24', 4], ['Ramazan Bayramı', '2030-02-04', 3], ['Kurban Bayramı', '2030-04-13', 4]];
  var HOLS = null;
  function holidays() {
    if (HOLS) return HOLS;
    HOLS = {};
    function add(d, t, n, half) { (HOLS[d] = HOLS[d] || []).push({ t: t, n: n, half: !!half }); }
    for (var y = 2024; y <= 2032; y++) {
      HOL_FIX.forEach(function (f) { add(y + '-' + f[0], 'r', f[1]); });
      add(y + '-10-28', 'r', 'Cumhuriyet Bayramı arifesi (yarım gün)', true);
    }
    HOL_REL.forEach(function (r) {
      add(addDays(r[1], -1), 'd', r[0] + ' arifesi (yarım gün)', true);
      for (var i = 0; i < r[2]; i++) add(addDays(r[1], i), 'd', r[0] + ' ' + (i + 1) + '. gün');
    });
    return HOLS;
  }
  function fmtM(ym) { if (!ym) return '—'; var p = ym.split('-'); return MON[+p[1] - 1] + ' ' + p[0]; }
  function fmtD(d) { if (!d) return '—'; var p = d.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function fmtDs(d) { if (!d) return '—'; var p = d.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1]; }
  function dayFrac(d) { var p = d.split('-'); var dim = new Date(+p[0], +p[1], 0).getDate(); return (+p[2] - 1) / dim; }
  function daysTo(d) { return Math.round((new Date(d + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 864e5); }
  function dueLbl(t, pid) {
    var T = todayStr(), done = t.status === doneId(pid);
    var tm = new Date(); tm.setDate(tm.getDate() + 1);
    var tms = tm.getFullYear() + '-' + String(tm.getMonth() + 1).padStart(2, '0') + '-' + String(tm.getDate()).padStart(2, '0');
    if (!t.due) return '<span class="pl-due">—</span>';
    if (done) return '<span class="pl-due">' + fmtDs(t.due) + '</span>';
    if (t.due === T) return '<span class="pl-due today">Bugün</span>';
    if (t.due === tms) return '<span class="pl-due">Yarın</span>';
    if (t.due < T) return '<span class="pl-due late">' + fmtDs(t.due) + '</span>';
    return '<span class="pl-due">' + fmtDs(t.due) + '</span>';
  }
  // V-döngüsü adımındaki görevler: duruma göre gruplu (Görev panosundaki liste gibi), sıralama ve filtre ile
  var PRK = { high: 0, med: 1, low: 2 };
  function vTaskList(pid, ts, ws) {
    var F = UI.vf || { mode: 'all', v: '' }, S = UI.vs || 'manual', all = ts;
    var ppl = []; all.forEach(function (t) { (t.assignees || []).forEach(function (a) { if (ppl.indexOf(a) < 0) ppl.push(a); }); });
    if (F.mode === 'wp' && F.v) ts = ts.filter(function (t) { return t.wp === F.v; });
    if (F.mode === 'person' && F.v) ts = ts.filter(function (t) { return F.v === 'none' ? !(t.assignees || []).length : (t.assignees || []).indexOf(F.v) >= 0; });
    var pk = function (t) { var v = PRK[t.priority]; return v == null ? 1 : v; }, dk = function (t) { return t.due || '9999-99-99'; }, sk = function (t) { return t.start || t.due || '9999-99-99'; };
    var cmp = { start: function (a, b) { return sk(a) < sk(b) ? -1 : sk(a) > sk(b) ? 1 : (dk(a) < dk(b) ? -1 : dk(a) > dk(b) ? 1 : pk(a) - pk(b)); },
      due: function (a, b) { return dk(a) < dk(b) ? -1 : dk(a) > dk(b) ? 1 : pk(a) - pk(b); },
      prio: function (a, b) { return (pk(a) - pk(b)) || (dk(a) < dk(b) ? -1 : dk(a) > dk(b) ? 1 : 0); } }[S];
    if (cmp) ts = ts.slice().sort(cmp);
    var opt = function (v, l, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>'; };
    var fsel = opt('all|', 'Filtre: Tümü', F.mode + '|' + F.v) +
      (ws.length > 1 ? '<optgroup label="İş paketine göre">' + ws.map(function (w) { return opt('wp|' + w.id, (w.code ? w.code + ' · ' : '') + (w.name || ''), F.mode + '|' + F.v); }).join('') + '</optgroup>' : '') +
      (ppl.length ? '<optgroup label="Sorumluya göre">' + ppl.map(function (a) { return opt('person|' + a, pname(a) || 'Ekip üyesi', F.mode + '|' + F.v); }).join('') + (all.some(function (t) { return !(t.assignees || []).length; }) ? opt('person|none', 'Atanmamış', F.mode + '|' + F.v) : '') + '</optgroup>' : '');
    var h = '<div class="pl-vtools"><select class="pl-vsel" data-ui="vf" aria-label="Filtre">' + fsel + '</select>' +
      '<select class="pl-vsel" data-ui="vs" aria-label="Sıralama">' + opt('manual', 'Elle sıralama', S) + opt('start', 'Başlangıç tarihine göre', S) + opt('due', 'Bitiş tarihine göre', S) + opt('prio', 'Önceliğe göre', S) + '</select>' +
      (ts.length !== all.length ? '<span class="pl-muted sm">' + ts.length + ' / ' + all.length + ' görev</span>' : '') + '</div>';
    var STS = statuses(pid), dId = doneId(pid), known = {}; STS.forEach(function (x) { known[x.id] = 1; });
    STS.forEach(function (st0, i) {
      var g = ts.filter(function (t) { return (known[t.status] ? t.status : STS[0].id) === st0.id; });
      if (!g.length) return;
      h += '<div class="pl-vgrp"><div class="pl-vgh"><span class="pl-dot" style="background:' + st0.color + '"></span>' + esc(st0.label) + '<span class="pl-vgn">' + g.length + '</span></div>' +
        '<div class="pl-list">' + g.map(function (t) { return taskRow(t, pid, st0.id === dId); }).join('') + '</div></div>';
    });
    if (!ts.length) h += '<div class="pl-muted">Filtreye uyan görev yok.</div>';
    return h;
  }
  function taskRow(t, pid, done) {
    var s = statuses(pid).find(function (x) { return x.id === t.status; }) || statuses(pid)[0] || { color: '#797979', label: '' };
    return '<button type="button" class="pl-it pl-click" data-pa="task" data-id="' + esc(t.id) + '"><span class="pl-dot" style="background:' + s.color + '"></span><span class="pl-t"><b' + (done ? ' class="pl-done"' : '') + '>' + esc(t.title || 'Başlıksız görev') + '</b><small>' + esc(s.label) + '</small></span>' + dueLbl(t, pid) +
      '<span class="pl-avs">' + (t.assignees || []).slice(0, 2).map(function (a) { return avatar(a, 22); }).join('') + '</span></button>';
  }
  function stats(pid) {
    var ts = tasksOf(pid), dId = doneId(pid), T = todayStr();
    var c = {}; statuses(pid).forEach(function (s) { c[s.id] = 0; });
    ts.forEach(function (t) { c[t.status] = (c[t.status] || 0) + 1; });
    var open = ts.filter(function (t) { return t.status !== dId; });
    var p = plan(pid);
    var wpPct = p.wps.length ? Math.round(p.wps.reduce(function (a, w) { return a + wpProg(w); }, 0) / p.wps.length) : null;
    var taskPct = ts.length ? Math.round((ts.length - open.length) / ts.length * 100) : 0;
    var next = p.milestones.filter(function (m) { return !m.done && m.date; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; })[0];
    var dg = { draft: 0, review: 0, ok: 0 }; p.components.forEach(function (k) { dg[k.status || 'draft']++; });
    return { c: c, total: ts.length, open: open, over: open.filter(function (t) { return t.due && t.due < T; }).length, wpPct: wpPct, taskPct: taskPct, next: next, dg: dg };
  }
  function stack(pid, c, total) {
    var ss = statuses(pid);
    return '<div class="pl-stack">' + ss.map(function (s) { return c[s.id] ? '<span style="width:' + (c[s.id] / Math.max(1, total) * 100) + '%;background:' + s.color + '" title="' + esc(s.label) + ': ' + c[s.id] + '"></span>' : ''; }).join('') + '</div>' +
      '<div class="pl-legend">' + ss.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.label) + ' <b>' + (c[s.id] || 0) + '</b></span>'; }).join('') + '</div>';
  }
  function secT(title, btn) { return '<div class="pl-sec"><h2>' + esc(title) + '</h2>' + (btn || '') + '</div>'; }
  function editBtn(m, label, pid) { return canEdit(pid) ? '<button type="button" class="pl-btn sm" data-pa="modal" data-m="' + m + '">' + esc(label || 'Düzenle') + '</button>' : ''; }
  function sel(bind, val, opts, attrs) {
    return '<select data-b="' + esc(bind) + '"' + (attrs || '') + '>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(val || '') === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>';
  }
  function memberOpts(pid) { return [['', '—']].concat(members(pid).map(function (id) { return [id, pname(id)]; })); }
  function ro(pid) { return canEdit(pid) ? '' : ' disabled'; }

  /* ---------- Genel bakış ---------- */
  function pageOverview(pid) {
    var p = plan(pid), s = stats(pid), I = p.info, E = canEdit(pid);
    var h = '<div class="pl-in">' + chgBar(pid, { id: 'overview', type: 'overview' });
    var ciInfo = chgInfo(pid, 'overview', p.infoU, p.infoUb, 'info'), liInfo = liveOf(pid + ':info');
    var meta = [['Segment', I.segment], ['Araç', I.vehicle], ['Müşteri', I.customer], ['Güncel faz', (function () { var c = curPhase(p); return c ? c.name + (c.auto ? ' · takvime göre' : '') : ''; })()], ['SOP', I.sop ? (String(I.sop).length > 7 ? fmtD(I.sop) : fmtM(I.sop)) : '']].filter(function (x) { return x[1]; });
    if (meta.length || I.summary) {
      h += '<div' + chgAttr(ciInfo, 'pl-intro', liInfo) + '>' + (ciInfo ? chgAv(ciInfo) : liveAv(liInfo)) + (I.summary ? '<div class="pl-sum">' + clean(I.summaryHtml != null ? I.summaryHtml : esc(I.summary).replace(/\n/g, '<br>')) + '</div>' : '') + '<div class="pl-meta">' + meta.map(function (x) { return '<span>' + x[0] + ': <b>' + esc(x[1]) + '</b></span>'; }).join('') + (E ? '<button type="button" class="pl-link" data-pa="modal" data-m="info">Bilgileri düzenle</button>' : '') + '</div></div>';
    } else if (E) {
      h += '<div class="pl-empty"><b>Proje bilgileri henüz girilmedi.</b><span>Araç, müşteri, segment, güncel faz ve SOP tarihini ekleyerek başla.</span><button type="button" class="pl-btn pri" data-pa="modal" data-m="info">Proje bilgilerini ekle</button></div>';
    }
    // KPI
    var prog = s.wpPct != null ? s.wpPct : s.taskPct;
    h += '<div class="pl-kpis"><div class="pl-kpi"><b class="acc">%' + prog + '</b><span>Genel ilerleme</span><em>' + (s.wpPct != null ? 'İş paketleri ortalaması' : 'Tamamlanan görev oranı') + '</em></div>' +
      '<div class="pl-kpi"><b>' + s.open.length + '</b><span>Açık görev</span><em>' + s.total + ' görevden</em></div>' +
      '<div class="pl-kpi"><b' + (s.over ? ' class="acc"' : '') + '>' + s.over + '</b><span>Geciken</span><em>Bitiş tarihi geçmiş</em></div>' +
      (s.next ? '<div class="pl-kpi"><b>' + daysTo(s.next.date) + ' gün</b><span>' + esc((s.next.code ? s.next.code + ' · ' : '') + (s.next.name || '')) + '</span><em>' + fmtD(s.next.date) + '</em></div>' : '') +
      (hasPage(pid, 'guide') ? '<div class="pl-kpi"><b>' + p.components.length + '</b><span>Tasarım kartı</span><em>' + s.dg.ok + ' onaylı · ' + s.dg.review + ' incelemede</em></div>' : '') + '</div>';
    // alt sayfalar
    h += secT('Alt sayfalar', E ? '<button type="button" class="pl-btn sm" data-kb-addpage="' + esc(pid) + '">Düzenle</button>' : '');
    h += '<div class="pl-cards">';
    p.pages.forEach(function (pg) {
      if (pg.type === 'overview') return;
      if (pg.type === 'board') {
        var up = s.open.slice().sort(function (a, b) { return (a.due || '9') < (b.due || '9') ? -1 : 1; }).slice(0, 3);
        h += card(pg, stack(pid, s.c, s.total) + (up.length ? '<div class="pl-list">' + up.map(function (t) { return taskRow(t, pid); }).join('') + '</div>' : '<div class="pl-muted">Açık görev yok.</div>'));
      } else if (pg.type === 'timeline') {
        var T = todayStr().slice(0, 7);
        var TD = todayStr(), cur = p.phases.find(function (x) { return x.start && x.end && x.start <= TD && TD <= x.end; }) || p.phases.find(function (x) { return x.name === p.info.phase; });
        var body = '';
        if (cur && cur.start && cur.end) { var pc = Math.max(0, Math.min(100, Math.round(dDiff(cur.start, TD) / Math.max(1, dDiff(cur.start, cur.end) + 1) * 100)));
          body += '<div><div class="pl-row sm"><span>Faz: <b>' + esc(cur.name) + '</b> (' + fmtR(cur.start, cur.end) + ')</span><b>%' + pc + '</b></div><div class="pl-bar"><span style="width:' + pc + '%;background:' + (cur.color || '#B9052D') + '"></span></div></div>'; }
        var ms = p.milestones.slice().sort(function (a, b) { return (a.date || '') < (b.date || '') ? -1 : 1; }).slice(0, 4);
        body += ms.length ? '<div class="pl-list">' + ms.map(function (m) { return '<div class="pl-it"><span class="pl-chip' + (m.done ? ' ok' : '') + '">' + esc(m.code || '◆') + '</span><span class="pl-t"><b>' + esc(m.name || '') + '</b></span><span class="pl-muted sm">' + fmtD(m.date) + '</span></div>'; }).join('') + '</div>' : '<div class="pl-muted">Faz, iş paketi ve kilometre taşları henüz eklenmedi.</div>';
        h += card(pg, body);
      } else if (pg.type === 'guide') {
        var n = p.components.length, b2 = '';
        b2 += '<div class="pl-stack">' + ['ok', 'review', 'draft'].map(function (k) { return s.dg[k] ? '<span style="width:' + (s.dg[k] / Math.max(1, n) * 100) + '%;background:' + DSTAT[k].bg + '"></span>' : ''; }).join('') + '</div>';
        b2 += '<div class="pl-legend">' + ['ok', 'review', 'draft'].map(function (k) { return '<span><i style="background:' + DSTAT[k].bg + '"></i>' + DSTAT[k].l + ' <b>' + s.dg[k] + '</b></span>'; }).join('') + '</div>';
        b2 += n ? '<div class="pl-list">' + p.components.slice(0, 3).map(function (k) { var sy = p.systems.find(function (x) { return x.id === k.sys; }); return '<div class="pl-it"><span class="pl-t"><b>' + esc(k.name || 'Adsız komponent') + '</b><small>' + esc(sy ? sy.name : '') + (k.rev ? ' · Rev ' + esc(k.rev) : '') + '</small></span>' + pill(DSTAT[k.status || 'draft']) + '</div>'; }).join('') + '</div>' : '<div class="pl-muted">Henüz komponent kartı yok.</div>';
        h += card(pg, b2);
      } else {
        var txt = String(pg.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        h += card(pg, '<div class="pl-muted">' + esc(txt ? txt.slice(0, 160) + (txt.length > 160 ? '…' : '') : 'Boş sayfa') + '</div>');
      }
    });
    if (E) TEMPLATES.forEach(function (ty) {
      if (ty !== 'note' && hasPage(pid, ty)) return;
      if (ty === 'note') return;
      h += '<button type="button" class="pl-card pl-tpl" data-pa="addtpl" data-t="' + ty + '"><span class="pl-ico">' + ICO[PAGE[ty].icon] + '</span><b>' + PAGE[ty].label + '</b><small>' + PAGE[ty].desc + '</small><span class="pl-link">Şablonu ekle</span></button>';
    });
    h += '</div>';
    // ekip + kapsam
    var mem = members(pid);
    h += '<div class="pl-two"><div class="pl-box">' + secT('Ekip ve sorumluluklar') + '<div class="pl-list">' + (mem.length ? mem.map(function (id, i) {
      var n = s.open.filter(function (t) { return (t.assignees || []).indexOf(id) >= 0; }).length;
      return '<div class="pl-it">' + avatar(id, 34) + '<span class="pl-t"><b>' + esc(pname(id)) + '</b>' + (E ? '<input class="pl-inl" data-b="roles.' + esc(id) + '" value="' + esc(p.roles[id] || '') + '" placeholder="Projedeki rolü / sorumluluğu">' : '<small>' + esc(p.roles[id] || '') + '</small>') + '</span><span class="pl-muted sm nowrap">' + n + ' açık görev</span></div>';
    }).join('') : '<div class="pl-muted">Ekip yok.</div>') + '</div></div>';
    h += '<div class="pl-box">' + secT('Kapsamımız: iş paketleri', editBtn('wps', p.wps.length ? 'Düzenle' : '+ Ekle', pid)) + (p.wps.length ? '<div class="pl-list">' + p.wps.map(function (w) {
      var nt = tasksOf(pid).filter(function (t) { return t.wp === w.id && t.status !== doneId(pid); }).length;
      var ci = chgOf(pid, 'overview', w), li = liveOf(pid + ':wps:' + w.id);
      return '<div' + chgAttr(ci, 'pl-it', li) + '>' + (ci ? chgAv(ci) : liveAv(li)) + '<span class="pl-chip">' + esc(w.code || 'WP') + '</span><span class="pl-t"><b>' + esc(w.name || '') + '</b><small>' + (w.start ? fmtR(w.start, w.end) + ' · ' : '') + esc(onames(w)) + (nt ? ' · ' + nt + ' açık görev' : '') + '</small><span class="pl-bar"><span style="width:' + wpProg(w) + '%"></span></span></span><b class="sm nowrap">%' + wpProg(w) + '</b></div>';
    }).join('') + '</div>' : '<div class="pl-muted">Projede yapmakla görevli olduğumuz işleri (iş paketleri) ekle.</div>' + (E ? '<div class="pl-row g8"><button type="button" class="pl-btn sm" data-pa="wpsStd">Hazır iş paketlerini ekle</button><span class="pl-muted sm">Mimari, paketleme, simülasyon, komponent tasarımı, DFMEA, prototip/test</span></div>' : '')) + '</div></div>';
    // sistemler
    h += '<div class="pl-box">' + secT('Sistemler', editBtn('systems', p.systems.length ? 'Düzenle' : '+ Ekle', pid)) + (p.systems.length ? '<div class="pl-scroll"><table class="pl-tbl"><thead><tr><th>Sistem</th><th>Sorumlu</th><th class="num">Komponent</th><th class="num">Açık görev</th><th>Tasarım durumu</th></tr></thead><tbody>' + p.systems.map(function (sy) {
      var ks = p.components.filter(function (k) { return k.sys === sy.id; });
      var ot = tasksOf(pid).filter(function (t) { return t.sys === sy.id && t.status !== doneId(pid); }).length;
      var ci = chgOf(pid, 'overview', sy), li = liveOf(pid + ':systems:' + sy.id);
      return '<tr' + chgAttr(ci, '', li) + '><td><span class="pl-row g8">' + chgAv(ci, true) + liveAv(li, true) + '<b class="fw5">' + esc(sy.name || '') + '</b></span></td><td><span class="pl-row g8">' + ownersOf(sy).map(function (id) { return avatar(id, 22); }).join('') + '<span class="sm">' + esc(onames(sy)) + '</span></span></td><td class="num">' + ks.length + '</td><td class="num">' + ot + '</td><td>' + (ks.length ? ks.map(function (k) { return pill(DSTAT[k.status || 'draft']); }).join(' ') : '<span class="pl-muted sm">—</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="pl-muted">Projede üzerinde çalıştığımız sistemleri ekle (ör. batarya termal yönetimi, HVAC).</div>') + '</div>';
    return h + '</div>';
  }
  function card(pg, body) {
    return '<div class="pl-card pl-click" data-pa="sub" data-id="' + esc(pg.id) + '"><div class="pl-cardh"><span class="pl-ico">' + ICO[PAGE[pg.type].icon] + '</span><h3>' + esc(pageLabel(pg)) + '</h3><span class="pl-go">Aç →</span></div>' + body + '</div>';
  }

  /* ---------- Zaman çizelgesi ---------- */
  function pageTimeline(pid) {
    var p = plan(pid), E = canEdit(pid);
    var h = '<div class="pl-in wide">' + chgBar(pid, { id: 'timeline', type: 'timeline' }) + '<div class="pl-tools"><div class="pl-seg"><button type="button" data-pa="tl" data-v="gantt" class="' + (UI.tl === 'gantt' ? 'on' : '') + '">Gantt</button><button type="button" data-pa="tl" data-v="v" class="' + (UI.tl === 'v' ? 'on' : '') + '">V-döngüsü</button></div>' +
      (UI.tl === 'gantt' ? '<div class="pl-seg"><button type="button" data-pa="zoom" data-v="month" class="' + (UI.zoom === 'month' ? 'on' : '') + '">Ay</button><button type="button" data-pa="zoom" data-v="quarter" class="' + (UI.zoom === 'quarter' ? 'on' : '') + '">Çeyrek</button></div><div class="pl-seg"><button type="button" data-pa="hol" class="' + (UI.hol ? 'on' : '') + '" title="Resmi tatilleri ve dini bayramları göster / gizle">Tatiller</button></div>' : '') +
      '<span class="pl-sp"></span>' + (E ? (UI.tl === 'gantt' && (p.phases.length > 1 || p.wps.length > 1) ? '<button type="button" class="pl-btn sm" data-pa="sortall" title="Fazları ve iş paketlerini başlangıç tarihine göre sıralar">Başlangıca göre sırala</button>' : '') + '<button type="button" class="pl-btn sm" data-pa="modal" data-m="phases">Fazlar</button><button type="button" class="pl-btn sm" data-pa="modal" data-m="wps">İş paketleri</button><button type="button" class="pl-btn sm" data-pa="modal" data-m="milestones">Kilometre taşları</button>' : '') + '</div>';
    if (UI.tl === 'gantt') {
      if (!p.phases.length && !p.wps.length && !p.milestones.length) h += '<div class="pl-empty"><b>Zaman çizelgesi boş.</b><span>Proje fazlarını (Konsept, Ön tasarım, Detay tasarım…), iş paketlerini ve gate/kilometre taşlarını ekle; Gantt otomatik çizilir.</span>' + (E ? '<div class="pl-row g8"><button type="button" class="pl-btn pri" data-pa="modal" data-m="phases">Faz ekle</button><button type="button" class="pl-btn" data-pa="phasesStd">Standart fazları ekle</button></div>' : '') + '</div>';
      else h += gantt(pid);
    } else h += vcycle(pid);
    return h + '</div>';
  }
  function range(p) {
    var a = [], b = [];
    p.phases.forEach(function (x) { if (x.start) a.push(x.start); if (x.end) b.push(x.end); });
    p.wps.forEach(function (x) { if (x.start) a.push(x.start); if (x.end) b.push(x.end); });
    p.milestones.forEach(function (x) { if (x.date) { a.push(x.date.slice(0, 7)); b.push(x.date.slice(0, 7)); } });
    // iş paketlerine bağlı görevlerin tarihleri de takvime dahil (Gantt'ta görev satırı kesilmesin)
    var wids = {}; p.wps.forEach(function (w) { wids[w.id] = 1; });
    (st().tasks || []).forEach(function (t) { if (!t.wp || !wids[t.wp]) return; [t.start, t.due].forEach(function (d) { if (d) { a.push(d); b.push(d); } }); });
    // takvim, proje tarihleriyle birlikte tüm faz/iş paketi/kilometre taşlarını kapsar (biri dışarı taşsa da kesilmez)
    if (p.info.start) a.push(p.info.start); if (p.info.end) b.push(p.info.end);
    a = a.map(function (v) { return String(v).slice(0, 7); }).sort(); b = b.map(function (v) { return String(v).slice(0, 7); }).sort();
    var s = a[0], e = b.slice(-1)[0];
    var T = todayStr().slice(0, 7);
    if (!s) s = T; if (!e || e < s) { var y = +s.slice(0, 4) + 1; e = y + s.slice(4); }
    return [s, e];
  }
  function gantt(pid) {
    var p = plan(pid), r = range(p), m0 = mIdx(r[0]), m1 = mIdx(r[1]) + 1, nm = Math.max(1, m1 - m0);
    // gün ölçeği: her gün eşit genişlikte (Ay görünümünde günler ve haftalar görünür)
    function mStart(mi) { return Math.floor(mi / 12) + '-' + String(mi % 12 + 1).padStart(2, '0') + '-01'; }
    var gs = mStart(m0), ge = mStart(m1), tot = Math.max(1, wdc(gs, ge));
    var dpx = UI.zoom === 'month' ? 11 : 1.05, W = Math.round(tot * dpx);
    function xd(d) { return wdc(gs, d) * dpx; }
    function P(v) { return (Math.max(0, Math.min(W, v)) / W * 100).toFixed(4) + '%'; }
    var months = '', grid = '';
    for (var i = 0; i < nm; i++) {
      var mi = m0 + i, y = Math.floor(mi / 12), mo = mi % 12, mw = wdc(mStart(mi), mStart(mi + 1)) * dpx;
      if (UI.zoom === 'month') months += '<div style="width:' + P(mw) + '"><span><b>' + MONF[mo] + '</b>' + (mo === 0 || i === 0 ? ' ' + y : '') + '</span></div>';
      else if (mo % 3 === 0 || i === 0) { var span = Math.min(3 - (mo % 3), nm - i); months += '<div style="width:' + P(wdc(mStart(mi), mStart(mi + span)) * dpx) + '">' + (mo < 3 || i === 0 ? '<b>' + y + '</b>' : '&nbsp;') + '<span>Ç' + (Math.floor(mo / 3) + 1) + '</span></div>'; }
      grid += '<div style="width:' + P(mw) + ';' + (UI.zoom === 'quarter' && mo % 3 !== 0 ? 'border-left-color:transparent' : '') + '"></div>';
    }
    // ISO hafta numaraları + haftayı 5 iş gününe bölen çizgiler (hafta başı/bitişi düz, aradaki günler kesikli)
    var weeks = '', wlayer = '', mlines = '';
    // ay sınırları: her ayın başladığı yerde belirgin, düz bir çizgi (başlıktan satırların altına kadar)
    if (UI.zoom === 'month') for (var mj = 1; mj < nm; mj++) mlines += '<i style="left:' + P(xd(mStart(m0 + mj))) + '"></i>';
    if (mlines) mlines = '<div class="g-mol">' + mlines + '</div>';
    // tatil günleri: hafta içine denk gelenler sütun olarak boyanır (hafta sonları zaten takvimde yok); isim yazılmaz, üzerine gelince görünür
    var hcols = '', hstrip = '';
    if (UI.hol) {
      var HD = holidays(), DNM = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
      Object.keys(HD).forEach(function (d) {
        if (d < gs || d >= ge) return;
        var wd = dParse(d).getUTCDay(); if (wd === 0 || wd === 6) return;
        var L = HD[d], x = xd(d), tip = esc(L.map(function (o) { return o.n; }).join(' + ') + ' · ' + fmtD(d) + ' ' + DNM[wd]);
        var cls = L.length > 1 ? (L[0].t !== L[1].t ? 'mix' : L[0].t) : L[0].t, half = L.every(function (o) { return o.half; });
        var st = 'left:' + P(x) + ';width:' + (dpx / W * 100).toFixed(4) + '%';
        hcols += '<i class="' + cls + (half ? ' half' : '') + '" style="' + st + '"></i>';
        hstrip += '<i class="' + cls + (half ? ' half' : '') + '" style="' + st + '" title="' + tip + '"></i>';
      });
      if (hcols) { hcols = '<div class="g-hol">' + hcols + '</div>'; hstrip = '<div class="g-hols">' + hstrip + '</div>'; }
    }
    if (UI.zoom === 'month') {
      var dd = mondayOf(gs), T0 = todayStr();
      for (; dd < ge; dd = addDays(dd, 7)) {
        var nx = addDays(dd, 7), a1 = Math.max(0, xd(dd)), b1 = Math.min(W, xd(nx)); if (b1 - a1 < 14) continue;
        var now = T0 >= dd && T0 < nx;
        weeks += '<span class="g-wk' + (now ? ' now' : '') + '"' + (now ? ' title="Bu hafta"' : '') + ' style="left:' + P(a1) + ';width:' + P(b1 - a1) + '"><em>H' + isoW(dd) + '</em></span>';
      }
      // desen, takvim başlangıcından önceki pazartesiden başlar; yarım ilk hafta da gün çizgisi alır (kenarda kırpılır)
      var fm0 = mondayOf(gs), off = fm0 < gs ? wdc(fm0, gs) * dpx : 0;
      var L0 = -off, LW = W + off;
      if (LW > 0) {
        var per = 5 * dpx / LW * 100, q = function (k) { return (per * k / 5).toFixed(5) + '%'; };
        var solid = 'repeating-linear-gradient(to right,var(--gwl) 0,var(--gwl) 1px,transparent 1px,transparent ' + q(5) + ')';
        var dash = 'repeating-linear-gradient(to right,transparent 0' + [1, 2, 3, 4].map(function (k) { return ',transparent ' + q(k) + ',var(--gdl) ' + q(k) + ',var(--gdl) calc(' + q(k) + ' + 1px),transparent calc(' + q(k) + ' + 1px)'; }).join('') + ',transparent ' + q(5) + ')';
        var lp = (L0 / W * 100).toFixed(4) + '%';
        wlayer = '<div class="g-glc"><div class="g-wkl" style="left:' + lp + ';background-image:' + solid + '"></div><div class="g-dyl" style="left:' + lp + ';background-image:' + dash + '"></div></div>';
      }
    }
    var T = todayStr(), tx = xd(T), showT = T >= gs && T < ge && tx >= 0 && tx <= W;
    var today = showT ? '<div class="g-today" style="left:' + P(tx) + '"></div>' : '';
    var DR = canEdit(pid);
    function row(lab, cls, inner, dk, id, grp, ci, li) { if (li === undefined && dk) li = liveOf(pid + ':' + (dk === 'phase' ? 'phases' : 'wps') + ':' + id); return '<div class="g-lab ' + cls + (ci ? ' pl-chg' : '') + (li ? ' pl-live' : '') + '"' + (ci || li ? ' style="' + (ci ? '--cc:' + ci.bg + ';' : '') + (li ? '--lc:' + li.bg + ';' : '') + '"' : '') + '' + (dk ? ' data-gk="' + dk + '" data-gid="' + esc(id) + '" data-grp="' + esc(grp || '') + '"' + (DR ? ' draggable="true" title="Çift tıkla: adı düzenle · Sürükle: sırala"' : '') : (grp != null ? ' data-gk="grp" data-grp="' + esc(grp) + '"' : '')) + '>' + (dk && DR ? '<span class="g-grip" aria-hidden="true">⋮⋮</span>' : '') + lab + chgAv(ci, true) + liveAv(li, true) + '</div><div class="g-tl ' + cls + '"><div class="g-grid">' + grid + '</div>' + hcols + wlayer + mlines + today + inner + '</div>'; }
    function bar(w, color) {
      if (!w.start) return '';
      var a = xd(w.start), b = xd(addDays(w.end || w.start, 1));
      return '<div class="g-bar' + (DR ? ' g-ed' : '') + '" data-bk="wp" data-bid="' + esc(w.id) + '" data-s="' + esc(w.start) + '" data-e="' + esc(w.end || w.start) + '" title="' + esc((w.code ? w.code + ' · ' : '') + (w.name || '') + ' · %' + wpProg(w) + ' · ' + fmtR(w.start, w.end) + (DR ? ' · Kenarlardan çekerek uzat/kısalt, ortadan tutup kaydır (günlük) · Çift tıkla: adı düzenle' : '')) + '" style="left:' + P(a) + ';width:' + P(b - a) + ';background:' + color + '"><span class="fill" style="width:' + wpProg(w) + '%"></span><span class="tx">' + (b - a > 110 ? esc(onames(w)) : '') + '</span>' + (DR ? '<span class="g-h l" data-edge="s"></span><span class="g-h r" data-edge="e"></span>' : '') + '</div>';
    }
    var STS = statuses(pid), STM = {}; STS.forEach(function (x) { STM[x.id] = x; });
    var DID = doneId(pid), PC = (proj(pid) || {}).code || '';
    function taskRows(ts) {
      return ts.slice().sort(function (a, b) { var x = a.start || a.due || '9999', y = b.start || b.due || '9999'; return x < y ? -1 : x > y ? 1 : 0; }).map(function (t) {
        var sd = STM[t.status] || STS[0] || { label: '', color: '#797979' }, s0 = t.start || t.due, e0 = t.due || t.start;
        if (s0 && e0 && e0 < s0) e0 = s0;
        var done = t.status === DID, late = !done && !!t.due && t.due < T;
        var key = PC ? PC + '-' + t.num : '', when = s0 ? (t.start && t.due ? fmtR(t.start, t.due) : (t.due ? 'Bitiş ' + fmtD(t.due) : 'Başl. ' + fmtD(t.start))) : 'Tarih yok';
        var tip = esc((key ? key + ' · ' : '') + (t.title || 'Başlıksız görev') + ' · ' + sd.label + ' · ' + when + (late ? ' · gecikti' : '') + (t.start ? '' : (t.due ? ' · başlangıç tarihi yok' : '')));
        var inner = '';
        if (s0) { var a = xd(s0), b = xd(addDays(e0, 1)); inner = '<div class="g-bar g-task' + (DR ? ' g-ed' : '') + (done ? ' done' : '') + (late ? ' late' : '') + (t.start ? '' : ' nostart') + '" data-pa="task" data-id="' + esc(t.id) + '" data-bk="task" data-bid="' + esc(t.id) + '" data-s="' + esc(s0) + '" data-e="' + esc(e0) + '" title="' + tip + (DR ? ' · Kenarlardan çekerek uzat/kısalt, ortadan tutup kaydır · Tıkla: görevi aç' : '') + '" style="left:' + P(a) + ';width:' + P(b - a) + ';background:' + sd.color + '">' + (DR ? '<span class="g-h l" data-edge="s"></span><span class="g-h r" data-edge="e"></span>' : '') + '</div>'; }
        var lab = '<button type="button" class="g-tk" data-pa="task" data-id="' + esc(t.id) + '" title="' + tip + '"><span class="pl-dot" style="background:' + sd.color + '"></span><span class="g-tkb"><span class="g-nm' + (done ? ' done' : '') + '">' + esc(t.title || 'Başlıksız görev') + '</span><small class="g-tkd' + (late ? ' late' : '') + '">' + esc(when) + (late ? ' <span class="kb-late">Gecikti</span>' : '') + '</small></span></button>';
        return row(lab, 'tk', inner, null, null, null);
      }).join('');
    }
    function wpRow(w, color, grp) {
      var ts = wpTasks(w).filter(function (t) { return t.projectId === pid; }), open = ts.length && gxSet()[w.id];
      var tg = ts.length ? '<button type="button" class="g-tg" data-pa="gx" data-id="' + esc(w.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '" title="' + (open ? 'Görevleri gizle' : 'Görevleri göster (' + ts.length + ')') + '">' + (open ? '▾' : '▸') + '</button>' : '<span class="g-tg-sp"></span>';
      var h0 = row(tg + '<span class="pl-chip">' + esc(w.code || 'WP') + '</span><span class="g-nm">' + esc(w.name || '') + '</span><small>%' + wpProg(w) + '</small>', 'wp', bar(w, color), 'wp', w.id, grp, chgOf(pid, 'timeline', w));
      return open ? h0 + taskRows(ts) : h0;
    }
    var glw = 0; try { glw = +localStorage.getItem('kb-glw') || 0; } catch (x) {}
    var h = '<div class="gantt"' + (glw ? ' style="--glw:' + glw + 'px"' : '') + '><div class="g-wrap"><div class="g-tbl" data-gs="' + gs + '" data-ge="' + ge + '" style="grid-template-columns:max-content minmax(' + W + 'px,1fr)">';
    h += '<div class="g-lab g-head' + (weeks ? ' wk' : '') + '">Faz / iş paketi<span class="g-colrs" title="Sürükleyerek sütun genişliğini ayarla" aria-hidden="true"></span></div><div class="g-tl g-head' + (weeks ? ' wk' : '') + '"><div class="g-months">' + months + '</div>' + (weeks ? '<div class="g-weeks">' + weeks + '</div>' : '') + mlines + hstrip + (showT ? '<div class="g-today-l" style="left:' + P(tx) + '">BUGÜN</div>' : '') + '</div>';
    var msCi = null, msLi = null; p.milestones.forEach(function (m) { var c = chgOf(pid, 'timeline', m); if (c && (!msCi || c.at > msCi.at)) msCi = c; msLi = msLi || liveOf(pid + ':milestones:' + m.id); });
    if (p.milestones.length) h += row('Kilometre taşları', 'ph', p.milestones.filter(function (m) { return m.date; }).map(function (m) { var xx = xd(m.date); return '<span class="g-ms' + (DR ? ' g-ed' : '') + '" data-bk="ms" data-bid="' + esc(m.id) + '" data-s="' + esc(m.date) + '" data-e="' + esc(m.date) + '" title="' + esc((m.code ? m.code + ' · ' : '') + (m.name || '') + ' · ' + fmtD(m.date) + (DR ? ' · Sürükleyerek tarihini değiştir' : '')) + '" style="left:clamp(13px,' + P(xx) + ',calc(100% - 13px));background:' + (m.done ? '#2E8B57' : 'var(--surface-page)') + '"></span>' + (xx > W - 60 ? '<span class="g-ms-l" style="right:calc(100% - clamp(13px,' + P(xx) + ',calc(100% - 13px)) + 12px)">' : '<span class="g-ms-l" style="left:calc(clamp(13px,' + P(xx) + ',calc(100% - 13px)) + 12px)">') + esc(m.code || m.name || '') + '</span>'; }).join(''), null, null, null, msCi, msLi);
    var used = {};
    p.phases.forEach(function (ph) {
      var c = ph.color || '#797979';
      var a = ph.start ? xd(ph.start) : 0, b = ph.end ? xd(addDays(ph.end, 1)) : a;
      h += row('<span class="pl-sw" style="background:' + c + '"></span><span class="g-nm">' + esc(ph.name || '') + '</span><small>' + (ph.start ? fmtR(ph.start, ph.end) : '') + '</small>', 'ph', ph.start ? '<div class="g-bar phase' + (DR ? ' g-ed' : '') + '" data-bk="phase" data-bid="' + esc(ph.id) + '" data-s="' + esc(ph.start) + '" data-e="' + esc(ph.end || ph.start) + '" title="' + esc((ph.name || '') + (DR ? ' · Kenarlardan çekerek uzat/kısalt, ortadan tutup kaydır (günlük) · Çift tıkla: adı düzenle' : '')) + '" style="left:' + P(a) + ';width:' + P(b - a) + ';background:' + c + '">' + (DR ? '<span class="g-h l" data-edge="s"></span><span class="g-h r" data-edge="e"></span>' : '') + '</div>' : '', 'phase', ph.id, ph.id, chgOf(pid, 'timeline', ph));
      p.wps.forEach(function (w) {
        if (used[w.id]) return;
        var manual = w.phase && p.phases.some(function (x) { return x.id === w.phase; });
        var hit = manual ? w.phase === ph.id : autoPhaseOf(p, w) === ph.id;
        if (hit) { used[w.id] = 1; h += wpRow(w, c, ph.id); }
      });
    });
    var rest = p.wps.filter(function (w) { return !used[w.id]; });
    if (rest.length) { if (p.phases.length) h += row('Diğer iş paketleri', 'ph', '', null, null, ''); rest.forEach(function (w) { h += wpRow(w, '#0087A0', ''); }); }
    h += '</div></div></div><div class="pl-legend"><span><i class="dia" style="background:#2E8B57"></i>Tamamlanan kilometre taşı</span><span><i class="dia" style="background:var(--surface-page);border:1px solid var(--text-secondary)"></i>Planlanan kilometre taşı</span><span><i style="background:rgba(0,0,0,.3)"></i>Çubuğun koyu kısmı: gerçekleşen ilerleme</span><span><i style="background:#B9052D"></i>Bugün</span><span><i style="background:#0087A0;height:8px"></i>Görev (renk = durum; ▸ ile aç)</span><span><i style="background:transparent;box-shadow:0 0 0 2px #B9052D;height:8px"></i>Geciken görev</span>' + (UI.hol ? '<span><i class="hl r"></i>Resmi tatil</span><span><i class="hl d"></i>Dini bayram</span><span><i class="hl d half"></i>Yarım gün (arife)</span>' : '') + '</div>';
    return h;
  }
  function vPct(p, id) {
    var ws = p.wps.filter(function (w) { return w.v === id; });
    if (ws.length) return { v: Math.round(ws.reduce(function (a, w) { return a + wpProg(w); }, 0) / ws.length), auto: true };
    return { v: +p.vcycle[id] || 0, auto: false };
  }
  function vcycle(pid) {
    var p = plan(pid), BW = 190, BH = 64;
    var pos = {}; VSTEPS.forEach(function (n, i) { pos[n.id] = { x: 40 + i * 105, y: n.side === 'B' ? 430 : 40 + Math.min(i, 8 - i) * 100 }; });
    var sv = '<svg viewBox="0 0 1110 520" role="img" aria-label="V-döngüsü"><defs><marker id="plar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="var(--text-muted)"/></marker></defs>';
    VSTEPS.filter(function (n) { return n.pair; }).forEach(function (n) {
      var a = pos[n.id], b = pos[n.pair], y = a.y + BH / 2;
      sv += '<line x1="' + (a.x + BW + 8) + '" y1="' + y + '" x2="' + (b.x - 8) + '" y2="' + y + '" stroke="var(--border-default)" stroke-width="1.5" stroke-dasharray="5 5"/>' + (b.x - a.x - BW < 80 ? '' : '<text x="' + ((a.x + BW + b.x) / 2) + '" y="' + (y - 6) + '" text-anchor="middle" font-size="11" fill="var(--text-muted)">doğrular</text>');
    });
    for (var i = 0; i < VSTEPS.length - 1; i++) {
      var A = VSTEPS[i], B = VSTEPS[i + 1], a = pos[A.id], b = pos[B.id], x1, y1, x2, y2;
      if (A.side === 'L') { x1 = a.x + BW * .5; y1 = a.y + BH; x2 = b.x + (B.side === 'B' ? BW * .2 : BW * .5); y2 = b.y - 2; }
      else { x1 = a.x + BW * (A.side === 'B' ? .8 : .7); y1 = a.y; x2 = b.x + BW * .5; y2 = b.y + BH + 2; }
      sv += '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" stroke="var(--text-muted)" stroke-width="1.5" marker-end="url(#plar)"/>';
    }
    VSTEPS.forEach(function (n) {
      var q = pos[n.id], pc = vPct(p, n.id).v, col = pc >= 100 ? '#2E8B57' : (pc > 0 ? '#0087A0' : '#BDBDBD');
      sv += '<g class="vnode' + (UI.vSel === n.id ? ' sel' : '') + '" data-pa="v" data-id="' + n.id + '" tabindex="0" role="button" aria-label="' + esc(n.l) + ' %' + pc + '"><rect class="box" x="' + q.x + '" y="' + q.y + '" width="' + BW + '" height="' + BH + '" rx="6"/><rect x="' + q.x + '" y="' + q.y + '" width="5" height="' + BH + '" rx="2" fill="' + col + '"/>' +
        '<text x="' + (q.x + 16) + '" y="' + (q.y + 22) + '" font-size="13" font-weight="600">' + esc(n.l) + '</text><text class="sub" x="' + (q.x + 16) + '" y="' + (q.y + 38) + '">' + esc(n.s) + '</text>' +
        '<rect x="' + (q.x + 16) + '" y="' + (q.y + 48) + '" width="' + (BW - 62) + '" height="5" rx="2.5" fill="var(--surface-muted)"/><rect x="' + (q.x + 16) + '" y="' + (q.y + 48) + '" width="' + ((BW - 62) * pc / 100) + '" height="5" rx="2.5" fill="' + col + '"/><text x="' + (q.x + BW - 12) + '" y="' + (q.y + 54) + '" text-anchor="end" font-size="11" font-weight="600" class="pc">%' + pc + '</text></g>';
    });
    sv += '<text x="60" y="505" font-size="11" fill="var(--text-muted)" letter-spacing=".08em">TANIMLAMA VE TASARIM →</text><text x="1050" y="505" text-anchor="end" font-size="11" fill="var(--text-muted)" letter-spacing=".08em">← DOĞRULAMA VE VALİDASYON</text></svg>';
    var h = '<div class="pl-vwrap">' + sv + '</div><div class="pl-legend"><span><i style="background:#2E8B57"></i>Tamamlandı</span><span><i style="background:#0087A0"></i>Devam ediyor</span><span><i style="background:#BDBDBD"></i>Başlamadı</span><span class="pl-muted">Bir adıma tıkla: bağlı iş paketleri ve görevler aşağıda listelenir. İş paketlerine V-döngüsü adımı atadığında ilerleme otomatik hesaplanır.</span></div>';
    if (UI.vSel) {
      var n = VSTEPS.find(function (k) { return k.id === UI.vSel; }), vp = vPct(p, n.id);
      var ws = p.wps.filter(function (w) { return w.v === n.id; }), ids = ws.map(function (w) { return w.id; });
      var ts = tasksOf(pid).filter(function (t) { return ids.indexOf(t.wp) >= 0; });
      h += '<div class="pl-box">' + secT(n.l + ' · %' + vp.v) +
        (!vp.auto && canEdit(pid) ? '<label class="pl-row g8 sm">İlerleme (elle) <input type="number" min="0" max="100" class="pl-num" data-b="vcycle.' + n.id + '" data-t="num" value="' + vp.v + '"> %</label>' : '') +
        (ws.length ? '<div class="pl-list">' + ws.map(function (w) { return '<div class="pl-it"><span class="pl-chip">' + esc(w.code || 'WP') + '</span><span class="pl-t"><b>' + esc(w.name || '') + '</b><small>' + esc([onames(w), w.start ? fmtR(w.start, w.end) : ''].filter(Boolean).join(' · ')) + '</small></span><b class="sm">%' + wpProg(w) + '</b></div>'; }).join('') + '</div>' : '<div class="pl-muted">Bu adıma bağlı iş paketi yok. İş paketleri penceresinden "V-döngüsü adımı" seçerek bağlayabilirsin.</div>') +
        (ts.length ? vTaskList(pid, ts, ws) : '') + '</div>';
    }
    return h;
  }

  /* ---------- Tasarım rehberi ---------- */
  function pageGuide(pid) {
    var p = plan(pid), E = canEdit(pid);
    var comps = p.components;
    var selId = UI.dg[pid];
    if (!selId || !p.components.some(function (k) { return k.id === selId; })) selId = UI.dg[pid] = (comps[0] || p.components[0] || {}).id;
    var h = '<div class="pl-in">' + chgBar(pid, { id: 'guide', type: 'guide' }) + (E ? '<div class="pl-tools"><span class="pl-sp"></span><button type="button" class="pl-btn sm" data-pa="modal" data-m="systems">Sistemler</button><button type="button" class="pl-btn sm pri" data-pa="addcomp">+ Komponent kartı</button></div>' : '');
    if (!p.components.length) {
      h += '<div class="pl-empty"><b>Sistem Tasarımı sayfası boş.</b><span>' + (p.systems.length ? 'Her komponent için gereksinimleri, tasarım kurallarını, clearance değerlerini ve standartları tek kartta topla.' : 'Önce projedeki sistemleri ekle, sonra her sistemin komponentleri için kart oluştur.') + '</span>' + (E ? (p.systems.length ? '<button type="button" class="pl-btn pri" data-pa="addcomp">İlk komponent kartını ekle</button>' : '<button type="button" class="pl-btn pri" data-pa="modal" data-m="systems">Sistem ekle</button>') : '') + '</div></div>';
      return h;
    }
    h += '<div class="pl-dg"><div class="pl-dgl">';
    var groups = p.systems.map(function (sy) { return { sys: sy.id, name: sy.name || 'Adsız sistem', ks: comps.filter(function (k) { return k.sys === sy.id; }) }; });
    var orphan = comps.filter(function (k) { return !p.systems.some(function (sy) { return sy.id === k.sys; }); });
    if (orphan.length) groups.push({ name: 'Sistem atanmamış', ks: orphan });
    groups.forEach(function (g) { h += '<div class="pl-dgg"><div class="pl-dgs">' + esc(g.name) + '</div>' + (!g.ks.length ? (E && g.sys ? '<button type="button" class="pl-dgadd" data-pa="addcomp" data-sys="' + esc(g.sys) + '">+ Kart ekle</button>' : '<div class="pl-dgnone">Henüz kart yok</div>') : '') + g.ks.map(function (k) { var ci = chgOf(pid, 'guide', k), li = liveOf(pid + ':components:' + k.id); return '<button type="button"' + chgAttr(ci, k.id === selId ? 'on' : '', li) + ' data-pa="dg" data-id="' + esc(k.id) + '"><span>' + esc(k.name || 'Adsız komponent') + '</span>' + chgAv(ci, true) + liveAv(li, true) + pill(DSTAT[k.status || 'draft']) + '</button>'; }).join('') + '</div>'; });
    h += '</div>';
    var ki = p.components.findIndex(function (k) { return k.id === selId; }), k = p.components[ki];
    if (k) {
      var B = 'components.' + ki + '.', D = ro(pid);
      var kci = chgOf(pid, 'guide', k), kli = liveOf(pid + ':components:' + k.id);
      h += '<div' + chgAttr(kci, 'pl-box pl-comp', kli) + '>' + chgAv(kci) + (kli ? '<div class="pl-livebar" style="--lc:' + kli.bg + '">' + liveAv(kli, true) + '<span><b>' + esc(kli.name) + '</b>' + (kli.more ? ' ve ' + kli.more + ' kişi daha' : '') + ' şu an bu kartı açmış. Birlikte düzenleyebilirsiniz; yazdıklarınız anında birleşir.</span></div>' : '');
      h += '<input class="pl-ttl" data-b="' + B + 'name" value="' + esc(k.name || '') + '" placeholder="Komponent adı"' + D + '>';
      h += '<div class="pl-props">' +
        '<label>Sistem' + sel(B + 'sys', k.sys, [['', '—']].concat(p.systems.map(function (s) { return [s.id, s.name || 'Adsız sistem']; })), D) + '</label>' +
        '<label>Onay durumu' + sel(B + 'status', k.status || 'draft', Object.keys(DSTAT).map(function (x) { return [x, DSTAT[x].l]; }), D) + '</label>' +
        '<label>Revizyon<input data-b="' + B + 'rev" value="' + esc(k.rev || '') + '" placeholder="A"' + D + '></label>' +
        '<div class="pl-plab">Sorumlular<div class="pl-owners">' + ownersOf(k).map(function (id) { return '<span class="pl-own">' + avatar(id, 22) + '<span>' + esc(pname(id)) + '</span>' + (E ? '<button type="button" class="pl-x" title="Sorumluyu çıkar" aria-label="' + esc(pname(id)) + ' sorumlulardan çıkar" data-pa="ownrm" data-cid="' + esc(k.id) + '" data-id="' + esc(id) + '">×</button>' : '') + '</span>'; }).join('') +
          (E ? '<button type="button" class="pl-ownadd" data-pa="ownpick" data-cid="' + esc(k.id) + '">+ Ekle</button>' : (ownersOf(k).length ? '' : '<span class="pl-muted">—</span>')) + '</div></div></div>';
      h += secT('Gereksinimler', E ? '<button type="button" class="pl-btn sm" data-pa="addrow" data-path="' + B + 'reqs" data-n="2">+ Satır</button>' : '');
      h += k.reqs.length ? '<div class="pl-scroll"><table class="pl-tbl ed"><thead><tr><th style="width:150px">Kod</th><th>Gereksinim</th>' + (E ? '<th style="width:36px"></th>' : '') + '</tr></thead><tbody>' + k.reqs.map(function (r, i) { return '<tr><td><input class="mono" data-b="' + B + 'reqs.' + i + '.0" value="' + esc(r[0] || '') + '" placeholder="REQ-01"' + D + '></td><td><input data-b="' + B + 'reqs.' + i + '.1" value="' + esc(r[1] || '') + '" placeholder="ör. Basınç düşümü ≤ 0,30 bar"' + D + '></td>' + (E ? '<td>' + delBtn(B + 'reqs', i) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="pl-muted">Gereksinim yok.</div>';
      var rulesHtml = k.rulesHtml != null ? k.rulesHtml : (k.rules.length ? '<ul>' + k.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' : '');
      h += secT('Tasarım kuralları') + '<div class="pl-notes kb-rte-ed" data-kind="plan" data-b="' + B + 'rulesHtml" data-t="html" data-lines="' + B + 'rules" contenteditable="' + (E ? 'true' : 'false') + '" data-ph="Kuralları yaz; listeye çevirmek için metni seçip madde işaretini kullan. Ör. Minimum bükme yarıçapı 3×D">' + clean(rulesHtml) + '</div>';
      h += secT('Clearance değerleri', E ? '<button type="button" class="pl-btn sm" data-pa="addrow" data-path="' + B + 'clear" data-n="3">+ Satır</button>' : '');
      h += k.clear.length ? '<div class="pl-scroll"><table class="pl-tbl ed"><thead><tr><th>Komşu parça / bölge</th><th class="num" style="width:120px">Statik (mm)</th><th class="num" style="width:120px">Dinamik (mm)</th>' + (E ? '<th style="width:36px"></th>' : '') + '</tr></thead><tbody>' + k.clear.map(function (c, i) { return '<tr><td><input data-b="' + B + 'clear.' + i + '.0" value="' + esc(c[0] || '') + '" placeholder="ör. Yüksek gerilim kabloları"' + D + '></td><td><input class="num" data-b="' + B + 'clear.' + i + '.1" data-t="mm" inputmode="decimal" pattern="\\s*[0-9]+([.,][0-9]+)?\\s*" title="Milimetre cinsinden sayı girin (ör. 25 veya 0,5)" value="' + esc(c[1] || '') + '"' + D + '></td><td><input class="num" data-b="' + B + 'clear.' + i + '.2" data-t="mm" inputmode="decimal" pattern="\\s*[0-9]+([.,][0-9]+)?\\s*" title="Milimetre cinsinden sayı girin (ör. 25 veya 0,5)" value="' + esc(c[2] || '') + '"' + D + '></td>' + (E ? '<td>' + delBtn(B + 'clear', i) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' : '<div class="pl-muted">Clearance değeri yok.</div>';
      h += secT('İlgili standartlar') + '<input class="pl-full" data-b="' + B + 'std" data-t="csv" value="' + esc(k.std.join(', ')) + '" placeholder="Virgülle ayır: SAE J2064, ISO 6469-1, UN ECE R100"' + D + '>' + (k.std.length ? '<div class="pl-chips">' + k.std.map(function (s) { return '<span class="pl-chip">' + esc(s) + '</span>'; }).join('') + '</div>' : '');
      var rel = tasksOf(pid).filter(function (t) { return k.sys && t.sys === k.sys && t.status !== doneId(pid); });
      if (rel.length) h += secT('Bu sistemle ilgili açık görevler') + '<div class="pl-list">' + rel.map(function (t) { return taskRow(t, pid); }).join('') + '</div>';
      h += secT('Serbest notlar') + '<div class="pl-notes kb-rte-ed" data-kind="plan" data-b="' + B + 'notes" data-t="html" data-cid="' + esc(k.id) + '" contenteditable="' + (E ? 'true' : 'false') + '" data-ph="Tasarım kararları, açık sorular, müşteri geri bildirimleri… Görsel yapıştırırsan ek olarak eklenir.">' + clean(k.notes || '') + '</div>';
      h += '<div class="pl-files" data-cid="' + esc(k.id) + '">' + filesHtml(pid, k) + '</div>';
      if (E) h += '<div class="pl-drop" data-pa="pickfile" data-cid="' + esc(k.id) + '" role="button" tabindex="0">Dosyaları ya da e-postaları buraya sürükle, yapıştır ya da <u>bilgisayardan seç</u><input type="file" multiple class="pl-file-in" data-cid="' + esc(k.id) + '" hidden></div>';
      if (E) h += '<div class="pl-row"><span class="pl-sp"></span><button type="button" class="pl-link red" data-pa="delcomp" data-id="' + esc(k.id) + '">Komponent kartını sil</button></div>';
      h += '</div>';
    }
    return h + '</div></div>';
  }
  var OFFICE = /\.(docx?|xlsx?|pptx?)$/i;
  function fmtSize(b) { b = +b || 0; return b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function openUrl(f) { if (/\.(msg|eml)$/i.test(f.name || '')) return f.url + '#kb-mail=' + encodeURIComponent(f.name || ''); if (OFFICE.test(f.name || '') && /^https?:/.test(f.url)) return 'https://view.officeapps.live.com/op/view.aspx?src=' + encodeURIComponent(f.url); return f.url; }
  function filesHtml(pid, k) {
    var fs = k.files || [], E = canEdit(pid); if (!fs.length) return '';
    var img = fs.filter(function (f) { return /^image\//.test(f.type || ''); }), oth = fs.filter(function (f) { return !/^image\//.test(f.type || ''); });
    function x(f) { return E ? '<button type="button" class="pl-x" title="Eki kaldır" aria-label="Eki kaldır" data-pa="delfile" data-cid="' + esc(k.id) + '" data-fid="' + esc(f.id) + '">×</button>' : ''; }
    var h = '';
    if (img.length) h += '<div class="pl-imgs">' + img.map(function (f) { return '<div class="pl-imgit"><a href="' + esc(f.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(f.name) + '"><img src="' + esc(f.url) + '" alt="' + esc(f.name) + '" loading="lazy"></a>' + x(f) + '</div>'; }).join('') + '</div>';
    if (oth.length) h += '<div class="pl-list">' + oth.map(function (f) { var ext = (String(f.name || '').split('.').pop() || '').slice(0, 4).toUpperCase(); return '<div class="pl-it"><span class="pl-ext">' + esc(ext) + '</span><span class="pl-t"><a href="' + esc(openUrl(f)) + '" target="_blank" rel="noopener noreferrer"><b>' + esc(f.name) + '</b></a><small>' + fmtSize(f.size) + '</small></span>' + x(f) + '</div>'; }).join('') + '</div>';
    return h;
  }
  function refreshFiles(pid, cid) {
    var k = plan(pid).components.find(function (c) { return c.id === cid; }); if (!k) return;
    document.querySelectorAll('.pl-files[data-cid="' + cid + '"]').forEach(function (el) { el.innerHTML = filesHtml(pid, k); });
  }
  function uploadFiles(pid, cid, list) {
    var files = Array.prototype.slice.call(list || []); if (!files.length || !canEdit(pid)) return;
    files.forEach(function (f) {
      if (f.size > 50 * 1048576) { toast(f.name + ' 50 MB sınırını aşıyor'); return; }
      var nm = f.name && f.name !== 'image.png' ? f.name : 'görsel-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.' + ((f.type || '').split('/')[1] || 'png');
      (window.claude ? window.claude.use('assets') : Promise.resolve(null)).then(function (as) {
        if (!as) { toast('Dosya yükleme iznin yok'); return; }
        toast(nm + ' yükleniyor…');
        return as.upload(f).then(function (r) {
          patch(pid, function (p) { var k = p.components.find(function (c) { return c.id === cid; }); if (k) { k.files = k.files || []; k.files.push({ id: uid(), name: nm, type: f.type || '', size: f.size || 0, url: r.url }); } });
          refreshFiles(pid, cid); toast(nm + ' eklendi');
        });
      }).catch(function () { toast(nm + ' yüklenemedi'); });
    });
  }
  function ownersOf(k) { return Array.isArray(k.owners) ? k.owners : (k.owner ? [k.owner] : []); }
  function onames(x) { return ownersOf(x || {}).map(pname).filter(Boolean).join(', '); }
  // coll: components (varsayılan), systems ya da wps; hepsi birden fazla sorumlu (owners) tutar, eski tek "owner" alanı okunur
  function setOwners(pid, cid, fn, coll) {
    patch(pid, function (p) { var k = (p[coll || 'components'] || []).find(function (c) { return c.id === cid; }); if (!k) return; k.owners = fn(ownersOf(k).slice()); delete k.owner; }, { render: true });
  }
  function openOwnerPop(anchor, pid, cid, coll) {
    closePop();
    var k = (plan(pid)[coll || 'components'] || []).find(function (c) { return c.id === cid; }); if (!k) return;
    var cur = ownersOf(k), el = document.createElement('div'); el.id = 'kbpl-pop'; el.className = 'pl-pop'; el.setAttribute('data-pid', pid);
    el.innerHTML = '<div class="pl-poph">Sorumlu seç</div>' + members(pid).map(function (id) { var on = cur.indexOf(id) >= 0;
      return '<button type="button" data-pa="owntog" data-cid="' + esc(cid) + '"' + (coll ? ' data-coll="' + coll + '"' : '') + ' data-id="' + esc(id) + '" aria-pressed="' + on + '">' + avatar(id, 24) + '<span class="pl-t"><b>' + esc(pname(id)) + '</b></span><span class="pl-chk' + (on ? ' on' : '') + '">' + (on ? '✓' : '') + '</span></button>'; }).join('');
    document.body.appendChild(el);
    var r = anchor.getBoundingClientRect();
    el.style.top = Math.min(r.bottom + 6, window.innerHeight - el.offsetHeight - 8) + 'px';
    el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - el.offsetWidth - 8)) + 'px';
  }
  function delBtn(path, i) { return '<button type="button" class="pl-x" title="Satırı sil" aria-label="Satırı sil" data-pa="delrow" data-path="' + esc(path) + '" data-i="' + i + '">×</button>'; }

  /* ---------- Not sayfası ---------- */
  function pageNote(pid, pgId) {
    var p = plan(pid), i = p.pages.findIndex(function (x) { return x.id === pgId; }), pg = p.pages[i], E = canEdit(pid);
    if (!pg) return '<div class="pl-in"><div class="pl-muted">Sayfa bulunamadı.</div></div>';
    var B = 'pages.' + i + '.', nci = chgOf(pid, pg.id, pg), nli = liveOf(pid + ':pages:' + pg.id);
    return '<div class="pl-in note">' + (nli ? '<div class="pl-livebar" style="--lc:' + nli.bg + '">' + liveAv(nli, true) + '<span><b>' + esc(nli.name) + '</b>' + (nli.more ? ' ve ' + nli.more + ' kişi daha' : '') + ' şu an bu sayfada. Birlikte düzenleyebilirsiniz; yazdıklarınız anında birleşir.</span></div>' : '') + (nci ? '<div class="pl-chgbar" style="--cc:' + nci.bg + '">' + chgAv(nci, true) + '<b>' + esc(nci.name) + ' bu sayfayı değiştirdi</b><span>' + esc(new Date(nci.at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '</span><button type="button" class="pl-btn sm" data-pa="seenpage" data-id="' + esc(pg.id) + '">Gördüm</button></div>' : '') + '<input class="pl-ttl big" data-b="' + B + 'title" data-nav="1" value="' + esc(pg.title || '') + '" placeholder="Başlıksız Sayfa"' + ro(pid) + '>' +
      '<div class="pl-body kb-rte-ed" data-kind="plan" data-b="' + B + 'body" data-t="html" contenteditable="' + (E ? 'true' : 'false') + '" data-ph="Yazmaya başla… Biçimlendirmek, başlık ya da liste yapmak için metni seç.">' + clean(pg.body || '') + '</div></div>';
  }

  /* ---------- güvenli HTML ---------- */
  var OK_TAGS = { H2: 1, H3: 1, P: 1, DIV: 1, BR: 1, B: 1, STRONG: 1, I: 1, EM: 1, U: 1, UL: 1, OL: 1, LI: 1, A: 1, SPAN: 1 };
  function clean(html) {
    if (window.__kbSanitize) { try { return window.__kbSanitize(String(html || '')); } catch (e) {} }
    var doc; try { doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html'); } catch (e) { return esc(html); }
    function walk(n) {
      var out = '';
      n.childNodes.forEach(function (c) {
        if (c.nodeType === 3) { out += esc(c.nodeValue); return; }
        if (c.nodeType !== 1) return;
        var tg = c.tagName, inner = walk(c);
        if (!OK_TAGS[tg]) { out += inner; return; }
        if (tg === 'BR') { out += '<br>'; return; }
        if (tg === 'A') { var hr = c.getAttribute('href') || ''; if (/^(https?:|mailto:)/i.test(hr)) out += '<a href="' + esc(hr) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>'; else out += inner; return; }
        var t = tg.toLowerCase(); out += '<' + t + '>' + inner + '</' + t + '>';
      });
      return out;
    }
    return walk(doc.body);
  }

  /* ---------- sayfa çizimi ---------- */
  function htmlFor(pid, sub) {
    var pg = pagesOf(pid).find(function (x) { return x.id === sub; });
    if (!pg) return pageOverview(pid);
    if (pg.type === 'overview') return pageOverview(pid);
    if (pg.type === 'timeline') return pageTimeline(pid);
    if (pg.type === 'guide') return pageGuide(pid);
    if (pg.type === 'note') return pageNote(pid, pg.id);
    return '';
  }
  function sigFor(pid, sub) {
    var ts = tasksOf(pid).map(function (t) { return [t.id, t.title, t.status, t.start, t.due, t.assignees, t.sys, t.wp, t.num]; });
    var pr = proj(pid);
    return JSON.stringify([pid, sub, window.__kb && window.__kb.planLiveSig ? window.__kb.planLiveSig() : '', chgFor(pid, pagesOf(pid).find(function (x) { return x.id === sub; }) || { id: sub, type: sub }), plan(pid), ts, pr && pr.members, pr && pr.statuses, (st().people || []).map(function (p) { return [p.id, p.name, p.color, p.email]; }), UI.tl, UI.zoom, UI.vSel, UI.vf, UI.vs, UI.dg[pid], UI.dgQ, canEdit(pid), todayStr()]);
  }
  function editingIn(el) {
    var a = document.activeElement;
    return a && el.contains(a) && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  }
  function renderHost(host, force) {
    var pid = host.getAttribute('data-pid'), sub = host.getAttribute('data-sub');
    if (!pid || !proj(pid)) return;
    var sig = sigFor(pid, sub);
    if (!force && host.__sig === sig && host.querySelector('.pl-in')) return;
    if (editingIn(host) && !force) { host.__dirty = true; return; }
    var gw = host.querySelector('.g-wrap'), gl = gw ? gw.scrollLeft : null, sameView = host.__view === pid + '|' + sub;
    var wasSeen = seenAt(pid, sub);
    host.innerHTML = htmlFor(pid, sub);

    host.__sig = sig; host.__dirty = false;
    if (!sameView) { host.scrollTop = 0; host.__view = pid + '|' + sub; }
    fixColMin(host); snapLines(host); stickHeads();
    var ng = host.querySelector('.g-wrap');
    if (ng) { if (sameView && gl != null) ng.scrollLeft = gl; else { var gt = host.querySelector('.g-today'), lab = host.querySelector('.g-lab'); if (gt) ng.scrollLeft = Math.max(0, gt.offsetLeft + (lab ? lab.offsetWidth : 0) - ng.clientWidth / 2); } }
  }
  // ay çizgilerini ve tatil sütunlarını tam piksele oturt: kesirli konumda kenar yumuşatma bazılarını ince/silik gösteriyordu
  function snapLines(root) {
    (root || document).querySelectorAll('.g-mol,.g-hol,.g-hols').forEach(function (lay) {
      var pw = lay.clientWidth; if (!pw) return;
      Array.prototype.forEach.call(lay.children, function (el) {
        if (el.__pl == null) { el.__pl = parseFloat(el.style.left); el.__pw = el.style.width ? parseFloat(el.style.width) : null; }
        var a = Math.round(el.__pl * pw / 100);
        el.style.left = a + 'px';
        if (el.__pw != null) el.style.width = Math.max(1, Math.round((el.__pl + el.__pw) * pw / 100) - a) + 'px';
      });
    });
  }
  // başlık satırını (ay / hafta) dondur: sayfa aşağı kayınca grafiğin üst kenarında kalır, grafik bitince onunla gider
  function scrollTopOf(el) {
    for (var p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      var oy = getComputedStyle(p).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 1) return p.getBoundingClientRect().top;
    }
    return 0;
  }
  function stickHeads() {
    document.querySelectorAll('.gantt .g-wrap').forEach(function (w) {
      var hs = w.querySelectorAll('.g-head'); if (!hs.length) return;
      var r = w.getBoundingClientRect(), hh = hs[hs.length - 1].offsetHeight, top = scrollTopOf(w);
      var off = Math.max(0, Math.min(top - r.top, r.height - hh - 40));
      var v = off > 0 ? 'translateY(' + Math.round(off) + 'px)' : '';
      hs.forEach(function (h) { if (h.style.transform !== v) { h.style.transform = v; h.classList.toggle('g-stuck', off > 0); } });
    });
  }
  var stickR = false;
  document.addEventListener('scroll', function () { if (stickR) return; stickR = true; requestAnimationFrame(function () { stickR = false; stickHeads(); }); }, true);
  var snapT = null;
  window.addEventListener('resize', function () { clearTimeout(snapT); snapT = setTimeout(function () { snapLines(document); }, 60); });
  if (window.ResizeObserver) { var snapRO = new ResizeObserver(function () { clearTimeout(snapT); snapT = setTimeout(function () { snapLines(document); }, 60); }); document.addEventListener('DOMContentLoaded', function () { snapRO.observe(document.body); }); if (document.body) snapRO.observe(document.body); }
  var refT = null;
  function refresh(force) {
    clearTimeout(refT);
    refT = setTimeout(function () {
      document.querySelectorAll('.kb-plan-host').forEach(function (h) { renderHost(h, force); });
      if (UI.modal && !editingIn(modalEl())) renderModal();
    }, force ? 0 : 40);
  }
  new MutationObserver(function () {
    document.querySelectorAll('.kb-plan-host').forEach(function (h) {
      var k = h.getAttribute('data-pid') + '|' + h.getAttribute('data-sub');
      if (h.__k !== k || !h.querySelector('.pl-in')) { h.__k = k; h.__sig = null; renderHost(h, true); }
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-sub', 'data-pid'] });

  /* ---------- pencere (liste düzenleyici) ---------- */
  var MODALS = {
    info: { title: 'Proje bilgileri', form: true },
    systems: { title: 'Sistemler', list: 'systems', add: function () { return { id: uid(), name: '', owners: [] }; },
      cols: [['name', 'Sistem adı', 'text', 'ör. Batarya termal yönetimi'], ['owners', 'Sorumlular', 'members']] },
    wps: { title: 'İş paketleri', list: 'wps', sortKey: 'start', sortLabel: 'Başlangıca göre sırala', add: function (p) { return { id: uid(), code: 'WP' + (p.wps.length + 1), name: '', owners: [], start: '', end: '', pct: 0, v: '' }; },
      cols: [['code', 'Kod', 'text', 'WP1', 70], ['name', 'İş paketi', 'text', 'ör. 3B paketleme ve yerleşim'], ['owners', 'Sorumlular', 'members'], ['start', 'Başlangıç', 'date'], ['end', 'Bitiş', 'date'], ['pct', '%', 'num', '', 64], ['phase', 'Faz', 'phase'], ['v', 'V-döngüsü adımı', 'vstep']] },
    phases: { title: 'Proje fazları', list: 'phases', sortKey: 'start', sortLabel: 'Başlangıca göre sırala', add: function () { return { id: uid(), name: '', start: '', end: '', color: '#0087A0' }; },
      cols: [['name', 'Faz', 'text', 'ör. Detay tasarım'], ['start', 'Başlangıç', 'date'], ['end', 'Bitiş', 'date'], ['color', 'Renk', 'color']] },
    milestones: { title: 'Kilometre taşları / gate\'ler', list: 'milestones', sortKey: 'date', sortLabel: 'Tarihe göre sırala', add: function () { return { id: uid(), code: '', name: '', date: '', done: false }; },
      cols: [['code', 'Kod', 'text', 'G3', 70], ['name', 'Ad', 'text', 'ör. Tasarım dondurma'], ['date', 'Tarih', 'date'], ['done', 'Tamamlandı', 'chk']] }
  };
  function modalEl() { return document.getElementById('kbpl-modal'); }
  function openModal(pid, m) { UI.modal = { pid: pid, m: m }; renderModal(); setTimeout(function () { var f = modalEl() && modalEl().querySelector('input:not([type=checkbox]),textarea'); if (f) f.focus(); }, 30); }
  function closeModal() { UI.modal = null; var el = modalEl(); if (el) el.remove(); refresh(true); rerenderApp(); }
  function renderModal() {
    var el = modalEl(); if (!UI.modal) { if (el) el.remove(); return; }
    var pid = UI.modal.pid, M = MODALS[UI.modal.m], p = plan(pid);
    if (!el) { el = document.createElement('div'); el.id = 'kbpl-modal'; el.className = 'pl-mwrap'; document.body.appendChild(el); }
    var h = '<div class="pl-mscrim" data-pa="closem"></div><div class="pl-modal" role="dialog" aria-modal="true" aria-label="' + esc(M.title) + '" data-pid="' + esc(pid) + '"><div class="pl-mh"><h3>' + esc(M.title) + '</h3><button type="button" class="pl-x big" data-pa="closem" aria-label="Kapat">×</button></div><div class="pl-mb">';
    if (M.form) {
      var I = p.info;
      h += '<div class="pl-form">' +
        '<label>Segment' + sel('info.segment', I.segment, [['', '—']].concat(SEGMENTS.map(function (s) { return [s, s]; }))) + '</label>' +
        '<label>Araç<input data-b="info.vehicle" value="' + esc(I.vehicle || '') + '" placeholder="ör. 3,5 t elektrikli panelvan (N1)"></label>' +
        '<label>Müşteri<input data-b="info.customer" value="' + esc(I.customer || '') + '" placeholder="OEM adı"></label>' +
        '<label>Güncel faz' + (p.phases.length ? sel('info.phase', p.phases.some(function (x) { return x.name === I.phase; }) ? I.phase : '', [['', 'Otomatik (takvime göre' + (function () { var c = curPhase({ info: {}, phases: p.phases }); return c ? ': ' + c.name : ''; })() + ')']].concat(p.phases.map(function (x) { return [x.name, x.name]; }))) : '<input data-b="info.phase" value="' + esc(I.phase || '') + '" placeholder="ör. Detay tasarım">') + '</label>' +
        '<label>Proje başlangıcı<input type="date" data-b="info.start" value="' + esc(dayOf(I.start, 0)) + '"></label>' +
        '<label>Proje bitişi<input type="date" data-b="info.end" value="' + esc(dayOf(I.end, 1)) + '"></label>' +
        '<label>SOP<input type="date" data-b="info.sop" value="' + esc(dayOf(I.sop, 0)) + '"></label>' +
        '<div class="wide pl-flab">Kısa özet / kapsamımız<div class="pl-notes kb-rte-ed" data-kind="plan" data-b="info.summaryHtml" data-t="html" data-text="info.summary" contenteditable="true" data-ph="Projenin amacı ve bizim kapsamımız">' + clean(I.summaryHtml != null ? I.summaryHtml : esc(I.summary || '').replace(/\n/g, '<br>')) + '</div></div></div>';
    } else {
      var L = p[M.list];
      h += L.length ? '<div class="pl-scroll"><table class="pl-tbl ed"><thead><tr><th style="width:24px"></th>' + M.cols.map(function (c) { return '<th' + (c[4] ? ' style="width:' + c[4] + 'px"' : '') + '>' + esc(c[1]) + '</th>'; }).join('') + '<th style="width:36px"></th></tr></thead><tbody>' +
        L.map(function (row, i) {
          var mli = liveOf(pid + ':' + M.list + ':' + row.id);
          return '<tr data-mrow="' + i + '"' + (mli ? ' class="pl-live" style="--lc:' + mli.bg + '" title="' + esc(mli.name + ' şu an bu satırı düzenliyor') + '"' : '') + '><td class="pl-grip" draggable="true" title="Sürükleyerek sırala" aria-label="Sürükleyerek sırala">⋮⋮</td>' + M.cols.map(function (c) {
            var b = M.list + '.' + i + '.' + c[0], v = row[c[0]];
            if (c[2] === 'member') return '<td>' + sel(b, v, memberOpts(pid)) + '</td>';
            if (c[2] === 'members') return '<td><div class="pl-owners tb">' + ownersOf(row).map(function (id) { return '<span class="pl-own" title="' + esc(pname(id)) + '">' + avatar(id, 20) + '<span>' + esc((pname(id) || '').split(/\s+/)[0]) + '</span><button type="button" class="pl-x" title="Sorumluyu çıkar" aria-label="Sorumluyu çıkar" data-pa="ownrm" data-coll="' + M.list + '" data-cid="' + esc(row.id) + '" data-id="' + esc(id) + '">×</button></span>'; }).join('') + '<button type="button" class="pl-ownadd" data-pa="ownpick" data-coll="' + M.list + '" data-cid="' + esc(row.id) + '" title="Sorumlu ekle">+ Ekle</button></div></td>';
            if (c[2] === 'phase') return '<td>' + sel(b, v, [['', 'Otomatik (tarihe göre)']].concat(p.phases.map(function (x) { return [x.id, x.name || 'Adsız faz']; }))) + '</td>';
            if (c[2] === 'vstep') return '<td>' + sel(b, v, [['', '—']].concat(VSTEPS.map(function (s) { return [s.id, s.l]; }))) + '</td>';
            if (c[2] === 'color') return '<td>' + sel(b, v, PCOLS.map(function (x) { return [x[0], x[1]]; }), ' style="border-left:6px solid ' + (v || '#797979') + '"') + '</td>';
            if (c[2] === 'chk') return '<td class="ctr"><input type="checkbox" data-b="' + b + '" data-t="chk"' + (v ? ' checked' : '') + '></td>';
            if (c[2] === 'num' && M.list === 'wps' && wpTasks(row).length) return '<td><input type="number" value="' + wpProg(row) + '" disabled title="' + esc(wpTasks(row).length + ' bağlı görevden otomatik hesaplanıyor') + '"></td>';
            if (c[2] === 'num') return '<td><input type="number" min="0" max="100" data-b="' + b + '" data-t="num" value="' + esc(v == null ? 0 : v) + '"></td>';
            return '<td><input' + (c[2] !== 'text' ? ' type="' + c[2] + '"' : '') + ' data-b="' + b + '" value="' + esc(v || '') + '" placeholder="' + esc(c[3] || '') + '"></td>';
          }).join('') + '<td>' + delBtn(M.list, i) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="pl-muted">Henüz kayıt yok.</div>';
      h += '<div class="pl-row g8"><button type="button" class="pl-btn" data-pa="addm">+ Satır ekle</button>' + (M.list === 'phases' && !L.length ? '<button type="button" class="pl-btn" data-pa="phasesStd">Standart otomotiv fazları</button>' : '') + (L.length > 1 && M.sortKey ? '<button type="button" class="pl-btn" data-pa="sortm">' + esc(M.sortLabel) + '</button>' : '') + (M.list === 'wps' ? '<button type="button" class="pl-btn" data-pa="wpsStd" title="' + esc(STD_WPS.map(function (x) { return x[0]; }).join(' · ')) + '">Hazır iş paketlerini ekle</button>' : '') + '</div>';
      if (M.list === 'wps') h += '<div class="pl-muted sm">Faz "Otomatik" ise iş paketi, tarih aralığının en çok örtüştüğü fazın altında gösterilir; elle seçersen Gantt seçtiğin fazı kullanır. Görevler, görev penceresindeki "İş paketi" alanından bu paketlere bağlanır. V-döngüsü adımı seçilen paketler V-döngüsü görünümünde ilerlemeyi besler. Pakete bağlı görev varsa "%" tamamlanan görev oranından otomatik hesaplanır; görev yoksa elle girilir.</div>';
      if (M.list === 'systems') h += '<div class="pl-muted sm">Görevler, görev penceresindeki "Sistem" alanından bu sistemlere bağlanır; tasarım kartları da sistemlere göre gruplanır.</div>';
    }
    h += '</div><div class="pl-mf"><span class="pl-muted sm">Değişiklikler otomatik kaydedilir.</span><button type="button" class="pl-btn pri" data-pa="closem">Tamam</button></div></div>';
    el.innerHTML = h;
  }

  /* ---------- sayfa ekle menüsü ---------- */
  function closePop() { var el = document.getElementById('kbpl-pop'); if (el) el.remove(); }
  function openPop(anchor, pid) {
    closePop();
    var cur = getSub(pid), curPg = plan(pid).pages.find(function (x) { return x.id === cur && x.type !== 'overview'; });
    var el = document.createElement('div'); el.id = 'kbpl-pop'; el.className = 'pl-pop'; el.setAttribute('data-pid', pid);
    var h = '<div class="pl-poph">Şablondan sayfa ekle</div>';
    TEMPLATES.forEach(function (ty) {
      var has = ty !== 'note' && hasPage(pid, ty);
      h += '<button type="button" data-pa="addtpl" data-t="' + ty + '"' + (has ? ' disabled' : '') + '><span class="pl-ico">' + ICO[PAGE[ty].icon] + '</span><span class="pl-t"><b>' + PAGE[ty].label + '</b><small>' + (has ? 'Bu projede zaten var' : PAGE[ty].desc) + '</small></span></button>';
    });
    if (curPg) h += '<div class="pl-popsep"></div><button type="button" class="red" data-pa="rmpage" data-id="' + esc(curPg.id) + '"><span class="pl-t"><b>"' + esc(pageLabel(curPg)) + '" sayfasını kaldır</b><small>' + (curPg.type === 'board' ? 'Görevler silinmez; şablon yeniden eklendiğinde geri gelir' : curPg.type === 'note' ? 'Sayfa ve içeriği silinir' : 'İçerik saklanır; şablon yeniden eklendiğinde geri gelir') + '</small></span></button>';
    el.innerHTML = h; document.body.appendChild(el);
    var r = anchor.getBoundingClientRect(), w = el.offsetWidth;
    el.style.top = Math.min(r.bottom + 6, window.innerHeight - el.offsetHeight - 8) + 'px';
    el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
  }
  // prototipteki hazır iş paketleri: [ad, V-döngüsü adımı, başlangıç ve bitiş (proje süresinin oranı)]
  var STD_WPS = [
    ['Sistem mimarisi ve gereksinimler', 'sysreq', 0, .22],
    ['3B paketleme ve yerleşim', 'sysdes', .1, .5],
    ['1B / CFD termal simülasyon', 'sysdes', .14, .54],
    ['Komponent tasarımı ve çizimler', 'compdes', .28, .62],
    ['DFMEA ve tasarım doğrulama', 'comptest', .38, .68],
    ['Prototip desteği ve test', 'sysint', .55, .86]
  ];
  function addStdWps(pid) {
    var p0 = plan(pid), r = range(p0), s0 = mIdx(r[0]), len = Math.max(6, mIdx(r[1]) - s0 + 1);
    function ym(n) { n = Math.round(n); return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0'); }
    var added = 0;
    patch(pid, function (p) {
      var have = {}; p.wps.forEach(function (w) { have[String(w.name || '').toLocaleLowerCase('tr')] = 1; });
      var nums = p.wps.map(function (w) { var m = /^WP(\d+)$/i.exec(w.code || ''); return m ? +m[1] : 0; }), n = Math.max.apply(null, [0].concat(nums));
      STD_WPS.forEach(function (x) {
        if (have[x[0].toLocaleLowerCase('tr')]) return;
        n++; added++;
        p.wps.push({ id: uid(), code: 'WP' + n, name: x[0], owner: '', start: ym(s0 + x[2] * len) + '-01', end: lastOfMonth(ym(s0 + Math.max(x[2] * len + 1, x[3] * len - 1))), pct: 0, v: x[1] });
      });
    }, { render: true });
    toast(added ? added + ' hazır iş paketi eklendi' : 'Hazır iş paketlerinin hepsi zaten ekli');
    if (UI.modal) renderModal();
  }
  var STD_PHASES = [['Konsept', '#797979'], ['Ön tasarım', '#0087A0'], ['Detay tasarım', '#B9052D'], ['Prototip ve test', '#E67319'], ['Seri öncesi / PPAP', '#2E8B57']];
  function addTemplate(pid, ty) {
    if (!canEdit(pid)) return;
    var id = ty === 'note' ? 'n_' + uid() : ty;
    patch(pid, function (p) {
      if (ty !== 'note' && p.pages.some(function (x) { return x.type === ty; })) return;
      p.pages.push(ty === 'note' ? { id: id, type: 'note', title: '', body: '' } : { id: id, type: ty });
    }, { now: true });
    closePop(); setSub(pid, id);
    if (ty === 'note') setTimeout(function () { var t = document.querySelector('.kb-plan-host .pl-ttl.big'); if (t) t.focus(); }, 120);
  }

  /* ---------- yol ile alan yazma ---------- */
  function setPath(o, path, v) {
    var ks = path.split('.');
    for (var i = 0; i < ks.length - 1; i++) { var k = ks[i]; if (o[k] == null) o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; }
    o[ks[ks.length - 1]] = v;
  }
  function getPath(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
  function pidOf(el) {
    var h = el.closest('.kb-plan-host'); if (h) return h.getAttribute('data-pid');
    var m = el.closest('.pl-modal,.pl-pop'); if (m) return m.getAttribute('data-pid');
    return null;
  }
  function valOf(el) {
    var t = el.getAttribute('data-t');
    if (t === 'chk') return !!el.checked;
    if (t === 'num') return Math.max(0, Math.min(100, Math.round(+el.value || 0)));
    if (t === 'mm') { var mv = el.value.trim(); if (!mv) return ''; if (!/^[0-9]+([.,][0-9]+)?$/.test(mv)) return undefined; return String(parseFloat(mv.replace(',', '.'))).replace('.', ','); }
    if (t === 'lines') return el.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (t === 'csv') return el.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (t === 'html') return clean(el.innerHTML).replace(/\u200b/g, '');
    return el.value;
  }
  // tıklama sürerken DOM'u yenileme: aksi halde basılan düğme değişir ve tıklama kaybolur
  var ptrDown = false, ptrQ = [];
  document.addEventListener('pointerdown', function () { ptrDown = true; }, true);
  document.addEventListener('pointerup', function () { ptrDown = false; var q = ptrQ; ptrQ = []; if (q.length) setTimeout(function () { q.forEach(function (fn) { fn(); }); }, 0); }, true);
  function afterPointer(fn) { if (ptrDown) ptrQ.push(fn); else fn(); }
  function onField(e, structural) {
    var el = e.target.closest && e.target.closest('[data-b]'); if (!el) return;
    var pid = pidOf(el); if (!pid || !canEdit(pid)) return;
    var b = el.getAttribute('data-b'), v = valOf(el);
    if (v === undefined) { el.classList.add('pl-bad'); return; }   // geçersiz sayı: kaydetme, alanı işaretle
    el.classList.remove('pl-bad');
    var lines = el.getAttribute('data-lines'), txt = el.getAttribute('data-text');
    var plain = (lines || txt) ? String(el.innerText || '') : '';
    patch(pid, function (p) {
      var km = /^components\.(\d+)\.sys$/.exec(b), kc = km && p.components[+km[1]], oldSys = kc && kc.sys;
      setPath(p, b, v);
      // kartın sistemi değişince: sorumlu hâlâ eski sistemin sorumlusuysa (ya da boşsa) yeni sistemin sorumlusuna geç
      if (kc && oldSys !== v) {
        var oo = ownersOf(p.systems.find(function (x) { return x.id === oldSys; }) || {}), no = ownersOf(p.systems.find(function (x) { return x.id === v; }) || {}), cur = ownersOf(kc);
        if (no.length && (!cur.length || JSON.stringify(cur.slice().sort()) === JSON.stringify(oo.slice().sort()))) { kc.owners = no.slice(); delete kc.owner; }
      }
      if (lines) setPath(p, lines, plain.split('\n').map(function (x) { return x.trim(); }).filter(Boolean));
      if (txt) setPath(p, txt, plain.trim());
    }, { nav: el.hasAttribute('data-nav') || /^pages\./.test(b) });
    if (el.tagName === 'SELECT' && el.closest('.pl-modal') && /\.color$/.test(b)) el.style.borderLeftColor = v;
    if (structural && !el.closest('.pl-modal')) afterPointer(function () { refresh(true); });
  }

  document.addEventListener('input', function (e) {
    if (!e.target.closest) return;
    if (e.target.getAttribute('data-pa-input') === 'dgq') {
      UI.dgQ = e.target.value; var pos = e.target.selectionStart, host = e.target.closest('.kb-plan-host');
      if (host) { renderHost(host, true); var q = host.querySelector('[data-pa-input="dgq"]'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) {} } }
      return;
    }
    if (e.target.closest('.kb-plan-host,.pl-modal')) onField(e, false);
  });
  document.addEventListener('change', function (e) {
    if (!e.target.closest || !e.target.closest('.kb-plan-host,.pl-modal')) return;
    var ui = e.target.getAttribute && e.target.getAttribute('data-ui');
    if (ui === 'vs') { UI.vs = e.target.value; try { localStorage.setItem('kb-vs', UI.vs); } catch (x) {} refresh(true); return; }
    if (ui === 'vf') { var pv = String(e.target.value).split('|'); UI.vf = { mode: pv[0], v: pv[1] || '' }; refresh(true); return; }
    if (e.target.classList.contains('pl-file-in')) { var hp = pidOf(e.target); uploadFiles(hp, e.target.getAttribute('data-cid'), e.target.files); e.target.value = ''; return; }
    var tg = e.target.tagName, ty = e.target.type;
    onField(e, tg === 'SELECT' || ty === 'checkbox' || ty === 'month' || ty === 'date' || ty === 'number');
  });
  document.addEventListener('focusout', function (e) {
    setTimeout(function () {
      document.querySelectorAll('.kb-plan-host').forEach(function (h) { if (h.__dirty && !editingIn(h)) renderHost(h, false); });
    }, 0);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (document.getElementById('kbpl-pop')) { closePop(); return; } if (UI.modal) { closeModal(); return; } }
    var dz = e.target.closest && e.target.closest('.kb-plan-host .pl-drop');
    if (dz && e.target === dz && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); var fi = dz.querySelector('.pl-file-in'); if (fi) fi.click(); return; }
    var vn = e.target.closest && e.target.closest('.kb-plan-host [data-pa="v"]');
    if (vn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); vn.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  });
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t.closest) return;
    var ap = t.closest('[data-kb-addpage]');
    if (ap) { e.preventDefault(); e.stopPropagation(); var pp = ap.getAttribute('data-kb-addpage'); if (document.getElementById('kbpl-pop')) closePop(); else openPop(ap, pp); return; }
    if (document.getElementById('kbpl-pop') && !t.closest('#kbpl-pop')) closePop();
    var a = t.closest('[data-pa]'); if (!a || !a.closest('.kb-plan-host,.pl-modal,.pl-pop,.pl-mwrap')) return;
    var act = a.getAttribute('data-pa'), pid = pidOf(a) || (UI.modal && UI.modal.pid);
    if (!pid) return;
    if (act === 'sub') { if (t.closest('[data-pa="task"]')) return; setSub(pid, a.getAttribute('data-id')); return; }
    if (act === 'gx') { e.preventDefault(); e.stopPropagation(); gxToggle(a.getAttribute('data-id')); refresh(true); return; }
    if (act === 'task' && Date.now() - justDragged < 400) { e.stopPropagation(); e.preventDefault(); return; }
    if (act === 'task') { e.stopPropagation(); var ap2 = app(); if (ap2) ap2.setState({ openId: a.getAttribute('data-id') }); return; }
    if (act === 'modal') { openModal(pid, a.getAttribute('data-m')); return; }
    if (act === 'closem') { closeModal(); return; }
    if (act === 'addm') { var M = MODALS[UI.modal.m]; patch(pid, function (p) { p[M.list].push(M.add(p)); }); renderModal(); var rows = modalEl().querySelectorAll('tbody tr'); var last = rows[rows.length - 1]; var f = last && last.querySelector('input:not([type=checkbox])'); if (f) f.focus(); return; }
    if (act === 'sortm' || act === 'sortall') {
      var keys = act === 'sortall' ? [['phases', 'start'], ['wps', 'start'], ['milestones', 'date']] : [[MODALS[UI.modal.m].list, MODALS[UI.modal.m].sortKey]];
      patch(pid, function (p) { keys.forEach(function (k) { p[k[0]] = p[k[0]].map(function (x, i) { return [x, i]; }).sort(function (a, b) { var va = a[0][k[1]] || '9999', vb = b[0][k[1]] || '9999'; if (va !== vb) return va < vb ? -1 : 1; var ea = a[0].end || '', eb = b[0].end || ''; if (ea !== eb) return ea < eb ? -1 : 1; return a[1] - b[1]; }).map(function (x) { return x[0]; }); }); }, { render: true });
      if (UI.modal) renderModal(); toast('Başlangıç tarihine göre sıralandı'); return;
    }
    if (act === 'wpsStd') { if (canEdit(pid)) addStdWps(pid); return; }
    if (act === 'phasesStd') {
      var p0 = plan(pid), r = range(p0), s0 = mIdx(r[0]), len = Math.max(5, mIdx(r[1]) - s0), stp = len / 5;
      function ym(n) { n = Math.round(n); return Math.floor(n / 12) + '-' + String(n % 12 + 1).padStart(2, '0'); }
      patch(pid, function (p) { STD_PHASES.forEach(function (x, i) { p.phases.push({ id: uid(), name: x[0], color: x[1], start: ym(s0 + i * stp) + '-01', end: addDays(ym(s0 + (i + 1) * stp) + '-01', -1) }); }); }, { render: true });
      if (UI.modal) renderModal(); else openModal(pid, 'phases');
      return;
    }
    if (act === 'delrow') { var path = a.getAttribute('data-path'), i = +a.getAttribute('data-i'); patch(pid, function (p) { var L = getPath(p, path); if (L) L.splice(i, 1); }); if (a.closest('.pl-modal')) renderModal(); else refresh(true); return; }
    if (act === 'addrow') { var pa = a.getAttribute('data-path'), n = +a.getAttribute('data-n') || 2; patch(pid, function (p) { var L = getPath(p, pa); if (!L) { setPath(p, pa, []); L = getPath(p, pa); } L.push(new Array(n).fill('')); }, { render: true }); return; }
    if (act === 'tl') { UI.tl = a.getAttribute('data-v'); refresh(true); return; }
    if (act === 'zoom') { UI.zoom = a.getAttribute('data-v'); refresh(true); return; }
    if (act === 'hol') { UI.hol = !UI.hol; try { localStorage.setItem('kb-hol', UI.hol ? '1' : '0'); } catch (e) {} refresh(true); return; }
    if (act === 'v') { var id = a.getAttribute('data-id'); UI.vSel = UI.vSel === id ? null : id; UI.vf = null; refresh(true); return; }
    if (act === 'dg') { var did0 = a.getAttribute('data-id'); UI.dg[pid] = did0; var k0 = plan(pid).components.find(function (c) { return c.id === did0; }); if (k0 && chgOf(pid, 'guide', k0)) markItem(pid, did0); else refresh(true); return; }
    if (act === 'seenpage') { if (setSeen(pid, a.getAttribute('data-id'), Date.now())) { rerenderApp(); refresh(true); } return; }
    if (act === 'addcomp') {
      var p1 = plan(pid); if (!p1.systems.length) { openModal(pid, 'systems'); return; }
      var cid = uid(), curSel = p1.components.find(function (k) { return k.id === UI.dg[pid]; });
      var wantSys = a.getAttribute('data-sys');
      patch(pid, function (p) {
        var sid = wantSys || (curSel && curSel.sys) || p.systems[0].id, so = ownersOf(p.systems.find(function (x) { return x.id === sid; }) || {});
        // varsayılan sorumlu: sistemin sorumlusu; sistemde sorumlu yoksa kartı açan kişi
        p.components.push({ id: cid, sys: sid, name: '', status: 'draft', rev: 'A', owners: so.length ? so.slice() : (st().me ? [st().me] : []), reqs: [], rules: [], clear: [], std: [], notes: '' });
      });
      UI.dg[pid] = cid; UI.dgQ = ''; refresh(true);
      setTimeout(function () { var f = document.querySelector('.kb-plan-host .pl-comp .pl-ttl'); if (f) f.focus(); }, 60);
      return;
    }
    if (act === 'delcomp') {
      if (a.getAttribute('data-sure') !== '1') { a.setAttribute('data-sure', '1'); a.textContent = 'Emin misin? Tekrar tıkla'; return; }
      var did = a.getAttribute('data-id'); patch(pid, function (p) { p.components = p.components.filter(function (k) { return k.id !== did; }); }); UI.dg[pid] = null; refresh(true); toast('Komponent kartı silindi'); return;
    }
    if (act === 'ownpick') { if (document.getElementById('kbpl-pop')) { closePop(); return; } openOwnerPop(a, pid, a.getAttribute('data-cid'), a.getAttribute('data-coll')); return; }
    if (act === 'ownrm') { var rid2 = a.getAttribute('data-id'); setOwners(pid, a.getAttribute('data-cid'), function (o) { return o.filter(function (x) { return x !== rid2; }); }, a.getAttribute('data-coll')); if (UI.modal) renderModal(); return; }
    if (act === 'owntog') {
      var oc = a.getAttribute('data-cid'), oid = a.getAttribute('data-id');
      setOwners(pid, oc, function (o) { var i = o.indexOf(oid); if (i >= 0) o.splice(i, 1); else o.push(oid); return o; }, a.getAttribute('data-coll'));
      if (UI.modal) renderModal();
      var on = a.getAttribute('aria-pressed') !== 'true'; a.setAttribute('aria-pressed', on); var ck = a.querySelector('.pl-chk'); ck.className = 'pl-chk' + (on ? ' on' : ''); ck.textContent = on ? '✓' : '';
      return;
    }
    if (act === 'pickfile') { if (t.closest('input')) return; var fi = a.querySelector('.pl-file-in'); if (fi) fi.click(); return; }
    if (act === 'delfile') {
      var dc = a.getAttribute('data-cid'), df = a.getAttribute('data-fid');
      patch(pid, function (p) { var k = p.components.find(function (c) { return c.id === dc; }); if (k) k.files = (k.files || []).filter(function (f) { return f.id !== df; }); });
      refreshFiles(pid, dc); return;
    }
    if (act === 'addtpl') { if (!a.disabled) addTemplate(pid, a.getAttribute('data-t')); return; }
    if (act === 'rmpage') {
      var rid = a.getAttribute('data-id');
      patch(pid, function (p) { p.pages = p.pages.filter(function (x) { return x.id !== rid; }); }, { now: true });
      closePop(); setSub(pid, 'overview'); toast('Sayfa kaldırıldı'); return;
    }
    if (act === 'fmt') {
      var body = a.closest('.kb-plan-host').querySelector('.pl-body'); if (!body) return; body.focus();
      var f2 = a.getAttribute('data-f');
      try {
        if (f2 === 'b') document.execCommand('bold'); else if (f2 === 'i') document.execCommand('italic');
        else if (f2 === 'ul') document.execCommand('insertUnorderedList'); else if (f2 === 'ol') document.execCommand('insertOrderedList');
        else document.execCommand('formatBlock', false, f2);
      } catch (x) {}
      body.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
  });

  /* ---------- komponent ekleri: yapıştır / sürükle-bırak ---------- */
  document.addEventListener('paste', function (e) {
    var comp = e.target.closest && e.target.closest('.kb-plan-host .pl-comp'); if (!comp || !e.clipboardData) return;
    var files = [];
    Array.prototype.forEach.call(e.clipboardData.items || [], function (it) { if (it.kind === 'file') { var f = it.getAsFile(); if (f) files.push(f); } });
    if (!files.length) return;
    var zone = comp.querySelector('.pl-drop'); if (!zone) return;
    e.preventDefault(); e.stopPropagation();
    uploadFiles(pidOf(comp), zone.getAttribute('data-cid'), files);
  }, true);
  document.addEventListener('dragover', function (e) {
    var z = e.target.closest && e.target.closest('.kb-plan-host .pl-drop'); if (!z || sdrag) return;
    e.preventDefault(); z.classList.add('over');
  });
  document.addEventListener('dragleave', function (e) { var z = e.target.closest && e.target.closest('.pl-drop'); if (z) z.classList.remove('over'); });
  document.addEventListener('drop', function (e) {
    var z = e.target.closest && e.target.closest('.kb-plan-host .pl-drop'); if (!z || sdrag) return;
    e.preventDefault(); z.classList.remove('over');
    var fl = window.__kbDropFiles ? window.__kbDropFiles(e.dataTransfer, function (m) { toast(m); }) : (e.dataTransfer && e.dataTransfer.files);
    uploadFiles(pidOf(z), z.getAttribute('data-cid'), fl);
  });

  /* ---------- boş sayfalara görsel: yapıştır / sürükle-bırak, tıkla: boyut ---------- */
  function imgFiles(list) { return Array.prototype.filter.call(list || [], function (f) { return f && /^image\//.test(f.type || ''); }); }
  function insertImages(ed, files, range) {
    var pid = pidOf(ed); if (!pid || !canEdit(pid) || !files.length) return;
    if (!range) { range = document.createRange(); range.selectNodeContents(ed); range.collapse(false); }
    range.deleteContents();
    var marks = files.map(function () { var m = document.createElement('span'); m.className = 'pl-upl'; m.contentEditable = 'false'; return m; });
    marks.slice().reverse().forEach(function (m) { range.insertNode(m); });
    function caretAfter(node) { try { if (!node.isConnected) return; var sp = document.createTextNode('\u200b'); node.after(sp); var after = document.createRange(); after.setStart(sp, 1); after.collapse(true); var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(after); } catch (x) {} }
    ed.focus(); caretAfter(marks[marks.length - 1]);
    files.forEach(function (f, i) {
      var m = marks[i];
      if (f.size > 20 * 1048576) { m.remove(); toast('Görsel 20 MB sınırını aşıyor'); return; }
      (window.claude ? window.claude.use('assets') : Promise.resolve(null)).then(function (as) {
        if (!as) { m.remove(); toast('Görsel yükleme iznin yok'); return; }
        return as.upload(f).then(function (r) {
          var im = document.createElement('img'); im.src = r.url; im.alt = f.name && f.name !== 'image.png' ? f.name : 'Görsel'; im.setAttribute('data-w', 'l');
          var sl2 = window.getSelection(), keep = sl2.rangeCount ? sl2.getRangeAt(0).cloneRange() : null;
          if (m.isConnected) m.replaceWith(im); else ed.appendChild(im);
          if (keep && document.activeElement === ed) { try { sl2.removeAllRanges(); sl2.addRange(keep); } catch (x) {} }
          ed.dispatchEvent(new Event('input', { bubbles: true }));
        });
      }).catch(function () { m.remove(); toast('Görsel yüklenemedi'); });
    });
  }
  document.addEventListener('paste', function (e) {
    var ed = e.target.closest && e.target.closest('.kb-plan-host .pl-body[contenteditable="true"]'); if (!ed || !e.clipboardData) return;
    var files = [];
    Array.prototype.forEach.call(e.clipboardData.items || [], function (it) { if (it.kind === 'file') { var f = it.getAsFile(); if (f) files.push(f); } });
    files = imgFiles(files); if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    var sel = window.getSelection(), r = sel.rangeCount && ed.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0) : null;
    insertImages(ed, files, r);
  }, true);
  document.addEventListener('dragover', function (e) {
    var ed = e.target.closest && e.target.closest('.kb-plan-host .pl-body[contenteditable="true"]'); if (!ed || sdrag || rdrag) return;
    if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) { e.preventDefault(); }
  });
  document.addEventListener('drop', function (e) {
    var ed = e.target.closest && e.target.closest('.kb-plan-host .pl-body[contenteditable="true"]'); if (!ed || sdrag || rdrag) return;
    var files = imgFiles(e.dataTransfer && e.dataTransfer.files); if (!files.length) return;
    e.preventDefault();
    var r = null;
    try { if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(e.clientX, e.clientY); else if (document.caretPositionFromPoint) { var cp = document.caretPositionFromPoint(e.clientX, e.clientY); r = document.createRange(); r.setStart(cp.offsetNode, cp.offset); } } catch (x) { r = null; }
    if (r && !ed.contains(r.startContainer)) r = null;
    insertImages(ed, files, r);
  });
  var imgBar = null, imgSel = null;
  var imgH = null, rsz = null;
  function setPx(im, px) { px = Math.max(40, Math.min(6000, Math.round(px))); im.setAttribute('data-px', String(px)); im.removeAttribute('data-w'); im.removeAttribute('data-pct'); im.style.width = px + 'px'; im.style.maxWidth = 'none'; }
  function hideImgBar() { if (imgBar) imgBar.style.display = 'none'; if (imgH) imgH.style.display = 'none'; if (imgSel) imgSel.classList.remove('pl-imgon'); imgSel = null; }
  function showImgBar(img) {
    hideImgBar(); imgSel = img; img.classList.add('pl-imgon');
    if (false) {
      imgBar = document.createElement('div'); imgBar.className = 'pl-imgbar'; imgBar.setAttribute('role', 'toolbar'); imgBar.setAttribute('aria-label', 'Görsel');
      [['del', 'Görseli sil']].forEach(function (b) {
        var bt = document.createElement('button'); bt.type = 'button'; bt.textContent = b[1]; bt.setAttribute('data-w', b[0]); if (b[0] === 'del') bt.className = 'red';
        bt.addEventListener('mousedown', function (e) { e.preventDefault(); });
        bt.addEventListener('click', function () {
          var im = imgSel; if (!im) return; var ed = im.closest('.kb-rte-ed');
          im.remove(); hideImgBar();
          if (ed) ed.dispatchEvent(new Event('input', { bubbles: true }));
        });
        imgBar.appendChild(bt);
      });
      document.body.appendChild(imgBar);
    }
    if (!imgH) {
      imgH = document.createElement('div'); imgH.className = 'pl-imgh'; imgH.title = 'Sürükleyerek boyutlandır'; imgH.setAttribute('aria-hidden', 'true');
      imgH.addEventListener('pointerdown', function (e) {
        if (!imgSel) return; e.preventDefault(); e.stopPropagation();
        var ed = imgSel.closest('.kb-rte-ed'), rr = imgSel.getBoundingClientRect(); rsz = { im: imgSel, ed: ed, x0: e.clientX, w0: rr.width };
        try { imgH.setPointerCapture(e.pointerId); } catch (x) {}
        document.body.classList.add('pl-resizing');
      });
      imgH.addEventListener('pointermove', function (e) {
        if (!rsz) return;
        setPx(rsz.im, rsz.w0 + (e.clientX - rsz.x0)); placeImgBar();
      });
      function endR(e) { if (!rsz) return; var ed = rsz.ed; rsz = null; document.body.classList.remove('pl-resizing'); try { imgH.releasePointerCapture(e.pointerId); } catch (x) {} if (ed) ed.dispatchEvent(new Event('input', { bubbles: true })); }
      imgH.addEventListener('pointerup', endR); imgH.addEventListener('pointercancel', endR);
      document.body.appendChild(imgH);
    }
    imgH.style.display = 'block'; placeImgBar();
    try { var rg = document.createRange(); rg.selectNode(img); var sl = window.getSelection(); sl.removeAllRanges(); sl.addRange(rg); } catch (x) {}
  }
  function placeImgBar() {
    if (!imgSel) return;
    var r = imgSel.getBoundingClientRect();
    if (imgH) { imgH.style.left = (r.right - 8) + 'px'; imgH.style.top = (r.bottom - 8) + 'px'; imgH.setAttribute('data-pct', Math.round(r.width) + ' px'); }
  }
  document.addEventListener('click', function (e) {
    if ((imgBar && imgBar.contains(e.target)) || (imgH && imgH.contains(e.target))) return;
    var im = e.target.closest && e.target.closest('.kb-plan-host .pl-body[contenteditable="true"] img');
    if (im) { showImgBar(im); return; }
    hideImgBar();
  }, true);
  document.addEventListener('scroll', function () { if (imgSel) { if (!imgSel.isConnected) hideImgBar(); else placeImgBar(); } }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideImgBar(); });
  document.addEventListener('kb-img-removed', function () { hideImgBar(); });
  document.addEventListener('selectionchange', function () { if (imgSel && !rsz) { var sl = window.getSelection(); if (!sl.rangeCount || !sl.getRangeAt(0).intersectsNode(imgSel)) hideImgBar(); } });

  /* ---------- alt sayfaları sürükleyerek sırala (kenar çubuğu ve sekmeler) ---------- */
  var sdrag = null, sover = null;
  function clearMarks() { document.querySelectorAll('[data-kb-sub]').forEach(function (b) { b.style.boxShadow = ''; b.style.opacity = ''; }); }
  document.addEventListener('dragstart', function (e) {
    var b = e.target.closest && e.target.closest('[data-kb-sub]'); if (!b) return;
    e.stopPropagation();
    if (b.getAttribute('draggable') !== 'true') { e.preventDefault(); return; }
    sdrag = { pid: b.getAttribute('data-kb-subpid'), id: b.getAttribute('data-kb-sub') }; sover = null;
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'sub:' + sdrag.id); } catch (x) {}
    setTimeout(function () { b.style.opacity = '.4'; }, 0);
  }, true);
  document.addEventListener('dragover', function (e) {
    if (!sdrag) return;
    e.stopPropagation(); e.preventDefault();
    var b = e.target.closest && e.target.closest('[data-kb-sub]');
    document.querySelectorAll('[data-kb-sub]').forEach(function (x) { if (x !== b) x.style.boxShadow = ''; });
    sover = null;
    if (!b || b.getAttribute('data-kb-subpid') !== sdrag.pid) return;
    var id = b.getAttribute('data-kb-sub'); if (id === sdrag.id) { b.style.boxShadow = ''; return; }
    var r = b.getBoundingClientRect(), hor = !!b.closest('.kb-subnav');
    var before = hor ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2;
    b.style.boxShadow = hor ? (before ? 'inset 3px 0 0 #B9052D' : 'inset -3px 0 0 #B9052D') : (before ? 'inset 0 2px 0 #B9052D' : 'inset 0 -2px 0 #B9052D');
    sover = { id: id, before: before };
    try { e.dataTransfer.dropEffect = 'move'; } catch (x) {}
  }, true);
  document.addEventListener('drop', function (e) {
    if (!sdrag) return;
    e.stopPropagation(); e.preventDefault();
    var d = sdrag, o = sover; sdrag = null; sover = null; clearMarks();
    if (!o) return;
    var full = pagesOf(d.pid);
    patch(d.pid, function (p) {
      var a = full.map(function (x) { return p.pages.find(function (y) { return y.id === x.id; }) || x; });
      var i = a.findIndex(function (x) { return x.id === d.id; }); if (i < 0) return;
      var it = a.splice(i, 1)[0], j = a.findIndex(function (x) { return x.id === o.id; }); if (j < 0) { a.splice(i, 0, it); return; }
      a.splice(o.before ? j : j + 1, 0, it);
      p.pages = a;
    }, { nav: true, now: true });
  }, true);
  document.addEventListener('dragend', function () { if (sdrag) { sdrag = null; sover = null; } clearMarks(); }, true);

  /* ---------- Gantt çubuklarını kenardan çekerek uzat / kısalt, ortadan kaydır ---------- */
  var bdrag = null, btip = null, justDragged = 0;
  function barTip(txt, x, y) {
    if (!btip) { btip = document.createElement('div'); btip.className = 'pl-btip'; document.body.appendChild(btip); }
    btip.textContent = txt; btip.style.display = 'block'; var bw = btip.offsetWidth; btip.style.left = (x + 14 + bw > window.innerWidth - 8 ? Math.max(8, x - 14 - bw) : x + 14) + 'px'; btip.style.top = Math.max(8, y - 34) + 'px';
  }
  function nearMonday(v) { var m = mondayOf(v); return dDiff(m, v) >= 4 ? addDays(m, 7) : m; }   // en yakın hafta başı
  document.addEventListener('pointerdown', function (e) {
    var bar = e.target.closest && e.target.closest('.kb-plan-host .g-bar.g-ed, .kb-plan-host .g-ms.g-ed'); if (!bar || e.button !== 0) return;
    var pid = pidOf(bar); if (!pid || !canEdit(pid)) return;
    var tbl = bar.closest('.g-tbl'), tl = bar.closest('.g-tl');
    e.preventDefault();
    var gs = tbl.getAttribute('data-gs'), ge = tbl.getAttribute('data-ge'), tot = Math.max(1, wdc(gs, ge));
    bdrag = { pid: pid, bar: bar, kind: bar.getAttribute('data-bk'), id: bar.getAttribute('data-bid'), edge: bar.classList.contains('g-ms') ? 'm' : (e.target.getAttribute('data-edge') || 'm'), x0: e.clientX,
      s: bar.getAttribute('data-s'), e: bar.getAttribute('data-e'), gs: gs, ge: ge, tot: tot, dpx: tl.clientWidth / tot, left: tl.getBoundingClientRect().left };
    try { bar.setPointerCapture(e.pointerId); } catch (x) {}
    bar.classList.add('g-drag'); document.body.classList.add(bdrag.edge === 'm' ? 'pl-moving' : 'pl-sizing');
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!bdrag) return;
    var d = bdrag, gs = d.gs, s = d.s, en = d.e, idx = Math.round((e.clientX - d.left) / d.dpx);   // imlecin altındaki iş günü
    function wi(v) { return wdc(gs, v); }
    var si = wi(d.s), ei = wi(addDays(d.e, 1)) - 1;   // başlangıç ve bitiş iş günü sırası
    if (d.edge === 'm') { var n = Math.round((e.clientX - d.x0) / d.dpx); n = Math.max(-si, Math.min(d.tot - 1 - ei, n)); si += n; ei += n; }
    else if (d.edge === 's') { si = Math.max(0, Math.min(ei, idx)); }
    else { ei = Math.min(d.tot - 1, Math.max(si, idx - 1)); }
    s = fromWd(gs, si); en = fromWd(gs, ei);
    d.r = [s, en];
    if (d.kind === 'ms') {   // kilometre taşı: tek gün, sadece kaydırılır
      var pc = (si / d.tot * 100).toFixed(4) + '%', lb = d.bar.nextElementSibling;
      d.bar.style.left = pc;
      if (lb && lb.classList.contains('g-ms-l')) { lb.style.right = ''; lb.style.left = 'calc(' + pc + ' + 12px)'; }
      barTip(fmtD(s) + '  ·  H' + isoW(s), e.clientX, e.clientY);
      return;
    }
    d.bar.style.left = (si / d.tot * 100).toFixed(4) + '%'; d.bar.style.width = ((ei - si + 1) / d.tot * 100).toFixed(4) + '%';
    barTip(fmtR(s, en) + '  ·  H' + isoW(s) + ' – H' + isoW(en) + '  ·  ' + (ei - si + 1) + ' iş günü', e.clientX, e.clientY);
  }, true);
  function endBar(e) {
    if (!bdrag) return;
    var d = bdrag; bdrag = null;
    try { d.bar.releasePointerCapture(e.pointerId); } catch (x) {}
    d.bar.classList.remove('g-drag'); document.body.classList.remove('pl-moving', 'pl-sizing'); if (btip) btip.style.display = 'none';
    if (!d.r) return;   // sadece tıklandı (çift tık için DOM'u yenileme)
    if (d.r[0] === d.s && d.r[1] === d.e) { refresh(true); return; }
    var s = d.r[0], en = d.r[1];
    if (d.kind === 'task') {   // görev: tarihler uygulama durumunda (görev kaydı) tutulur
      justDragged = Date.now();
      var A = window.__kbApp; if (A && A.update) A.update(d.id, { start: s, due: en });
      return;
    }
    justDragged = Date.now();
    if (d.kind === 'ms') { patch(d.pid, function (p) { var m = p.milestones.find(function (x) { return x.id === d.id; }); if (m) m.date = s; }, { render: true }); if (UI.modal) renderModal(); return; }
    patch(d.pid, function (p) { var L = d.kind === 'phase' ? p.phases : p.wps, it = L.find(function (x) { return x.id === d.id; }); if (it) { it.start = s; it.end = en; } }, { render: true });
    if (UI.modal) renderModal();
  }
  document.addEventListener('pointerup', endBar, true);
  document.addEventListener('pointercancel', endBar, true);

  /* ---------- faz / iş paketi / liste satırlarını sürükleyerek sırala ---------- */
  var rdrag = null, rover = null;
  function rClear() { document.querySelectorAll('.g-lab[data-gk],tr[data-mrow]').forEach(function (x) { x.style.boxShadow = ''; x.style.opacity = ''; }); }
  function groupOf(p, w) {
    if (w.phase && p.phases.some(function (x) { return x.id === w.phase; })) return w.phase;
    return autoPhaseOf(p, w);
  }
  function move(list, from, to, before) {
    var i = list.findIndex(function (x) { return x.id === from; }); if (i < 0) return null;
    var it = list.splice(i, 1)[0];
    var j = to == null ? -1 : list.findIndex(function (x) { return x.id === to; });
    if (j < 0) list.push(it); else list.splice(before ? j : j + 1, 0, it);
    return it;
  }
  document.addEventListener('dragstart', function (e) {
    var t = e.target; if (!t.closest) return;
    var g = t.closest('.kb-plan-host .g-lab[data-gk][draggable="true"]');
    var m = t.closest('.pl-modal td.pl-grip');
    if (!g && !m) return;
    e.stopPropagation();
    if (g) rdrag = { kind: g.getAttribute('data-gk'), id: g.getAttribute('data-gid'), pid: pidOf(g), el: g };
    else { var tr = m.closest('tr'); rdrag = { kind: 'mrow', i: +tr.getAttribute('data-mrow'), pid: UI.modal && UI.modal.pid, el: tr }; try { e.dataTransfer.setDragImage(tr, 20, 20); } catch (x) {} }
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'row'); } catch (x) {}
    setTimeout(function () { if (rdrag) rdrag.el.style.opacity = '.4'; }, 0);
  }, true);
  document.addEventListener('dragover', function (e) {
    if (!rdrag) return;
    e.stopPropagation(); e.preventDefault();
    var t = e.target.closest ? e.target : e.target.parentElement, tgt = null; rover = null;
    if (rdrag.kind === 'mrow') tgt = t.closest('.pl-modal tr[data-mrow]');
    else {
      tgt = t.closest('.kb-plan-host .g-lab[data-gk]');
      if (!tgt) { var tl = t.closest('.kb-plan-host .g-tl'); if (tl && tl.previousElementSibling && tl.previousElementSibling.matches('.g-lab[data-gk]')) tgt = tl.previousElementSibling; }
    }
    document.querySelectorAll('.g-lab[data-gk],tr[data-mrow]').forEach(function (x) { if (x !== tgt) x.style.boxShadow = ''; });
    if (!tgt || tgt === rdrag.el) return;
    var r = tgt.getBoundingClientRect(), before = e.clientY < r.top + r.height / 2, gk = tgt.getAttribute('data-gk');
    if (rdrag.kind === 'phase' && gk !== 'phase') { tgt.style.boxShadow = ''; return; }
    if (rdrag.kind === 'wp' && gk !== 'wp') before = false;   // faz başlığına bırak: o fazın ilk paketi olur
    tgt.style.boxShadow = before ? 'inset 0 2px 0 #B9052D' : 'inset 0 -2px 0 #B9052D';
    rover = { el: tgt, before: before, gk: gk, id: tgt.getAttribute('data-gid'), grp: tgt.getAttribute('data-grp'), i: +tgt.getAttribute('data-mrow') };
    try { e.dataTransfer.dropEffect = 'move'; } catch (x) {}
  }, true);
  document.addEventListener('drop', function (e) {
    if (!rdrag) return;
    e.stopPropagation(); e.preventDefault();
    var d = rdrag, o = rover; rdrag = null; rover = null; rClear();
    if (!o || !d.pid || !canEdit(d.pid)) return;
    if (d.kind === 'mrow') {
      var M = MODALS[UI.modal.m]; if (!M || !M.list) return;
      patch(d.pid, function (p) { var L = p[M.list], it = L.splice(d.i, 1)[0]; var j = o.i > d.i ? o.i - 1 : o.i; L.splice(o.before ? j : j + 1, 0, it); }, { render: true });
      renderModal(); return;
    }
    if (d.kind === 'phase') { patch(d.pid, function (p) { move(p.phases, d.id, o.id, o.before); }, { render: true }); return; }
    if (d.kind === 'wp') {
      patch(d.pid, function (p) {
        var grp = o.grp || '';
        if (o.gk === 'wp') { var it = move(p.wps, d.id, o.id, o.before); if (it) it.phase = grp; return; }
        // faz başlığına (ya da "Diğer" başlığına) bırakıldı: o grubun en başına
        var first = p.wps.find(function (w) { return w.id !== d.id && groupOf(p, w) === grp; });
        var it2 = move(p.wps, d.id, first ? first.id : null, true); if (it2) it2.phase = grp;
      }, { render: true });
    }
  }, true);
  document.addEventListener('dragend', function () { if (rdrag) { rdrag = null; rover = null; } rClear(); }, true);

  /* ---------- alt sayfaya çift tıkla: yeniden adlandır ---------- */
  function renamePage(pid, id, title) {
    var full = pagesOf(pid);
    patch(pid, function (p) {
      var a = full.map(function (x) { return p.pages.find(function (y) { return y.id === x.id; }) || x; });
      a = a.map(function (x) { if (x.id !== id) return x; var y = {}; Object.keys(x).forEach(function (k) { y[k] = x[k]; }); if (title) y.title = title; else delete y.title; return y; });
      p.pages = a;
    }, { nav: true, now: true, render: true });
  }
  document.addEventListener('dblclick', function (e) {
    var b = e.target.closest && e.target.closest('[data-kb-sub]'); if (!b) return;
    var pid = b.getAttribute('data-kb-subpid'), id = b.getAttribute('data-kb-sub'); if (!pid || !canEdit(pid)) return;
    e.preventDefault(); e.stopPropagation();
    var pg = pagesOf(pid).find(function (x) { return x.id === id; }); if (!pg) return;
    var old = document.getElementById('kbpl-ren'); if (old) old.remove();
    var r = b.getBoundingClientRect(), inp = document.createElement('input');
    inp.id = 'kbpl-ren'; inp.className = 'pl-ren'; inp.value = pageLabel(pg); inp.setAttribute('aria-label', 'Sayfa adı');
    inp.placeholder = pg.type === 'note' ? 'Başlıksız Sayfa' : PAGE[pg.type].label;
    inp.style.top = r.top + 'px'; inp.style.left = r.left + 'px'; inp.style.width = Math.max(r.width, 170) + 'px'; inp.style.height = r.height + 'px';
    document.body.appendChild(inp); inp.focus(); inp.select();
    var done = false;
    function finish(save) {
      if (done) return; done = true;
      var v = inp.value.trim(); inp.remove();
      if (!save) return;
      var def = pg.type === 'note' ? '' : PAGE[pg.type].label;
      if (v === pageLabel(pg)) return;
      renamePage(pid, id, v === def ? '' : v);
    }
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); } });
    inp.addEventListener('blur', function () { finish(true); });
  }, true);

  /* ---------- Gantt: faz / iş paketi adına (ya da çubuğuna) çift tıkla, adı düzenle ---------- */
  document.addEventListener('dblclick', function (e) {
    var t = e.target.closest && e.target.closest('.kb-plan-host .g-lab[data-gk="wp"], .kb-plan-host .g-lab[data-gk="phase"], .kb-plan-host .g-bar[data-bk]'); if (!t || t.getAttribute('data-bk') === 'task' || t.getAttribute('data-bk') === 'ms') return;
    var pid = pidOf(t); if (!pid || !canEdit(pid)) return;
    var kind = t.getAttribute('data-gk') || t.getAttribute('data-bk'), id = t.getAttribute('data-gid') || t.getAttribute('data-bid');
    var lab = t.classList.contains('g-lab') ? t : t.closest('.g-tl').previousElementSibling;
    var nm = lab && lab.querySelector('.g-nm'); if (!nm) return;
    e.preventDefault(); e.stopPropagation();
    var L = kind === 'phase' ? plan(pid).phases : plan(pid).wps, it = L.find(function (x) { return x.id === id; }); if (!it) return;
    var old = document.getElementById('kbpl-ren'); if (old) old.remove();
    renKey = pid + ':' + (kind === 'phase' ? 'phases' : 'wps') + ':' + id; liveSoon();
    var r = nm.getBoundingClientRect(), lr = lab.getBoundingClientRect(), inp = document.createElement('input');
    inp.id = 'kbpl-ren'; inp.className = 'pl-ren'; inp.value = it.name || ''; inp.placeholder = kind === 'phase' ? 'Faz adı' : 'İş paketi adı'; inp.setAttribute('aria-label', inp.placeholder);
    inp.style.top = (lr.top + 4) + 'px'; inp.style.left = (r.left - 4) + 'px'; inp.style.width = Math.max(220, lr.right - r.left - 8) + 'px'; inp.style.height = (lr.height - 8) + 'px';
    document.body.appendChild(inp); inp.focus(); inp.select();
    var done = false;
    function finish(save) {
      if (done) return; done = true; var v = inp.value.trim(); inp.remove(); renKey = null; liveSoon();
      if (!save || v === (it.name || '')) return;
      patch(pid, function (p) { var LL = kind === 'phase' ? p.phases : p.wps, x = LL.find(function (y) { return y.id === id; }); if (x) x.name = v; }, { render: true });
    }
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); } });
    inp.addEventListener('blur', function () { finish(true); });
  }, true);

  /* ---------- Gantt: sol sütun genişliğini sürükleyerek ayarla (kişiye özel, tarayıcıda saklanır) ---------- */
  var colrs = null;
  function colMin(g) {   // faz satırlarının tek satırda kalacağı en dar genişlik
    g.classList.add('g-meas');
    var m = 160; g.querySelectorAll('.g-lab.ph').forEach(function (l) { m = Math.max(m, Math.ceil(l.getBoundingClientRect().width) + 2); });
    g.classList.remove('g-meas');
    return Math.min(m, 720);
  }
  function fixColMin(host) {
    var g = host.querySelector('.gantt'); if (!g || window.innerWidth <= 768) return;
    var lab = g.querySelector('.g-lab'); if (!lab) return;
    var mn = colMin(g); if (lab.getBoundingClientRect().width < mn) g.style.setProperty('--glw', mn + 'px');
  }
  document.addEventListener('pointerdown', function (e) {
    var h = e.target.closest && e.target.closest('.kb-plan-host .g-colrs'); if (!h) return;
    e.preventDefault(); e.stopPropagation();
    var g = h.closest('.gantt'), lab = h.closest('.g-lab');
    colrs = { g: g, x0: e.clientX, w0: lab.getBoundingClientRect().width, min: colMin(g) };
    try { h.setPointerCapture(e.pointerId); } catch (x) {}
    document.body.classList.add('pl-colrs');
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!colrs) return;
    var w = Math.max(colrs.min, Math.min(720, Math.round(colrs.w0 + e.clientX - colrs.x0)));
    colrs.g.style.setProperty('--glw', w + 'px'); colrs.w = w;
  }, true);
  function endCol() { if (!colrs) return; var w = colrs.w; colrs = null; document.body.classList.remove('pl-colrs'); if (w) { try { localStorage.setItem('kb-glw', String(w)); } catch (x) {} } }
  document.addEventListener('pointerup', endCol, true); document.addEventListener('pointercancel', endCol, true);

  /* ---------- canlı varlık: şu an açık tuttuğum öğeyi diğerlerine bildir ---------- */
  var renKey = null;
  function myLiveKey() {
    var el = document.activeElement;
    if (UI.modal) {
      var mp = UI.modal.pid, M = MODALS[UI.modal.m]; if (!M) return null;
      if (M.form) return mp + ':info';
      var tr = el && el.closest && el.closest('.pl-modal tr[data-mrow]');
      var it = tr && plan(mp)[M.list][+tr.getAttribute('data-mrow')];
      return it ? mp + ':' + M.list + ':' + it.id : null;
    }
    if (bdrag) return bdrag.pid + ':' + (bdrag.kind === 'phase' ? 'phases' : 'wps') + ':' + bdrag.id;
    if (renKey) return renKey;
    var host = document.querySelector('.kb-plan-host'); if (!host) return null;
    var hp = host.getAttribute('data-pid'), sub = host.getAttribute('data-sub'), pg = pagesOf(hp).find(function (x) { return x.id === sub; });
    if (!pg || document.hidden) return null;
    if (pg.type === 'guide') return UI.dg[hp] ? hp + ':components:' + UI.dg[hp] : null;
    if (pg.type === 'note') return hp + ':pages:' + pg.id;
    if (pg.type === 'overview' && el && host.contains(el) && el.closest('[data-b^="roles."]')) return hp + ':info';
    return null;
  }
  function liveSync() { try { if (window.__kb && window.__kb.setPlanEditing) window.__kb.setPlanEditing(myLiveKey()); } catch (e) {} }
  var liveT = null; function liveSoon() { clearTimeout(liveT); liveT = setTimeout(liveSync, 50); }
  document.addEventListener('focusin', liveSoon); document.addEventListener('focusout', liveSoon);
  document.addEventListener('pointerup', liveSoon, true); document.addEventListener('visibilitychange', liveSoon);
  setInterval(liveSync, 1500);

  /* ---------- simgeler ve stil ---------- */
  var SV = function (d) { return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var ICO = {
    over: SV('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
    board: SV('<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>'),
    time: SV('<line x1="3" y1="6" x2="13" y2="6"/><line x1="7" y1="12" x2="19" y2="12"/><line x1="11" y1="18" x2="21" y2="18"/>'),
    guide: SV('<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>'),
    page: SV('<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>')
  };
  function mask(svgInner) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + svgInner + '</svg>') + '")'; }
  var ICO_RAW = {
    over: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    board: '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
    time: '<line x1="3" y1="6" x2="13" y2="6"/><line x1="7" y1="12" x2="19" y2="12"/><line x1="11" y1="18" x2="21" y2="18"/>',
    guide: '<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    page: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/>'
  };
  var css = '.kb-subic{width:15px;height:15px;flex-shrink:0;display:inline-block;background:currentColor;-webkit-mask:center/contain no-repeat;mask:center/contain no-repeat}' +
    Object.keys(ICO_RAW).map(function (k) { return '.kb-subic[data-ic="' + k + '"]{-webkit-mask-image:' + mask(ICO_RAW[k]) + ';mask-image:' + mask(ICO_RAW[k]) + '}'; }).join('') +
    '.kb-plan-host{font-size:14px;line-height:1.5;color:var(--text-primary)}' +
    '.pl-in{max-width:1240px;padding:24px 40px 48px;display:flex;flex-direction:column;gap:22px}.pl-in.wide{max-width:none}.pl-in.note{max-width:860px}' +
    '.pl-in button,.pl-in input,.pl-in select,.pl-in textarea,.pl-modal button,.pl-modal input,.pl-modal select,.pl-modal textarea,.pl-pop button{font-family:inherit;color:inherit}' +
    '.pl-intro{display:flex;flex-direction:column;gap:8px}.pl-intro p{margin:0;max-width:80ch;color:var(--text-secondary);text-wrap:pretty}' +
    '.pl-meta{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 18px;font-size:12px;color:var(--text-secondary)}.pl-meta b{color:var(--text-primary);font-weight:600}' +
    '.pl-link{border:0;background:transparent;padding:0;color:var(--text-accent);font-size:12px;font-weight:600;cursor:pointer}.pl-link:hover{text-decoration:underline}.pl-link.red{color:#B9052D}' +
    '.pl-btn{border:1px solid #B9052D;background:var(--surface-page);color:var(--text-accent);border-radius:5px;padding:7px 14px;font-weight:600;font-size:13px;cursor:pointer;white-space:nowrap}.pl-btn:hover{background:rgba(185,5,45,.08)}.pl-btn.pri{background:#B9052D;color:#fff}.pl-btn.pri:hover{background:#8A0321}.pl-btn.sm{padding:4px 10px;font-size:12px}' +
    '.pl-empty{border:1px dashed var(--border-strong);border-radius:6px;padding:22px 24px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;color:var(--text-secondary)}.pl-empty b{color:var(--text-primary);font-size:15px}' +
    '.pl-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}.pl-kpi{background:var(--surface-subtle);border-radius:6px;padding:16px 18px;display:flex;flex-direction:column;gap:2px;min-width:0}' +
    '.pl-kpi b{font-size:28px;font-weight:600;line-height:1.15;font-variant-numeric:tabular-nums}.pl-kpi b.acc{color:var(--text-accent)}.pl-kpi span{font-size:11px;font-weight:600;letter-spacing:.06em;color:var(--text-secondary);text-transform:uppercase}.pl-kpi em{font-style:normal;font-size:12px;color:var(--text-muted)}' +
    '.pl-sec{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.pl-sec h2{margin:0;font-size:12px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;display:flex;flex-direction:column;gap:6px}.pl-sec h2::after{content:"";width:28px;height:2px;background:#B9052D}' +
    '.pl-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:16px;align-items:stretch}' +
    '.pl-card{border:1px solid var(--border-default);border-radius:6px;padding:18px 20px;display:flex;flex-direction:column;gap:12px;background:var(--surface-page);min-width:0;text-align:left}.pl-click{cursor:pointer}.pl-card.pl-click:hover{border-color:var(--text-muted)}' +
    '.pl-cardh{display:flex;align-items:center;gap:10px}.pl-cardh h3{margin:0;font-size:15px;font-weight:600}.pl-go{margin-left:auto;font-size:12px;color:var(--text-muted)}' +
    '.pl-ico{width:32px;height:32px;border-radius:6px;background:rgba(185,5,45,.10);color:var(--text-accent);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}' +
    '.pl-tpl{border-style:dashed;cursor:pointer;gap:6px;align-items:flex-start;color:var(--text-secondary)}.pl-tpl:hover{border-color:#B9052D}.pl-tpl b{color:var(--text-primary);font-size:15px}.pl-tpl small{font-size:12px}' +
    '.pl-stack{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--surface-muted)}' +
    '.pl-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--text-secondary);align-items:center}.pl-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;vertical-align:0}.pl-legend i.dia{transform:rotate(45deg)}' +
    '.pl-bar{display:block;height:6px;border-radius:3px;background:var(--surface-muted);overflow:hidden;margin-top:6px}.pl-bar>span{display:block;height:100%;background:#B9052D}' +
    '.pl-list{display:flex;flex-direction:column}.pl-it{display:flex;align-items:center;gap:12px;padding:10px 0;border:0;border-bottom:1px solid var(--surface-subtle);min-width:0;background:transparent;width:100%;text-align:left;font-size:13px}.pl-it:last-child{border-bottom:0}button.pl-it:hover{background:var(--surface-subtle)}' +
    '.pl-t{flex:1;min-width:0;display:flex;flex-direction:column}.pl-t b{font-size:13px;font-weight:500;overflow-wrap:anywhere}.pl-t small{font-size:12px;color:var(--text-muted)}' +
    '.pl-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}.pl-avs{display:inline-flex;gap:2px}' +
    '.pl-av{border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-weight:600;flex-shrink:0}' +
    '.pl-pill{font-size:11px;font-weight:600;letter-spacing:.03em;padding:2px 8px;border-radius:3px;white-space:nowrap;display:inline-block}' +
    '.pl-chip{font-size:11px;font-weight:600;letter-spacing:.05em;padding:2px 8px;border-radius:3px;background:var(--surface-subtle);color:var(--text-secondary);border:1px solid var(--border-default);white-space:nowrap}.pl-chip.ok{background:#2E8B57;border-color:#2E8B57;color:#fff}.pl-chips{display:flex;flex-wrap:wrap;gap:6px}' +
    '.pl-due{font-size:12px;color:var(--text-secondary);white-space:nowrap;padding:1px 6px;border-radius:3px}.pl-due.today{color:var(--text-accent);font-weight:600;background:rgba(185,5,45,.10)}.pl-due.late{color:var(--text-accent);font-weight:600}' +
    '.pl-muted{color:var(--text-muted);font-size:13px}.sm{font-size:12px}.nowrap{white-space:nowrap}.fw5{font-weight:500}' +
    '.pl-row{display:flex;align-items:center;gap:12px;justify-content:space-between}.pl-row.sm{margin-bottom:0}.pl-row.g8{gap:8px;justify-content:flex-start}.pl-sp{flex:1}' +
    '.pl-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:16px;align-items:start}' +
    '.pl-box{border:1px solid var(--border-default);border-radius:6px;padding:18px 20px;display:flex;flex-direction:column;gap:14px;min-width:0;background:var(--surface-page)}' +
    '.pl-inl{border:1px solid transparent;border-radius:4px;padding:2px 6px;margin-left:-6px;font-size:12px;color:var(--text-secondary);background:transparent;outline:none;width:100%}.pl-inl:hover{border-color:var(--border-default)}.pl-inl:focus{border-color:#B9052D;background:var(--surface-page)}' +
    '.pl-scroll{overflow-x:auto}.pl-tbl{width:100%;border-collapse:collapse;font-size:13px}.pl-tbl th{text-align:left;font-size:11px;font-weight:600;letter-spacing:.06em;color:var(--text-muted);text-transform:uppercase;padding:8px 10px;border-bottom:1px solid var(--border-default);white-space:nowrap}' +
    '.pl-tbl td{padding:10px;border-bottom:1px solid var(--surface-subtle);vertical-align:middle}.pl-tbl tr:last-child td{border-bottom:0}.pl-tbl .num{text-align:right;font-variant-numeric:tabular-nums}.pl-tbl .ctr{text-align:center}' +
    '.pl-tbl.ed td{padding:4px 4px}.pl-tbl.ed input,.pl-tbl.ed select{width:100%;min-width:70px;border:1px solid transparent;border-radius:4px;padding:6px 8px;font-size:13px;background:transparent;outline:none}.pl-tbl.ed input:hover,.pl-tbl.ed select:hover{border-color:var(--border-default)}.pl-tbl.ed input:focus,.pl-tbl.ed select:focus{border-color:#B9052D;background:var(--surface-page)}.pl-tbl.ed input[type=checkbox]{width:auto;min-width:0;accent-color:#B9052D}' +
    '.pl-tbl.ed input.mono,.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#0087A0}html[data-theme="dark"] .mono{color:#4FC3D6}' +
    '.pl-x{border:0;background:transparent;color:var(--text-muted);cursor:pointer;font-size:18px;line-height:1;width:28px;height:28px;border-radius:4px}.pl-x:hover{background:var(--surface-subtle);color:var(--text-accent)}.pl-x.big{font-size:22px}' +
    '.pl-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
    '.pl-seg{display:inline-flex;border:1px solid var(--border-default);border-radius:5px;overflow:hidden}.pl-seg button{border:0;background:var(--surface-page);padding:6px 14px;font-size:12px;font-weight:500;cursor:pointer;color:var(--text-secondary)}.pl-seg button.on{background:#3F3F3F;color:#fff}' +
    '.pl-search,.pl-full{padding:8px 12px;border:1px solid var(--border-default);border-radius:5px;font-size:13px;outline:none;background:var(--surface-page);min-width:0}.pl-search{width:300px;max-width:100%}.pl-full{width:100%}.pl-search:focus,.pl-full:focus{border-color:#B9052D}' +
    /* gantt */
    '.gantt{border:1px solid var(--border-default);border-radius:6px;overflow:hidden}.g-wrap{overflow-x:auto}.g-tbl{display:grid;min-width:max-content}' +
    '.g-lab{position:sticky;left:0;background:var(--surface-page);z-index:2;padding:0 14px;display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--surface-subtle);border-right:1px solid var(--border-default);font-size:13px;min-height:38px;width:var(--glw,290px);box-sizing:border-box;padding-top:6px;padding-bottom:6px;line-height:1.3}' +
    '.g-lab.ph{font-weight:600;background:var(--surface-subtle)}.g-lab.wp{padding-left:28px}.g-lab small{color:var(--text-muted);font-size:11px;margin-left:auto;white-space:nowrap;font-weight:500}.g-nm{flex:1;min-width:0;white-space:normal;overflow-wrap:anywhere}.g-lab .pl-chip{align-self:flex-start;margin-top:1px}' +
    '.g-tl{position:relative;border-bottom:1px solid var(--surface-subtle);min-height:38px}.g-tl.ph{background:var(--surface-subtle)}' +
    '.g-head{position:sticky;top:0;z-index:3;background:var(--surface-muted)!important;min-height:46px;font-size:11px;font-weight:600;letter-spacing:.06em;color:var(--text-secondary);text-transform:uppercase}.g-lab.g-head{z-index:4}' +
    '.g-months{display:flex;height:100%}.g-months div{border-left:1px solid var(--border-default);display:flex;flex-direction:column;justify-content:center;padding-left:6px;font-size:11px;white-space:nowrap;box-sizing:border-box}' +
    '.g-hol,.g-hols{position:absolute;inset:0;pointer-events:none}.g-hol i,.g-hols i{position:absolute;top:0;bottom:0}' +
    '.g-hol i.r{background:rgba(55,138,221,.15)}.g-hol i.d{background:rgba(29,158,117,.17)}.g-hol i.mix{background:linear-gradient(to bottom,rgba(55,138,221,.15) 50%,rgba(29,158,117,.17) 50%)}' +
    '.g-hol i.half{background:repeating-linear-gradient(135deg,rgba(29,158,117,.22) 0 3px,transparent 3px 6px)}.g-hol i.r.half{background:repeating-linear-gradient(135deg,rgba(55,138,221,.22) 0 3px,transparent 3px 6px)}' +
    '.g-hols i{top:auto;bottom:0;height:4px;border-radius:2px;pointer-events:auto;cursor:default}.g-hols i.r{background:#378ADD}.g-hols i.d{background:#1D9E75}.g-hols i.mix{background:linear-gradient(to right,#378ADD 50%,#1D9E75 50%)}' +
    '.g-hols i.half{background:repeating-linear-gradient(135deg,#1D9E75 0 2px,transparent 2px 4px)}.g-hols i.r.half{background:repeating-linear-gradient(135deg,#378ADD 0 2px,transparent 2px 4px)}' +
    '.pl-legend i.hl{width:12px}.pl-legend i.hl.r{background:rgba(55,138,221,.3);box-shadow:inset 0 0 0 1px #378ADD}.pl-legend i.hl.d{background:rgba(29,158,117,.3);box-shadow:inset 0 0 0 1px #1D9E75}.pl-legend i.hl.d.half{background:repeating-linear-gradient(135deg,rgba(29,158,117,.45) 0 2px,transparent 2px 4px)}' +
    '.g-wk em{font-style:normal;position:relative;z-index:3;background:var(--surface-muted);padding:0 3px;border-radius:2px;line-height:14px}.g-wk.now em{background:none}.g-head .g-hols{z-index:4}' +
    '.g-mol i{border-left:0!important;width:2px!important;margin-left:-1px;background:var(--gml,#8E8E8E)}' +
    '.g-tbl>.g-lab{position:sticky!important;left:0}' +
    '.pl-vtools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 2px}.pl-vsel{font:inherit;font-size:13px;padding:5px 8px;border:1px solid var(--border-default);border-radius:5px;background:var(--surface-page);color:var(--text-primary);max-width:260px}' +
    '.pl-vgrp{margin-top:10px}.pl-vgh{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--text-secondary);padding:4px 0}.pl-vgn{font-weight:500;color:var(--text-muted)}' +
    '.pl-it b.pl-done{text-decoration:line-through;color:var(--text-muted);font-weight:500}' +
    '.kb-late{display:inline-block;font-size:11px;font-weight:600;line-height:16px;padding:0 6px;border-radius:3px;background:#B9052D;color:#fff;letter-spacing:.2px;vertical-align:1px;animation:kbLate 1.1s ease-in-out infinite;white-space:nowrap}' +
    '@keyframes kbLate{0%,100%{opacity:1}50%{opacity:.25}}@media (prefers-reduced-motion:reduce){.kb-late{animation:none}}' +
    '.g-head.g-stuck{box-shadow:0 1px 0 var(--border-default),0 4px 8px rgba(0,0,0,.06)}.g-lab.g-head{z-index:6}' +
    '.g-mol{position:absolute;inset:0;pointer-events:none}.g-mol i{position:absolute;top:0;bottom:0;width:0;border-left:2px solid var(--gml,#8E8E8E);margin-left:-1px}' +
    '.g-head.wk .g-months div{border-left-color:transparent}' +
    '.g-grid{position:absolute;inset:0;display:flex;pointer-events:none}.g-grid div{border-left:1px solid var(--surface-subtle);box-sizing:border-box}' +
    '.g-bar{min-width:6px;box-sizing:border-box;position:absolute;top:calc(50% - 10px);height:20px;border-radius:4px;display:flex;align-items:center;overflow:hidden;font-size:11px;font-weight:600;color:#fff;white-space:nowrap}.g-bar .fill{position:absolute;inset:0 auto 0 0;background:rgba(0,0,0,.22)}.g-bar .tx{position:relative;padding:0 8px}.g-bar.phase{top:calc(50% - 7px);height:14px;border-radius:3px;opacity:.75;background-image:repeating-linear-gradient(135deg,rgba(255,255,255,.38) 0 4px,transparent 4px 9px)!important}' +
    '.g-ms{position:absolute;top:calc(50% - 8px);width:16px;height:16px;transform:translateX(-8px) rotate(45deg);border:2px solid var(--surface-page);box-shadow:0 0 0 1px var(--text-secondary);z-index:1}.g-ms-l{position:absolute;top:calc(50% - 9px);font-size:11px;font-weight:600;white-space:nowrap}.g-ms.g-ed{cursor:grab;touch-action:none}.g-ms.g-ed:hover{box-shadow:0 0 0 2px #B9052D}.g-ms.g-drag{cursor:grabbing;box-shadow:0 0 0 2px #B9052D,0 2px 8px rgba(0,0,0,.3)}' +
    '.g-today{position:absolute;top:0;bottom:0;width:2px;background:#B9052D;z-index:1;pointer-events:none}.g-today-l{position:absolute;bottom:3px;transform:translateX(-50%);background:#B9052D;color:#fff;font-size:10px;font-weight:700;padding:1px 6px;border-radius:3px;letter-spacing:.04em;z-index:2}' +
    '.g-head.wk .g-today-l{display:none}.g-wk.now{color:#fff;background:#B9052D;border-radius:3px;border-left-color:transparent}.g-head.wk{min-height:58px}.g-head.wk .g-months{height:30px}.g-head.wk .g-months div{justify-content:flex-start;padding-top:8px}.g-head .g-months b{font-weight:700}' +
    '.g-weeks{position:absolute;left:0;right:0;bottom:0;height:24px;border-top:1px solid var(--border-default)}.g-wk{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;letter-spacing:0;color:var(--text-muted);border-left:1px solid var(--border-default);box-sizing:border-box;overflow:hidden}' +
    '.gantt{--gwl:var(--border-default);--gdl:var(--border-default);--gwe:rgba(0,0,0,.035)}html[data-theme="dark"] .gantt{--gwe:rgba(255,255,255,.035)}' +
    '.g-glc{position:absolute;inset:0;overflow:hidden;pointer-events:none}.g-wkl,.g-dyl{position:absolute;top:0;bottom:0;right:0;pointer-events:none}.g-dyl{-webkit-mask-image:repeating-linear-gradient(to bottom,#000 0,#000 3px,transparent 3px,transparent 6px);mask-image:repeating-linear-gradient(to bottom,#000 0,#000 3px,transparent 3px,transparent 6px);opacity:.8}' +
    '.pl-sw{width:8px;height:8px;border-radius:2px;flex-shrink:0}' +
    '.g-meas .g-lab.ph{width:max-content!important}.g-meas .g-lab.ph .g-nm{white-space:nowrap;flex:none}' +
    '.g-colrs{position:absolute;top:0;bottom:0;right:-4px;width:8px;cursor:col-resize;z-index:5}.g-colrs::after{content:"";position:absolute;top:8px;bottom:8px;left:3px;width:2px;border-radius:1px;background:var(--border-strong);opacity:.6}.g-colrs:hover::after{background:#B9052D;opacity:1}body.pl-colrs,body.pl-colrs *{cursor:col-resize!important;user-select:none!important}' +
    '.pl-tbl input.num.pl-bad,.pl-tbl input.num:invalid{outline:2px solid #B9052D;outline-offset:-2px;background:rgba(185,5,45,.06)}' +
    '.g-tg{border:0;background:transparent;color:var(--text-secondary);cursor:pointer;font-size:16px;width:24px;height:24px;padding:0;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;flex:none}.g-tg:hover{background:var(--surface-muted);color:var(--text-accent)}.g-tg-sp{width:24px;flex:none}.g-lab.wp{padding-left:12px}' +
    '.g-lab.tk{padding-left:50px;min-height:30px;font-size:12px;background:var(--surface-page)}.g-tl.tk{min-height:30px}.g-tkb{display:flex;flex-direction:column;gap:1px;flex:1;min-width:0}.g-tk .g-nm{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.g-tk .pl-dot{align-self:flex-start;margin-top:5px;flex:none}.g-lab small.g-tkd{margin-left:0;font-size:11px}.g-lab small.g-tkd.late{color:var(--text-accent);font-weight:600}' +
    '.g-tk{border:0;background:transparent;padding:0;margin:0;display:flex;align-items:center;gap:6px;flex:1;min-width:0;text-align:left;font:inherit;color:var(--text-primary);cursor:pointer}.g-tk:hover .g-nm{color:var(--text-accent);text-decoration:underline}.g-tk .g-nm.done{text-decoration:line-through;color:var(--text-muted)}' +
    '.g-bar.g-task.g-ed{cursor:grab}.g-bar.g-task .g-h{width:6px}.g-bar.g-task.g-drag{opacity:1;box-shadow:0 2px 8px rgba(0,0,0,.3)}' +
    '.g-bar.g-task{top:calc(50% - 6px);height:12px;border-radius:3px;cursor:pointer;opacity:.85}.g-bar.g-task:hover{opacity:1;box-shadow:0 1px 4px rgba(0,0,0,.25)}.g-bar.g-task.done{opacity:.45}.g-bar.g-task.late{box-shadow:0 0 0 2px #B9052D}.g-bar.g-task.nostart{border-radius:3px 6px 6px 3px}' +
    '.g-bar.g-ed{cursor:grab;touch-action:none}.g-bar.g-drag{cursor:grabbing;box-shadow:0 2px 8px rgba(0,0,0,.25);z-index:2;opacity:.92}' +
    '.g-h{position:absolute;top:0;bottom:0;width:8px;cursor:ew-resize;z-index:1}.g-h.l{left:0}.g-h.r{right:0}.g-h::after{content:"";position:absolute;top:3px;bottom:3px;width:3px;border-radius:2px;background:rgba(255,255,255,.85);opacity:0;transition:opacity .1s}.g-h.l::after{left:2px}.g-h.r::after{right:2px}.g-bar.g-ed:hover .g-h::after,.g-bar.g-drag .g-h::after{opacity:1}' +
    'body.pl-sizing,body.pl-sizing *{cursor:ew-resize!important;user-select:none!important}body.pl-moving,body.pl-moving *{cursor:grabbing!important;user-select:none!important}' +
    '.pl-btip{position:fixed;z-index:90;display:none;pointer-events:none;background:#3F3F3F;color:#fff;font-size:12px;font-weight:600;padding:4px 8px;border-radius:4px;white-space:nowrap}' +
    '.g-lab[draggable="true"]{cursor:grab}.g-grip{color:var(--text-muted);font-size:11px;letter-spacing:-2px;margin-left:-8px;opacity:0;transition:opacity .12s;user-select:none}.g-lab:hover .g-grip{opacity:1}' +
    '.pl-tbl td.pl-grip{cursor:grab;color:var(--text-muted);font-size:12px;letter-spacing:-2px;text-align:center;user-select:none;padding:0 2px!important}.pl-tbl td.pl-grip:hover{color:var(--text-accent)}' +
    /* v */
    '.pl-vwrap{border:1px solid var(--border-default);border-radius:6px;padding:16px;overflow-x:auto}.pl-vwrap svg{display:block;width:100%;min-width:760px;height:auto;font-family:inherit}' +
    '.vnode{cursor:pointer}.vnode rect.box{fill:var(--surface-page);stroke:var(--border-default);stroke-width:1.5}.vnode:hover rect.box{stroke:var(--text-muted)}.vnode.sel rect.box{stroke:#B9052D;stroke-width:2.5}.vnode text{fill:var(--text-primary)}.vnode .sub{fill:var(--text-muted);font-size:11px}.vnode .pc{fill:var(--text-secondary)}' +
    '.pl-num{width:72px;padding:4px 8px;border:1px solid var(--border-default);border-radius:4px;background:var(--surface-page)}' +
    /* guide */
    '.pl-dg{display:grid;grid-template-columns:290px minmax(0,1fr);gap:20px;align-items:start}' +
    '.pl-dgl{display:flex;flex-direction:column;gap:12px;position:sticky;top:0}.pl-dgg{border:1px solid var(--border-default);border-radius:6px;overflow:hidden}.pl-dgg>:last-child{border-bottom:0!important}.pl-new{width:8px;height:8px;border-radius:50%;background:#B9052D;flex-shrink:0}.pl-dgs{padding:10px 14px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--text-secondary);background:var(--surface-subtle);border-bottom:1px solid var(--border-default)}' +
    '.pl-dgl button{display:flex;align-items:center;gap:8px;width:100%;border:0;border-bottom:1px solid var(--surface-subtle);background:var(--surface-page);text-align:left;padding:10px 14px;cursor:pointer;font-size:13px}.pl-dgl button>span:first-child{flex:1;min-width:0}.pl-dgl button:hover{background:var(--surface-subtle)}.pl-dgl button.on{background:rgba(185,5,45,.08);color:var(--text-accent);font-weight:600}' +
    '.pl-chg{position:relative;box-shadow:inset 0 0 0 2px var(--cc)!important;border-radius:6px}.pl-box.pl-chg,.pl-intro.pl-chg{box-shadow:0 0 0 2px var(--cc)!important}.pl-intro.pl-chg{padding:12px 14px}tr.pl-chg{outline:2px solid var(--cc);outline-offset:-2px;box-shadow:none!important}' +
    '.pl-chgav{position:absolute;top:-9px;right:-9px;z-index:3;min-width:20px;height:20px;padding:0 4px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;box-shadow:0 0 0 2px var(--surface-page);box-sizing:border-box}.pl-chgav.inl{position:static;flex-shrink:0;box-shadow:none}' +
    '.pl-it.pl-chg{padding-left:10px;padding-right:10px}.g-lab.pl-chg .pl-chgav.inl{margin-left:4px}' +
    '.pl-live{outline:2px dashed var(--lc)!important;outline-offset:-2px}.pl-box.pl-live,.pl-intro.pl-live{outline-offset:2px}tr.pl-live{outline:2px dashed var(--lc)!important;outline-offset:-2px}' +
    '.pl-liveav{position:absolute;top:-10px;left:-10px;z-index:3;min-width:20px;height:20px;padding:0 4px;border-radius:10px;border:2px dashed;background:var(--surface-page);display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;box-sizing:border-box}.pl-liveav.inl{position:static;flex-shrink:0}' +
    '.pl-livebar{display:flex;align-items:center;gap:10px;padding:8px 12px;border:2px dashed var(--lc);border-radius:6px;font-size:13px;color:var(--text-secondary)}.pl-livebar b{color:var(--text-primary)}' +
    '.pl-chgbar{display:flex;align-items:center;gap:10px 14px;flex-wrap:wrap;padding:10px 14px;border-radius:6px;background:var(--surface-subtle);font-size:13px}.pl-chgbar b{color:var(--text-accent)}.pl-chgbar span{color:var(--text-muted);font-size:12px;flex:1;min-width:180px}' +
    '.pl-dgl button.pl-dgadd{color:var(--text-muted);font-size:12px;font-weight:600}.pl-dgl button.pl-dgadd:hover{color:var(--text-accent)}.pl-dgnone{padding:10px 14px;font-size:12px;color:var(--text-muted);border-bottom:1px solid var(--surface-subtle)}' +
    '.pl-comp{gap:16px}.pl-ttl{font-size:22px;font-weight:600;border:1px solid transparent;border-radius:5px;padding:4px 6px;margin-left:-7px;outline:none;background:transparent;width:100%}.pl-ttl:hover{border-color:var(--border-default)}.pl-ttl:focus{border-color:#B9052D}.pl-ttl.big{font-size:30px;margin-left:-7px}' +
    '.pl-props,.pl-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px 14px}.pl-props label,.pl-form label{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--text-muted);text-transform:uppercase}.pl-props label.wide,.pl-form label.wide{grid-column:1/-1}' +
    '.pl-props input,.pl-props select,.pl-form input,.pl-form select,.pl-form textarea,.pl-area{font-size:13px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--text-primary);padding:7px 10px;border:1px solid var(--border-default);border-radius:5px;background:var(--surface-page);outline:none;width:100%;box-sizing:border-box}' +
    '.pl-props input:focus,.pl-props select:focus,.pl-form input:focus,.pl-form select:focus,.pl-form textarea:focus,.pl-area:focus{border-color:#B9052D}.pl-area{resize:vertical;line-height:1.6}.pl-form textarea{resize:vertical}' +
    '.pl-notes,.pl-body{outline:none;line-height:1.6}.pl-notes{min-height:90px;border:1px solid var(--border-default);border-radius:5px;padding:10px 12px}.pl-notes:focus{border-color:#B9052D}' +
    '.pl-notes:empty::before,.pl-body:empty::before{content:attr(data-ph);color:var(--text-muted)}.pl-body{min-height:340px;font-size:15px;line-height:1.7}.pl-body h2{font-size:20px;margin:18px 0 6px}.pl-body h3{font-size:16px;margin:14px 0 4px}.pl-body a,.pl-notes a{color:#0087A0}html[data-theme="dark"] .pl-body a,html[data-theme="dark"] .pl-notes a{color:#4FC3D6}' +
    '.pl-fmt{display:flex;gap:4px;flex-wrap:wrap;border:1px solid var(--border-default);border-radius:6px;padding:4px;background:var(--surface-subtle);width:max-content;max-width:100%}.pl-fmt button{border:0;background:transparent;border-radius:4px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer}.pl-fmt button:hover{background:var(--surface-muted)}' +
    '.pl-in input:disabled,.pl-in select:disabled,.pl-in textarea:disabled{opacity:1;background:transparent;border-color:transparent;-webkit-text-fill-color:var(--text-primary);appearance:none}' +
    /* modal + pop */
    '.pl-mwrap{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:24px}.pl-mscrim{position:absolute;inset:0;background:rgba(0,0,0,.32)}' +
    '.pl-modal{position:relative;width:min(980px,100%);max-height:88vh;display:flex;flex-direction:column;background:var(--surface-page);color:var(--text-primary);border-radius:8px;box-shadow:0 12px 40px rgba(0,0,0,.25);font-size:14px}' +
    '.pl-mh{display:flex;align-items:center;justify-content:space-between;padding:16px 22px;border-bottom:1px solid var(--border-default)}.pl-mh h3{margin:0;font-size:17px;font-weight:600}' +
    '.pl-mb{padding:16px 22px;overflow:auto;display:flex;flex-direction:column;gap:14px}.pl-mf{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 22px;border-top:1px solid var(--border-default)}' +
    '.pl-pop{position:fixed;z-index:70;width:320px;max-width:calc(100vw - 16px);background:var(--surface-page);color:var(--text-primary);border:1px solid var(--border-default);border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:6px;display:flex;flex-direction:column;gap:2px;font-size:13px}' +
    '.pl-poph{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);padding:8px 10px 4px}' +
    '.pl-pop button{display:flex;align-items:center;gap:10px;width:100%;border:0;background:transparent;border-radius:5px;padding:8px 10px;text-align:left;cursor:pointer}.pl-pop button:hover:not(:disabled){background:var(--surface-subtle)}.pl-pop button:disabled{opacity:.45;cursor:default}.pl-pop button.red b{color:#B9052D}html[data-theme="dark"] .pl-pop button.red b{color:#F2557A}.pl-popsep{height:1px;background:var(--border-default);margin:4px 6px}' +
    '.pl-upl{display:block;margin:8px 0;padding:18px;border:1.5px dashed var(--border-default);border-radius:6px;color:var(--text-muted);font-size:13px;text-align:center}.pl-upl::after{content:"Görsel yükleniyor…"}' +
    '.pl-imgh{position:fixed;z-index:71;display:none;width:16px;height:16px;border-radius:50%;background:#B9052D;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.3);cursor:nwse-resize;touch-action:none}.pl-imgh::after{content:attr(data-pct);position:absolute;left:20px;top:-4px;font-size:11px;font-weight:600;color:#fff;background:#3F3F3F;border-radius:3px;padding:1px 5px;white-space:nowrap}' +
    'body.pl-resizing,body.pl-resizing *{cursor:nwse-resize!important;user-select:none!important}' +
    '.pl-body img::selection{background:transparent}.pl-body img{cursor:pointer}.pl-body img.pl-imgon{outline:2px solid #B9052D;outline-offset:2px}' +
    '.pl-imgbar{position:fixed;z-index:70;display:none;gap:2px;padding:4px;background:var(--surface-page);border:1px solid var(--border-default);border-radius:6px;box-shadow:0 6px 18px rgba(0,0,0,.18)}.pl-imgbar button{border:0;background:transparent;border-radius:4px;padding:5px 10px;font:inherit;font-size:12px;font-weight:600;color:var(--text-primary);cursor:pointer}.pl-imgbar button:hover{background:var(--surface-subtle)}.pl-imgbar button.on{background:#3F3F3F;color:#fff}.pl-imgbar button.red{color:#B9052D}' +
    '.pl-ren{position:fixed;z-index:80;box-sizing:border-box;border:1px solid #B9052D;border-radius:5px;padding:0 10px;font:inherit;font-size:13px;color:var(--text-primary);background:var(--surface-page);outline:none;box-shadow:0 4px 14px rgba(0,0,0,.14)}' +
    '.kb-subnav::-webkit-scrollbar{height:0}[data-kb-sub][draggable="true"]{cursor:grab}' +
    '.pl-plab{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--text-muted);text-transform:uppercase;grid-column:1/-1}' +
    '.pl-owners.tb{min-height:32px;gap:4px;flex-wrap:wrap}.pl-owners.tb .pl-own{font-size:12px;padding:2px 4px 2px 2px}.pl-owners.tb .pl-ownadd{font-size:12px;padding:3px 8px}' +
    '.pl-owners{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:36px;text-transform:none;letter-spacing:0}' +
    '.pl-own{display:inline-flex;align-items:center;gap:6px;padding:3px 4px 3px 4px;border:1px solid var(--border-default);border-radius:999px;font-size:13px;font-weight:500;color:var(--text-primary)}.pl-own>span:not(.pl-av){padding-right:2px}.pl-own .pl-x{width:22px;height:22px;font-size:15px;border-radius:50%}' +
    '.pl-ownadd{border:1px dashed var(--border-default);background:transparent;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:600;color:var(--text-muted);cursor:pointer}.pl-ownadd:hover{border-color:#B9052D;color:var(--text-accent)}' +
    '.pl-chk{width:18px;height:18px;border:1.5px solid var(--border-strong);border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:#fff;flex-shrink:0}.pl-chk.on{background:#B9052D;border-color:#B9052D}' +
    '.pl-drop{border:1.5px dashed var(--border-default);border-radius:6px;padding:14px;text-align:center;font-size:13px;color:var(--text-muted);cursor:pointer}.pl-drop:hover,.pl-drop.over{border-color:#B9052D;background:var(--surface-subtle);color:var(--text-secondary)}' +
    '.pl-files:empty{display:none}.pl-files{display:flex;flex-direction:column;gap:10px}.pl-imgs{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}' +
    '.pl-imgit{position:relative;border:1px solid var(--border-default);border-radius:6px;overflow:hidden;aspect-ratio:4/3;background:var(--surface-subtle)}.pl-imgit img{width:100%;height:100%;object-fit:cover;display:block}.pl-imgit .pl-x{position:absolute;top:4px;right:4px;background:var(--surface-page);box-shadow:0 1px 3px rgba(0,0,0,.2)}' +
    '.pl-ext{width:40px;height:40px;border-radius:5px;background:var(--surface-subtle);border:1px solid var(--border-default);display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:var(--text-secondary);flex-shrink:0}.pl-files .pl-t a{color:inherit;text-decoration:none}.pl-files .pl-t a:hover b{color:var(--text-accent);text-decoration:underline}' +
    '.pl-flab{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--text-muted);text-transform:uppercase;grid-column:1/-1}.pl-flab .pl-notes{font-size:13px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--text-primary);min-height:80px}' +
    '.pl-sum{max-width:80ch;color:var(--text-secondary);line-height:1.6}.pl-sum ul,.pl-sum ol,.pl-notes ul,.pl-notes ol,.pl-body ul,.pl-body ol{margin:4px 0;padding-left:22px}.pl-sum a{color:#0087A0}html[data-theme="dark"] .pl-sum a{color:#4FC3D6}' +
    '.pl-notes[contenteditable="false"],.pl-body[contenteditable="false"]{border-color:transparent;padding-left:0}' +
    '@media (max-width:768px){.pl-in{padding:16px 16px 40px}.pl-dg{grid-template-columns:1fr}.pl-dgl{position:static}.g-lab{width:var(--glw,170px)}.pl-two{grid-template-columns:1fr}.pl-search{width:100%}.pl-mwrap{padding:0;align-items:flex-end}.pl-modal{max-height:92vh;border-radius:12px 12px 0 0}.kb-subnav{flex-wrap:nowrap!important;overflow-x:auto}.kb-subnav>*{flex-shrink:0}}';
  function injectCss() { if (document.getElementById('kbpl-css')) return; var s = document.createElement('style'); s.id = 'kbpl-css'; s.textContent = css; document.head.appendChild(s); }
  if (document.head) injectCss(); else document.addEventListener('DOMContentLoaded', injectCss);

  window.__kbPlan = {
    resetSeen: function () { seen = null; refresh(true); },
    tick: function () { start(); refresh(); },
    getSub: getSub, setSub: setSub, navFor: navFor,
    hasBoard: function (pid) { return hasPage(pid, 'board'); },
    chgTotal: chgTotal, markSeen: markSeen,
    sysOpts: sysOpts, wpOpts: wpOpts, chipsFor: chipsFor,
    who: function (id) { var pp = person(id), c = COLORS[((pp && pp.color) || 0) % COLORS.length], n = pname(id) || 'Ekip üyesi'; return { bg: c[0], fg: c[1], name: n, ini: ini(n) }; },
    me: function () { return st().me || ''; },
    // canlı ortak yazım anahtarı: sıra numarası yerine öğe kimliğiyle (ör. plans/<pid>#components/<id>/notes)
    yKey: function (pid, b) {
      var ks = String(b || '').split('.'), d = plan(pid);
      if (ks.length >= 3 && /^\d+$/.test(ks[1]) && Array.isArray(d[ks[0]])) { var it = d[ks[0]][+ks[1]]; if (!it || it.id == null) return null; return 'plans/' + pid + '#' + ks[0] + '/' + it.id + '/' + ks.slice(2).join('/'); }
      return 'plans/' + pid + '#' + ks.join('/');
    },
    _liveKey: function () { return myLiveKey(); }, _plan: plan, _chg: function (pid, id) { return chgFor(pid, pagesOf(pid).find(function (x) { return x.id === id; })); }
  };
})();
