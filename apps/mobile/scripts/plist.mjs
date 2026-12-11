// Reads Apple's property lists (ROADMAP Stage 5 41i): a built iPhone app's Info.plist, which Xcode writes in the binary
// form ("bplist00"), and the XML one inside its signing profile. Values come back as plain JavaScript: a dict an object,
// an array an array, an integer a number (a bigint past 2^53), a date a Date, data a Uint8Array.
//   readPlist(bytes)        either form
//   profilePlist(bytes)     the XML plist inside a signing profile (embedded.mobileprovision), or null

/** Either form of property list, from its bytes. Anything else throws. */
export function readPlist(bytes) {
  const b = Buffer.from(bytes);
  if (b.subarray(0, 8).toString("latin1") === "bplist00") return readBinary(b);
  const text = b.toString("utf8");
  if (/^\s*(<\?xml[^>]*>\s*)?(<!DOCTYPE[^>]*>\s*)?<plist[\s>]/.test(text)) return readXml(text);
  throw new Error("This is not a property list.");
}

/** A signing profile is the XML plist wrapped in Apple's signature: the plist is read from between its own first and
 *  last lines. Null when there is none. */
export function profilePlist(bytes) {
  const text = Buffer.from(bytes).toString("latin1");
  const start = text.indexOf("<?xml");
  const end = text.indexOf("</plist>", start);
  if (start < 0 || end < 0) return null;
  return readXml(Buffer.from(text.slice(start, end + "</plist>".length), "latin1").toString("utf8"));
}

// ── the binary form ──────────────────────────────────────────────────────────

function readBinary(b) {
  if (b.length < 8 + 32) throw new Error("The property list is cut short.");
  const trailer = b.length - 32;
  const offsetSize = b[trailer + 6];
  const refSize = b[trailer + 7];
  const count = toNumber(b.readBigUInt64BE(trailer + 8));
  const top = toNumber(b.readBigUInt64BE(trailer + 16));
  const tableAt = toNumber(b.readBigUInt64BE(trailer + 24));
  if (offsetSize === undefined || refSize === undefined || offsetSize < 1 || refSize < 1 || tableAt + count * offsetSize > trailer) {
    throw new Error("The property list's table is broken.");
  }
  const offsetOf = (index) => {
    if (index >= count) throw new Error("The property list points past its own objects.");
    return uint(b, tableAt + index * offsetSize, offsetSize);
  };
  const reading = new Set();

  function object(index) {
    if (reading.has(index)) throw new Error("The property list holds itself.");
    reading.add(index);
    try {
      return at(offsetOf(index));
    } finally {
      reading.delete(index);
    }
  }

  function lengthAt(at, info) {
    if (info !== 0x0f) return { length: info, from: at + 1 };
    const marker = b[at + 1];
    if (marker === undefined || marker >> 4 !== 0x1) throw new Error("The property list's length is broken.");
    const size = 1 << (marker & 0x0f);
    return { length: toNumber(BigInt(uint(b, at + 2, size))), from: at + 2 + size };
  }

  function at(offset) {
    const marker = b[offset];
    if (marker === undefined) throw new Error("The property list points outside itself.");
    const type = marker >> 4;
    const info = marker & 0x0f;
    switch (type) {
      case 0x0:
        if (marker === 0x08) return false;
        if (marker === 0x09) return true;
        return null;
      case 0x1: {
        const size = 1 << info;
        if (size === 8) {
          const n = b.readBigInt64BE(offset + 1);
          return n >= BigInt(Number.MIN_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n;
        }
        if (size > 8) {
          const n = (b.readBigUInt64BE(offset + 1) << 64n) | b.readBigUInt64BE(offset + 9);
          return n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n;
        }
        return uint(b, offset + 1, size);
      }
      case 0x2:
        return info === 2 ? b.readFloatBE(offset + 1) : b.readDoubleBE(offset + 1);
      case 0x3:
        return new Date(Date.UTC(2001, 0, 1) + b.readDoubleBE(offset + 1) * 1000);
      case 0x4: {
        const { length, from } = lengthAt(offset, info);
        return new Uint8Array(b.subarray(from, from + length));
      }
      case 0x5: {
        const { length, from } = lengthAt(offset, info);
        return b.subarray(from, from + length).toString("latin1");
      }
      case 0x6: {
        const { length, from } = lengthAt(offset, info);
        return Buffer.from(b.subarray(from, from + length * 2)).swap16().toString("utf16le");
      }
      case 0x8:
        return { uid: uint(b, offset + 1, info + 1) };
      case 0xa:
      case 0xc: {
        const { length, from } = lengthAt(offset, info);
        return Array.from({ length }, (_, i) => object(uint(b, from + i * refSize, refSize)));
      }
      case 0xd: {
        const { length, from } = lengthAt(offset, info);
        const dict = {};
        for (let i = 0; i < length; i++) {
          const key = object(uint(b, from + i * refSize, refSize));
          if (typeof key !== "string") throw new Error("A key in the property list is not words.");
          Object.defineProperty(dict, key, { value: object(uint(b, from + (length + i) * refSize, refSize)), enumerable: true, writable: true, configurable: true });
        }
        return dict;
      }
      default:
        throw new Error(`The property list holds a kind of value it cannot (${marker.toString(16)}).`);
    }
  }

  return object(top);
}

function uint(b, at, size) {
  if (at + size > b.length) throw new Error("The property list is cut short.");
  let n = 0;
  for (let i = 0; i < size; i++) n = n * 256 + (b[at + i] ?? 0);
  return n;
}

function toNumber(big) {
  if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("The property list is too big to read.");
  return Number(big);
}

// ── the XML form ─────────────────────────────────────────────────────────────

const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === "#") return String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
    return ENTITIES[name] ?? whole;
  });
}

function readXml(text) {
  let at = 0;
  const skip = () => {
    for (;;) {
      const rest = /^(\s+|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>)/.exec(text.slice(at));
      if (rest === null) return;
      at += rest[0].length;
    }
  };
  const tag = () => {
    skip();
    const m = /^<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/.exec(text.slice(at));
    if (m === null) throw new Error("The property list's XML is broken.");
    at += m[0].length;
    return { close: m[1] === "/", name: m[2], empty: m[3] === "/" };
  };
  const inner = (name) => {
    const end = text.indexOf(`</${name}>`, at);
    if (end < 0) throw new Error(`The property list's <${name}> is never closed.`);
    const words = text.slice(at, end);
    at = end + name.length + 3;
    return decode(words);
  };

  function value(open) {
    const { name, empty } = open;
    switch (name) {
      case "true":
        return true;
      case "false":
        return false;
      case "string":
        return empty ? "" : inner("string");
      case "integer": {
        const n = BigInt(inner("integer").trim());
        return n >= BigInt(Number.MIN_SAFE_INTEGER) && n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n;
      }
      case "real":
        return Number(inner("real").trim());
      case "date":
        return new Date(inner("date").trim());
      case "data":
        return empty ? new Uint8Array() : new Uint8Array(Buffer.from(inner("data").replace(/\s+/g, ""), "base64"));
      case "array": {
        const list = [];
        if (empty) return list;
        for (;;) {
          const next = tag();
          if (next.close) return list;
          list.push(value(next));
        }
      }
      case "dict": {
        const dict = {};
        if (empty) return dict;
        for (;;) {
          const next = tag();
          if (next.close) return dict;
          if (next.name !== "key") throw new Error("A dict in the property list holds a value with no key.");
          const key = next.empty ? "" : inner("key");
          Object.defineProperty(dict, key, { value: value(tag()), enumerable: true, writable: true, configurable: true });
        }
      }
      default:
        throw new Error(`The property list holds <${name}>, which it cannot read.`);
    }
  }

  const plist = tag();
  if (plist.name !== "plist" || plist.close) throw new Error("The property list has no <plist>.");
  return value(tag());
}
