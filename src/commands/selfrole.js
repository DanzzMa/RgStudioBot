// src/commands/selfrole.js
const { SlashCommandBuilder } = require('discord.js');
const { hasAccess, noAccessEmbed } = require('../utils/access');
const { selfRoleStmt } = require('../database');
const { sendPanel } = require('../modules/selfRole');
module.exports = {
  data: new SlashCommandBuilder().setName('selfrole').setDescription('Manajemen self-assign role')
    .addSubcommand(s=>s.setName('tambah').setDescription('Tambah role ke panel').addRoleOption(o=>o.setName('role').setDescription('Role').setRequired(true)).addStringOption(o=>o.setName('label').setDescription('Label').setRequired(true)).addStringOption(o=>o.setName('emoji').setDescription('Emoji')))
    .addSubcommand(s=>s.setName('hapus').setDescription('Hapus role').addRoleOption(o=>o.setName('role').setDescription('Role').setRequired(true)))
    .addSubcommand(s=>s.setName('panel').setDescription('Kirim panel ke channel ini'))
    .addSubcommand(s=>s.setName('list').setDescription('Lihat daftar')),
  async execute(interaction) {
    if (!hasAccess(interaction.member,'admin')) return interaction.reply({embeds:[noAccessEmbed()],ephemeral:true});
    const sub=interaction.options.getSubcommand(), gid=interaction.guild.id;
    if (sub==='tambah') { const role=interaction.options.getRole('role'),label=interaction.options.getString('label'),emoji=interaction.options.getString('emoji')||'🔘'; selfRoleStmt.add.run(gid,role.id,label,emoji); return interaction.reply({content:`✅ Role <@&${role.id}> ditambahkan dengan label **${label}**.`,ephemeral:true}); }
    if (sub==='hapus')  { const role=interaction.options.getRole('role'); selfRoleStmt.remove.run(gid,role.id); return interaction.reply({content:`✅ Role <@&${role.id}> dihapus.`,ephemeral:true}); }
    if (sub==='panel')  { await sendPanel(interaction.channel,gid); return interaction.reply({content:'✅ Panel role dikirim!',ephemeral:true}); }
    if (sub==='list')   { const roles=selfRoleStmt.list.all(gid); return interaction.reply({content:roles.length?roles.map(r=>`${r.emoji} **${r.label}** → <@&${r.role_id}>`).join('\n'):'_Belum ada self-role._',ephemeral:true}); }
  },
};
