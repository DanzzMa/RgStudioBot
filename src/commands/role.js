// src/commands/role.js
const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const { getSettings, updateSettings } = require('../database');
module.exports = {
  data: new SlashCommandBuilder().setName('role').setDescription('Atur role akses bot (Administrator)').setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(s=>s.setName('set').setDescription('Tambah role').addRoleOption(o=>o.setName('role').setDescription('Role').setRequired(true)).addStringOption(o=>o.setName('level').setDescription('Level').setRequired(true).addChoices({name:'🔑 Admin',value:'admin'},{name:'👁️ Staff',value:'staff'})))
    .addSubcommand(s=>s.setName('remove').setDescription('Hapus role').addRoleOption(o=>o.setName('role').setDescription('Role').setRequired(true)).addStringOption(o=>o.setName('level').setDescription('Level').setRequired(true).addChoices({name:'Admin',value:'admin'},{name:'Staff',value:'staff'})))
    .addSubcommand(s=>s.setName('list').setDescription('Lihat role terdaftar')),
  async execute(interaction) {
    const sub=interaction.options.getSubcommand(), gid=interaction.guild.id, cfg=getSettings(gid);
    if (sub==='set') { const role=interaction.options.getRole('role'),level=interaction.options.getString('level'),arr=cfg[`${level}_roles`]||[]; if(!arr.includes(role.id))arr.push(role.id); updateSettings(gid,{[`${level}_roles`]:arr}); return interaction.reply({content:`✅ Role <@&${role.id}> ditambahkan sebagai **${level}**.`,ephemeral:true}); }
    if (sub==='remove') { const role=interaction.options.getRole('role'),level=interaction.options.getString('level'),arr=(cfg[`${level}_roles`]||[]).filter(id=>id!==role.id); updateSettings(gid,{[`${level}_roles`]:arr}); return interaction.reply({content:`✅ Role <@&${role.id}> dihapus dari **${level}**.`,ephemeral:true}); }
    if (sub==='list') { const a=cfg.admin_roles||[],s=cfg.staff_roles||[]; return interaction.reply({embeds:[new EmbedBuilder().setTitle('🔐 Role Akses Bot').setColor(0x534AB7).addFields({name:'🔑 Admin',value:a.length?a.map(id=>`<@&${id}>`).join('\n'):'_Belum ada_',inline:true},{name:'👁️ Staff',value:s.length?s.map(id=>`<@&${id}>`).join('\n'):'_Belum ada_',inline:true}).setTimestamp()],ephemeral:true}); }
  },
};
