-- שלב 1: אנשי קשר (עותק לקריאה בלבד לבוטים) + יומן קשר + טוקנים.
CREATE TABLE IF NOT EXISTS contacts (
  key TEXT PRIMARY KEY,          -- שם איש הקשר כפי שבגיליון (המפתח הקיים באפליקציה)
  name TEXT NOT NULL,
  phone TEXT,
  lang TEXT,                     -- he / ru
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kesher_log (
  id TEXT PRIMARY KEY,           -- מזהה שהבוט שולח; אותו מזהה פעמיים = אותה שורה (בלי כפילות)
  contact_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('message','skip','note')),
  text TEXT,
  bot TEXT NOT NULL,             -- נקבע לפי הטוקן, לא לפי מה שהבוט כותב
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS kesher_log_contact ON kesher_log(contact_key, created_at);
CREATE TABLE IF NOT EXISTS bot_tokens (
  id TEXT PRIMARY KEY,
  bot TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,   -- נשמר רק גיבוב; הטוקן עצמו לא נשמר
  scopes TEXT NOT NULL,              -- מופרד בפסיקים
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS donation_proposals (
  id TEXT PRIMARY KEY,
  contact_key TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT,
  method TEXT NOT NULL CHECK (method IN ('cash','bit','paybox','transfer','other')),
  date TEXT,
  note TEXT,
  bot TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected')),
  proposed_at TEXT NOT NULL,
  decided_at TEXT,
  sheet_id TEXT
);
CREATE INDEX IF NOT EXISTS donation_proposals_status ON donation_proposals(status, proposed_at);
-- בוט יכול רק להציע (donations:propose). אישור/דחייה רק בטוקן מנהל. אין כתיבה לגיליון מהשרת.

-- עותק לקריאה בלבד של תרומות, מסונכרן מהאפליקציה. אין כתיבה לגיליון מהשרת.
-- בוטים: donations:read בלבד. אישור/דחייה והצעה נשארים כמו קודם.
CREATE TABLE IF NOT EXISTS donations (
  id TEXT PRIMARY KEY,
  contact_key TEXT NOT NULL,
  amount REAL NOT NULL,
  date TEXT,
  method TEXT,
  purpose TEXT,
  status TEXT,
  notes TEXT,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS donations_contact ON donations(contact_key, date);
