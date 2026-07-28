// src/events/messageDelete.js
const { EmbedBuilder } = require('discord.js');
const { getSettings }  = require('../database');
module.exports = {
  name: 'messageDelete',
  async execute(message) {
    if (!message.guild || message.author?.bot) return;
    const cfg = getSettings(message.guild.id);
    if (!cfg.log_enabled || !cfg.log_deletes || !cfg.log_channel) return;
    const lc = message.guild.channels.cache.get(cfg.log_channel);
    if (lc) await lc.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('🗑️ Pesan Dihapus').addFields({ name: 'User', value: message.author?`<@${message.author.id}>`:'_Unknown_', inline: true },{ name: 'Channel', value: `<#${message.channel.id}>`, inline: true },{ name: 'Isi', value: (message.content||'_Tidak ada teks_').slice(0,400) }).setTimestamp()] }).catch(() => {});
  },
};
