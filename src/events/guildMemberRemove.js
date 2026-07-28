// src/events/guildMemberRemove.js
const { EmbedBuilder } = require('discord.js');
const { getSettings }  = require('../database');
module.exports = {
  name: 'guildMemberRemove',
  async execute(member) {
    const cfg = getSettings(member.guild.id);
    const parse = t => t.replace(/{user}/g,`**${member.user.username}**`).replace(/{username}/g,member.user.username).replace(/{server}/g,member.guild.name).replace(/{membercount}/g,member.guild.memberCount);
    if (cfg.goodbye_enabled && cfg.goodbye_channel) {
      const ch = member.guild.channels.cache.get(cfg.goodbye_channel);
      if (ch) await ch.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('👋 Member Keluar').setDescription(parse(cfg.goodbye_message)).setThumbnail(member.user.displayAvatarURL()).setFooter({ text: `Tersisa ${member.guild.memberCount} member` }).setTimestamp()] }).catch(() => {});
    }
    if (cfg.log_enabled && cfg.log_leaves && cfg.log_channel) {
      const logCh = member.guild.channels.cache.get(cfg.log_channel);
      if (logCh) await logCh.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('📤 Member Keluar').setDescription(`**${member.user.tag}**`).setTimestamp()] }).catch(() => {});
    }
  },
};
