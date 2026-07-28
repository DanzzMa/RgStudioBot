// src/utils/access.js
const { PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const { getSettings } = require('../database');

function hasAccess(member, level = 'staff') {
  if (!member) return false;
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  const cfg        = getSettings(member.guild.id);
  const adminRoles = cfg.admin_roles || [];
  const staffRoles = cfg.staff_roles || [];
  if (level === 'admin') return adminRoles.some(rid => member.roles.cache.has(rid));
  return [...adminRoles, ...staffRoles].some(rid => member.roles.cache.has(rid));
}

function noAccessEmbed() {
  return new EmbedBuilder()
    .setTitle('🚫 Akses Ditolak')
    .setDescription('Kamu tidak memiliki izin untuk menggunakan perintah ini.')
    .setColor(0xED4245);
}

module.exports = { hasAccess, noAccessEmbed };
