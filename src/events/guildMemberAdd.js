// src/events/guildMemberAdd.js
const { EmbedBuilder } = require('discord.js');
const { getSettings }  = require('../database');
module.exports = {
  name: 'guildMemberAdd',
  async execute(member, client) {
    const cfg = getSettings(member.guild.id);
    const parse = t => t.replace(/{user}/g,`<@${member.id}>`).replace(/{username}/g,member.user.username).replace(/{server}/g,member.guild.name).replace(/{membercount}/g,member.guild.memberCount);
    if (cfg.welcome_enabled && cfg.welcome_channel) {
      const ch = member.guild.channels.cache.get(cfg.welcome_channel);
      if (ch) {
        const embed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(member.guild.name)
          .setDescription(parse(cfg.welcome_message))
          .setThumbnail(member.user.displayAvatarURL({ size: 128, extension: 'png' }))
          .setFooter({ text: `Member ke-${member.guild.memberCount}` })
          .setTimestamp();

        if (cfg.welcome_image && cfg.welcome_image.trim().startsWith('http')) {
          embed.setImage(cfg.welcome_image.trim());
        }

        const contentMsg = `Welcome <@${member.id}> to **${member.guild.name}**! 🎉`;

        await ch.send({
          content: contentMsg,
          embeds: [embed],
        }).catch(() => {});
      }
    }
    if (cfg.welcome_dm && cfg.welcome_dm_msg) {
      try {
        const dmEmbed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`Selamat Datang di ${member.guild.name}!`)
          .setDescription(parse(cfg.welcome_dm_msg))
          .setThumbnail(member.user.displayAvatarURL({ size: 128, extension: 'png' }))
          .setTimestamp();

        if (cfg.welcome_image && cfg.welcome_image.trim().startsWith('http')) {
          dmEmbed.setImage(cfg.welcome_image.trim());
        }

        await member.send({ embeds: [dmEmbed] }).catch(() => {
          member.send(parse(cfg.welcome_dm_msg)).catch(() => {});
        });
      } catch (_) {}
    }

    if (cfg.log_enabled && cfg.log_joins && cfg.log_channel) {
      const logCh = member.guild.channels.cache.get(cfg.log_channel);
      if (logCh) await logCh.send({ embeds: [new EmbedBuilder().setColor(0x57F287).setTitle('📥 Member Bergabung').setDescription(`<@${member.id}> **${member.user.tag}**`).addFields({ name: 'Akun Dibuat', value: `<t:${Math.floor(member.user.createdTimestamp/1000)}:R>`, inline: true }).setThumbnail(member.user.displayAvatarURL()).setTimestamp()] }).catch(() => {});
    }
  },
};
