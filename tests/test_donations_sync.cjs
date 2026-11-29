// סנכרון תרומות לשרת: רק שדות הדוח, בלי כתובת סקריפט, בלי אישור מעצמו.
const assert = require('assert');
const K = require('/tmp/stub/kesherApi.js');

console.log('א. שדות מותרים בלבד, בלי כתובת סקריפט:');
const rows = K.collectDonationsForSync([
  {
    id: 'd1',
    name: 'כהן מאור',
    amount: 50,
    date: '29/11/2026',
    method: 'מזומן',
    purpose: 'מעשר',
    status: '',
    notes: 'בדיקה',
    gsUrl: 'https://script.google.com/macros/s/SECRET/exec',
    cashDestination: 'personal',
    extra: 'nope',
  },
  { name: '', amount: 10 },
  { name: 'בלי סכום' },
]);
assert.strictEqual(rows.length, 1);
assert.deepStrictEqual(Object.keys(rows[0]).sort(), [
  'amount', 'contact', 'date', 'id', 'method', 'notes', 'purpose', 'status',
]);
assert.strictEqual(rows[0].contact, 'כהן מאור');
assert.strictEqual(rows[0].amount, 50);
assert.strictEqual(rows[0].id, 'd1');
const leaked = JSON.stringify(rows);
assert.ok(!leaked.includes('script.google.com') && !leaked.includes('SECRET') && !leaked.includes('personal'),
  'אסור שדלף כתובת הגיליון או שדות זרים');

console.log('✓ המרת תרומות לסנכרון לשרת');
