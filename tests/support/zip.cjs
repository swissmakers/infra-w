// Reads a zip from memory through its central directory, enough to check what an archive contains
const { inflateRawSync } = require('node:zlib');

const END_OF_DIRECTORY = 0x06054b50;
const ZIP64_END_OF_DIRECTORY = 0x06064b50;
const DIRECTORY_ENTRY = 0x02014b50;

const readZip = (buffer) => {
    let end = buffer.length - 22;
    while (end >= 0 && buffer.readUInt32LE(end) !== END_OF_DIRECTORY) end--;
    if (end < 0) throw new Error('Not a complete zip: no end of central directory');

    let count = buffer.readUInt16LE(end + 10), offset = buffer.readUInt32LE(end + 16);
    if (count === 0xffff || offset === 0xffffffff) {
        let zip64 = end - 20;
        while (zip64 >= 0 && buffer.readUInt32LE(zip64) !== ZIP64_END_OF_DIRECTORY) zip64--;
        count = Number(buffer.readBigUInt64LE(zip64 + 32));
        offset = Number(buffer.readBigUInt64LE(zip64 + 48));
    }

    const entries = new Map();
    for (let i = 0; i < count; i++) {
        if (buffer.readUInt32LE(offset) !== DIRECTORY_ENTRY) throw new Error(`Broken central directory at entry ${i}`);
        const method = buffer.readUInt16LE(offset + 10), compressedSize = buffer.readUInt32LE(offset + 20);
        const nameLength = buffer.readUInt16LE(offset + 28), extraLength = buffer.readUInt16LE(offset + 30), commentLength = buffer.readUInt16LE(offset + 32);
        const local = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
        entries.set(name, () => {
            const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
            const data = buffer.subarray(start, start + compressedSize);
            return method === 8 ? inflateRawSync(data) : Buffer.from(data);
        });
        offset += 46 + nameLength + extraLength + commentLength;
    }

    return { names: [...entries.keys()], has: name => entries.has(name), read: name => entries.get(name)() };
};

module.exports = { readZip };
