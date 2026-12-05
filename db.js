const Database = require('better-sqlite3');
const db = new Database(process.env.DB_PATH || 'market.db');

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password_hash TEXT,
    ton_balance REAL DEFAULT 0,
    stars_balance REAL DEFAULT 0,
    role TEXT DEFAULT 'user',
    is_banned INTEGER DEFAULT 0,
    is_verified INTEGER DEFAULT 0,
    ref_by INTEGER,
    heir_id INTEGER,
    telegram_id INTEGER,
    bonus_streak INTEGER DEFAULT 0,
    last_bonus_at INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    acquired_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'active',
    boosted_until INTEGER DEFAULT 0,
    search_boost_until INTEGER DEFAULT 0,
    price_locked_until INTEGER DEFAULT 0,
    is_private INTEGER DEFAULT 0,
    is_exclusive INTEGER DEFAULT 0,
    bundle_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS bundles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    buyer_id INTEGER,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'pending',
    fast_delivery INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    start_price REAL,
    reserve_price REAL DEFAULT 0,
    current_bid REAL,
    current_bidder_id INTEGER,
    currency TEXT DEFAULT 'TON',
    end_time INTEGER,
    status TEXT DEFAULT 'active',
    is_urgent INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER,
    bidder_id INTEGER,
    amount REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sales_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    buyer_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    price REAL,
    currency TEXT,
    sale_type TEXT,
    fee REAL DEFAULT 0,
    fee_currency TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS favorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    UNIQUE(user_id, nft_slug)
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
    role TEXT,
    action TEXT,
    details TEXT,
    ip TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    amount REAL,
    amount_net REAL,
    fee REAL DEFAULT 0,
    currency TEXT,
    target TEXT,
    urgent INTEGER DEFAULT 0,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS auction_holds (
    auction_id INTEGER PRIMARY KEY,
    user_id INTEGER,
    amount REAL,
    currency TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS roulette_spins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    cost REAL,
    prize REAL,
    pool TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE,
    paid REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS guarantees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    buyer_id INTEGER,
    seller_id INTEGER,
    price REAL,
    currency TEXT DEFAULT 'TON',
    fee REAL,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS nft_trials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    expires_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS evaluations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    result TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    buyer_id INTEGER,
    rating INTEGER,
    text TEXT,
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
  CREATE TABLE IF NOT EXISTS promocodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    currency TEXT,
    amount REAL,
    max_uses INTEGER DEFAULT 1,
    used INTEGER DEFAULT 0,
    expires_at INTEGER,
    created_by INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS promo_uses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    promo_id INTEGER,
    user_id INTEGER,
    UNIQUE(promo_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS achievements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, code)
  );
  CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    collection_slug TEXT,
    UNIQUE(user_id, collection_slug)
  );

  -- ===== НОВЫЕ ТАБЛИЦЫ =====
  CREATE TABLE IF NOT EXISTS price_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    target_price REAL,
    currency TEXT DEFAULT 'TON',
    notified INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS trade_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_user INTEGER,
    to_user INTEGER,
    give_slugs TEXT,
    want_slugs TEXT,
    status TEXT DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT,
    nft_slugs TEXT,
    is_public INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS seller_follows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    seller_id INTEGER,
    UNIQUE(user_id, seller_id)
  );
  CREATE TABLE IF NOT EXISTS ice_auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER UNIQUE,
    min_step_percent REAL DEFAULT 5,
    anti_snipe_sec INTEGER DEFAULT 60,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS flash_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    discount_percent REAL,
    starts_at INTEGER,
    ends_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS winter_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    prize TEXT,
    prize_value REAL DEFAULT 0,
    currency TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS blind_auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    start_price REAL,
    currency TEXT DEFAULT 'TON',
    end_time INTEGER,
    status TEXT DEFAULT 'active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS blind_bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER,
    bidder_id INTEGER,
    amount REAL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS crafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    input_slugs TEXT,
    output_slug TEXT,
    output_name TEXT,
    output_emoji TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS season_passes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    bought_at INTEGER,
    expires_at INTEGER,
    xp INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    total_xp INTEGER DEFAULT 0,
    UNIQUE(user_id)
  );
  CREATE TABLE IF NOT EXISTS season_quests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    progress INTEGER DEFAULT 0,
    target INTEGER DEFAULT 1,
    claimed INTEGER DEFAULT 0,
    day TEXT,
    UNIQUE(user_id, code, day)
  );
  CREATE TABLE IF NOT EXISTS season_rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    level INTEGER,
    claimed INTEGER DEFAULT 0,
    UNIQUE(user_id, level)
  );
  CREATE TABLE IF NOT EXISTS season_rewards_claimed (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    level INTEGER,
    claimed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, level)
  );
  CREATE TABLE IF NOT EXISTS account_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    price REAL,
    currency TEXT DEFAULT 'TON',
    status TEXT DEFAULT 'active',
    buyer_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS seller_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    week TEXT,
    sales_count INTEGER DEFAULT 0,
    volume REAL DEFAULT 0,
    UNIQUE(seller_id, week)
  );
  CREATE TABLE IF NOT EXISTS ice_showcase (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    user_id INTEGER,
    expires_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS secret_buyers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    buyer_id INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS winter_auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS snow_auctions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auction_id INTEGER UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS frozen_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER UNIQUE,
    expires_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS snow_discounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    listing_id INTEGER,
    discount_percent REAL,
    expires_at INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS winter_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_id INTEGER,
    week TEXT,
    winter_sales INTEGER DEFAULT 0,
    UNIQUE(seller_id, week)
  );
  CREATE TABLE IF NOT EXISTS snow_trades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trade_id INTEGER UNIQUE,
    extra_ton REAL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS weekly_passes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    bought_at INTEGER,
    expires_at INTEGER,
    UNIQUE(user_id)
  );
  CREATE TABLE IF NOT EXISTS pinned_nfts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    nft_slug TEXT,
    nft_name TEXT,
    nft_emoji TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, nft_slug)
  );
  CREATE TABLE IF NOT EXISTS quest_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    progress INTEGER DEFAULT 0,
    target INTEGER DEFAULT 1,
    day TEXT,
    claimed INTEGER DEFAULT 0,
    UNIQUE(user_id, code, day)
  );
  CREATE TABLE IF NOT EXISTS daily_streaks (
    user_id INTEGER PRIMARY KEY,
    days INTEGER DEFAULT 0,
    last_claim INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS referrals_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_id INTEGER,
    referred_id INTEGER UNIQUE,
    reward_paid INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS lootboxes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    tier TEXT,
    prize TEXT,
    prize_value REAL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS auction_watchers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    auction_id INTEGER,
    UNIQUE(user_id, auction_id)
  );
  CREATE TABLE IF NOT EXISTS achievements_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, code)
  );
  CREATE TABLE IF NOT EXISTS quests_v2 (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    code TEXT,
    progress INTEGER DEFAULT 0,
    target INTEGER DEFAULT 1,
    claimed INTEGER DEFAULT 0,
    day TEXT,
    UNIQUE(user_id, code, day)
  );
`);

const migrations = [
  "ALTER TABLE sales_history ADD COLUMN fee REAL DEFAULT 0",
  "ALTER TABLE sales_history ADD COLUMN fee_currency TEXT",
  "ALTER TABLE withdrawals ADD COLUMN fee REAL DEFAULT 0",
  "ALTER TABLE withdrawals ADD COLUMN amount_net REAL",
  "ALTER TABLE withdrawals ADD COLUMN urgent INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN heir_id INTEGER",
  "ALTER TABLE users ADD COLUMN telegram_id INTEGER",
  "ALTER TABLE users ADD COLUMN bonus_streak INTEGER DEFAULT 0",
  "ALTER TABLE users ADD COLUMN last_bonus_at INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN boosted_until INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN search_boost_until INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN price_locked_until INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN is_private INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN is_exclusive INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN bundle_id INTEGER",
  "ALTER TABLE offers ADD COLUMN fast_delivery INTEGER DEFAULT 0",
  "ALTER TABLE auctions ADD COLUMN reserve_price REAL DEFAULT 0",
  "ALTER TABLE auctions ADD COLUMN is_urgent INTEGER DEFAULT 0",
  "ALTER TABLE logs ADD COLUMN ip TEXT",
  "ALTER TABLE users ADD COLUMN bio TEXT",
  "ALTER TABLE users ADD COLUMN avatar_emoji TEXT DEFAULT '❄'",
  "ALTER TABLE users ADD COLUMN cover_style TEXT DEFAULT 'winter'",
  "ALTER TABLE users ADD COLUMN pinned_nft_slug TEXT",
  "ALTER TABLE listings ADD COLUMN ice_auction INTEGER DEFAULT 0",
  "ALTER TABLE listings ADD COLUMN views INTEGER DEFAULT 0",
  "ALTER TABLE auctions ADD COLUMN anti_snipe_sec INTEGER DEFAULT 60",
  "ALTER TABLE season_passes ADD COLUMN total_xp INTEGER DEFAULT 0",
];
for (const m of migrations) { try { db.exec(m); } catch(e){} }

module.exports = db;
