/// <reference types="bun" />

import { expect, test } from "bun:test";
import { crc32 } from "node:zlib";
import { createZip } from "./export-zip";

const SIGNATURE = {
  central: 0x02_01_4b_50,
  end: 0x06_05_4b_50,
  local: 0x04_03_4b_50,
};

/** Reads an archive the way an unzip tool does: from the end record, through the directory. */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  expect(view.getUint32(end, true)).toBe(SIGNATURE.end);
  const files: { crc: number; data: Uint8Array; name: string }[] = [];
  let entry = view.getUint32(end + 16, true);
  for (let i = 0; i < view.getUint16(end + 10, true); i += 1) {
    expect(view.getUint32(entry, true)).toBe(SIGNATURE.central);
    const size = view.getUint32(entry + 20, true);
    const nameLength = view.getUint16(entry + 28, true);
    const local = view.getUint32(entry + 42, true);
    expect(view.getUint32(local, true)).toBe(SIGNATURE.local);
    const start = local + 30 + view.getUint16(local + 26, true);
    files.push({
      crc: view.getUint32(entry + 16, true),
      data: bytes.slice(start, start + size),
      name: new TextDecoder().decode(
        bytes.slice(entry + 46, entry + 46 + nameLength)
      ),
    });
    entry += 46 + nameLength;
  }
  expect(entry).toBe(end);
  return files;
}

test("the archive holds every file with its checksum", async () => {
  const files = [
    { data: new TextEncoder().encode("123456789"), name: "qr_1.png" },
    { data: new Uint8Array(), name: "empty.png" },
    {
      data: Uint8Array.from({ length: 5000 }, (_, i) => i % 256),
      name: "qr_3.png",
    },
  ];
  const zip = new Uint8Array(await createZip(files).arrayBuffer());
  const unpacked = unzip(zip);
  expect(unpacked.map(({ data, name }) => ({ data, name }))).toEqual(files);
  // The check value every CRC-32 description gives for "123456789".
  expect(unpacked[0].crc).toBe(0xcb_f4_39_26);
  expect(unpacked[2].crc).toBe(crc32(files[2].data));
});
