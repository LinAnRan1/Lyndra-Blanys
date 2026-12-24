/** Upper bounds (bytes) for media that is converted in memory, so one big file cannot hold the process hostage. */
export const MAX_TRANSCODE_INPUT_BYTES = 64 * 1024 * 1024;
export const MAX_AUDIO_INPUT_BYTES = 16 * 1024 * 1024;
export const MAX_TRANSCODE_OUTPUT_BYTES = 16 * 1024 * 1024;
