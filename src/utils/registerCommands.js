// src/utils/registerCommands.js
const { REST, Routes } = require('discord.js');
const fs   = require('fs');
const path = require('path');

module.exports = async function registerCommands(client) {
  const commands     = [];
  const commandsPath = path.join(__dirname, '..', 'commands');
  for (const file of fs.readdirSync(commandsPath).filter(f => f.endsWith('.js'))) {
    const cmd = require(path.join(commandsPath, file));
    if (cmd.data) commands.push(cmd.data.toJSON());
  }
  const rest  = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  const route = process.env.GUILD_ID
    ? Routes.applicationGuildCommands(process.env.APP_ID, process.env.GUILD_ID)
    : Routes.applicationCommands(process.env.APP_ID);
  try {
    console.log('🔄 Mendaftarkan slash commands...');
    await rest.put(route, { body: commands });
    console.log(`✅ ${commands.length} slash commands terdaftar!`);
  } catch (err) {
    console.error('❌ Gagal mendaftarkan commands:', err.message);
  }
};
