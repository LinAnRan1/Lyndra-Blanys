// upswgc: status grup (group story) untuk Lyndrā-Blanys.
//
// BAGIAN A  = fungsi mandiri yang bisa langsung dipakai dari handler/eval (cuma butuh `sock`).
// BAGIAN B+ = kode asli di dalam library (disalin apa adanya) sebagai referensi.
//
// Pakai:   await upswgc(sock, groupJid, { text: 'halo' })
//          await upswgc(sock, groupJid, { image: { url: './a.jpg' }, caption: 'foto' })
//          await upswgc(sock, groupJid, { audio: { url: './a.ogg' }, mimetype: 'audio/ogg; codecs=opus' })

import { generateWAMessageContent, generateMessageID, isJidGroup } from 'lyndra-blanys'

// ═════════════════ BAGIAN A: fungsi mandiri ═════════════════
export async function upswgc(sock, jid, content) {
  if (!isJidGroup(jid)) throw new Error('JID harus grup (@g.us)')

  let inner
  if (content.message) {
    inner = content.message // pesan proto yang sudah jadi
  } else {
    // voice note status butuh ptt + waveform + warna latar, kalau tidak viewer bilang "versi tidak didukung"
    const isAudio = !!content.audio
    const input = isAudio ? { ...content, ptt: typeof content.ptt === 'boolean' ? content.ptt : true } : content
    const built = await generateWAMessageContent(input, {
      upload: sock.waUploadToServer,
      ...(isAudio && input.ptt
        ? { backgroundColor: content.backgroundColor || '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0') }
        : {})
    })
    inner = built.message || built
  }

  const key = Object.keys(inner).find(k => inner[k] && typeof inner[k] === 'object')
  if (key) {
    const ctx = (inner[key].contextInfo = inner[key].contextInfo || {})
    ctx.isGroupStatus = true
    if (!ctx.statusSourceType) {
      if (inner.imageMessage) ctx.statusSourceType = 0
      else if (inner.videoMessage) ctx.statusSourceType = 1
      else if (inner.audioMessage) ctx.statusSourceType = 3
      else if (inner.extendedTextMessage) ctx.statusSourceType = 4
    }
  }

  // relayMessage menambahkan <meta is_group_status="true"/> dan mediatype sendiri
  return sock.relayMessage(jid, { groupStatusMessageV2: { message: inner } }, { messageId: generateMessageID() })
}

// ═════════════════ BAGIAN B+: referensi kode asli di library ═════════════════

// ─────────────────────────────────────────────────────────────────────────────
// 1) src/Socket/messages-send.ts  → fungsi yang kamu panggil: sock.swgc(jid, content)
// ─────────────────────────────────────────────────────────────────────────────
/*
swgc: async (jid, content, _options = {}) => {
    if (!isJidGroup(jid)) {
        throw new Boom('JID must be a group', { statusCode: 400 })
    }
    return richApi.handleGroupStory({ groupStatusMessage: content }, jid, null)
},
*/

// ─────────────────────────────────────────────────────────────────────────────
// 2) src/Socket/dugong.js  → isi fungsinya (membangun dan membungkus pesan)
// ─────────────────────────────────────────────────────────────────────────────
/*
// bagian dari class (memakai generateWAMessageContent, generateMessageID, this.waUploadToServer, this.relayMessage)
  async handleGroupStory(content, jid, _quoted, options = {}) {
    const storyData = content.groupStatusMessage;
    let waMsgContent;
    if (storyData.message) {
      waMsgContent = storyData;
    } else {
      // a status voice note needs ptt, a waveform and a background colour; without them the viewer only shows
      // "your WhatsApp version does not support this status" (same defaults as sendStatusWhatsApp)
      const isAudio = !!storyData.audio;
      const input = isAudio
        ? { ...storyData, ptt: typeof storyData.ptt === "boolean" ? storyData.ptt : true }
        : storyData;
      waMsgContent = await generateWAMessageContent(input, {
        upload: this.waUploadToServer,
        ...(isAudio && input.ptt
          ? { backgroundColor: storyData.backgroundColor || "#" + Math.floor(Math.random() * 16777215).toString(16).padStart(6, "0") }
          : {}),
      });
    }
    const innerMsg = waMsgContent.message || waMsgContent;
    const msgKey = Object.keys(innerMsg).find(
      (k) => innerMsg[k] && typeof innerMsg[k] === "object",
    );
    if (msgKey) {
      innerMsg[msgKey].contextInfo = innerMsg[msgKey].contextInfo || {};
      innerMsg[msgKey].contextInfo.isGroupStatus = true;
      if (!innerMsg[msgKey].contextInfo.statusSourceType) {
        if (innerMsg.imageMessage)
          innerMsg[msgKey].contextInfo.statusSourceType = 0;
        else if (innerMsg.videoMessage)
          innerMsg[msgKey].contextInfo.statusSourceType = 1;
        else if (innerMsg.audioMessage)
          innerMsg[msgKey].contextInfo.statusSourceType = 3;
        else if (innerMsg.extendedTextMessage)
          innerMsg[msgKey].contextInfo.statusSourceType = 4;
      }
    }
    const finalMsg = {
      groupStatusMessageV2: {
        message: innerMsg,
      },
    };
    return await this.relayMessage(jid, finalMsg, {
      messageId: generateMessageID(),
    });
  }
*/

// ─────────────────────────────────────────────────────────────────────────────
// 3) src/Socket/messages-send.ts  → di dalam relayMessage: bagian yang khusus status grup
// ─────────────────────────────────────────────────────────────────────────────
/*
			// A group status wraps the real media inside groupStatusMessageV2, so the
			// media type has to be read from the inner message or the stanza is sent without it.
			const mediaType = forcedMediaType ?? getMediaType(
				message.groupStatusMessageV2 || message.audioStickerMessage
					? (normalizeMessageContent(message) ?? message)
					: message
			)

			// a group status is the same message wrapped in groupStatusMessage(V2); the client only treats it as a
			// group status when the stanza carries <meta is_group_status="true">
			if (
				(message.groupStatusMessage || message.groupStatusMessageV2) &&
				!additionalNodes?.some(n => n.tag === 'meta' && n.attrs?.is_group_status)
			) {
				binaryNodeContent.push({ tag: 'meta', attrs: { is_group_status: 'true' } })
			}
*/

// ─────────────────────────────────────────────────────────────────────────────
// 4) src/Utils/messages-extra.js  → cara kedua: sendMessage(jid, { ..., groupStatus: true })
// ─────────────────────────────────────────────────────────────────────────────
/*
    if (hasOptionalProperty(message, 'groupStatus') && !!message.groupStatus) {
        const messageType = Object.keys(m)[0];
        const key = m[messageType];
        if ('contextInfo' in key && !!key.contextInfo) {
            key.contextInfo.isGroupStatus = message.groupStatus;
        }
        else if (key) {
            key.contextInfo = {
                isGroupStatus: message.groupStatus
            };
        }
        m = { groupStatusMessageV2: { message: m } };
        delete message.groupStatus;
    }
*/
