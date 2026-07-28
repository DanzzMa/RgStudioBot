// src/events/ready.js
module.exports = {
  name: 'ready', once: true,
  execute(client) {
    console.log(`\n🎬 StudioBot online: ${client.user.tag}`);
    console.log(`🌐 Dashboard: http://localhost:${process.env.DASHBOARD_PORT || 3000}\n`);
    client.user.setActivity('studio | /help', { type: 3 });
  },
};
