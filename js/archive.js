/**
 * 无压缩 ZIP 的离线读写。仅用于本工具生成的导航包，不实现通用解压。
 * 不依赖服务器或第三方压缩库，读入的文件始终保留在内存里。
 */
function createMenuArchive() {
  'use strict';
  const { limits } = studioConfig();
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n >>> 0;
  });

  // CRC32 用于发现传输损坏。写入与回读使用同一张查找表。
  function checksum(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  // 导出器只打包导航需要的文件，不包含编辑器界面和其他布局草稿。
  // ZIP 使用标准 STORE 方法，无第三方依赖，可在 file:// 直接工作。
  // 离线写出器按文件顺序组织本地记录、中央目录和结束记录。采用无压缩方式，避免引入运行时依赖。
  // 传入 Map 的键必须是包内相对路径，值为文本或 Uint8Array。文件名和文本均按 UTF-8 编码。
  function makeZip(files) {
    if (files.size > limits.entries) throw new RangeError('文件数量超出普通 ZIP 的上限');
    const encoder = new TextEncoder(),
      blocks = [],
      central = [];
    let offset = 0,
      size = 0;
    const d = new Date(),
      day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    for (const [key, raw] of files) {
      const path = encoder.encode(key),
        bytes = typeof raw === 'string' ? encoder.encode(raw) : raw;
      if (offset + bytes.length + path.length + 30 >= 0xffffffff || path.length > 65535)
        throw new RangeError('文件尺寸超出普通 ZIP 的上限');
      const crc = checksum(bytes);
      const local = new Uint8Array(30),
        h = new DataView(local.buffer);
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 2048, true);
      h.setUint16(10, time, true);
      h.setUint16(12, day, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, bytes.length, true);
      h.setUint32(22, bytes.length, true);
      h.setUint16(26, path.length, true);
      const directory = new Uint8Array(46),
        c = new DataView(directory.buffer);
      c.setUint32(0, 0x02014b50, true);
      c.setUint16(4, 20, true);
      directory.set(local.subarray(4), 6);
      c.setUint32(42, offset, true);
      blocks.push(local, path, bytes);
      central.push(directory, path);
      offset += local.length + path.length + bytes.length;
      size += directory.length + path.length;
    }
    const end = new Uint8Array(22),
      v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, files.size, true);
    v.setUint16(10, files.size, true);
    v.setUint32(12, size, true);
    v.setUint32(16, offset, true);
    return new Blob([...blocks, ...central, end], { type: 'application/zip' });
  }

  function readZip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const u16 = (i) => view.getUint16(i, true);
    const u32 = (i) => view.getUint32(i, true);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const nameAt = (i, n) => decoder.decode(bytes.subarray(i, i + n));
    function check(ok) {
      if (!ok) throw new Error('导航包已损坏或格式不受支持');
    }
    // 先检查目录尾记录。仅检查本地文件头会让被截断的包看似导入成功。
    const end = bytes.length - 22;
    check(bytes.length <= limits.file);
    check(end >= 0 && u32(end) === 0x06054b50 && !u16(end + 20));
    const count = u16(end + 10);
    check(count <= limits.entries);
    let total = 0;
    const directory = u32(end + 16);
    check(!u32(end + 4) && u16(end + 8) === count && directory + u32(end + 12) === end);
    const items = new Map();
    let cursor = directory;
    for (let i = 0; i < count; i++) {
      check(cursor + 46 <= end && u32(cursor) === 0x02014b50);
      const offset = u32(cursor + 42);
      const size = u32(cursor + 20);
      total += size;
      check(total <= limits.file);
      const n = u16(cursor + 28);
      const name = nameAt(cursor + 46, n);
      check(!items.has(name) && offset + 30 <= directory && u32(offset) === 0x04034b50);
      check(!u16(cursor + 10) && !u16(offset + 8) && !(u16(offset + 6) & 9));
      check(size === u32(cursor + 24) && size === u32(offset + 18) && size === u32(offset + 22));
      check(n === u16(offset + 26) && nameAt(offset + 30, n) === name);
      const start = offset + 30 + n + u16(offset + 28);
      check(start + size <= directory);
      const payload = bytes.subarray(start, start + size);
      check(u32(offset + 14) === u32(cursor + 16) && checksum(payload) === u32(cursor + 16));
      items.set(name, payload);
      cursor += 46 + n + u16(cursor + 30) + u16(cursor + 32);
    }
    check(cursor === end && items.has('index.html'));
    return items;
  }
  return { makeZip, readZip };
}
