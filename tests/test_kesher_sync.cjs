// סנכרון אנשים לשרת: רק שם, טלפון ושפה. שום כסף ושום כתובת גיליון.
const assert = require('assert');
const K = require('/tmp/stub/kesherApi.js');

const fatDonor = {
  name: 'כהן מאור',
  total: 1800,
  donations: [{ amount: 200, method: 'מזומן', purpose: 'קמפיין' }],
  lastDate: '2026-01-01',
  'טלפון': '050-123-4567',
  gsUrl: 'https://script.google.com/macros/s/SECRET/exec',
};
const fatCrm = {
  phone: '050-123-4567',
  circle: 'close',
  notes: 'הבטיח תרומה',
  customFields: { 'טלפון': '050-123-4567', 'שפה': 'ru', 'כתובת': 'הרצל 1' },
  amount: 999,
};

console.log('א. נשלחים רק שלושת השדות המותרים:');
const rows = K.collectContactsForSync({ 'כהן מאור': fatDonor }, { 'כהן מאור': fatCrm }, { 'כהן מאור': 'ru' });
assert.strictEqual(rows.length, 1);
assert.deepStrictEqual(Object.keys(rows[0]).sort(), ['lang', 'name', 'phone']);
assert.strictEqual(rows[0].name, 'כהן מאור');
assert.strictEqual(rows[0].phone, '972501234567');
assert.strictEqual(rows[0].lang, 'ru');
const leaked = JSON.stringify(rows);
assert.ok(!leaked.includes('1800'), 'אסור שידלוף סכום');
assert.ok(!leaked.includes('מזומן') && !leaked.includes('תרומה'), 'אסור שידלוף נתון כספי');
assert.ok(!leaked.includes('script.google.com') && !leaked.includes('SECRET'), 'אסור שדלף כתובת הגיליון');
assert.ok(!leaked.includes('הרצל'), 'אסור שדלף כתובת מגורים');

console.log('ב. אדם שמופיע רק ב-CRM נכנס גם הוא, בלי תרומות:');
const onlyCrm = K.collectContactsForSync({}, { 'לוי דנה': { customFields: { 'טלפון': '052-111-2233' } } }, {});
assert.strictEqual(onlyCrm.length, 1);
assert.strictEqual(onlyCrm[0].name, 'לוי דנה');
assert.strictEqual(onlyCrm[0].phone, '972521112233');
assert.strictEqual(onlyCrm[0].lang, '');

console.log('ג. שם ריק מדולג:');
assert.deepStrictEqual(K.collectContactsForSync({ '': fatDonor, '   ': fatDonor }, {}, {}), []);

console.log('✓ סנכרון אנשי קשר לשרת בלי נתונים כספיים');
