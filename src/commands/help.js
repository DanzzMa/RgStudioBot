// src/commands/help.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Lihat semua perintah bot'),
  async execute(interaction) {
    return interaction.reply({ ephemeral: true, embeds: [new EmbedBuilder().setColor(0x534AB7).setTitle('🎬 StudioBot — Perintah').addFields(
      {name:'⚙️ Job Tracker', value:'`/job tambah` `/job daftar` `/job update` `/job hapus` `/job ringkasan`'},
      {name:'🎟️ Ticketing',   value:'`/ticket panel` `/ticket list`'},
      {name:'📢 Announcement', value:'`/announce`'},
      {name:'🎭 Self-Role',    value:'`/selfrole tambah` `/selfrole hapus` `/selfrole panel` `/selfrole list`'},
      {name:'🔐 Role Akses',   value:'`/role set` `/role remove` `/role list`'},
      {name:'🌐 Dashboard',    value:`http://localhost:${process.env.DASHBOARD_PORT||3000} — setting semua fitur`},
    ).setFooter({text:'Transcript chat otomatis dikirim ke DM saat ticket ditutup'}).setTimestamp()] });
  },
};
