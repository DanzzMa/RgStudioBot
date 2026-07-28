// src/commands/verify.js
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { hasAccess, noAccessEmbed } = require('../utils/access');
const { sendVerificationPanel } = require('../modules/verification');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('verify')
    .setDescription('Pengaturan & panel verifikasi member')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(sub =>
      sub
        .setName('panel')
        .setDescription('Kirimkan panel verifikasi member ber-tombol ke channel')
        .addChannelOption(o =>
          o
            .setName('channel')
            .setDescription('Channel tempat panel verifikasi dikirim')
            .setRequired(true)
        )
    ),
  async execute(interaction) {
    if (!hasAccess(interaction.member, 'admin')) {
      return interaction.reply({ embeds: [noAccessEmbed()], ephemeral: true });
    }

    const sub = interaction.options.getSubcommand();
    if (sub === 'panel') {
      const channel = interaction.options.getChannel('channel');
      if (!channel.isTextBased()) {
        return interaction.reply({ content: '❌ Channel harus berupa Text Channel!', ephemeral: true });
      }

      try {
        await sendVerificationPanel(channel, interaction.guild);
        return interaction.reply({
          content: `✅ Panel verifikasi berhasil dikirim ke <#${channel.id}>!`,
          ephemeral: true,
        });
      } catch (err) {
        console.error('❌ Gagal kirim panel verifikasi:', err.message);
        return interaction.reply({
          content: `❌ Gagal mengirimkan panel verifikasi: ${err.message}`,
          ephemeral: true,
        });
      }
    }
  },
};
