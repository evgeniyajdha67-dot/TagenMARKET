const Database = require('better-sqlite3');
const db = new Database(process.env.DB_PATH || 'void.db');

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password_hash TEXT,
    ton_balance REAL DEFAULT 0,
    stars_balance REAL DEFAULT 0,
    fragments INTEGER DEFAULT 0,
    reputation INTEGER DEFAULT 0,
    role TEXT DEFAULT 'user',
    is_banned INTEGER DEFAULT 0,
    is_verified INTEGER DEFAULT 0,
    avatar_emoji TEXT DEFAULT '◇',
    bio TEXT,
    resonance_streak INTEGER DEFAULT 0,
    last_resonance INTEGER DEFAULT 0,
    ref_by INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS artifacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    slug TEXT,
    name TEXT,
    emoji TEXT,
    rarity TEXT DEFAULT 'common',
    acquired_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    artifact_slug TEXT,
    artifact_name TEXT,
    artifact_emoji TEXT,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'active',
    is_shadow INTEGER DEFAULT 0,
    boosted_until INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS waves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    artifact_slug TEXT,
    artifact_name TEXT,
    artifact_emoji TEXT,
    start_price REAL,
    current_bid REAL,
    current_bidder_id INTEGER,
    currency TEXT DEFAULT 'TON',
    end_time INTEGER,
    status TEXT DEFAULT 'active',
    anti_snipe INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS bids_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wave_id INTEGER,
    bidder_id INTEGER,
    amount REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS wave_holds (
    wave_id INTEGER PRIMARY KEY,
    user_id INTEGER,
    amount REAL,
    currency TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS offers_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    signal_id INTEGER,
    buyer_id INTEGER,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT,
    currency TEXT,
    amount REAL,
    balance_after REAL,
    meta TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS capsules_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    tier TEXT,
    prize TEXT,
    value REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS crafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    input_slug TEXT,
    output_slug TEXT,
    output_name TEXT,
    output_emoji TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS contracts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    progress INTEGER DEFAULT 0,
    target INTEGER DEFAULT 1,
    reward_frag INTEGER DEFAULT 10,
    claimed INTEGER DEFAULT 0,
    day TEXT,
    UNIQUE(user_id, code, day)
  );
  CREATE TABLE IF NOT EXISTS reputation (
    user_id INTEGER PRIMARY KEY,
    points INTEGER DEFAULT 0,
    tier TEXT DEFAULT 'novice'
  );
  CREATE TABLE IF NOT EXISTS implants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    level INTEGER DEFAULT 1,
    expires_at INTEGER,
    UNIQUE(user_id, code)
  );
  CREATE TABLE IF NOT EXISTS daily_resonance (
    user_id INTEGER PRIMARY KEY,
    last_claim INTEGER DEFAULT 0,
    multiplier REAL DEFAULT 1.0
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    text TEXT,
    is_read INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT,
    details TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS promos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    currency TEXT,
    amount REAL,
    max_uses INTEGER DEFAULT 1,
    used INTEGER DEFAULT 0,
    expires_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS promo_uses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    promo_id INTEGER,
    user_id INTEGER,
    UNIQUE(promo_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT,
    artifact_slug TEXT,
    artifact_name TEXT,
    artifact_emoji TEXT,
    amount REAL,
    currency TEXT,
    target TEXT,
    fee REAL DEFAULT 0,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
`);

// Миграции (безопасные)
const migrations = [
  "ALTER TABLE users ADD COLUMN fragments INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN reputation INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN avatar_emoji TEXT DEFAULT '◇'",
  "ALTER TABLE users ADD COLUMN bio TEXT",
  "ALTER TABLE users ADD COLUMN resonance_streak INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN last_resonance INTEGER DEFAULT 0",
];
for (const m of migrations) { try { db.exec(m); } catch(e){} }

module.exports = db;
