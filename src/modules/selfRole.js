// src/modules/selfRole.js
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { selfRoleStmt } = require('../database');

async function sendPanel(channel, guildId) {
  const roles = selfRoleStmt.list.all(guildId);
  if (!roles.length) return;

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('🎭 Pilih Role Kamu')
    .setDescription('Klik tombol di bawah untuk menambah atau menghapus role.')
    .addFields(roles.map(r => ({ name: `${r.emoji||'🔘'} ${r.label}`, value: `<@&${r.role_id}>`, inline: true })));

  const rows = [];
  for (let i = 0; i < Math.min(roles.length, 25); i += 5) {
    const row = new ActionRowBuilder();
    for (const role of roles.slice(i, i + 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`selfrole:${role.role_id}`)
          .setLabel(role.label)
          .setEmoji(role.emoji || '🔘')
          .setStyle(ButtonStyle.Secondary),
      );
    }
    rows.push(row);
  }

  await channel.send({ embeds: [embed], components: rows });
}

async function handleButton(interaction) {
  const roleId = interaction.customId.split(':')[1];
  const member = interaction.member;
  if (member.roles.cache.has(roleId)) {
    await member.roles.remove(roleId).catch(() => {});
    await interaction.reply({ content: `✅ Role <@&${roleId}> dilepas.`, ephemeral: true });
  } else {
    await member.roles.add(roleId).catch(() => {});
    await interaction.reply({ content: `✅ Role <@&${roleId}> ditambahkan.`, ephemeral: true });
  }
}

module.exports = { sendPanel, handleButton };
