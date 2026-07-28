// src/events/interactionCreate.js
module.exports = {
  name: 'interactionCreate',
  async execute(interaction, client) {
    if (interaction.isChatInputCommand()) {
      const cmd = client.commands.get(interaction.commandName);
      if (!cmd) return;
      try { await cmd.execute(interaction, client); }
      catch (err) {
        console.error(`❌ /${interaction.commandName}:`, err);
        const r = { content: '⚠️ Terjadi error. Coba lagi nanti.', ephemeral: true };
        if (interaction.replied || interaction.deferred) await interaction.followUp(r);
        else await interaction.reply(r);
      }
      return;
    }
    if (interaction.isButton()) {
      const [action] = interaction.customId.split(':');
      if (action === 'ticket_open')  return require('../modules/ticketing').handleOpen(interaction, client);
      if (action === 'ticket_claim') return require('../modules/ticketing').handleClaim(interaction, client);
      if (action === 'ticket_close') return require('../modules/ticketing').handleClose(interaction, client);
      if (action === 'selfrole')     return require('../modules/selfRole').handleButton(interaction, client);
      if (action === 'verify_member') return require('../modules/verification').handleVerificationButton(interaction);
      if (action === 'job_status' || action === 'job_claim') return require('../commands/jobs').handleJobButton(interaction);
    }


  },
};
