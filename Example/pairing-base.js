// Base bot satu file: pairing code sampai tersambung, tanpa loop reconnect.
// Jalankan: NOMOR=6281234567890 node Example/pairing-base.js
import makeWASocket, {
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  getDisconnectAction,
  Browsers
} from 'lyndra-blanys'
import pino from 'pino'
import fs from 'node:fs'
import path from 'node:path'

const SESSION_DIR = process.env.SESSION_DIR || './session'
const PHONE = (process.env.NOMOR || '').replace(/\D/g, '') // 62..., bukan 08...
const LOCK_FILE = path.join(path.dirname(path.resolve(SESSION_DIR)), '.bot.lock')
const logger = pino({ level: process.env.LOG_LEVEL || 'warn' })

// 1) Satu proses saja. Dua proses dengan session yang sama saling menendang (kode 440) dan merusak session.
const lockHeld = () => {
  try {
    const pid = Number(fs.readFileSync(LOCK_FILE, 'utf8'))
    if (pid && pid !== process.pid) { process.kill(pid, 0); return pid } // lempar error kalau prosesnya sudah mati
  } catch {}
  return 0
}
const other = lockHeld()
if (other) {
  console.error(`Sudah ada proses lain (pid ${other}) yang memakai session ini. Hentikan dulu (pm2 list / pm2 delete).`)
  process.exit(1)
}
fs.writeFileSync(LOCK_FILE, String(process.pid))
const unlock = () => { try { fs.unlinkSync(LOCK_FILE) } catch {} }
process.on('exit', unlock)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0))

let sock
let starting = false
let attempt = 0
let pairingAsked = false // minta kode sekali per jalan; reconnect setelah pairing tidak boleh minta kode baru

async function start() {
  if (starting) return
  starting = true
  try {
    // 2) Matikan socket lama dulu supaya tidak ada dua socket menulis ke folder session yang sama
    if (sock) {
      try { sock.ev.removeAllListeners(); sock.end(undefined) } catch {}
    }

    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR)
    // kalau gagal ambil versi, pakai versi bawaan paket (jangan lanjut dengan versi kosong)
    const latest = await fetchLatestBaileysVersion().catch(() => null)
    const version = latest?.version

    sock = makeWASocket({
      auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
      logger,
      ...(version ? { version } : {}),
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      markOnlineOnConnect: false,
      getMessage: async () => undefined
    })

    // 3) Simpan creds setiap berubah
    sock.ev.on('creds.update', saveCreds)

    // 4) Minta kode pairing langsung setelah socket dibuat. requestPairingCode menunggu sendiri sampai
    //    handshake selesai, jadi tidak perlu setTimeout. Hanya kalau belum terdaftar dan belum pernah diminta.
    if (!state.creds.registered && !pairingAsked) {
      if (!PHONE) {
        console.error('Isi NOMOR=62xxxxxxxxxx (format internasional, tanpa +).')
        process.exit(1)
      }
      pairingAsked = true
      sock.requestPairingCode(PHONE)
        .then(code => console.log(`\nKODE PAIRING: ${code.match(/.{1,4}/g).join('-')}\nWhatsApp > Perangkat Tertaut > Tautkan dengan nomor telepon\n`))
        .catch(err => {
          pairingAsked = false // gagal terkirim: boleh coba lagi di koneksi berikutnya
          console.error('[PAIRING] gagal:', err.message)
        })
    }

    // 5) Keputusan reconnect lewat getDisconnectAction, tanpa loop dan dengan jeda
    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
      if (connection === 'open') {
        attempt = 0
        console.log('Tersambung sebagai', sock.user?.id)
      }
      if (connection !== 'close') return

      const act = getDisconnectAction(lastDisconnect, { attempt })
      console.log('[DISCONNECT]', act.code, '-', act.reason, act.message ? `(${act.message})` : '')
      if (act.clearSession) {
        console.log('Login tidak valid. Hapus folder', SESSION_DIR, 'lalu jalankan lagi untuk pairing baru.')
      }
      if (act.reconnect) {
        attempt++
        setTimeout(start, act.delayMs)
      } else {
        process.exit(act.clearSession ? 0 : 1)
      }
    })

    sock.ev.on('messages.upsert', async ({ messages }) => {
      for (const m of messages) {
        const text = m.message?.conversation || m.message?.extendedTextMessage?.text
        if (!m.key.fromMe && text === 'ping') await sock.sendMessage(m.key.remoteJid, { text: 'pong' }, { quoted: m })
      }
    })
  } finally {
    starting = false
  }
}

process.on('unhandledRejection', err => console.error('[UNHANDLED]', err))
await start()
