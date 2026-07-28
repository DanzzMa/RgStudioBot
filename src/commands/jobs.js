// src/commands/jobs.js
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { hasAccess, noAccessEmbed } = require('../utils/access');
const { jobStmt } = require('../database');

const STATUS = {
  queue: { label: '⏳ Antrian', color: 0x5865F2, btnStyle: ButtonStyle.Primary },
  take:  { label: '🎬 Take Video', color: 0xD85A30, btnStyle: ButtonStyle.Danger },
  edit:  { label: '✂️ Process Edit', color: 0xBA7517, btnStyle: ButtonStyle.Warning },
  done:  { label: '✅ Selesai', color: 0x57F287, btnStyle: ButtonStyle.Success }
};

function buildJobEmbedAndButtons(job) {
  const s = STATUS[job.status] || STATUS.queue;
  
  const embed = new EmbedBuilder()
    .setColor(s.color)
    .setTitle(`📋 Pekerjaan #${job.id}: ${job.judul}`)
    .addFields(
      { name: '👤 Client',              value: job.client,                            inline: true },
      { name: '📌 Status',              value: s.label,                               inline: true },
      { name: '👷 Worker / Pic',        value: job.assigned_to ? `<@${job.assigned_to}>` : '_Belum diklaim_', inline: true },
      { name: '📅 Tenggat (Deadline)',  value: job.deadline || '_Tdk ada_',            inline: true },
      { name: '💰 Biaya / Budget',      value: job.price || '_Tdk ada_',               inline: true },
    )
    .setFooter({ text: `StudioBot Job Tracker • ID #${job.id}` })
    .setTimestamp();

  if (job.deskripsi) {
    embed.setDescription(`📝 **Deskripsi:**\n${job.deskripsi}`);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`job_status:${job.id}:queue`).setLabel('⏳ Antrian').setStyle(job.status === 'queue' ? ButtonStyle.Secondary : ButtonStyle.Primary).setDisabled(job.status === 'queue'),
    new ButtonBuilder().setCustomId(`job_status:${job.id}:take`).setLabel('🎬 Take').setStyle(job.status === 'take' ? ButtonStyle.Secondary : ButtonStyle.Danger).setDisabled(job.status === 'take'),
    new ButtonBuilder().setCustomId(`job_status:${job.id}:edit`).setLabel('✂️ Edit').setStyle(job.status === 'edit' ? ButtonStyle.Secondary : ButtonStyle.Warning).setDisabled(job.status === 'edit'),
    new ButtonBuilder().setCustomId(`job_status:${job.id}:done`).setLabel('✅ Selesai').setStyle(job.status === 'done' ? ButtonStyle.Secondary : ButtonStyle.Success).setDisabled(job.status === 'done'),
    new ButtonBuilder().setCustomId(`job_claim:${job.id}`).setLabel('🙋 Claim Job').setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

async function handleJobButton(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[0];
  const jobId  = parseInt(parts[1], 10);
  const target = parts[2];
  const gid    = interaction.guild.id;

  const job = jobStmt.byId.get(jobId, gid);
  if (!job) {
    return interaction.reply({ content: `❌ Job #${jobId} tidak ditemukan.`, ephemeral: true });
  }

  if (action === 'job_status') {
    jobStmt.updateStatus.run(target, jobId, gid);
    const updated = jobStmt.byId.get(jobId, gid);
    const render = buildJobEmbedAndButtons(updated);

    if (interaction.message) {
      await interaction.update(render).catch(() => {});
    } else {
      await interaction.reply({ ...render, ephemeral: true });
    }
    return;
  }

  if (action === 'job_claim') {
    jobStmt.claim.run(interaction.user.id, jobId, gid);
    const updated = jobStmt.byId.get(jobId, gid);
    const render = buildJobEmbedAndButtons(updated);

    if (interaction.message) {
      await interaction.update(render).catch(() => {});
    } else {
      await interaction.reply({ content: `✅ Kamu berhasil mengambil job **#${jobId}**!`, ephemeral: true });
    }
    return;
  }
}

module.exports = {
  buildJobEmbedAndButtons,
  handleJobButton,
  data: new SlashCommandBuilder()
    .setName('job')
    .setDescription('Manajemen & pelacakan alur kerja studio (Job Tracker)')
    .addSubcommand(s =>
      s
        .setName('tambah')
        .setDescription('Tambah pekerjaan studio baru')
        .addStringOption(o => o.setName('client').setDescription('Nama pelanggan/client').setRequired(true))
        .addStringOption(o => o.setName('judul').setDescription('Judul proyek/video').setRequired(true))
        .addStringOption(o => o.setName('status').setDescription('Status pekerjaan').setRequired(true).addChoices(
          { name: '⏳ Antrian', value: 'queue' },
          { name: '🎬 Take Video', value: 'take' },
          { name: '✂️ Process Edit', value: 'edit' },
          { name: '✅ Selesai', value: 'done' }
        ))
        .addStringOption(o => o.setName('deskripsi').setDescription('Deskripsi detail pekerjaan'))
        .addUserOption(o => o.setName('worker').setDescription('Staff penanggung jawab/editor'))
        .addStringOption(o => o.setName('deadline').setDescription('Tenggat waktu (contoh: 25 Juli 2026)'))
        .addStringOption(o => o.setName('biaya').setDescription('Biaya / budget (contoh: Rp 500.000)'))
    )
    .addSubcommand(s =>
      s
        .setName('detail')
        .setDescription('Lihat detail job lengkap dengan tombol ubah status')
        .addIntegerOption(o => o.setName('id').setDescription('ID Job').setRequired(true))
    )
    .addSubcommand(s =>
      s
        .setName('daftar')
        .setDescription('Daftar semua pekerjaan studio')
        .addStringOption(o => o.setName('filter').setDescription('Filter status').addChoices(
          { name: 'Semua Status', value: 'all' },
          { name: '⏳ Antrian', value: 'queue' },
          { name: '🎬 Take Video', value: 'take' },
          { name: '✂️ Process Edit', value: 'edit' },
          { name: '✅ Selesai', value: 'done' }
        ))
    )
    .addSubcommand(s =>
      s
        .setName('update')
        .setDescription('Update status pekerjaan')
        .addIntegerOption(o => o.setName('id').setDescription('ID Job').setRequired(true))
        .addStringOption(o => o.setName('status').setDescription('Status baru').setRequired(true).addChoices(
          { name: '⏳ Antrian', value: 'queue' },
          { name: '🎬 Take Video', value: 'take' },
          { name: '✂️ Process Edit', value: 'edit' },
          { name: '✅ Selesai', value: 'done' }
        ))
    )
    .addSubcommand(s =>
      s
        .setName('claim')
        .setDescription('Ambil tanggung jawab pengerjaan job')
        .addIntegerOption(o => o.setName('id').setDescription('ID Job').setRequired(true))
    )
    .addSubcommand(s =>
      s
        .setName('hapus')
        .setDescription('Hapus pekerjaan dari sistem')
        .addIntegerOption(o => o.setName('id').setDescription('ID Job').setRequired(true))
    )
    .addSubcommand(s =>
      s
        .setName('ringkasan')
        .setDescription('Statistik ringkasan alur pekerjaan studio')
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const gid = interaction.guild.id;

    if (!hasAccess(interaction.member, ['daftar', 'detail', 'ringkasan', 'claim'].includes(sub) ? 'staff' : 'admin')) {
      return interaction.reply({ embeds: [noAccessEmbed()], ephemeral: true });
    }

    if (sub === 'tambah') {
      const client = interaction.options.getString('client');
      const judul = interaction.options.getString('judul');
      const status = interaction.options.getString('status');
      const deskripsi = interaction.options.getString('deskripsi') || '';
      const workerUser = interaction.options.getUser('worker');
      const deadline = interaction.options.getString('deadline') || '';
      const price = interaction.options.getString('biaya') || '';
      const assignedTo = workerUser ? workerUser.id : '';

      const res = jobStmt.insert.run(gid, client, judul, status, deskripsi, assignedTo, deadline, price);
      const job = jobStmt.byId.get(res.lastInsertRowid, gid);

      return interaction.reply(buildJobEmbedAndButtons(job));
    }

    if (sub === 'detail') {
      const id = interaction.options.getInteger('id');
      const job = jobStmt.byId.get(id, gid);
      if (!job) return interaction.reply({ content: `❌ Job #${id} tidak ditemukan.`, ephemeral: true });
      return interaction.reply(buildJobEmbedAndButtons(job));
    }

    if (sub === 'daftar') {
      const filter = interaction.options.getString('filter') || 'all';
      const list = filter === 'all' ? jobStmt.all.all(gid) : jobStmt.byStatus.all(gid, filter);

      if (!list.length) {
        return interaction.reply({
          embeds: [new EmbedBuilder().setColor(0x5865F2).setTitle('📋 Job Tracker Studio').setDescription('_Belum ada pekerjaan yang terdaftar._')],
          ephemeral: true
        });
      }

      const embeds = list.slice(0, 10).map(j => {
        const s = STATUS[j.status] || STATUS.queue;
        return new EmbedBuilder()
          .setColor(s.color)
          .setTitle(`#${j.id}: ${j.judul}`)
          .setDescription(`👤 **Client:** ${j.client} • 📌 **Status:** ${s.label}\n👷 **Worker:** ${j.assigned_to ? `<@${j.assigned_to}>` : '_Unassigned_'}${j.deadline ? ` • 📅 **Tenggat:** ${j.deadline}` : ''}`)
          .setTimestamp();
      });

      return interaction.reply({ embeds });
    }

    if (sub === 'update') {
      const id = interaction.options.getInteger('id');
      const status = interaction.options.getString('status');
      const job = jobStmt.byId.get(id, gid);

      if (!job) return interaction.reply({ content: `❌ Job #${id} tidak ditemukan.`, ephemeral: true });

      jobStmt.updateStatus.run(status, id, gid);
      const updated = jobStmt.byId.get(id, gid);

      return interaction.reply(buildJobEmbedAndButtons(updated));
    }

    if (sub === 'claim') {
      const id = interaction.options.getInteger('id');
      const job = jobStmt.byId.get(id, gid);

      if (!job) return interaction.reply({ content: `❌ Job #${id} tidak ditemukan.`, ephemeral: true });

      jobStmt.claim.run(interaction.user.id, id, gid);
      const updated = jobStmt.byId.get(id, gid);

      return interaction.reply(buildJobEmbedAndButtons(updated));
    }

    if (sub === 'hapus') {
      const id = interaction.options.getInteger('id');
      const job = jobStmt.byId.get(id, gid);
      if (!job) return interaction.reply({ content: `❌ Job #${id} tidak ditemukan.`, ephemeral: true });

      jobStmt.delete.run(id, gid);
      return interaction.reply({ content: `🗑️ Job **#${id} (${job.judul})** telah dihapus.` });
    }

    if (sub === 'ringkasan') {
      const rows = jobStmt.stats.all(gid);
      const s = { queue: 0, take: 0, edit: 0, done: 0 };
      rows.forEach(r => { s[r.status] = r.total; });

      const total = s.queue + s.take + s.edit + s.done;
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📊 Ringkasan Kanban Job Tracker')
        .addFields(
          { name: '⏳ Antrian',      value: `**${s.queue}** job`, inline: true },
          { name: '🎬 Take Video',   value: `**${s.take}** job`,  inline: true },
          { name: '✂️ Process Edit', value: `**${s.edit}** job`,  inline: true },
          { name: '✅ Selesai',      value: `**${s.done}** job`,  inline: true },
          { name: '📦 Total Job',     value: `**${total}** job`,   inline: true },
        )
        .setFooter({ text: 'StudioBot Workflow Analytics' })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }
  },
};
