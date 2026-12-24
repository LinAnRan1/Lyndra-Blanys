# API Status Grup (`swgc` dan turunannya)

Status grup = status yang tampil di dalam grup. Pesannya dibungkus `groupStatusMessageV2`, `contextInfo.isGroupStatus = true`, dan stanza-nya membawa `<meta is_group_status="true"/>`. Lapisan relay menambahkan node meta itu sendiri.

Semua fungsi hanya menerima JID grup (`...@g.us`). Selain itu error 400.

## Ringkasan

| Cara | Cocok untuk | Gaya (font, warna) |
| --- | --- | --- |
| `sock.swgc(jid, content)` | cepat, teks/gambar/video/audio | tidak ada (lihat catatan) |
| `sock.sendMessage(jid, { ...isi, groupStatus: true }, options)` | semua jenis pesan + gaya lengkap | ya, lewat `options` |
| `sock.sendMessage(jid, { groupStatusMessage: content })` | sama dengan `swgc` | tidak ada |
| `sock.sendGroupStatus(jid, pesan, options)` | kirim pesan proto yang sudah jadi | tidak ada |

Semuanya mengembalikan id pesan (string).

## 1. `swgc(jid, content)`

```js
await sock.swgc(groupJid, { text: 'halo grup' })
await sock.swgc(groupJid, { image: { url: './a.jpg' }, caption: 'foto' })
await sock.swgc(groupJid, { video: { url: './a.mp4' }, caption: 'video' })
await sock.swgc(groupJid, { audio: { url: './a.ogg' }, mimetype: 'audio/ogg; codecs=opus' })
```

- `content` sama dengan isi `sendMessage` biasa: `text`, `image`, `video`, `audio` (+ `caption`, `mimetype`, `mentions`, dst.). Media diunggah otomatis.
- `content.message` (pesan proto sudah jadi) dipakai apa adanya tanpa dibangun ulang.
- Parameter ketiga (`options`) **diabaikan** oleh `swgc`. Untuk memberi `backgroundColor`, `textColor`, atau `font` ke status teks, pakai cara 2.
- `contextInfo.statusSourceType` diisi otomatis: gambar 0, video 1, audio 3, teks 4. Kalau kamu sudah mengisinya sendiri, nilaimu dipakai.

### Audio

Audio lewat `swgc` otomatis dikirim sebagai voice note: `ptt: true`, waveform dihitung (butuh ffmpeg), dan warna latar acak. Tanpa itu viewer menampilkan "versi WhatsApp Anda tidak mendukungnya".

| Field di `content` | Efek |
| --- | --- |
| `ptt: false` | audio biasa, tanpa voice note dan tanpa warna latar |
| `backgroundColor: '#112233'` | warna latar sendiri (bawaan: acak) |

Mediatype stanza-nya `ptt` untuk voice note, bukan `audio`.

## 2. `sendMessage(jid, { ..., groupStatus: true }, options)`

```js
import { StatusFont } from 'lyndra-blanys'

await sock.sendMessage(groupJid, {
  text: 'halo grup',
  groupStatus: true,
  statusAudience: { listName: 'Besties', listEmoji: '💜' } // opsional
}, {
  backgroundColor: '#7C3AED',
  textColor: '#FFEE58',
  font: StatusFont.EXO2_EXTRABOLD
})
```

`groupStatus: true` membungkus pesan apa pun yang berhasil dibangun (`text`, `image`, `video`, `audio`, dll.). Pembungkusan terjadi setelah pesannya jadi, jadi opsi gaya sama seperti status biasa.

| Opsi (argumen ketiga) | Berlaku untuk | Catatan |
| --- | --- | --- |
| `backgroundColor` | status teks, voice note | hex `#RRGGBB` atau angka ARGB |
| `textColor` | status teks | |
| `font` | status teks | konstanta `StatusFont` atau angka: 0, 1, 2, 6, 7, 8, 9, 10 |

Caption gambar/video bukan `extendedTextMessage`, jadi tidak menerima `font`, `textColor`, atau `backgroundColor`. Voice note hanya membawa `backgroundColor`.

Voice note lewat cara ini **tidak** otomatis `ptt`: tulis `ptt: true` dan `backgroundColor` sendiri.

```js
await sock.sendMessage(groupJid, {
  audio: { url: './suara.ogg' }, mimetype: 'audio/ogg; codecs=opus', ptt: true, groupStatus: true
}, { backgroundColor: '#7C3AED' })
```

## 3. `sendMessage(jid, { groupStatusMessage: content })`

Alias `swgc`: isinya diteruskan ke jalur yang sama, termasuk default audio di atas. `options` tidak dipakai.

## 4. `sendGroupStatus(jid, pesan, options)`

```js
await sock.sendGroupStatus(groupJid, 'halo')                         // teks
await sock.sendGroupStatus(groupJid, { imageMessage: { ... } })      // pesan proto jadi
```

- `pesan`: string (dijadikan `extendedTextMessage`) atau objek pesan proto. Media **tidak** diunggah di sini; sudah harus berupa `imageMessage`/`videoMessage`/`audioMessage` yang valid.
- `options` diteruskan ke `relayMessage`; `additionalNodes` ditambahkan setelah node `meta`.

## Metadata video

Untuk pesan video (status grup maupun biasa), `width`, `height` dan `seconds` diisi lewat `ffprobe` kalau belum kamu beri, dan poster (`jpegThumbnail`) diambil pada sisi terpanjang 480 px, bukan 32 px. Nilai yang kamu beri sendiri tidak ditimpa, termasuk `jpegThumbnail` buatanmu. Perlu `ffmpeg` dan `ffprobe` terpasang; kalau salah satunya tidak ada atau filenya tidak terbaca, video tetap terkirim tanpa metadata itu.

## Membaca status grup yang masuk

Payload terbungkus, jadi `message.conversation` kosong. Buka dulu:

```js
import { normalizeMessageContent } from 'lyndra-blanys'
const inner = normalizeMessageContent(msg.message)
```

## Yang belum teruji

- Semua fungsi di atas diuji ke stanza tiruan (bentuk node dan payload), bukan ke server WhatsApp asli.
- Pemutaran voice note di viewer grup asli belum dikonfirmasi.
- Status grup cuma bisa dilihat di klien ponsel; WhatsApp Web hanya mem-parse-nya.
