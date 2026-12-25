import { deflateRawSync } from 'node:zlib';

/** En liten zip att prova läsaren mot. Varje fil är [namn, text, metod]. */
export function zip(filer) {
  const delar = [];
  const katalog = [];
  let pos = 0;
  for (const [namn, text, metod] of filer) {
    const data = metod ? deflateRawSync(Buffer.from(text)) : Buffer.from(text);
    const lokal = Buffer.alloc(30);
    lokal.writeUInt16LE(namn.length, 26);
    const post = Buffer.alloc(46);
    post.writeUInt16LE(metod, 10);
    post.writeUInt32LE(data.length, 20);
    post.writeUInt16LE(namn.length, 28);
    post.writeUInt32LE(pos, 42);
    katalog.push(post, Buffer.from(namn));
    delar.push(lokal, Buffer.from(namn), data);
    pos += 30 + namn.length + data.length;
  }
  const slut = Buffer.alloc(22);
  slut.writeUInt32LE(0x06054b50, 0);
  slut.writeUInt16LE(filer.length, 10);
  slut.writeUInt32LE(pos, 16);
  return Buffer.concat([...delar, ...katalog, slut]);
}
