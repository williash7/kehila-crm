# kehila-crm-api (שלב 2)
Worker + D1 בחשבון Cloudflare הקיים. אין בו גישה לכתובת סקריפט הגיליון, והוא עצמו לא רושם תרומה בדוחות. עותק תרומות לקריאה בלבד מסונכרן מהאפליקציה.
- בוט (טוקן עם הרשאות contacts:read, kesher:write, donations:propose, donations:read): GET /contacts, GET /donations, GET /donations?contact=, POST /kesher {id?, contact, kind: message|skip|note, text}, POST /donations/pending
- שם הבוט ביומן / בהצעת התרומה נקבע לפי הטוקן.
- מנהל: PUT /admin/contacts, PUT /admin/donations, GET /kesher?contact=, GET /donations/pending, POST /donations/pending/:id/approve|reject
- אישור תרומה נעשה באפליקציה (היא כותבת לגיליון). הבוט יכול לקרוא ולהציע, לא לאשר ולא לשנות סכומים.
- הטוקנים נשמרים כגיבוב בלבד (bot_tokens). ראו schema.sql.
- מדריך לבוטים (בלי סודות): [HOW-TO-BOTS.md](HOW-TO-BOTS.md).
- כתובת השרת: `https://kehila-crm-api.chabadbaaliya-afula.workers.dev`
