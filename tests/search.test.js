const assert = require('node:assert/strict');
const {search, distance} = require('../search.js');
const rows = [
  {company_number:'U123', name:'Vasundhra Steel Private Limited', old_name:'River Metals Pvt Ltd'},
  {company_number:'U456', name:'Vasundhra Steel Private Limited', old_name:''},
  {company_number:'U789', name:'Steel Works Limited', old_name:'Vasundhra Steel Private Limited'}
];
assert.equal(distance('steel','stele'), 1);
assert.equal(search(rows,'u-123')[0].source, 'number');
assert.deepEqual(search(rows,'Vasundhra Steel Pvt Ltd').map(h=>h.row.company_number), ['U123','U456','U789']);
assert.equal(search(rows,'River Metals')[0].source, 'old name');
assert.equal(search(rows,'steel vasundhra').length, 3);
assert.equal(search(rows,'Vasundhra Steeel')[0].fuzzy, true);
assert.equal(search(rows,'!!!').length, 0);
assert.deepEqual(search(rows,'s').map(h => h.source), ['name']);
assert.deepEqual(search(rows,'r').map(h => h.source), ['old name']);
assert.deepEqual(search(rows,'u1').map(h => h.row.company_number), ['U123']);
assert.deepEqual(search(rows,'12').map(h => h.row.company_number), ['U123']);
assert.equal(search(rows,'st').some(h => h.fuzzy), false);
console.log('Search tests passed');
