const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const db = require('./db');

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const SUPER = 'tagen';
const SALT = 12;
const TON_TO_STARS = 10;
const STARS_TO_TON = 20;
const EXCHANGE_FEE = 2;
const SELL_FEE = 8;
const CAPSULE_PRICES = { common: 10, rare: 25, epic: 60, mythic: 150 };
const RESONANCE_BASE = 1;
const FRAG_PER_ACTION = 5;

const authLimiter = rateLimit({ windowMs: 15*60*1000, max: 50 });

function num(v, min=0, max=1e9){ const n=Number(v); return Number.isFinite(n)&&n>=min&&n<=max?n:null; }
function validUser(u){ return typeof u==='string' && /^[a-zA-Z0-9_]{3,20}$/.test(u); }
function getUser(id){ return db.prepare('SELECT * FROM users WHERE id = ?').get(id); }
function isAdmin(id){ const u=getUser(id); return u && (u.role==='super'||u.role==='moder') && !u.is_banned; }
function isSuper(id){ const u=getUser(id); return u && u.role==='super' && !u.is_banned; }
function notify(uid, title, text){ try{ db.prepare('INSERT INTO notifications (user_id,title,text) VALUES (?,?,?)').run(uid,title,text); }catch(e){} }
function addTx(uid, type, cur, amt){ try{ const u=getUser(uid); const after = cur==='TON'?u.ton_balance:u.stars_balance; db.prepare('INSERT INTO transactions (user_id,type,currency,amount,balance_after) VALUES (?,?,?,?,?)').run(uid,type,cur,amt,after); }catch(e){} }
function addFrag(uid, amt){ try{ db.prepare('UPDATE users SET fragments = fragments + ? WHERE id = ?').run(amt, uid); }catch(e){} }
function owner(){ return db.prepare('SELECT id FROM users WHERE username = ?').get(SUPER); }
function payOwner(amt, cur){ if(!amt||amt<=0) return; const o=owner(); if(!o) return; const bf=cur==='TON'?'ton_balance':'stars_balance'; db.prepare(`UPDATE users SET ${bf}=${bf}+? WHERE id=?`).run(+amt.toFixed(6), o.id); }

function contractProgress(uid, code){
  try{
    const day = new Date().toISOString().slice(0,10);
    const ex = db.prepare('SELECT * FROM contracts WHERE user_id=? AND code=? AND day=?').get(uid, code, day);
    if(ex) db.prepare('UPDATE contracts SET progress = progress + 1 WHERE id = ?').run(ex.id);
    else db.prepare('INSERT INTO contracts (user_id, code, progress, day) VALUES (?,?,?,?)').run(uid, code, 1, day);
  }catch(e){}
}

// ===== АВТОРИЗАЦИЯ =====
app.post('/api/register', authLimiter, async (req, res) => {
  try {
    const { username, password, ref } = req.body;
    if(!validUser(username)) return res.status(400).json({error:'Ник 3-20 a-z0-9_'});
    if(!password || password.length<6) return res.status(400).json({error:'Пароль 6+'});
    if(db.prepare('SELECT id FROM users WHERE username = ?').get(username)) return res.status(400).json({error:'Занят'});
    const hash = await bcrypt.hash(password, SALT);
    const role = username === SUPER ? 'super' : 'user';
    const info = db.prepare('INSERT INTO users (username, password_hash, role, ref_by) VALUES (?,?,?,?)').run(username, hash, role, ref||null);
    res.json({ id: info.lastInsertRowid, username, ton_balance: 0, stars_balance: 0, fragments: 0, role });
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

app.post('/api/login', authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if(!u || !u.password_hash) return res.status(401).json({error:'Неверный'});
    if(!(await bcrypt.compare(password, u.password_hash))) return res.status(401).json({error:'Неверный'});
    if(u.is_banned) return res.status(403).json({error:'Забанен'});
    res.json({ id: u.id, username: u.username, ton_balance: u.ton_balance, stars_balance: u.stars_balance, fragments: u.fragments, role: u.role });
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

app.get('/api/user/:id', (req, res) => {
  const u = getUser(req.params.id);
  if(!u) return res.status(404).json({error:'Нет'});
  res.json({ id:u.id, username:u.username, ton_balance:u.ton_balance, stars_balance:u.stars_balance, fragments:u.fragments, reputation:u.reputation, role:u.role, avatar_emoji:u.avatar_emoji, bio:u.bio, resonance_streak:u.resonance_streak });
});

// ===== ПРОФИЛЬ =====
app.get('/api/profile/:id', (req, res) => {
  const u = getUser(req.params.id);
  if(!u) return res.status(404).json({error:'Нет'});
  const arts = db.prepare('SELECT COUNT(*) as c FROM artifacts WHERE user_id = ?').get(u.id).c;
  const signals = db.prepare("SELECT COUNT(*) as c FROM signals WHERE seller_id = ? AND status = 'active'").get(u.id).c;
  const rep = db.prepare('SELECT points, tier FROM reputation WHERE user_id = ?').get(u.id) || {points:0, tier:'novice'};
  res.json({ ...u, artifacts: arts, signals, reputation_points: rep.points, reputation_tier: rep.tier });
});

app.post('/api/profile/update', (req, res) => {
  const { userId, avatar_emoji, bio } = req.body;
  if(!getUser(userId)) return res.status(404).json({error:'Нет'});
  db.prepare('UPDATE users SET avatar_emoji=COALESCE(?,avatar_emoji), bio=COALESCE(?,bio) WHERE id=?').run(avatar_emoji||null, bio||null, userId);
  res.json({success:true});
});

// ===== ИНВЕНТАРЬ (артефакты) =====
app.get('/api/inventory/:uid', (req, res) => res.json(db.prepare('SELECT * FROM artifacts WHERE user_id = ?').all(req.params.uid)));

// ===== СИГНАЛЫ (лоты) =====
app.get('/api/signals', (req, res) => {
  res.json(db.prepare(`SELECT s.*, u.username as seller_name, u.is_verified as seller_verified FROM signals s JOIN users u ON s.seller_id = u.id WHERE s.status = 'active' ORDER BY s.boosted_until DESC, s.id DESC`).all());
});

app.post('/api/signals', (req, res) => {
  try {
    const { userId, slug, name, emoji, currency } = req.body;
    const price = num(req.body.price, 0.000001, 1e9);
    if(!price) return res.status(400).json({error:'Цена'});
    const item = db.prepare('SELECT * FROM artifacts WHERE user_id=? AND slug=?').get(userId, slug);
    if(!item) return res.status(400).json({error:'Нет артефакта'});
    db.prepare('INSERT INTO signals (seller_id, artifact_slug, artifact_name, artifact_emoji, price, currency) VALUES (?,?,?,?,?,?)').run(userId, slug, name, emoji, price, currency||'TON');
    db.prepare('DELETE FROM artifacts WHERE id = ?').run(item.id);
    contractProgress(userId, 'signal');
    addFrag(userId, FRAG_PER_ACTION);
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

app.delete('/api/signals/:id', (req, res) => {
  const { userId } = req.query;
  const s = db.prepare("SELECT * FROM signals WHERE id=? AND status='active'").get(req.params.id);
  if(!s) return res.status(404).json({error:'Нет'});
  if(s.seller_id !== Number(userId) && !isAdmin(userId)) return res.status(403).json({error:'Нет доступа'});
  const u = getUser(userId);
  if(s.seller_id === Number(userId) && (!u || u.ton_balance < 0.5)) return res.status(400).json({error:'Нужно 0.5 TON'});
  db.transaction(()=>{
    if(s.seller_id === Number(userId)){ db.prepare('UPDATE users SET ton_balance = ton_balance - 0.5 WHERE id = ?').run(userId); payOwner(0.5, 'TON'); }
    db.prepare("UPDATE signals SET status='cancelled' WHERE id=?").run(s.id);
    db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(s.seller_id, s.artifact_slug, s.artifact_name, s.artifact_emoji);
  })();
  res.json({success:true});
});

app.post('/api/signals/:id/buy', (req, res) => {
  try {
    const { buyerId } = req.body;
    const s = db.prepare("SELECT * FROM signals WHERE id=? AND status='active'").get(req.params.id);
    if(!s) return res.status(404).json({error:'Нет'});
    if(s.seller_id === Number(buyerId)) return res.status(400).json({error:'Свой'});
    const buyer = getUser(buyerId);
    const bf = s.currency==='TON'?'ton_balance':'stars_balance';
    if(!buyer || buyer[bf] < s.price) return res.status(400).json({error:'Мало'});
    const fee = +(s.price * SELL_FEE / 100).toFixed(6);
    const sellerGets = +(s.price - fee).toFixed(6);
    db.transaction(()=>{
      db.prepare(`UPDATE users SET ${bf} = ${bf} - ? WHERE id = ?`).run(s.price, buyerId);
      db.prepare(`UPDATE users SET ${bf} = ${bf} + ? WHERE id = ?`).run(sellerGets, s.seller_id);
      payOwner(fee, s.currency);
      db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(buyerId, s.artifact_slug, s.artifact_name, s.artifact_emoji);
      db.prepare("UPDATE signals SET status='sold' WHERE id=?").run(s.id);
      addTx(buyerId, 'buy', s.currency, -s.price);
    })();
    contractProgress(buyerId, 'buy');
    addFrag(buyerId, FRAG_PER_ACTION);
    notify(s.seller_id, '💰 Продан сигнал', s.artifact_name);
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== ВОЛНЫ (аукционы) =====
function settleWaves(){
  const now = Date.now();
  const expired = db.prepare("SELECT * FROM waves WHERE end_time < ? AND status = 'active'").all(now);
  for(const w of expired){
    const hold = db.prepare('SELECT * FROM wave_holds WHERE wave_id = ?').get(w.id);
    if(w.current_bidder_id && hold){
      const bf = hold.currency==='TON'?'ton_balance':'stars_balance';
      db.transaction(()=>{
        db.prepare(`UPDATE users SET ${bf} = ${bf} - ? WHERE id = ?`).run(hold.amount, w.current_bidder_id);
        db.prepare(`UPDATE users SET ${bf} = ${bf} + ? WHERE id = ?`).run(hold.amount, w.seller_id);
        db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(w.current_bidder_id, w.artifact_slug, w.artifact_name, w.artifact_emoji);
        db.prepare("UPDATE waves SET status='sold' WHERE id=?").run(w.id);
        db.prepare('DELETE FROM wave_holds WHERE wave_id = ?').run(w.id);
      })();
      notify(w.seller_id, '🌊 Волна закрыта', w.artifact_name);
    } else {
      db.prepare("UPDATE waves SET status='ended' WHERE id=?").run(w.id);
      db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(w.seller_id, w.artifact_slug, w.artifact_name, w.artifact_emoji);
    }
  }
}
setInterval(settleWaves, 30000);

app.get('/api/waves', (req, res) => {
  res.json(db.prepare(`SELECT w.*, u.username as seller_name, (SELECT COUNT(*) FROM bids_v2 WHERE wave_id = w.id) as bids_count FROM waves w JOIN users u ON w.seller_id = u.id WHERE w.status='active' ORDER BY w.end_time ASC`).all());
});

app.post('/api/waves', (req, res) => {
  try {
    const { userId, slug, name, emoji, currency } = req.body;
    const start = num(req.body.start_price, 0.000001, 1e9);
    const hours = num(req.body.hours, 0.01, 720);
    if(!start||!hours) return res.status(400).json({error:'Параметры'});
    const item = db.prepare('SELECT * FROM artifacts WHERE user_id=? AND slug=?').get(userId, slug);
    if(!item) return res.status(400).json({error:'Нет'});
    const endTime = Date.now() + hours*3600000;
    db.transaction(()=>{
      db.prepare('INSERT INTO waves (seller_id, artifact_slug, artifact_name, artifact_emoji, start_price, current_bid, end_time, currency) VALUES (?,?,?,?,?,?,?,?)').run(userId, slug, name, emoji, start, start, endTime, currency||'TON');
      db.prepare('DELETE FROM artifacts WHERE id = ?').run(item.id);
    })();
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

app.post('/api/waves/:id/bid', (req, res) => {
  try {
    const { bidderId } = req.body;
    const amount = num(req.body.amount, 0.000001, 1e9);
    if(!amount) return res.status(400).json({error:'Сумма'});
    const w = db.prepare("SELECT * FROM waves WHERE id=? AND status='active'").get(req.params.id);
    if(!w) return res.status(404).json({error:'Нет'});
    if(Date.now() > w.end_time) return res.status(400).json({error:'Завершена'});
    if(w.seller_id === Number(bidderId)) return res.status(400).json({error:'Свой'});
    const minStep = w.current_bid * 1.05;
    if(amount < minStep) return res.status(400).json({error:`Мин ${minStep.toFixed(2)}`});
    const bidder = getUser(bidderId);
    const bf = w.currency==='TON'?'ton_balance':'stars_balance';
    if(!bidder || bidder[bf] < amount) return res.status(400).json({error:'Мало'});
    db.transaction(()=>{
      const oldHold = db.prepare('SELECT * FROM wave_holds WHERE wave_id = ?').get(w.id);
      if(oldHold){
        const oldBf = oldHold.currency==='TON'?'ton_balance':'stars_balance';
        db.prepare(`UPDATE users SET ${oldBf} = ${oldBf} + ? WHERE id = ?`).run(oldHold.amount, oldHold.user_id);
        db.prepare('DELETE FROM wave_holds WHERE wave_id = ?').run(w.id);
      }
      db.prepare(`UPDATE users SET ${bf} = ${bf} - ? WHERE id = ?`).run(amount, bidderId);
      db.prepare('INSERT INTO wave_holds (wave_id, user_id, amount, currency) VALUES (?,?,?,?)').run(w.id, bidderId, amount, w.currency);
      db.prepare('UPDATE waves SET current_bid=?, current_bidder_id=? WHERE id=?').run(amount, bidderId, w.id);
      db.prepare('INSERT INTO bids_v2 (wave_id, bidder_id, amount) VALUES (?,?,?)').run(w.id, bidderId, amount);
      if(w.end_time - Date.now() < 60000) db.prepare('UPDATE waves SET end_time = end_time + 60000 WHERE id = ?').run(w.id);
    })();
    contractProgress(bidderId, 'wave');
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== СИНТЕЗ =====
app.post('/api/synth', (req, res) => {
  try {
    const { userId, slug } = req.body;
    const items = db.prepare('SELECT * FROM artifacts WHERE user_id=? AND slug=? LIMIT 3').all(userId, slug);
    if(items.length < 3) return res.status(400).json({error:'Нужно 3'});
    const u = getUser(userId);
    if(!u || u.ton_balance < 2) return res.status(400).json({error:'Нужно 2 TON'});
    const roll = Math.random()*100;
    let out;
    if(roll < 50){ const p=['snowglobe','snowmittens','silverbell']; out=p[Math.floor(Math.random()*p.length)]; }
    else if(roll < 85){ const p=['winterowl','aurorabear','frostcrystal']; out=p[Math.floor(Math.random()*p.length)]; }
    else { const p=['frostcrown','goldenstar']; out=p[Math.floor(Math.random()*p.length)]; }
    db.transaction(()=>{
      for(const it of items) db.prepare('DELETE FROM artifacts WHERE id = ?').run(it.id);
      db.prepare('UPDATE users SET ton_balance = ton_balance - 2 WHERE id = ?').run(userId);
      payOwner(2, 'TON');
      db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(userId, out, out, '◇');
      db.prepare('INSERT INTO crafts (user_id, input_slug, output_slug, output_name, output_emoji) VALUES (?,?,?,?,?)').run(userId, slug, out, out, '◇');
      addTx(userId, 'synth', 'TON', -2);
    })();
    contractProgress(userId, 'synth');
    addFrag(userId, 10);
    res.json({success:true, result: out});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== КАПСУЛЫ =====
app.post('/api/capsule/open', (req, res) => {
  try {
    const { userId, tier } = req.body;
    const cost = CAPSULE_PRICES[tier];
    if(!cost) return res.status(400).json({error:'Тир'});
    const u = getUser(userId);
    if(!u || u.ton_balance < cost) return res.status(400).json({error:`Нужно ${cost} TON`});
    let prize, value, type;
    const roll = Math.random()*100;
    if(tier==='common'){
      if(roll<60){ prize='10 ⭐'; value=10; type='STARS'; }
      else if(roll<90){ prize='2 TON'; value=2; type='TON'; }
      else { prize='5 TON'; value=5; type='TON'; }
    } else if(tier==='rare'){
      if(roll<50){ prize='25 ⭐'; value=25; type='STARS'; }
      else if(roll<85){ prize='5 TON'; value=5; type='TON'; }
      else { prize='snowglobe'; value=0; type='ARTIFACT'; }
    } else if(tier==='epic'){
      if(roll<40){ prize='10 TON'; value=10; type='TON'; }
      else if(roll<75){ prize='60 ⭐'; value=60; type='STARS'; }
      else { prize='frostcrown'; value=0; type='ARTIFACT'; }
    } else {
      if(roll<30){ prize='25 TON'; value=25; type='TON'; }
      else if(roll<60){ prize='150 ⭐'; value=150; type='STARS'; }
      else if(roll<85){ prize='goldenstar'; value=0; type='ARTIFACT'; }
      else { prize='aurorabear'; value=0; type='ARTIFACT'; }
    }
    db.transaction(()=>{
      db.prepare('UPDATE users SET ton_balance = ton_balance - ? WHERE id = ?').run(cost, userId);
      if(type==='TON') db.prepare('UPDATE users SET ton_balance = ton_balance + ? WHERE id = ?').run(value, userId);
      if(type==='STARS') db.prepare('UPDATE users SET stars_balance = stars_balance + ? WHERE id = ?').run(value, userId);
      if(type==='ARTIFACT') db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(userId, prize, prize, '◇');
      db.prepare('INSERT INTO capsules_log (user_id, tier, prize, value) VALUES (?,?,?,?)').run(userId, tier, prize, value);
      addTx(userId, 'capsule', 'TON', -cost);
    })();
    contractProgress(userId, 'capsule');
    addFrag(userId, 3);
    res.json({success:true, prize, tier});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== РЕЗОНАНС (ежедневный бонус) =====
app.post('/api/resonance/claim', (req, res) => {
  try {
    const { userId } = req.body;
    const u = getUser(userId);
    if(!u) return res.status(404).json({error:'Нет'});
    const now = Date.now();
    const last = u.last_resonance || 0;
    const hours = (now-last)/3600000;
    if(hours < 20) return res.status(400).json({error:`Ждать ${Math.ceil(20-hours)}ч`});
    const streak = hours < 48 ? (u.resonance_streak||0)+1 : 1;
    const mult = Math.min(3, 1 + streak*0.1);
    const reward = +(RESONANCE_BASE * mult).toFixed(2);
    db.transaction(()=>{
      db.prepare('UPDATE users SET ton_balance = ton_balance + ?, resonance_streak = ?, last_resonance = ? WHERE id = ?').run(reward, streak, now, userId);
      addTx(userId, 'resonance', 'TON', reward);
    })();
    res.json({success:true, streak, reward, multiplier: mult});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== КОНТРАКТЫ =====
app.get('/api/contracts/:uid', (req, res) => {
  const day = new Date().toISOString().slice(0,10);
  res.json(db.prepare('SELECT * FROM contracts WHERE user_id = ? AND day = ?').all(req.params.uid, day));
});

app.post('/api/contracts/claim', (req, res) => {
  try {
    const { userId, code } = req.body;
    const day = new Date().toISOString().slice(0,10);
    const c = db.prepare('SELECT * FROM contracts WHERE user_id=? AND code=? AND day=?').get(userId, code, day);
    if(!c || c.claimed) return res.status(400).json({error:'Нет'});
    if(c.progress < c.target) return res.status(400).json({error:'Не выполнено'});
    db.prepare('UPDATE contracts SET claimed = 1 WHERE id = ?').run(c.id);
    addFrag(userId, c.reward_frag);
    res.json({success:true, fragments: c.reward_frag});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== ФРАГМЕНТЫ =====
app.get('/api/fragments/:uid', (req, res) => {
  const u = getUser(req.params.uid);
  if(!u) return res.status(404).json({error:'Нет'});
  res.json({ fragments: u.fragments || 0 });
});

app.post('/api/fragments/exchange', (req, res) => {
  try {
    const { userId, amount } = req.body;
    const amt = num(amount, 1, 10000);
    if(!amt) return res.status(400).json({error:'Кол-во'});
    const u = getUser(userId);
    if(!u || (u.fragments||0) < amt) return res.status(400).json({error:'Мало фрагментов'});
    const ton = +(amt * 0.01).toFixed(4);
    db.transaction(()=>{
      db.prepare('UPDATE users SET fragments = fragments - ?, ton_balance = ton_balance + ? WHERE id = ?').run(amt, ton, userId);
      addTx(userId, 'frag_exchange', 'TON', ton);
    })();
    res.json({success:true, ton});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== ОБМЕН ВАЛЮТ =====
app.post('/api/exchange', (req, res) => {
  try {
    const { userId, from } = req.body;
    const amount = num(req.body.amount, 0.000001, 1e9);
    if(!amount) return res.status(400).json({error:'Сумма'});
    const u = getUser(userId);
    if(!u) return res.status(400).json({error:'Нет'});
    if(from === 'TON'){
      if(u.ton_balance < amount) return res.status(400).json({error:'Мало TON'});
      const gross = amount * TON_TO_STARS;
      const fee = gross * EXCHANGE_FEE / 100;
      const net = Math.floor(gross - fee);
      db.transaction(()=>{
        db.prepare('UPDATE users SET ton_balance = ton_balance - ?, stars_balance = stars_balance + ? WHERE id = ?').run(amount, net, userId);
        payOwner(fee, 'STARS');
        addTx(userId, 'ex_TON', 'TON', -amount);
        addTx(userId, 'ex_STARS', 'STARS', net);
      })();
    } else {
      if(u.stars_balance < amount) return res.status(400).json({error:'Мало Stars'});
      const gross = amount / STARS_TO_TON;
      const fee = gross * EXCHANGE_FEE / 100;
      const net = gross - fee;
      db.transaction(()=>{
        db.prepare('UPDATE users SET stars_balance = stars_balance - ?, ton_balance = ton_balance + ? WHERE id = ?').run(amount, net, userId);
        payOwner(fee, 'TON');
        addTx(userId, 'ex_STARS', 'STARS', -amount);
        addTx(userId, 'ex_TON', 'TON', net);
      })();
    }
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== ЗАЯВКИ НА ВЫВОД =====
app.post('/api/withdraw', (req, res) => {
  try {
    const { userId, currency, target } = req.body;
    const net = num(req.body.amount, 1, 1e9);
    if(!net) return res.status(400).json({error:'Сумма'});
    const u = getUser(userId);
    if(!u) return res.status(400).json({error:'Нет'});
    const bf = currency==='TON'?'ton_balance':'stars_balance';
    const fee = net * 0.1;
    const total = net + fee;
    if(u[bf] < total) return res.status(400).json({error:'Мало'});
    db.transaction(()=>{
      db.prepare(`UPDATE users SET ${bf} = ${bf} - ? WHERE id = ?`).run(total, userId);
      payOwner(fee, currency);
      db.prepare('INSERT INTO withdrawals (user_id, type, amount, currency, target, fee) VALUES (?,?,?,?,?,?)').run(userId, 'FUNDS', net, currency, target, fee);
    })();
    res.json({success:true});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== УВЕДОМЛЕНИЯ =====
app.get('/api/notifications/:uid', (req, res) => res.json(db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.params.uid)));
app.post('/api/notifications/read', (req, res) => { db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.body.userId); res.json({success:true}); });

// ===== АДМИН =====
app.get('/api/admin/stats', (req, res) => {
  if(!isAdmin(req.query.adminId)) return res.status(403).json({error:'Нет доступа'});
  const users = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const signals = db.prepare("SELECT COUNT(*) as c FROM signals WHERE status='active'").get().c;
  const waves = db.prepare("SELECT COUNT(*) as c FROM waves WHERE status='active'").get().c;
  res.json({users, signals, waves});
});

app.get('/api/admin/users', (req, res) => {
  if(!isAdmin(req.query.adminId)) return res.status(403).json({error:'Нет доступа'});
  res.json(db.prepare('SELECT id, username, ton_balance, stars_balance, fragments, role, is_banned FROM users').all());
});

app.post('/api/admin/give-frag', (req, res) => {
  if(!isAdmin(req.body.adminId)) return res.status(403).json({error:'Нет'});
  db.prepare('UPDATE users SET fragments = fragments + ? WHERE id = ?').run(+req.body.amount, +req.body.userId);
  res.json({success:true});
});

app.post('/api/admin/balance', (req, res) => {
  if(!isAdmin(req.body.adminId)) return res.status(403).json({error:'Нет'});
  const field = req.body.currency==='STARS'?'stars_balance':'ton_balance';
  db.prepare(`UPDATE users SET ${field} = ${field} + ? WHERE id = ?`).run(+req.body.amount, +req.body.userId);
  res.json({success:true});
});

app.post('/api/admin/give-artifact', (req, res) => {
  if(!isAdmin(req.body.adminId)) return res.status(403).json({error:'Нет'});
  db.prepare('INSERT INTO artifacts (user_id, slug, name, emoji) VALUES (?,?,?,?)').run(+req.body.userId, req.body.slug, req.body.name, req.body.emoji);
  res.json({success:true});
});

app.get('/api/admin/withdrawals', (req, res) => {
  if(!isAdmin(req.query.adminId)) return res.status(403).json({error:'Нет'});
  res.json(db.prepare(`SELECT w.*, u.username FROM withdrawals w JOIN users u ON w.user_id = u.id WHERE w.status='pending' ORDER BY w.id DESC`).all());
});

app.post('/api/admin/withdrawals/:id/approve', (req, res) => {
  if(!isAdmin(req.body.adminId)) return res.status(403).json({error:'Нет'});
  db.prepare("UPDATE withdrawals SET status='approved' WHERE id=?").run(req.params.id);
  res.json({success:true});
});

// ===== ПРОМО =====
app.post('/api/promo/redeem', (req, res) => {
  try {
    const { userId, code } = req.body;
    const p = db.prepare('SELECT * FROM promos WHERE code = ?').get(code);
    if(!p) return res.status(404).json({error:'Нет кода'});
    if(p.used >= p.max_uses) return res.status(400).json({error:'Использован'});
    const used = db.prepare('SELECT id FROM promo_uses WHERE promo_id=? AND user_id=?').get(p.id, userId);
    if(used) return res.status(400).json({error:'Уже'});
    const bf = p.currency==='TON'?'ton_balance':'stars_balance';
    db.transaction(()=>{
      db.prepare(`UPDATE users SET ${bf} = ${bf} + ? WHERE id = ?`).run(p.amount, userId);
      db.prepare('UPDATE promos SET used = used + 1 WHERE id = ?').run(p.id);
      db.prepare('INSERT INTO promo_uses (promo_id, user_id) VALUES (?,?)').run(p.id, userId);
    })();
    res.json({success:true, amount:p.amount, currency:p.currency});
  } catch(e){ res.status(500).json({error:'Ошибка'}); }
});

// ===== ПУБЛИЧНЫЕ =====
app.get('/api/public/stats', (req, res) => {
  res.json({
    users: db.prepare('SELECT COUNT(*) as c FROM users').get().c,
    signals: db.prepare("SELECT COUNT(*) as c FROM signals WHERE status='active'").get().c,
    waves: db.prepare("SELECT COUNT(*) as c FROM waves WHERE status='active'").get().c
  });
});

app.get('/health', (req, res) => res.json({ok:true}));
app.get('/', (req, res) => res.sendFile(__dirname + '/index.html'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log('VOID//EXCHANGE на порту ' + PORT));
