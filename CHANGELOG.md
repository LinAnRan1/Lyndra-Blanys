# 0.0.3 (2026-12-17)

### Features

* **view-once:** built-in capture (`viewOnceCache`, on by default, `false` to turn off), `sock.readViewOnce`, `sock.sendRvo`, phone resend of empty placeholders (`placeholderResend`), Android login by default while capture is on (`spoofAndroid: false` to opt out), reply matching by media sha256 / thumbnail hash, decoder snapshot, reupload retry, thumbnail fallback, optional `recentFallback`, round video notes
* **group status:** `sock.upswgc(target, content, options)` (one group, several or `'all'`, media straight from a message with `from: m`, audio always a voice note, one result per group)
* **status:** `sock.markStatusSeen` / `readStatus`, `sock.statusReact` / `reactStatus` (all four routes, server acks checked), `sock.enableAutoStatus(options)` and the `autoStatus` socket option; incoming `<status>` stanzas are processed like messages (or acked) instead of being ignored
* **polls:** photo polls (`poll.values[].image`) with linked picture messages and hash-aware vote counting
* **usernames:** `getLIDForUsername`, `getUsernameForLID`, `username-mapping.update` / `username.update` events and a local mapping cache
* **media:** video width, height, duration and poster thumbnail from `ffprobe`/`ffmpeg`
* **pairing:** `companion_reg_refresh` redraws the QR with the same ref

### Bug Fixes

* **native flow:** the `<native_flow name>` follows the first valid button (`cta_copy` is sent as `cta_copy`); `mixed` only for carousels, unknown buttons or lists that break the grouping rules. Button names such as `constructor` are no longer looked up on the prototype
* **view-once:** the placeholder-resend request now sends a cleaned key (no device suffix, no participant in one-to-one chats or for your own messages) and `viewOnceCache.onDebug` traces the resend path
* **mex:** a few junk bytes in front of a JSON answer no longer break parsing
* **newsletter:** `cekIDSaluran` no longer fails with `Bad Request`; `w:mex` protobuf answers no longer throw `is not valid JSON`
* **retry:** retry receipts look the message up under the other LID/phone-number address of a 1:1 chat

### Notes

* The upstream base is still Baileys 7.0.0-rc14; the package version is now its own (0.0.3).
* New behaviour is tested against a fake server; items touching real WhatsApp servers (resend of view-once, Android login spoof, photo poll rendering, `<status>` stanza handling, status reactions) are not yet verified live.

# 7.0.0-rc14 (2026-07-29)



