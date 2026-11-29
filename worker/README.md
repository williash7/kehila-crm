# kehila-crm-api (שלב 2)
Worker + D1 בחשבון Cloudflare הקיים. אין בו גישה לכתובת סקריפט הגיליון, והוא עצמו לא רושם תרומה בדוחות.
- בוט (טוקן עם הרשאות contacts:read, kesher:write, donations:propose): GET /contacts, POST /kesher {id?, contact, kind: message|skip|note, text}, POST /donations/pending
- שם הבוט ביומן / בהצעת התרומה נקבע לפי הטוקן.
- מנהל: PUT /admin/contacts, GET /kesher?contact=, GET /donations/pending, POST /donations/pending/:id/approve|reject
- אישור תרומה נעשה באפליקציה (היא כותבת לגיליון). הבוט יכול רק להציע, לא לאשר.
- הטוקנים נשמרים כגיבוב בלבד (bot_tokens). ראו schema.sql.
- מדריך לבוטים (בלי סודות): [HOW-TO-BOTS.md](HOW-TO-BOTS.md).
- כתובת השרת: `https://kehila-crm-api.chabadbaaliya-afula.workers.dev`
