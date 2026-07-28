// src/commands/announce.js
const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { hasAccess, noAccessEmbed } = require('../utils/access');
const { getSettings } = require('../database');
module.exports = {
  data: new SlashCommandBuilder().setName('announce').setDescription('Kirim pengumuman')
    .addStringOption(o=>o.setName('pesan').setDescription('Isi pengumuman').setRequired(true))
    .addStringOption(o=>o.setName('judul').setDescription('Judul'))
    .addBooleanOption(o=>o.setName('ping').setDescription('Ping @everyone?')),
  async execute(interaction) {
    if (!hasAccess(interaction.member,'admin')) return interaction.reply({embeds:[noAccessEmbed()],ephemeral:true});
    const cfg=getSettings(interaction.guild.id);
    if (!cfg.announce_channel) return interaction.reply({content:'❌ Channel announcement belum diset di dashboard.',ephemeral:true});
    const ch=interaction.guild.channels.cache.get(cfg.announce_channel);
    if (!ch) return interaction.reply({content:'❌ Channel tidak ditemukan.',ephemeral:true});
    const pesan=interaction.options.getString('pesan'), judul=interaction.options.getString('judul')||'📢 Pengumuman', ping=interaction.options.getBoolean('ping')||false;
    const embed=new EmbedBuilder().setColor(0xFEE75C).setTitle(judul).setDescription(pesan).setFooter({text:`Oleh ${interaction.user.tag}`}).setTimestamp();
    await ch.send({content:ping?'@everyone':'',embeds:[embed]});
    return interaction.reply({content:`✅ Pengumuman dikirim ke <#${ch.id}>!`,ephemeral:true});
  },
};
