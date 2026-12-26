/* Page behaviour. Search scoring lives in search.js. */
const $ = id => document.getElementById(id);
const query = $('query'), state = $('state'), status = $('status');
const batch = 20;
let rows = [], limit = batch, ready = false;

// CSV fields may contain commas, quotes or line breaks inside quotes.
function parseCSV(text) {
  const records = [];
  let row = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i+1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && c === ',') { row.push(field); field = ''; }
    else if (!quoted && (c === '\n' || c === '\r')) {
      if (c === '\r' && text[i+1] === '\n') i++;
      row.push(field); records.push(row); row = []; field = '';
    } else field += c;
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (field || row.length) { row.push(field); records.push(row); }
  const header = records.shift();
  const required = ['company_number','name','old_name','state','incorporated','status','paid_up_capital_inr'];
  if (!header || !required.every(k => header.includes(k))) throw new Error('Invalid CSV header');
  return records.filter(r => r.some(Boolean)).map(r =>
    Object.fromEntries(header.map((key,i) => [key, r[i] || ''])));
}
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function highlight(text, q, fuzzy) {
  const fragment = document.createDocumentFragment();
  const terms = new Set(CompanySearch.words(q));
  const parts = text.split(/([a-zA-Z0-9]+)/);
  for (const part of parts) {
    const normalized = CompanySearch.words(part)[0];
    const matches = normalized && (terms.has(part.toLowerCase()) ||
      [...terms].some(t => CompanySearch.words(t)[0] === normalized));
    const close = fuzzy && normalized && [...terms].some(t => {
      if (t.length < 4 || Math.abs(t.length - normalized.length) > 2) return false;
      return CompanySearch.distance(t, normalized) <= (t.length < 8 ? 1 : 2);
    });
    fragment.append(matches || close ? el('mark', part) : document.createTextNode(part));
  }
  return fragment;
}
function card(hit) {
  const r = hit.row, article = el('article', undefined, 'result-row');
  article.setAttribute('role', 'row');
  article.dataset.status = r.status;
  function cell(label, node) {
    const group = el('div', undefined, 'result-cell');
    group.setAttribute('role', 'cell');
    group.dataset.label = label;
    group.append(node);
    article.append(group);
  }
  const identity = el('div');
  const title = el('h3');
  title.append(highlight(r.name, hit.source === 'name' ? query.value : '', hit.fuzzy && hit.source === 'name'));
  const old = el('p', 'Old name: ', 'old-name');
  old.append(hit.source === 'old name' ? highlight(r.old_name, query.value, hit.fuzzy) : r.old_name || 'None recorded');
  identity.append(title, old);
  if (hit.source !== 'directory')
    identity.append(el('p', hit.fuzzy ? 'Close spelling · ' + hit.source : 'Matched ' + hit.source, 'reason'));
  cell('Name', identity);
  cell('Company number', hit.source === 'number' ? el('mark', r.company_number) : el('span', r.company_number));
  const date = new Date(r.incorporated + 'T00:00:00Z');
  const capital = Number(r.paid_up_capital_inr);
  cell('State', el('span', r.state));
  cell('Incorporated', el('span', Number.isNaN(date.getTime()) ? r.incorporated : new Intl.DateTimeFormat('en-IN', {day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(date)));
  cell('Capital', el('span', r.paid_up_capital_inr && Number.isFinite(capital) ? '₹' + capital.toLocaleString('en-IN') : 'Not available'));
  const badge = el('span', r.status, 'badge');
  badge.dataset.status = r.status;
  cell('Status', badge);
  return article;
}
function message(title, description) {
  const box = el('div', undefined, 'message');
  box.append(el('strong', title), el('p', description));
  $('notice').append(box);
  return box;
}
function clearFilters() { state.value = ''; status.value = ''; limit = batch; render(); }
// Examples are checked against the loaded records before being offered.
function setupExamples() {
  const examples = [
    ['Name', 'Chandika Textiles', 'name'],
    ['Typo', 'Chandika Textles', 'name'],
    ['Old name', 'Everline Foods', 'old name'],
    ['Number', 'U63241UP2023PTC100000', 'number']
  ];
  const container = $('searchExamples');
  container.append(el('span', 'Try an example', 'example-label'));
  for (const [label, value, source] of examples) {
    const hit = CompanySearch.search(rows, value).find(h => h.source === source);
    if (!hit) continue;
    const button = el('button', label + ' · ' + value, 'example-chip');
    button.type = 'button';
    button.onclick = () => { query.value = value; limit = batch; render(); query.focus(); };
    container.append(button);
  }
}
function setupStatusTiles() {
  for (const value of ['Active', 'Amalgamated', 'Under Liquidation', 'Strike Off']) {
    const button = el('button', undefined, 'status-tile');
    button.type = 'button';
    button.dataset.status = value;
    button.setAttribute('aria-pressed', 'false');
    button.append(el('span', value), el('strong', rows.filter(r => r.status === value).length.toLocaleString('en-IN')));
    button.onclick = () => {
      status.value = status.value === value ? '' : value;
      limit = batch; render();
    };
    $('statusTiles').append(button);
  }
}
function updateURL() {
  const url = new URL(location.href);
  for (const [key, value] of [['q', query.value.trim()], ['state', state.value], ['status', status.value]]) {
    if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
  }
  history.replaceState(null, '', url);
}
function counts(select, field, hits, label) {
  const selected = select.value;
  const values = [...new Set(rows.map(r => r[field]))].sort();
  select.replaceChildren(new Option(label + ' (' + hits.length + ')', ''));
  for (const value of values) {
    const count = hits.filter(h => h.row[field] === value).length;
    select.add(new Option(value + ' (' + count + ')', value));
  }
  select.value = selected;
}
function render() {
  if (!ready) return;
  updateURL();
  for (const tile of $('statusTiles').children)
    tile.setAttribute('aria-pressed', String(tile.dataset.status === status.value));
  $('clearQuery').hidden = !query.value;
  $('cards').replaceChildren(); $('notice').replaceChildren();
  $('more').hidden = true;
  const q = query.value.trim();
  const hits = q ? CompanySearch.search(rows, q) : rows.map(row => ({row, source:'directory'}));
  $('mascotTrack').classList.toggle('is-stumped', Boolean(q && !hits.length));
  // Counts reflect the query and the other filter.
  counts(state, 'state', hits.filter(h => !status.value || h.row.status === status.value), 'All states');
  counts(status, 'status', hits.filter(h => !state.value || h.row.state === state.value), 'All statuses');
  const visible = hits.filter(h => (!state.value || h.row.state === state.value) && (!status.value || h.row.status === status.value));
  $('summary').textContent = visible.length + ' compan' + (visible.length === 1 ? 'y' : 'ies') + (q ? ' found' : ' in directory');
  if (q && !q.replace(/[^a-z0-9]/gi, '')) {
    message('Enter a letter or digit', 'Use a company name or number to search.');
  } else if (q && !hits.length) {
    const box = message('No matches found', 'Check the spelling or try a shorter name or company number.');
    // Suggest names sharing the closest spelling, without treating them as matches.
    const term = CompanySearch.words(q).join(' ');
    const suggestions = [...new Set(rows.map(r => r.name))].map(name => ({
      name, d: term ? CompanySearch.distance(term, CompanySearch.words(name).join(' ')) : Infinity
    })).sort((a,b) => a.d-b.d).slice(0, 3);
    const choices = el('div', undefined, 'examples');
    for (const s of suggestions) {
      const button = el('button', s.name);
      button.onclick = () => { query.value = s.name; limit = batch; render(); };
      choices.append(button);
    }
    box.append(choices);
  }
  if (hits.length > visible.length) {
    const box = message((hits.length-visible.length) + ' matches hidden by filters', 'Clear filters to see all matches.');
    const button = el('button', 'Clear filters'); button.onclick = clearFilters; box.append(button);
  }
  // Browse the directory below the guidance when the query is empty.
  if (visible.length) {
    const header = el('div', undefined, 'result-header');
    header.setAttribute('role', 'row');
    for (const label of ['Name', 'Company number', 'State', 'Incorporated', 'Capital', 'Status']) {
      const heading = el('div', label);
      heading.setAttribute('role', 'columnheader');
      header.append(heading);
    }
    $('cards').append(header);
  }
  for (const hit of visible.slice(0, limit)) {
    const node = card(hit);
    $('cards').append(node);
  }
  $('more').hidden = visible.length <= limit;
}
query.addEventListener('input', () => { limit = batch; render(); });
// Pause the mascot in place after typing stops.
let mascotTimer;
query.addEventListener('input', () => {
  const track = $('mascotTrack');
  clearTimeout(mascotTimer);
  track.classList.toggle('is-moving', Boolean(query.value.trim()));
  mascotTimer = setTimeout(() => track.classList.remove('is-moving'), 700);
});
$('clearQuery').onclick = () => { query.value = ''; limit = batch; render(); query.focus(); };
state.onchange = status.onchange = () => { limit = batch; render(); };
$('clearFilters').onclick = clearFilters;
$('more').onclick = () => { limit += batch; render(); };
async function load() {
  try {
    const response = await fetch('companies.csv');
    if (!response.ok) throw new Error('CSV request failed');
    rows = parseCSV(await response.text());
    const params = new URL(location.href).searchParams;
    query.value = (params.get('q') || '').slice(0, 160);
    // Add options before restoring selections.
    counts(state, 'state', rows.map(row => ({row})), 'All states');
    counts(status, 'status', rows.map(row => ({row})), 'All statuses');
    state.value = params.get('state') || '';
    status.value = params.get('status') || '';
    setupExamples();
    setupStatusTiles();
    ready = true; render();
  } catch (error) {
    $('summary').textContent = 'Unable to load company records.';
    const box = message('Records unavailable', 'Check your connection and try again.');
    const retry = el('button', 'Retry'); retry.onclick = () => location.reload(); box.append(retry);
  }
}
load();
