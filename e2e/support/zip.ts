import { expect } from "./fixtures";

const LOCAL_FILE = 0x04_03_4b_50;

/** The files of an uncompressed (STORE) ZIP by name. */
export function readZip(zip: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  let offset = 0;
  while (zip.readUInt32LE(offset) === LOCAL_FILE) {
    expect(zip.readUInt16LE(offset + 8), "stored, not compressed").toBe(0);
    const size = zip.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + zip.readUInt16LE(offset + 26);
    const start = nameEnd + zip.readUInt16LE(offset + 28);
    files.set(
      zip.toString("utf8", offset + 30, nameEnd),
      zip.subarray(start, start + size)
    );
    offset = start + size;
  }
  return files;
}
