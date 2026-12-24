// Lyndrā-Blanys: turn any audio into a WhatsApp voice note (Ogg/Opus).
//
// `{ audio, ptt: true }` only plays as a proper voice note when the bytes really are Ogg/Opus.
// mp3, m4a, wav or webm sent with ptt: true shows up as a broken or silent voice note, so the
// bytes are converted with ffmpeg first. Without ffmpeg the original is sent unchanged.
import { spawn } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { getStream, toBuffer } from './messages-media.js';

export const VOICE_NOTE_MIMETYPE = 'audio/ogg; codecs=opus';

/** true when the bytes are an Ogg container carrying Opus */
export const isOggOpus = (buffer) => {
    if (!buffer || buffer.length < 36) return false;
    if (buffer.toString('latin1', 0, 4) !== 'OggS') return false;
    return buffer.subarray(0, 128).includes(Buffer.from('OpusHead'));
};

const runFfmpeg = (args, ffmpegPath) => new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', chunk => { err = (err + chunk).slice(-2000); });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${err.trim().split('\n').pop()}`)));
});

/**
 * Convert audio bytes to a mono 48 kHz Ogg/Opus voice note.
 * @param {Buffer} input any audio ffmpeg can read
 * @param {{ ffmpegPath?: string, bitrate?: string }} [options]
 */
export const convertToVoiceNote = async (input, options = {}) => {
    const ffmpegPath = options.ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg';
    const dir = await mkdtemp(join(tmpdir(), 'lyndra-vn-'));
    try {
        const inPath = join(dir, 'in');
        const outPath = join(dir, 'out.ogg');
        await writeFile(inPath, input);
        await runFfmpeg(['-y', '-v', 'error', '-i', inPath, '-vn', '-map_metadata', '-1', '-c:a', 'libopus', '-b:a', options.bitrate || '32k', '-ar', '48000', '-ac', '1', '-application', 'voip', '-f', 'ogg', outPath], ffmpegPath);
        return await readFile(outPath);
    } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => { });
    }
};

/**
 * Make sure a `{ audio, ptt: true }` source is Ogg/Opus. Returns a Buffer when it had to convert,
 * otherwise the source is returned untouched so nothing is read twice.
 * Set `convertVoiceNote: false` on the message to opt out.
 */
export const ensureVoiceNoteMedia = async (media, { logger, options, ffmpegPath } = {}) => {
    let buffer;
    try {
        if (Buffer.isBuffer(media)) {
            buffer = media;
        } else {
            const { stream } = await getStream(media, options);
            buffer = await toBuffer(stream);
        }
        if (isOggOpus(buffer)) return buffer;
        const converted = await convertToVoiceNote(buffer, { ffmpegPath });
        logger?.debug?.({ from: buffer.length, to: converted.length }, 'converted audio to an opus voice note');
        return converted;
    } catch (err) {
        logger?.warn?.({ err: err?.message }, 'could not convert audio to a voice note (is ffmpeg installed?), sending as is');
        return buffer ?? media;
    }
};

/**
 * 64-sample waveform (0..100) like the one WhatsApp draws for a voice note, computed with ffmpeg.
 * Used when the optional `audio-decode` package is not installed.
 */
export const waveformFromFfmpeg = async (input, options = {}) => {
    const ffmpegPath = options.ffmpegPath || process.env.FFMPEG_PATH || 'ffmpeg';
    const dir = await mkdtemp(join(tmpdir(), 'lyndra-wf-'));
    try {
        const inPath = join(dir, 'in');
        const outPath = join(dir, 'out.pcm');
        await writeFile(inPath, input);
        await runFfmpeg(['-y', '-v', 'error', '-i', inPath, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', outPath], ffmpegPath);
        const pcm = await readFile(outPath);
        const total = Math.floor(pcm.length / 2);
        const samples = 64;
        const block = Math.floor(total / samples);
        if (block < 1) throw new Error('audio too short for a waveform');
        const averages = [];
        for (let i = 0; i < samples; i++) {
            let sum = 0;
            for (let j = 0; j < block; j++) sum += Math.abs(pcm.readInt16LE((i * block + j) * 2));
            averages.push(sum / block);
        }
        const max = Math.max(...averages) || 1;
        return new Uint8Array(averages.map(n => Math.floor(100 * (n / max))));
    } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => { });
    }
};
