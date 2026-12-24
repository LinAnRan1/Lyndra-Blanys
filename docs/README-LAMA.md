<p align="center">
  <img src="https://files.catbox.moe/0r4ck8.jpg" alt="Lyndrā-Blanys" width="420">
</p>

<h1 align="center">Lyndrā-Blanys</h1>

<p align="center">
  Pustaka WhatsApp Web multi-device untuk Node.js, dibangun di atas Baileys 7.0.0-rc14.<br>
  Dibuat oleh <b>Lín Ān Rán</b> &nbsp;|&nbsp; Copyright (c) 2026 Lín Ān Rán &nbsp;|&nbsp; Lisensi MIT
</p>

---

## Tentang

Lyndrā-Blanys adalah pustaka untuk mengendalikan WhatsApp lewat WebSocket tanpa browser. Ini hanya pustaka API; botnya kamu tulis sendiri.

Dasarnya Baileys 7.0.0-rc14 (WhiskeySockets). Di atasnya ditambahkan pesan interaktif, respons AI kaya, album, poll bergambar, pembuat pesan (MessageBuilder), manajemen channel, grup, dan komunitas, telepon VoIP, penjaga anti force-close, serta banyak pilihan penyimpanan sesi. Semuanya dijelaskan satu per satu di bagian [Fitur](#fitur).

Nama resminya **Lyndrā-Blanys** (pakai huruf ā). Nama `lyndra-blanys` hanya dipakai untuk pengenal teknis yang tidak bisa memuat karakter itu, seperti nama paket npm dan nama folder.

## Isi README

1. [Syarat](#syarat)
2. [Memasang](#memasang)
3. [Contoh pertama](#contoh-pertama)
4. [Login dengan kode pairing](#login-dengan-kode-pairing)
5. [Fitur](#fitur)
6. [Contoh singkat](#contoh-singkat)
7. [Menyimpan sesi](#menyimpan-sesi)
8. [Opsi tambahan](#opsi-tambahan)
9. [Dokumen lain](#dokumen-lain)
10. [Susunan folder](#susunan-folder)
11. [Build dan pengujian](#build-dan-pengujian)
12. [Yang tidak disertakan](#yang-tidak-disertakan)
13. [Kredit dan lisensi](#kredit-dan-lisensi)

## Syarat

- Node.js 20 atau lebih baru (diuji di 20.20 dan 22).
- Bisa dipakai dari ESM (`import`) maupun CommonJS (`require`). Build CommonJS-nya bundel mandiri di `lib/cjs/index.cjs`, jadi `require` jalan di semua Node 20+ tanpa flag.
- `git`, bila dipasang dari GitHub.
- Paket opsional, pasang sesuai kebutuhan saja: `sharp`, `jimp`, `fluent-ffmpeg`, `audio-decode`, `link-preview-js`, `@roamhq/wrtc`, serta driver database (`better-sqlite3`, `pg`, `mysql2`, `mongodb`, `ioredis`, `@nekodb/client`). Kalau belum terpasang, pesan error menyebut paket mana yang kurang.

## Memasang

Dari GitHub (langkah `prepare` membangun folder `lib/` otomatis):

```json
{
  "type": "module",
  "dependencies": {
    "lyndra-blanys": "github:LinAnRan1/lin-baileys"
  }
}
```

Kalau botmu sudah memakai nama paket lain dan kamu tidak mau mengubah kodenya, pasang pustaka ini dengan nama alias di `dependencies` (`"nama-lama": "github:LinAnRan1/lin-baileys"`), sehingga import lama tetap jalan.

Lalu jalankan `npm install` dulu, baru nyalakan botnya (pm2 hanya menjalankan proses, tidak memasang paket).

## Contoh pertama

```js
import makeWASocket, { useMultiFileAuthState, DisconnectReason } from 'lyndra-blanys'

const { state, saveCreds } = await useMultiFileAuthState('./sesi')
const sock = makeWASocket({ auth: state })

sock.ev.on('creds.update', saveCreds)

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
  if (connection !== 'close') return
  const keluar = lastDisconnect?.error?.output?.statusCode === DisconnectReason.loggedOut
  if (!keluar) console.log('koneksi putus, sambungkan lagi dari kode botmu')
})

sock.ev.on('messages.upsert', async ({ messages }) => {
  const m = messages[0]
  if (!m?.message || m.key.fromMe) return
  await sock.sendMessage(m.key.remoteJid, { text: 'Halo dari Lyndrā-Blanys' })
})
```

Seluruh export (703 buah) bisa dilihat lewat `Object.keys(await import('lyndra-blanys'))`.

## Login dengan kode pairing

```js
if (!sock.authState.creds.registered) {
  const acak   = await sock.requestPairingCode('6281234567890')              // kode dari server
  const buatan = await sock.requestPairingCode('6281234567890', 'LYNDRA01')  // kode 8 karakter pilihanmu
  console.log(acak)
}

await sock.cancelPairingCode() // batalkan permintaan yang sedang berjalan
```

- Tanda `+`, spasi, dan strip pada nomor dibuang otomatis. Kode negara tetap wajib (`62...`, bukan `08...`).
- Sesi yang sudah terdaftar ditolak dengan pesan error yang jelas.
- Hanya satu permintaan boleh berjalan, dan hasilnya dikonfirmasi oleh server.
- Cara menguji tanpa mengganggu bot yang sedang hidup: lihat bagian Kode Pairing di [docs/GUIDE.md](docs/GUIDE.md).

## Fitur

Skema protobuf (WAProto) mengikuti WhatsApp Web 2.3000.1056008220. Angka berikut dihitung dari build ini: 264 key pada objek `sock` (termasuk `anchorGuard`, yang bernilai kosong bila AnchorGuard mati) dan 716 export modul. Bentuk lengkap tiap fitur ada di [docs/GUIDE.md](docs/GUIDE.md) dan [docs/API.md](docs/API.md).

### Pesan interaktif
Tombol native flow, list, carousel kartu, tombol pembayaran, kartu produk, event, hasil poll, dan cerita grup, dikirim lewat objek `Dugong` atau `sock.sendMessage`. Node `<biz>` yang dibutuhkan WhatsApp agar tombol tampil dipasang otomatis, jadi kamu tidak perlu menyusunnya sendiri. Juga ada `buttons`, `templateButtons`, `cards`, `flowReply`, `pollResult`, dan `pollUpdate`.

### Respons AI kaya
Balasan bergaya AI WhatsApp: tabel (`sendTable`), daftar (`sendList`), blok kode dengan penyorotan sintaks (`sendCodeBlock`), tautan (`sendLink`), rumus LaTeX (`sendLatex*`), pesan kaya bebas (`sendRichMessage`), dan gabungan beberapa bagian dalam satu balasan (`sendUnifiedResponse`).

### Tautan, pratinjau, dan status
`richLink` untuk tautan dengan kartu besar, `socialPreview` untuk pratinjau media sosial, `externalAdReply` untuk kartu iklan eksternal, `statusLinkPreview` untuk tautan di status, serta stiker status (`locationSticker`, `channelSticker`, `linkSticker`, `musicSticker`).

### Media channel
Upload gambar, video, GIF, voice note (PTT), video bulat (PTV), dan paket stiker ke channel memakai jalur upload khusus channel, dengan thumbnail dan transcode dibuat server, serta atribut `mediatype` pada stanza.

### Voice note dan media (viewOnce)
`{ audio, ptt: true }` otomatis mengubah mp3, m4a, wav, atau webm menjadi Ogg/Opus sungguhan lewat ffmpeg, lengkap dengan durasi dan gelombang suara (`convertVoiceNote: false` untuk mematikan; tanpa ffmpeg audio dikirim apa adanya). `getMediaInfo(pesan, { quoted })` membuka semua pembungkus viewOnce, ephemeral, dan edit, lalu mengembalikan `url`, `directPath`, `mediaKey`, hash, dan `hasKey`.

### Kirim tanpa salinan ke perangkat sendiri
Opsi `{ noSelfSync: true }` pada `sendMessage` (chat 1:1) tidak menyalin pesan ke HP dan perangkat tertaut milikmu sendiri.

### Kirim ke perangkat tertentu (Private Relay)
`sock.sendPrivateRelay(jid, pesanProto, { mode, target, deviceMode })` mengirim ke sebagian perangkat saja: `mode: 'include'` hanya ke `target`, `'exclude'` ke semua kecuali `target` (nomor, PN JID, atau LID), dan `deviceMode` `'primary'` (HP) atau `'secondary'` (perangkat tertaut). Di grup dan status, sender key dibuat baru dan hanya dibagikan ke perangkat yang lolos filter. Opsi `deviceFilter`, `hideDecryptFail`, dan `rotateSenderKey` juga ada langsung di `relayMessage`.

### Album dan poll
`album: [{ image }, { video }]` mengirim beberapa media sebagai satu album (minimal 2, jeda antar media bisa diatur). Poll mendukung pilihan bergambar dan bentuk kuis.

### Pembayaran dan jenis konten lain
`splitPayment`, `splitPaymentUpdate`, `paymentReminder`, `orderText`, `invoiceNote`, `requestPaymentFrom`, ditambah `music`, `song`, `groupMentions`, `forwardedNewsletter`, `groupStatus`, `spoiler`, `ephemeral`, `viewOnceV2`, `stickers`, `keep`, `bloksWidget`, mini-app HTML, dan `raw` untuk mengirim proto mentah.

### MessageBuilder v4.7
Pembangun pesan berantai: `Button`, `ButtonV2`, `Carousel`, `AIRich`, `ORich`, `Toolkit`, dan `MB`, plus 186 helper untuk bagian AIRich, Meta AI, A2UI/Bloks, dan tanda tangan bot.

### Channel (newsletter)
53 method `newsletter*`: metadata, follow dan unfollow, mute, manajemen admin dan undangan admin, laporan, direktori, insight, pin pesan, label AI dan kemitraan, tanya-jawab, vote poll, dan status channel (`sendNewsletterStatus*`).

### Grup dan komunitas
Buat dan atur grup, peserta, persetujuan masuk, add mode, label anggota (`updateMemberLabel`, `removeMemberLabel`), `resetGroupSenderKey`, serta metadata dengan pemetaan LID dan nomor telepon. Komunitas punya method sendiri.

### Profil dan akun
Username (`setUsername`, `setUsernamePin`, `checkUsernameAvailability`), status teks, foto sampul, notice, opt-out, `reportSpam`, `checkAccountHealth`, dan `serverProps`.

### Pengiriman yang lebih aman
`sendHD` dan `sendImgVid` untuk media, edit pesan terenkripsi, distribusi sender key sebaris di grup, quote yang tidak merusak pengiriman saat tidak ada yang bisa dikutip, ID pesan gaya WhatsApp Web, dan pesan terjadwal.

### Telepon (VoIP)
`VoipClient`, `ActiveCall`, `CallState`, `AudioFeeder`, `VideoFeeder`, dan `makeVoipClient` untuk panggilan suara dan video lewat mesin WhatsApp Web.

### Penjaga anti force-close (AnchorGuard)
Memindai pesan masuk dan keluar terhadap pola yang dikenal membuat klien WhatsApp crash, lalu menghapusnya dan, bila diatur, memblokir atau mengeluarkan pengirim. Mati secara default; lognya bisa dinyalakan atau dimatikan (`logs`, `setLogs`). Detail di [docs/ANCHORGUARD.md](docs/ANCHORGUARD.md).

### Pengenalan suara
`bindVoiceRecognition` untuk memproses pesan suara yang masuk.

### Penyimpanan sesi dan store
Multi-file, single-file, SQLite, PostgreSQL, MySQL, MongoDB, Redis, dan NekoDB, ditambah `makeInMemoryStore`. Lihat [Menyimpan sesi](#menyimpan-sesi).

### USync tambahan
`USyncQuery` kini punya `withBusinessProtocol`, `withPictureProtocol`, `withFeatureProtocol`, `withTextStatusProtocol`, dan `withSidelistProtocol` untuk info bisnis, foto profil, fitur perangkat, status teks, dan side list.

### Fitur eksperimental
Status channel dan beberapa fitur lain yang bentuk protokolnya direkonstruksi dari bundle WhatsApp Web. Tiap fitur punya catatan tingkat verifikasinya di [docs/EXPERIMENTAL.md](docs/EXPERIMENTAL.md).

## Contoh singkat

```js
// tautan dengan kartu besar
await sock.sendMessage(jid, {
  richLink: { url: 'https://example.com', title: 'Judul', description: 'Deskripsi', image: { url: 'https://example.com/a.jpg' } }
})

// album
await sock.sendMessage(jid, { album: [{ image: { url } }, { image: { url } }], caption: 'Judul album' })

// poll dengan pilihan bergambar
await sock.sendMessage(jid, {
  poll: { name: 'Makan apa?', values: [{ name: 'Nasi Padang', image: { url } }, { name: 'Nasi Goreng', image: { url } }], selectableCount: 1 }
})

// label anggota grup
await sock.updateMemberLabel(groupJid, 'Admin Kece')
await sock.removeMemberLabel(groupJid)

// channel
const meta = await sock.newsletterMetadata('jid', '120363000000000000@newsletter')
await sock.newsletterFollow('120363000000000000@newsletter')
```

Bentuk lengkap tiap fitur, nilai bawaan, dan batas dari sisi WhatsApp ada di [docs/GUIDE.md](docs/GUIDE.md).

## Menyimpan sesi

```js
import {
  useMultiFileAuthState, useSingleFileAuthState,
  useSqliteAuthState, usePostgresAuthState, useMySQLAuthState,
  useMongoAuthState, useRedisAuthState, useNekoDBAuth,
  makeInMemoryStore
} from 'lyndra-blanys'
```

Penyimpanan berbasis database memakai tabel atau koleksi `baileys_auth`, dan drivernya (`better-sqlite3`, `pg`, `mysql2`, `mongodb`, `ioredis`, `@nekodb/client`) dipasang sendiri. Contoh tiap penyimpanan ada di [docs/GUIDE.md](docs/GUIDE.md), bagian Penyimpanan Sesi.

## Opsi tambahan

Di luar opsi bawaan Baileys rc14:

| Opsi | Bawaan | Kegunaan |
| --- | --- | --- |
| `maxEventListeners` | `64` | batas listener pada bus event (`0` berarti tanpa batas) |
| `AnchorGuard` | `false` | menyalakan penjaga anti force-close, lihat [docs/ANCHORGUARD.md](docs/ANCHORGUARD.md) |
| `AnchorGuardConfig` | `{}` | pengaturan AnchorGuard (bawaannya memblokir dan mengeluarkan pengirim) |
| `bugLogs` | `false` | mencetak error ke console (`true` atau objek pengaturan), bisa dinyalakan/dimatikan lewat `sock.bugLogs`, lihat [docs/BUGLOGS.md](docs/BUGLOGS.md) |
| `inlineSenderKeyDistribution` | `true` | menyertakan SKDM di dalam pesan grup bila sender key sudah ada |

Bus event `sock.ev` juga menyediakan `once`, `addListener`, `removeListener`, `listeners`, `rawListeners`, `eventNames`, `listenerCount`, `setMaxListeners`, dan `getMaxListeners`.

## Dokumen lain

- [docs/GUIDE.md](docs/GUIDE.md): panduan fitur lengkap.
- [docs/API.md](docs/API.md): referensi method dan export.
- [docs/ANCHORGUARD.md](docs/ANCHORGUARD.md): cara kerja dan pengaturan AnchorGuard.
- [docs/BUGLOGS.md](docs/BUGLOGS.md): log bug ke console, bisa on/off.
- [docs/EXPERIMENTAL.md](docs/EXPERIMENTAL.md): fitur eksperimental dan tingkat verifikasinya.
- [NOTICE.md](NOTICE.md): asal tiap komponen dan atribusi lengkapnya.
- [CHANGELOG.md](CHANGELOG.md): riwayat perubahan dari upstream.

## Susunan folder

Urutan lapisan socket:

```
makeSocket > chats > groups > newsletter > messages-send > messages-recv > business > communities > makeWASocket
```

| Lokasi | Isi |
| --- | --- |
| `src/` | kode TypeScript, plus modul JS (`Socket/dugong.js`, `Socket/*-extended.js`, `MessageBuilder/`, `VoIP/`, `AnchorGuard/`, `Store/`, `Utils/*.js`) |
| `lib/` | hasil build yang diimpor (ikut di-commit) |
| `WAProto/` | runtime dan tipe protobuf |
| `src/__tests__/` | tes Jest (TypeScript) |
| `test/port/` | tes fitur tambahan, dijalankan ke `lib/` dengan `node --test` |
| `docs/` | panduan dan referensi |
| `lib/cjs/` | bundel CommonJS (`index.cjs` dan `index.d.cts`) |
| `test/cjs/`, `test/matrix/` | tes `require()` dan tes matriks semua method |
| `scripts/` | script build (`copy-voip-assets.js`, `build-cjs.mjs`, `update-version.ts`) |

## Build dan pengujian

```bash
npm install
npm run build        # tsc, salin aset VoIP, perbaiki import ESM, bundel CommonJS, hasil ke lib/
npm test             # Jest, 441 tes
npm run test:port    # node --test, 138 tes (build dulu)
npm run test:cjs     # 6 tes require() tanpa require(esm) bawaan Node
npm run test:matrix  # satu socket per method (lambat)
```

Tes tidak butuh akun WhatsApp; jalur jaringan diuji dengan socket dan node tiruan. Tes `test:e2e` dari upstream butuh koneksi sungguhan dan tidak dijalankan di sini.

Bangun ulang protobuf (hanya bila `WAProto/WAProto.proto` berubah):

```bash
yarn gen:protobuf
```

## Yang tidak disertakan

- Jembatan WebAssembly tertutup 2 MB dari salah satu sumber. Fungsi yang sama dilayani `whatsapp-rust-bridge`.
- Perilaku yang otomatis mengikuti channel pihak ketiga saat socket tersambung.
- Skrip pengembangan dan situs dokumentasi dari sumber lain. Gantinya adalah dokumen di folder `docs/`.

## Kredit dan lisensi

Lyndrā-Blanys dibuat oleh **Lín Ān Rán** (Copyright (c) 2026) dan memakai kode dari beberapa proyek sumber terbuka lain. Daftar lengkap pemilik hak cipta, asal tiap komponen, dan syarat yang melekat (termasuk header kredit MessageBuilder yang wajib tetap ada) ada di [NOTICE.md](NOTICE.md) dan [LICENSE](LICENSE).

Lisensi: MIT.

## Peringatan

Proyek ini tidak berafiliasi dengan, tidak diizinkan oleh, dan tidak didukung WhatsApp maupun Meta. "WhatsApp" adalah merek dagang pemiliknya. Memakai klien tidak resmi bisa melanggar Ketentuan Layanan WhatsApp; gunakan dengan risiko sendiri dan jangan dipakai untuk spam, penguntitan, atau kirim massal otomatis.
