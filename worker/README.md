# kehila-crm-api (שלב 1)
Worker + D1 בחשבון Cloudflare הקיים. אין בו גישה לכסף ולא לכתובת סקריפט הגיליון.
- בוט (טוקן עם הרשאות contacts:read, kesher:write): GET /contacts, POST /kesher {id?, contact, kind: message|skip|note, text}
- שם הבוט ביומן נקבע לפי הטוקן.
- מנהל: PUT /admin/contacts, GET /kesher?contact=
- הטוקנים נשמרים כגיבוב בלבד (bot_tokens). ראו schema.sql.
- שלב עתידי (לא נבנה): donation_proposals + הרשאה donations:propose, אישור רק בטוקן מנהל.
