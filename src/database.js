// src/database.js
require('dotenv').config();
const fs   = require('fs');
const path = require('path');

const dataDir = path.join(__dirname, '..', 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

let db;
try {
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(path.join(dataDir, 'studiobot.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
} catch (_) {
  const Database = require('better-sqlite3');
  db = new Database(path.join(dataDir, 'studiobot.db'));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS guild_settings (
    guild_id            TEXT PRIMARY KEY,
    welcome_enabled     INTEGER NOT NULL DEFAULT 0,
    welcome_channel     TEXT,
    welcome_message     TEXT NOT NULL DEFAULT 'Selamat datang {user} di {server}! 🎉',
    welcome_dm          INTEGER NOT NULL DEFAULT 0,
    welcome_dm_msg      TEXT NOT NULL DEFAULT 'Halo {user}, selamat datang di {server}!',
    goodbye_enabled     INTEGER NOT NULL DEFAULT 0,
    goodbye_channel     TEXT,
    goodbye_message     TEXT NOT NULL DEFAULT 'Selamat tinggal {user}! 👋',
    announce_channel    TEXT,
    ticket_enabled      INTEGER NOT NULL DEFAULT 0,
    ticket_category     TEXT,
    ticket_log_ch       TEXT,
    ticket_support_role TEXT,
    ticket_message      TEXT NOT NULL DEFAULT 'Klik tombol di bawah untuk membuka ticket baru.',
    ticket_transcript_dm INTEGER NOT NULL DEFAULT 1,
    ticket_backup_owner INTEGER NOT NULL DEFAULT 1,
    ticket_save_local   INTEGER NOT NULL DEFAULT 1,
    automod_enabled     INTEGER NOT NULL DEFAULT 0,
    automod_log_ch      TEXT,
    automod_antispam    INTEGER NOT NULL DEFAULT 0,
    automod_spam_limit  INTEGER NOT NULL DEFAULT 5,
    log_enabled         INTEGER NOT NULL DEFAULT 0,
    log_channel         TEXT,
    log_joins           INTEGER NOT NULL DEFAULT 1,
    log_leaves          INTEGER NOT NULL DEFAULT 1,
    log_deletes         INTEGER NOT NULL DEFAULT 1,
    welcome_image       TEXT,
    welcome_embed       INTEGER NOT NULL DEFAULT 1,
    verify_enabled      INTEGER NOT NULL DEFAULT 0,
    verify_channel      TEXT,
    verify_role         TEXT,
    verify_message      TEXT NOT NULL DEFAULT 'Klik tombol di bawah ini untuk melakukan verifikasi dan mendapatkan akses ke server! ✅',
    admin_roles         TEXT NOT NULL DEFAULT '[]',
    staff_roles         TEXT NOT NULL DEFAULT '[]'
  );
`);

try { db.exec("ALTER TABLE guild_settings ADD COLUMN welcome_image TEXT;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN welcome_embed INTEGER NOT NULL DEFAULT 1;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN verify_enabled INTEGER NOT NULL DEFAULT 0;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN verify_channel TEXT;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN verify_role TEXT;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN verify_message TEXT NOT NULL DEFAULT 'Klik tombol di bawah ini untuk melakukan verifikasi dan mendapatkan akses ke server! ✅';"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN ticket_backup_owner INTEGER NOT NULL DEFAULT 1;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN ticket_save_local INTEGER NOT NULL DEFAULT 1;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN db_backup_ch TEXT;"); } catch (_) {}
try { db.exec("ALTER TABLE guild_settings ADD COLUMN auto_backup_db INTEGER NOT NULL DEFAULT 0;"); } catch (_) {}

db.exec(`


  CREATE TABLE IF NOT EXISTS jobs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id    TEXT NOT NULL,
    client      TEXT NOT NULL,
    judul       TEXT NOT NULL,
    status      TEXT NOT NULL CHECK(status IN ('queue','take','edit','done')),
    deskripsi   TEXT NOT NULL DEFAULT '',
    assigned_to TEXT DEFAULT '',
    deadline    TEXT DEFAULT '',
    price       TEXT DEFAULT '',
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    updated_at  INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );
`);

try { db.exec("ALTER TABLE jobs ADD COLUMN assigned_to TEXT DEFAULT '';"); } catch (_) {}
try { db.exec("ALTER TABLE jobs ADD COLUMN deadline TEXT DEFAULT '';"); } catch (_) {}
try { db.exec("ALTER TABLE jobs ADD COLUMN price TEXT DEFAULT '';"); } catch (_) {}
try { db.exec("ALTER TABLE jobs ADD COLUMN updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now'));"); } catch (_) {}

db.exec(`


  CREATE TABLE IF NOT EXISTS tickets (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id     TEXT NOT NULL,
    channel_id   TEXT NOT NULL UNIQUE,
    user_id      TEXT NOT NULL,
    subject      TEXT NOT NULL DEFAULT 'Ticket baru',
    status       TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','claimed','closed')),
    claimed_by   TEXT,
    created_at   INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    closed_at    INTEGER
  );

  CREATE TABLE IF NOT EXISTS banned_words (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id  TEXT NOT NULL,
    word      TEXT NOT NULL,
    UNIQUE(guild_id, word)
  );

  CREATE TABLE IF NOT EXISTS self_roles (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id  TEXT NOT NULL,
    role_id   TEXT NOT NULL,
    label     TEXT NOT NULL,
    emoji     TEXT,
    UNIQUE(guild_id, role_id)
  );

  CREATE TABLE IF NOT EXISTS spam_tracker (
    guild_id     TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    count        INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`);

function getSettings(guildId) {
  if (!guildId) return {};
  let row = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT OR IGNORE INTO guild_settings (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  }
  if (!row) return {};
  try { row.admin_roles = JSON.parse(row.admin_roles || '[]'); } catch (_) { row.admin_roles = []; }
  try { row.staff_roles = JSON.parse(row.staff_roles || '[]'); } catch (_) { row.staff_roles = []; }
  return row;
}

function updateSettings(guildId, fields) {
  if (!guildId) return;
  db.prepare('INSERT OR IGNORE INTO guild_settings (guild_id) VALUES (?)').run(guildId);
  const entries = Object.entries(fields);
  if (!entries.length) return;
  const set  = entries.map(([k]) => `${k} = ?`).join(', ');
  const vals = entries.map(([, v]) => (typeof v === 'object' ? JSON.stringify(v) : v));
  db.prepare(`UPDATE guild_settings SET ${set} WHERE guild_id = ?`).run(...vals, guildId);
}

const jobStmt = {
  insert:     db.prepare("INSERT INTO jobs (guild_id,client,judul,status,deskripsi,assigned_to,deadline,price,updated_at) VALUES (?,?,?,?,?,?,?,?,strftime('%s','now'))"),
  all:        db.prepare('SELECT * FROM jobs WHERE guild_id=? ORDER BY created_at DESC'),
  byStatus:   db.prepare('SELECT * FROM jobs WHERE guild_id=? AND status=? ORDER BY created_at DESC'),
  byId:       db.prepare('SELECT * FROM jobs WHERE id=? AND guild_id=?'),
  updateStatus: db.prepare("UPDATE jobs SET status=?, updated_at=strftime('%s','now') WHERE id=? AND guild_id=?"),
  updateFull: db.prepare("UPDATE jobs SET client=?, judul=?, status=?, deskripsi=?, assigned_to=?, deadline=?, price=?, updated_at=strftime('%s','now') WHERE id=? AND guild_id=?"),
  claim:      db.prepare("UPDATE jobs SET assigned_to=?, updated_at=strftime('%s','now') WHERE id=? AND guild_id=?"),
  delete:     db.prepare('DELETE FROM jobs WHERE id=? AND guild_id=?'),
  stats:      db.prepare('SELECT status, COUNT(*) as total FROM jobs WHERE guild_id=? GROUP BY status'),
};


const ticketStmt = {
  insert:  db.prepare('INSERT INTO tickets (guild_id,channel_id,user_id,subject) VALUES (?,?,?,?)'),
  byCh:    db.prepare('SELECT * FROM tickets WHERE channel_id=?'),
  allOpen: db.prepare("SELECT * FROM tickets WHERE guild_id=? AND status != 'closed' ORDER BY created_at DESC"),
  all:     db.prepare('SELECT * FROM tickets WHERE guild_id=? ORDER BY created_at DESC'),
  claim:   db.prepare("UPDATE tickets SET status='claimed', claimed_by=? WHERE channel_id=?"),
  close:   db.prepare("UPDATE tickets SET status='closed', closed_at=strftime('%s','now') WHERE channel_id=?"),
  count:   db.prepare("SELECT COUNT(*) as n FROM tickets WHERE guild_id=? AND user_id=? AND status != 'closed'"),
};

const wordStmt = {
  add:    db.prepare('INSERT OR IGNORE INTO banned_words (guild_id,word) VALUES (?,?)'),
  remove: db.prepare('DELETE FROM banned_words WHERE guild_id=? AND word=?'),
  list:   db.prepare('SELECT word FROM banned_words WHERE guild_id=?'),
};

const selfRoleStmt = {
  add:    db.prepare('INSERT OR IGNORE INTO self_roles (guild_id,role_id,label,emoji) VALUES (?,?,?,?)'),
  remove: db.prepare('DELETE FROM self_roles WHERE guild_id=? AND role_id=?'),
  list:   db.prepare('SELECT * FROM self_roles WHERE guild_id=?'),
};

const spamStmt = {
  get:    db.prepare('SELECT * FROM spam_tracker WHERE guild_id=? AND user_id=?'),
  upsert: db.prepare('INSERT INTO spam_tracker (guild_id,user_id,count,window_start) VALUES (?,?,?,?) ON CONFLICT(guild_id,user_id) DO UPDATE SET count=excluded.count, window_start=excluded.window_start'),
  reset:  db.prepare('DELETE FROM spam_tracker WHERE guild_id=? AND user_id=?'),
};

module.exports = { db, getSettings, updateSettings, jobStmt, ticketStmt, wordStmt, selfRoleStmt, spamStmt };
