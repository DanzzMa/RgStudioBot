// src/modules/verification.js
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getSettings } = require('../database');

function buildVerificationPanel(guild) {
  const cfg = getSettings(guild.id);
  const msg = cfg.verify_message || 'Klik tombol di bawah ini untuk melakukan verifikasi dan mendapatkan akses ke server! ✅';

  const embed = new EmbedBuilder()
    .setColor(0x57F287)
    .setTitle(`✅ Verifikasi Member — ${guild.name}`)
    .setDescription(msg)
    .setFooter({ text: 'Klik tombol di bawah ini untuk verifikasi' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('verify_member')
      .setLabel('✅ Verifikasi Saya')
      .setStyle(ButtonStyle.Success)
  );

  return { embeds: [embed], components: [row] };
}

async function sendVerificationPanel(channel, guild) {
  const panel = buildVerificationPanel(guild);
  return await channel.send(panel);
}

async function handleVerificationButton(interaction) {
  const cfg = getSettings(interaction.guild.id);

  if (!cfg.verify_role) {
    return interaction.reply({
      content: '❌ Role verifikasi belum diatur oleh admin server di Web Dashboard.',
      ephemeral: true,
    });
  }

  const role = interaction.guild.roles.cache.get(cfg.verify_role);
  if (!role) {
    return interaction.reply({
      content: '❌ Role verifikasi yang diatur tidak ditemukan di server ini.',
      ephemeral: true,
    });
  }

  if (interaction.member.roles.cache.has(role.id)) {
    return interaction.reply({
      content: `ℹ️ Kamu sudah terverifikasi dan memiliki role **${role.name}**!`,
      ephemeral: true,
    });
  }

  try {
    await interaction.member.roles.add(role);
    return interaction.reply({
      content: `✅ **Verifikasi Berhasil!** Kamu telah mendapatkan role **${role.name}** dan akses ke server.`,
      ephemeral: true,
    });
  } catch (err) {
    console.error('❌ Gagal memasang role verifikasi:', err.message);
    return interaction.reply({
      content: '❌ Gagal memasang role verifikasi. Pastikan hirarki posisi role bot berada di atas role verifikasi!',
      ephemeral: true,
    });
  }
}

module.exports = { buildVerificationPanel, sendVerificationPanel, handleVerificationButton };
