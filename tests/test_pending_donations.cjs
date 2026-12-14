// הצעת תרומה מהבוט: המרה לגיליון בלי לערבב כתובת סקריפט, ובלי לאשר מעצמה.
const assert = require('assert');
const K = require('/tmp/stub/kesherApi.js');

console.log('א. תאריך ושיטת תשלום לגיליון:');
assert.strictEqual(K.donationDateForSheet('2026-11-29'), '29/11/2026');
assert.strictEqual(K.donationDateForSheet('5/3/2026'), '05/03/2026');
assert.strictEqual(K.donationMethodForSheet('cash'), 'מזומן');
assert.strictEqual(K.donationMethodForSheet('bit'), 'ביט/פייבוקס');
assert.strictEqual(K.donationMethodForSheet('paybox'), 'ביט/פייבוקס');
assert.strictEqual(K.donationMethodForSheet('transfer'), 'העברה בנקאית');
assert.strictEqual(K.donationMethodForSheet('other'), 'אחר');

console.log('ב. רשומת הגיליון מכילה רק את שדות הטופס, בלי כתובת סקריפט:');
const row = K.pendingToSheetDonation({
  id: 'prop-1',
  contact: 'כהן מאור',
  amount: 50,
  currency: 'ILS',
  method: 'cash',
  date: '2026-11-29',
  note: 'בדיקה',
  bot: 'וואטסאפ',
  status: 'pending',
  proposed_at: '2026-11-29T20:00:00.000Z',
  gsUrl: 'https://script.google.com/macros/s/SECRET/exec',
  donations: [{ amount: 999 }],
});
assert.deepStrictEqual(Object.keys(row).sort(), ['amount', 'date', 'method', 'name', 'notes', 'purpose', 'reqId']);
assert.strictEqual(row.name, 'כהן מאור');
assert.strictEqual(row.amount, 50);
assert.strictEqual(row.date, '29/11/2026');
assert.strictEqual(row.method, 'מזומן');
assert.strictEqual(row.reqId, 'prop-1');
assert.ok(row.notes.includes('וואטסאפ'));
assert.ok(row.notes.includes('בדיקה'));
const leaked = JSON.stringify(row);
assert.ok(!leaked.includes('script.google.com') && !leaked.includes('SECRET'), 'אסור שדלף כתובת הגיליון');

console.log('ג. מטבע שאינו שקל מצוין בהערה:');
const usd = K.pendingToSheetDonation({
  id: 'x', contact: 'א', amount: 10, currency: 'USD', method: 'transfer', date: '', note: '', bot: 'תזכורות',
  status: 'pending', proposed_at: '',
});
assert.ok(usd.notes.includes('USD'));

console.log('✓ המרת תרומה ממתינה לגיליון');

console.log('ד. זיהוי כפילויות ללא איחוד עסקאות נפרדות');
const proposal = { id:'p', contact:'חיים מאיר בוקיעט', amount:360, currency:'ILS', date:'2026-11-25', note:'', method:'other' };
const existing = { id:'ned:123', name:'בוקיעט חיים מאיר', amount:360, date:'25/11/2026', method:'קישור ישיר' };
assert.strictEqual(K.matchPendingDonation(proposal,[existing]).possible.length,1);
assert.strictEqual(K.matchPendingDonation(proposal,[existing]).exact,undefined);
assert.strictEqual(K.matchPendingDonation({...proposal,note:'עסקת נדרים 83365845'},[{...existing,id:'ned:tx:83365845'}]).exact.id,'ned:tx:83365845');
assert.strictEqual(K.matchPendingDonation({...proposal,note:'עסקת נדרים 83365845'},[{...existing,id:'ned:tx:83365846'}]).possible.length,0);
assert.strictEqual(K.matchPendingDonation({...proposal,currency:'USD'},[existing]).possible.length,0);
assert.strictEqual(K.matchPendingDonation({...proposal,date:''},[existing]).possible.length,0);
assert.strictEqual(K.matchPendingDonation({...proposal,contact:'זאב מינצברג'},[{...existing,name:'שימי ולס'}],{'זאב מינצברג':'שימי ולס'}).possible.length,1);
