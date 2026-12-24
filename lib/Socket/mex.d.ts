import type { BinaryNode } from '../WABinary/index.js';
type ProtoValue = string | number | bigint | ProtoMessage;
interface ProtoMessage {
    [field: number]: ProtoValue | ProtoValue[];
}
/**
 * Minimal protobuf wire reader. Some w:mex answers come back as a protobuf message instead of
 * GraphQL JSON (the first field is the newsletter jid). Returns null if the bytes are not a clean message.
 */
export declare const decodeProtobufLoose: (buf: Uint8Array, depth?: number) => ProtoMessage | null;
export declare const executeWMexQuery: <T>(variables: Record<string, unknown>, queryId: string, dataPath: string, query: (node: BinaryNode) => Promise<BinaryNode>, generateMessageTag: () => string) => Promise<T>;
export {};
//# sourceMappingURL=mex.d.ts.map