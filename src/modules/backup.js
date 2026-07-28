const fs = require('fs');
const path = require('path');
const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { createZipBuffer } = require('../utils/zip');
const { getSettings } = require('../database');

function exportBackupBuffer() {
  const dbPath = path.join(__dirname, '..', '..', 'data', 'studiobot.db');
  if (!fs.existsSync(dbPath)) throw new Error('Database file not found');
  return fs.readFileSync(dbPath);
}

function importBackupBuffer(buffer) {
  if (!buffer || buffer.length === 0) throw new Error('Invalid backup file');
  const dbPath = path.join(__dirname, '..', '..', 'data', 'studiobot.db');
  const backupPath = dbPath + `.backup_${Date.now()}`;
  try {
    if (fs.existsSync(dbPath)) fs.copyFileSync(dbPath, backupPath);
    fs.writeFileSync(dbPath, buffer);
    return { ok: true, backupPath };
  } catch (err) {
    if (fs.existsSync(backupPath)) fs.copyFileSync(backupPath, dbPath);
    throw new Error('Import failed: ' + err.message);
  }
}

async function performBackupAndSend(client, guildId) {
  if (!guildId) throw new Error('No guild id');
  const guild = client.guilds.cache.get(guildId);
  if (!guild) throw new Error('Guild not found');

  const cfg = getSettings(guildId);
  const chId = cfg.db_backup_ch;
  if (!chId) throw new Error('No backup channel configured');

  const ch = guild.channels.cache.get(chId);
  if (!ch) throw new Error('Backup channel not found or bot lacks access');

  // read DB file
  const dbPath = path.join(__dirname, '..', '..', 'data', 'studiobot.db');
  if (!fs.existsSync(dbPath)) throw new Error('Database file not found');

  const buf = fs.readFileSync(dbPath);
  const files = [];
  if (buf.length <= 8 * 1024 * 1024) {
    files.push(new AttachmentBuilder(buf, { name: 'studiobot.db' }));
  } else {
    const z = createZipBuffer('studiobot.db', buf);
    files.push(new AttachmentBuilder(z, { name: 'studiobot-db.zip' }));
  }

  const embed = new EmbedBuilder()
    .setTitle('💾 Backup Database')
    .setDescription('Backup database yang berisi pengaturan dashboard dan data bot.')
    .setTimestamp();

  await ch.send({ embeds: [embed], files });
  return { ok: true };
}

module.exports = { performBackupAndSend, exportBackupBuffer, importBackupBuffer };
