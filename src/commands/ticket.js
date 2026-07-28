// src/commands/ticket.js
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { hasAccess, noAccessEmbed } = require('../utils/access');
const { getSettings, ticketStmt } = require('../database');
module.exports = {
  data: new SlashCommandBuilder().setName('ticket').setDescription('Manajemen ticketing')
    .addSubcommand(s=>s.setName('panel').setDescription('Kirim panel ticket ke channel ini'))
    .addSubcommand(s=>s.setName('list').setDescription('Lihat ticket terbuka')),
  async execute(interaction, client) {
    if (!hasAccess(interaction.member,'admin')) return interaction.reply({embeds:[noAccessEmbed()],ephemeral:true});
    const sub=interaction.options.getSubcommand(), cfg=getSettings(interaction.guild.id);
    if (sub==='panel') {
      if (!cfg.ticket_enabled) return interaction.reply({content:'❌ Ticketing belum diaktifkan di dashboard.',ephemeral:true});
      const embed=new EmbedBuilder().setColor(0x5865F2).setTitle('🎟️ Buka Ticket').setDescription(cfg.ticket_message).setFooter({text:'Transcript chat akan dikirim ke DM saat ticket ditutup.'});
      const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_open').setLabel('🎟️ Buka Ticket').setStyle(ButtonStyle.Primary));
      await interaction.channel.send({embeds:[embed],components:[row]});
      return interaction.reply({content:'✅ Panel ticket dikirim!',ephemeral:true});
    }
    if (sub==='list') {
      const tickets=ticketStmt.allOpen.all(interaction.guild.id);
      if (!tickets.length) return interaction.reply({content:'✅ Tidak ada ticket terbuka.',ephemeral:true});
      const embed=new EmbedBuilder().setColor(0x5865F2).setTitle(`🎟️ Ticket Terbuka (${tickets.length})`).addFields(tickets.slice(0,25).map(t=>({name:`#${t.id} — ${t.subject}`,value:`User: <@${t.user_id}> | **${t.status}** | <#${t.channel_id}>`,inline:false}))).setTimestamp();
      return interaction.reply({embeds:[embed],ephemeral:true});
    }
  },
};
