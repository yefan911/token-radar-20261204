// Launch Radar — dashboard behaviour (no network, no framework).
//
// Reads window.RADAR (written by main.ts into ../data.js): the ranked rows,
// the already-trading reference list and the model note. Renders the board,
// its filters and sort, and a detail view for every protocol. Deep links:
//   ?shot=detail&slug=<slug>  opens that protocol's detail on load
//   ?shot=filtered            applies the Lending filter, sorted by growth
// window.__shotReady is set once the first render is done, so a screenshot
// runner knows the page is ready.

(function () {
  'use strict';

  var data = window.RADAR;
  if (!data || !Array.isArray(data.rows)) {
    document.body.insertAdjacentHTML('beforeend', '<p class="empty">No radar data found: run main.ts to write data.js.</p>');
    return;
  }

  var rows = data.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  var $ = function (id) { return document.getElementById(id); };
  var qEl = $('q'), catEl = $('category'), chainEl = $('chain'), sortEl = $('sort');
  var watchEl = $('watchOnly'), countEl = $('count'), rowsEl = $('rows');
  var emptyEl = $('empty'), detailEl = $('detail');

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }

  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return '—';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    var y = (days / 365).toFixed(1);
    return y + 'y';
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // --- stats ---------------------------------------------------------------
  var total = data.total_implied_usd || 0;
  var sortedByValue = rows.slice().sort(function (a, b) { return a.implied_value_usd - b.implied_value_usd; });
  var median = sortedByValue.length ? sortedByValue[Math.floor(sortedByValue.length / 2)].implied_value_usd : 0;
  $('asOf').textContent = data.as_of;
  $('footAsOf').textContent = data.as_of;
  $('statRows').textContent = rows.length;
  $('statWatch').textContent = data.watchlist_count + ' / ' + rows.length;
  $('statTotal').textContent = money(total);
  $('statMedian').textContent = money(median);
  $('modelNote').textContent = data.model_note;

  // --- filter options --------------------------------------------------------
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort();
  chains.sort();
  cats.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c; catEl.appendChild(o);
  });
  chains.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c; chainEl.appendChild(o);
  });

  // --- live (already trading) table ------------------------------------------
  var liveHtml = (data.live || []).map(function (p) {
    return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td></tr>';
  }).join('');
  $('liveRows').innerHTML = liveHtml;

  // --- board -----------------------------------------------------------------
  var maxImplied = rows[0] ? rows[0].implied_value_usd : 1;
  var selected = null;

  function filtered() {
    var q = qEl.value.trim().toLowerCase();
    var cat = catEl.value, chain = chainEl.value, watch = watchEl.checked;
    var list = rows.filter(function (r) {
      if (watch && !r.watchlist) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var sort = sortEl.value;
    list.sort(function (a, b) {
      if (sort === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (sort === 'growth') return (b.change_7d || 0) - (a.change_7d || 0);
      if (sort === 'age') return (b.age_days || 0) - (a.age_days || 0);
      if (sort === 'name') return a.name.localeCompare(b.name);
      return a.rank - b.rank;
    });
    return list;
  }

  function render() {
    var list = filtered();
    countEl.textContent = list.length + ' of ' + rows.length + ' protocols';
    emptyEl.hidden = list.length > 0;
    rowsEl.innerHTML = list.map(function (r) {
      var w = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      var cls = 'num ' + (r.change_7d === null ? '' : (r.change_7d >= 0 ? 'up' : 'down'));
      var sel = selected === r.slug ? ' class="selected"' : '';
      return '<tr data-slug="' + esc(r.slug) + '"' + sel + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' +
        (r.watchlist ? ' <span class="pill">WATCH</span>' : '') +
        '<span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="' + cls + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageLabel(r.age_days) + '</td>' +
        '<td class="num value"><span class="bar"><span style="width:' + w + '%"></span></span>' + money(r.implied_value_usd) + '</td>' +
        '</tr>';
    }).join('');
    window.__shotReady = true;
  }

  rowsEl.addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });

  [qEl, catEl, chainEl, sortEl, watchEl].forEach(function (el) {
    el.addEventListener('input', render);
    el.addEventListener('change', render);
  });

  // --- detail ------------------------------------------------------------------
  function factor(label, mult, note) {
    var cls = mult >= 1 ? 'up' : 'down';
    return '<li><span>' + esc(label) + '</span><span class="' + cls + '">×' + mult.toFixed(2) + '</span><span class="factor-note">' + esc(note) + '</span></li>';
  }

  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    selected = slug;
    $('detailKicker').textContent = 'RANK #' + r.rank + ' · ' + (r.watchlist ? 'ON THE WATCHLIST · ' : '') + 'IMPLIED VALUE ' + money(r.implied_value_usd);
    $('detailName').textContent = r.name;
    $('detailMeta').innerHTML =
      '<div><dt>Category</dt><dd>' + esc(r.category || '—') + '</dd></div>' +
      '<div><dt>Chains</dt><dd>' + esc(r.chains.join(', ')) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day TVL change</dt><dd>' + pct(r.change_7d) + '</dd></div>' +
      '<div><dt>No token recorded for</dt><dd>' + ageLabel(r.age_days) + '</dd></div>' +
      '<div><dt>Snapshot</dt><dd>' + esc(data.as_of) + '</dd></div>';
    $('detailFormula').textContent =
      money(r.tvl_usd) + ' TVL × ' + r.launch_multiple.toFixed(2) + ' launch multiple × ' +
      r.growth_mult.toFixed(2) + ' growth × ' + r.maturity_mult.toFixed(2) + ' maturity × ' +
      r.breadth_mult.toFixed(2) + ' breadth × ' + r.category_tilt.toFixed(2) + ' category tilt = ' + money(r.implied_value_usd);
    $('detailFactors').innerHTML =
      factor('Launch multiple', r.launch_multiple, 'what share of locked value a fresh token prices at, by size band') +
      factor('Growth', r.growth_mult, '7-day TVL change of ' + pct(r.change_7d)) +
      factor('Maturity', r.maturity_mult, ageLabel(r.age_days) + ' listed with no token recorded') +
      factor('Breadth', r.breadth_mult, r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's')) +
      factor('Category tilt', r.category_tilt, r.category || 'no category recorded');
    $('detailSteps').innerHTML = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detailNote').textContent = 'This protocol records no token in the snapshot. That is the record, not proof it has none — and no farm plan here predicts a token will be issued.';
    detailEl.hidden = false;
    render();
  }

  $('detailClose').addEventListener('click', function () {
    detailEl.hidden = true;
    selected = null;
    render();
  });

  // --- deep links for screenshots ----------------------------------------------
  var params = new URLSearchParams(window.location.search);
  if (params.get('shot') === 'filtered') {
    catEl.value = 'Lending';
    sortEl.value = 'growth';
  }
  render();
  var slugParam = params.get('slug');
  if (params.get('shot') === 'detail' && slugParam && bySlug[slugParam]) {
    openDetail(slugParam);
  }
})();
