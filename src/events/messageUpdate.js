// src/events/messageUpdate.js
const { EmbedBuilder } = require('discord.js');
const { getSettings }  = require('../database');
module.exports = {
  name: 'messageUpdate',
  async execute(oldMsg, newMsg) {
    if (!oldMsg.guild || oldMsg.author?.bot || oldMsg.content === newMsg.content) return;
    const cfg = getSettings(oldMsg.guild.id);
    if (!cfg.log_enabled || !cfg.log_edits || !cfg.log_channel) return;
    const lc = oldMsg.guild.channels.cache.get(cfg.log_channel);
    if (lc) await lc.send({ embeds: [new EmbedBuilder().setColor(0xFEE75C).setTitle('✏️ Pesan Diedit').addFields({ name: 'User', value: `<@${oldMsg.author.id}>`, inline: true },{ name: 'Channel', value: `<#${oldMsg.channel.id}>`, inline: true },{ name: 'Sebelum', value: (oldMsg.content||'_kosong_').slice(0,400) },{ name: 'Sesudah', value: (newMsg.content||'_kosong_').slice(0,400) }).setTimestamp()] }).catch(() => {});
  },
};
