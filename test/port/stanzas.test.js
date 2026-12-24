// Lyndrā-Blanys: the stanzas the real socket produces for PN, LID, group, channel and status sends.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import https from 'node:https'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeHarness } from './helpers/net.js'
import { IMG } from './helpers/matrix.js'

const PN = '6281234567890@s.whatsapp.net'
const LID = '226663140991110@lid'
const OTHER_PN = '6287770000002@s.whatsapp.net'
const G_LID = '120363000000000001@g.us'
const G_PN = '120363000000000009@g.us'
const NL = '120363000000000002@newsletter'
const dev = (user, server, ...ids) => ids.map(device => ({ user, server, device }))

let h, tls, uploads = []
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lb-st-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' })
  tls = https.createServer({ key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }, (req, res) => {
    uploads.push(req.url); req.resume()
    req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ url: 'https://mmg.whatsapp.net/v/x', direct_path: '/v/x' })) })
  })
  await new Promise(r => tls.listen(0, '127.0.0.1', r))
  const host = `127.0.0.1:${tls.address().port}`
  h = await makeHarness({
    devices: {
      '6281234567890': dev('6281234567890', 's.whatsapp.net', 0),
      '226663140991110': dev('226663140991110', 'lid', 0, 2),
      '6285000000001': dev('6285000000001', 's.whatsapp.net', 0, 1, 5),
      '999000000001': dev('999000000001', 'lid', 0, 1, 5),
      '6287770000002': dev('6287770000002', 's.whatsapp.net', 0)
    },
    groups: {
      [G_LID]: { id: G_LID, subject: 'g', addressingMode: 'lid', owner: LID, participants: [{ id: LID, phoneNumber: PN, admin: 'admin' }, { id: '999000000001@lid', phoneNumber: '6285000000001@s.whatsapp.net' }] },
      [G_PN]: { id: G_PN, subject: 'gp', addressingMode: 'pn', owner: PN, participants: [{ id: PN, admin: 'admin' }, { id: '6285000000001@s.whatsapp.net' }] }
    },
    config: { customUploadHosts: [{ hostname: host }], fetchAgent: new https.Agent({ rejectUnauthorized: false }) },
    respond: n => n.attrs.xmlns === 'w:m' ? { tag: 'iq', attrs: { type: 'result' }, content: [{ tag: 'media_conn', attrs: { auth: 'AUTH', ttl: '300', max_buckets: '1' }, content: [{ tag: 'host', attrs: { hostname: host } }] }] } : undefined
  })
  await h.settle(150)
})
after(async () => { tls.closeAllConnections(); tls.close(); await h.close() })

const capture = async fn => { h.sent.length = 0; h.encrypted.length = 0; uploads.length = 0; await fn(); await h.settle(60); return h.messages() }
const one = async fn => { const m = await capture(fn); assert.equal(m.length, 1, `exactly one message stanza, got ${m.length}`); return m[0] }
const kids = (node, tag) => (Array.isArray(node.content) ? node.content : []).filter(c => c.tag === tag)
const recipients = node => kids(kids(node, 'participants')[0] || { content: [] }, 'to').map(t => t.attrs.jid).sort()

test('1:1 to a phone number: goes to that PN, fans out to its devices and our other devices, not our own', async () => {
  const m = await one(() => h.sock.sendMessage(PN, { text: 'halo' }))
  assert.equal(m.attrs.to, PN); assert.equal(m.attrs.type, 'text')
  assert.deepEqual(recipients(m), ['6281234567890@s.whatsapp.net', '6285000000001:5@s.whatsapp.net', '6285000000001@s.whatsapp.net'].sort())
  assert.ok(!recipients(m).some(j => j.includes(':1@')), 'the sending device is never a recipient')
})

test('1:1 to a LID: stays in the LID space and covers all LID devices', async () => {
  const m = await one(() => h.sock.sendMessage(LID, { text: 'halo' }))
  assert.equal(m.attrs.to, LID)
  assert.deepEqual(recipients(m), ['226663140991110:2@lid', '226663140991110@lid', '999000000001:5@lid', '999000000001@lid'].sort())
  assert.ok(recipients(m).every(j => j.endsWith('@lid')))
})

test('LID group: addressing_mode=lid, one sender-key enc, participants are LIDs only', async () => {
  const m = await one(() => h.sock.sendMessage(G_LID, { text: 'halo' }))
  assert.equal(m.attrs.addressing_mode, 'lid')
  assert.equal(kids(m, 'enc')[0].attrs.type, 'skmsg')
  assert.ok(h.encrypted.some(e => e.kind === 'group' && e.meId.startsWith('999000000001') && e.meId.endsWith('@lid')), 'sender key is owned by our LID: ' + JSON.stringify(h.encrypted.filter(e => e.kind === 'group')))
  assert.ok(recipients(m).length > 0 && recipients(m).every(j => j.endsWith('@lid')))
})

test('PN group: addressing_mode=pn and participants are PNs only', async () => {
  const m = await one(() => h.sock.sendMessage(G_PN, { text: 'halo' }))
  assert.equal(m.attrs.addressing_mode, 'pn')
  assert.ok(recipients(m).length > 0 && recipients(m).every(j => j.endsWith('@s.whatsapp.net')))
})

test('mentions in LID and PN form are carried inside the message, the stanza is unchanged', async () => {
  const m = await one(() => h.sock.sendMessage(G_LID, { text: '@a @b', mentions: [LID, PN] }))
  assert.equal(m.attrs.type, 'text'); assert.equal(m.attrs.addressing_mode, 'lid')
})

test('revoke, edit, pin, reaction, poll and member label carry the right attributes and meta nodes', async () => {
  assert.equal((await one(() => h.sock.sendMessage(PN, { delete: { remoteJid: PN, id: 'X1', fromMe: true } }))).attrs.edit, '7')
  assert.equal((await one(() => h.sock.sendMessage(G_LID, { delete: { remoteJid: G_LID, id: 'X1', fromMe: false, participant: LID } }))).attrs.edit, '8', 'admin revoke of someone else')
  assert.equal((await one(() => h.sock.sendMessage(PN, { text: 'baru', edit: { remoteJid: PN, id: 'X1', fromMe: true } }))).attrs.edit, '1')
  assert.equal((await one(() => h.sock.sendMessage(G_LID, { pin: { remoteJid: G_LID, id: 'M1', fromMe: false, participant: LID }, type: 1, time: 86400 }))).attrs.edit, '2')
  assert.equal((await one(() => h.sock.sendMessage(G_LID, { react: { text: '👍', key: { remoteJid: G_LID, id: 'M1', fromMe: false, participant: LID } } }))).attrs.type, 'reaction')
  const poll = await one(() => h.sock.sendMessage(G_LID, { poll: { name: 'q', values: ['a', 'b'], selectableCount: 1 } }))
  assert.equal(poll.attrs.type, 'poll'); assert.equal(kids(poll, 'meta')[0].attrs.polltype, 'creation')
  const label = await one(() => h.sock.updateMemberLabel(G_LID, 'Admin Kece'))
  assert.deepEqual(kids(label, 'meta')[0].attrs, { tag_reason: 'user_update', appdata: 'member_tag' })
})

test('channel text goes out as plaintext, no per-device encryption', async () => {
  const m = await one(() => h.sock.sendMessage(NL, { text: 'hi' }))
  assert.equal(m.attrs.to, NL); assert.equal(kids(m, 'plaintext').length, 1); assert.equal(kids(m, 'participants').length, 0)
  assert.deepEqual(h.encrypted, [])
})

test('channel image: uploads to /newsletter with server thumbnail and tags the plaintext mediatype', async () => {
  const m = await one(() => h.sock.sendMessage(NL, { image: IMG, caption: 'c' }))
  assert.match(uploads[0], /^\/newsletter\/newsletter-image\/.*server_thumb_gen=1$/)
  assert.equal(kids(m, 'plaintext')[0].attrs.mediatype, 'image')
})

test('group status: every kind carries <meta is_group_status>, media keeps its mediatype (swgc and sendMessage)', async () => {
  const text = await one(() => h.sock.swgc(G_LID, { text: 'status' }))
  assert.equal(kids(text, 'meta')[0].attrs.is_group_status, 'true')
  const viaSend = await one(() => h.sock.sendMessage(G_LID, { groupStatusMessage: { text: 'status' } }, { statusJidList: ['6285000000001@s.whatsapp.net'] }))
  assert.equal(kids(viaSend, 'meta')[0].attrs.is_group_status, 'true')
  const img = await one(() => h.sock.swgc(G_LID, { image: IMG, caption: 'c' }))
  assert.equal(kids(img, 'meta')[0].attrs.is_group_status, 'true')
  assert.equal(kids(img, 'enc')[0].attrs.mediatype, 'image')
  assert.match(uploads[0], /^\/mms\/image\//)
  const wrapped = await one(() => h.sock.sendMessage(G_LID, { image: IMG, caption: 'c', groupStatus: true }))
  assert.equal(kids(wrapped, 'meta')[0].attrs.is_group_status, 'true'); assert.equal(kids(wrapped, 'enc')[0].attrs.mediatype, 'image')
  const plain = await one(() => h.sock.sendMessage(G_LID, { text: 'bukan status' }))
  assert.equal(kids(plain, 'meta').length, 0, 'ordinary messages get no group-status meta')
})

test('a swgc to a non-group JID is rejected before anything is sent', async () => {
  await assert.rejects(() => h.sock.swgc(PN, { text: 'x' }), /JID must be a group/)
})

test('status broadcast: sent to status@broadcast with the given PN recipients', async () => {
  const m = await one(() => h.sock.sendMessage('status@broadcast', { text: 'sw' }, { statusJidList: [OTHER_PN] }))
  assert.equal(m.attrs.to, 'status@broadcast')
  assert.ok(recipients(m).includes(OTHER_PN))
})

test('pin with time 0 keeps the pin without an expiry; default stays 24h', async () => {
  const { generateWAMessageContent } = await import('../../lib/index.js')
  const key = { remoteJid: '1@s.whatsapp.net', id: 'A', fromMe: true }
  const a = await generateWAMessageContent({ pin: key, type: 1, time: 0 }, {})
  const b = await generateWAMessageContent({ pin: key, type: 1 }, {})
  assert.equal(Number(a.messageContextInfo.messageAddOnDurationInSecs), 0)
  assert.equal(Number(b.messageContextInfo.messageAddOnDurationInSecs), 86400)
})

test('noSelfSync: 1:1 skips our own other devices, groups and plain sends are unchanged', async () => {
  const plain = await one(() => h.sock.sendMessage(PN, { text: 'halo' }))
  assert.ok(recipients(plain).some(j => j.startsWith('6285000000001')), 'by default our other devices get a copy')
  const m = await one(() => h.sock.sendMessage(PN, { text: 'halo' }, { noSelfSync: true }))
  assert.deepEqual(recipients(m), ['6281234567890@s.whatsapp.net'])
  const g = await one(() => h.sock.sendMessage(G_PN, { text: 'grup' }, { noSelfSync: true }))
  assert.equal(g.attrs.to, G_PN)
  const lid = await one(() => h.sock.sendMessage(LID, { text: 'x' }, { noSelfSync: true }))
  assert.ok(recipients(lid).length >= 1, 'LID chat still reaches the recipient')
})

const encAttrs = node => kids(kids(node, 'participants')[0] || { content: [] }, 'to').flatMap(t => kids(t, 'enc')).map(e => e.attrs)

test('sendPrivateRelay in a 1:1 chat: include, exclude and deviceMode pick the receiving devices', async () => {
  const msg = { conversation: 'rahasia' }
  const inc = await one(() => h.sock.sendPrivateRelay(PN, msg, { mode: 'include', target: ['6285000000001'] }))
  assert.deepEqual(recipients(inc), ['6285000000001:5@s.whatsapp.net', '6285000000001@s.whatsapp.net'].sort())
  assert.ok(encAttrs(inc).every(a => a['decrypt-fail'] === 'hide'), 'hideDecryptFail defaults to on')

  const exc = await one(() => h.sock.sendPrivateRelay(PN, msg, { mode: 'exclude', target: ['+62 850-0000-0001'], hideDecryptFail: false }))
  assert.deepEqual(recipients(exc), ['6281234567890@s.whatsapp.net'])
  assert.ok(encAttrs(exc).every(a => a['decrypt-fail'] === undefined), 'hideDecryptFail: false leaves it out')

  const sec = await one(() => h.sock.sendPrivateRelay(PN, msg, { mode: 'exclude', target: [], deviceMode: 'secondary' }))
  assert.deepEqual(recipients(sec), ['6285000000001:5@s.whatsapp.net'])
  const pri = await one(() => h.sock.sendPrivateRelay(PN, msg, { mode: 'exclude', target: [], deviceMode: 'primary' }))
  assert.deepEqual(recipients(pri), ['6281234567890@s.whatsapp.net', '6285000000001@s.whatsapp.net'].sort())

  const id = await h.sock.sendPrivateRelay(PN, msg, { mode: 'exclude', target: [], messageId: 'FIXEDID1' })
  assert.equal(id, 'FIXEDID1')
  await h.settle(100)
})

test('sendPrivateRelay in a group makes a fresh sender key and hands it only to the chosen devices', async () => {
  const m = await one(() => h.sock.sendPrivateRelay(G_PN, { conversation: 'cuma buat satu' }, { mode: 'include', target: [OTHER_PN, '6285000000001'] }))
  assert.equal(m.attrs.to, G_PN)
  const to = recipients(m)
  assert.ok(to.length > 0 && to.every(j => j.startsWith('6285000000001')), `only the targeted user gets the key, got ${to}`)
  assert.ok(!to.includes(PN), 'a member who is not a target is left out')
  assert.ok(kids(m, 'enc').length === 1 && kids(m, 'enc')[0].attrs['decrypt-fail'] === 'hide', 'one sender-key ciphertext, hidden for the others')
  assert.ok(h.encrypted.some(e => e.kind === 'group' && e.group === G_PN), 'encrypted once with the group sender key')
  // a later normal send still works and hands the key to the member who missed it
  const normal = await one(() => h.sock.sendMessage(G_PN, { text: 'biasa' }))
  assert.ok(recipients(normal).includes(PN), 'the member left out of the private send gets the key on the next normal send')
})

test('sendPrivateRelay validates its input', async () => {
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, null, {}), /proto message/)
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, { conversation: 'x' }, { mode: 'only' }), /invalid private relay mode/)
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, { conversation: 'x' }, { deviceMode: 'tablet' }), /invalid private relay deviceMode/)
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, { conversation: 'x' }, { mode: 'include', target: [] }), /at least one target/)
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, { conversation: 'x' }, { target: ['abc'] }), /invalid private relay target/)
  await assert.rejects(() => h.sock.sendPrivateRelay(PN, { conversation: 'x' }, { mode: 'include', target: ['6289999999999'] }), /left no devices/)
})

const OPUS = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(24), Buffer.from('OpusHead'), Buffer.alloc(40, 1)])
test('audio sticker: sticker + sound are uploaded, relayed as one message with enc mediatype "sticker" (sendAudioSticker, sendStAudioMessage and sendMessage)', async () => {
  const direct = await one(() => h.sock.sendAudioSticker(G_LID, { sticker: IMG, audio: OPUS, seconds: 2 }))
  assert.equal(kids(direct, 'enc')[0].attrs.mediatype, 'sticker')
  assert.ok(uploads.some(u => /^\/mms\/image\//.test(u)), 'sticker image uploaded (stickers use the image path): ' + uploads.join(','))
  assert.ok(uploads.some(u => /^\/mms\/audio\//.test(u)), 'sound uploaded: ' + uploads.join(','))
  const alias = await one(() => h.sock.sendStAudioMessage(G_LID, { sticker: IMG, audio: OPUS }))
  assert.equal(kids(alias, 'enc')[0].attrs.mediatype, 'sticker')
  const viaSend = await one(() => h.sock.sendMessage(G_LID, { audioSticker: { sticker: IMG, audio: OPUS } }))
  assert.equal(kids(viaSend, 'enc')[0].attrs.mediatype, 'sticker')
})

test('group theme: a preset goes out as a media stanza with mediatype chat_theme, a wallpaper is uploaded to the wallpaper path, reset clears', async () => {
  const both = await capture(() => h.sock.setThemeGroup(G_LID, { theme: 'pink', bubble: 'royal-blue' }))
  assert.equal(both.length, 2, 'a named theme plus a different bubble is two messages')
  for (const m of both) { assert.equal(m.attrs.type, 'media'); assert.equal(kids(m, 'enc')[0].attrs.mediatype, 'chat_theme') }
  const wall = await one(() => h.sock.setThemGroup(G_LID, { theme: IMG, bubble: 'pink-tonal' }))
  assert.equal(wall.attrs.type, 'media')
  assert.ok(uploads.some(u => /^\/mms\/chat-wallpaper-image\//.test(u)), 'wallpaper uploaded: ' + uploads.join(','))
  const color = await one(() => h.sock.setThemeGroup(G_LID, '#ff69b4'))
  assert.equal(kids(color, 'enc')[0].attrs.mediatype, 'chat_theme')
  const reset = await one(() => h.sock.setThemeGroup(G_LID, { reset: true }))
  assert.equal(reset.attrs.type, 'media')
  assert.deepEqual(Object.keys(await h.sock.setThemeGroup(G_LID, 'example')).sort(), ['animatedWallpapers', 'bubbles', 'themes', 'usage'])
  await assert.rejects(h.sock.setThemeGroup(PN, { reset: true }), /group jid/)
})

test('status senders validate input and group status carries the group-status marker', async () => {
  await assert.rejects(() => h.sock.sendStatus('halo'), /statusJidList/)
  await assert.rejects(() => h.sock.sendPrivateStatus({ conversation: 'x' }, {}), /statusJidList/)
  await assert.rejects(() => h.sock.sendGroupStatus(PN, 'x'), /group jid/)
  const node = await one(() => h.sock.sendGroupStatus(G_PN, 'halo grup'))
  assert.equal(node.attrs.to, G_PN)
  const meta = kids(node, 'meta')
  assert.ok(meta.some(m => m.attrs.is_group_status === 'true'), 'is_group_status marker present')
})

test('swgc audio is sent as a voice note with waveform and background colour', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lb-swgc-'))
  const file = join(dir, 'a.ogg')
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:a', 'libopus', file])
  const { generateWAMessageContent } = await import('../../lib/index.js')
  const node = await one(() => h.sock.swgc(G_PN, { audio: readFileSync(file), mimetype: 'audio/ogg; codecs=opus' }))
  assert.equal(kids(node, 'enc')[0].attrs.mediatype, 'ptt')
  assert.ok(kids(node, 'meta').some(m => m.attrs.is_group_status === 'true'))
  // the same input through the generator with the defaults swgc now applies
  const c = await generateWAMessageContent({ audio: readFileSync(file), mimetype: 'audio/ogg; codecs=opus', ptt: true },
    { upload: async () => ({ mediaUrl: 'https://mmg.whatsapp.net/x', directPath: '/x' }), backgroundColor: '#112233' })
  assert.equal(c.audioMessage.ptt, true)
  assert.ok(c.audioMessage.waveform?.length > 0, 'waveform present')
  assert.ok(c.audioMessage.seconds >= 1, 'seconds present')
  assert.ok(c.audioMessage.backgroundArgb, 'background present')
})

test('Example/upswgc.js standalone function sends the same stanza as sock.swgc', async () => {
  const { upswgc } = await import('../../Example/upswgc.js')
  const a = await one(() => h.sock.swgc(G_PN, { text: 'halo' }))
  const b = await one(() => upswgc(h.sock, G_PN, { text: 'halo' }))
  assert.equal(b.attrs.to, a.attrs.to)
  assert.equal(b.attrs.type, a.attrs.type)
  assert.deepEqual(kids(b, 'meta').map(m => m.attrs), kids(a, 'meta').map(m => m.attrs))
  assert.ok(kids(b, 'meta').some(m => m.attrs.is_group_status === 'true'))
  await assert.rejects(() => upswgc(h.sock, PN, { text: 'x' }), /grup/)
})

test('sendHD keeps working when the message is wrapped (view once)', async () => {
  const sent = await capture(() => h.sock.sendHD(PN, { image: IMG, viewOnce: true }))
  assert.equal(sent.length, 2, 'the SD parent and the HD child are both sent')
  assert.ok(sent.every(m => m.attrs.to === PN))
})

test('photo poll: one poll stanza (contenttype=image) then one linked picture message per option, each picture uploaded once', async () => {
  let sentMsg
  const msgs = await capture(async () => {
    sentMsg = await h.sock.sendMessage(PN, {
      poll: { name: 'Pilih', selectableCount: 1, values: [{ name: 'Satu', image: IMG }, { name: 'Dua', image: IMG }] }
    })
  })
  assert.equal(msgs.length, 3, 'poll + 2 option pictures')
  assert.equal(uploads.filter(u => /^\/mms\/image\//.test(u)).length, 2, 'each picture is uploaded exactly once')
  const [poll, ...pics] = msgs
  assert.deepEqual(kids(poll, 'meta').map(n => n.attrs), [{ polltype: 'creation', contenttype: 'image' }])
  for (const p of pics) assert.deepEqual(kids(p, 'meta').map(n => n.attrs), [{ message_association_type: 'media_poll' }])
  const creation = sentMsg.message.pollCreationMessageV3
  assert.equal(creation.pollContentType, 2)
  assert.deepEqual(creation.options.map(o => o.optionName), ['Satu', 'Dua'])
  assert.ok(creation.options.every(o => /^[0-9a-f]{64}$/.test(o.optionHash)))
  assert.notEqual(creation.options[0].optionHash, creation.options[1].optionHash, 'the name is part of the hash')
})

test('photo poll hash: sha256(sha256hex(name) + base64(fileSha256)), matches a real dump', async () => {
  const { getPollOptionHash } = await import('../../lib/index.js')
  const fileSha256 = Buffer.from('MzDRKbdDJivTbe5sV8HXH9e+a3XAbhENKdIqxOe29TE=', 'base64')
  assert.equal(getPollOptionHash('Gambar 1', fileSha256), '7f48f6a027e3807b87d39a9034839848ab088f94f3453ff678a090b48e244010')
})

test('text-only and mixed polls: plain poll keeps polltype only, a mixed poll still sends pictures just for the options that have one', async () => {
  const plain = await one(() => h.sock.sendMessage(PN, { poll: { name: 'p', selectableCount: 1, values: ['a', 'b'] } }))
  assert.deepEqual(kids(plain, 'meta').map(n => n.attrs), [{ polltype: 'creation' }])
  const mixed = await capture(() => h.sock.sendMessage(PN, { poll: { name: 'p', selectableCount: 1, values: ['teks', { name: 'foto', image: IMG }] } }))
  assert.equal(mixed.length, 2, 'poll + 1 picture')
})
