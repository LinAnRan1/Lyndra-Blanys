<div align="center">

<img src="https://files.catbox.moe/0r4ck8.jpg" alt="Lyndrā-Blanys banner" width="100%" />

### Modded Baileys — Interactive Messages, AI Rich Responses, Albums & More

[![npm version](https://img.shields.io/npm/v/lyndra-blanys?color=CB3837&logo=npm&logoColor=white&style=for-the-badge)](https://www.npmjs.com/package/lyndra-blanys)
[![npm downloads](https://img.shields.io/npm/dm/lyndra-blanys?color=CB3837&logo=npm&logoColor=white&style=for-the-badge)](https://www.npmjs.com/package/lyndra-blanys)
[![License](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.0.3-8A2BE2?style=for-the-badge)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%3E%3D20.0.0-339933?logo=node.js&logoColor=white&style=for-the-badge)](https://nodejs.org)
[![ESM + CJS](https://img.shields.io/badge/ESM%20%2B%20CJS-F7DF1E?logo=javascript&logoColor=black&style=for-the-badge)](#)

---

**A modded build of [WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) 7.0.0-rc14**
with native support for interactive messages, album messages, photo polls, unified rich responses, newsletter helpers, status mentions, built-in view-once reading, a VoIP engine, and additional business/community utilities.

The official name is **Lyndrā-Blanys**; the npm package and folder name is `lyndra-blanys` (npm names cannot contain `ā`).
It ships as ESM (`import`) and CommonJS (`require`) from the same package.

</div>

---

## 🆕 Changelog / Updates (v0.0.3)

> [!NOTE]
> Everything below is covered by automated tests that run against a fake WhatsApp server. Items marked **(unverified live)** have not been confirmed on a real WhatsApp account yet. Please report what you see.

**1. Built-in View Once reading — `viewOnceCache`**

- Socket option `viewOnceCache`, **on by default** (`viewOnceCache: false` turns it off; or pass `{ ttl, maxEntries, placeholderResend, resendTimeoutMs, spoofAndroid, onCache, onStub }`). Every incoming view-once message is read and kept as it arrives, because WhatsApp strips the media from quoted copies.
- `sock.rvoInfo()` shows `loginAs` (`android` / `web`), how many view-once messages were captured, how many arrived as empty placeholders and how many resend requests the phone answered.
- Because it is on by default, the login identity is Android (login only, never pairing) and every incoming view-once is downloaded into a small in-memory cache (1 h, 50 items). Set `viewOnceCache: false` to keep the old behaviour; the methods then still exist and reject with a message saying so.
- `sock.sendrvo` is a lowercase alias of `sock.sendRvo`.
- `sock.rvo(m)` is the shortcut: reply to a view-once, call `sock.rvo(m)` and it is sent back to the chat (`{ to }` sends it elsewhere).
- `sock.readViewOnce(ref)` returns the saved media; `sock.sendRvo(jid, ref, { quoted })` sends it again. `ref` can be a message id, `{ id }`, or a message replying to the view-once. Lookup is by message id, so LID vs phone-number addresses do not matter.
- `placeholderResend` (on by default with `viewOnceCache`): when the server only sends an empty placeholder, the socket asks your phone to send the message again and waits for it (up to `resendTimeoutMs`). **(unverified live)**
- `spoofAndroid` (default on, `false` to opt out): login (never pairing) with an Android user agent without changing `browser`. **(unverified live)**
- Example of a dedicated Android-identity capture socket: [`contoh/rvo-socket.js`](contoh/rvo-socket.js).

```js
const sock = makeWASocket({ auth: state, browser: Browsers.android("Chrome"), viewOnceCache: true });
// reply to a view-once message, then:
await sock.sendRvo(jid, msg, { quoted: msg });
```

**2. Photo polls**

- `poll.values` now accepts `{ name, image }` entries. Each picture is uploaded once and sent as its own linked message; vote counting understands option hashes.

**3. Username ↔ LID mapping**

- `sock.getLIDForUsername(username)` and `sock.getUsernameForLID(lid)` (cache first, then USync). New events `username-mapping.update` and `username.update`; usernames are learned from incoming messages, notifications and contact sync.

**4. Channels (newsletter)**

- Fixed `cekIDSaluran` returning `Bad Request` (the metadata query needs its full variable set).
- `w:mex` answers that arrive as protobuf instead of JSON no longer crash with `is not valid JSON`; the channel id is read from the protobuf, and anything unknown fails with a clear error.

**5. Interactive messages**

- The `native_flow` name now follows the first valid button (`cta_copy` stays `cta_copy`); `mixed` is only used for carousels, unknown buttons or lists that break the grouping rules.

**6. Pairing and delivery**

- `companion_reg_refresh` is handled: the QR is redrawn with the same ref and a rotated secret instead of the pairing expiring.
- Retry receipts now also look a message up under the other address of a 1:1 chat (LID ↔ phone number) when the first lookup misses.

**7. Media**

- Video messages get `width`, `height`, `seconds` and a 480px poster thumbnail from `ffprobe`/`ffmpeg` when they are available, without overwriting values you pass yourself.

<details>
<summary><b>Earlier changes (up to v0.0.2)</b></summary>

**Fix `additionalNodes` conflict** — supplying a custom `<biz>` node in `additionalNodes` next to interactive messages no longer produces duplicate `<biz>` nodes in the stanza (which made WhatsApp silently reject the message).

**Built-in VoIP (voice call) engine** — the WebRTC and WASM engines are integrated for native WhatsApp voice calling, with no separate package.

**View Once anti-crash** — WhatsApp no longer sends the media for View Once messages to some linked devices. Robust parsing (`viewOnceMessageV3`, `ptvMessage`) now handles those empty placeholders without crashing your bot.

**Decryption retry fix (private chats)** — "Bad MAC" / decryption errors no longer close the connection. Together with a proper `getMessage` hook in your connection setup, the bot retries failed decryptions.

**AI Rich (`ORich`)** — the `ORich` class (an extension of `AIRich` from the message builder) generates AI response layouts easily:

```js
import { ORich } from "lyndra-blanys";

const rich = new ORich(sock)
  .addText("Hello from ORich AI!")
  .addSuggest(["Tell me more", "Next"]);

await rich.send(jid);
```

</details>

---

## Table of Contents

- [🆕 Changelog / Updates (v0.0.3)](#-changelog--updates-v003)
- [✨ Features](#-features)
- [✅ Requirements](#-requirements)
- [📁 What’s Inside This Repo](#-whats-inside-this-repo)
- [📦 Installation](#-installation)
  - [From NPM](#from-npm)
  - [Using Alias (Recommended for Lyndrā-MD Bots)](#using-alias-recommended-for-lyndrā-md-bots)
- [🛠️ Quick Start](#-quick-start)
  - [1. Project Setup](#1-project-setup)
  - [2. Install Dependencies](#2-install-dependencies)
  - [3. Create `index.js`](#3-create-indexjs)
  - [4. Run](#4-run)
  - [5. Pairing Code Example](#5-pairing-code-example)
- [🏗️ Architecture](#-architecture)
  - [Socket Layer Chain](#socket-layer-chain)
  - [Key Modules](#key-modules)
  - [Repository Layout](#repository-layout)
  - [Connection Flow](#connection-flow)
- [📡 Socket API Reference](#-socket-api-reference)
  - [Connection & Authentication](#connection--authentication)
  - [VoIP (Voice Calls)](#voip-voice-calls)
  - [Message Sending](#message-sending)
  - [View Once (RVO)](#view-once-rvo)
  - [Group Status (`sock.upswgc`)](#group-status-sockupswgc)
  - [Status (Seen & React)](#status-seen--react)
  - [Interactive Messages](#interactive-messages)
  - [Album Messages](#album-messages)
  - [AI Rich Response Messages](#ai-rich-response-messages)
  - [Code Block V2 (Unified Response)](#code-block-v2-unified-response)
  - [Link Message (Inline Embeds)](#link-message-inline-embeds)
  - [Other Message Types](#other-message-types)
  - [Newsletter Methods](#newsletter-methods)
  - [Username ↔ LID](#username--lid)
  - [Group Methods](#group-methods)
  - [Community Methods](#community-methods)
  - [Business Methods](#business-methods)
  - [Chat & Profile Methods](#chat--profile-methods)
  - [Privacy Settings](#privacy-settings)
- [📡 Event Reference](#-event-reference)
- [🔧 Utility Exports](#-utility-exports)
- [🏗️ Building This Package](#-building-this-package)
- [🔀 Differences from Official Baileys](#-differences-from-official-baileys)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)

---

## ✨ Features

| Feature                     | Description                                                                            | Status |
| --------------------------- | -------------------------------------------------------------------------------------- | ------ |
| **VoIP Voice Calls**        | Native VoIP engine (WASM/WebRTC) via `VoipClient`, single shared socket                | ✅     |
| **Interactive Messages**    | Native flow buttons, list/select menus, button wrappers, carousel support via `Dugong` | ✅     |
| **Album Messages**          | Multi-image/video album relay with count metadata and grouped delivery                 | ✅     |
| **Rich Response Helpers**   | `sendTable`, `sendList`, `sendCodeBlock`, `sendRichMessage`, `sendUnifiedResponse`     | ✅     |
| **Unified Response V2**     | `sendTableV2`, `sendCodeBlockV2`, `sendLinkV2` with Meta-AI-style unified sections     | ✅     |
| **Link Messages**           | Rich inline links with citations, proofs, and forwarded bot context                    | ✅     |
| **Latex Rendering Hooks**   | `sendLatex`, `sendLatexImage`, `sendLatexInlineImage` helper APIs                      | ✅     |
| **Payment Messages**        | Request payment messages with note/sticker support                                     | ✅     |
| **Product / Catalog**       | Business product messages, catalog fetch/create/update/delete, cover photo helpers     | ✅     |
| **Event / Poll Result**     | Event message builders and poll result snapshots                                       | ✅     |
| **Newsletter Extras**       | URL resolve, metadata fetch, create/update, bulk follow, admin utilities, live updates | ✅     |
| **Communities & Groups**    | Community CRUD, linked groups, invite workflows, join approval, labels                 | ✅     |
| **Status Mention**          | `sendStatusMention()` helper to mention users/groups in status flows                   | ✅     |
| **LID & Session Handling**  | LID↔PN mapping, session migration, retry/session recreation helpers                    | ✅     |
| **View Once Reading**       | `viewOnceCache`, `sock.readViewOnce`, `sock.sendRvo`, phone resend of empty placeholders | ✅   |
| **Photo Polls**             | `poll.values[].image` with linked picture messages and hash-aware vote counting        | ✅     |
| **Username ↔ LID**          | `getLIDForUsername`, `getUsernameForLID`, mapping events and a local cache             | ✅     |
| **In-memory Store**         | `makeInMemoryStore()` for chats, contacts and messages                                 | ✅     |
| **ESM + CommonJS**          | `import` and `require` both work from one package                                      | ✅     |
| **Build Output Ready**      | Published runtime in `lib/` and protobuf artifacts in `WAProto/`                       | ✅     |
| **TypeScript Declarations** | Included `.d.ts` files for exported APIs and socket methods                            | ✅     |

---

## ✅ Requirements

- **Node.js** `>= 20.0.0`
- ESM (`import`) or CommonJS (`require`) project; the examples below use ESM (`"type": "module"`)
- Optional: `ffmpeg` / `ffprobe` on the `PATH` for video metadata and thumbnails
- A persistent auth store implementation for production use
- Optional helpers depending on your use case:
  - `pino` for logging
  - `qrcode-terminal` if you want to render QR codes in the terminal yourself
  - `sharp`, `jimp`, `audio-decode`, `link-preview-js` for optional media/rich utilities

> [!TIP]
> CommonJS works too: `const { default: makeWASocket, useMultiFileAuthState } = require("lyndra-blanys");`

---

## 📁 What’s Inside This Repo

This is the source repository. The npm package ships only the compiled runtime (`lib/`, `WAProto/`).

| Path                  | Purpose                                                              |
| --------------------- | -------------------------------------------------------------------- |
| `src/`                | TypeScript/JavaScript sources: sockets, signal, utils, message builders |
| `lib/`                | Compiled ESM + CommonJS runtime and `.d.ts` files (published)        |
| `WAProto/`            | Generated protobuf runtime and typings (published)                   |
| `docs/`               | Guides: `GUIDE.md`, `API.md`, `GROUP-STATUS.md`, `EXPERIMENTAL.md`, …  |
| `contoh/`, `Example/` | Runnable examples (including `contoh/rvo-socket.js`)                 |
| `test/`, `src/__tests__/` | Jest and `node --test` suites                                    |
| `proto-extract/`      | Protobuf extraction/build assets                                     |
| `package.json`        | Package metadata, dependencies, scripts                              |

Treat `lib/index.js` and `lib/index.d.ts` as the public surface when you use the package.

--------------------- | ------------------------------------------------------ |
| `lib/`                | Main compiled runtime, types, socket layers, utilities |
| `WAProto/`            | Generated protobuf runtime and typings                 |
| `package.json`        | Published package metadata, dependencies, build script |
| `tsconfig.json`       | TypeScript config used for authoring/build pipeline    |
| `tsconfig.build.json` | Build-specific TS emit config targeting `lib/`         |
| `proto-extract/`      | Protobuf-related extraction/build assets               |

If you are documenting or integrating this project, treat `lib/index.js` and `lib/index.d.ts` as the primary public surface.

---

## 📦 Installation

### From NPM

```bash
npm install lyndra-blanys
```

Recommended companion packages for examples in this README:

```bash
npm install pino qrcode-terminal
```

### Using Alias (Recommended for Lyndrā-MD Bots)

Add to `package.json`:

```json
{
  "dependencies": {
    "lyndra": "npm:lyndra-blanys@latest"
  }
}
```

Then run:

```bash
npm install
```

> [!TIP]
> With the alias you import `from "lyndra"` instead of `from "lyndra-blanys"`; the examples in this README use the real package name.

> [!NOTE]
> Peer dependencies such as `sharp`, `jimp`, `audio-decode`, and `link-preview-js` are optional. Install only what your bot features need.

---

## 🛠️ Quick Start

### 1. Project Setup

```bash
mkdir my-bot && cd my-bot
npm init -y
```

For the ESM examples below, `package.json` needs `"type": "module"`:

```json
{
  "name": "my-bot",
  "type": "module",
  "dependencies": {
    "lyndra-blanys": "latest"
  }
}
```

> [!IMPORTANT]
> `"type": "module"` is needed for `import` syntax. Without it, use `require` (see the CommonJS tip above).

### 2. Install Dependencies

```bash
npm install lyndra-blanys pino qrcode-terminal
```

### 3. Create `index.js`

```js
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  Browsers,
} from "lyndra-blanys";
import pino from "pino";
import qrcode from "qrcode-terminal";

const logger = pino({ level: "silent" });

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./session");

  const sock = makeWASocket({
    auth: state,
    logger,
    browser: Browsers.ubuntu("Chrome"),
    syncFullHistory: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      qrcode.generate(qr, { small: true });
    }

    if (connection === "close") {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !==
        DisconnectReason.loggedOut;
      if (shouldReconnect) startBot();
    }
    if (connection === "open") console.log("Connected!");
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;

    const text =
      msg.message.conversation || msg.message.extendedTextMessage?.text || "";

    if (text === ".ping") {
      await sock.sendMessage(msg.key.remoteJid, { text: "Pong!" });
    }
  });
}

startBot();
```

### 4. Run

```bash
node index.js
```

Scan the QR code, wait until the socket reaches `connection: "open"`, then send `.ping` to test.

### 5. Pairing Code Example

If you prefer pairing code over QR:

```js
const sock = makeWASocket({
  auth: state,
  logger,
  browser: Browsers.windows("Chrome"),
});

sock.ev.on("connection.update", async ({ connection }) => {
  if (connection === "connecting") {
    const code = await sock.requestPairingCode("6281234567890");
    console.log("Pairing code:", code);
  }
});
```

You can also provide your own custom pairing code:

```js
const code = await sock.requestPairingCode("6281234567890", "A1B2C3D4");
console.log("Custom pairing code:", code);
```

Custom pairing codes must be exactly `8` characters.

> [!WARNING]
> `printQRInTerminal` still exists in the type surface for compatibility, but it is **deprecated** in the current build. Prefer handling the `qr` value from `connection.update` yourself.

---

## 🏗️ Architecture

### Socket Layer Chain

Each socket layer extends the previous via composition, adding functionality from bottom to top:

```
makeSocket          → WebSocket + Noise protocol + pre-key management
  makeChatsSocket   → App state sync + chat modifications + profile
    makeGroupsSocket → Group CRUD + participant management
      makeMessagesSendSocket → Message sending + rich messages + relay
        makeMessagesRecvSocket → Message receiving + decryption + notifications
          makeBusinessSocket   → Product catalog + business profile
            makeCommunitiesSocket → Community CRUD + sub-groups
              makeNewsletterSocket → Newsletter follow/unfollow/metadata
                makeWASocket      ← TOP LEVEL EXPORT
```

### Key Modules

| Module       | Path            | Description                                                      |
| ------------ | --------------- | ---------------------------------------------------------------- |
| **Socket**   | `lib/Socket/`   | Connection, messaging, groups, newsletter, business, communities |
| **Signal**   | `lib/Signal/`   | Signal protocol: 1:1 encryption, group SenderKey, LID mapping    |
| **WABinary** | `lib/WABinary/` | Binary node encoding/decoding, JID utilities                     |
| **Utils**    | `lib/Utils/`    | Crypto, auth state, noise handler, rich messages, media          |
| **WAProto**  | `WAProto/`      | Compiled protobuf encode/decode                                  |
| **WAUSync**  | `lib/WAUSync/`  | User sync protocol (contact, device, LID)                        |
| **WAM**      | `lib/WAM/`      | WhatsApp analytics binary encoding                               |
| **Types**    | `lib/Types/`    | Full TypeScript type definitions                                 |

### Repository Layout

- `src/` holds the sources; `npm run build` compiles them into `lib/` (ESM) and `lib/cjs/` (CommonJS)
- Public API discovery: `lib/index.js`, `lib/index.d.ts`, `lib/Socket/*.d.ts`, `lib/Utils/*.d.ts`
- Longer guides live in [`docs/`](docs/): [`GUIDE.md`](docs/GUIDE.md), [`API.md`](docs/API.md), [`GROUP-STATUS.md`](docs/GROUP-STATUS.md), [`EXPERIMENTAL.md`](docs/EXPERIMENTAL.md), [`ANCHORGUARD.md`](docs/ANCHORGUARD.md), [`BUGLOGS.md`](docs/BUGLOGS.md)

### Connection Flow

1. WebSocket connect → Noise XX handshake (Curve25519 + AES-256-GCM)
2. QR code or Pairing Code authentication
3. `CB:success` → upload pre-keys → send passive IQ → emit `connection: 'open'`
4. Store own LID↔PN mapping, migrate own session
5. Buffer events → process offline notifications → flush → `receivedPendingNotifications: true`

---

## 📡 Socket API Reference

### Connection & Authentication

```js
const sock = makeWASocket({
  auth: state, // AuthenticationState from useMultiFileAuthState
  logger, // pino logger instance
  browser: Browsers.ubuntu("Chrome"), // Browser identity
  version: [2, 3000, 1035194821], // WA version
  connectTimeoutMs: 20_000, // Connection timeout
  defaultQueryTimeoutMs: 60_000, // Query timeout
  retryRequestDelayMs: 250, // Retry delay
  maxMsgRetryCount: 5, // Max message retry count
  enableRecentMessageCache: true, // Enable message retry manager
  enableAutoSessionRecreation: true,
  syncFullHistory: false, // Sync full chat history
  shouldIgnoreJid: (jid) => false, // Filter specific JIDs
  qrTimeout: 60_000,
  generateHighQualityLinkPreview: false,
});
```

**Pairing Code Authentication:**

```js
const sock = makeWASocket({
  auth: state,
  logger,
  browser: Browsers.windows("Chrome"),
});

sock.ev.on("connection.update", async ({ connection, qr, isNewLogin }) => {
  if (qr) {
    // QR code available (fallback)
  }
});

// Request pairing code
const code = await sock.requestPairingCode("6281234567890");
console.log("Pairing code:", code); // e.g. "A1B2-C3D4"
```

**Authentication State:**

```js
import { useMultiFileAuthState } from "lyndra-blanys";

const { state, saveCreds } = await useMultiFileAuthState("./session");
// state.creds → credentials (me, platform, noise keys, etc.)
// state.keys → SignalKeyStore (pre-keys, sessions, identity keys, etc.)
// saveCreds() → persist credentials to disk
```

**Custom Data Store / Memory Store Pattern:**

```js
import {
  BufferJSON,
  initAuthCreds,
  makeCacheableSignalKeyStore,
} from "lyndra-blanys";

const credsStore = new Map();
const keyStoreData = new Map();

const creds = credsStore.get("creds") || initAuthCreds();

const keys = makeCacheableSignalKeyStore({
  get: async (type, ids) => {
    const data = {};
    for (const id of ids) {
      data[id] = keyStoreData.get(`${type}:${id}`);
    }
    return data;
  },
  set: async (data) => {
    for (const category in data) {
      for (const id in data[category]) {
        const value = data[category][id];
        const key = `${category}:${id}`;
        if (value == null) keyStoreData.delete(key);
        else keyStoreData.set(key, value);
      }
    }
  },
});

const state = { creds, keys };

const saveCreds = async () => {
  credsStore.set(
    "creds",
    JSON.parse(
      JSON.stringify(state.creds, BufferJSON.replacer),
      BufferJSON.reviver,
    ),
  );
};
```

A simple in-memory store for chats, contacts and messages is built in:

```js
import { makeInMemoryStore } from "lyndra-blanys";

const store = makeInMemoryStore({});
store.bind(sock.ev);
const msg = await store.loadMessage(jid, id);
```

Auth state options:

- `useMultiFileAuthState()` for bot/local usage
- `initAuthCreds()` + custom `SignalKeyStore` for DB/Redis/in-memory persistence
- `makeCacheableSignalKeyStore()` when you want faster repeated key access with caching

> [!WARNING]
> `useMultiFileAuthState()` is convenient for bots and local testing, but the package itself warns against using it as your long-term production persistence layer. For production, write your own SQL/NoSQL-backed auth store.

**Useful companion helpers:**

```js
import {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} from "lyndra-blanys";

const { version, isLatest } = await fetchLatestBaileysVersion();
console.log(version, isLatest);
```

---

### VoIP (Voice Calls)

The VoIP engine is built into `lyndra-blanys` through `VoipClient` and uses the shared socket (no second pairing). The WebAssembly assets are included.

**Start the VoIP client:**

```js
import { VoipClient, CallState } from "lyndra-blanys";

// Do this AFTER connection === "open"
if (!global.voipClient) {
  global.voipClient = new VoipClient();
  await global.voipClient.connectWithSocket(sock);
  console.log("VoIP engine ready!");
}
```

**Place a call:**

```js
try {
  // Call a phone number (PN)
  const call = await global.voipClient.call("6281234567890", {
    durationMs: 60000, // timeout in ms
    audioSource: "silence", // or "mic" / "file" (needs audio-feeder & ffmpeg)
  });

  call.on("ringing", () => console.log("Ringing..."));
  call.on("connected", () => console.log("Connected!"));
  call.on("ended", (reason) => console.log("Call ended:", reason));

  // Wait until the call ends
  await call.waitForEnd();
} catch (e) {
  console.error("Call failed:", e);
}
```

---

### Message Sending

```js
// Text
await sock.sendMessage(jid, { text: "Hello!" });

// Text with mention
await sock.sendMessage(jid, {
  text: "Hello @628xxx!",
  mentions: ["628xxx@s.whatsapp.net"],
});

// Image
await sock.sendMessage(jid, {
  image: { url: "./photo.jpg" },
  caption: "A photo",
});

// Video
await sock.sendMessage(jid, {
  video: { url: "./video.mp4" },
  caption: "A video",
  gifPlayback: false,
});

// Audio
await sock.sendMessage(jid, {
  audio: { url: "./audio.ogg" },
  mimetype: "audio/ogg; codecs=opus",
  ptt: true, // voice note
});

// Sticker
await sock.sendMessage(jid, {
  sticker: { url: "./sticker.webp" },
});

// Sticker pack
await sock.sendMessage(
  jid,
  makeStickerPack({
    name: "Lyndrā Starter Pack",
    publisher: "Lyndrā",
    description: "Starter sticker pack",
    stickers: [
      { url: "./stickers/1.webp", emojis: ["🔥"] },
      { url: "./stickers/2.webp", emojis: ["😎"] },
    ],
    cover: { url: "./stickers/cover.webp" },
  }),
);

// Document
await sock.sendMessage(jid, {
  document: { url: "./file.pdf" },
  fileName: "document.pdf",
  mimetype: "application/pdf",
});

// Reaction
await sock.sendMessage(jid, {
  react: { key: msg.key, text: "👍" },
});

// Location
await sock.sendMessage(jid, {
  location: {
    degreesLatitude: -6.2,
    degreesLongitude: 106.8,
    name: "Jakarta",
  },
});

// Contact
await sock.sendMessage(jid, {
  contacts: {
    displayName: "Contacts",
    contacts: [
      { vcard: "BEGIN:VCARD\nVERSION:3.0\nFN:John\nTEL:+628xxx\nEND:VCARD" },
    ],
  },
});

// Poll
await sock.sendMessage(jid, {
  poll: {
    name: "Vote!",
    values: ["Option A", "Option B", "Option C"],
    selectableCount: 1,
  },
});

// Photo poll (each option may carry a picture)
await sock.sendMessage(jid, {
  poll: {
    name: "Which logo?",
    values: [
      { name: "Logo A", image: { url: "./a.jpg" } },
      { name: "Logo B", image: { url: "./b.jpg" } },
    ],
    selectableCount: 1,
  },
});

// Forward message
await sock.sendMessage(jid, {
  forward: msg,
  forwardingScore: 1,
  isForwarded: true,
});

// Delete message
await sock.sendMessage(jid, { delete: msg.key });

// Edit message
await sock.sendMessage(jid, {
  text: "Edited text",
  edit: msg.key,
});
```

---

### View Once (RVO)

```js
const sock = makeWASocket({
  auth: state,
  browser: Browsers.android("Chrome"),
  viewOnceCache: true, // or { ttl, maxEntries, placeholderResend, resendTimeoutMs, spoofAndroid, onCache, onStub }
});

// reply to a view-once message "m", then:
const saved = await sock.readViewOnce(m); // { mediaType, buffer | text, mimetype, caption, ptt }
await sock.sendRvo(jid, m, { quoted: m });
```

- Only view-once messages that arrive **after** the socket starts can be read, because WhatsApp removes the media from quoted copies.
- If the server only sends an empty placeholder, the socket asks your phone to send the message again (`placeholderResend`, on by default) and waits up to `resendTimeoutMs` (15 s). `readViewOnce` then fails with a clear error (status 424) if the phone does not answer.
- `spoofAndroid` is **on by default** (together with `viewOnceCache`): login (never pairing) uses an Android user agent without changing `browser`, so the server sends the full view-once. Opt out with `spoofAndroid: false`. Restart the socket for it to apply. **(unverified live)**
- Replies are also matched by the media sha256 and thumbnail hash of the quoted preview; a decoder snapshot is used when the upserted copy lost its media info; an expired URL is refreshed once (`updateMediaMessage`); if the download still fails, `thumbnailFallback` (default on) saves the preview picture (`thumbnailOnly: true`). `recentFallback: true` (off by default) picks the newest view-once of the same kind in the chat as a last resort. Round video notes are supported. **(unverified live)**
- Details: [`docs/GUIDE.md`](docs/GUIDE.md) section "RVO bawaan socket".

---

### Group Status (`sock.upswgc`)

```js
await sock.upswgc(m.chat, { text: 'halo' })                     // one group
await sock.upswgc('all', { from: m }, { delayMs: 1500 })        // every group; media of m (or of the message it replies to)
await sock.upswgc(m.chat, { from: m })                          // audio becomes a voice note first (needs ffmpeg for non-opus)
```

- Works out of the box (no config). Returns `{ total, sent, failed, results }`, one result per group, one failure never stops the rest.
- `from: m` downloads the media itself, so no `m.quoted.download()` is needed. Options: `delayMs`, `style`, `exclude`, `onProgress`.

### Status (Seen & React)

```js
await sock.markStatusSeen(msg)                 // msg or msg.key of a status; also an array
const r = await sock.statusReact(msg, '🔥')    // emoji or an array to pick from; { ok, accepted, routes }
const auto = sock.enableAutoStatus({ view: true, react: true, emojis: ['🔥', '💚'], delayRangeMs: [500, 2500] })
auto.stop()
// or in the socket config: autoStatus: true  (views only)  |  autoStatus: { view: true, react: true, emojis: ['💚'] }
```

- `statusReact` sends the reaction by DM (LID and phone number) and by the status broadcast (LID and phone number) and checks the server's ack of each, so `routes` shows which were really accepted; it throws when none were (`throwOnFail: false` to get the result instead).
- The watcher keeps a short random delay, limited concurrency, no repeats, skips statuses older than `maxAgeSec` (24 h), reactions and your own.
- Incoming `<status>` stanzas are now handled like messages (or acked) instead of being ignored. **(unverified live)**

### Interactive Messages

**Native Flow Buttons:**

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    title: "Welcome!",
    footer: "Powered by Lyndrā",
    buttons: [
      {
        name: "quick_reply",
        buttonParamsJson: JSON.stringify({
          display_text: "Menu",
          id: "menu",
        }),
      },
      {
        name: "cta_url",
        buttonParamsJson: JSON.stringify({
          display_text: "Website",
          url: "https://example.com",
        }),
      },
      {
        name: "cta_copy",
        buttonParamsJson: JSON.stringify({
          display_text: "Copy Code",
          copy_code: "Lyndrā2024",
        }),
      },
    ],
    header: "Choose an option",
    image: { url: "https://example.com/banner.jpg" },
  },
});
```

**List Menu (single_select):**

```js
await sock.sendMessage(jid, {
  interactiveMessage: {
    title: "Select Category",
    footer: "Powered by Lyndrā",
    buttons: [
      {
        name: "single_select",
        buttonParamsJson: JSON.stringify({
          title: "Menu",
          sections: [
            {
              title: "Games",
              rows: [
                { title: "Quiz", id: ".quiz" },
                { title: "Tebak Gambar", id: ".tebakgambar" },
              ],
            },
            {
              title: "Tools",
              rows: [
                { title: "Sticker", id: ".sticker" },
                { title: "TTS", id: ".tts" },
              ],
            },
          ],
        }),
      },
    ],
    header: "Bot Menu",
  },
});
```

---

### Album Messages

```js
await sock.sendMessage(jid, {
  albumMessage: [
    { image: { url: "./photo1.jpg" }, caption: "First" },
    { image: { url: "./photo2.jpg" }, caption: "Second" },
    { video: { url: "./clip.mp4" }, caption: "Video" },
  ],
});
```

> [!NOTE]
> Albums automatically set `expectedImageCount` and `expectedVideoCount` based on array content.

---

### AI Rich Response Messages

Send messages styled like Meta AI — tables, code blocks, and rich text. All rendered via `botForwardedMessage` > `richResponseMessage`.

**Table (with heading):**

```js
await sock.sendTable(
  jid,
  "Java vs JavaScript",
  ["Feature", "Java", "JavaScript"],
  [
    ["Type", "Compiled", "Interpreted"],
    ["Typing", "Static", "Dynamic"],
    ["Main Use", "Enterprise", "Web, Full-stack"],
  ],
  quoted,
  {
    headerText: "Comparison:",
    footer: "Hope this helps!",
  },
);
```

**List (without heading):**

```js
await sock.sendList(
  jid,
  "Bot Info",
  [
    ["Name", "Lyndrā AI"],
    ["Version", "2.4.0"],
    ["Developer", "Lin"],
  ],
  quoted,
  { footer: "© Lyndrā AI" },
);
```

**Code Block V1 (basic syntax highlighting):**

```js
await sock.sendCodeBlock(
  jid,
  `const greeting = "Hello World"
function sayHello(name) {
    return greeting + " " + name
}
sayHello("Lyndrā")`,
  quoted,
  {
    language: "javascript",
    title: "Example Code",
    footer: "Powered by Lyndrā",
  },
);
```

**Supported V1 languages:** `javascript`, `typescript`, `python`

**Table V2 (Unified Response):**

The V2 table uses the **unified response** format with `GenATableUXPrimitive` typename and base64-encoded data, matching the Meta AI rich response protocol.

**Features over V1:**

- String-based table input with flexible delimiters (`|` or `,` for columns, `;;` for rows)
- Unified response sections with `GenATableUXPrimitive` / `GenAIMarkdownTextUXPrimitive` typenames
- Dual output: `rows` (for submessages) + `unified_rows` (for sections)
- Enhanced `contextInfo` with `botMessageSharingInfo`

```js
await sock.sendTableV2(
  jid,
  [
    "Java vs JavaScript", // title
    "Feature | Java | JavaScript", // header (pipe-delimited)
    "Type | Compiled | Interpreted;;Typing | Static | Dynamic;;Main Use | Enterprise | Web, Full-stack", // rows (;; separated, | or , delimited)
  ],
  quoted,
  {
    headerText: "Comparison:",
    text: "Here is a comparison table:",
    footer: "Hope this helps!",
  },
);
```

**Input format:**

- `table[0]` — title string
- `table[1]` — header row (columns separated by `|` or `,`)
- `table[2+]` — data rows (rows separated by `;;`, columns by `|` or `,`)

**V2 Options:**

| Option       | Type     | Default | Description                                          |
| ------------ | -------- | ------- | ---------------------------------------------------- |
| `title`      | `string` | —       | Title (used if `headerText` not set)                 |
| `headerText` | `string` | —       | Text shown before the table                          |
| `text`       | `string` | —       | Markdown text section (GenAIMarkdownTextUXPrimitive) |
| `footer`     | `string` | —       | Text shown after the table                           |

---

### Code Block V2 (Unified Response)

The V2 code block uses the **unified response** format with `sections/view_model/primitive` structure and base64-encoded data, matching the Meta AI rich response protocol exactly.

**Features over V1:**

- 6 language families with keyword detection
- `/* */` block comment support
- `#` comment support for python/bash/lua
- Hex/binary/octal number literals
- Dual token output: numeric `codeBlock` + string-typed `unified_codeBlock`
- Unified response sections with `GenAICodeUXPrimitive` / `GenAIMarkdownTextUXPrimitive` typenames
- Enhanced `contextInfo` with `botMessageSharingInfo`

```js
await sock.sendCodeBlockV2(
  jid,
  `package main

import "fmt"

func main() {
    fmt.Println("Hello, World!")
}`,
  quoted,
  {
    language: "go",
    title: "Go Example",
    text: "Here is a Go code snippet:",
    footer: "Powered by Lyndrā",
  },
);
```

**Supported V2 languages:**

| Language Key | Aliases                  |
| ------------ | ------------------------ |
| `javascript` | `js`, `typescript`, `ts` |
| `python`     | `py`                     |
| `go`         | `golang`                 |
| `lua`        | —                        |
| `bash`       | `sh`, `shell`            |

**V2 Options:**

| Option     | Type     | Default        | Description                                          |
| ---------- | -------- | -------------- | ---------------------------------------------------- |
| `language` | `string` | `'javascript'` | Programming language for syntax highlighting         |
| `title`    | `string` | —              | Title text shown before the code block               |
| `text`     | `string` | —              | Markdown text section (GenAIMarkdownTextUXPrimitive) |
| `footer`   | `string` | —              | Footer text shown after the code block               |

**V2 Token Types:**

| Code | V1 Name   | V2 Name   | Description                                        |
| ---- | --------- | --------- | -------------------------------------------------- |
| 0    | `DEFAULT` | `DEFAULT` | Normal text, whitespace, operators                 |
| 1    | `KEYWORD` | `KEYWORD` | Language keywords (`const`, `func`, `if`, etc.)    |
| 2    | `METHOD`  | `METHOD`  | Function/method calls (identifier followed by `(`) |
| 3    | `STRING`  | `STR`     | String literals (`"..."`, `'...'`, `` `...` ``)    |
| 4    | `NUMBER`  | `NUMBER`  | Numeric values (int, float, hex, binary, octal)    |
| 5    | `COMMENT` | `COMMENT` | Comments (`//`, `/* */`, `#`)                      |

---

### Link Message (Inline Embeds)

Send rich text with inline clickable links using `{{IE_N}}display_text{{/IE_N}}` placeholders, with optional citation metadata and verification proofs.

```js
await sock.sendLink(
  jid,
  "Upload results:\n✅ Freeimage\n🔗 Klik: {{IE_0}}link disini{{/IE_0}}\n✅ Yardsansh\n🔗 Klik: {{IE_1}}link disini{{/IE_1}}",
  ["https://example.com/upload1", "https://example.com/upload2"],
  quoted,
  {
    headerText: "📁 Media Uploader V3",
    footer: "✨ Selesai!",
    botJid: "867051314767696@bot",
    forwardingScore: 3,
    citations: [
      {
        sourceTitle: "Freeimage",
        citationNumber: 1,
        faviconCdnUrl: "https://cdn.example.com/favicon.ico",
      },
      { sourceTitle: "Yardsansh", citationNumber: 2 },
    ],
    proofs: [
      {
        version: 1,
        useCase: 1,
        signature: "base64signature==",
        certificateChain: ["base64cert1", "base64cert2"],
      },
    ],
  },
);
```

**Link Options:**

| Option            | Type         | Default                 | Description                           |
| ----------------- | ------------ | ----------------------- | ------------------------------------- |
| `headerText`      | `string`     | —                       | Text shown before the link content    |
| `footer`          | `string`     | —                       | Text shown after the link content     |
| `botJid`          | `string`     | `'867051314767696@bot'` | Bot JID for forwardedAiBotMessageInfo |
| `forwardingScore` | `number`     | `3`                     | Forward score for context info        |
| `citations`       | `Citation[]` | `[]`                    | Citation metadata entries             |
| `proofs`          | `Proof[]`    | `[]`                    | Verification proof entries            |

**Citation object:**

| Field            | Type     | Description                                  |
| ---------------- | -------- | -------------------------------------------- |
| `sourceQuery`    | `string` | Source query text                            |
| `faviconCdnUrl`  | `string` | CDN URL for favicon                          |
| `citationNumber` | `number` | Citation index (auto-incremented if omitted) |
| `sourceTitle`    | `string` | Title of the source                          |

**Proof object:**

| Field              | Type       | Description              |
| ------------------ | ---------- | ------------------------ |
| `version`          | `number`   | Proof version            |
| `useCase`          | `number`   | Use case identifier      |
| `signature`        | `string`   | Base64 signature         |
| `certificateChain` | `string[]` | Base64 certificate chain |

**Link V2 (search-result style):**

```js
await sock.sendLinkV2(
  jid,
  "Search results:\n- {{IE_0}}Official docs{{/IE_0}}\n- {{IE_1}}GitHub repo{{/IE_1}}",
  [
    {
      url: "https://www.npmjs.com/package/lyndra-blanys",
      displayName: "Official docs",
      sourceDisplayName: "npm",
      sourceSubtitle: "package registry",
    },
    {
      url: "https://github.com/LinAnRan1/lin-baileys",
      displayName: "GitHub repo",
      sourceDisplayName: "github",
      sourceSubtitle: "source hosting",
    },
  ],
  quoted,
  {
    headerText: "Lyndrā-Blanys",
    footer: "Reference links",
    searchEngine: "MAME",
  },
);
```

---

### Other Message Types

**Payment Request:**

```js
await sock.sendMessage(jid, {
  requestPaymentMessage: {
    amount: 50000,
    currency: "IDR",
    note: "Payment for order #123",
    from: "628xxx@s.whatsapp.net",
  },
});
```

**Event:**

```js
await sock.sendMessage(jid, {
  eventMessage: {
    name: "Community Meetup",
    description: "Join us for the monthly meetup!",
    startTime: Date.now() + 86400000,
    endTime: Date.now() + 90000000,
    location: {
      name: "Jakarta",
      degreesLatitude: -6.2,
      degreesLongitude: 106.8,
    },
  },
});
```

**Poll Result:**

```js
await sock.sendMessage(jid, {
  pollResultMessage: {
    name: "Favorite Color?",
    pollVotes: [
      { optionName: "Red", optionVoteCount: 42 },
      { optionName: "Blue", optionVoteCount: 38 },
      { optionName: "Green", optionVoteCount: 25 },
    ],
  },
});
```

**Status with Mentions:**

```js
await sock.sendStatusMention({ text: "Big update coming!" }, [
  "628xxx@s.whatsapp.net",
  "groupid@g.us",
]);
```

**Product Message:**

```js
await sock.sendMessage(jid, {
  productMessage: {
    title: "Wireless Headphones",
    description: "High quality bluetooth headphones",
    productId: "WH-001",
    retailerId: "Lyndrā-shop",
    url: "https://example.com/product",
    priceAmount1000: 299000,
    currencyCode: "IDR",
    thumbnail: { url: "https://example.com/product.jpg" },
    body: "Check out this product!",
    footer: "Lyndrā Shop",
    buttons: [
      {
        name: "quick_reply",
        buttonParamsJson: JSON.stringify({
          display_text: "Buy Now",
          id: "buy_wh001",
        }),
      },
    ],
  },
});
```

**Mixed Rich Message (custom submessages):**

```js
await sock.sendRichMessage(
  jid,
  [
    { messageType: 2, messageText: "Here is some info:" },
    {
      messageType: 4,
      tableMetadata: {
        title: "Stats",
        rows: [
          { items: ["Metric", "Value"], isHeading: true },
          { items: ["Users", "1000"] },
          { items: ["Uptime", "99.9%"] },
        ],
      },
    },
    { messageType: 2, messageText: "And some code:" },
    {
      messageType: 5,
      codeMetadata: {
        codeLanguage: "javascript",
        codeBlocks: [{ highlightType: 0, codeContent: 'console.log("OK")' }],
      },
    },
  ],
  quoted,
);
```

**SubMessage Types:**

| messageType | Name          | Payload Field          |
| ----------- | ------------- | ---------------------- |
| 0           | UNKNOWN       | —                      |
| 1           | GRID_IMAGE    | `gridImageMetadata`    |
| 2           | TEXT          | `messageText`          |
| 3           | INLINE_IMAGE  | `imageMetadata`        |
| 4           | TABLE         | `tableMetadata`        |
| 5           | CODE          | `codeMetadata`         |
| 6           | DYNAMIC       | `dynamicMetadata`      |
| 7           | MAP           | `mapMetadata`          |
| 8           | LATEX         | `latexMetadata`        |
| 9           | CONTENT_ITEMS | `contentItemsMetadata` |

---

### Newsletter Methods

```js
// Resolve channel URL to metadata
const info = await sock.cekIDSaluran("https://whatsapp.com/channel/xxxxx");
console.log(info.name, info.subscribers);

// Bulk follow multiple channels
await sock.newsletterMultipleFollow("id1@newsletter id2@newsletter");

// Fetch all subscribed channels
const channels = await sock.newsletterFetchAllSubscribe();

// Generic action (follow/unfollow/mute/unmute)
await sock.newsletterAction("id@newsletter", "follow");

// Create newsletter
const nl = await sock.newsletterCreate("My Channel", "Description");

// Update newsletter
await sock.newsletterUpdate("id@newsletter", { name: "New Name" });

// Get subscriber count
const { subscribers } = await sock.newsletterSubscribers("id@newsletter");

// Get metadata
const meta = await sock.newsletterMetadata("jid", "id@newsletter");

// Follow / Unfollow
await sock.newsletterFollow("id@newsletter");
await sock.newsletterUnfollow("id@newsletter");

// Mute / Unmute
await sock.newsletterMute("id@newsletter");
await sock.newsletterUnmute("id@newsletter");

// Update name / description / picture
await sock.newsletterUpdateName("id@newsletter", "New Name");
await sock.newsletterUpdateDescription("id@newsletter", "New Desc");
await sock.newsletterUpdatePicture("id@newsletter", mediaUpload);
await sock.newsletterRemovePicture("id@newsletter");

// React to message
await sock.newsletterReactMessage("id@newsletter", serverId, "👍");

// Fetch messages
const msgs = await sock.newsletterFetchMessages("id@newsletter", 50, 0, 0);

// Admin operations
const count = await sock.newsletterAdminCount("id@newsletter");
await sock.newsletterChangeOwner("id@newsletter", newOwnerJid);
await sock.newsletterDemote("id@newsletter", userJid);
await sock.newsletterDelete("id@newsletter");
```

---

### Username ↔ LID

```js
const lid = await sock.getLIDForUsername("some_user");
const username = await sock.getUsernameForLID("123456789@lid");

sock.ev.on("username-mapping.update", ({ lid, username }) => {});
sock.ev.on("username.update", (updates) => {});
```

---

### Group Methods

```js
// Fetch group metadata
const meta = await sock.groupMetadata("id@g.us");

// Create group
const group = await sock.groupCreate("My Group", ["628xxx@s.whatsapp.net"]);

// Leave group
await sock.groupLeave("id@g.us");

// Update subject / description
await sock.groupUpdateSubject("id@g.us", "New Subject");
await sock.groupUpdateDescription("id@g.us", "New Description");

// Participant actions: add, remove, promote, demote
const result = await sock.groupParticipantsUpdate(
  "id@g.us",
  ["628xxx@s.whatsapp.net"],
  "add", // 'remove' | 'promote' | 'demote'
);

// Handle join requests
const requests = await sock.groupRequestParticipantsList("id@g.us");
await sock.groupRequestParticipantsUpdate(
  "id@g.us",
  ["628xxx@s.whatsapp.net"],
  "approve",
);

// Invite code
const code = await sock.groupInviteCode("id@g.us");
await sock.groupRevokeInvite("id@g.us");
await sock.groupAcceptInvite("ABCDE12345");
const info = await sock.groupGetInviteInfo("ABCDE12345");

// Settings: announcement, not_announcement, locked, unlocked
await sock.groupSettingUpdate("id@g.us", "announcement");
await sock.groupSettingUpdate("id@g.us", "locked");

// Member add mode / Join approval
await sock.groupMemberAddMode("id@g.us", "admin_add");
await sock.groupJoinApprovalMode("id@g.us", "on");

// Toggle disappearing messages
await sock.groupToggleEphemeral("id@g.us", 86400); // 24h

// Fetch all participating groups
const groups = await sock.groupFetchAllParticipating();

// Update member label
await sock.updateMemberLabel("id@g.us", "VIP");
```

---

### Community Methods

```js
// Fetch community metadata
const meta = await sock.communityMetadata("communityid@g.us");

// Create community
const community = await sock.communityCreate(
  "Our Community",
  "Community description",
);

// Create a subgroup under a community
const subgroup = await sock.communityCreateGroup(
  "Announcements",
  ["628xxx@s.whatsapp.net"],
  "communityid@g.us",
);

// Link / unlink an existing group
await sock.communityLinkGroup("groupid@g.us", "communityid@g.us");
await sock.communityUnlinkGroup("groupid@g.us", "communityid@g.us");

// Fetch linked groups
const linked = await sock.communityFetchLinkedGroups("communityid@g.us");

// Invite handling
const code = await sock.communityInviteCode("communityid@g.us");
await sock.communityRevokeInvite("communityid@g.us");
await sock.communityAcceptInvite(code);
const inviteInfo = await sock.communityGetInviteInfo(code);

// Requests / participants
const requests =
  await sock.communityRequestParticipantsList("communityid@g.us");
await sock.communityRequestParticipantsUpdate(
  "communityid@g.us",
  ["628xxx@s.whatsapp.net"],
  "approve",
);
await sock.communityParticipantsUpdate(
  "communityid@g.us",
  ["628xxx@s.whatsapp.net"],
  "add",
);

// Settings
await sock.communityUpdateSubject("communityid@g.us", "New Subject");
await sock.communityUpdateDescription("communityid@g.us", "New Description");
await sock.communityToggleEphemeral("communityid@g.us", 86400);
await sock.communitySettingUpdate("communityid@g.us", "announcement");
await sock.communityMemberAddMode("communityid@g.us", "admin_add");
await sock.communityJoinApprovalMode("communityid@g.us", "on");

// Leave / list all
await sock.communityLeave("communityid@g.us");
const communities = await sock.communityFetchAllParticipating();
```

---

### Business Methods

```js
// Catalog
const { products, nextPageCursor } = await sock.getCatalog({
  jid: "628xxx@s.whatsapp.net",
  limit: 10,
});

const { collections } = await sock.getCollections("628xxx@s.whatsapp.net", 10);

// Orders
const order = await sock.getOrderDetails(orderId, tokenBase64);

// Product CRUD
const product = await sock.productCreate({
  name: "Premium Package",
  description: "Official premium plan",
  price: 150000,
  currency: "IDR",
  originCountryCode: "ID",
  images: [mediaUpload],
});

await sock.productUpdate(product.id, {
  name: "Premium Package Plus",
  description: "Official premium plan plus",
  price: 175000,
  currency: "IDR",
  images: [mediaUpload],
});

await sock.productDelete([product.id]);

// Business profile
await sock.updateBusinessProfile({
  address: "Jakarta, Indonesia",
  description: "Official store",
  websites: ["https://example.com"],
  email: "hello@example.com",
  hours: {
    timezone: "Asia/Jakarta",
    days: [{ day: "mon", mode: "open_24h" }],
  },
});

// Legacy alias is still available for backward compatibility
await sock.updateBussinesProfile({
  description: "Legacy alias still works",
});

await sock.updateCoverPhoto(mediaUpload);
await sock.removeCoverPhoto(coverId);

// Quick replies
await sock.addOrEditQuickReply({
  shortcut: "hello",
  message: "Hello from business account",
});

await sock.removeQuickReply(timestamp);
```

---

### Chat & Profile Methods

```js
// Profile picture
const url = await sock.profilePictureUrl(jid, "image");
await sock.updateProfilePicture(jid, mediaUpload);
await sock.removeProfilePicture(jid);

// Profile name / status
await sock.updateProfileName("My Name");
await sock.updateProfileStatus("Available");

// Presence
await sock.sendPresenceUpdate("available", jid);
await sock.presenceSubscribe(jid);

// Read receipts
await sock.readMessages([msg.key]);
await sock.sendReceipt(jid, participant, [msgId], "read");

// Block / Unblock
await sock.updateBlockStatus(jid, "block");
await sock.updateBlockStatus(jid, "unblock");

// Fetch blocklist
const list = await sock.fetchBlocklist();

// Chat modifications
await sock.chatModify(
  {
    archive: true,
    lastMessageOrig: msg,
    lastMessage: msg,
  },
  jid,
);

// Star messages
await sock.star(jid, [{ id: msgId, fromMe: true }], true);

// Contact management
await sock.addOrEditContact(jid, { displayName: "Name" });
await sock.removeContact(jid);

// Labels
await sock.addChatLabel(jid, labelId);
await sock.removeChatLabel(jid, labelId);
await sock.addMessageLabel(jid, messageId, labelId);

// App state sync
await sock.resyncAppState(["regular", "critical_block"], true);

// Business profile
const biz = await sock.getBusinessProfile(jid);
```

---

### Privacy Settings

```js
await sock.updateLastSeenPrivacy("all"); // 'all' | 'contacts' | 'contact_blacklist' | 'nobody'
await sock.updateOnlinePrivacy("all"); // 'all' | 'match_last_seen'
await sock.updateProfilePicturePrivacy("contacts");
await sock.updateStatusPrivacy("contacts");
await sock.updateReadReceiptsPrivacy("all"); // 'all' | 'none'
await sock.updateGroupsAddPrivacy("all"); // 'all' | 'contacts'
await sock.updateMessagesPrivacy("all"); // 'all' | 'contacts' | 'nobody'
await sock.updateCallPrivacy("everyone");
await sock.updateDefaultDisappearingMode(86400);
await sock.updateDisableLinkPreviewsPrivacy(true);
```

---

## 📡 Event Reference

```js
sock.ev.on('connection.update', ({ connection, lastDisconnect, qr, isNewLogin, receivedPendingNotifications, isOnline }) => {})
sock.ev.on('creds.update', (update) => {})
sock.ev.on('messaging-history.set', ({ chats, contacts, messages, isLatest }) => {})
sock.ev.on('chats.upsert', (chats) => {})
sock.ev.on('chats.update', (updates) => {})
sock.ev.on('chats.delete', (jids) => {})
sock.ev.on('contacts.upsert', (contacts) => {})
sock.ev.on('contacts.update', (updates) => {})
sock.ev.on('messages.upsert', ({ messages, type }) => {})
sock.ev.on('messages.update', (updates) => {})
sock.ev.on('messages.delete', (keys) => {})
sock.ev.on('messages.reaction', (reactions) => {})
sock.ev.on('message-receipt.update', (updates) => {})
sock.ev.on('groups.update', (updates) => {})
sock.ev.on('group-participants.update', (update) => {})
sock.ev.on('group.join-request', (update) => {})
sock.ev.on('call', (calls) => {})
sock.ev.on('labels.edit', (label) => {})
sock.ev.on('labels.associations', ({ associated, label, type }) => {})
sock.ev.on('newsletter.update', (updates) => {})
sock.ev.on('newsletter.follow', (jid) => {})
sock.ev.on('newsletter.unfollow', (jid) => {})
sock.ev.on('username-mapping.update', ({ lid, username }) => {})
sock.ev.on('settings.update', ({ isAutoEmojiEnabled, isReadReceiptsEnabled, ... }) => {})
```

---

## 🔧 Utility Exports

```js
import {
  // Auth
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  initAuthCreds,
  BufferJSON,
  fetchLatestBaileysVersion,

  // Code tokenization
  tokenizeCode,
  tokenizeCodeV2,
  CodeHighlightType,
  RichSubMessageType,

  // Rich message generators
  generateTableContent,
  generateTableContentV2,
  toTableMetadataV2,
  generateListContent,
  generateCodeBlockContent,
  generateCodeBlockContentV2,
  generateLinkContent,
  generateLinkContentV2,
  generateRichMessageContent,
  generateLatexContent,
  generateLatexImageContent,
  generateLatexInlineImageContent,
  generateUnifiedResponseContent,
  captureUnifiedResponse,

  // Rich message builders
  buildRichContextInfo,
  buildBotForwardedMessage,

  // Sticker pack helper
  makeStickerPack,

  // Language keyword sets
  JS_KEYWORDS,
  PYTHON_KEYWORDS,
  GO_KEYWORDS,
  LUA_KEYWORDS,
  BASH_KEYWORDS,
  LANGUAGE_KEYWORDS,

  // Crypto
  Curve,
  signedKeyPair,
  aesEncryptGCM,
  aesDecryptGCM,

  // JID utilities
  jidEncode,
  jidDecode,
  jidNormalizedUser,
  areJidsSameUser,
  isJidGroup,
  isJidNewsletter,
  isLidUser,
  isPnUser,
  isJidBot,
  isJidMetaAI,
  isJidBroadcast,
  isJidStatusBroadcast,

  // Connection
  DisconnectReason,
  Browsers,

  // Dugong (advanced message types)
  Dugong,

  // Types
  WASocket,
} from "lyndra-blanys";
```

> [!NOTE]
> In this build, some advanced helper typings may appear first in `lib/Socket/messages-send.d.ts` before they are reflected everywhere else in aggregated socket declarations. If your editor autocomplete lags behind runtime behavior, inspect `lib/Socket/messages-send.js` and `lib/Utils/rich-messages.d.ts` for the most complete helper surface.

---

## 🏗️ Building This Package

The sources live in `src/`; the build emits `lib/`.

```bash
npm install
npm run build
```

What the build does:

- runs TypeScript with `tsconfig.build.json`
- emits JavaScript and declaration files into `lib/`
- runs `tsc-esm-fix` so generated ESM imports resolve cleanly
- builds the CommonJS copy in `lib/cjs/`

Important build notes:

- `tsconfig.json` is authoring-oriented and uses `noEmit: true`
- tests: `npm test` (Jest), `npm run test:port`, `npm run test:cjs`, `npm run test:matrix`
- `tsconfig.build.json` flips emit back on and excludes test files
- published package files are limited to `lib/**/*`, `WAProto/**/*`, `engine-requirements.js`, `NOTICE.md` (plus `README.md` and `LICENSE`)

---

## 🔀 Differences from Official Baileys

| Area                 | Official Baileys v7 | Lyndrā-Blanys                            |
| -------------------- | ------------------- | ---------------------------------------- |
| Interactive messages | No native support   | Full support via Dugong                  |
| Album messages       | Not supported       | Multi-media albums                       |
| AI Rich Response     | Not available       | Table, code block, rich text             |
| Table V1             | Not available       | Basic table with headers                 |
| Table V2             | Not available       | Unified response + GenATableUXPrimitive  |
| Code Block V1        | Not available       | Syntax highlighting (JS/TS/Python)       |
| Code Block V2        | Not available       | Unified response + 6 languages           |
| Link Message         | Not available       | Inline embeds + citations + verification |
| Business nodes       | Manual injection    | Auto-inject on relay                     |
| Newsletter extras    | Basic only          | Auto-follow, bulk follow, URL resolve    |
| Button detection     | Not available       | `getButtonType()` auto-detect            |
| Payment messages     | Not supported       | Full support                             |
| Event messages       | Basic               | Enhanced all fields                      |
| Status mentions      | Not available       | `sendStatusMention()`                    |
| Product messages     | Not supported       | Catalog + buttons                        |
| LID support          | Basic               | Full LID↔PN mapping + session migration  |
| Identity changes     | No handling         | Debounced session refresh                |
| Message retry        | Basic               | `MessageRetryManager` with cache, LID↔PN fallback |
| View once            | Not readable        | `viewOnceCache`, `readViewOnce`, `sendRvo` |
| Polls                | Text options        | Photo options                            |
| Usernames            | Not available       | Username ↔ LID mapping and events        |
| Module format        | ESM                 | ESM + CommonJS                           |

---

## 🤝 Contributing

1. Fork this repo
2. Create a branch (`git checkout -b feature/name`)
3. Commit changes (`git commit -m 'feat: add feature'`)
4. Push to branch (`git push origin feature/name`)
5. Open a Pull Request

---

## 📄 License

MIT © [Lín Ān Rán](https://github.com/LinAnRan1)

> [!CAUTION]
> This library is for **educational purposes**. Ensure compliance with WhatsApp Terms of Service.

---

<div align="center">

**Made with 💚 by Lin**

[⭐ Star this repo](https://github.com/LinAnRan1/lin-baileys) · [🐛 Report Bug](https://github.com/LinAnRan1/lin-baileys/issues) · [💡 Request Feature](https://github.com/LinAnRan1/lin-baileys/issues)

</div>

### 💖 Contributors outside the Baileys code

#### Thanks to the following awesome contributors who help improve this project.

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/kiuur">
        <img src="https://github.com/kiuur.png" width="80px;" style="border-radius:50%;" alt="Contributor"/>
        <br/>
        <sub><b>KyuuRzy</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/PutraWibu">
        <img src="https://avatars.githubusercontent.com/u/187543855?v=4" width="80px;" style="border-radius:50%;" alt="Contributor"/>
        <br/>
        <sub><b>PutraMods Official</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/LinAnRan1">
        <img src="https://c.termai.cc/i154/MP90.jpg" width="80px;" style="border-radius:50%;" alt="Contributor"/>
        <br/>
        <sub><b>Lín Ān Rán</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/SwipFvck">
        <img src="https://avatars.githubusercontent.com/u/188004765?v=4" width="80px;" style="border-radius:50%;" alt="Developer"/>
        <br/>
        <sub><b>Swiper Fvck</b></sub>
      </a>
    </td>
  </tr>
</table>
