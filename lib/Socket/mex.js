import { Boom } from '@hapi/boom';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';
const MAX_PROTO_DEPTH = 4;
const readVarint = (buf, start) => {
    let result = 0n;
    let shift = 0n;
    let i = start;
    while (i < buf.length && shift < 70n) {
        const byte = buf[i++];
        result |= BigInt(byte & 0x7f) << shift;
        if (!(byte & 0x80)) {
            return { value: result, next: i };
        }
        shift += 7n;
    }
    return null;
};
const isPrintable = (text) => text.length > 0 && !/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(text);
/**
 * Minimal protobuf wire reader. Some w:mex answers come back as a protobuf message instead of
 * GraphQL JSON (the first field is the newsletter jid). Returns null if the bytes are not a clean message.
 */
export const decodeProtobufLoose = (buf, depth = 0) => {
    const out = {};
    let i = 0;
    if (!buf.length) {
        return null;
    }
    while (i < buf.length) {
        const tag = readVarint(buf, i);
        if (!tag) {
            return null;
        }
        i = tag.next;
        const field = Number(tag.value >> 3n);
        const wire = Number(tag.value & 7n);
        if (field < 1) {
            return null;
        }
        let value;
        if (wire === 0) {
            const v = readVarint(buf, i);
            if (!v) {
                return null;
            }
            i = v.next;
            value = v.value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v.value) : v.value;
        }
        else if (wire === 2) {
            const len = readVarint(buf, i);
            if (!len) {
                return null;
            }
            const end = len.next + Number(len.value);
            if (end > buf.length) {
                return null;
            }
            const bytes = buf.subarray(len.next, end);
            i = end;
            const text = Buffer.from(bytes).toString('utf8');
            const nested = !isPrintable(text) && depth < MAX_PROTO_DEPTH ? decodeProtobufLoose(bytes, depth + 1) : null;
            value = isPrintable(text) ? text : (nested ?? Buffer.from(bytes).toString('hex'));
        }
        else if (wire === 1 || wire === 5) {
            const size = wire === 1 ? 8 : 4;
            if (i + size > buf.length) {
                return null;
            }
            value = Buffer.from(buf.subarray(i, i + size)).toString('hex');
            i += size;
        }
        else {
            return null;
        }
        const prev = out[field];
        out[field] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
    }
    return out;
};
const firstJid = (message) => {
    const candidate = message?.[1];
    const first = Array.isArray(candidate) ? candidate[0] : candidate;
    return typeof first === 'string' && /^\d+@[a-z.]+$/.test(first) ? first : undefined;
};
const wMexQuery = (variables, queryId, query, generateMessageTag) => {
    return query({
        tag: 'iq',
        attrs: {
            id: generateMessageTag(),
            type: 'get',
            to: S_WHATSAPP_NET,
            xmlns: 'w:mex'
        },
        content: [
            {
                tag: 'query',
                attrs: { query_id: queryId },
                content: Buffer.from(JSON.stringify({ variables }), 'utf-8')
            }
        ]
    });
};
/** JSON.parse that also accepts a few junk bytes in front of the document */
const parseJsonLoose = (text) => {
    try {
        return JSON.parse(text);
    }
    catch (error) {
        const starts = [text.indexOf('{'), text.indexOf('[')].filter(index => index > 0);
        if (starts.length) {
            try {
                return JSON.parse(text.slice(Math.min(...starts)));
            }
            catch { }
        }
        throw error;
    }
};
export const executeWMexQuery = async (variables, queryId, dataPath, query, generateMessageTag) => {
    const result = await wMexQuery(variables, queryId, query, generateMessageTag);
    const child = getBinaryNodeChild(result, 'result');
    if (child?.content) {
        const raw = typeof child.content === 'string' ? Buffer.from(child.content, 'binary') : Buffer.from(child.content);
        let data;
        try {
            data = parseJsonLoose(raw.toString('utf8'));
        }
        catch {
            // not GraphQL JSON: some servers answer a metadata query with a protobuf message (field 1 = jid)
            const decoded = decodeProtobufLoose(raw);
            const id = firstJid(decoded);
            if (id) {
                return { id, __protobuf: decoded };
            }
            throw new Boom('w:mex answer is neither JSON nor a known protobuf message', {
                statusCode: 502,
                data: { queryId, head: raw.subarray(0, 64).toString('hex') }
            });
        }
        if (data.errors && data.errors.length > 0) {
            const errorMessages = data.errors.map((err) => err.message || 'Unknown error').join(', ');
            const firstError = data.errors[0];
            const errorCode = firstError.extensions?.error_code || 400;
            throw new Boom(`GraphQL server error: ${errorMessages}`, { statusCode: errorCode, data: firstError });
        }
        const response = dataPath ? data?.data?.[dataPath] : data?.data;
        if (typeof response !== 'undefined') {
            return response;
        }
    }
    const action = (dataPath || '').startsWith('xwa2_')
        ? dataPath.substring(5).replace(/_/g, ' ')
        : dataPath?.replace(/_/g, ' ');
    throw new Boom(`Failed to ${action}, unexpected response structure.`, { statusCode: 400, data: result });
};
//# sourceMappingURL=mex.js.map