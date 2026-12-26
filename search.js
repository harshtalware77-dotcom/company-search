/* Search is independent of the page so it can also run in Node tests. */
(function (root) {
  function words(value) {
    return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')
      .trim().split(/\s+/).filter(Boolean)
      .map(w => ({pvt: 'private', ltd: 'limited'}[w] || w));
  }
  function core(list) {
    return list.filter(w => w !== 'private' && w !== 'limited');
  }
  // Edit distance with adjacent swaps counted as one edit.
  function distance(a, b) {
    const d = Array.from({length: a.length + 1}, () => []);
    for (let i = 0; i <= a.length; i++) d[i][0] = i;
    for (let j = 0; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i-1][j]+1, d[i][j-1]+1,
        d[i-1][j-1]+(a[i-1] === b[j-1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1])
        d[i][j] = Math.min(d[i][j], d[i-2][j-2]+1);
    }
    return d[a.length][b.length];
  }
  function matchName(name, query) {
    const full = words(name), qfull = words(query);
    const n = core(full), q = core(qfull);
    if (!n.length || !q.length) return null;
    if (full.join(' ') === qfull.join(' ')) return {rank: 1, fuzzy: false};
    if (n.join(' ') === q.join(' ')) return {rank: 2, fuzzy: false};
    if (n.join(' ').startsWith(q.join(' '))) return {rank: 3, fuzzy: false};
    // Each query word must match a distinct name word, in any order.
    const used = new Set();
    let fuzzy = false, cost = 0;
    for (const w of q) {
      let best = -1, bestCost = Infinity;
      n.forEach((v, i) => {
        if (used.has(i)) return;
        const limit = w.length < 4 ? 0 : w.length < 8 ? 1 : 2;
        if (Math.abs(w.length - v.length) > limit) return;
        const d = distance(w, v);
        if (d <= limit && d < bestCost) { best = i; bestCost = d; }
      });
      if (best < 0) {
        // Try joined words or the start of any word after normal matches.
        const joined = q.join('');
        if (joined.length >= 3 && (n.join('').startsWith(joined) ||
            (q.length === 1 && n.some(word => word.startsWith(joined)))))
          return {rank: 6, fuzzy: false};
        return null;
      }
      used.add(best); cost += bestCost; fuzzy ||= bestCost > 0;
    }
    return {rank: fuzzy ? 5 : 4, fuzzy, cost, extra: n.length - q.length};
  }
  function search(rows, query) {
    query = String(query || '').trim().slice(0, 160);
    const number = query.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!number) return [];
    // A single letter browses names. Digits browse company numbers, including
    // the digits immediately after the first letter (for example U632...).
    const letter = /^[a-z]$/.test(number);
    const numberPrefix = /^\d+$/.test(number) || /^[a-z]\d+$/.test(number);
    if (letter || numberPrefix) {
      const hits = [];
      for (const row of rows) {
        if (letter) {
          for (const [field, source] of [['name', 'name'], ['old_name', 'old name']]) {
            if (words(row[field]).join(' ').startsWith(number)) {
              hits.push({row, rank: source === 'name' ? 1 : 2, source, fuzzy: false});
              break;
            }
          }
        } else {
          const id = row.company_number.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (id.startsWith(number) || id.slice(1).startsWith(number))
            hits.push({row, rank: 0, source: 'number', fuzzy: false});
        }
      }
      return hits.sort((a,b) => a.rank-b.rank ||
        (letter ? a.row[a.source === 'name' ? 'name' : 'old_name'].localeCompare(
          b.row[b.source === 'name' ? 'name' : 'old_name'], 'en') : 0) ||
        a.row.company_number.localeCompare(b.row.company_number));
    }
    const hits = [];
    for (const row of rows) {
      if (row.company_number.toLowerCase().replace(/[^a-z0-9]/g, '') === number) {
        hits.push({row, rank: 0, source: 'number', fuzzy: false}); continue;
      }
      let best = null;
      for (const [field, source] of [['name', 'name'], ['old_name', 'old name']]) {
        const m = matchName(row[field], query);
        if (m && (!best || m.rank < best.rank))
          best = {...m, source};
      }
      if (best) hits.push({row, ...best});
    }
    // Prefer the current name within each match tier; number breaks ties.
    return hits.sort((a,b) => a.rank-b.rank ||
      Number(a.source === 'old name')-Number(b.source === 'old name') ||
      (a.cost || 0)-(b.cost || 0) || (a.extra || 0)-(b.extra || 0) ||
      a.row.company_number.localeCompare(b.row.company_number));
  }
  const api = {words, distance, search};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CompanySearch = api;
})(globalThis);
