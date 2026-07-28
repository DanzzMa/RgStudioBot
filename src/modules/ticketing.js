const fs   = require('fs');
const path = require('path');
const { createZipBuffer } = require('../utils/zip');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  ChannelType, PermissionFlagsBits, AttachmentBuilder,
} = require('discord.js');
const { getSettings, ticketStmt } = require('../database');

// ─── TRANSCRIPT BUILDER ───────────────────────────────────────────────────────
async function buildTranscript(channel, ticket) {
  let messages = [];
  let lastId   = null;

  // Fetch semua pesan (loop karena Discord max 100 per request)
  while (true) {
    const opts = { limit: 100 };
    if (lastId) opts.before = lastId;
    const batch = await channel.messages.fetch(opts);
    if (!batch.size) break;
    messages = messages.concat([...batch.values()]);
    lastId = batch.last().id;
    if (batch.size < 100) break;
  }

  messages.reverse(); // urut dari lama ke baru

  const openedAt = new Date(ticket.created_at * 1000).toLocaleString('id-ID');
  const closedAt = new Date().toLocaleString('id-ID');

  const rows = messages.map(m => {
    const time    = new Date(m.createdTimestamp).toLocaleString('id-ID');
    const isBot   = m.author.bot;
    const avatar  = m.author.displayAvatarURL ? m.author.displayAvatarURL({ size: 64, extension: 'png' }) : 'https://cdn.discordapp.com/embed/avatars/0.png';
    const safe    = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

    let content = '';
    if (m.content) {
      content = `<div class="text">${safe(m.content)}</div>`;
    }

    // Embeds
    if (m.embeds && m.embeds.length > 0) {
      content += m.embeds.map(e => {
        let embedHtml = `<div class="embed-block">`;
        if (e.title) embedHtml += `<div class="embed-title">📌 ${safe(e.title)}</div>`;
        if (e.description) embedHtml += `<div class="embed-desc">${safe(e.description)}</div>`;
        if (e.image && e.image.url) {
          const imgUrl = e.image.url;
          const fileName = imgUrl.split('/').pop().split('?')[0] || 'gambar.png';
          embedHtml += `
            <div class="img-box">
              <a href="${imgUrl}" target="_blank" rel="noopener noreferrer" class="img-btn">
                🖼️ Buka Link Gambar: ${safe(fileName)} ↗
              </a>
              <br>
              <a href="${imgUrl}" target="_blank" rel="noopener noreferrer">
                <img src="${imgUrl}" class="msg-img" alt="Embed Image" onerror="this.style.display='none'">
              </a>
            </div>`;
        }
        embedHtml += `</div>`;
        return embedHtml;
      }).join('');
    }

    // Attachments
    let attachmentsHtml = '';
    if (m.attachments && m.attachments.size > 0) {
      attachmentsHtml = [...m.attachments.values()].map(a => {
        const isImg = (a.contentType && a.contentType.startsWith('image/')) ||
                      /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(a.name);
        if (isImg) {
          return `
            <div class="img-box">
              <a href="${a.url}" target="_blank" rel="noopener noreferrer" class="img-btn">
                🖼️ Buka / Unduh Gambar (${safe(a.name)}) ↗
              </a>
              <br>
              <a href="${a.url}" target="_blank" rel="noopener noreferrer">
                <img src="${a.url}" class="msg-img" alt="${safe(a.name)}" onerror="this.style.display='none'">
              </a>
            </div>`;
        } else {
          return `
            <div class="file-box">
              📎 <a href="${a.url}" target="_blank" rel="noopener noreferrer" class="file-btn">
                Unduh File: ${safe(a.name)} ↗
              </a>
            </div>`;
        }
      }).join('');
    }

    if (!content && !attachmentsHtml) {
      content = `<div class="text muted">[Pesan Sistem]</div>`;
    }

    return `
    <div class="msg${isBot ? ' bot' : ''}">
      <img class="avatar" src="${avatar}" onerror="this.onerror=null;this.src='https://cdn.discordapp.com/embed/avatars/0.png'" alt="">
      <div class="bubble">
        <div class="meta">
          <span class="name ${isBot ? 'bot-name' : 'user-name'}">${safe(m.author.tag)}</span>
          ${isBot ? '<span class="bot-tag">BOT</span>' : ''}
          <span class="time">${time}</span>
        </div>
        ${content}
        ${attachmentsHtml}
      </div>
    </div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="id"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Transcript Ticket #${ticket.id}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0b0c10;color:#e5e7eb;padding:1.5rem;max-width:920px;margin:0 auto;line-height:1.5}
.header{background:linear-gradient(135deg, #1f2833 0%, #0b0c10 100%);border:1px solid #384252;border-radius:14px;padding:1.5rem;margin-bottom:1.5rem;box-shadow:0 4px 20px rgba(0,0,0,0.4)}
.header h1{font-size:1.3rem;color:#fff;margin-bottom:.85rem;display:flex;align-items:center;gap:.5rem}
.meta-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.75rem;font-size:.85rem;color:#9ca3af;background:rgba(0,0,0,0.2);padding:1rem;border-radius:10px}
.meta-grid b{color:#66fcf1;display:block;margin-bottom:.2rem;font-size:.78rem;text-transform:uppercase;letter-spacing:.05em}
.messages{display:flex;flex-direction:column;gap:.75rem}
.msg{display:flex;gap:.85rem;align-items:flex-start}
.avatar{width:38px;height:38px;border-radius:50%;flex-shrink:0;margin-top:2px;border:1px solid #384252}
.bubble{background:#1f2833;border:1px solid #2d3748;border-radius:12px;padding:.75rem 1.1rem;flex:1;box-shadow:0 2px 8px rgba(0,0,0,0.2)}
.meta{display:flex;align-items:center;gap:.6rem;margin-bottom:.4rem}
.name{font-weight:600;font-size:.88rem}
.user-name{color:#60a5fa}
.bot-name{color:#c4b5fd}
.bot-tag{background:#7c3aed;color:#fff;font-size:.65rem;font-weight:700;padding:.1rem .35rem;border-radius:4px;text-transform:uppercase}
.time{font-size:.73rem;color:#718096;margin-left:auto}
.text{font-size:.92rem;color:#e2e8f0;white-space:pre-wrap;word-break:break-word}
.muted{color:#718096;font-style:italic}
.embed-block{background:#141c24;border-left:4px solid #7c3aed;padding:.6rem .9rem;border-radius:6px;font-size:.88rem;margin-top:.5rem}
.embed-title{font-weight:700;color:#c4b5fd;margin-bottom:.3rem}
.embed-desc{color:#cbd5e1}
.img-box{margin-top:.6rem}
.img-btn{display:inline-flex;align-items:center;gap:.4rem;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#ffffff !important;font-weight:600;font-size:.82rem;padding:.45rem .85rem;border-radius:8px;text-decoration:none !important;box-shadow:0 2px 6px rgba(99,102,241,0.3);transition:opacity .2s}
.img-btn:hover{opacity:.9}
.msg-img{max-width:100%;max-height:360px;border-radius:10px;border:1px solid #384252;margin-top:.5rem;display:block;box-shadow:0 4px 12px rgba(0,0,0,0.3)}
.file-box{margin-top:.4rem}
.file-btn{color:#38bdf8;font-size:.84rem;text-decoration:none;font-weight:500}
.file-btn:hover{text-decoration:underline}
.footer{text-align:center;margin-top:2.5rem;padding-top:1.25rem;border-top:1px solid #2d3748;font-size:.78rem;color:#64748b}
</style></head>
<body>
<div class="header">
  <h1>🎟️ Transcript Ticket #${ticket.id}</h1>
  <div class="meta-grid">
    <div><b>User ID Pelanggan</b><code>${ticket.user_id}</code></div>
    <div><b>Total Pesan</b>${messages.length} pesan</div>
    <div><b>Waktu Dibuka</b>${openedAt}</div>
    <div><b>Waktu Ditutup</b>${closedAt}</div>
  </div>
</div>
<div class="messages">
${rows}
</div>
<div class="footer">Transcript resmi dikelola oleh StudioBot • Buka link gambar di atas jika pratinjau gambar terhalang CDN</div>
</body></html>`;
}


// ─── OPEN ─────────────────────────────────────────────────────────────────────
async function handleOpen(interaction, client) {
  await interaction.deferReply({ ephemeral: true });
  const cfg = getSettings(interaction.guild.id);

  const existing = ticketStmt.count.get(interaction.guild.id, interaction.user.id);
  if (existing.n >= 1) {
    return interaction.editReply({ content: '❌ Kamu sudah punya ticket yang terbuka! Selesaikan dulu sebelum membuka yang baru.' });
  }

  const ticketName = `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g,'')}-${Date.now().toString().slice(-4)}`;

  const overwrites = [
    { id: interaction.guild.id, deny:  [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id,  allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
    { id: client.user.id,       allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels] },
  ];
  if (cfg.ticket_support_role) {
    overwrites.push({
      id: cfg.ticket_support_role,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
    });
  }

  const channel = await interaction.guild.channels.create({
    name: ticketName,
    type: ChannelType.GuildText,
    parent: cfg.ticket_category || null,
    permissionOverwrites: overwrites,
  });

  ticketStmt.insert.run(interaction.guild.id, channel.id, interaction.user.id, 'Ticket baru');

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('🎟️ Ticket Dibuka')
    .setDescription(`Halo <@${interaction.user.id}>! Tim support akan segera membantu kamu.\n\nJelaskan keperluanmu di sini.`)
    .setFooter({ text: 'Saat ticket ditutup, transcript chat akan dikirim ke DM kamu.' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_claim').setLabel('✋ Claim').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ticket_close').setLabel('🔒 Tutup Ticket').setStyle(ButtonStyle.Danger),
  );

  await channel.send({
    content: `<@${interaction.user.id}>${cfg.ticket_support_role ? ` <@&${cfg.ticket_support_role}>` : ''}`,
    embeds: [embed],
    components: [row],
  });

  if (cfg.ticket_log_ch) {
    const logCh = interaction.guild.channels.cache.get(cfg.ticket_log_ch);
    if (logCh) logCh.send({ embeds: [new EmbedBuilder()
      .setColor(0x5865F2).setTitle('🎟️ Ticket Dibuka')
      .addFields(
        { name: 'User',    value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Channel', value: `<#${channel.id}>`,          inline: true },
      ).setTimestamp()
    ]}).catch(() => {});
  }

  await interaction.editReply({ content: `✅ Ticket dibuat: <#${channel.id}>` });
}

// ─── CLAIM ────────────────────────────────────────────────────────────────────
async function handleClaim(interaction, client) {
  const cfg    = getSettings(interaction.guild.id);
  const ticket = ticketStmt.byCh.get(interaction.channel.id);
  if (!ticket) return interaction.reply({ content: '❌ Ticket tidak ditemukan.', ephemeral: true });

  const isSupport = cfg.ticket_support_role
    ? interaction.member.roles.cache.has(cfg.ticket_support_role) || interaction.member.permissions.has(PermissionFlagsBits.Administrator)
    : interaction.member.permissions.has(PermissionFlagsBits.Administrator);

  if (!isSupport) return interaction.reply({ content: '❌ Hanya support team yang bisa claim ticket.', ephemeral: true });

  ticketStmt.claim.run(interaction.user.id, interaction.channel.id);
  await interaction.reply({ embeds: [new EmbedBuilder()
    .setColor(0x57F287)
    .setDescription(`✋ Ticket di-claim oleh <@${interaction.user.id}>`)
  ]});
}

// ─── CLOSE ────────────────────────────────────────────────────────────────────
async function handleClose(interaction, client) {
  const cfg    = getSettings(interaction.guild.id);
  const ticket = ticketStmt.byCh.get(interaction.channel.id);
  if (!ticket) return interaction.reply({ content: '❌ Ticket tidak ditemukan.', ephemeral: true });

  await interaction.reply({ embeds: [new EmbedBuilder()
    .setColor(0xED4245)
    .setDescription('🔒 Membuat transcript dan menutup ticket...')
  ]});

  ticketStmt.close.run(interaction.channel.id);

  // ── Buat transcript HTML ──────────────────────────────────────────────────
  let transcriptHtml = null;
  try {
    transcriptHtml = await buildTranscript(interaction.channel, ticket);
  } catch (err) {
    console.error('❌ Gagal buat transcript:', err.message);
  }

  // ── Simpan backup HTML di disk server ────────────────────────────────────
  if (transcriptHtml) {
    try {
      const dir = path.join(__dirname, '..', '..', 'data', 'transcripts');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const filename = `transcript-ticket-${ticket.id}-${Date.now()}.html`;
      fs.writeFileSync(path.join(dir, filename), transcriptHtml, 'utf-8');
      console.log(`💾 Transcript lokal disimpan: ${filename}`);
    } catch (err) {
      console.error('❌ Gagal simpan transcript lokal:', err.message);
    }
  }

  const port = process.env.DASHBOARD_PORT || 3000;
  const baseUrl = process.env.DASHBOARD_URL || `http://localhost:${port}`;
  const transcriptUrl = `${baseUrl}/transcript/${ticket.id}`;

  const linkRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('🌐 Buka Transcript Ticket')
      .setStyle(ButtonStyle.Link)
      .setURL(transcriptUrl)
  );

  const closedEmbed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('🔒 Ticket Ditutup')
    .setDescription(`🌐 **[Klik di sini untuk melihat Transcript Percakapan](${transcriptUrl})**`)
    .addFields(
      { name: '🎟️ Ticket ID',    value: `#${ticket.id}`,              inline: true },
      { name: '👤 Pelanggan',    value: `<@${ticket.user_id}>`,       inline: true },
      { name: '🔒 Ditutup oleh', value: `<@${interaction.user.id}>`,  inline: true },
      { name: '📅 Waktu',        value: new Date().toLocaleString('id-ID'), inline: false },
    )
    .setFooter({ text: 'Klik tombol di bawah untuk membuka riwayat percakapan' })
    .setTimestamp();

  // ── 1. Kirim ke log channel (untuk admin/staff) ───────────────────────────
  if (cfg.ticket_log_ch) {
    const logCh = interaction.guild.channels.cache.get(cfg.ticket_log_ch);
    if (logCh) {
      const files = [];
      if (transcriptHtml) {
        const transcriptBuffer = Buffer.from(transcriptHtml, 'utf-8');
        if (transcriptBuffer.length <= 8 * 1024 * 1024) {
          files.push(new AttachmentBuilder(transcriptBuffer, { name: `transcript-ticket-${ticket.id}.html` }));
        } else {
          const zipBuf = createZipBuffer(`transcript-ticket-${ticket.id}.html`, transcriptHtml);
          files.push(new AttachmentBuilder(zipBuf, { name: `transcript-ticket-${ticket.id}.zip` }));
        }
      }
      await logCh.send({
        embeds: [closedEmbed],
        components: [linkRow],
        files,
      }).catch(() => {});
    }
  }

  // ── 2. Kirim ke DM pelanggan ──────────────────────────────────────────────
  if (cfg.ticket_transcript_dm !== 0) {
    try {
      const user = await client.users.fetch(ticket.user_id);
      const dmEmbed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📄 Transcript Ticket Kamu')
        .setDescription(
          `Ticket **#${ticket.id}** di server **${interaction.guild.name}** sudah ditutup.\n\n` +
          `🌐 **[Klik di sini untuk membuka Transcript Percakapan](${transcriptUrl})**\n\n` +
          `*Riwayat percakapan lengkap dapat langsung kamu lihat di browser.*`
        )
        .addFields(
          { name: '🔒 Ditutup oleh', value: interaction.user.tag,              inline: true },
          { name: '📅 Waktu',        value: new Date().toLocaleString('id-ID'), inline: true },
        )
        .setTimestamp();

      await user.send({
        embeds: [dmEmbed],
        components: [linkRow],
      }).catch(() => {
        console.log(`ℹ️ DM ke user ${ticket.user_id} gagal (DM mungkin dinonaktifkan).`);
      });
    } catch (err) {
      console.error('❌ Gagal kirim DM transcript:', err.message);
    }
  }

  // ── 3. Kirim ke DM Owner Server ──────────────────────────────────────────
  if (cfg.ticket_backup_owner !== 0) {
    try {
      const owner = await interaction.guild.fetchOwner();
      if (owner && owner.id !== ticket.user_id) {
        const ownerEmbed = new EmbedBuilder()
          .setColor(0x7289DA)
          .setTitle('👑 Backup Transcript Ticket (Server Owner)')
          .setDescription(
            `Ticket **#${ticket.id}** di server **${interaction.guild.name}** telah ditutup.\n\n` +
            `🌐 **[Klik di sini untuk membuka Transcript Percakapan](${transcriptUrl})**`
          )
          .addFields(
            { name: '👤 Pelanggan',    value: `<@${ticket.user_id}>`, inline: true },
            { name: '🔒 Ditutup oleh', value: interaction.user.tag,   inline: true },
            { name: '📅 Waktu',        value: new Date().toLocaleString('id-ID'), inline: false },
          )
          .setTimestamp();

        await owner.send({
          embeds: [ownerEmbed],
          components: [linkRow],
        }).catch(() => {
          console.log(`ℹ️ DM backup ke Server Owner (${owner.user.tag}) gagal (DM dinonaktifkan).`);
        });
      }
    } catch (err) {
      console.error('❌ Gagal kirim DM backup transcript ke Owner:', err.message);
    }
  }

  // ── 4. Kirim backup database ke channel yang disetting (jika diaktifkan) ──
  try {
    if (cfg.auto_backup_db && cfg.db_backup_ch) {
      const dbPath = path.join(__dirname, '..', '..', 'data', 'studiobot.db');
      if (fs.existsSync(dbPath)) {
        const dbBuf = fs.readFileSync(dbPath);
        const dbFiles = [];
        if (dbBuf.length <= 8 * 1024 * 1024) {
          dbFiles.push(new AttachmentBuilder(dbBuf, { name: 'studiobot.db' }));
        } else {
          const zbuf = createZipBuffer('studiobot.db', dbBuf);
          dbFiles.push(new AttachmentBuilder(zbuf, { name: 'studiobot-db.zip' }));
        }
        const dbEmbed = new EmbedBuilder().setColor(0x7289DA).setTitle('💾 Backup Database').setDescription(`Backup database server untuk ticket #${ticket.id}`);
        const backupCh = interaction.guild.channels.cache.get(cfg.db_backup_ch);
        if (backupCh) await backupCh.send({ embeds: [dbEmbed], files: dbFiles }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('❌ Gagal kirim DB backup:', err.message);
  }


  // ── 4. Hapus channel setelah 5 detik ─────────────────────────────────────
  setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
}


module.exports = { handleOpen, handleClaim, handleClose };
