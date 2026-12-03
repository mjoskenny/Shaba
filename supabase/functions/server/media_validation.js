const signatures = {
  jpeg: [0xff, 0xd8, 0xff],
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  webm: [0x1a, 0x45, 0xdf, 0xa3],
};

function startsWithBytes(bytes, signature) {
  return signature.every((value, index) => bytes[index] === value);
}

function includesAscii(bytes, value) {
  const expected = new TextEncoder().encode(value);
  return bytes.some((byte, index) => expected.every((item, offset) => bytes[index + offset] === item));
}

function isFtyp(bytes) {
  return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
}

export function detectMediaUpload(kind, bytes) {
  if (!(bytes instanceof Uint8Array)) return null;

  if (kind === "image") {
    if (startsWithBytes(bytes, signatures.jpeg)) return { contentType: "image/jpeg", extension: "jpg" };
    if (startsWithBytes(bytes, signatures.png)) return { contentType: "image/png", extension: "png" };
    if (bytes.length >= 12 && startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWithBytes(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])) {
      return { contentType: "image/webp", extension: "webp" };
    }
    if (isFtyp(bytes) && (includesAscii(bytes, "avif") || includesAscii(bytes, "avis"))) {
      return { contentType: "image/avif", extension: "avif" };
    }
  }

  if (kind === "video") {
    if (startsWithBytes(bytes, signatures.webm)) return { contentType: "video/webm", extension: "webm" };
    if (isFtyp(bytes) && includesAscii(bytes.subarray(8), "qt  ")) {
      return { contentType: "video/quicktime", extension: "mov" };
    }
    if (isFtyp(bytes) && ["isom", "iso2", "mp41", "mp42", "avc1", "dash", "M4V ", "MSNV", "3gp4", "3gp5"].some((brand) => includesAscii(bytes.subarray(8), brand))) {
      return { contentType: "video/mp4", extension: "mp4" };
    }
  }

  return null;
}
