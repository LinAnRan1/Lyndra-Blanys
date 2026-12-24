// Socket kedua khusus menangkap view-once (RVO), terpisah dari bot utama.
// Bot utama tidak diubah dan tidak perlu pairing ulang: ini satu perangkat tertaut tambahan
// dengan identitas Android, dan hasil tangkapannya dibaca dari mana saja lewat global.__vo.
//
// Pakai (ESM), dari handler/index bot utama:
//   import { startRvoSocket } from './rvo-socket.js'
//   await startRvoSocket({ phone: '628xxxxxxxxxx', log: t => sock.sendMessage(ownerJid, { text: t }) })
// Ambil (reply ke view-once, di bot utama):
//   const r = global.__vo.get({ key: { remoteJid: m.chat, id: stanzaIdYangDireply } })
//   // r = { mediaType: 'image'|'video'|'audio'|'text', buffer, mimetype, caption, ptt, text }
// Catatan: pesan view-once hanya masuk ke socket ini kalau akun yang sama (nomor bot) memang
// menerimanya. Belum diuji di server WhatsApp asli.
import makeWASocket, {
  Browsers,
  DisconnectReason,
  ViewOnceExtractor,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
  isViewOnceStub
} from 'lyndra-blanys'

export async function startRvoSocket({
  phone,                        // nomor untuk pairing code, hanya dipakai kalau session belum terdaftar
  dir = './rvo-session',        // folder session KHUSUS socket ini (jangan sama dengan bot utama)
  browser = Browsers.android('Chrome'),
  ttl = 6 * 60 * 60 * 1000,
  maxEntries = 500,
  log = console.log
} = {}) {
  global.__vo = global.__vo || new ViewOnceExtractor({ ttl, maxEntries })
  const say = t => Promise.resolve(log(t)).catch(() => {})

  const { state, saveCreds } = await useMultiFileAuthState(dir)
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))

  const connect = async () => {
    const sock = makeWASocket({
      ...(version ? { version } : {}),
      browser,
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, undefined) },
      markOnlineOnConnect: false,
      syncFullHistory: false
    })
    sock.ev.on('creds.update', saveCreds)

    if (!state.creds.registered && phone) {
      setTimeout(async () => {
        try { await say('[RVO] kode pairing: ' + await sock.requestPairingCode(String(phone).replace(/\D/g, ''))) }
        catch (e) { await say('[RVO] ❌ pairing: ' + (e?.message || e)) }
      }, 3000)
    }

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
      if (connection === 'open') say('[RVO] ✅ socket Android tersambung sebagai ' + (sock.user?.id || '?'))
      if (connection === 'close') {
        const code = lastDisconnect?.error?.output?.statusCode
        if (code === DisconnectReason.loggedOut) return say('[RVO] ❌ logout, hapus folder ' + dir + ' lalu pairing ulang')
        setTimeout(connect, 3000)
      }
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const msg of messages) {
        try {
          if (msg.key?.fromMe) continue
          if (isViewOnceStub(msg) || (msg.key?.isViewOnce && !msg.message)) {
            await say('[RVO] ⚠️ stub (server tidak mengirim isinya)\nchat: ' + msg.key.remoteJid + '\nid: ' + msg.key.id)
            continue
          }
          if (!global.__vo.isViewOnce(msg)) continue
          const r = await global.__vo.cacheIncoming(msg)
          await say('[RVO] ✅ ke-cache: ' + r?.mediaType + '\nchat: ' + msg.key.remoteJid + '\nid: ' + msg.key.id)
        } catch (e) {
          await say('[RVO] ❌ ' + (e?.message || e) + '\nid: ' + msg.key?.id + '\nkeys: ' + Object.keys(msg.message || {}).join(', '))
        }
      }
    })
    return sock
  }
  return connect()
}
