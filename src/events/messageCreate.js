// src/events/messageCreate.js
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { getSettings, wordStmt, spamStmt }   = require('../database');
const SPAM_WINDOW = 5000;
module.exports = {
  name: 'messageCreate',
  async execute(message) {
    if (message.author.bot || !message.guild) return;
    const cfg = getSettings(message.guild.id);
    if (!cfg.automod_enabled) return;
    if (message.member?.permissions.has(PermissionFlagsBits.Administrator)) return;
    const content = message.content.toLowerCase();
    const words   = wordStmt.list.all(message.guild.id).map(r => r.word.toLowerCase());
    const found   = words.find(w => content.includes(w));
    if (found) {
      await message.delete().catch(() => {});
      const w = await message.channel.send({ embeds: [new EmbedBuilder().setColor(0xFEE75C).setDescription(`⚠️ <@${message.author.id}> Pesanmu dihapus karena mengandung kata terlarang.`)] });
      setTimeout(() => w.delete().catch(() => {}), 5000);
      if (cfg.automod_log_ch) {
        const lc = message.guild.channels.cache.get(cfg.automod_log_ch);
        if (lc) lc.send({ embeds: [new EmbedBuilder().setColor(0xFEE75C).setTitle('🛡️ AutoMod — Kata Terlarang').addFields({ name: 'User', value: `<@${message.author.id}>`, inline: true },{ name: 'Channel', value: `<#${message.channel.id}>`, inline: true },{ name: 'Pesan', value: message.content.slice(0,300) }).setTimestamp()] }).catch(() => {});
      }
      return;
    }
    if (cfg.automod_antispam) {
      const limit = cfg.automod_spam_limit || 5;
      const now   = Date.now();
      const row   = spamStmt.get.get(message.guild.id, message.author.id);
      let count   = (!row || (now - row.window_start) >= SPAM_WINDOW) ? 1 : row.count + 1;
      spamStmt.upsert.run(message.guild.id, message.author.id, count, (!row || (now - row.window_start) >= SPAM_WINDOW) ? now : row.window_start);
      if (count >= limit) {
        await message.member?.timeout(60_000, 'AutoMod: Spam').catch(() => {});
        spamStmt.reset.run(message.guild.id, message.author.id);
        const w = await message.channel.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setDescription(`🚨 <@${message.author.id}> di-timeout 1 menit karena spam!`)] });
        setTimeout(() => w.delete().catch(() => {}), 7000);
      }
    }
  },
};
