'use strict';
// Read only worksheet values in the browser. Nothing from a workbook is executed.
async function statementSheet(buffer) {
  const view = new DataView(buffer),
    u16 = (i) => view.getUint16(i, true),
    u32 = (i) => view.getUint32(i, true);
  const utf = new TextDecoder('utf-8', { fatal: true });
  const bytes = new Uint8Array(buffer),
    files = new Map();
  let e = buffer.byteLength - 22;
  while (e >= 0 && u32(e) !== 0x06054b50) e--;
  if (e < 0 || u16(e + 10) > 500) throw Error('请使用未加密的标准 XLSX 文件或转换为 CSV');
  let p = u32(e + 16);
  for (let i = 0; i < u16(e + 10); i++) {
    if (u32(p) !== 0x02014b50) throw Error('无效的 XLSX 文件');
    const path = utf.decode(bytes.subarray(p + 46, p + 46 + u16(p + 28)));
    files.set(path, { offset: u32(p + 42), method: u16(p + 10), length: u32(p + 20), crc: u32(p + 16) });
    p += 46 + u16(p + 28) + u16(p + 30) + u16(p + 32);
  }
  let remaining = 16 * 1024 * 1024;
  async function xml(path) {
    const f = files.get(path);
    if (!f || ![0, 8].includes(f.method)) throw Error('工作表格式不支持，请另存为 CSV');
    const o = f.offset + 30 + u16(f.offset + 26) + u16(f.offset + 28);
    let stream = new Blob([bytes.subarray(o, o + f.length)]).stream();
    if (f.method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
    const chunks = [];
    let crc = -1;
    for await (const chunk of stream) {
      remaining -= chunk.length;
      if (remaining < 0) throw Error('解压后超过 16 MB，请拆分工作簿');
      for (const b of chunk) {
        crc ^= b;
        for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
      }
      chunks.push(chunk);
    }
    if (~crc >>> 0 !== f.crc) throw Error('文件校验失败');
    const text = utf.decode(await new Blob(chunks).arrayBuffer());
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('不支持含外部声明的工作簿');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('工作表格式错误');
    return doc;
  }
  const strings = files.has('xl/sharedStrings.xml')
    ? Array.from((await xml('xl/sharedStrings.xml')).querySelectorAll('si'), (n) => n.textContent.trim())
    : [];
  const dates = new Set();
  if (files.has('xl/styles.xml')) {
    const styles = await xml('xl/styles.xml');
    const custom = new Map(
      Array.from(styles.querySelectorAll('numFmt'), (e) => [
        e.getAttribute('numFmtId'),
        e.getAttribute('formatCode'),
      ]),
    );
    styles.querySelectorAll('cellXfs > xf').forEach((x, i) => {
      const v = x.getAttribute('numFmtId');
      if (
        (+v >= 14 && +v <= 22) ||
        [27, 28, 29, 30, 31, 36, 50, 57, 58].includes(+v) ||
        /yy|dd/i.test(custom.get(v) || '')
      )
        dates.add(i);
    });
  }
  if (
    files.has('xl/workbook.xml') &&
    /^(1|true)$/.test((await xml('xl/workbook.xml')).querySelector('workbookPr')?.getAttribute('date1904'))
  )
    throw Error('1904 日期制请另存为 CSV');
  const table = await xml('xl/worksheets/sheet1.xml');
  const rows = [];
  for (const row of table.querySelectorAll('sheetData > row')) {
    const cells = [];
    for (const cell of row.querySelectorAll('c')) {
      const col = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      const index = col ? [...col].reduce((v, ch) => v * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
      if (index > 255) throw Error('工作表列数过多');
      const type = cell.getAttribute('t');
      let value = cell.querySelector('v')?.textContent || '';
      if (type === 's') value = strings[Number(value)] || '';
      else if (type === 'inlineStr') value = cell.querySelector('is')?.textContent || '';
      else if (value && dates.has(+cell.getAttribute('s')) && +value > 30000 && +value < 80000)
        value = new Date(Math.round((+value - 25569) * 86400) * 1000)
          .toISOString()
          .replace('T', ' ')
          .slice(0, 19);
      cells[index] = value.trim();
    }
    rows.push(Array.from(cells, (v) => v || ''));
    if (rows.length > 10000) throw Error('请分段导入');
  }
  return rows;
}
