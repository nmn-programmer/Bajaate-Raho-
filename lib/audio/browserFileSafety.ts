/** Browser tag writing is limited to MPEG Layer III; other containers need native encoders. */
export function assertMp3Audio(buffer: ArrayBuffer, format: string): void {
  if (format.toLowerCase() !== 'mp3') throw new Error('Browser file tagging supports MP3 only. Use the desktop app for FLAC.');
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    if (bytes.length < 10 || ![2, 3, 4].includes(bytes[3]) || [bytes[6], bytes[7], bytes[8], bytes[9]].some((byte) => byte > 0x7f)) {
      throw new Error('Invalid ID3 header. The original file was preserved.');
    }
    offset = 10 + (bytes[6] << 21) + (bytes[7] << 14) + (bytes[8] << 7) + bytes[9];
    if (bytes[3] === 4 && (bytes[5] & 0x10)) offset += 10;
  }
  if (offset + 4 > bytes.length || bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0 ||
      (bytes[offset + 1] & 0x18) === 0x08 || (bytes[offset + 1] & 0x06) !== 0x02 ||
      (bytes[offset + 2] & 0xf0) === 0xf0 || (bytes[offset + 2] & 0x0c) === 0x0c) {
    throw new Error('This file does not contain a supported MP3 stream. The original file was preserved.');
  }
}

export async function findBrowserFile(directory: FileSystemDirectoryHandle, name: string): Promise<FileSystemFileHandle | undefined> {
  try { return await directory.getFileHandle(name); }
  catch (error) {
    if ((error as DOMException)?.name === 'NotFoundError') return undefined;
    throw error;
  }
}

export async function writeBrowserFile(handle: FileSystemFileHandle, data: Blob | string | ArrayBuffer | Uint8Array): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(data as FileSystemWriteChunkType);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch {}
    throw error;
  }
}

/** Keep immutable, uniquely named backups, then verify their bytes before any overwrite. */
export async function backupBrowserFile(directory: FileSystemDirectoryHandle, file: File): Promise<string> {
  const duplicates = await directory.getDirectoryHandle('duplicates', { create: true });
  const name = `${file.name.slice(0, 160)}.${crypto.randomUUID()}.bak`;
  if (await findBrowserFile(duplicates, name)) throw new Error('Backup filename collision. Please retry.');
  const handle = await duplicates.getFileHandle(name, { create: true });
  await writeBrowserFile(handle, file);
  const original = new Uint8Array(await file.arrayBuffer());
  const backup = new Uint8Array(await (await handle.getFile()).arrayBuffer());
  if (backup.length !== original.length || backup.some((byte, i) => byte !== original[i])) {
    throw new Error('The backup could not be verified. The original file was not overwritten.');
  }
  return `duplicates/${name}`;
}
