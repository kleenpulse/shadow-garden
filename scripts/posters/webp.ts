const HEADER_BYTES = 12;
const CHUNK_HEAD_BYTES = 8;

export function withoutProfile(picture: Buffer): Buffer {
	let at = HEADER_BYTES;
	while (at < picture.length) {
		const size = picture.readUInt32LE(at + 4);
		const end = at + CHUNK_HEAD_BYTES + size + (size % 2);
		if (picture.toString("latin1", at, at + 4) === "VP8 ") {
			const image = picture.subarray(at, end);
			const header = Buffer.from("RIFF\0\0\0\0WEBP", "latin1");
			header.writeUInt32LE(image.length + 4, 4);
			return Buffer.concat([header, image]);
		}
		at = end;
	}
	return picture;
}

export type PictureSize = { width: number; height: number };

export function sizeOfPicture(picture: Buffer): PictureSize | null {
	if (picture.toString("latin1", 8, 16) !== "WEBPVP8 ") return null;
	return {
		width: picture.readUInt16LE(26) & 0x3fff,
		height: picture.readUInt16LE(28) & 0x3fff,
	};
}
