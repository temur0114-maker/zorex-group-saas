const fs = require('fs');
const { randomUUID } = require('crypto');
const path = require('path');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const DB_PATH = path.join(DATA_DIR, 'zorex.sqlite');

let db = null;

function persistDB() {
  if (!db) return;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const binary = db.export();
  db.run('PRAGMA foreign_keys = ON;');
  const tmpPath = DB_PATH + '.tmp';
  fs.writeFileSync(tmpPath, Buffer.from(binary));
  fs.renameSync(tmpPath, DB_PATH);
}

function getOne(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return row;
}

function getAll(sql, params = []) {
  const stmt = db.prepare(sql);
  if (params.length > 0) stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function runQuery(sql, params = [], persist = true) {
  db.run(sql, params);
  if (persist) persistDB();
}

function createSchema() {
  db.run(`
    CREATE TABLE IF NOT EXISTS plans (
      name TEXT PRIMARY KEY,
      monthly_price REAL NOT NULL,
      description TEXT NOT NULL,
      features_json TEXT NOT NULL,
      is_popular INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      company TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'User' CHECK (role IN ('Admin', 'User')),
      plan TEXT NOT NULL DEFAULT 'Starter',
      billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'annual')),
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended')),
      stripe_customer_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (plan) REFERENCES plans(name)
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      company TEXT NOT NULL,
      plan TEXT NOT NULL,
      cycle TEXT NOT NULL,
      method TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Paid',
      stripe_session_id TEXT UNIQUE,
      date TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      event TEXT NOT NULL,
      organization TEXT NOT NULL,
      tier TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

function seedPlansAndInitialAdmin() {
  const existingPlans = getOne('SELECT COUNT(*) AS count FROM plans');
  if (!existingPlans || existingPlans.count === 0) {
    const seedPlans = [
      ['Starter', 29, 'Entry-level subscription preview.', JSON.stringify(['Planned subscription tier']), 0],
      ['Growth', 79, 'Growing team subscription preview.', JSON.stringify(['Planned subscription tier']), 1],
      ['Enterprise', 249, 'Enterprise subscription preview.', JSON.stringify(['Planned subscription tier']), 0]
    ];
    for (const p of seedPlans) {
      runQuery('INSERT INTO plans (name, monthly_price, description, features_json, is_popular) VALUES (?, ?, ?, ?, ?)', p, false);
    }
  }

  // Admin yaratish faqat .env orqali (standart zaif parol yo'q)
  const adminExists = getOne("SELECT id FROM users WHERE role = 'Admin'");
  if (!adminExists) {
    const adminEmail = process.env.INITIAL_ADMIN_EMAIL;
    const adminPass = process.env.INITIAL_ADMIN_PASSWORD;
    if (adminEmail && adminPass && adminPass.length >= 12 && Buffer.byteLength(adminPass) <= 72) {
      const hash = bcrypt.hashSync(adminPass, 12);
      runQuery(
        'INSERT INTO users (id, name, email, password_hash, company, role, plan, billing_cycle, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ['usr_admin_1', 'System Administrator', adminEmail.trim().toLowerCase(), hash, 'ZOREX GROUP HQ', 'Admin', 'Enterprise', 'annual', 'Active', new Date().toISOString()],
        false
      );
    } else {
      console.warn('[SECURITY] Admin yaratilmadi: .env da INITIAL_ADMIN_EMAIL va kamida 12 belgili INITIAL_ADMIN_PASSWORD ko‘rsating.');
    }
  }

  // Demo ma'lumotlar faqat NODE_ENV !== 'production' va SEED_DEMO_DATA=true bo'lganda
  if (process.env.NODE_ENV !== 'production' && process.env.SEED_DEMO_DATA === 'true') {
    const userCount = getOne("SELECT COUNT(*) AS count FROM users WHERE role = 'User'");
    if (!userCount || userCount.count === 0) {
      const demoHash = bcrypt.hashSync('DemoUser_2026!', 10);
      runQuery(
        'INSERT INTO users (id, name, email, password_hash, company, role, plan, billing_cycle, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ['usr_demo_1', 'Sarah Jenkins (Demo)', 'sarah@nexustech.io', demoHash, 'NexusTech Labs', 'User', 'Growth', 'monthly', 'Active', new Date().toISOString()],
        false
      );
    }
  }

  persistDB();
}

async function initDB() {
  const SQL = await initSqlJs();
  db = fs.existsSync(DB_PATH) ? new SQL.Database(fs.readFileSync(DB_PATH)) : new SQL.Database();
  db.run('PRAGMA foreign_keys = ON;');
  createSchema();
  seedPlansAndInitialAdmin();
}

function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    company: row.company,
    role: row.role,
    plan: row.plan,
    billingCycle: row.billing_cycle,
    status: row.status,
    createdAt: row.created_at
  };
}

function logAuditEvent({ event, organization, tier, status }) {
  runQuery(
    'INSERT INTO audit_logs (id, event, organization, tier, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [randomUUID(), event, organization, tier, status, new Date().toISOString()]
  );
}

module.exports = { initDB, getOne, getAll, runQuery, sanitizeUser, logAuditEvent };