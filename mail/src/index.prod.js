import { classifyEmail, CATEGORY_LABELS } from "./sorting.js";

// node_modules/postal-mime/src/decode-strings.js
var textEncoder = new TextEncoder();
var base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var base64Lookup = new Uint8Array(256);
for (let i = 0; i < base64Chars.length; i++) {
  base64Lookup[base64Chars.charCodeAt(i)] = i;
}
function decodeBase64(base64) {
  let bufferLength = Math.ceil(base64.length / 4) * 3;
  const len = base64.length;
  let p = 0;
  if (base64.length % 4 === 3) {
    bufferLength--;
  } else if (base64.length % 4 === 2) {
    bufferLength -= 2;
  } else if (base64[base64.length - 1] === "=") {
    bufferLength--;
    if (base64[base64.length - 2] === "=") {
      bufferLength--;
    }
  }
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const bytes = new Uint8Array(arrayBuffer);
  for (let i = 0; i < len; i += 4) {
    let encoded1 = base64Lookup[base64.charCodeAt(i)];
    let encoded2 = base64Lookup[base64.charCodeAt(i + 1)];
    let encoded3 = base64Lookup[base64.charCodeAt(i + 2)];
    let encoded4 = base64Lookup[base64.charCodeAt(i + 3)];
    bytes[p++] = encoded1 << 2 | encoded2 >> 4;
    bytes[p++] = (encoded2 & 15) << 4 | encoded3 >> 2;
    bytes[p++] = (encoded3 & 3) << 6 | encoded4 & 63;
  }
  return arrayBuffer;
}
var charsetAliases = /* @__PURE__ */ new Map([
  ["iso-8859-8-i", "iso-8859-8"],
  ["iso-8859-8-e", "iso-8859-8"]
]);
function getDecoder(charset) {
  charset = (charset || "utf8").trim().toLowerCase();
  charset = charsetAliases.get(charset) || charset;
  let decoder;
  try {
    decoder = new TextDecoder(charset);
  } catch (err) {
    decoder = new TextDecoder("windows-1252");
  }
  return decoder;
}
async function blobToArrayBuffer(blob) {
  if ("arrayBuffer" in blob) {
    return await blob.arrayBuffer();
  }
  const fr = new FileReader();
  return new Promise((resolve, reject) => {
    fr.onload = function(e) {
      resolve(e.target.result);
    };
    fr.onerror = function(e) {
      reject(fr.error);
    };
    fr.readAsArrayBuffer(blob);
  });
}
function getHex(c) {
  if (c >= 48 && c <= 57 || c >= 97 && c <= 102 || c >= 65 && c <= 70) {
    return String.fromCharCode(c);
  }
  return false;
}
function decodeWord(charset, encoding, str) {
  let splitPos = charset.indexOf("*");
  if (splitPos >= 0) {
    charset = charset.substr(0, splitPos);
  }
  encoding = encoding.toUpperCase();
  let byteStr;
  if (encoding === "Q") {
    str = str.replace(/=\s+([0-9a-fA-F])/g, "=$1").replace(/[_\s]/g, " ");
    let buf = textEncoder.encode(str);
    let encodedBytes = [];
    for (let i = 0, len = buf.length; i < len; i++) {
      let c = buf[i];
      if (i <= len - 2 && c === 61) {
        let c1 = getHex(buf[i + 1]);
        let c2 = getHex(buf[i + 2]);
        if (c1 && c2) {
          let c3 = parseInt(c1 + c2, 16);
          encodedBytes.push(c3);
          i += 2;
          continue;
        }
      }
      encodedBytes.push(c);
    }
    byteStr = new ArrayBuffer(encodedBytes.length);
    let dataView = new DataView(byteStr);
    for (let i = 0, len = encodedBytes.length; i < len; i++) {
      dataView.setUint8(i, encodedBytes[i]);
    }
  } else if (encoding === "B") {
    byteStr = decodeBase64(str.replace(/[^a-zA-Z0-9\+\/=]+/g, ""));
  } else {
    byteStr = textEncoder.encode(str);
  }
  return getDecoder(charset).decode(byteStr);
}
function decodeWords(str) {
  let joinString = true;
  let done = false;
  while (!done) {
    let result = (str || "").toString().replace(
      /(=\?([^?]+)\?[Bb]\?([^?]*)\?=)\s*(?==\?([^?]+)\?[Bb]\?[^?]*\?=)/g,
      (match, left, chLeft, encodedLeftStr, chRight) => {
        if (!joinString) {
          return match;
        }
        if (chLeft === chRight && encodedLeftStr.length % 4 === 0 && !/=$/.test(encodedLeftStr)) {
          return left + "__\0JOIN\0__";
        }
        return match;
      }
    ).replace(
      /(=\?([^?]+)\?[Qq]\?[^?]*\?=)\s*(?==\?([^?]+)\?[Qq]\?[^?]*\?=)/g,
      (match, left, chLeft, chRight) => {
        if (!joinString) {
          return match;
        }
        if (chLeft === chRight) {
          return left + "__\0JOIN\0__";
        }
        return match;
      }
    ).replace(/(\?=)?__\x00JOIN\x00__(=\?([^?]+)\?[QqBb]\?)?/g, "").replace(/(=\?[^?]+\?[QqBb]\?[^?]*\?=)\s+(?==\?[^?]+\?[QqBb]\?[^?]*\?=)/g, "$1").replace(
      /=\?([\w_\-*]+)\?([QqBb])\?([^?]*)\?=/g,
      (m, charset, encoding, text) => decodeWord(charset, encoding, text)
    );
    if (joinString && result.indexOf("\uFFFD") >= 0) {
      joinString = false;
    } else {
      return result;
    }
  }
}
function decodeURIComponentWithCharset(encodedStr, charset) {
  charset = charset || "utf-8";
  let encodedBytes = [];
  for (let i = 0; i < encodedStr.length; i++) {
    let c = encodedStr.charAt(i);
    if (c === "%" && /^[a-f0-9]{2}/i.test(encodedStr.substr(i + 1, 2))) {
      let byte = encodedStr.substr(i + 1, 2);
      i += 2;
      encodedBytes.push(parseInt(byte, 16));
    } else if (c.charCodeAt(0) > 126) {
      c = textEncoder.encode(c);
      for (let j = 0; j < c.length; j++) {
        encodedBytes.push(c[j]);
      }
    } else {
      encodedBytes.push(c.charCodeAt(0));
    }
  }
  const byteStr = new ArrayBuffer(encodedBytes.length);
  const dataView = new DataView(byteStr);
  for (let i = 0, len = encodedBytes.length; i < len; i++) {
    dataView.setUint8(i, encodedBytes[i]);
  }
  return getDecoder(charset).decode(byteStr);
}
function decodeParameterValueContinuations(header) {
  let paramKeys = /* @__PURE__ */ new Map();
  Object.keys(header.params).forEach((key) => {
    let match = key.match(/\*((\d+)\*?)?$/);
    if (!match) {
      return;
    }
    let actualKey = key.substr(0, match.index).toLowerCase();
    let nr = Number(match[2]) || 0;
    let paramVal;
    if (!paramKeys.has(actualKey)) {
      paramVal = {
        charset: false,
        values: []
      };
      paramKeys.set(actualKey, paramVal);
    } else {
      paramVal = paramKeys.get(actualKey);
    }
    let value = header.params[key];
    if (nr === 0 && match[0].charAt(match[0].length - 1) === "*" && (match = value.match(/^([^']*)'[^']*'(.*)$/))) {
      paramVal.charset = match[1] || "utf-8";
      value = match[2];
    }
    paramVal.values.push({ nr, value });
    delete header.params[key];
  });
  paramKeys.forEach((paramVal, key) => {
    header.params[key] = decodeURIComponentWithCharset(
      paramVal.values.sort((a, b) => a.nr - b.nr).map((a) => a.value).join(""),
      paramVal.charset
    );
  });
}

// node_modules/postal-mime/src/pass-through-decoder.js
var PassThroughDecoder = class {
  constructor() {
    this.chunks = [];
  }
  update(line) {
    this.chunks.push(line);
    this.chunks.push("\n");
  }
  finalize() {
    return blobToArrayBuffer(new Blob(this.chunks, { type: "application/octet-stream" }));
  }
};

// node_modules/postal-mime/src/base64-decoder.js
var Base64Decoder = class {
  constructor(opts) {
    opts = opts || {};
    this.decoder = opts.decoder || new TextDecoder();
    this.maxChunkSize = 100 * 1024;
    this.chunks = [];
    this.remainder = "";
  }
  update(buffer) {
    let str = this.decoder.decode(buffer);
    str = str.replace(/[^a-zA-Z0-9+\/]+/g, "");
    this.remainder += str;
    if (this.remainder.length >= this.maxChunkSize) {
      let allowedBytes = Math.floor(this.remainder.length / 4) * 4;
      let base64Str;
      if (allowedBytes === this.remainder.length) {
        base64Str = this.remainder;
        this.remainder = "";
      } else {
        base64Str = this.remainder.substr(0, allowedBytes);
        this.remainder = this.remainder.substr(allowedBytes);
      }
      if (base64Str.length) {
        this.chunks.push(decodeBase64(base64Str));
      }
    }
  }
  finalize() {
    if (this.remainder && !/^=+$/.test(this.remainder)) {
      this.chunks.push(decodeBase64(this.remainder));
    }
    return blobToArrayBuffer(new Blob(this.chunks, { type: "application/octet-stream" }));
  }
};

// node_modules/postal-mime/src/qp-decoder.js
var VALID_QP_REGEX = /^=[a-f0-9]{2}$/i;
var QP_SPLIT_REGEX = /(?==[a-f0-9]{2})/i;
var SOFT_LINE_BREAK_REGEX = /=\r?\n/g;
var PARTIAL_QP_ENDING_REGEX = /=[a-fA-F0-9]?$/;
var QPDecoder = class {
  constructor(opts) {
    opts = opts || {};
    this.decoder = opts.decoder || new TextDecoder();
    this.maxChunkSize = 100 * 1024;
    this.remainder = "";
    this.chunks = [];
  }
  decodeQPBytes(encodedBytes) {
    let buf = new ArrayBuffer(encodedBytes.length);
    let dataView = new DataView(buf);
    for (let i = 0, len = encodedBytes.length; i < len; i++) {
      dataView.setUint8(i, parseInt(encodedBytes[i], 16));
    }
    return buf;
  }
  decodeChunks(str) {
    str = str.replace(SOFT_LINE_BREAK_REGEX, "");
    let list = str.split(QP_SPLIT_REGEX);
    let encodedBytes = [];
    for (let part of list) {
      if (part.charAt(0) !== "=") {
        if (encodedBytes.length) {
          this.chunks.push(this.decodeQPBytes(encodedBytes));
          encodedBytes = [];
        }
        this.chunks.push(part);
        continue;
      }
      if (part.length === 3) {
        if (VALID_QP_REGEX.test(part)) {
          encodedBytes.push(part.substr(1));
        } else {
          if (encodedBytes.length) {
            this.chunks.push(this.decodeQPBytes(encodedBytes));
            encodedBytes = [];
          }
          this.chunks.push(part);
        }
        continue;
      }
      if (part.length > 3) {
        const firstThree = part.substr(0, 3);
        if (VALID_QP_REGEX.test(firstThree)) {
          encodedBytes.push(part.substr(1, 2));
          this.chunks.push(this.decodeQPBytes(encodedBytes));
          encodedBytes = [];
          part = part.substr(3);
          this.chunks.push(part);
        } else {
          if (encodedBytes.length) {
            this.chunks.push(this.decodeQPBytes(encodedBytes));
            encodedBytes = [];
          }
          this.chunks.push(part);
        }
      }
    }
    if (encodedBytes.length) {
      this.chunks.push(this.decodeQPBytes(encodedBytes));
    }
  }
  update(buffer) {
    let str = this.decoder.decode(buffer) + "\n";
    str = this.remainder + str;
    if (str.length < this.maxChunkSize) {
      this.remainder = str;
      return;
    }
    this.remainder = "";
    let partialEnding = str.match(PARTIAL_QP_ENDING_REGEX);
    if (partialEnding) {
      if (partialEnding.index === 0) {
        this.remainder = str;
        return;
      }
      this.remainder = str.substr(partialEnding.index);
      str = str.substr(0, partialEnding.index);
    }
    this.decodeChunks(str);
  }
  finalize() {
    if (this.remainder.length) {
      this.decodeChunks(this.remainder);
      this.remainder = "";
    }
    return blobToArrayBuffer(new Blob(this.chunks, { type: "application/octet-stream" }));
  }
};

// node_modules/postal-mime/src/mime-node.js
var defaultDecoder = getDecoder();
var MimeNode = class {
  constructor(options) {
    this.options = options || {};
    this.postalMime = this.options.postalMime;
    this.root = !!this.options.parentNode;
    this.childNodes = [];
    if (this.options.parentNode) {
      this.parentNode = this.options.parentNode;
      this.depth = this.parentNode.depth + 1;
      if (this.depth > this.options.maxNestingDepth) {
        throw new Error(`Maximum MIME nesting depth of ${this.options.maxNestingDepth} levels exceeded`);
      }
      this.options.parentNode.childNodes.push(this);
    } else {
      this.depth = 0;
    }
    this.state = "header";
    this.headerLines = [];
    this.headerSize = 0;
    const parentMultipartType = this.options.parentMultipartType || null;
    const defaultContentType = parentMultipartType === "digest" ? "message/rfc822" : "text/plain";
    this.contentType = {
      value: defaultContentType,
      default: true
    };
    this.contentTransferEncoding = {
      value: "8bit"
    };
    this.contentDisposition = {
      value: ""
    };
    this.headers = [];
    this.contentDecoder = false;
  }
  setupContentDecoder(transferEncoding) {
    if (/base64/i.test(transferEncoding)) {
      this.contentDecoder = new Base64Decoder();
    } else if (/quoted-printable/i.test(transferEncoding)) {
      this.contentDecoder = new QPDecoder({ decoder: getDecoder(this.contentType.parsed.params.charset) });
    } else {
      this.contentDecoder = new PassThroughDecoder();
    }
  }
  async finalize() {
    if (this.state === "finished") {
      return;
    }
    if (this.state === "header") {
      this.processHeaders();
    }
    let boundaries = this.postalMime.boundaries;
    for (let i = boundaries.length - 1; i >= 0; i--) {
      let boundary = boundaries[i];
      if (boundary.node === this) {
        boundaries.splice(i, 1);
        break;
      }
    }
    await this.finalizeChildNodes();
    this.content = this.contentDecoder ? await this.contentDecoder.finalize() : null;
    this.contentDecoder = false;
    this.state = "finished";
  }
  async finalizeChildNodes() {
    for (let childNode of this.childNodes) {
      await childNode.finalize();
    }
  }
  // Strip RFC 822 comments (parenthesized text) from structured header values
  stripComments(str) {
    let result = "";
    let depth = 0;
    let escaped = false;
    let inQuote = false;
    for (let i = 0; i < str.length; i++) {
      const chr = str.charAt(i);
      if (escaped) {
        if (depth === 0) {
          result += chr;
        }
        escaped = false;
        continue;
      }
      if (chr === "\\") {
        escaped = true;
        if (depth === 0) {
          result += chr;
        }
        continue;
      }
      if (chr === '"' && depth === 0) {
        inQuote = !inQuote;
        result += chr;
        continue;
      }
      if (!inQuote) {
        if (chr === "(") {
          depth++;
          continue;
        }
        if (chr === ")" && depth > 0) {
          depth--;
          continue;
        }
      }
      if (depth === 0) {
        result += chr;
      }
    }
    return result;
  }
  parseStructuredHeader(str) {
    str = this.stripComments(str);
    let response = {
      value: false,
      params: {}
    };
    let key = false;
    let value = "";
    let stage = "value";
    let quote = false;
    let escaped = false;
    let chr;
    for (let i = 0, len = str.length; i < len; i++) {
      chr = str.charAt(i);
      switch (stage) {
        case "key":
          if (chr === "=") {
            key = value.trim().toLowerCase();
            stage = "value";
            value = "";
            break;
          }
          value += chr;
          break;
        case "value":
          if (escaped) {
            value += chr;
          } else if (chr === "\\") {
            escaped = true;
            continue;
          } else if (quote && chr === quote) {
            quote = false;
          } else if (!quote && chr === '"') {
            quote = chr;
          } else if (!quote && chr === ";") {
            if (key === false) {
              response.value = value.trim();
            } else {
              response.params[key] = value.trim();
            }
            stage = "key";
            value = "";
          } else {
            value += chr;
          }
          escaped = false;
          break;
      }
    }
    value = value.trim();
    if (stage === "value") {
      if (key === false) {
        response.value = value;
      } else {
        response.params[key] = value;
      }
    } else if (value) {
      response.params[value.toLowerCase()] = "";
    }
    if (response.value) {
      response.value = response.value.toLowerCase();
    }
    decodeParameterValueContinuations(response);
    return response;
  }
  decodeFlowedText(str, delSp) {
    return str.split(/\r?\n/).reduce((previousValue, currentValue) => {
      if (previousValue.endsWith(" ") && previousValue !== "-- " && !previousValue.endsWith("\n-- ")) {
        if (delSp) {
          return previousValue.slice(0, -1) + currentValue;
        } else {
          return previousValue + currentValue;
        }
      } else {
        return previousValue + "\n" + currentValue;
      }
    }).replace(/^ /gm, "");
  }
  getTextContent() {
    if (!this.content) {
      return "";
    }
    let str = getDecoder(this.contentType.parsed.params.charset).decode(this.content);
    if (/^flowed$/i.test(this.contentType.parsed.params.format)) {
      str = this.decodeFlowedText(str, /^yes$/i.test(this.contentType.parsed.params.delsp));
    }
    return str;
  }
  processHeaders() {
    for (let i = this.headerLines.length - 1; i >= 0; i--) {
      let line = this.headerLines[i];
      if (i && /^\s/.test(line)) {
        this.headerLines[i - 1] += "\n" + line;
        this.headerLines.splice(i, 1);
      }
    }
    this.rawHeaderLines = [];
    for (let i = this.headerLines.length - 1; i >= 0; i--) {
      let rawLine = this.headerLines[i];
      let sep = rawLine.indexOf(":");
      let rawKey = sep < 0 ? rawLine.trim() : rawLine.substr(0, sep).trim();
      this.rawHeaderLines.push({
        key: rawKey.toLowerCase(),
        line: rawLine
      });
      let normalizedLine = rawLine.replace(/\s+/g, " ");
      sep = normalizedLine.indexOf(":");
      let key = sep < 0 ? normalizedLine.trim() : normalizedLine.substr(0, sep).trim();
      let value = sep < 0 ? "" : normalizedLine.substr(sep + 1).trim();
      this.headers.push({ key: key.toLowerCase(), originalKey: key, value });
      switch (key.toLowerCase()) {
        case "content-type":
          if (this.contentType.default) {
            this.contentType = { value, parsed: {} };
          }
          break;
        case "content-transfer-encoding":
          this.contentTransferEncoding = { value, parsed: {} };
          break;
        case "content-disposition":
          this.contentDisposition = { value, parsed: {} };
          break;
        case "content-id":
          this.contentId = value;
          break;
        case "content-description":
          this.contentDescription = value;
          break;
      }
    }
    this.contentType.parsed = this.parseStructuredHeader(this.contentType.value);
    this.contentType.multipart = /^multipart\//i.test(this.contentType.parsed.value) ? this.contentType.parsed.value.substr(this.contentType.parsed.value.indexOf("/") + 1) : false;
    if (this.contentType.multipart && this.contentType.parsed.params.boundary) {
      this.postalMime.boundaries.push({
        value: textEncoder.encode(this.contentType.parsed.params.boundary),
        node: this
      });
    }
    this.contentDisposition.parsed = this.parseStructuredHeader(this.contentDisposition.value);
    this.contentTransferEncoding.encoding = this.contentTransferEncoding.value.toLowerCase().split(/[^\w-]/).shift();
    this.setupContentDecoder(this.contentTransferEncoding.encoding);
  }
  feed(line) {
    switch (this.state) {
      case "header":
        if (!line.length) {
          this.state = "body";
          return this.processHeaders();
        }
        this.headerSize += line.length;
        if (this.headerSize > this.options.maxHeadersSize) {
          let error = new Error(`Maximum header size of ${this.options.maxHeadersSize} bytes exceeded`);
          throw error;
        }
        this.headerLines.push(defaultDecoder.decode(line));
        break;
      case "body": {
        this.contentDecoder.update(line);
      }
    }
  }
};

// node_modules/postal-mime/src/html-entities.js
var htmlEntities = {
  "&AElig": "\xC6",
  "&AElig;": "\xC6",
  "&AMP": "&",
  "&AMP;": "&",
  "&Aacute": "\xC1",
  "&Aacute;": "\xC1",
  "&Abreve;": "\u0102",
  "&Acirc": "\xC2",
  "&Acirc;": "\xC2",
  "&Acy;": "\u0410",
  "&Afr;": "\u{1D504}",
  "&Agrave": "\xC0",
  "&Agrave;": "\xC0",
  "&Alpha;": "\u0391",
  "&Amacr;": "\u0100",
  "&And;": "\u2A53",
  "&Aogon;": "\u0104",
  "&Aopf;": "\u{1D538}",
  "&ApplyFunction;": "\u2061",
  "&Aring": "\xC5",
  "&Aring;": "\xC5",
  "&Ascr;": "\u{1D49C}",
  "&Assign;": "\u2254",
  "&Atilde": "\xC3",
  "&Atilde;": "\xC3",
  "&Auml": "\xC4",
  "&Auml;": "\xC4",
  "&Backslash;": "\u2216",
  "&Barv;": "\u2AE7",
  "&Barwed;": "\u2306",
  "&Bcy;": "\u0411",
  "&Because;": "\u2235",
  "&Bernoullis;": "\u212C",
  "&Beta;": "\u0392",
  "&Bfr;": "\u{1D505}",
  "&Bopf;": "\u{1D539}",
  "&Breve;": "\u02D8",
  "&Bscr;": "\u212C",
  "&Bumpeq;": "\u224E",
  "&CHcy;": "\u0427",
  "&COPY": "\xA9",
  "&COPY;": "\xA9",
  "&Cacute;": "\u0106",
  "&Cap;": "\u22D2",
  "&CapitalDifferentialD;": "\u2145",
  "&Cayleys;": "\u212D",
  "&Ccaron;": "\u010C",
  "&Ccedil": "\xC7",
  "&Ccedil;": "\xC7",
  "&Ccirc;": "\u0108",
  "&Cconint;": "\u2230",
  "&Cdot;": "\u010A",
  "&Cedilla;": "\xB8",
  "&CenterDot;": "\xB7",
  "&Cfr;": "\u212D",
  "&Chi;": "\u03A7",
  "&CircleDot;": "\u2299",
  "&CircleMinus;": "\u2296",
  "&CirclePlus;": "\u2295",
  "&CircleTimes;": "\u2297",
  "&ClockwiseContourIntegral;": "\u2232",
  "&CloseCurlyDoubleQuote;": "\u201D",
  "&CloseCurlyQuote;": "\u2019",
  "&Colon;": "\u2237",
  "&Colone;": "\u2A74",
  "&Congruent;": "\u2261",
  "&Conint;": "\u222F",
  "&ContourIntegral;": "\u222E",
  "&Copf;": "\u2102",
  "&Coproduct;": "\u2210",
  "&CounterClockwiseContourIntegral;": "\u2233",
  "&Cross;": "\u2A2F",
  "&Cscr;": "\u{1D49E}",
  "&Cup;": "\u22D3",
  "&CupCap;": "\u224D",
  "&DD;": "\u2145",
  "&DDotrahd;": "\u2911",
  "&DJcy;": "\u0402",
  "&DScy;": "\u0405",
  "&DZcy;": "\u040F",
  "&Dagger;": "\u2021",
  "&Darr;": "\u21A1",
  "&Dashv;": "\u2AE4",
  "&Dcaron;": "\u010E",
  "&Dcy;": "\u0414",
  "&Del;": "\u2207",
  "&Delta;": "\u0394",
  "&Dfr;": "\u{1D507}",
  "&DiacriticalAcute;": "\xB4",
  "&DiacriticalDot;": "\u02D9",
  "&DiacriticalDoubleAcute;": "\u02DD",
  "&DiacriticalGrave;": "`",
  "&DiacriticalTilde;": "\u02DC",
  "&Diamond;": "\u22C4",
  "&DifferentialD;": "\u2146",
  "&Dopf;": "\u{1D53B}",
  "&Dot;": "\xA8",
  "&DotDot;": "\u20DC",
  "&DotEqual;": "\u2250",
  "&DoubleContourIntegral;": "\u222F",
  "&DoubleDot;": "\xA8",
  "&DoubleDownArrow;": "\u21D3",
  "&DoubleLeftArrow;": "\u21D0",
  "&DoubleLeftRightArrow;": "\u21D4",
  "&DoubleLeftTee;": "\u2AE4",
  "&DoubleLongLeftArrow;": "\u27F8",
  "&DoubleLongLeftRightArrow;": "\u27FA",
  "&DoubleLongRightArrow;": "\u27F9",
  "&DoubleRightArrow;": "\u21D2",
  "&DoubleRightTee;": "\u22A8",
  "&DoubleUpArrow;": "\u21D1",
  "&DoubleUpDownArrow;": "\u21D5",
  "&DoubleVerticalBar;": "\u2225",
  "&DownArrow;": "\u2193",
  "&DownArrowBar;": "\u2913",
  "&DownArrowUpArrow;": "\u21F5",
  "&DownBreve;": "\u0311",
  "&DownLeftRightVector;": "\u2950",
  "&DownLeftTeeVector;": "\u295E",
  "&DownLeftVector;": "\u21BD",
  "&DownLeftVectorBar;": "\u2956",
  "&DownRightTeeVector;": "\u295F",
  "&DownRightVector;": "\u21C1",
  "&DownRightVectorBar;": "\u2957",
  "&DownTee;": "\u22A4",
  "&DownTeeArrow;": "\u21A7",
  "&Downarrow;": "\u21D3",
  "&Dscr;": "\u{1D49F}",
  "&Dstrok;": "\u0110",
  "&ENG;": "\u014A",
  "&ETH": "\xD0",
  "&ETH;": "\xD0",
  "&Eacute": "\xC9",
  "&Eacute;": "\xC9",
  "&Ecaron;": "\u011A",
  "&Ecirc": "\xCA",
  "&Ecirc;": "\xCA",
  "&Ecy;": "\u042D",
  "&Edot;": "\u0116",
  "&Efr;": "\u{1D508}",
  "&Egrave": "\xC8",
  "&Egrave;": "\xC8",
  "&Element;": "\u2208",
  "&Emacr;": "\u0112",
  "&EmptySmallSquare;": "\u25FB",
  "&EmptyVerySmallSquare;": "\u25AB",
  "&Eogon;": "\u0118",
  "&Eopf;": "\u{1D53C}",
  "&Epsilon;": "\u0395",
  "&Equal;": "\u2A75",
  "&EqualTilde;": "\u2242",
  "&Equilibrium;": "\u21CC",
  "&Escr;": "\u2130",
  "&Esim;": "\u2A73",
  "&Eta;": "\u0397",
  "&Euml": "\xCB",
  "&Euml;": "\xCB",
  "&Exists;": "\u2203",
  "&ExponentialE;": "\u2147",
  "&Fcy;": "\u0424",
  "&Ffr;": "\u{1D509}",
  "&FilledSmallSquare;": "\u25FC",
  "&FilledVerySmallSquare;": "\u25AA",
  "&Fopf;": "\u{1D53D}",
  "&ForAll;": "\u2200",
  "&Fouriertrf;": "\u2131",
  "&Fscr;": "\u2131",
  "&GJcy;": "\u0403",
  "&GT": ">",
  "&GT;": ">",
  "&Gamma;": "\u0393",
  "&Gammad;": "\u03DC",
  "&Gbreve;": "\u011E",
  "&Gcedil;": "\u0122",
  "&Gcirc;": "\u011C",
  "&Gcy;": "\u0413",
  "&Gdot;": "\u0120",
  "&Gfr;": "\u{1D50A}",
  "&Gg;": "\u22D9",
  "&Gopf;": "\u{1D53E}",
  "&GreaterEqual;": "\u2265",
  "&GreaterEqualLess;": "\u22DB",
  "&GreaterFullEqual;": "\u2267",
  "&GreaterGreater;": "\u2AA2",
  "&GreaterLess;": "\u2277",
  "&GreaterSlantEqual;": "\u2A7E",
  "&GreaterTilde;": "\u2273",
  "&Gscr;": "\u{1D4A2}",
  "&Gt;": "\u226B",
  "&HARDcy;": "\u042A",
  "&Hacek;": "\u02C7",
  "&Hat;": "^",
  "&Hcirc;": "\u0124",
  "&Hfr;": "\u210C",
  "&HilbertSpace;": "\u210B",
  "&Hopf;": "\u210D",
  "&HorizontalLine;": "\u2500",
  "&Hscr;": "\u210B",
  "&Hstrok;": "\u0126",
  "&HumpDownHump;": "\u224E",
  "&HumpEqual;": "\u224F",
  "&IEcy;": "\u0415",
  "&IJlig;": "\u0132",
  "&IOcy;": "\u0401",
  "&Iacute": "\xCD",
  "&Iacute;": "\xCD",
  "&Icirc": "\xCE",
  "&Icirc;": "\xCE",
  "&Icy;": "\u0418",
  "&Idot;": "\u0130",
  "&Ifr;": "\u2111",
  "&Igrave": "\xCC",
  "&Igrave;": "\xCC",
  "&Im;": "\u2111",
  "&Imacr;": "\u012A",
  "&ImaginaryI;": "\u2148",
  "&Implies;": "\u21D2",
  "&Int;": "\u222C",
  "&Integral;": "\u222B",
  "&Intersection;": "\u22C2",
  "&InvisibleComma;": "\u2063",
  "&InvisibleTimes;": "\u2062",
  "&Iogon;": "\u012E",
  "&Iopf;": "\u{1D540}",
  "&Iota;": "\u0399",
  "&Iscr;": "\u2110",
  "&Itilde;": "\u0128",
  "&Iukcy;": "\u0406",
  "&Iuml": "\xCF",
  "&Iuml;": "\xCF",
  "&Jcirc;": "\u0134",
  "&Jcy;": "\u0419",
  "&Jfr;": "\u{1D50D}",
  "&Jopf;": "\u{1D541}",
  "&Jscr;": "\u{1D4A5}",
  "&Jsercy;": "\u0408",
  "&Jukcy;": "\u0404",
  "&KHcy;": "\u0425",
  "&KJcy;": "\u040C",
  "&Kappa;": "\u039A",
  "&Kcedil;": "\u0136",
  "&Kcy;": "\u041A",
  "&Kfr;": "\u{1D50E}",
  "&Kopf;": "\u{1D542}",
  "&Kscr;": "\u{1D4A6}",
  "&LJcy;": "\u0409",
  "&LT": "<",
  "&LT;": "<",
  "&Lacute;": "\u0139",
  "&Lambda;": "\u039B",
  "&Lang;": "\u27EA",
  "&Laplacetrf;": "\u2112",
  "&Larr;": "\u219E",
  "&Lcaron;": "\u013D",
  "&Lcedil;": "\u013B",
  "&Lcy;": "\u041B",
  "&LeftAngleBracket;": "\u27E8",
  "&LeftArrow;": "\u2190",
  "&LeftArrowBar;": "\u21E4",
  "&LeftArrowRightArrow;": "\u21C6",
  "&LeftCeiling;": "\u2308",
  "&LeftDoubleBracket;": "\u27E6",
  "&LeftDownTeeVector;": "\u2961",
  "&LeftDownVector;": "\u21C3",
  "&LeftDownVectorBar;": "\u2959",
  "&LeftFloor;": "\u230A",
  "&LeftRightArrow;": "\u2194",
  "&LeftRightVector;": "\u294E",
  "&LeftTee;": "\u22A3",
  "&LeftTeeArrow;": "\u21A4",
  "&LeftTeeVector;": "\u295A",
  "&LeftTriangle;": "\u22B2",
  "&LeftTriangleBar;": "\u29CF",
  "&LeftTriangleEqual;": "\u22B4",
  "&LeftUpDownVector;": "\u2951",
  "&LeftUpTeeVector;": "\u2960",
  "&LeftUpVector;": "\u21BF",
  "&LeftUpVectorBar;": "\u2958",
  "&LeftVector;": "\u21BC",
  "&LeftVectorBar;": "\u2952",
  "&Leftarrow;": "\u21D0",
  "&Leftrightarrow;": "\u21D4",
  "&LessEqualGreater;": "\u22DA",
  "&LessFullEqual;": "\u2266",
  "&LessGreater;": "\u2276",
  "&LessLess;": "\u2AA1",
  "&LessSlantEqual;": "\u2A7D",
  "&LessTilde;": "\u2272",
  "&Lfr;": "\u{1D50F}",
  "&Ll;": "\u22D8",
  "&Lleftarrow;": "\u21DA",
  "&Lmidot;": "\u013F",
  "&LongLeftArrow;": "\u27F5",
  "&LongLeftRightArrow;": "\u27F7",
  "&LongRightArrow;": "\u27F6",
  "&Longleftarrow;": "\u27F8",
  "&Longleftrightarrow;": "\u27FA",
  "&Longrightarrow;": "\u27F9",
  "&Lopf;": "\u{1D543}",
  "&LowerLeftArrow;": "\u2199",
  "&LowerRightArrow;": "\u2198",
  "&Lscr;": "\u2112",
  "&Lsh;": "\u21B0",
  "&Lstrok;": "\u0141",
  "&Lt;": "\u226A",
  "&Map;": "\u2905",
  "&Mcy;": "\u041C",
  "&MediumSpace;": "\u205F",
  "&Mellintrf;": "\u2133",
  "&Mfr;": "\u{1D510}",
  "&MinusPlus;": "\u2213",
  "&Mopf;": "\u{1D544}",
  "&Mscr;": "\u2133",
  "&Mu;": "\u039C",
  "&NJcy;": "\u040A",
  "&Nacute;": "\u0143",
  "&Ncaron;": "\u0147",
  "&Ncedil;": "\u0145",
  "&Ncy;": "\u041D",
  "&NegativeMediumSpace;": "\u200B",
  "&NegativeThickSpace;": "\u200B",
  "&NegativeThinSpace;": "\u200B",
  "&NegativeVeryThinSpace;": "\u200B",
  "&NestedGreaterGreater;": "\u226B",
  "&NestedLessLess;": "\u226A",
  "&NewLine;": "\n",
  "&Nfr;": "\u{1D511}",
  "&NoBreak;": "\u2060",
  "&NonBreakingSpace;": "\xA0",
  "&Nopf;": "\u2115",
  "&Not;": "\u2AEC",
  "&NotCongruent;": "\u2262",
  "&NotCupCap;": "\u226D",
  "&NotDoubleVerticalBar;": "\u2226",
  "&NotElement;": "\u2209",
  "&NotEqual;": "\u2260",
  "&NotEqualTilde;": "\u2242\u0338",
  "&NotExists;": "\u2204",
  "&NotGreater;": "\u226F",
  "&NotGreaterEqual;": "\u2271",
  "&NotGreaterFullEqual;": "\u2267\u0338",
  "&NotGreaterGreater;": "\u226B\u0338",
  "&NotGreaterLess;": "\u2279",
  "&NotGreaterSlantEqual;": "\u2A7E\u0338",
  "&NotGreaterTilde;": "\u2275",
  "&NotHumpDownHump;": "\u224E\u0338",
  "&NotHumpEqual;": "\u224F\u0338",
  "&NotLeftTriangle;": "\u22EA",
  "&NotLeftTriangleBar;": "\u29CF\u0338",
  "&NotLeftTriangleEqual;": "\u22EC",
  "&NotLess;": "\u226E",
  "&NotLessEqual;": "\u2270",
  "&NotLessGreater;": "\u2278",
  "&NotLessLess;": "\u226A\u0338",
  "&NotLessSlantEqual;": "\u2A7D\u0338",
  "&NotLessTilde;": "\u2274",
  "&NotNestedGreaterGreater;": "\u2AA2\u0338",
  "&NotNestedLessLess;": "\u2AA1\u0338",
  "&NotPrecedes;": "\u2280",
  "&NotPrecedesEqual;": "\u2AAF\u0338",
  "&NotPrecedesSlantEqual;": "\u22E0",
  "&NotReverseElement;": "\u220C",
  "&NotRightTriangle;": "\u22EB",
  "&NotRightTriangleBar;": "\u29D0\u0338",
  "&NotRightTriangleEqual;": "\u22ED",
  "&NotSquareSubset;": "\u228F\u0338",
  "&NotSquareSubsetEqual;": "\u22E2",
  "&NotSquareSuperset;": "\u2290\u0338",
  "&NotSquareSupersetEqual;": "\u22E3",
  "&NotSubset;": "\u2282\u20D2",
  "&NotSubsetEqual;": "\u2288",
  "&NotSucceeds;": "\u2281",
  "&NotSucceedsEqual;": "\u2AB0\u0338",
  "&NotSucceedsSlantEqual;": "\u22E1",
  "&NotSucceedsTilde;": "\u227F\u0338",
  "&NotSuperset;": "\u2283\u20D2",
  "&NotSupersetEqual;": "\u2289",
  "&NotTilde;": "\u2241",
  "&NotTildeEqual;": "\u2244",
  "&NotTildeFullEqual;": "\u2247",
  "&NotTildeTilde;": "\u2249",
  "&NotVerticalBar;": "\u2224",
  "&Nscr;": "\u{1D4A9}",
  "&Ntilde": "\xD1",
  "&Ntilde;": "\xD1",
  "&Nu;": "\u039D",
  "&OElig;": "\u0152",
  "&Oacute": "\xD3",
  "&Oacute;": "\xD3",
  "&Ocirc": "\xD4",
  "&Ocirc;": "\xD4",
  "&Ocy;": "\u041E",
  "&Odblac;": "\u0150",
  "&Ofr;": "\u{1D512}",
  "&Ograve": "\xD2",
  "&Ograve;": "\xD2",
  "&Omacr;": "\u014C",
  "&Omega;": "\u03A9",
  "&Omicron;": "\u039F",
  "&Oopf;": "\u{1D546}",
  "&OpenCurlyDoubleQuote;": "\u201C",
  "&OpenCurlyQuote;": "\u2018",
  "&Or;": "\u2A54",
  "&Oscr;": "\u{1D4AA}",
  "&Oslash": "\xD8",
  "&Oslash;": "\xD8",
  "&Otilde": "\xD5",
  "&Otilde;": "\xD5",
  "&Otimes;": "\u2A37",
  "&Ouml": "\xD6",
  "&Ouml;": "\xD6",
  "&OverBar;": "\u203E",
  "&OverBrace;": "\u23DE",
  "&OverBracket;": "\u23B4",
  "&OverParenthesis;": "\u23DC",
  "&PartialD;": "\u2202",
  "&Pcy;": "\u041F",
  "&Pfr;": "\u{1D513}",
  "&Phi;": "\u03A6",
  "&Pi;": "\u03A0",
  "&PlusMinus;": "\xB1",
  "&Poincareplane;": "\u210C",
  "&Popf;": "\u2119",
  "&Pr;": "\u2ABB",
  "&Precedes;": "\u227A",
  "&PrecedesEqual;": "\u2AAF",
  "&PrecedesSlantEqual;": "\u227C",
  "&PrecedesTilde;": "\u227E",
  "&Prime;": "\u2033",
  "&Product;": "\u220F",
  "&Proportion;": "\u2237",
  "&Proportional;": "\u221D",
  "&Pscr;": "\u{1D4AB}",
  "&Psi;": "\u03A8",
  "&QUOT": '"',
  "&QUOT;": '"',
  "&Qfr;": "\u{1D514}",
  "&Qopf;": "\u211A",
  "&Qscr;": "\u{1D4AC}",
  "&RBarr;": "\u2910",
  "&REG": "\xAE",
  "&REG;": "\xAE",
  "&Racute;": "\u0154",
  "&Rang;": "\u27EB",
  "&Rarr;": "\u21A0",
  "&Rarrtl;": "\u2916",
  "&Rcaron;": "\u0158",
  "&Rcedil;": "\u0156",
  "&Rcy;": "\u0420",
  "&Re;": "\u211C",
  "&ReverseElement;": "\u220B",
  "&ReverseEquilibrium;": "\u21CB",
  "&ReverseUpEquilibrium;": "\u296F",
  "&Rfr;": "\u211C",
  "&Rho;": "\u03A1",
  "&RightAngleBracket;": "\u27E9",
  "&RightArrow;": "\u2192",
  "&RightArrowBar;": "\u21E5",
  "&RightArrowLeftArrow;": "\u21C4",
  "&RightCeiling;": "\u2309",
  "&RightDoubleBracket;": "\u27E7",
  "&RightDownTeeVector;": "\u295D",
  "&RightDownVector;": "\u21C2",
  "&RightDownVectorBar;": "\u2955",
  "&RightFloor;": "\u230B",
  "&RightTee;": "\u22A2",
  "&RightTeeArrow;": "\u21A6",
  "&RightTeeVector;": "\u295B",
  "&RightTriangle;": "\u22B3",
  "&RightTriangleBar;": "\u29D0",
  "&RightTriangleEqual;": "\u22B5",
  "&RightUpDownVector;": "\u294F",
  "&RightUpTeeVector;": "\u295C",
  "&RightUpVector;": "\u21BE",
  "&RightUpVectorBar;": "\u2954",
  "&RightVector;": "\u21C0",
  "&RightVectorBar;": "\u2953",
  "&Rightarrow;": "\u21D2",
  "&Ropf;": "\u211D",
  "&RoundImplies;": "\u2970",
  "&Rrightarrow;": "\u21DB",
  "&Rscr;": "\u211B",
  "&Rsh;": "\u21B1",
  "&RuleDelayed;": "\u29F4",
  "&SHCHcy;": "\u0429",
  "&SHcy;": "\u0428",
  "&SOFTcy;": "\u042C",
  "&Sacute;": "\u015A",
  "&Sc;": "\u2ABC",
  "&Scaron;": "\u0160",
  "&Scedil;": "\u015E",
  "&Scirc;": "\u015C",
  "&Scy;": "\u0421",
  "&Sfr;": "\u{1D516}",
  "&ShortDownArrow;": "\u2193",
  "&ShortLeftArrow;": "\u2190",
  "&ShortRightArrow;": "\u2192",
  "&ShortUpArrow;": "\u2191",
  "&Sigma;": "\u03A3",
  "&SmallCircle;": "\u2218",
  "&Sopf;": "\u{1D54A}",
  "&Sqrt;": "\u221A",
  "&Square;": "\u25A1",
  "&SquareIntersection;": "\u2293",
  "&SquareSubset;": "\u228F",
  "&SquareSubsetEqual;": "\u2291",
  "&SquareSuperset;": "\u2290",
  "&SquareSupersetEqual;": "\u2292",
  "&SquareUnion;": "\u2294",
  "&Sscr;": "\u{1D4AE}",
  "&Star;": "\u22C6",
  "&Sub;": "\u22D0",
  "&Subset;": "\u22D0",
  "&SubsetEqual;": "\u2286",
  "&Succeeds;": "\u227B",
  "&SucceedsEqual;": "\u2AB0",
  "&SucceedsSlantEqual;": "\u227D",
  "&SucceedsTilde;": "\u227F",
  "&SuchThat;": "\u220B",
  "&Sum;": "\u2211",
  "&Sup;": "\u22D1",
  "&Superset;": "\u2283",
  "&SupersetEqual;": "\u2287",
  "&Supset;": "\u22D1",
  "&THORN": "\xDE",
  "&THORN;": "\xDE",
  "&TRADE;": "\u2122",
  "&TSHcy;": "\u040B",
  "&TScy;": "\u0426",
  "&Tab;": "	",
  "&Tau;": "\u03A4",
  "&Tcaron;": "\u0164",
  "&Tcedil;": "\u0162",
  "&Tcy;": "\u0422",
  "&Tfr;": "\u{1D517}",
  "&Therefore;": "\u2234",
  "&Theta;": "\u0398",
  "&ThickSpace;": "\u205F\u200A",
  "&ThinSpace;": "\u2009",
  "&Tilde;": "\u223C",
  "&TildeEqual;": "\u2243",
  "&TildeFullEqual;": "\u2245",
  "&TildeTilde;": "\u2248",
  "&Topf;": "\u{1D54B}",
  "&TripleDot;": "\u20DB",
  "&Tscr;": "\u{1D4AF}",
  "&Tstrok;": "\u0166",
  "&Uacute": "\xDA",
  "&Uacute;": "\xDA",
  "&Uarr;": "\u219F",
  "&Uarrocir;": "\u2949",
  "&Ubrcy;": "\u040E",
  "&Ubreve;": "\u016C",
  "&Ucirc": "\xDB",
  "&Ucirc;": "\xDB",
  "&Ucy;": "\u0423",
  "&Udblac;": "\u0170",
  "&Ufr;": "\u{1D518}",
  "&Ugrave": "\xD9",
  "&Ugrave;": "\xD9",
  "&Umacr;": "\u016A",
  "&UnderBar;": "_",
  "&UnderBrace;": "\u23DF",
  "&UnderBracket;": "\u23B5",
  "&UnderParenthesis;": "\u23DD",
  "&Union;": "\u22C3",
  "&UnionPlus;": "\u228E",
  "&Uogon;": "\u0172",
  "&Uopf;": "\u{1D54C}",
  "&UpArrow;": "\u2191",
  "&UpArrowBar;": "\u2912",
  "&UpArrowDownArrow;": "\u21C5",
  "&UpDownArrow;": "\u2195",
  "&UpEquilibrium;": "\u296E",
  "&UpTee;": "\u22A5",
  "&UpTeeArrow;": "\u21A5",
  "&Uparrow;": "\u21D1",
  "&Updownarrow;": "\u21D5",
  "&UpperLeftArrow;": "\u2196",
  "&UpperRightArrow;": "\u2197",
  "&Upsi;": "\u03D2",
  "&Upsilon;": "\u03A5",
  "&Uring;": "\u016E",
  "&Uscr;": "\u{1D4B0}",
  "&Utilde;": "\u0168",
  "&Uuml": "\xDC",
  "&Uuml;": "\xDC",
  "&VDash;": "\u22AB",
  "&Vbar;": "\u2AEB",
  "&Vcy;": "\u0412",
  "&Vdash;": "\u22A9",
  "&Vdashl;": "\u2AE6",
  "&Vee;": "\u22C1",
  "&Verbar;": "\u2016",
  "&Vert;": "\u2016",
  "&VerticalBar;": "\u2223",
  "&VerticalLine;": "|",
  "&VerticalSeparator;": "\u2758",
  "&VerticalTilde;": "\u2240",
  "&VeryThinSpace;": "\u200A",
  "&Vfr;": "\u{1D519}",
  "&Vopf;": "\u{1D54D}",
  "&Vscr;": "\u{1D4B1}",
  "&Vvdash;": "\u22AA",
  "&Wcirc;": "\u0174",
  "&Wedge;": "\u22C0",
  "&Wfr;": "\u{1D51A}",
  "&Wopf;": "\u{1D54E}",
  "&Wscr;": "\u{1D4B2}",
  "&Xfr;": "\u{1D51B}",
  "&Xi;": "\u039E",
  "&Xopf;": "\u{1D54F}",
  "&Xscr;": "\u{1D4B3}",
  "&YAcy;": "\u042F",
  "&YIcy;": "\u0407",
  "&YUcy;": "\u042E",
  "&Yacute": "\xDD",
  "&Yacute;": "\xDD",
  "&Ycirc;": "\u0176",
  "&Ycy;": "\u042B",
  "&Yfr;": "\u{1D51C}",
  "&Yopf;": "\u{1D550}",
  "&Yscr;": "\u{1D4B4}",
  "&Yuml;": "\u0178",
  "&ZHcy;": "\u0416",
  "&Zacute;": "\u0179",
  "&Zcaron;": "\u017D",
  "&Zcy;": "\u0417",
  "&Zdot;": "\u017B",
  "&ZeroWidthSpace;": "\u200B",
  "&Zeta;": "\u0396",
  "&Zfr;": "\u2128",
  "&Zopf;": "\u2124",
  "&Zscr;": "\u{1D4B5}",
  "&aacute": "\xE1",
  "&aacute;": "\xE1",
  "&abreve;": "\u0103",
  "&ac;": "\u223E",
  "&acE;": "\u223E\u0333",
  "&acd;": "\u223F",
  "&acirc": "\xE2",
  "&acirc;": "\xE2",
  "&acute": "\xB4",
  "&acute;": "\xB4",
  "&acy;": "\u0430",
  "&aelig": "\xE6",
  "&aelig;": "\xE6",
  "&af;": "\u2061",
  "&afr;": "\u{1D51E}",
  "&agrave": "\xE0",
  "&agrave;": "\xE0",
  "&alefsym;": "\u2135",
  "&aleph;": "\u2135",
  "&alpha;": "\u03B1",
  "&amacr;": "\u0101",
  "&amalg;": "\u2A3F",
  "&amp": "&",
  "&amp;": "&",
  "&and;": "\u2227",
  "&andand;": "\u2A55",
  "&andd;": "\u2A5C",
  "&andslope;": "\u2A58",
  "&andv;": "\u2A5A",
  "&ang;": "\u2220",
  "&ange;": "\u29A4",
  "&angle;": "\u2220",
  "&angmsd;": "\u2221",
  "&angmsdaa;": "\u29A8",
  "&angmsdab;": "\u29A9",
  "&angmsdac;": "\u29AA",
  "&angmsdad;": "\u29AB",
  "&angmsdae;": "\u29AC",
  "&angmsdaf;": "\u29AD",
  "&angmsdag;": "\u29AE",
  "&angmsdah;": "\u29AF",
  "&angrt;": "\u221F",
  "&angrtvb;": "\u22BE",
  "&angrtvbd;": "\u299D",
  "&angsph;": "\u2222",
  "&angst;": "\xC5",
  "&angzarr;": "\u237C",
  "&aogon;": "\u0105",
  "&aopf;": "\u{1D552}",
  "&ap;": "\u2248",
  "&apE;": "\u2A70",
  "&apacir;": "\u2A6F",
  "&ape;": "\u224A",
  "&apid;": "\u224B",
  "&apos;": "'",
  "&approx;": "\u2248",
  "&approxeq;": "\u224A",
  "&aring": "\xE5",
  "&aring;": "\xE5",
  "&ascr;": "\u{1D4B6}",
  "&ast;": "*",
  "&asymp;": "\u2248",
  "&asympeq;": "\u224D",
  "&atilde": "\xE3",
  "&atilde;": "\xE3",
  "&auml": "\xE4",
  "&auml;": "\xE4",
  "&awconint;": "\u2233",
  "&awint;": "\u2A11",
  "&bNot;": "\u2AED",
  "&backcong;": "\u224C",
  "&backepsilon;": "\u03F6",
  "&backprime;": "\u2035",
  "&backsim;": "\u223D",
  "&backsimeq;": "\u22CD",
  "&barvee;": "\u22BD",
  "&barwed;": "\u2305",
  "&barwedge;": "\u2305",
  "&bbrk;": "\u23B5",
  "&bbrktbrk;": "\u23B6",
  "&bcong;": "\u224C",
  "&bcy;": "\u0431",
  "&bdquo;": "\u201E",
  "&becaus;": "\u2235",
  "&because;": "\u2235",
  "&bemptyv;": "\u29B0",
  "&bepsi;": "\u03F6",
  "&bernou;": "\u212C",
  "&beta;": "\u03B2",
  "&beth;": "\u2136",
  "&between;": "\u226C",
  "&bfr;": "\u{1D51F}",
  "&bigcap;": "\u22C2",
  "&bigcirc;": "\u25EF",
  "&bigcup;": "\u22C3",
  "&bigodot;": "\u2A00",
  "&bigoplus;": "\u2A01",
  "&bigotimes;": "\u2A02",
  "&bigsqcup;": "\u2A06",
  "&bigstar;": "\u2605",
  "&bigtriangledown;": "\u25BD",
  "&bigtriangleup;": "\u25B3",
  "&biguplus;": "\u2A04",
  "&bigvee;": "\u22C1",
  "&bigwedge;": "\u22C0",
  "&bkarow;": "\u290D",
  "&blacklozenge;": "\u29EB",
  "&blacksquare;": "\u25AA",
  "&blacktriangle;": "\u25B4",
  "&blacktriangledown;": "\u25BE",
  "&blacktriangleleft;": "\u25C2",
  "&blacktriangleright;": "\u25B8",
  "&blank;": "\u2423",
  "&blk12;": "\u2592",
  "&blk14;": "\u2591",
  "&blk34;": "\u2593",
  "&block;": "\u2588",
  "&bne;": "=\u20E5",
  "&bnequiv;": "\u2261\u20E5",
  "&bnot;": "\u2310",
  "&bopf;": "\u{1D553}",
  "&bot;": "\u22A5",
  "&bottom;": "\u22A5",
  "&bowtie;": "\u22C8",
  "&boxDL;": "\u2557",
  "&boxDR;": "\u2554",
  "&boxDl;": "\u2556",
  "&boxDr;": "\u2553",
  "&boxH;": "\u2550",
  "&boxHD;": "\u2566",
  "&boxHU;": "\u2569",
  "&boxHd;": "\u2564",
  "&boxHu;": "\u2567",
  "&boxUL;": "\u255D",
  "&boxUR;": "\u255A",
  "&boxUl;": "\u255C",
  "&boxUr;": "\u2559",
  "&boxV;": "\u2551",
  "&boxVH;": "\u256C",
  "&boxVL;": "\u2563",
  "&boxVR;": "\u2560",
  "&boxVh;": "\u256B",
  "&boxVl;": "\u2562",
  "&boxVr;": "\u255F",
  "&boxbox;": "\u29C9",
  "&boxdL;": "\u2555",
  "&boxdR;": "\u2552",
  "&boxdl;": "\u2510",
  "&boxdr;": "\u250C",
  "&boxh;": "\u2500",
  "&boxhD;": "\u2565",
  "&boxhU;": "\u2568",
  "&boxhd;": "\u252C",
  "&boxhu;": "\u2534",
  "&boxminus;": "\u229F",
  "&boxplus;": "\u229E",
  "&boxtimes;": "\u22A0",
  "&boxuL;": "\u255B",
  "&boxuR;": "\u2558",
  "&boxul;": "\u2518",
  "&boxur;": "\u2514",
  "&boxv;": "\u2502",
  "&boxvH;": "\u256A",
  "&boxvL;": "\u2561",
  "&boxvR;": "\u255E",
  "&boxvh;": "\u253C",
  "&boxvl;": "\u2524",
  "&boxvr;": "\u251C",
  "&bprime;": "\u2035",
  "&breve;": "\u02D8",
  "&brvbar": "\xA6",
  "&brvbar;": "\xA6",
  "&bscr;": "\u{1D4B7}",
  "&bsemi;": "\u204F",
  "&bsim;": "\u223D",
  "&bsime;": "\u22CD",
  "&bsol;": "\\",
  "&bsolb;": "\u29C5",
  "&bsolhsub;": "\u27C8",
  "&bull;": "\u2022",
  "&bullet;": "\u2022",
  "&bump;": "\u224E",
  "&bumpE;": "\u2AAE",
  "&bumpe;": "\u224F",
  "&bumpeq;": "\u224F",
  "&cacute;": "\u0107",
  "&cap;": "\u2229",
  "&capand;": "\u2A44",
  "&capbrcup;": "\u2A49",
  "&capcap;": "\u2A4B",
  "&capcup;": "\u2A47",
  "&capdot;": "\u2A40",
  "&caps;": "\u2229\uFE00",
  "&caret;": "\u2041",
  "&caron;": "\u02C7",
  "&ccaps;": "\u2A4D",
  "&ccaron;": "\u010D",
  "&ccedil": "\xE7",
  "&ccedil;": "\xE7",
  "&ccirc;": "\u0109",
  "&ccups;": "\u2A4C",
  "&ccupssm;": "\u2A50",
  "&cdot;": "\u010B",
  "&cedil": "\xB8",
  "&cedil;": "\xB8",
  "&cemptyv;": "\u29B2",
  "&cent": "\xA2",
  "&cent;": "\xA2",
  "&centerdot;": "\xB7",
  "&cfr;": "\u{1D520}",
  "&chcy;": "\u0447",
  "&check;": "\u2713",
  "&checkmark;": "\u2713",
  "&chi;": "\u03C7",
  "&cir;": "\u25CB",
  "&cirE;": "\u29C3",
  "&circ;": "\u02C6",
  "&circeq;": "\u2257",
  "&circlearrowleft;": "\u21BA",
  "&circlearrowright;": "\u21BB",
  "&circledR;": "\xAE",
  "&circledS;": "\u24C8",
  "&circledast;": "\u229B",
  "&circledcirc;": "\u229A",
  "&circleddash;": "\u229D",
  "&cire;": "\u2257",
  "&cirfnint;": "\u2A10",
  "&cirmid;": "\u2AEF",
  "&cirscir;": "\u29C2",
  "&clubs;": "\u2663",
  "&clubsuit;": "\u2663",
  "&colon;": ":",
  "&colone;": "\u2254",
  "&coloneq;": "\u2254",
  "&comma;": ",",
  "&commat;": "@",
  "&comp;": "\u2201",
  "&compfn;": "\u2218",
  "&complement;": "\u2201",
  "&complexes;": "\u2102",
  "&cong;": "\u2245",
  "&congdot;": "\u2A6D",
  "&conint;": "\u222E",
  "&copf;": "\u{1D554}",
  "&coprod;": "\u2210",
  "&copy": "\xA9",
  "&copy;": "\xA9",
  "&copysr;": "\u2117",
  "&crarr;": "\u21B5",
  "&cross;": "\u2717",
  "&cscr;": "\u{1D4B8}",
  "&csub;": "\u2ACF",
  "&csube;": "\u2AD1",
  "&csup;": "\u2AD0",
  "&csupe;": "\u2AD2",
  "&ctdot;": "\u22EF",
  "&cudarrl;": "\u2938",
  "&cudarrr;": "\u2935",
  "&cuepr;": "\u22DE",
  "&cuesc;": "\u22DF",
  "&cularr;": "\u21B6",
  "&cularrp;": "\u293D",
  "&cup;": "\u222A",
  "&cupbrcap;": "\u2A48",
  "&cupcap;": "\u2A46",
  "&cupcup;": "\u2A4A",
  "&cupdot;": "\u228D",
  "&cupor;": "\u2A45",
  "&cups;": "\u222A\uFE00",
  "&curarr;": "\u21B7",
  "&curarrm;": "\u293C",
  "&curlyeqprec;": "\u22DE",
  "&curlyeqsucc;": "\u22DF",
  "&curlyvee;": "\u22CE",
  "&curlywedge;": "\u22CF",
  "&curren": "\xA4",
  "&curren;": "\xA4",
  "&curvearrowleft;": "\u21B6",
  "&curvearrowright;": "\u21B7",
  "&cuvee;": "\u22CE",
  "&cuwed;": "\u22CF",
  "&cwconint;": "\u2232",
  "&cwint;": "\u2231",
  "&cylcty;": "\u232D",
  "&dArr;": "\u21D3",
  "&dHar;": "\u2965",
  "&dagger;": "\u2020",
  "&daleth;": "\u2138",
  "&darr;": "\u2193",
  "&dash;": "\u2010",
  "&dashv;": "\u22A3",
  "&dbkarow;": "\u290F",
  "&dblac;": "\u02DD",
  "&dcaron;": "\u010F",
  "&dcy;": "\u0434",
  "&dd;": "\u2146",
  "&ddagger;": "\u2021",
  "&ddarr;": "\u21CA",
  "&ddotseq;": "\u2A77",
  "&deg": "\xB0",
  "&deg;": "\xB0",
  "&delta;": "\u03B4",
  "&demptyv;": "\u29B1",
  "&dfisht;": "\u297F",
  "&dfr;": "\u{1D521}",
  "&dharl;": "\u21C3",
  "&dharr;": "\u21C2",
  "&diam;": "\u22C4",
  "&diamond;": "\u22C4",
  "&diamondsuit;": "\u2666",
  "&diams;": "\u2666",
  "&die;": "\xA8",
  "&digamma;": "\u03DD",
  "&disin;": "\u22F2",
  "&div;": "\xF7",
  "&divide": "\xF7",
  "&divide;": "\xF7",
  "&divideontimes;": "\u22C7",
  "&divonx;": "\u22C7",
  "&djcy;": "\u0452",
  "&dlcorn;": "\u231E",
  "&dlcrop;": "\u230D",
  "&dollar;": "$",
  "&dopf;": "\u{1D555}",
  "&dot;": "\u02D9",
  "&doteq;": "\u2250",
  "&doteqdot;": "\u2251",
  "&dotminus;": "\u2238",
  "&dotplus;": "\u2214",
  "&dotsquare;": "\u22A1",
  "&doublebarwedge;": "\u2306",
  "&downarrow;": "\u2193",
  "&downdownarrows;": "\u21CA",
  "&downharpoonleft;": "\u21C3",
  "&downharpoonright;": "\u21C2",
  "&drbkarow;": "\u2910",
  "&drcorn;": "\u231F",
  "&drcrop;": "\u230C",
  "&dscr;": "\u{1D4B9}",
  "&dscy;": "\u0455",
  "&dsol;": "\u29F6",
  "&dstrok;": "\u0111",
  "&dtdot;": "\u22F1",
  "&dtri;": "\u25BF",
  "&dtrif;": "\u25BE",
  "&duarr;": "\u21F5",
  "&duhar;": "\u296F",
  "&dwangle;": "\u29A6",
  "&dzcy;": "\u045F",
  "&dzigrarr;": "\u27FF",
  "&eDDot;": "\u2A77",
  "&eDot;": "\u2251",
  "&eacute": "\xE9",
  "&eacute;": "\xE9",
  "&easter;": "\u2A6E",
  "&ecaron;": "\u011B",
  "&ecir;": "\u2256",
  "&ecirc": "\xEA",
  "&ecirc;": "\xEA",
  "&ecolon;": "\u2255",
  "&ecy;": "\u044D",
  "&edot;": "\u0117",
  "&ee;": "\u2147",
  "&efDot;": "\u2252",
  "&efr;": "\u{1D522}",
  "&eg;": "\u2A9A",
  "&egrave": "\xE8",
  "&egrave;": "\xE8",
  "&egs;": "\u2A96",
  "&egsdot;": "\u2A98",
  "&el;": "\u2A99",
  "&elinters;": "\u23E7",
  "&ell;": "\u2113",
  "&els;": "\u2A95",
  "&elsdot;": "\u2A97",
  "&emacr;": "\u0113",
  "&empty;": "\u2205",
  "&emptyset;": "\u2205",
  "&emptyv;": "\u2205",
  "&emsp13;": "\u2004",
  "&emsp14;": "\u2005",
  "&emsp;": "\u2003",
  "&eng;": "\u014B",
  "&ensp;": "\u2002",
  "&eogon;": "\u0119",
  "&eopf;": "\u{1D556}",
  "&epar;": "\u22D5",
  "&eparsl;": "\u29E3",
  "&eplus;": "\u2A71",
  "&epsi;": "\u03B5",
  "&epsilon;": "\u03B5",
  "&epsiv;": "\u03F5",
  "&eqcirc;": "\u2256",
  "&eqcolon;": "\u2255",
  "&eqsim;": "\u2242",
  "&eqslantgtr;": "\u2A96",
  "&eqslantless;": "\u2A95",
  "&equals;": "=",
  "&equest;": "\u225F",
  "&equiv;": "\u2261",
  "&equivDD;": "\u2A78",
  "&eqvparsl;": "\u29E5",
  "&erDot;": "\u2253",
  "&erarr;": "\u2971",
  "&escr;": "\u212F",
  "&esdot;": "\u2250",
  "&esim;": "\u2242",
  "&eta;": "\u03B7",
  "&eth": "\xF0",
  "&eth;": "\xF0",
  "&euml": "\xEB",
  "&euml;": "\xEB",
  "&euro;": "\u20AC",
  "&excl;": "!",
  "&exist;": "\u2203",
  "&expectation;": "\u2130",
  "&exponentiale;": "\u2147",
  "&fallingdotseq;": "\u2252",
  "&fcy;": "\u0444",
  "&female;": "\u2640",
  "&ffilig;": "\uFB03",
  "&fflig;": "\uFB00",
  "&ffllig;": "\uFB04",
  "&ffr;": "\u{1D523}",
  "&filig;": "\uFB01",
  "&fjlig;": "fj",
  "&flat;": "\u266D",
  "&fllig;": "\uFB02",
  "&fltns;": "\u25B1",
  "&fnof;": "\u0192",
  "&fopf;": "\u{1D557}",
  "&forall;": "\u2200",
  "&fork;": "\u22D4",
  "&forkv;": "\u2AD9",
  "&fpartint;": "\u2A0D",
  "&frac12": "\xBD",
  "&frac12;": "\xBD",
  "&frac13;": "\u2153",
  "&frac14": "\xBC",
  "&frac14;": "\xBC",
  "&frac15;": "\u2155",
  "&frac16;": "\u2159",
  "&frac18;": "\u215B",
  "&frac23;": "\u2154",
  "&frac25;": "\u2156",
  "&frac34": "\xBE",
  "&frac34;": "\xBE",
  "&frac35;": "\u2157",
  "&frac38;": "\u215C",
  "&frac45;": "\u2158",
  "&frac56;": "\u215A",
  "&frac58;": "\u215D",
  "&frac78;": "\u215E",
  "&frasl;": "\u2044",
  "&frown;": "\u2322",
  "&fscr;": "\u{1D4BB}",
  "&gE;": "\u2267",
  "&gEl;": "\u2A8C",
  "&gacute;": "\u01F5",
  "&gamma;": "\u03B3",
  "&gammad;": "\u03DD",
  "&gap;": "\u2A86",
  "&gbreve;": "\u011F",
  "&gcirc;": "\u011D",
  "&gcy;": "\u0433",
  "&gdot;": "\u0121",
  "&ge;": "\u2265",
  "&gel;": "\u22DB",
  "&geq;": "\u2265",
  "&geqq;": "\u2267",
  "&geqslant;": "\u2A7E",
  "&ges;": "\u2A7E",
  "&gescc;": "\u2AA9",
  "&gesdot;": "\u2A80",
  "&gesdoto;": "\u2A82",
  "&gesdotol;": "\u2A84",
  "&gesl;": "\u22DB\uFE00",
  "&gesles;": "\u2A94",
  "&gfr;": "\u{1D524}",
  "&gg;": "\u226B",
  "&ggg;": "\u22D9",
  "&gimel;": "\u2137",
  "&gjcy;": "\u0453",
  "&gl;": "\u2277",
  "&glE;": "\u2A92",
  "&gla;": "\u2AA5",
  "&glj;": "\u2AA4",
  "&gnE;": "\u2269",
  "&gnap;": "\u2A8A",
  "&gnapprox;": "\u2A8A",
  "&gne;": "\u2A88",
  "&gneq;": "\u2A88",
  "&gneqq;": "\u2269",
  "&gnsim;": "\u22E7",
  "&gopf;": "\u{1D558}",
  "&grave;": "`",
  "&gscr;": "\u210A",
  "&gsim;": "\u2273",
  "&gsime;": "\u2A8E",
  "&gsiml;": "\u2A90",
  "&gt": ">",
  "&gt;": ">",
  "&gtcc;": "\u2AA7",
  "&gtcir;": "\u2A7A",
  "&gtdot;": "\u22D7",
  "&gtlPar;": "\u2995",
  "&gtquest;": "\u2A7C",
  "&gtrapprox;": "\u2A86",
  "&gtrarr;": "\u2978",
  "&gtrdot;": "\u22D7",
  "&gtreqless;": "\u22DB",
  "&gtreqqless;": "\u2A8C",
  "&gtrless;": "\u2277",
  "&gtrsim;": "\u2273",
  "&gvertneqq;": "\u2269\uFE00",
  "&gvnE;": "\u2269\uFE00",
  "&hArr;": "\u21D4",
  "&hairsp;": "\u200A",
  "&half;": "\xBD",
  "&hamilt;": "\u210B",
  "&hardcy;": "\u044A",
  "&harr;": "\u2194",
  "&harrcir;": "\u2948",
  "&harrw;": "\u21AD",
  "&hbar;": "\u210F",
  "&hcirc;": "\u0125",
  "&hearts;": "\u2665",
  "&heartsuit;": "\u2665",
  "&hellip;": "\u2026",
  "&hercon;": "\u22B9",
  "&hfr;": "\u{1D525}",
  "&hksearow;": "\u2925",
  "&hkswarow;": "\u2926",
  "&hoarr;": "\u21FF",
  "&homtht;": "\u223B",
  "&hookleftarrow;": "\u21A9",
  "&hookrightarrow;": "\u21AA",
  "&hopf;": "\u{1D559}",
  "&horbar;": "\u2015",
  "&hscr;": "\u{1D4BD}",
  "&hslash;": "\u210F",
  "&hstrok;": "\u0127",
  "&hybull;": "\u2043",
  "&hyphen;": "\u2010",
  "&iacute": "\xED",
  "&iacute;": "\xED",
  "&ic;": "\u2063",
  "&icirc": "\xEE",
  "&icirc;": "\xEE",
  "&icy;": "\u0438",
  "&iecy;": "\u0435",
  "&iexcl": "\xA1",
  "&iexcl;": "\xA1",
  "&iff;": "\u21D4",
  "&ifr;": "\u{1D526}",
  "&igrave": "\xEC",
  "&igrave;": "\xEC",
  "&ii;": "\u2148",
  "&iiiint;": "\u2A0C",
  "&iiint;": "\u222D",
  "&iinfin;": "\u29DC",
  "&iiota;": "\u2129",
  "&ijlig;": "\u0133",
  "&imacr;": "\u012B",
  "&image;": "\u2111",
  "&imagline;": "\u2110",
  "&imagpart;": "\u2111",
  "&imath;": "\u0131",
  "&imof;": "\u22B7",
  "&imped;": "\u01B5",
  "&in;": "\u2208",
  "&incare;": "\u2105",
  "&infin;": "\u221E",
  "&infintie;": "\u29DD",
  "&inodot;": "\u0131",
  "&int;": "\u222B",
  "&intcal;": "\u22BA",
  "&integers;": "\u2124",
  "&intercal;": "\u22BA",
  "&intlarhk;": "\u2A17",
  "&intprod;": "\u2A3C",
  "&iocy;": "\u0451",
  "&iogon;": "\u012F",
  "&iopf;": "\u{1D55A}",
  "&iota;": "\u03B9",
  "&iprod;": "\u2A3C",
  "&iquest": "\xBF",
  "&iquest;": "\xBF",
  "&iscr;": "\u{1D4BE}",
  "&isin;": "\u2208",
  "&isinE;": "\u22F9",
  "&isindot;": "\u22F5",
  "&isins;": "\u22F4",
  "&isinsv;": "\u22F3",
  "&isinv;": "\u2208",
  "&it;": "\u2062",
  "&itilde;": "\u0129",
  "&iukcy;": "\u0456",
  "&iuml": "\xEF",
  "&iuml;": "\xEF",
  "&jcirc;": "\u0135",
  "&jcy;": "\u0439",
  "&jfr;": "\u{1D527}",
  "&jmath;": "\u0237",
  "&jopf;": "\u{1D55B}",
  "&jscr;": "\u{1D4BF}",
  "&jsercy;": "\u0458",
  "&jukcy;": "\u0454",
  "&kappa;": "\u03BA",
  "&kappav;": "\u03F0",
  "&kcedil;": "\u0137",
  "&kcy;": "\u043A",
  "&kfr;": "\u{1D528}",
  "&kgreen;": "\u0138",
  "&khcy;": "\u0445",
  "&kjcy;": "\u045C",
  "&kopf;": "\u{1D55C}",
  "&kscr;": "\u{1D4C0}",
  "&lAarr;": "\u21DA",
  "&lArr;": "\u21D0",
  "&lAtail;": "\u291B",
  "&lBarr;": "\u290E",
  "&lE;": "\u2266",
  "&lEg;": "\u2A8B",
  "&lHar;": "\u2962",
  "&lacute;": "\u013A",
  "&laemptyv;": "\u29B4",
  "&lagran;": "\u2112",
  "&lambda;": "\u03BB",
  "&lang;": "\u27E8",
  "&langd;": "\u2991",
  "&langle;": "\u27E8",
  "&lap;": "\u2A85",
  "&laquo": "\xAB",
  "&laquo;": "\xAB",
  "&larr;": "\u2190",
  "&larrb;": "\u21E4",
  "&larrbfs;": "\u291F",
  "&larrfs;": "\u291D",
  "&larrhk;": "\u21A9",
  "&larrlp;": "\u21AB",
  "&larrpl;": "\u2939",
  "&larrsim;": "\u2973",
  "&larrtl;": "\u21A2",
  "&lat;": "\u2AAB",
  "&latail;": "\u2919",
  "&late;": "\u2AAD",
  "&lates;": "\u2AAD\uFE00",
  "&lbarr;": "\u290C",
  "&lbbrk;": "\u2772",
  "&lbrace;": "{",
  "&lbrack;": "[",
  "&lbrke;": "\u298B",
  "&lbrksld;": "\u298F",
  "&lbrkslu;": "\u298D",
  "&lcaron;": "\u013E",
  "&lcedil;": "\u013C",
  "&lceil;": "\u2308",
  "&lcub;": "{",
  "&lcy;": "\u043B",
  "&ldca;": "\u2936",
  "&ldquo;": "\u201C",
  "&ldquor;": "\u201E",
  "&ldrdhar;": "\u2967",
  "&ldrushar;": "\u294B",
  "&ldsh;": "\u21B2",
  "&le;": "\u2264",
  "&leftarrow;": "\u2190",
  "&leftarrowtail;": "\u21A2",
  "&leftharpoondown;": "\u21BD",
  "&leftharpoonup;": "\u21BC",
  "&leftleftarrows;": "\u21C7",
  "&leftrightarrow;": "\u2194",
  "&leftrightarrows;": "\u21C6",
  "&leftrightharpoons;": "\u21CB",
  "&leftrightsquigarrow;": "\u21AD",
  "&leftthreetimes;": "\u22CB",
  "&leg;": "\u22DA",
  "&leq;": "\u2264",
  "&leqq;": "\u2266",
  "&leqslant;": "\u2A7D",
  "&les;": "\u2A7D",
  "&lescc;": "\u2AA8",
  "&lesdot;": "\u2A7F",
  "&lesdoto;": "\u2A81",
  "&lesdotor;": "\u2A83",
  "&lesg;": "\u22DA\uFE00",
  "&lesges;": "\u2A93",
  "&lessapprox;": "\u2A85",
  "&lessdot;": "\u22D6",
  "&lesseqgtr;": "\u22DA",
  "&lesseqqgtr;": "\u2A8B",
  "&lessgtr;": "\u2276",
  "&lesssim;": "\u2272",
  "&lfisht;": "\u297C",
  "&lfloor;": "\u230A",
  "&lfr;": "\u{1D529}",
  "&lg;": "\u2276",
  "&lgE;": "\u2A91",
  "&lhard;": "\u21BD",
  "&lharu;": "\u21BC",
  "&lharul;": "\u296A",
  "&lhblk;": "\u2584",
  "&ljcy;": "\u0459",
  "&ll;": "\u226A",
  "&llarr;": "\u21C7",
  "&llcorner;": "\u231E",
  "&llhard;": "\u296B",
  "&lltri;": "\u25FA",
  "&lmidot;": "\u0140",
  "&lmoust;": "\u23B0",
  "&lmoustache;": "\u23B0",
  "&lnE;": "\u2268",
  "&lnap;": "\u2A89",
  "&lnapprox;": "\u2A89",
  "&lne;": "\u2A87",
  "&lneq;": "\u2A87",
  "&lneqq;": "\u2268",
  "&lnsim;": "\u22E6",
  "&loang;": "\u27EC",
  "&loarr;": "\u21FD",
  "&lobrk;": "\u27E6",
  "&longleftarrow;": "\u27F5",
  "&longleftrightarrow;": "\u27F7",
  "&longmapsto;": "\u27FC",
  "&longrightarrow;": "\u27F6",
  "&looparrowleft;": "\u21AB",
  "&looparrowright;": "\u21AC",
  "&lopar;": "\u2985",
  "&lopf;": "\u{1D55D}",
  "&loplus;": "\u2A2D",
  "&lotimes;": "\u2A34",
  "&lowast;": "\u2217",
  "&lowbar;": "_",
  "&loz;": "\u25CA",
  "&lozenge;": "\u25CA",
  "&lozf;": "\u29EB",
  "&lpar;": "(",
  "&lparlt;": "\u2993",
  "&lrarr;": "\u21C6",
  "&lrcorner;": "\u231F",
  "&lrhar;": "\u21CB",
  "&lrhard;": "\u296D",
  "&lrm;": "\u200E",
  "&lrtri;": "\u22BF",
  "&lsaquo;": "\u2039",
  "&lscr;": "\u{1D4C1}",
  "&lsh;": "\u21B0",
  "&lsim;": "\u2272",
  "&lsime;": "\u2A8D",
  "&lsimg;": "\u2A8F",
  "&lsqb;": "[",
  "&lsquo;": "\u2018",
  "&lsquor;": "\u201A",
  "&lstrok;": "\u0142",
  "&lt": "<",
  "&lt;": "<",
  "&ltcc;": "\u2AA6",
  "&ltcir;": "\u2A79",
  "&ltdot;": "\u22D6",
  "&lthree;": "\u22CB",
  "&ltimes;": "\u22C9",
  "&ltlarr;": "\u2976",
  "&ltquest;": "\u2A7B",
  "&ltrPar;": "\u2996",
  "&ltri;": "\u25C3",
  "&ltrie;": "\u22B4",
  "&ltrif;": "\u25C2",
  "&lurdshar;": "\u294A",
  "&luruhar;": "\u2966",
  "&lvertneqq;": "\u2268\uFE00",
  "&lvnE;": "\u2268\uFE00",
  "&mDDot;": "\u223A",
  "&macr": "\xAF",
  "&macr;": "\xAF",
  "&male;": "\u2642",
  "&malt;": "\u2720",
  "&maltese;": "\u2720",
  "&map;": "\u21A6",
  "&mapsto;": "\u21A6",
  "&mapstodown;": "\u21A7",
  "&mapstoleft;": "\u21A4",
  "&mapstoup;": "\u21A5",
  "&marker;": "\u25AE",
  "&mcomma;": "\u2A29",
  "&mcy;": "\u043C",
  "&mdash;": "\u2014",
  "&measuredangle;": "\u2221",
  "&mfr;": "\u{1D52A}",
  "&mho;": "\u2127",
  "&micro": "\xB5",
  "&micro;": "\xB5",
  "&mid;": "\u2223",
  "&midast;": "*",
  "&midcir;": "\u2AF0",
  "&middot": "\xB7",
  "&middot;": "\xB7",
  "&minus;": "\u2212",
  "&minusb;": "\u229F",
  "&minusd;": "\u2238",
  "&minusdu;": "\u2A2A",
  "&mlcp;": "\u2ADB",
  "&mldr;": "\u2026",
  "&mnplus;": "\u2213",
  "&models;": "\u22A7",
  "&mopf;": "\u{1D55E}",
  "&mp;": "\u2213",
  "&mscr;": "\u{1D4C2}",
  "&mstpos;": "\u223E",
  "&mu;": "\u03BC",
  "&multimap;": "\u22B8",
  "&mumap;": "\u22B8",
  "&nGg;": "\u22D9\u0338",
  "&nGt;": "\u226B\u20D2",
  "&nGtv;": "\u226B\u0338",
  "&nLeftarrow;": "\u21CD",
  "&nLeftrightarrow;": "\u21CE",
  "&nLl;": "\u22D8\u0338",
  "&nLt;": "\u226A\u20D2",
  "&nLtv;": "\u226A\u0338",
  "&nRightarrow;": "\u21CF",
  "&nVDash;": "\u22AF",
  "&nVdash;": "\u22AE",
  "&nabla;": "\u2207",
  "&nacute;": "\u0144",
  "&nang;": "\u2220\u20D2",
  "&nap;": "\u2249",
  "&napE;": "\u2A70\u0338",
  "&napid;": "\u224B\u0338",
  "&napos;": "\u0149",
  "&napprox;": "\u2249",
  "&natur;": "\u266E",
  "&natural;": "\u266E",
  "&naturals;": "\u2115",
  "&nbsp": "\xA0",
  "&nbsp;": "\xA0",
  "&nbump;": "\u224E\u0338",
  "&nbumpe;": "\u224F\u0338",
  "&ncap;": "\u2A43",
  "&ncaron;": "\u0148",
  "&ncedil;": "\u0146",
  "&ncong;": "\u2247",
  "&ncongdot;": "\u2A6D\u0338",
  "&ncup;": "\u2A42",
  "&ncy;": "\u043D",
  "&ndash;": "\u2013",
  "&ne;": "\u2260",
  "&neArr;": "\u21D7",
  "&nearhk;": "\u2924",
  "&nearr;": "\u2197",
  "&nearrow;": "\u2197",
  "&nedot;": "\u2250\u0338",
  "&nequiv;": "\u2262",
  "&nesear;": "\u2928",
  "&nesim;": "\u2242\u0338",
  "&nexist;": "\u2204",
  "&nexists;": "\u2204",
  "&nfr;": "\u{1D52B}",
  "&ngE;": "\u2267\u0338",
  "&nge;": "\u2271",
  "&ngeq;": "\u2271",
  "&ngeqq;": "\u2267\u0338",
  "&ngeqslant;": "\u2A7E\u0338",
  "&nges;": "\u2A7E\u0338",
  "&ngsim;": "\u2275",
  "&ngt;": "\u226F",
  "&ngtr;": "\u226F",
  "&nhArr;": "\u21CE",
  "&nharr;": "\u21AE",
  "&nhpar;": "\u2AF2",
  "&ni;": "\u220B",
  "&nis;": "\u22FC",
  "&nisd;": "\u22FA",
  "&niv;": "\u220B",
  "&njcy;": "\u045A",
  "&nlArr;": "\u21CD",
  "&nlE;": "\u2266\u0338",
  "&nlarr;": "\u219A",
  "&nldr;": "\u2025",
  "&nle;": "\u2270",
  "&nleftarrow;": "\u219A",
  "&nleftrightarrow;": "\u21AE",
  "&nleq;": "\u2270",
  "&nleqq;": "\u2266\u0338",
  "&nleqslant;": "\u2A7D\u0338",
  "&nles;": "\u2A7D\u0338",
  "&nless;": "\u226E",
  "&nlsim;": "\u2274",
  "&nlt;": "\u226E",
  "&nltri;": "\u22EA",
  "&nltrie;": "\u22EC",
  "&nmid;": "\u2224",
  "&nopf;": "\u{1D55F}",
  "&not": "\xAC",
  "&not;": "\xAC",
  "&notin;": "\u2209",
  "&notinE;": "\u22F9\u0338",
  "&notindot;": "\u22F5\u0338",
  "&notinva;": "\u2209",
  "&notinvb;": "\u22F7",
  "&notinvc;": "\u22F6",
  "&notni;": "\u220C",
  "&notniva;": "\u220C",
  "&notnivb;": "\u22FE",
  "&notnivc;": "\u22FD",
  "&npar;": "\u2226",
  "&nparallel;": "\u2226",
  "&nparsl;": "\u2AFD\u20E5",
  "&npart;": "\u2202\u0338",
  "&npolint;": "\u2A14",
  "&npr;": "\u2280",
  "&nprcue;": "\u22E0",
  "&npre;": "\u2AAF\u0338",
  "&nprec;": "\u2280",
  "&npreceq;": "\u2AAF\u0338",
  "&nrArr;": "\u21CF",
  "&nrarr;": "\u219B",
  "&nrarrc;": "\u2933\u0338",
  "&nrarrw;": "\u219D\u0338",
  "&nrightarrow;": "\u219B",
  "&nrtri;": "\u22EB",
  "&nrtrie;": "\u22ED",
  "&nsc;": "\u2281",
  "&nsccue;": "\u22E1",
  "&nsce;": "\u2AB0\u0338",
  "&nscr;": "\u{1D4C3}",
  "&nshortmid;": "\u2224",
  "&nshortparallel;": "\u2226",
  "&nsim;": "\u2241",
  "&nsime;": "\u2244",
  "&nsimeq;": "\u2244",
  "&nsmid;": "\u2224",
  "&nspar;": "\u2226",
  "&nsqsube;": "\u22E2",
  "&nsqsupe;": "\u22E3",
  "&nsub;": "\u2284",
  "&nsubE;": "\u2AC5\u0338",
  "&nsube;": "\u2288",
  "&nsubset;": "\u2282\u20D2",
  "&nsubseteq;": "\u2288",
  "&nsubseteqq;": "\u2AC5\u0338",
  "&nsucc;": "\u2281",
  "&nsucceq;": "\u2AB0\u0338",
  "&nsup;": "\u2285",
  "&nsupE;": "\u2AC6\u0338",
  "&nsupe;": "\u2289",
  "&nsupset;": "\u2283\u20D2",
  "&nsupseteq;": "\u2289",
  "&nsupseteqq;": "\u2AC6\u0338",
  "&ntgl;": "\u2279",
  "&ntilde": "\xF1",
  "&ntilde;": "\xF1",
  "&ntlg;": "\u2278",
  "&ntriangleleft;": "\u22EA",
  "&ntrianglelefteq;": "\u22EC",
  "&ntriangleright;": "\u22EB",
  "&ntrianglerighteq;": "\u22ED",
  "&nu;": "\u03BD",
  "&num;": "#",
  "&numero;": "\u2116",
  "&numsp;": "\u2007",
  "&nvDash;": "\u22AD",
  "&nvHarr;": "\u2904",
  "&nvap;": "\u224D\u20D2",
  "&nvdash;": "\u22AC",
  "&nvge;": "\u2265\u20D2",
  "&nvgt;": ">\u20D2",
  "&nvinfin;": "\u29DE",
  "&nvlArr;": "\u2902",
  "&nvle;": "\u2264\u20D2",
  "&nvlt;": "<\u20D2",
  "&nvltrie;": "\u22B4\u20D2",
  "&nvrArr;": "\u2903",
  "&nvrtrie;": "\u22B5\u20D2",
  "&nvsim;": "\u223C\u20D2",
  "&nwArr;": "\u21D6",
  "&nwarhk;": "\u2923",
  "&nwarr;": "\u2196",
  "&nwarrow;": "\u2196",
  "&nwnear;": "\u2927",
  "&oS;": "\u24C8",
  "&oacute": "\xF3",
  "&oacute;": "\xF3",
  "&oast;": "\u229B",
  "&ocir;": "\u229A",
  "&ocirc": "\xF4",
  "&ocirc;": "\xF4",
  "&ocy;": "\u043E",
  "&odash;": "\u229D",
  "&odblac;": "\u0151",
  "&odiv;": "\u2A38",
  "&odot;": "\u2299",
  "&odsold;": "\u29BC",
  "&oelig;": "\u0153",
  "&ofcir;": "\u29BF",
  "&ofr;": "\u{1D52C}",
  "&ogon;": "\u02DB",
  "&ograve": "\xF2",
  "&ograve;": "\xF2",
  "&ogt;": "\u29C1",
  "&ohbar;": "\u29B5",
  "&ohm;": "\u03A9",
  "&oint;": "\u222E",
  "&olarr;": "\u21BA",
  "&olcir;": "\u29BE",
  "&olcross;": "\u29BB",
  "&oline;": "\u203E",
  "&olt;": "\u29C0",
  "&omacr;": "\u014D",
  "&omega;": "\u03C9",
  "&omicron;": "\u03BF",
  "&omid;": "\u29B6",
  "&ominus;": "\u2296",
  "&oopf;": "\u{1D560}",
  "&opar;": "\u29B7",
  "&operp;": "\u29B9",
  "&oplus;": "\u2295",
  "&or;": "\u2228",
  "&orarr;": "\u21BB",
  "&ord;": "\u2A5D",
  "&order;": "\u2134",
  "&orderof;": "\u2134",
  "&ordf": "\xAA",
  "&ordf;": "\xAA",
  "&ordm": "\xBA",
  "&ordm;": "\xBA",
  "&origof;": "\u22B6",
  "&oror;": "\u2A56",
  "&orslope;": "\u2A57",
  "&orv;": "\u2A5B",
  "&oscr;": "\u2134",
  "&oslash": "\xF8",
  "&oslash;": "\xF8",
  "&osol;": "\u2298",
  "&otilde": "\xF5",
  "&otilde;": "\xF5",
  "&otimes;": "\u2297",
  "&otimesas;": "\u2A36",
  "&ouml": "\xF6",
  "&ouml;": "\xF6",
  "&ovbar;": "\u233D",
  "&par;": "\u2225",
  "&para": "\xB6",
  "&para;": "\xB6",
  "&parallel;": "\u2225",
  "&parsim;": "\u2AF3",
  "&parsl;": "\u2AFD",
  "&part;": "\u2202",
  "&pcy;": "\u043F",
  "&percnt;": "%",
  "&period;": ".",
  "&permil;": "\u2030",
  "&perp;": "\u22A5",
  "&pertenk;": "\u2031",
  "&pfr;": "\u{1D52D}",
  "&phi;": "\u03C6",
  "&phiv;": "\u03D5",
  "&phmmat;": "\u2133",
  "&phone;": "\u260E",
  "&pi;": "\u03C0",
  "&pitchfork;": "\u22D4",
  "&piv;": "\u03D6",
  "&planck;": "\u210F",
  "&planckh;": "\u210E",
  "&plankv;": "\u210F",
  "&plus;": "+",
  "&plusacir;": "\u2A23",
  "&plusb;": "\u229E",
  "&pluscir;": "\u2A22",
  "&plusdo;": "\u2214",
  "&plusdu;": "\u2A25",
  "&pluse;": "\u2A72",
  "&plusmn": "\xB1",
  "&plusmn;": "\xB1",
  "&plussim;": "\u2A26",
  "&plustwo;": "\u2A27",
  "&pm;": "\xB1",
  "&pointint;": "\u2A15",
  "&popf;": "\u{1D561}",
  "&pound": "\xA3",
  "&pound;": "\xA3",
  "&pr;": "\u227A",
  "&prE;": "\u2AB3",
  "&prap;": "\u2AB7",
  "&prcue;": "\u227C",
  "&pre;": "\u2AAF",
  "&prec;": "\u227A",
  "&precapprox;": "\u2AB7",
  "&preccurlyeq;": "\u227C",
  "&preceq;": "\u2AAF",
  "&precnapprox;": "\u2AB9",
  "&precneqq;": "\u2AB5",
  "&precnsim;": "\u22E8",
  "&precsim;": "\u227E",
  "&prime;": "\u2032",
  "&primes;": "\u2119",
  "&prnE;": "\u2AB5",
  "&prnap;": "\u2AB9",
  "&prnsim;": "\u22E8",
  "&prod;": "\u220F",
  "&profalar;": "\u232E",
  "&profline;": "\u2312",
  "&profsurf;": "\u2313",
  "&prop;": "\u221D",
  "&propto;": "\u221D",
  "&prsim;": "\u227E",
  "&prurel;": "\u22B0",
  "&pscr;": "\u{1D4C5}",
  "&psi;": "\u03C8",
  "&puncsp;": "\u2008",
  "&qfr;": "\u{1D52E}",
  "&qint;": "\u2A0C",
  "&qopf;": "\u{1D562}",
  "&qprime;": "\u2057",
  "&qscr;": "\u{1D4C6}",
  "&quaternions;": "\u210D",
  "&quatint;": "\u2A16",
  "&quest;": "?",
  "&questeq;": "\u225F",
  "&quot": '"',
  "&quot;": '"',
  "&rAarr;": "\u21DB",
  "&rArr;": "\u21D2",
  "&rAtail;": "\u291C",
  "&rBarr;": "\u290F",
  "&rHar;": "\u2964",
  "&race;": "\u223D\u0331",
  "&racute;": "\u0155",
  "&radic;": "\u221A",
  "&raemptyv;": "\u29B3",
  "&rang;": "\u27E9",
  "&rangd;": "\u2992",
  "&range;": "\u29A5",
  "&rangle;": "\u27E9",
  "&raquo": "\xBB",
  "&raquo;": "\xBB",
  "&rarr;": "\u2192",
  "&rarrap;": "\u2975",
  "&rarrb;": "\u21E5",
  "&rarrbfs;": "\u2920",
  "&rarrc;": "\u2933",
  "&rarrfs;": "\u291E",
  "&rarrhk;": "\u21AA",
  "&rarrlp;": "\u21AC",
  "&rarrpl;": "\u2945",
  "&rarrsim;": "\u2974",
  "&rarrtl;": "\u21A3",
  "&rarrw;": "\u219D",
  "&ratail;": "\u291A",
  "&ratio;": "\u2236",
  "&rationals;": "\u211A",
  "&rbarr;": "\u290D",
  "&rbbrk;": "\u2773",
  "&rbrace;": "}",
  "&rbrack;": "]",
  "&rbrke;": "\u298C",
  "&rbrksld;": "\u298E",
  "&rbrkslu;": "\u2990",
  "&rcaron;": "\u0159",
  "&rcedil;": "\u0157",
  "&rceil;": "\u2309",
  "&rcub;": "}",
  "&rcy;": "\u0440",
  "&rdca;": "\u2937",
  "&rdldhar;": "\u2969",
  "&rdquo;": "\u201D",
  "&rdquor;": "\u201D",
  "&rdsh;": "\u21B3",
  "&real;": "\u211C",
  "&realine;": "\u211B",
  "&realpart;": "\u211C",
  "&reals;": "\u211D",
  "&rect;": "\u25AD",
  "&reg": "\xAE",
  "&reg;": "\xAE",
  "&rfisht;": "\u297D",
  "&rfloor;": "\u230B",
  "&rfr;": "\u{1D52F}",
  "&rhard;": "\u21C1",
  "&rharu;": "\u21C0",
  "&rharul;": "\u296C",
  "&rho;": "\u03C1",
  "&rhov;": "\u03F1",
  "&rightarrow;": "\u2192",
  "&rightarrowtail;": "\u21A3",
  "&rightharpoondown;": "\u21C1",
  "&rightharpoonup;": "\u21C0",
  "&rightleftarrows;": "\u21C4",
  "&rightleftharpoons;": "\u21CC",
  "&rightrightarrows;": "\u21C9",
  "&rightsquigarrow;": "\u219D",
  "&rightthreetimes;": "\u22CC",
  "&ring;": "\u02DA",
  "&risingdotseq;": "\u2253",
  "&rlarr;": "\u21C4",
  "&rlhar;": "\u21CC",
  "&rlm;": "\u200F",
  "&rmoust;": "\u23B1",
  "&rmoustache;": "\u23B1",
  "&rnmid;": "\u2AEE",
  "&roang;": "\u27ED",
  "&roarr;": "\u21FE",
  "&robrk;": "\u27E7",
  "&ropar;": "\u2986",
  "&ropf;": "\u{1D563}",
  "&roplus;": "\u2A2E",
  "&rotimes;": "\u2A35",
  "&rpar;": ")",
  "&rpargt;": "\u2994",
  "&rppolint;": "\u2A12",
  "&rrarr;": "\u21C9",
  "&rsaquo;": "\u203A",
  "&rscr;": "\u{1D4C7}",
  "&rsh;": "\u21B1",
  "&rsqb;": "]",
  "&rsquo;": "\u2019",
  "&rsquor;": "\u2019",
  "&rthree;": "\u22CC",
  "&rtimes;": "\u22CA",
  "&rtri;": "\u25B9",
  "&rtrie;": "\u22B5",
  "&rtrif;": "\u25B8",
  "&rtriltri;": "\u29CE",
  "&ruluhar;": "\u2968",
  "&rx;": "\u211E",
  "&sacute;": "\u015B",
  "&sbquo;": "\u201A",
  "&sc;": "\u227B",
  "&scE;": "\u2AB4",
  "&scap;": "\u2AB8",
  "&scaron;": "\u0161",
  "&sccue;": "\u227D",
  "&sce;": "\u2AB0",
  "&scedil;": "\u015F",
  "&scirc;": "\u015D",
  "&scnE;": "\u2AB6",
  "&scnap;": "\u2ABA",
  "&scnsim;": "\u22E9",
  "&scpolint;": "\u2A13",
  "&scsim;": "\u227F",
  "&scy;": "\u0441",
  "&sdot;": "\u22C5",
  "&sdotb;": "\u22A1",
  "&sdote;": "\u2A66",
  "&seArr;": "\u21D8",
  "&searhk;": "\u2925",
  "&searr;": "\u2198",
  "&searrow;": "\u2198",
  "&sect": "\xA7",
  "&sect;": "\xA7",
  "&semi;": ";",
  "&seswar;": "\u2929",
  "&setminus;": "\u2216",
  "&setmn;": "\u2216",
  "&sext;": "\u2736",
  "&sfr;": "\u{1D530}",
  "&sfrown;": "\u2322",
  "&sharp;": "\u266F",
  "&shchcy;": "\u0449",
  "&shcy;": "\u0448",
  "&shortmid;": "\u2223",
  "&shortparallel;": "\u2225",
  "&shy": "\xAD",
  "&shy;": "\xAD",
  "&sigma;": "\u03C3",
  "&sigmaf;": "\u03C2",
  "&sigmav;": "\u03C2",
  "&sim;": "\u223C",
  "&simdot;": "\u2A6A",
  "&sime;": "\u2243",
  "&simeq;": "\u2243",
  "&simg;": "\u2A9E",
  "&simgE;": "\u2AA0",
  "&siml;": "\u2A9D",
  "&simlE;": "\u2A9F",
  "&simne;": "\u2246",
  "&simplus;": "\u2A24",
  "&simrarr;": "\u2972",
  "&slarr;": "\u2190",
  "&smallsetminus;": "\u2216",
  "&smashp;": "\u2A33",
  "&smeparsl;": "\u29E4",
  "&smid;": "\u2223",
  "&smile;": "\u2323",
  "&smt;": "\u2AAA",
  "&smte;": "\u2AAC",
  "&smtes;": "\u2AAC\uFE00",
  "&softcy;": "\u044C",
  "&sol;": "/",
  "&solb;": "\u29C4",
  "&solbar;": "\u233F",
  "&sopf;": "\u{1D564}",
  "&spades;": "\u2660",
  "&spadesuit;": "\u2660",
  "&spar;": "\u2225",
  "&sqcap;": "\u2293",
  "&sqcaps;": "\u2293\uFE00",
  "&sqcup;": "\u2294",
  "&sqcups;": "\u2294\uFE00",
  "&sqsub;": "\u228F",
  "&sqsube;": "\u2291",
  "&sqsubset;": "\u228F",
  "&sqsubseteq;": "\u2291",
  "&sqsup;": "\u2290",
  "&sqsupe;": "\u2292",
  "&sqsupset;": "\u2290",
  "&sqsupseteq;": "\u2292",
  "&squ;": "\u25A1",
  "&square;": "\u25A1",
  "&squarf;": "\u25AA",
  "&squf;": "\u25AA",
  "&srarr;": "\u2192",
  "&sscr;": "\u{1D4C8}",
  "&ssetmn;": "\u2216",
  "&ssmile;": "\u2323",
  "&sstarf;": "\u22C6",
  "&star;": "\u2606",
  "&starf;": "\u2605",
  "&straightepsilon;": "\u03F5",
  "&straightphi;": "\u03D5",
  "&strns;": "\xAF",
  "&sub;": "\u2282",
  "&subE;": "\u2AC5",
  "&subdot;": "\u2ABD",
  "&sube;": "\u2286",
  "&subedot;": "\u2AC3",
  "&submult;": "\u2AC1",
  "&subnE;": "\u2ACB",
  "&subne;": "\u228A",
  "&subplus;": "\u2ABF",
  "&subrarr;": "\u2979",
  "&subset;": "\u2282",
  "&subseteq;": "\u2286",
  "&subseteqq;": "\u2AC5",
  "&subsetneq;": "\u228A",
  "&subsetneqq;": "\u2ACB",
  "&subsim;": "\u2AC7",
  "&subsub;": "\u2AD5",
  "&subsup;": "\u2AD3",
  "&succ;": "\u227B",
  "&succapprox;": "\u2AB8",
  "&succcurlyeq;": "\u227D",
  "&succeq;": "\u2AB0",
  "&succnapprox;": "\u2ABA",
  "&succneqq;": "\u2AB6",
  "&succnsim;": "\u22E9",
  "&succsim;": "\u227F",
  "&sum;": "\u2211",
  "&sung;": "\u266A",
  "&sup1": "\xB9",
  "&sup1;": "\xB9",
  "&sup2": "\xB2",
  "&sup2;": "\xB2",
  "&sup3": "\xB3",
  "&sup3;": "\xB3",
  "&sup;": "\u2283",
  "&supE;": "\u2AC6",
  "&supdot;": "\u2ABE",
  "&supdsub;": "\u2AD8",
  "&supe;": "\u2287",
  "&supedot;": "\u2AC4",
  "&suphsol;": "\u27C9",
  "&suphsub;": "\u2AD7",
  "&suplarr;": "\u297B",
  "&supmult;": "\u2AC2",
  "&supnE;": "\u2ACC",
  "&supne;": "\u228B",
  "&supplus;": "\u2AC0",
  "&supset;": "\u2283",
  "&supseteq;": "\u2287",
  "&supseteqq;": "\u2AC6",
  "&supsetneq;": "\u228B",
  "&supsetneqq;": "\u2ACC",
  "&supsim;": "\u2AC8",
  "&supsub;": "\u2AD4",
  "&supsup;": "\u2AD6",
  "&swArr;": "\u21D9",
  "&swarhk;": "\u2926",
  "&swarr;": "\u2199",
  "&swarrow;": "\u2199",
  "&swnwar;": "\u292A",
  "&szlig": "\xDF",
  "&szlig;": "\xDF",
  "&target;": "\u2316",
  "&tau;": "\u03C4",
  "&tbrk;": "\u23B4",
  "&tcaron;": "\u0165",
  "&tcedil;": "\u0163",
  "&tcy;": "\u0442",
  "&tdot;": "\u20DB",
  "&telrec;": "\u2315",
  "&tfr;": "\u{1D531}",
  "&there4;": "\u2234",
  "&therefore;": "\u2234",
  "&theta;": "\u03B8",
  "&thetasym;": "\u03D1",
  "&thetav;": "\u03D1",
  "&thickapprox;": "\u2248",
  "&thicksim;": "\u223C",
  "&thinsp;": "\u2009",
  "&thkap;": "\u2248",
  "&thksim;": "\u223C",
  "&thorn": "\xFE",
  "&thorn;": "\xFE",
  "&tilde;": "\u02DC",
  "&times": "\xD7",
  "&times;": "\xD7",
  "&timesb;": "\u22A0",
  "&timesbar;": "\u2A31",
  "&timesd;": "\u2A30",
  "&tint;": "\u222D",
  "&toea;": "\u2928",
  "&top;": "\u22A4",
  "&topbot;": "\u2336",
  "&topcir;": "\u2AF1",
  "&topf;": "\u{1D565}",
  "&topfork;": "\u2ADA",
  "&tosa;": "\u2929",
  "&tprime;": "\u2034",
  "&trade;": "\u2122",
  "&triangle;": "\u25B5",
  "&triangledown;": "\u25BF",
  "&triangleleft;": "\u25C3",
  "&trianglelefteq;": "\u22B4",
  "&triangleq;": "\u225C",
  "&triangleright;": "\u25B9",
  "&trianglerighteq;": "\u22B5",
  "&tridot;": "\u25EC",
  "&trie;": "\u225C",
  "&triminus;": "\u2A3A",
  "&triplus;": "\u2A39",
  "&trisb;": "\u29CD",
  "&tritime;": "\u2A3B",
  "&trpezium;": "\u23E2",
  "&tscr;": "\u{1D4C9}",
  "&tscy;": "\u0446",
  "&tshcy;": "\u045B",
  "&tstrok;": "\u0167",
  "&twixt;": "\u226C",
  "&twoheadleftarrow;": "\u219E",
  "&twoheadrightarrow;": "\u21A0",
  "&uArr;": "\u21D1",
  "&uHar;": "\u2963",
  "&uacute": "\xFA",
  "&uacute;": "\xFA",
  "&uarr;": "\u2191",
  "&ubrcy;": "\u045E",
  "&ubreve;": "\u016D",
  "&ucirc": "\xFB",
  "&ucirc;": "\xFB",
  "&ucy;": "\u0443",
  "&udarr;": "\u21C5",
  "&udblac;": "\u0171",
  "&udhar;": "\u296E",
  "&ufisht;": "\u297E",
  "&ufr;": "\u{1D532}",
  "&ugrave": "\xF9",
  "&ugrave;": "\xF9",
  "&uharl;": "\u21BF",
  "&uharr;": "\u21BE",
  "&uhblk;": "\u2580",
  "&ulcorn;": "\u231C",
  "&ulcorner;": "\u231C",
  "&ulcrop;": "\u230F",
  "&ultri;": "\u25F8",
  "&umacr;": "\u016B",
  "&uml": "\xA8",
  "&uml;": "\xA8",
  "&uogon;": "\u0173",
  "&uopf;": "\u{1D566}",
  "&uparrow;": "\u2191",
  "&updownarrow;": "\u2195",
  "&upharpoonleft;": "\u21BF",
  "&upharpoonright;": "\u21BE",
  "&uplus;": "\u228E",
  "&upsi;": "\u03C5",
  "&upsih;": "\u03D2",
  "&upsilon;": "\u03C5",
  "&upuparrows;": "\u21C8",
  "&urcorn;": "\u231D",
  "&urcorner;": "\u231D",
  "&urcrop;": "\u230E",
  "&uring;": "\u016F",
  "&urtri;": "\u25F9",
  "&uscr;": "\u{1D4CA}",
  "&utdot;": "\u22F0",
  "&utilde;": "\u0169",
  "&utri;": "\u25B5",
  "&utrif;": "\u25B4",
  "&uuarr;": "\u21C8",
  "&uuml": "\xFC",
  "&uuml;": "\xFC",
  "&uwangle;": "\u29A7",
  "&vArr;": "\u21D5",
  "&vBar;": "\u2AE8",
  "&vBarv;": "\u2AE9",
  "&vDash;": "\u22A8",
  "&vangrt;": "\u299C",
  "&varepsilon;": "\u03F5",
  "&varkappa;": "\u03F0",
  "&varnothing;": "\u2205",
  "&varphi;": "\u03D5",
  "&varpi;": "\u03D6",
  "&varpropto;": "\u221D",
  "&varr;": "\u2195",
  "&varrho;": "\u03F1",
  "&varsigma;": "\u03C2",
  "&varsubsetneq;": "\u228A\uFE00",
  "&varsubsetneqq;": "\u2ACB\uFE00",
  "&varsupsetneq;": "\u228B\uFE00",
  "&varsupsetneqq;": "\u2ACC\uFE00",
  "&vartheta;": "\u03D1",
  "&vartriangleleft;": "\u22B2",
  "&vartriangleright;": "\u22B3",
  "&vcy;": "\u0432",
  "&vdash;": "\u22A2",
  "&vee;": "\u2228",
  "&veebar;": "\u22BB",
  "&veeeq;": "\u225A",
  "&vellip;": "\u22EE",
  "&verbar;": "|",
  "&vert;": "|",
  "&vfr;": "\u{1D533}",
  "&vltri;": "\u22B2",
  "&vnsub;": "\u2282\u20D2",
  "&vnsup;": "\u2283\u20D2",
  "&vopf;": "\u{1D567}",
  "&vprop;": "\u221D",
  "&vrtri;": "\u22B3",
  "&vscr;": "\u{1D4CB}",
  "&vsubnE;": "\u2ACB\uFE00",
  "&vsubne;": "\u228A\uFE00",
  "&vsupnE;": "\u2ACC\uFE00",
  "&vsupne;": "\u228B\uFE00",
  "&vzigzag;": "\u299A",
  "&wcirc;": "\u0175",
  "&wedbar;": "\u2A5F",
  "&wedge;": "\u2227",
  "&wedgeq;": "\u2259",
  "&weierp;": "\u2118",
  "&wfr;": "\u{1D534}",
  "&wopf;": "\u{1D568}",
  "&wp;": "\u2118",
  "&wr;": "\u2240",
  "&wreath;": "\u2240",
  "&wscr;": "\u{1D4CC}",
  "&xcap;": "\u22C2",
  "&xcirc;": "\u25EF",
  "&xcup;": "\u22C3",
  "&xdtri;": "\u25BD",
  "&xfr;": "\u{1D535}",
  "&xhArr;": "\u27FA",
  "&xharr;": "\u27F7",
  "&xi;": "\u03BE",
  "&xlArr;": "\u27F8",
  "&xlarr;": "\u27F5",
  "&xmap;": "\u27FC",
  "&xnis;": "\u22FB",
  "&xodot;": "\u2A00",
  "&xopf;": "\u{1D569}",
  "&xoplus;": "\u2A01",
  "&xotime;": "\u2A02",
  "&xrArr;": "\u27F9",
  "&xrarr;": "\u27F6",
  "&xscr;": "\u{1D4CD}",
  "&xsqcup;": "\u2A06",
  "&xuplus;": "\u2A04",
  "&xutri;": "\u25B3",
  "&xvee;": "\u22C1",
  "&xwedge;": "\u22C0",
  "&yacute": "\xFD",
  "&yacute;": "\xFD",
  "&yacy;": "\u044F",
  "&ycirc;": "\u0177",
  "&ycy;": "\u044B",
  "&yen": "\xA5",
  "&yen;": "\xA5",
  "&yfr;": "\u{1D536}",
  "&yicy;": "\u0457",
  "&yopf;": "\u{1D56A}",
  "&yscr;": "\u{1D4CE}",
  "&yucy;": "\u044E",
  "&yuml": "\xFF",
  "&yuml;": "\xFF",
  "&zacute;": "\u017A",
  "&zcaron;": "\u017E",
  "&zcy;": "\u0437",
  "&zdot;": "\u017C",
  "&zeetrf;": "\u2128",
  "&zeta;": "\u03B6",
  "&zfr;": "\u{1D537}",
  "&zhcy;": "\u0436",
  "&zigrarr;": "\u21DD",
  "&zopf;": "\u{1D56B}",
  "&zscr;": "\u{1D4CF}",
  "&zwj;": "\u200D",
  "&zwnj;": "\u200C"
};
var html_entities_default = htmlEntities;

// node_modules/postal-mime/src/text-format.js
function decodeHTMLEntities(str) {
  return str.replace(/&(#\d+|#x[a-f0-9]+|[a-z]+\d*);?/gi, (match, entity) => {
    if (typeof html_entities_default[match] === "string") {
      return html_entities_default[match];
    }
    if (entity.charAt(0) !== "#" || match.charAt(match.length - 1) !== ";") {
      return match;
    }
    let codePoint;
    if (entity.charAt(1) === "x") {
      codePoint = parseInt(entity.substr(2), 16);
    } else {
      codePoint = parseInt(entity.substr(1), 10);
    }
    let output = "";
    if (codePoint >= 55296 && codePoint <= 57343 || codePoint > 1114111) {
      return "\uFFFD";
    }
    if (codePoint > 65535) {
      codePoint -= 65536;
      output += String.fromCharCode(codePoint >>> 10 & 1023 | 55296);
      codePoint = 56320 | codePoint & 1023;
    }
    output += String.fromCharCode(codePoint);
    return output;
  });
}
function escapeHtml(str) {
  return str.trim().replace(/[<>"'?&]/g, (c) => {
    let hex = c.charCodeAt(0).toString(16);
    if (hex.length < 2) {
      hex = "0" + hex;
    }
    return "&#x" + hex.toUpperCase() + ";";
  });
}
function textToHtml(str) {
  let html = escapeHtml(str).replace(/\n/g, "<br />");
  return "<div>" + html + "</div>";
}
function htmlToText(str) {
  str = str.replace(/\r?\n/g, "").replace(/<\!\-\-.*?\-\->/gi, " ").replace(/<br\b[^>]*>/gi, "\n").replace(/<\/?(p|div|table|tr|td|th)\b[^>]*>/gi, "\n\n").replace(/<script\b[^>]*>.*?<\/script\b[^>]*>/gi, " ").replace(/^.*<body\b[^>]*>/i, "").replace(/^.*<\/head\b[^>]*>/i, "").replace(/^.*<\!doctype\b[^>]*>/i, "").replace(/<\/body\b[^>]*>.*$/i, "").replace(/<\/html\b[^>]*>.*$/i, "").replace(/<a\b[^>]*href\s*=\s*["']?([^\s"']+)[^>]*>/gi, " ($1) ").replace(/<\/?(span|em|i|strong|b|u|a)\b[^>]*>/gi, "").replace(/<li\b[^>]*>[\n\u0001\s]*/gi, "* ").replace(/<hr\b[^>]*>/g, "\n-------------\n").replace(/<[^>]*>/g, " ").replace(/\u0001/g, "\n").replace(/[ \t]+/g, " ").replace(/^\s+$/gm, "").replace(/\n\n+/g, "\n\n").replace(/^\n+/, "\n").replace(/\n+$/, "\n");
  str = decodeHTMLEntities(str);
  return str;
}
function formatTextAddress(address) {
  return [].concat(address.name || []).concat(address.name ? `<${address.address}>` : address.address).join(" ");
}
function formatTextAddresses(addresses) {
  let parts = [];
  let processAddress = (address, partCounter) => {
    if (partCounter) {
      parts.push(", ");
    }
    if (address.group) {
      let groupStart = `${address.name}:`;
      let groupEnd = `;`;
      parts.push(groupStart);
      address.group.forEach(processAddress);
      parts.push(groupEnd);
    } else {
      parts.push(formatTextAddress(address));
    }
  };
  addresses.forEach(processAddress);
  return parts.join("");
}
function formatHtmlAddress(address) {
  return `<a href="mailto:${escapeHtml(address.address)}" class="postal-email-address">${escapeHtml(address.name || `<${address.address}>`)}</a>`;
}
function formatHtmlAddresses(addresses) {
  let parts = [];
  let processAddress = (address, partCounter) => {
    if (partCounter) {
      parts.push('<span class="postal-email-address-separator">, </span>');
    }
    if (address.group) {
      let groupStart = `<span class="postal-email-address-group">${escapeHtml(address.name)}:</span>`;
      let groupEnd = `<span class="postal-email-address-group">;</span>`;
      parts.push(groupStart);
      address.group.forEach(processAddress);
      parts.push(groupEnd);
    } else {
      parts.push(formatHtmlAddress(address));
    }
  };
  addresses.forEach(processAddress);
  return parts.join(" ");
}
function foldLines(str, lineLength, afterSpace) {
  str = (str || "").toString();
  lineLength = lineLength || 76;
  let pos = 0, len = str.length, result = "", line, match;
  while (pos < len) {
    line = str.substr(pos, lineLength);
    if (line.length < lineLength) {
      result += line;
      break;
    }
    if (match = line.match(/^[^\n\r]*(\r?\n|\r)/)) {
      line = match[0];
      result += line;
      pos += line.length;
      continue;
    } else if ((match = line.match(/(\s+)[^\s]*$/)) && match[0].length - (afterSpace ? (match[1] || "").length : 0) < line.length) {
      line = line.substr(0, line.length - (match[0].length - (afterSpace ? (match[1] || "").length : 0)));
    } else if (match = str.substr(pos + line.length).match(/^[^\s]+(\s*)/)) {
      line = line + match[0].substr(0, match[0].length - (!afterSpace ? (match[1] || "").length : 0));
    }
    result += line;
    pos += line.length;
    if (pos < len) {
      result += "\r\n";
    }
  }
  return result;
}
function formatTextHeader(message) {
  let rows = [];
  if (message.from) {
    rows.push({ key: "From", val: formatTextAddress(message.from) });
  }
  if (message.subject) {
    rows.push({ key: "Subject", val: message.subject });
  }
  if (message.date) {
    let dateOptions = {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hour12: false
    };
    let dateStr = typeof Intl === "undefined" ? message.date : new Intl.DateTimeFormat("default", dateOptions).format(new Date(message.date));
    rows.push({ key: "Date", val: dateStr });
  }
  if (message.to && message.to.length) {
    rows.push({ key: "To", val: formatTextAddresses(message.to) });
  }
  if (message.cc && message.cc.length) {
    rows.push({ key: "Cc", val: formatTextAddresses(message.cc) });
  }
  if (message.bcc && message.bcc.length) {
    rows.push({ key: "Bcc", val: formatTextAddresses(message.bcc) });
  }
  let maxKeyLength = rows.map((r) => r.key.length).reduce((acc, cur) => {
    return cur > acc ? cur : acc;
  }, 0);
  rows = rows.flatMap((row) => {
    let sepLen = maxKeyLength - row.key.length;
    let prefix = `${row.key}: ${" ".repeat(sepLen)}`;
    let emptyPrefix = `${" ".repeat(row.key.length + 1)} ${" ".repeat(sepLen)}`;
    let foldedLines = foldLines(row.val, 80, true).split(/\r?\n/).map((line) => line.trim());
    return foldedLines.map((line, i) => `${i ? emptyPrefix : prefix}${line}`);
  });
  let maxLineLength = rows.map((r) => r.length).reduce((acc, cur) => {
    return cur > acc ? cur : acc;
  }, 0);
  let lineMarker = "-".repeat(maxLineLength);
  let template = `
${lineMarker}
${rows.join("\n")}
${lineMarker}
`;
  return template;
}
function formatHtmlHeader(message) {
  let rows = [];
  if (message.from) {
    rows.push(
      `<div class="postal-email-header-key">From</div><div class="postal-email-header-value">${formatHtmlAddress(message.from)}</div>`
    );
  }
  if (message.subject) {
    rows.push(
      `<div class="postal-email-header-key">Subject</div><div class="postal-email-header-value postal-email-header-subject">${escapeHtml(
        message.subject
      )}</div>`
    );
  }
  if (message.date) {
    let dateOptions = {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hour12: false
    };
    let dateStr = typeof Intl === "undefined" ? message.date : new Intl.DateTimeFormat("default", dateOptions).format(new Date(message.date));
    rows.push(
      `<div class="postal-email-header-key">Date</div><div class="postal-email-header-value postal-email-header-date" data-date="${escapeHtml(
        message.date
      )}">${escapeHtml(dateStr)}</div>`
    );
  }
  if (message.to && message.to.length) {
    rows.push(
      `<div class="postal-email-header-key">To</div><div class="postal-email-header-value">${formatHtmlAddresses(message.to)}</div>`
    );
  }
  if (message.cc && message.cc.length) {
    rows.push(
      `<div class="postal-email-header-key">Cc</div><div class="postal-email-header-value">${formatHtmlAddresses(message.cc)}</div>`
    );
  }
  if (message.bcc && message.bcc.length) {
    rows.push(
      `<div class="postal-email-header-key">Bcc</div><div class="postal-email-header-value">${formatHtmlAddresses(message.bcc)}</div>`
    );
  }
  let template = `<div class="postal-email-header">${rows.length ? '<div class="postal-email-header-row">' : ""}${rows.join(
    '</div>\n<div class="postal-email-header-row">'
  )}${rows.length ? "</div>" : ""}</div>`;
  return template;
}

// node_modules/postal-mime/src/address-parser.js
function _handleAddress(tokens, depth) {
  let isGroup = false;
  let state = "text";
  let address;
  let addresses = [];
  let data = {
    address: [],
    comment: [],
    group: [],
    text: [],
    textWasQuoted: []
    // Track which text tokens came from inside quotes
  };
  let i;
  let len;
  let insideQuotes = false;
  for (i = 0, len = tokens.length; i < len; i++) {
    let token = tokens[i];
    let prevToken = i ? tokens[i - 1] : null;
    if (token.type === "operator") {
      switch (token.value) {
        case "<":
          state = "address";
          insideQuotes = false;
          break;
        case "(":
          state = "comment";
          insideQuotes = false;
          break;
        case ":":
          state = "group";
          isGroup = true;
          insideQuotes = false;
          break;
        case '"':
          insideQuotes = !insideQuotes;
          state = "text";
          break;
        default:
          state = "text";
          insideQuotes = false;
          break;
      }
    } else if (token.value) {
      if (state === "address") {
        token.value = token.value.replace(/^[^<]*<\s*/, "");
      }
      if (prevToken && prevToken.noBreak && data[state].length) {
        data[state][data[state].length - 1] += token.value;
        if (state === "text" && insideQuotes) {
          data.textWasQuoted[data.textWasQuoted.length - 1] = true;
        }
      } else {
        data[state].push(token.value);
        if (state === "text") {
          data.textWasQuoted.push(insideQuotes);
        }
      }
    }
  }
  if (!data.text.length && data.comment.length) {
    data.text = data.comment;
    data.comment = [];
  }
  if (isGroup) {
    data.text = data.text.join(" ");
    let groupMembers = [];
    if (data.group.length) {
      let parsedGroup = addressParser(data.group.join(","), { _depth: depth + 1 });
      parsedGroup.forEach((member) => {
        if (member.group) {
          groupMembers = groupMembers.concat(member.group);
        } else {
          groupMembers.push(member);
        }
      });
    }
    addresses.push({
      name: decodeWords(data.text || address && address.name),
      group: groupMembers
    });
  } else {
    if (!data.address.length && data.text.length) {
      for (i = data.text.length - 1; i >= 0; i--) {
        if (!data.textWasQuoted[i] && data.text[i].match(/^[^@\s]+@[^@\s]+$/)) {
          data.address = data.text.splice(i, 1);
          data.textWasQuoted.splice(i, 1);
          break;
        }
      }
      let _regexHandler = function(address2) {
        if (!data.address.length) {
          data.address = [address2.trim()];
          return " ";
        } else {
          return address2;
        }
      };
      if (!data.address.length) {
        for (i = data.text.length - 1; i >= 0; i--) {
          if (!data.textWasQuoted[i]) {
            data.text[i] = data.text[i].replace(/\s*\b[^@\s]+@[^\s]+\b\s*/, _regexHandler).trim();
            if (data.address.length) {
              break;
            }
          }
        }
      }
    }
    if (!data.text.length && data.comment.length) {
      data.text = data.comment;
      data.comment = [];
    }
    if (data.address.length > 1) {
      data.text = data.text.concat(data.address.splice(1));
    }
    data.text = data.text.join(" ");
    data.address = data.address.join(" ");
    if (!data.address && /^=\?[^=]+?=$/.test(data.text.trim())) {
      const decodedText = decodeWords(data.text);
      if (/<[^<>]+@[^<>]+>/.test(decodedText)) {
        const parsedSubAddresses = addressParser(decodedText);
        if (parsedSubAddresses && parsedSubAddresses.length) {
          return parsedSubAddresses;
        }
      }
      return [{ address: "", name: decodedText }];
    }
    address = {
      address: data.address || data.text || "",
      name: decodeWords(data.text || data.address || "")
    };
    if (address.address === address.name) {
      if ((address.address || "").match(/@/)) {
        address.name = "";
      } else {
        address.address = "";
      }
    }
    addresses.push(address);
  }
  return addresses;
}
var Tokenizer = class {
  constructor(str) {
    this.str = (str || "").toString();
    this.operatorCurrent = "";
    this.operatorExpecting = "";
    this.node = null;
    this.escaped = false;
    this.list = [];
    this.operators = {
      '"': '"',
      "(": ")",
      "<": ">",
      ",": "",
      ":": ";",
      // Semicolons are not a legal delimiter per the RFC2822 grammar other
      // than for terminating a group, but they are also not valid for any
      // other use in this context.  Given that some mail clients have
      // historically allowed the semicolon as a delimiter equivalent to the
      // comma in their UI, it makes sense to treat them the same as a comma
      // when used outside of a group.
      ";": ""
    };
  }
  /**
   * Tokenizes the original input string
   *
   * @return {Array} An array of operator|text tokens
   */
  tokenize() {
    let list = [];
    for (let i = 0, len = this.str.length; i < len; i++) {
      let chr = this.str.charAt(i);
      let nextChr = i < len - 1 ? this.str.charAt(i + 1) : null;
      this.checkChar(chr, nextChr);
    }
    this.list.forEach((node) => {
      node.value = (node.value || "").toString().trim();
      if (node.value) {
        list.push(node);
      }
    });
    return list;
  }
  /**
   * Checks if a character is an operator or text and acts accordingly
   *
   * @param {String} chr Character from the address field
   */
  checkChar(chr, nextChr) {
    if (this.escaped) {
    } else if (chr === this.operatorExpecting) {
      this.node = {
        type: "operator",
        value: chr
      };
      if (nextChr && ![" ", "	", "\r", "\n", ",", ";"].includes(nextChr)) {
        this.node.noBreak = true;
      }
      this.list.push(this.node);
      this.node = null;
      this.operatorExpecting = "";
      this.escaped = false;
      return;
    } else if (!this.operatorExpecting && chr in this.operators) {
      this.node = {
        type: "operator",
        value: chr
      };
      this.list.push(this.node);
      this.node = null;
      this.operatorExpecting = this.operators[chr];
      this.escaped = false;
      return;
    } else if (this.operatorExpecting === '"' && chr === "\\") {
      this.escaped = true;
      return;
    }
    if (!this.node) {
      this.node = {
        type: "text",
        value: ""
      };
      this.list.push(this.node);
    }
    if (chr === "\n") {
      chr = " ";
    }
    if (chr.charCodeAt(0) >= 33 || [" ", "	"].includes(chr)) {
      this.node.value += chr;
    }
    this.escaped = false;
  }
};
var MAX_NESTED_GROUP_DEPTH = 50;
function addressParser(str, options) {
  options = options || {};
  let depth = options._depth || 0;
  if (depth > MAX_NESTED_GROUP_DEPTH) {
    return [];
  }
  let tokenizer = new Tokenizer(str);
  let tokens = tokenizer.tokenize();
  let addresses = [];
  let address = [];
  let parsedAddresses = [];
  tokens.forEach((token) => {
    if (token.type === "operator" && (token.value === "," || token.value === ";")) {
      if (address.length) {
        addresses.push(address);
      }
      address = [];
    } else {
      address.push(token);
    }
  });
  if (address.length) {
    addresses.push(address);
  }
  addresses.forEach((address2) => {
    address2 = _handleAddress(address2, depth);
    if (address2.length) {
      parsedAddresses = parsedAddresses.concat(address2);
    }
  });
  if (options.flatten) {
    let addresses2 = [];
    let walkAddressList = (list) => {
      list.forEach((address2) => {
        if (address2.group) {
          return walkAddressList(address2.group);
        } else {
          addresses2.push(address2);
        }
      });
    };
    walkAddressList(parsedAddresses);
    return addresses2;
  }
  return parsedAddresses;
}
var address_parser_default = addressParser;

// node_modules/postal-mime/src/base64-encoder.js
function base64ArrayBuffer(arrayBuffer) {
  var base64 = "";
  var encodings = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var bytes = new Uint8Array(arrayBuffer);
  var byteLength = bytes.byteLength;
  var byteRemainder = byteLength % 3;
  var mainLength = byteLength - byteRemainder;
  var a, b, c, d;
  var chunk;
  for (var i = 0; i < mainLength; i = i + 3) {
    chunk = bytes[i] << 16 | bytes[i + 1] << 8 | bytes[i + 2];
    a = (chunk & 16515072) >> 18;
    b = (chunk & 258048) >> 12;
    c = (chunk & 4032) >> 6;
    d = chunk & 63;
    base64 += encodings[a] + encodings[b] + encodings[c] + encodings[d];
  }
  if (byteRemainder == 1) {
    chunk = bytes[mainLength];
    a = (chunk & 252) >> 2;
    b = (chunk & 3) << 4;
    base64 += encodings[a] + encodings[b] + "==";
  } else if (byteRemainder == 2) {
    chunk = bytes[mainLength] << 8 | bytes[mainLength + 1];
    a = (chunk & 64512) >> 10;
    b = (chunk & 1008) >> 4;
    c = (chunk & 15) << 2;
    base64 += encodings[a] + encodings[b] + encodings[c] + "=";
  }
  return base64;
}

// node_modules/postal-mime/src/postal-mime.js
var MAX_NESTING_DEPTH = 256;
var MAX_HEADERS_SIZE = 2 * 1024 * 1024;
var MAX_RFC822_NESTING_DEPTH = 10;
function toCamelCase(key) {
  return key.replace(/-(.)/g, (o, c) => c.toUpperCase());
}
function parseLimitOption(value, defaultValue, name) {
  if (value === void 0 || value === null) {
    return defaultValue;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new TypeError(`${name} must be a non-negative integer`);
  }
  return value;
}
var PostalMime = class _PostalMime {
  // async so that an invalid option rejects the returned promise instead of throwing
  // synchronously, which would escape a `.catch()` chain
  static async parse(buf, options) {
    const parser = new _PostalMime(options);
    return parser.parse(buf);
  }
  // rfc822NestingDepth is internal state that nested parsers receive from their parent.
  // It is deliberately a separate argument rather than an option, so that forwarding a
  // caller supplied options object can not seed it and switch the recursion limit off.
  constructor(options, rfc822NestingDepth = 0) {
    this.options = options || {};
    this.mimeOptions = {
      maxNestingDepth: parseLimitOption(this.options.maxNestingDepth, MAX_NESTING_DEPTH, "maxNestingDepth"),
      maxHeadersSize: parseLimitOption(this.options.maxHeadersSize, MAX_HEADERS_SIZE, "maxHeadersSize")
    };
    this.maxRfc822NestingDepth = parseLimitOption(
      this.options.maxRfc822NestingDepth,
      MAX_RFC822_NESTING_DEPTH,
      "maxRfc822NestingDepth"
    );
    this.rfc822NestingDepth = rfc822NestingDepth;
    this.root = this.currentNode = new MimeNode({
      postalMime: this,
      ...this.mimeOptions
    });
    this.boundaries = [];
    this.textContent = {};
    this.attachments = [];
    this.attachmentEncoding = (this.options.attachmentEncoding || "").toString().replace(/[-_\s]/g, "").trim().toLowerCase() || "arraybuffer";
    this.started = false;
  }
  async finalize() {
    await this.root.finalize();
  }
  async processLine(line, isFinal) {
    let boundaries = this.boundaries;
    if (boundaries.length && line.length > 2 && line[0] === 45 && line[1] === 45) {
      for (let i = boundaries.length - 1; i >= 0; i--) {
        let boundary = boundaries[i];
        if (line.length < boundary.value.length + 2) {
          continue;
        }
        let boundaryMatches = true;
        for (let j = 0; j < boundary.value.length; j++) {
          if (line[j + 2] !== boundary.value[j]) {
            boundaryMatches = false;
            break;
          }
        }
        if (!boundaryMatches) {
          continue;
        }
        let boundaryEnd = boundary.value.length + 2;
        let isTerminator = false;
        if (line.length >= boundary.value.length + 4 && line[boundary.value.length + 2] === 45 && line[boundary.value.length + 3] === 45) {
          isTerminator = true;
          boundaryEnd = boundary.value.length + 4;
        }
        let hasValidTrailing = true;
        for (let j = boundaryEnd; j < line.length; j++) {
          if (line[j] !== 32 && line[j] !== 9) {
            hasValidTrailing = false;
            break;
          }
        }
        if (!hasValidTrailing) {
          continue;
        }
        if (isTerminator) {
          await boundary.node.finalize();
          this.currentNode = boundary.node.parentNode || this.root;
        } else {
          await boundary.node.finalizeChildNodes();
          this.currentNode = new MimeNode({
            postalMime: this,
            parentNode: boundary.node,
            parentMultipartType: boundary.node.contentType.multipart,
            ...this.mimeOptions
          });
        }
        if (isFinal) {
          return this.finalize();
        }
        return;
      }
    }
    this.currentNode.feed(line);
    if (isFinal) {
      return this.finalize();
    }
  }
  readLine() {
    let startPos = this.readPos;
    let endPos = this.readPos;
    while (this.readPos < this.av.length) {
      const c = this.av[this.readPos++];
      if (c !== 13 && c !== 10) {
        endPos = this.readPos;
      }
      if (c === 10) {
        return {
          bytes: new Uint8Array(this.buf, startPos, endPos - startPos),
          done: this.readPos >= this.av.length
        };
      }
    }
    return {
      bytes: new Uint8Array(this.buf, startPos, endPos - startPos),
      done: this.readPos >= this.av.length
    };
  }
  async processNodeTree() {
    let textContent = {};
    let textTypes = /* @__PURE__ */ new Set();
    let textMap = this.textMap = /* @__PURE__ */ new Map();
    let forceRfc822Attachments = this.forceRfc822Attachments();
    let walk = async (node, alternative, related) => {
      alternative = alternative || false;
      related = related || false;
      if (!node.contentType.multipart) {
        const inlineRfc822 = this.isInlineMessageRfc822(node) && !forceRfc822Attachments;
        const rfc822DepthExceeded = inlineRfc822 && this.rfc822NestingDepth >= this.maxRfc822NestingDepth;
        if (inlineRfc822 && !rfc822DepthExceeded) {
          const subParser = new _PostalMime(
            {
              // Only the limits are inherited. Options that decide how a part
              // is classified stay with the parser that was configured.
              ...this.mimeOptions,
              maxRfc822NestingDepth: this.maxRfc822NestingDepth,
              // attachments are encoded by the parent parser, keep raw buffers here
              attachmentEncoding: "arraybuffer"
            },
            this.rfc822NestingDepth + 1
          );
          node.subMessage = await subParser.parse(node.content);
          if (!textMap.has(node)) {
            textMap.set(node, {});
          }
          let textEntry = textMap.get(node);
          if (node.subMessage.text || !node.subMessage.html) {
            textEntry.plain = textEntry.plain || [];
            textEntry.plain.push({ type: "subMessage", value: node.subMessage });
            textTypes.add("plain");
          }
          if (node.subMessage.html) {
            textEntry.html = textEntry.html || [];
            textEntry.html.push({ type: "subMessage", value: node.subMessage });
            textTypes.add("html");
          }
          if (subParser.textMap) {
            subParser.textMap.forEach((subTextEntry, subTextNode) => {
              textMap.set(subTextNode, subTextEntry);
            });
          }
          for (let attachment of node.subMessage.attachments || []) {
            this.attachments.push(attachment);
          }
        } else if (this.isInlineTextNode(node)) {
          let textType = node.contentType.parsed.value.substr(node.contentType.parsed.value.indexOf("/") + 1);
          let selectorNode = alternative || node;
          if (!textMap.has(selectorNode)) {
            textMap.set(selectorNode, {});
          }
          let textEntry = textMap.get(selectorNode);
          textEntry[textType] = textEntry[textType] || [];
          textEntry[textType].push({ type: "text", value: node.getTextContent() });
          textTypes.add(textType);
        } else if (node.content) {
          const filename = node.contentDisposition?.parsed?.params?.filename || node.contentType.parsed.params.name || null;
          const attachment = {
            filename: filename ? decodeWords(filename) : null,
            mimeType: node.contentType.parsed.value,
            disposition: node.contentDisposition?.parsed?.value || null
          };
          if (related && node.contentId && !rfc822DepthExceeded) {
            attachment.related = true;
          }
          if (rfc822DepthExceeded) {
            attachment.rfc822DepthExceeded = true;
          }
          if (node.contentDescription) {
            attachment.description = node.contentDescription;
          }
          if (node.contentId) {
            attachment.contentId = node.contentId;
          }
          switch (node.contentType.parsed.value) {
            // Special handling for calendar events
            case "text/calendar":
            case "application/ics": {
              if (node.contentType.parsed.params.method) {
                attachment.method = node.contentType.parsed.params.method.toString().toUpperCase().trim();
              }
              const decodedText = node.getTextContent().replace(/\r?\n/g, "\n").replace(/\n*$/, "\n");
              attachment.content = textEncoder.encode(decodedText);
              break;
            }
            // Regular attachments
            default:
              attachment.content = node.content;
          }
          this.attachments.push(attachment);
        }
      } else if (node.contentType.multipart === "alternative") {
        alternative = node;
      } else if (node.contentType.multipart === "related") {
        related = node;
      }
      for (let childNode of node.childNodes) {
        await walk(childNode, alternative, related);
      }
    };
    await walk(this.root, false, false);
    textMap.forEach((mapEntry) => {
      textTypes.forEach((textType) => {
        if (!textContent[textType]) {
          textContent[textType] = [];
        }
        if (mapEntry[textType]) {
          mapEntry[textType].forEach((textEntry) => {
            switch (textEntry.type) {
              case "text":
                textContent[textType].push(textEntry.value);
                break;
              case "subMessage":
                {
                  switch (textType) {
                    case "html":
                      textContent[textType].push(formatHtmlHeader(textEntry.value));
                      break;
                    case "plain":
                      textContent[textType].push(formatTextHeader(textEntry.value));
                      break;
                  }
                }
                break;
            }
          });
        } else {
          let alternativeType;
          switch (textType) {
            case "html":
              alternativeType = "plain";
              break;
            case "plain":
              alternativeType = "html";
              break;
          }
          (mapEntry[alternativeType] || []).forEach((textEntry) => {
            switch (textEntry.type) {
              case "text":
                switch (textType) {
                  case "html":
                    textContent[textType].push(textToHtml(textEntry.value));
                    break;
                  case "plain":
                    textContent[textType].push(htmlToText(textEntry.value));
                    break;
                }
                break;
              case "subMessage":
                {
                  switch (textType) {
                    case "html":
                      textContent[textType].push(formatHtmlHeader(textEntry.value));
                      break;
                    case "plain":
                      textContent[textType].push(formatTextHeader(textEntry.value));
                      break;
                  }
                }
                break;
            }
          });
        }
      });
    });
    Object.keys(textContent).forEach((textType) => {
      textContent[textType] = textContent[textType].join("\n");
    });
    this.textContent = textContent;
  }
  isInlineTextNode(node) {
    if (node.contentDisposition?.parsed?.value === "attachment") {
      return false;
    }
    switch (node.contentType.parsed?.value) {
      case "text/html":
      case "text/plain":
        return true;
      case "text/calendar":
      case "text/csv":
      default:
        return false;
    }
  }
  isInlineMessageRfc822(node) {
    if (node.contentType.parsed?.value !== "message/rfc822") {
      return false;
    }
    let disposition = node.contentDisposition?.parsed?.value || (this.options.rfc822Attachments ? "attachment" : "inline");
    return disposition === "inline";
  }
  // Check if this is a specially crafted report email where message/rfc822 content should not be inlined
  forceRfc822Attachments() {
    if (this.options.forceRfc822Attachments) {
      return true;
    }
    let forceRfc822Attachments = false;
    let walk = (node) => {
      if (!node.contentType.multipart) {
        if (node.contentType.parsed && ["message/delivery-status", "message/feedback-report"].includes(node.contentType.parsed.value)) {
          forceRfc822Attachments = true;
        }
      }
      for (let childNode of node.childNodes) {
        walk(childNode);
      }
    };
    walk(this.root);
    return forceRfc822Attachments;
  }
  async resolveStream(stream) {
    let chunkLen = 0;
    let chunks = [];
    const reader = stream.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      chunks.push(value);
      chunkLen += value.length;
    }
    const result = new Uint8Array(chunkLen);
    let chunkPointer = 0;
    for (let chunk of chunks) {
      result.set(chunk, chunkPointer);
      chunkPointer += chunk.length;
    }
    return result;
  }
  async parse(buf) {
    if (this.started) {
      throw new Error("Can not reuse parser, create a new PostalMime object");
    }
    this.started = true;
    if (buf && typeof buf.getReader === "function") {
      buf = await this.resolveStream(buf);
    }
    buf = buf || new ArrayBuffer(0);
    if (typeof buf === "string") {
      buf = textEncoder.encode(buf);
    }
    if (buf instanceof Blob || Object.prototype.toString.call(buf) === "[object Blob]") {
      buf = await blobToArrayBuffer(buf);
    }
    if (buf.buffer instanceof ArrayBuffer) {
      buf = new Uint8Array(buf).buffer;
    }
    this.buf = buf;
    this.av = new Uint8Array(buf);
    this.readPos = 0;
    while (this.readPos < this.av.length) {
      const line = this.readLine();
      await this.processLine(line.bytes, line.done);
    }
    await this.processNodeTree();
    const message = {
      headers: this.root.headers.map((entry) => ({ key: entry.key, originalKey: entry.originalKey, value: entry.value })).reverse()
    };
    for (const key of ["from", "sender"]) {
      const addressHeader = this.root.headers.find((line) => line.key === key);
      if (addressHeader && addressHeader.value) {
        const addresses = address_parser_default(addressHeader.value);
        if (addresses && addresses.length) {
          message[key] = addresses[0];
        }
      }
    }
    for (const key of ["delivered-to", "return-path"]) {
      const addressHeader = this.root.headers.find((line) => line.key === key);
      if (addressHeader && addressHeader.value) {
        const addresses = address_parser_default(addressHeader.value);
        if (addresses && addresses.length && addresses[0].address) {
          const camelKey = toCamelCase(key);
          message[camelKey] = addresses[0].address;
        }
      }
    }
    for (const key of ["to", "cc", "bcc", "reply-to"]) {
      const addressHeaders = this.root.headers.filter((line) => line.key === key);
      let addresses = [];
      addressHeaders.filter((entry) => entry && entry.value).map((entry) => address_parser_default(entry.value)).forEach((parsed) => addresses = addresses.concat(parsed || []));
      if (addresses && addresses.length) {
        const camelKey = toCamelCase(key);
        message[camelKey] = addresses;
      }
    }
    for (const key of ["subject", "message-id", "in-reply-to", "references"]) {
      const header = this.root.headers.find((line) => line.key === key);
      if (header && header.value) {
        const camelKey = toCamelCase(key);
        message[camelKey] = decodeWords(header.value);
      }
    }
    let dateHeader = this.root.headers.find((line) => line.key === "date");
    if (dateHeader) {
      let date = new Date(dateHeader.value);
      if (date.toString() === "Invalid Date") {
        date = dateHeader.value;
      } else {
        date = date.toISOString();
      }
      message.date = date;
    }
    if (this.textContent?.html) {
      message.html = this.textContent.html;
    }
    if (this.textContent?.plain) {
      message.text = this.textContent.plain;
    }
    message.attachments = this.attachments;
    message.headerLines = (this.root.rawHeaderLines || []).slice().reverse();
    switch (this.attachmentEncoding) {
      case "arraybuffer":
        break;
      case "base64":
        for (let attachment of message.attachments || []) {
          if (attachment?.content) {
            attachment.content = base64ArrayBuffer(attachment.content);
            attachment.encoding = "base64";
          }
        }
        break;
      case "utf8":
        let attachmentDecoder = new TextDecoder("utf8");
        for (let attachment of message.attachments || []) {
          if (attachment?.content) {
            attachment.content = attachmentDecoder.decode(attachment.content);
            attachment.encoding = "utf8";
          }
        }
        break;
      default:
        throw new Error("Unknown attachment encoding");
    }
    return message;
  }
};

// src/ui.js
var APP_HTML = `<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hartwell Mail</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
  :root{
    --bg:#0a0e14; --panel:#0f141c; --panel2:#131a24; --line:#1e2733; --line2:#2a3646;
    --txt:#dbe4ee; --txt2:#9aa9bb; --dim:#6c7c8f; --acc:#F15A24; --acc2:#ff7a45;
    --ok:#2fd08a; --err:#ff5c74; --warn:#f5c451; --r:8px;
  }
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%}
  body{background:var(--bg);color:var(--txt);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}
  button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
  input,textarea,select{font:inherit;color:inherit;background:#0b1017;border:1px solid var(--line);border-radius:6px;padding:9px 11px;outline:none;width:100%}
  input:focus,textarea:focus,select:focus{border-color:var(--acc);box-shadow:0 0 0 3px rgba(241,90,36,.12)}
  ::placeholder{color:#5d6b7c}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}

  /* ---------- shell ---------- */
  #app{display:none;height:100vh;height:100dvh;grid-template-rows:56px 1fr}
  #app.on{display:grid}
  header{display:flex;align-items:center;gap:14px;padding:0 14px;background:var(--panel);border-bottom:1px solid var(--line);z-index:20}
  .brand{display:flex;align-items:center;gap:9px;font-weight:800;letter-spacing:.06em;font-size:13px;white-space:nowrap}
  .brand .dot{width:9px;height:9px;border-radius:3px;background:var(--acc);box-shadow:0 0 12px rgba(241,90,36,.7)}
  .brand span{color:var(--dim);font-weight:600;letter-spacing:.14em;font-size:10px}
  .search{position:relative;flex:1;max-width:420px}
  .search input{height:36px;padding-left:34px;background:#0b1017}
  .search svg{position:absolute;left:11px;top:10px;opacity:.5}
  .hspacer{flex:1}
  .btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 14px;border-radius:7px;border:1px solid var(--line2);background:var(--panel2);font-weight:600;font-size:13px;transition:.15s;white-space:nowrap}
  .btn:hover{border-color:#3b4a5d;background:#18202c}
  .btn.primary{background:var(--acc);border-color:var(--acc);color:#fff}
  .btn.primary:hover{background:var(--acc2);border-color:var(--acc2)}
  .btn.ghost{border-color:transparent;background:transparent;color:var(--txt2)}
  .btn.ghost:hover{background:#161e29;color:var(--txt)}
  .btn.icon{width:36px;padding:0;justify-content:center}
  .btn:disabled{opacity:.5;cursor:not-allowed}

  /* ---------- panes ---------- */
  main{display:grid;grid-template-columns:220px 380px 1fr;min-height:0}
  .folders{background:var(--panel);border-right:1px solid var(--line);padding:12px 10px;display:flex;flex-direction:column;gap:2px;overflow-y:auto}
  .fitem{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:7px;color:var(--txt2);font-weight:600;font-size:13.5px;width:100%;text-align:left;transition:.12s}
  .fitem:hover{background:#151d27;color:var(--txt)}
  .fitem.on{background:#1a2330;color:#fff}
  .fitem.on .fico{color:var(--acc)}
  .fico{width:18px;display:flex;justify-content:center;opacity:.85}
  .fcount{margin-left:auto;font-size:11px;font-weight:700;color:var(--dim);background:#0b1017;border:1px solid var(--line);border-radius:20px;padding:1px 7px;min-width:22px;text-align:center}
  .flabel{margin:16px 0 6px 11px;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#55637a;font-weight:700}
  .fnote{margin-top:auto;padding:12px 11px;font-size:11px;line-height:1.5;color:#55637a;border-top:1px solid var(--line)}
  .fnote b{color:var(--txt2);font-weight:600}

  .list{background:var(--panel2);border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
  .listhead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);font-weight:700}
  .listbody{overflow-y:auto;flex:1;min-height:0}
  .row{display:block;width:100%;text-align:left;padding:12px 14px;border-bottom:1px solid #161e29;transition:.12s;position:relative}
  .row:hover{background:#18212c}
  .row.on{background:#1d2735;box-shadow:inset 2px 0 0 var(--acc)}
  .row.unread .rsub,.row.unread .rfrom{color:#fff;font-weight:700}
  .r1{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
  .rfrom{font-size:13px;font-weight:600;color:var(--txt);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rdate{font-size:11px;color:var(--dim);white-space:nowrap;flex-shrink:0}
  .rsub{font-size:12.5px;color:var(--txt2);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rsnip{font-size:11.5px;color:#5d6b7c;margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rtags{display:flex;gap:6px;margin-top:6px;align-items:center}
  .tag{font-size:10px;font-weight:700;letter-spacing:.04em;padding:2px 6px;border-radius:4px;background:#0b1017;border:1px solid var(--line2);color:var(--txt2);display:inline-flex;align-items:center;gap:4px}
  .tag.acc{color:var(--acc);border-color:rgba(241,90,36,.35);background:rgba(241,90,36,.08)}
  .tag.cat-priority{color:#ffd479;border-color:rgba(255,212,121,.35);background:rgba(255,212,121,.09)}
  .tag.cat-sales{color:#69b7ff;border-color:rgba(105,183,255,.32);background:rgba(105,183,255,.08)}
  .tag.cat-hosting{color:#c7a6ff;border-color:rgba(199,166,255,.32);background:rgba(199,166,255,.08)}
  .tag.cat-spam{color:var(--err);border-color:rgba(255,92,116,.35);background:rgba(255,92,116,.08)}
  .tag.cat-normal{color:var(--dim)}
  .catbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 14px}
  .catbar .btn{height:30px;padding:0 10px;font-size:12px}
  .empty{padding:40px 20px;text-align:center;color:var(--dim);font-size:13px}
  .empty .big{font-size:34px;opacity:.35;margin-bottom:10px}

  /* ---------- delivery status ---------- */
  .st{display:inline-flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;letter-spacing:.03em;padding:2px 8px;border-radius:20px;border:1px solid var(--line2);background:#0b1017;color:var(--txt2);white-space:nowrap}
  .st .dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:0 0 auto}
  .st.ok{color:var(--ok);border-color:rgba(47,208,138,.32);background:rgba(47,208,138,.08)}
  .st.info{color:#69b7ff;border-color:rgba(105,183,255,.3);background:rgba(105,183,255,.08)}
  .st.warn{color:var(--warn);border-color:rgba(245,196,81,.3);background:rgba(245,196,81,.08)}
  .st.err{color:var(--err);border-color:rgba(255,92,116,.3);background:rgba(255,92,116,.08)}
  .st.mute{color:var(--dim)}
  .deliv{margin:0 0 18px;border:1px solid var(--line);border-radius:10px;background:linear-gradient(180deg,#111923,#0d131b);overflow:hidden}
  .deliv .dh{display:flex;align-items:center;gap:8px;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--line);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);font-weight:700}
  .deliv .db{padding:13px 14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px 18px}
  .deliv .kv{min-width:0}
  .deliv .k{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);font-weight:700;margin-bottom:3px}
  .deliv .v{font-size:13px;color:var(--txt);overflow-wrap:anywhere}
  .deliv .tl{list-style:none;margin:0;padding:0 14px 12px;display:flex;flex-direction:column;gap:6px}
  .deliv .tl li{display:flex;gap:8px;font-size:12px;color:var(--txt2);align-items:baseline;flex-wrap:wrap}
  .deliv .tl time{color:var(--dim);font-size:11px;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
  .deliv .note{font-size:11.5px;color:var(--dim);padding:0 14px 13px;line-height:1.5}

  .detail{display:flex;flex-direction:column;min-height:0;background:var(--bg)}
  .dbar{display:flex;align-items:center;gap:8px;padding:10px 16px;border-bottom:1px solid var(--line);background:var(--panel)}
  .dbody{flex:1;overflow-y:auto;min-height:0}
  .dwrap{max-width:860px;margin:0 auto;padding:24px 26px 60px}
  .dsub{font-size:21px;font-weight:700;line-height:1.3;margin-bottom:14px;word-break:break-word}
  .dmeta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12.5px;color:var(--txt2);padding-bottom:16px;border-bottom:1px solid var(--line);margin-bottom:18px}
  .dmeta b{color:var(--txt);font-weight:600}
  .dmeta .who{display:flex;align-items:center;gap:8px}
  .avatar{width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#243040,#16202c);border:1px solid var(--line2);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:var(--acc)}
  .frame{width:100%;border:0;background:#fff;border-radius:8px;min-height:220px}
  .plain{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.65;color:#cfd9e6}
  .atts{margin-top:26px;padding-top:18px;border-top:1px solid var(--line)}
  .atts h4{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim);margin-bottom:10px;font-weight:700}
  .att{display:inline-flex;align-items:center;gap:9px;padding:9px 12px;border:1px solid var(--line2);border-radius:8px;background:var(--panel2);margin:0 8px 8px 0;font-size:12.5px;transition:.12s;max-width:100%}
  .att:hover{border-color:var(--acc);background:#1a222e}
  .att .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px}
  .att .sz{color:var(--dim);font-size:11px}
  .placeholder{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#3f4d60;gap:12px;font-size:13px}

  /* ---------- login ---------- */
  #login{height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(ellipse at 50% 0%,#141c27 0%,#0a0e14 60%)}
  #login.off{display:none}
  .loginbox{width:100%;max-width:360px}
  .loginbox .logo{display:flex;align-items:center;gap:10px;justify-content:center;margin-bottom:6px;font-weight:800;letter-spacing:.08em;font-size:15px}
  .loginbox .logo .dot{width:10px;height:10px;border-radius:3px;background:var(--acc);box-shadow:0 0 14px rgba(241,90,36,.8)}
  .loginbox .sub{text-align:center;color:var(--dim);font-size:12px;margin-bottom:26px}
  .loginbox .card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:22px}
  .loginbox button{width:100%;margin-top:14px;height:40px;justify-content:center}
  .errline{color:var(--err);font-size:12px;margin-top:10px;min-height:16px}

  /* ---------- composer ---------- */
  .modal{position:fixed;inset:0;background:rgba(4,7,11,.72);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center;padding:18px;z-index:60}
  .modal.on{display:flex}
  .sheet{background:var(--panel);border:1px solid var(--line2);border-radius:12px;width:100%;max-width:680px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 30px 80px rgba(0,0,0,.6)}
  .shead{display:flex;align-items:center;justify-content:between;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line)}
  .shead h3{font-size:14px;font-weight:700;letter-spacing:.02em;flex:1}
  .sbody{padding:16px 18px;overflow-y:auto;display:flex;flex-direction:column;gap:12px}
  .srow{display:grid;grid-template-columns:74px 1fr;align-items:center;gap:10px}
  .srow label{font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);font-weight:700}
  .sbody textarea{min-height:190px;resize:vertical;line-height:1.6}
  .drop{border:1.5px dashed var(--line2);border-radius:8px;padding:14px;text-align:center;color:var(--dim);font-size:12.5px;transition:.15s;cursor:pointer}
  .drop:hover,.drop.hot{border-color:var(--acc);color:var(--txt2);background:rgba(241,90,36,.05)}
  .files{display:flex;flex-direction:column;gap:6px;margin-top:2px}
  .file{display:flex;align-items:center;gap:9px;font-size:12.5px;background:#0b1017;border:1px solid var(--line);border-radius:6px;padding:7px 10px}
  .file .fn{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .file .fs{color:var(--dim);font-size:11px}
  .file .x{color:var(--dim);font-size:15px;line-height:1}
  .file .x:hover{color:var(--err)}
  .sfoot{display:flex;align-items:center;gap:10px;padding:13px 18px;border-top:1px solid var(--line)}
  .sstatus{font-size:12px;color:var(--dim);flex:1}
  .sstatus.ok{color:var(--ok)}.sstatus.err{color:var(--err)}

  .toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%) translateY(80px);background:#16202c;border:1px solid var(--line2);border-left:3px solid var(--acc);color:var(--txt);padding:11px 18px;border-radius:8px;font-size:13px;box-shadow:0 14px 40px rgba(0,0,0,.5);transition:.25s;z-index:80;opacity:0}
  .toast.on{transform:translateX(-50%) translateY(0);opacity:1}
  .toast.err{border-left-color:var(--err)}
  .toast.ok{border-left-color:var(--ok)}
  .spin{width:14px;height:14px;border:2px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite;display:inline-block}
  @keyframes sp{to{transform:rotate(360deg)}}
  .skeleton{background:linear-gradient(90deg,#141c26 0%,#1a2431 50%,#141c26 100%);background-size:200% 100%;animation:sk 1.3s infinite;border-radius:5px}
  @keyframes sk{0%{background-position:200% 0}100%{background-position:-200% 0}}
  ::-webkit-scrollbar{width:10px;height:10px}
  ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-thumb{background:#232e3c;border-radius:6px;border:2px solid var(--bg)}
  ::-webkit-scrollbar-thumb:hover{background:#31404f}
  @media(max-width:1080px){main{grid-template-columns:180px 1fr}.detail{display:none}body.reading .list{display:none}body.reading .detail{display:flex}
    /* na wąskim ekranie lista i treść to jeden widok — bez tego nie ma powrotu */
    #back{display:inline-flex!important}}
  @media(max-width:760px){
    #app{grid-template-rows:auto 1fr}
    /* bez min-width:0 flex/grid rozpychają się do min-content i ucinają prawą stronę */
    #app,header,main,.list,.listbody,.detail,.dbody,.dwrap{min-width:0;max-width:100%}
    header>*,.search,.search input{min-width:0}
    .search{flex:1 1 100%}
    .rfrom,.rsub,.rsnip{min-width:0}
    /* iOS zoomy przy focusie, jeśli input ma mniej niż 16px */
    input,textarea,select{font-size:16px}
    .search input{font-size:16px}
    .rtags{flex-wrap:wrap}
    .dbody{-webkit-overflow-scrolling:touch}
    /* akcje zawijają się zamiast chować za prawą krawędzią — na telefonie nikt nie zgadnie, że można przewinąć */
    .dbar{flex-wrap:wrap;overflow:visible;scrollbar-width:none}
    .dbar::-webkit-scrollbar{display:none}
    .dbar .btn{font-size:12px;padding:0 9px}
    .listhead{position:sticky;top:0;background:var(--panel2);z-index:5}
    .row{padding:13px 12px}
    .frame{max-width:100%}
    /* załącznik: na telefonie nazwa dostaje całą szerokość, rozmiar się nie łamie */
    .att{display:flex;width:100%;margin:0 0 8px}
    .att .nm{max-width:none;min-width:0;flex:1 1 auto}
    .att .sz{flex:0 0 auto;white-space:nowrap}
    header{min-height:54px;padding:8px 10px;flex-wrap:wrap;gap:8px;padding-top:calc(8px + env(safe-area-inset-top))}
    .brand span{display:none}
    .search{order:3;flex-basis:100%;max-width:none}
    .search input{height:34px}
    .btn{padding:0 10px}
    #compose{width:34px;padding:0;justify-content:center}
    #compose .lbl{display:none}
    main{grid-template-columns:1fr;grid-template-rows:auto 1fr}
    .folders{display:flex;flex-direction:row;align-items:center;gap:6px;padding:8px 10px;border-right:0;border-bottom:1px solid var(--line);overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
    .folders::-webkit-scrollbar{display:none}
    .folders .flabel,.folders .fnote{display:none}
    .fitem{width:auto;flex:0 0 auto;padding:7px 12px;font-size:12.5px;border:1px solid transparent}
    .fitem.on{border-color:var(--line2)}
    .fcount{margin-left:6px}
    .list{border-right:0}
    .dbar{padding:8px 10px;gap:6px;overflow-x:auto}
    .dwrap{padding:18px 15px 46px}
    .dsub{font-size:18px}
    .dmeta{gap:6px 14px}
    .modal{padding:0}
    .sheet{max-width:100%;height:100%;max-height:100dvh;border-radius:0;border:0}
    .sbody textarea{min-height:38vh}
    .srow{grid-template-columns:58px 1fr}
    .sfoot{padding:12px 14px;padding-bottom:calc(12px + env(safe-area-inset-bottom))}
    .toast{bottom:calc(14px + env(safe-area-inset-bottom));max-width:92vw;text-align:center}
    .deliv .db{grid-template-columns:1fr 1fr}
    /* czytanie na telefonie: cały ekran dla treści, powrót strzałką w pasku */
    body.reading header,body.reading .folders{display:none}
    body.reading #app{grid-template-rows:1fr}
    body.reading .dbar{position:sticky;top:0}
  }

</style>
</head>
<body>

<div id="login">
  <div class="loginbox">
    <div class="logo"><span class="dot"></span>HARTWELL MAIL</div>
    <div class="sub">mail.hartwell-labs.pl</div>
    <div class="card">
      <form id="loginform">
        <label style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#6c7c8f;font-weight:700">Has\u0142o</label>
        <input type="password" id="pw" placeholder="\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" autocomplete="current-password" style="margin-top:6px" autofocus>
        <button class="btn primary" type="submit" id="lbtn">Zaloguj</button>
        <div class="errline" id="lerr"></div>
      </form>
    </div>
  </div>
</div>

<div id="app">
  <header>
    <div class="brand"><span class="dot"></span>HARTWELL<span>MAIL</span></div>
    <div class="search">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="q" placeholder="Szukaj w wiadomo\u015Bciach\u2026">
    </div>
    <div class="hspacer"></div>
    <button class="btn icon" id="refresh" title="Od\u015Bwie\u017C (r)">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>
    </button>
    <button class="btn primary" id="compose" title="Nowa wiadomo\u015B\u0107 (c)">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>
      <span class="lbl">Nowa wiadomo\u015B\u0107</span>
    </button>
    <button class="btn ghost icon" id="logout" title="Wyloguj">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>
    </button>
  </header>

  <main>
    <nav class="folders">
      <div class="flabel">Skrzynki</div>
      <button class="fitem" data-folder="all">
        <span class="fico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg></span>
        Wszystkie <span class="fcount" id="c-all">0</span>
      </button>
      <button class="fitem on" data-folder="inbox">
        <span class="fico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13l3.5 7v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5z"/></svg></span>
        Odebrane <span class="fcount" id="c-inbox">0</span>
      </button>
      <button class="fitem" data-folder="dmarc">
        <span class="fico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></svg></span>
        DMARC <span class="fcount" id="c-dmarc">0</span>
      </button>
      <button class="fitem" data-folder="sent">
        <span class="fico"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg></span>
        Wys\u0142ane <span class="fcount" id="c-sent">0</span>
      </button>
      <div class="flabel">Sortowanie</div>
      <button class="fitem citem" data-cat="priority">
        <span class="fico">\u2605</span> Priorytet <span class="fcount" id="c-priority">0</span>
      </button>
      <button class="fitem citem" data-cat="sales">
        <span class="fico">\u25C6</span> Sprzeda\u017C <span class="fcount" id="c-sales">0</span>
      </button>
      <button class="fitem citem" data-cat="hosting">
        <span class="fico">\u25A0</span> Hosting <span class="fcount" id="c-hosting">0</span>
      </button>
      <button class="fitem citem" data-cat="spam">
        <span class="fico">\u26A0</span> Spam <span class="fcount" id="c-spam">0</span>
      </button>
      <button class="fitem citem" data-cat="normal">
        <span class="fico">\u25CB</span> Normalne <span class="fcount" id="c-normal">0</span>
      </button>
      <button class="fitem citem" data-cat="">
        <span class="fico">\u2713</span> Wszystkie
      </button>
      <div class="fnote">
        <b>Adresy:</b><br>contact@ \xB7 business@<br>important@ \xB7 mod@<br><br>Za\u0142\u0105czniki i tre\u015B\u0107 s\u0105 przechowywane w Cloudflare KV.
      </div>
    </nav>

    <section class="list">
      <div class="listhead"><span id="listtitle">Odebrane</span><span id="listmeta" style="letter-spacing:0;text-transform:none;font-weight:600"></span><a id="dmarcall" class="btn ghost" href="/api/dmarc/all" style="display:none;margin-left:auto;font-size:11px;white-space:nowrap" title="Pobierz wszystkie raporty DMARC jako ZIP">DMARC ALL \u2193</a></div>
      <div class="listbody" id="rows"></div>
    </section>

    <section class="detail">
      <div class="dbar" id="dbar" style="display:none">
        <button class="btn ghost" id="back" style="display:none" title="Wr\xF3\u0107">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <button class="btn" id="reply">Odpowiedz</button>
        <button class="btn ghost" id="markpriority" title="Oznacz jako priorytet">Priorytet</button>
        <button class="btn ghost" id="markspam" title="Oznacz jako spam">Spam</button>
        <button class="btn ghost" id="marknormal" title="To nie spam">Nie spam</button>
        <button class="btn ghost" id="toggleimgs" title="Poka\u017C/ukryj zdalne obrazy">Obrazy: off</button>
        <div class="hspacer"></div>
        <a class="btn ghost" id="dlraw" title="Pobierz orygina\u0142" style="display:none">.eml</a>
        <button class="btn ghost" id="del" title="Usu\u0144">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>
      <div class="dbody" id="dbody">
        <div class="placeholder">
          <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 7l10 7 10-7"/></svg>
          <div>Wybierz wiadomo\u015B\u0107, aby j\u0105 przeczyta\u0107</div>
        </div>
      </div>
    </section>
  </main>
</div>

<div class="modal" id="modal">
  <div class="sheet">
    <div class="shead">
      <h3 id="mtitle">Nowa wiadomo\u015B\u0107</h3>
      <button class="btn ghost icon" id="mclose">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6L6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <div class="sbody">
      <div class="srow"><label>Od</label><select id="f-from">
        <option value="contact">contact@hartwell-labs.pl</option>
        <option value="business">business@hartwell-labs.pl</option>
        <option value="important">important@hartwell-labs.pl</option>
        <option value="mod">mod@hartwell-labs.pl</option>
        <option value="noreply">noreply@hartwell-labs.pl</option>
      </select></div>
      <div class="srow"><label>Do</label><input id="f-to" placeholder="adres@domena.pl" autocomplete="off"></div>
      <div class="srow"><label>DW</label><input id="f-cc" placeholder="opcjonalnie" autocomplete="off"></div>
      <div class="srow"><label>Temat</label><input id="f-subject" placeholder="Temat wiadomo\u015Bci"></div>
      <textarea id="f-body" placeholder="Tre\u015B\u0107\u2026"></textarea>
      <div class="drop" id="drop">Przeci\u0105gnij pliki tutaj lub kliknij, aby doda\u0107 za\u0142\u0105czniki</div>
      <input type="file" id="f-files" multiple style="display:none">
      <div class="files" id="filelist"></div>
    </div>
    <div class="sfoot">
      <div class="sstatus" id="sstatus"></div>
      <button class="btn ghost" id="mcancel">Anuluj</button>
      <button class="btn primary" id="msend">Wy\u015Blij</button>
    </div>
  </div>
</div>

<div class="toast" id="toast"></div>

<script>
(function(){
  "use strict";
  var state = { folder:'inbox', cat:'', q:'', items:[], current:null, showImgs:false, files:[], counts:{inbox:0,sent:0,dmarc:0,all:0}, loading:false, hasMore:false, matched:0, pending:null };
  var CATS = { priority:'Priorytet', sales:'Sprzeda\u017C', hosting:'Hosting', normal:'Normalne', spam:'Spam' };

  function $(s){ return document.querySelector(s); }
  function el(tag, cls, html){ var e=document.createElement(tag); if(cls)e.className=cls; if(html!=null)e.innerHTML=html; return e; }
  function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
  function bytes(n){ if(!n) return '0 B'; var u=['B','KB','MB','GB'], i=Math.floor(Math.log(n)/Math.log(1024)); return (n/Math.pow(1024,i)).toFixed(i?1:0)+' '+u[i]; }
  function when(iso){ var d=new Date(iso), now=new Date(); if(isNaN(d)) return ''; var same=d.toDateString()===now.toDateString();
    if(same) return d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
    if(d.getFullYear()===now.getFullYear()) return d.toLocaleDateString([], {day:'2-digit',month:'short'});
    return d.toLocaleDateString([], {day:'2-digit',month:'2-digit',year:'2-digit'}); }

  var toastT;
  function toast(msg, kind){
    var t=$('#toast'); t.textContent=msg; t.className='toast on'+(kind?' '+kind:'');
    clearTimeout(toastT); toastT=setTimeout(function(){ t.className='toast'; }, 3800);
  }

  /* ---------------- API ---------------- */
  function api(path, opts){
    opts = opts || {};
    opts.credentials = 'same-origin';
    if(opts.json){ opts.headers = Object.assign({'content-type':'application/json'}, opts.headers||{}); opts.body = JSON.stringify(opts.json); delete opts.json; }
    return fetch(path, opts).then(function(r){
      if(r.status===401){ showLogin(); throw new Error('unauthorized'); }
      var ct = r.headers.get('content-type')||'';
      if(ct.indexOf('application/json')<0) return r;
      return r.json().then(function(j){ if(j && j.ok===false) throw new Error(j.error||'b\u0142\u0105d'); return j; });
    });
  }

  /* ---------------- auth ---------------- */
  function showLogin(){ $('#app').className=''; $('#login').className=''; $('#pw').focus(); }
  function showApp(){ $('#login').className='off'; $('#app').className='on'; load(state.folder); loadCounts(); }

  function loadCounts(){
    api('/api/counts').then(function(d){
      var c=d.counts||{}, total=0;
      ['inbox','sent','dmarc'].forEach(function(f){
        var n=(c[f]&&(c[f].unread||c[f].total))||0;
        var e=$('#c-'+f); if(e) e.textContent=n;
        total+=(c[f]&&c[f].total)||0;
      });
      var a=$('#c-all'); if(a) a.textContent=total;
      var cats=d.categories||{};
      ['priority','sales','hosting','normal','spam'].forEach(function(k){
        var e=$('#c-'+k); if(e) e.textContent=(cats[k]&&cats[k].total)||0;
      });
    }).catch(function(){});
  }

  $('#loginform').onsubmit = function(ev){
    ev.preventDefault();
    var b=$('#lbtn'); b.disabled=true; b.innerHTML='<span class="spin"></span>'; $('#lerr').textContent='';
    api('/api/login', {method:'POST', json:{password:$('#pw').value}})
      .then(function(){ $('#pw').value=''; b.disabled=false; b.textContent='Zaloguj'; showApp(); })
      .catch(function(e){ b.disabled=false; b.textContent='Zaloguj'; $('#lerr').textContent = /unauthorized/.test(e.message)?'B\u0142\u0119dne has\u0142o':(e.message||'B\u0142\u0105d logowania'); });
  };

  $('#logout').onclick = function(){
    api('/api/logout', {method:'POST'}).catch(function(){}).then(function(){ location.reload(); });
  };

  /* ---------------- folders ---------------- */
  document.querySelectorAll('.fitem').forEach(function(b){
    b.onclick = function(){ if(b.dataset.cat!==undefined) setCategory(b.dataset.cat); else setFolder(b.dataset.folder); };
  });

  function resetDetail(){
    $('#dbar').style.display='none';
    $('#dbody').innerHTML = '<div class="placeholder"><div>Wybierz wiadomo\u015B\u0107, aby j\u0105 przeczyta\u0107</div></div>';
    document.body.classList.remove('reading');
  }

  function setFolder(f){
    if(state.folder===f && state.cat==='' && state.items.length) return;
    state.folder=f; state.cat=''; state.current=null;
    document.querySelectorAll('.fitem').forEach(function(b){ b.classList.toggle('on', b.dataset.folder===f && b.dataset.cat===undefined); });
    var titles={inbox:'Odebrane',sent:'Wys\u0142ane',dmarc:'DMARC',all:'Wszystkie wiadomo\u015Bci'};
    $('#listtitle').textContent = titles[f]||f;
    var dl=$('#dmarcall'); if(dl) dl.style.display = f==='dmarc' ? '' : 'none';
    resetDetail();
    load(f);
  }

  function setCategory(cat){
    state.folder='inbox'; state.cat=cat||''; state.current=null;
    document.querySelectorAll('.fitem').forEach(function(b){ b.classList.toggle('on', b.dataset.cat!==undefined && (b.dataset.cat||'')===state.cat); });
    $('#listtitle').textContent = state.cat ? ('Odebrane \xB7 '+CATS[state.cat]) : 'Odebrane';
    var dl=$('#dmarcall'); if(dl) dl.style.display='none';
    resetDetail();
    load('inbox');
  }

  /* ---------------- list ---------------- */
  function skeleton(){
    var r=$('#rows'); r.innerHTML='';
    for(var i=0;i<7;i++){
      var d=el('div','row');
      d.innerHTML='<div class="skeleton" style="height:11px;width:42%;margin-bottom:8px"></div><div class="skeleton" style="height:11px;width:78%;margin-bottom:6px"></div><div class="skeleton" style="height:9px;width:60%"></div>';
      r.appendChild(d);
    }
  }

  function load(folder, append){
    folder = folder || state.folder;
    // Zapytanie wpisane w trakcie wczytywania nie może zginąć — kolejkujemy ostatnie.
    if(state.loading){ state.pending={ folder:folder, append:!!append }; return; }
    state.loading=true;
    if(!append) skeleton();
    var offset = append ? (state.items.length||0) : 0;
    var url='/api/messages?folder='+encodeURIComponent(folder)+(state.q?'&q='+encodeURIComponent(state.q):'')+(state.cat?'&cat='+encodeURIComponent(state.cat):'')+'&limit=50&offset='+offset;
    api(url).then(function(d){
      var items = d.items||[];
      state.items = append ? state.items.concat(items) : items;
      state.folder = folder;
      state.hasMore = !!d.hasMore;
      state.matched = d.matched!=null ? d.matched : state.items.length;
      state.counts[folder] = d.total!=null?d.total:state.items.length;
      if(!state.cat){ var cEl=$('#c-'+folder); if(cEl) cEl.textContent = d.unread!=null && d.unread>0 ? d.unread : (d.total||state.items.length); }
      var meta = state.items.length + (state.matched>state.items.length ? ' / '+state.matched : '') + (state.q?' / szukanie':'') + (state.cat?' / '+CATS[state.cat]:'');
      $('#listmeta').textContent = meta;
      renderRows();
    }).catch(function(e){
      if(e.message!=='unauthorized') $('#rows').innerHTML='<div class="empty">Nie uda\u0142o si\u0119 wczyta\u0107: '+esc(e.message)+'</div>';
    }).then(function(){
      state.loading=false;
      var p=state.pending; state.pending=null;
      if(p) load(p.folder, p.append);
    });
  }

  var STATUS = {
    queued:{cls:'mute', label:'W kolejce'},
    sent:{cls:'info', label:'Wys\u0142ano'},
    delivered:{cls:'ok', label:'Dostarczono'},
    delayed:{cls:'warn', label:'Op\xF3\u017Anione'},
    bounced:{cls:'err', label:'Odbite'},
    failed:{cls:'err', label:'B\u0142\u0105d wysy\u0142ki'},
    complained:{cls:'err', label:'Skarga (spam)'}
  };
  var EVENTS = {
    sent:'Przyj\u0119te przez serwer', delivered:'Dostarczone do skrzynki',
    delivery_delayed:'Op\xF3\u017Anienie u odbiorcy', bounced:'Odbite',
    complained:'Zg\u0142oszone jako spam', failed:'B\u0142\u0105d wysy\u0142ki',
    opened:'Otwarte', clicked:'Klik w link'
  };

  function stBadge(status){
    var s = STATUS[status] || STATUS.queued;
    return '<span class="st '+s.cls+'"><span class="dot"></span>'+s.label+'</span>';
  }

  function fmtTime(iso){
    if(!iso) return '\u2014';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '\u2014' : d.toLocaleString();
  }

  function deliveryCard(dv){
    var rec = dv.recipients || [];
    var ev = (dv.events || []).slice(-9).reverse();
    var h = '<div class="deliv"><div class="dh"><span>Dostarczenie</span>'+stBadge(dv.status)+'</div><div class="db">';
    h += '<div class="kv"><div class="k">Skrzynka odbiorcy</div><div class="v"><b>'+esc(dv.providerLabel||'\u2014')+'</b>';
    if(dv.providerKey==='other') h += ' <span style="color:#6c7c8f;font-size:11px">(domena firmowa)</span>';
    h += '</div></div>';
    h += '<div class="kv"><div class="k">Adres</div><div class="v">'+esc(dv.toAddr||'\u2014')+'</div></div>';
    h += '<div class="kv"><div class="k">Otwarte</div><div class="v">'+(dv.opens?(dv.opens+'\xD7'+(dv.openClient?' \xB7 '+esc(dv.openClient):'')):'\u2014')+'</div></div>';
    h += '<div class="kv"><div class="k">Ostatnia aktywno\u015B\u0107</div><div class="v">'+esc(fmtTime(dv.lastOpen||dv.firstOpen))+'</div></div>';
    h += '</div>';
    if(rec.length>1){
      h += '<div class="dh" style="border-top:1px solid var(--line)">Odbiorcy ('+rec.length+')</div><div class="db">';
      h += rec.map(function(r){
        var rs = (STATUS[r.status]||STATUS.queued).label;
        return '<div class="kv"><div class="v"><b>'+esc(r.email)+'</b></div><div class="k" style="margin:3px 0 0;text-transform:none;letter-spacing:0">'+esc(r.providerLabel||'')+' \xB7 '+esc(rs)+'</div></div>';
      }).join('');
      h += '</div>';
    }
    if(ev.length){
      h += '<ul class="tl">'+ev.map(function(e){
        return '<li><time>'+esc(fmtTime(e.at))+'</time><span>'+esc(EVENTS[e.type]||e.type)+(e.detail?' \u2014 '+esc(e.detail):'')+'</span></li>';
      }).join('')+'</ul>';
    }
    h += '<div class="note">Status z webhook\xF3w Resend, otwarcia z piksela \u015Bledz\u0105cego. Cloudflare Email Routing nie raportuje dostarczenia. Folder Spam nie jest widoczny zdalnie \u2014 wida\u0107 tylko zg\u0142oszenia.</div>';
    h += '</div>';
    return h;
  }

  function renderRows(){
    var r=$('#rows');
    if(!state.items.length){
      var emptyText = state.folder==='sent'?'Brak wys\u0142anych wiadomo\u015Bci':state.folder==='dmarc'?'Brak raport\xF3w DMARC':state.folder==='all'?'Brak wiadomo\u015Bci':state.cat?('Brak wiadomo\u015Bci w kategorii '+CATS[state.cat]):'Brak odebranych wiadomo\u015Bci';
      r.innerHTML='<div class="empty"><div class="big">\u2709</div>'+(state.q?'Brak wynik\xF3w dla \u201E'+esc(state.q)+'\u201D':emptyText)+'</div>';
      return;
    }
    r.innerHTML='';
    state.items.forEach(function(m){
      var row=el('button','row'+(m.read?'':' unread')+(state.current&&state.current.id===m.id?' on':''));
      var person = state.folder==='sent' ? ('Do: '+(m.toLabel||m.to)) : (m.fromLabel||m.from);
      var tags='';
      if(state.folder==='sent' && m.delivery){
        tags += stBadge(m.delivery.status);
        if(m.delivery.providerLabel) tags += '<span class="tag">'+esc(m.delivery.providerLabel)+'</span>';
        if(m.delivery.opens) tags += '<span class="tag">\u{1F441} '+m.delivery.opens+'</span>';
      }
      if(m.folder==='inbox' && m.category && m.category!=='normal'){
        tags+='<span class="tag cat-'+esc(m.category)+'">'+esc(CATS[m.category]||m.category)+'</span>';
      }
      if(m.attachmentCount) tags+='<span class="tag acc">\u{1F4CE} '+m.attachmentCount+'</span>';
      if(m.html) tags+='<span class="tag">HTML</span>';
      row.innerHTML='<div class="r1"><div class="rfrom">'+esc(person)+'</div><div class="rdate">'+esc(when(m.date))+'</div></div>'+
        '<div class="rsub">'+esc(m.subject||'(bez tematu)')+'</div>'+
        '<div class="rsnip">'+esc(m.preview||'')+'</div>'+
        (tags?'<div class="rtags">'+tags+'</div>':'');
      row.onclick = function(){ openMessage(m); };
      r.appendChild(row);
    });
    if(state.hasMore){
      var more=el('button','btn','Wczytaj wi\u0119cej');
      more.style.cssText='display:flex;margin:16px auto;padding:0 18px';
      more.onclick=function(){ more.disabled=true; more.textContent='Wczytywanie\u2026'; load(state.folder,true); };
      r.appendChild(more);
    }
  }

  /* ---------------- detail ---------------- */
  function avatar(name){
    var s=(name||'?').replace(/[<>"]/g,'').trim().charAt(0).toUpperCase();
    return '<div class="avatar">'+esc(s||'?')+'</div>';
  }

  function frameDoc(html, imgs){
    var csp = "default-src 'none'; img-src "+(imgs?"* data: blob:":"data:")+"; style-src 'unsafe-inline' *; font-src data: *; media-src *;";
    return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'">'+
      '<base target="_blank"><style>html,body{margin:0;padding:0;background:#fff;color:#1a202c;font:14px/1.6 -apple-system,Segoe UI,Roboto,Arial,sans-serif;word-break:break-word}'+
      'img{max-width:100%!important;height:auto!important}table{max-width:100%!important}a{color:#c2410c}body{padding:18px}</style></head><body>'+
      (html||'')+'</body></html>';
  }

  function renderDetail(m){
    var dbody=$('#dbody');
    var fromLabel = m.fromName ? (m.fromName+' <'+m.from+'>') : m.from;
    var h='<div class="dwrap">';
    h+='<div class="dsub">'+esc(m.subject||'(bez tematu)')+'</div>';
    h+='<div class="dmeta">';
    h+='<div class="who">'+avatar(m.fromName||m.from)+'<span><b>'+esc(fromLabel)+'</b></span></div>';
    h+='<div>Do: <b>'+esc(m.to||'')+'</b></div>';
    if(m.cc) h+='<div>DW: <b>'+esc(m.cc)+'</b></div>';
    h+='<div class="mono" style="font-size:11.5px">'+esc(new Date(m.date).toLocaleString())+'</div>';
    h+='</div>';
    if(m.folder==='inbox' && m.category){
      h+='<div class="catbar"><span class="tag cat-'+esc(m.category)+'">'+esc(CATS[m.category]||m.category)+'</span>';
      if(m.sortReason) h+='<span style="font-size:11.5px;color:#6c7c8f">'+esc(m.sortReason)+'</span>';
      if(m.sortLocked) h+='<span class="tag">r\u0119cznie</span>';
      h+='</div>';
    }
    if(m.folder==='sent' && m.delivery) h+=deliveryCard(m.delivery);

    if(m.html){
      var f=el('iframe','frame');
      f.setAttribute('sandbox','allow-popups allow-popups-to-escape-sandbox');
      f.srcdoc = frameDoc(m.html, state.showImgs);
      f.onload = function(){ try{ var H=f.contentWindow.document.documentElement.scrollHeight; f.style.height=Math.min(Math.max(H+20,220), 4000)+'px'; }catch(e){} };
      dbody.innerHTML=h+'</div>';
      dbody.querySelector('.dwrap').appendChild(f);
    } else {
      var txt = m.text||'';
      var note;
      if (txt) note = esc(txt);
      else if (m.attachments && m.attachments.length) note = '<span style="color:#6c7c8f">Ta wiadomo\u015B\u0107 nie ma tre\u015Bci \u2014 ca\u0142a zawarto\u015B\u0107 znajduje si\u0119 w za\u0142\u0105czniku.</span>';
      else note = '<span style="color:#6c7c8f">Ta wiadomo\u015B\u0107 pochodzi ze starszego archiwum \u2014 zapisano tylko metadane (nadawca, odbiorca, temat, data).</span>';
      h+='<div class="plain">'+note+'</div></div>';
      dbody.innerHTML=h;
    }

    if(m.attachments && m.attachments.length){
      var wrap=el('div','atts','<h4>Za\u0142\u0105czniki ('+m.attachments.length+')</h4>');
      m.attachments.forEach(function(a,i){
        if(a.available===false){
          wrap.appendChild(el('div','att','<span>\u{1F4C4}</span><span class="nm">'+esc(a.filename)+'</span><span class="sz">'+bytes(a.size)+' \xB7 zbyt du\u017Cy</span>'));
        } else {
          var link=el('a','att','<span>\u{1F4CE}</span><span class="nm">'+esc(a.filename)+'</span><span class="sz">'+bytes(a.size)+'</span>');
          link.href='/api/attachments/'+encodeURIComponent(m.folder)+'/'+encodeURIComponent(m.id)+'/'+i;
          link.setAttribute('download', a.filename||'zalacznik');
          wrap.appendChild(link);
        }
      });
      (dbody.querySelector('.dwrap')||dbody).appendChild(wrap);
    }

    $('#dbar').style.display='flex';
    $('#reply').style.display = m.folder==='inbox' ? '' : 'none';
    ['markpriority','markspam','marknormal'].forEach(function(id){
      var b=$('#'+id); if(b) b.style.display = m.folder==='inbox' ? '' : 'none';
    });
    $('#toggleimgs').style.display = m.html ? '' : 'none';
    $('#toggleimgs').textContent = 'Obrazy: '+(state.showImgs?'on':'off');
    $('#dlraw').style.display = (m.folder==='inbox' && m.hasRaw) ? '' : 'none';
    $('#dlraw').href = '/api/raw/'+m.folder+'/'+m.id;
  }

  function openMessage(m){
    var id=m.id;
    document.querySelectorAll('.row').forEach(function(r){ r.classList.remove('on'); });
    document.body.classList.add('reading');
    $('#dbody').innerHTML='<div class="placeholder"><span class="spin" style="border-color:#2a3646;border-top-color:#F15A24"></span></div>';
    api('/api/messages/'+encodeURIComponent(m.folder)+'/'+encodeURIComponent(id)).then(function(d){
      state.current = d.message;
      state.showImgs = false;
      if(!m.read){ m.read=true; var r=$('#rows'); }
      renderRows();
      renderDetail(state.current);
    }).catch(function(e){
      $('#dbody').innerHTML='<div class="empty">B\u0142\u0105d: '+esc(e.message)+'</div>';
    });
  }

  $('#back').onclick=function(){ document.body.classList.remove('reading'); };
  $('#toggleimgs').onclick=function(){ state.showImgs=!state.showImgs; if(state.current) renderDetail(state.current); };
  $('#refresh').onclick=function(){ load(state.folder); };

  $('#del').onclick=function(){
    if(!state.current) return;
    var m=state.current;
    if(!confirm('Usun\u0105\u0107 wiadomo\u015B\u0107 \u201E'+(m.subject||'(bez tematu)')+'\u201D?')) return;
    api('/api/messages/'+encodeURIComponent(m.folder)+'/'+encodeURIComponent(m.id), {method:'DELETE'})
      .then(function(){ toast('Usuni\u0119to','ok'); state.current=null; $('#dbar').style.display='none';
        $('#dbody').innerHTML='<div class="placeholder"><div>Wybierz wiadomo\u015B\u0107, aby j\u0105 przeczyta\u0107</div></div>';
        document.body.classList.remove('reading'); load(state.folder); })
      .catch(function(e){ toast(e.message,'err'); });
  };

  $('#reply').onclick=function(){
    if(!state.current) return;
    var m=state.current;
    var quote = (m.text||'').split('\\n').map(function(l){ return '> '+l; }).join('\\n');
    var sig = '\\n\\n--- '+(m.fromName||m.from)+' napisa\u0142(a) '+(new Date(m.date).toLocaleString())+' ---\\n'+quote;
    openComposer({ to:m.from, subject:(/^re:/i.test(m.subject||'')?(m.subject):('Re: '+(m.subject||''))), body:sig });
  };

  function overrideCategory(cat){
    if(!state.current) return;
    var m=state.current;
    api('/api/messages/'+encodeURIComponent(m.folder)+'/'+encodeURIComponent(m.id)+'/category',{method:'POST',json:{category:cat}})
      .then(function(){ m.category=cat; m.sortReason='r\u0119cznie: '+CATS[cat]; m.sortLocked=true; renderDetail(m); toast('Kategoria: '+CATS[cat],'ok'); state.loading=false; load(state.folder); loadCounts(); })
      .catch(function(e){ toast(e.message,'err'); });
  }
  $('#markpriority').onclick=function(){ overrideCategory('priority'); };
  $('#markspam').onclick=function(){ overrideCategory('spam'); };
  $('#marknormal').onclick=function(){ overrideCategory('normal'); };

  /* ---------------- search ---------------- */
  var qT;
  $('#q').oninput=function(){
    state.q=this.value.trim();
    clearTimeout(qT);
    qT=setTimeout(function(){ load(state.folder); }, 260);
  };

  /* ---------------- composer ---------------- */
  function openComposer(pre){
    pre = pre||{};
    $('#mtitle').textContent = pre.to ? 'Odpowied\u017A' : 'Nowa wiadomo\u015B\u0107';
    $('#f-to').value = pre.to||'';
    $('#f-cc').value = '';
    $('#f-subject').value = pre.subject||'';
    $('#f-body').value = pre.body||'';
    $('#f-from').value = 'contact';
    state.files=[]; renderFiles();
    $('#sstatus').textContent=''; $('#sstatus').className='sstatus';
    $('#modal').classList.add('on');
    setTimeout(function(){ (pre.to?$('#f-subject'):$('#f-to')).focus(); }, 40);
  }
  function closeComposer(){ $('#modal').classList.remove('on'); }

  $('#compose').onclick=function(){ openComposer({}); };
  $('#mclose').onclick=closeComposer;
  $('#mcancel').onclick=closeComposer;

  function renderFiles(){
    var box=$('#filelist'); box.innerHTML='';
    state.files.forEach(function(f,i){
      var d=el('div','file');
      d.innerHTML='<span>\u{1F4CE}</span><span class="fn">'+esc(f.name)+'</span><span class="fs">'+bytes(f.size)+'</span><button class="x" title="Usu\u0144">\xD7</button>';
      d.querySelector('.x').onclick=function(){ state.files.splice(i,1); renderFiles(); };
      box.appendChild(d);
    });
  }
  function addFiles(list){
    var total = state.files.reduce(function(a,f){return a+f.size;},0);
    Array.prototype.slice.call(list).forEach(function(f){
      if(total + f.size > 12*1024*1024){ toast('Limit za\u0142\u0105cznik\xF3w to 12 MB','err'); return; }
      total += f.size;
      state.files.push(f);
    });
    renderFiles();
  }
  $('#drop').onclick=function(){ $('#f-files').click(); };
  $('#f-files').onchange=function(){ addFiles(this.files); this.value=''; };
  ['dragenter','dragover'].forEach(function(ev){ $('#drop').addEventListener(ev,function(e){ e.preventDefault(); this.classList.add('hot'); }); });
  ['dragleave','drop'].forEach(function(ev){ $('#drop').addEventListener(ev,function(e){ e.preventDefault(); this.classList.remove('hot'); }); });
  $('#drop').addEventListener('drop',function(e){ if(e.dataTransfer&&e.dataTransfer.files) addFiles(e.dataTransfer.files); });

  $('#msend').onclick=function(){
    var to=$('#f-to').value.trim(), subject=$('#f-subject').value.trim(), body=$('#f-body').value;
    if(!to || to.indexOf('@')<0){ toast('Podaj adresata','err'); $('#f-to').focus(); return; }
    var btn=$('#msend'), st=$('#sstatus');
    btn.disabled=true; btn.innerHTML='<span class="spin"></span>'; st.className='sstatus'; st.textContent='Wysy\u0142anie\u2026';
    var fd=new FormData();
    fd.append('from',$('#f-from').value);
    fd.append('to',to);
    if($('#f-cc').value.trim()) fd.append('cc',$('#f-cc').value.trim());
    fd.append('subject',subject);
    fd.append('text',body);
    state.files.forEach(function(f){ fd.append('attachments', f, f.name); });

    api('/api/send',{method:'POST',body:fd}).then(function(d){
      st.className='sstatus ok'; st.textContent='Wys\u0142ano ('+(d.via||'cloud')+')';
      toast('Wiadomo\u015B\u0107 wys\u0142ana','ok');
      setTimeout(function(){ closeComposer(); if(state.folder==='sent') load('sent'); }, 700);
    }).catch(function(e){
      st.className='sstatus err'; st.textContent=e.message;
      toast(e.message,'err');
    }).then(function(){ btn.disabled=false; btn.textContent='Wy\u015Blij'; });
  };

  /* ---------------- keys ---------------- */
  document.addEventListener('keydown',function(e){
    var tag=(e.target.tagName||'').toLowerCase();
    var typing = tag==='input'||tag==='textarea'||tag==='select';
    if(e.key==='Escape'){ closeComposer(); document.body.classList.remove('reading'); }
    if(typing) return;
    if(e.key==='c'){ e.preventDefault(); openComposer({}); }
    if(e.key==='/'){ e.preventDefault(); $('#q').focus(); }
    if(e.key==='r'){ e.preventDefault(); load(state.folder); }
    if(e.key==='j'||e.key==='k'){
      e.preventDefault();
      var idx = state.current ? state.items.findIndex(function(x){return x.id===state.current.id;}) : -1;
      var next = e.key==='j' ? Math.min(idx+1, state.items.length-1) : Math.max(idx-1, 0);
      if(state.items[next]) openMessage(state.items[next]);
    }
  });

  /* ---------------- boot ---------------- */
  api('/api/me').then(function(){ showApp(); }).catch(function(e){ if(e.message!=='unauthorized') showLogin(); });
})();
<\/script>
</body>
</html>`;

// src/delivery.mjs
var PROVIDER_SPECS = [
  { key: "gmail", label: "Gmail", domains: ["gmail.com", "googlemail.com"] },
  {
    key: "outlook",
    label: "Outlook / Microsoft 365",
    domains: ["outlook.com", "outlook.pl", "hotmail.com", "hotmail.pl", "live.com", "msn.com"]
  },
  {
    key: "yahoo",
    label: "Yahoo Mail",
    domains: ["yahoo.com", "yahoo.pl", "ymail.com", "rocketmail.com"]
  },
  { key: "wp", label: "WP Poczta", domains: ["wp.pl"] },
  { key: "o2", label: "Poczta o2", domains: ["o2.pl"] },
  { key: "tlen", label: "Tlen.pl", domains: ["tlen.pl"] },
  { key: "onet", label: "Onet Poczta", domains: ["onet.pl", "onet.eu", "op.pl", "czat.onet.pl"] },
  { key: "interia", label: "Interia Poczta", domains: ["interia.pl", "interia.eu", "poczta.interia.pl"] },
  { key: "proton", label: "Proton Mail", domains: ["proton.me", "protonmail.com", "pm.me"] },
  { key: "icloud", label: "iCloud Mail", domains: ["icloud.com", "me.com", "mac.com"] },
  { key: "gmx", label: "GMX / WEB.DE", domains: ["gmx.com", "gmx.net", "gmx.de", "web.de"] },
  { key: "zoho", label: "Zoho Mail", domains: ["zoho.com", "zohomail.com"] },
  { key: "yandex", label: "Yandex Mail", domains: ["yandex.com", "yandex.ru", "ya.ru"] },
  { key: "fastmail", label: "Fastmail", domains: ["fastmail.com", "fastmail.fm"] },
  { key: "tuta", label: "Tutanota", domains: ["tutanota.com", "tutanota.de", "tuta.io"] },
  { key: "mailru", label: "Mail.ru", domains: ["mail.ru", "bk.ru", "inbox.ru", "list.ru"] },
  { key: "seznam", label: "Seznam.cz", domains: ["seznam.cz", "email.cz"] },
  { key: "gmx", label: "GMX", domains: ["gmx.at", "gmx.ch"] }
];
var DOMAIN_INDEX = /* @__PURE__ */ new Map();
for (const spec of PROVIDER_SPECS) {
  for (const domain of spec.domains) DOMAIN_INDEX.set(domain, spec);
}
function detectProvider(address) {
  const raw = String(address == null ? "" : address);
  const angle = raw.match(/<([^>]+)>/);
  const email = (angle ? angle[1] : raw).trim().toLowerCase();
  const at = email.lastIndexOf("@");
  const domain = at >= 0 ? email.slice(at + 1).trim() : "";
  if (!domain) return { key: "", label: "", domain: "" };
  const hit = DOMAIN_INDEX.get(domain);
  if (hit) return { key: hit.key, label: hit.label, domain };
  for (const [known, spec] of DOMAIN_INDEX) {
    if (domain.endsWith("." + known)) return { key: spec.key, label: spec.label, domain };
  }
  return { key: "other", label: domain, domain };
}
var CLIENT_HINTS = [
  [/GoogleImageProxy/i, "Gmail (proxy obraz\xF3w)"],
  [/Outlook-iOS/i, "Outlook dla iOS"],
  [/Outlook-Android/i, "Outlook dla Androida"],
  [/Microsoft Outlook|Microsoft Office/i, "Outlook"],
  [/YahooMailProxy/i, "Yahoo Mail"],
  [/Thunderbird/i, "Mozilla Thunderbird"],
  [/Apple Mail|Mail\/\d/i, "Apple Mail"],
  [/Gmail/i, "Gmail"],
  [/Zoho/i, "Zoho Mail"],
  [/ProtonMail/i, "Proton Mail"]
];
function detectOpenClient(userAgent) {
  const ua = String(userAgent == null ? "" : userAgent);
  for (const [re, label] of CLIENT_HINTS) {
    if (re.test(ua)) return label;
  }
  if (!ua) return "nieznany klient";
  if (/Firefox\//i.test(ua)) return "przegl\u0105darka (Firefox)";
  if (/Edg\//i.test(ua)) return "przegl\u0105darka (Edge)";
  if (/Chrome\//i.test(ua)) return "przegl\u0105darka (Chrome)";
  if (/Safari\//i.test(ua)) return "przegl\u0105darka (Safari)";
  return "nieznany klient";
}
var TERMINAL = /* @__PURE__ */ new Set(["bounced", "complained"]);
var RANK = {
  queued: 0,
  sent: 1,
  delayed: 2,
  delivered: 3,
  bounced: 4,
  failed: 4,
  complained: 5
};
function pickStatus(previous, next) {
  if (!next) return previous || "queued";
  if (!previous) return next;
  if (TERMINAL.has(previous)) return previous;
  if (TERMINAL.has(next)) return next;
  return (RANK[next] || 0) >= (RANK[previous] || 0) ? next : previous;
}
function injectPixel(html, pixelUrl) {
  const src = String(pixelUrl || "").replace(/"/g, "&quot;");
  const img = '<img src="' + src + '" width="1" height="1" alt="" style="display:block;border:0;outline:none;width:1px;height:1px;max-height:1px;max-width:1px" />';
  const body = String(html == null ? "" : html);
  if (/<\/body\s*>/i.test(body)) return body.replace(/<\/body\s*>/i, img + "</body>");
  return body + img;
}

// src/index.js
var DOMAIN = "hartwell-labs.pl";
var ALIASES = {
  contact: { email: `contact@${DOMAIN}`, name: "Hartwell Labs \u2014 Contact" },
  business: { email: `business@${DOMAIN}`, name: "Hartwell Labs \u2014 Business" },
  important: { email: `important@${DOMAIN}`, name: "Hartwell Labs \u2014 Important" },
  mod: { email: `mod@${DOMAIN}`, name: "Studio Moderskie" },
  noreply: { email: `noreply@${DOMAIN}`, name: "Hartwell Labs" }
};
var MAX_STORE_BYTES = 9 * 1024 * 1024;
var MAX_SEND_BYTES = 12 * 1024 * 1024;
var MAX_INLINE_BODY = 700 * 1024;
var DMARC_MATCH = "(lower(from_addr) LIKE '%dmarc%' OR lower(subject) LIKE '%report domain%' OR lower(subject) LIKE '%dmarc%')";
var SESSION_TTL = 7 * 24 * 3600;
var PIXEL_GIF = new Uint8Array([
  71,
  73,
  70,
  56,
  57,
  97,
  1,
  0,
  1,
  0,
  128,
  0,
  0,
  0,
  0,
  0,
  255,
  255,
  255,
  33,
  249,
  4,
  1,
  0,
  0,
  0,
  0,
  44,
  0,
  0,
  0,
  0,
  1,
  0,
  1,
  0,
  0,
  2,
  2,
  68,
  1,
  0,
  59
]);
var TRACK_LIMIT = 400;
var json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
var fail = (msg, status = 400) => json({ ok: false, error: msg }, status);
var nowId = () => String(Date.now()).padStart(14, "0") + "-" + crypto.randomUUID().slice(0, 8);
function b64encode(buf) {
  const bytes = new Uint8Array(buf);
  let out = "";
  const CH = 32768;
  for (let i = 0; i < bytes.length; i += CH) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(out);
}
function b64decode(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
var CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let c = 4294967295;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 67324752, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 2048, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, f.data.length, true);
    dv.setUint32(22, f.data.length, true);
    dv.setUint16(26, name.length, true);
    local.set(name, 30);
    chunks.push(local, f.data);
    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 33639248, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 2048, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);
    offset += local.length + f.data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 101010256, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const total = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const c of [...chunks, ...central, end]) { total.set(c, p); p += c.length; }
  return total;
}
var esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function parseAddr(value) {
  if (!value) return { address: "", name: "" };
  const v = String(value).trim();
  const m = v.match(/^(.*?)<([^>]+)>$/);
  if (m) return { name: m[1].trim().replace(/^["']|["']$/g, ""), address: m[2].trim() };
  return { address: v, name: "" };
}
function addrList(list) {
  if (!list) return "";
  if (typeof list === "string") return list;
  return (Array.isArray(list) ? list : [list]).map((a) => a.address || "").filter(Boolean).join(", ");
}
function stripHtml(html) {
  return String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
var DELIVERY_DDL = [
  `CREATE TABLE IF NOT EXISTS delivery (
    track_id TEXT PRIMARY KEY,
    msg_id TEXT NOT NULL,
    resend_id TEXT,
    channel TEXT,
    subject TEXT,
    to_addr TEXT,
    provider_key TEXT,
    provider_label TEXT,
    recipients TEXT,
    status TEXT,
    opens INTEGER NOT NULL DEFAULT 0,
    first_open TEXT,
    last_open TEXT,
    open_client TEXT,
    events TEXT,
    created_at TEXT,
    updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_delivery_msg ON delivery (msg_id)`,
  `CREATE INDEX IF NOT EXISTS idx_delivery_resend ON delivery (resend_id)`
];
var SORT_DDL = [
  "ALTER TABLE messages ADD COLUMN category TEXT NOT NULL DEFAULT 'normal'",
  "ALTER TABLE messages ADD COLUMN sort_score INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE messages ADD COLUMN sort_reason TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE messages ADD COLUMN sort_locked INTEGER NOT NULL DEFAULT 0"
];
var sortSchemaPromise = null;
function ensureSortSchema(env) {
  if (!env || !env.DB) return Promise.reject(new Error("brak bindingu D1"));
  if (!sortSchemaPromise) {
    sortSchemaPromise = (async () => {
      for (const sql of SORT_DDL) {
        try {
          await env.DB.prepare(sql).run();
        } catch (e) {
          if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
        }
      }
      try {
        await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_messages_sort ON messages (folder, category, date)").run();
      } catch (e) {
        console.warn("[sort] index:", String(e && e.message || e));
      }
    })().catch((e) => {
      sortSchemaPromise = null;
      throw e;
    });
  }
  return sortSchemaPromise;
}
var sortBackfillPromise = null;
function backfillSorting(env) {
  if (!env || !env.DB) return Promise.resolve(0);
  if (!sortBackfillPromise) {
    sortBackfillPromise = (async () => {
      await ensureSortSchema(env);
      const rows = await env.DB.prepare(
        `SELECT id, folder, from_addr, from_name, subject, preview, body_text, body_html
         FROM messages WHERE sort_reason = '' AND sort_locked = 0 ORDER BY date DESC LIMIT 250`
      ).all();
      let n = 0;
      for (const r of rows.results || []) {
        const c = r.folder === "sent"
          ? { category: "normal", spamScore: 0, reason: "wychodzące" }
          : r.folder === "dmarc"
            ? { category: "normal", spamScore: 0, reason: "raport DMARC" }
            : classifyEmail({
                from: r.from_addr,
                fromName: r.from_name,
                subject: r.subject,
                text: r.body_text || r.preview || "",
                html: r.body_html || ""
              });
        await env.DB.prepare(
          `UPDATE messages SET category = ?, sort_score = ?, sort_reason = ? WHERE id = ?`
        ).bind(c.category, c.spamScore, c.reason, r.id).run();
        n++;
      }
      return n;
    })().catch((e) => {
      sortBackfillPromise = null;
      console.warn("[sort] backfill:", String(e && e.message || e));
      return 0;
    });
  }
  return sortBackfillPromise;
}
var schemaPromise = null;
function ensureDeliverySchema(env) {
  if (!env || !env.DB) return Promise.reject(new Error("brak bindingu D1"));
  if (!schemaPromise) {
    schemaPromise = env.DB.batch(DELIVERY_DDL.map((sql) => env.DB.prepare(sql))).catch((e) => {
      schemaPromise = null;
      throw e;
    });
  }
  return schemaPromise;
}
function safeJson(value, fallback) {
  try {
    return JSON.parse(value || "");
  } catch {
    return fallback;
  }
}
var normAddr = (a) => String(a == null ? "" : a).trim().toLowerCase();
function bounceDetail(bounce) {
  if (!bounce) return "";
  return [bounce.type, bounce.subType, bounce.message].filter(Boolean).join(" \xB7 ").slice(0, 240);
}
function deliverySummary(r) {
  return {
    status: r.status || "queued",
    providerKey: r.provider_key || "",
    providerLabel: r.provider_label || "",
    toAddr: r.to_addr || "",
    channel: r.channel || "",
    opens: r.opens || 0,
    firstOpen: r.first_open || "",
    lastOpen: r.last_open || "",
    openClient: r.open_client || "",
    createdAt: r.created_at || "",
    updatedAt: r.updated_at || ""
  };
}
async function deliveryMap(env, folder) {
  const map = /* @__PURE__ */ new Map();
  if (folder !== "sent") return map;
  try {
    await ensureDeliverySchema(env);
    const rows = await env.DB.prepare(
      `SELECT d.* FROM delivery d JOIN messages m ON m.id = d.msg_id
       WHERE m.folder = 'sent' ORDER BY d.created_at DESC LIMIT ${TRACK_LIMIT}`
    ).all();
    for (const r of rows.results || []) {
      if (!map.has(r.msg_id)) map.set(r.msg_id, deliverySummary(r));
    }
  } catch (e) {
    console.warn("[delivery] list failed:", e && e.message);
  }
  return map;
}
async function deliveryDetail(env, folder, id) {
  if (folder !== "sent") return null;
  try {
    await ensureDeliverySchema(env);
    const r = await env.DB.prepare(
      `SELECT * FROM delivery WHERE msg_id = ? ORDER BY created_at DESC LIMIT 1`
    ).bind(id).first();
    if (!r) return null;
    return {
      ...deliverySummary(r),
      resendId: r.resend_id || "",
      recipients: safeJson(r.recipients, []),
      events: safeJson(r.events, [])
    };
  } catch (e) {
    console.warn("[delivery] detail failed:", e && e.message);
    return null;
  }
}
async function createDeliveryRow(env, { trackId, msgId, resendId, channel, subject, recipients }) {
  try {
    await ensureDeliverySchema(env);
    const people = (recipients || []).map((addr) => {
      const p = detectProvider(addr);
      return { email: addr, providerKey: p.key, providerLabel: p.label, status: "sent" };
    });
    const primary = people[0] || { providerKey: "", providerLabel: "" };
    const now = (/* @__PURE__ */ new Date()).toISOString();
    await env.DB.prepare(
      `INSERT OR REPLACE INTO delivery
        (track_id, msg_id, resend_id, channel, subject, to_addr, provider_key,
         provider_label, recipients, status, opens, events, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?)`
    ).bind(
      trackId,
      msgId,
      resendId || "",
      channel || "",
      subject || "",
      (recipients || []).join(", "),
      primary.providerKey,
      primary.providerLabel,
      JSON.stringify(people),
      "sent",
      JSON.stringify([{ type: "sent", at: now, detail: channel || "" }]),
      now,
      now
    ).run();
  } catch (e) {
    console.warn("[delivery] insert failed:", e && e.message);
  }
}
var RESEND_EVENTS = {
  "email.sent": { status: "sent" },
  "email.delivered": { status: "delivered" },
  "email.delivery_delayed": { status: "delayed" },
  "email.bounced": { status: "bounced" },
  "email.complained": { status: "complained" },
  "email.failed": { status: "failed" },
  "email.opened": { open: true },
  "email.clicked": { click: true }
};
async function recordResendEvent(env, evt) {
  const type = String(evt && evt.type || "");
  const info = RESEND_EVENTS[type];
  if (!info) return 0;
  const data = evt && evt.data || {};
  const resendId = Array.isArray(data.email_id) ? data.email_id[0] : data.email_id;
  if (!resendId) return 0;
  await ensureDeliverySchema(env);
  const rows = await env.DB.prepare(`SELECT * FROM delivery WHERE resend_id = ?`).bind(String(resendId)).all();
  const at = evt.created_at || data.created_at || (/* @__PURE__ */ new Date()).toISOString();
  const targets = (Array.isArray(data.to) ? data.to : data.to ? [data.to] : []).map(normAddr).filter(Boolean);
  let updated = 0;
  for (const row of rows.results || []) {
    const people = safeJson(row.recipients, []);
    let touched = false;
    for (const p of people) {
      if (targets.length && !targets.includes(normAddr(p.email))) continue;
      touched = true;
      if (info.status) p.status = pickStatus(p.status, info.status);
    }
    if (!touched) continue;
    const aggregate = people.reduce((acc, p) => pickStatus(acc, p.status || "sent"), "sent");
    const events = safeJson(row.events, []);
    events.push({
      type: type.replace(/^email\./, ""),
      at,
      to: targets,
      detail: info.status === "bounced" ? bounceDetail(data.bounce) : ""
    });
    const userAgent = data.open && data.open.user_agent || data.user_agent || "";
    const opens = info.open ? (row.opens || 0) + 1 : row.opens || 0;
    const firstOpen = info.open ? row.first_open || at : row.first_open || null;
    const lastOpen = info.open ? at : row.last_open || null;
    const openClient = info.open && userAgent ? detectOpenClient(userAgent) : row.open_client || "";
    await env.DB.prepare(
      `UPDATE delivery SET status = ?, recipients = ?, events = ?, updated_at = ?,
         opens = ?, first_open = ?, last_open = ?, open_client = ?
       WHERE track_id = ?`
    ).bind(
      aggregate,
      JSON.stringify(people),
      JSON.stringify(events.slice(-40)),
      at,
      opens,
      firstOpen,
      lastOpen,
      openClient,
      row.track_id
    ).run();
    updated++;
  }
  return updated;
}
async function recordOpen(env, trackId, userAgent) {
  try {
    await ensureDeliverySchema(env);
    const row = await env.DB.prepare(`SELECT * FROM delivery WHERE track_id = ?`).bind(trackId).first();
    if (!row) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const client = detectOpenClient(userAgent);
    const events = safeJson(row.events, []);
    events.push({ type: "opened", at: now, detail: client });
    await env.DB.prepare(
      `UPDATE delivery SET opens = COALESCE(opens, 0) + 1,
         first_open = COALESCE(first_open, ?), last_open = ?, open_client = ?,
         events = ?, updated_at = ? WHERE track_id = ?`
    ).bind(now, now, client, JSON.stringify(events.slice(-40)), now, trackId).run();
  } catch (e) {
    console.warn("[delivery] open failed:", e && e.message);
  }
}
function b64Bytes(value) {
  const bin = atob(String(value || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function verifySvix(secret, headers, rawBody) {
  const id = headers.get("svix-id") || "";
  const timestamp = headers.get("svix-timestamp") || "";
  const signature = headers.get("svix-signature") || "";
  if (!id || !timestamp || !signature) return false;
  const seconds = Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1e3 - seconds) > 300) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    b64Bytes(String(secret).replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
  for (const part of signature.split(" ")) {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) continue;
    try {
      if (await crypto.subtle.verify("HMAC", key, b64Bytes(sig), signed)) return true;
    } catch {
    }
  }
  return false;
}
function inlineMd(s) {
  const store = [];
  const stash = (html) => {
    store.push(html);
    return "\0" + (store.length - 1) + "\0";
  };
  let t = esc(s);
  t = t.replace(
    /`([^`]+)`/g,
    (m, code) => stash('<code style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;background:#f3f5f8;border:1px solid #e6ebf1;border-radius:4px;padding:1px 5px">' + code + "</code>")
  );
  t = t.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (m, label, href) => stash('<a href="' + href + '" style="color:#F15A24;text-decoration:none;border-bottom:1px solid rgba(241,90,36,.35)">' + label + "</a>")
  );
  t = t.replace(
    /(^|[\s(])(https?:\/\/[^\s<]+)/g,
    (m, pre, url) => pre + stash('<a href="' + url + '" style="color:#F15A24;text-decoration:none;border-bottom:1px solid rgba(241,90,36,.35)">' + url + "</a>")
  );
  t = t.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  t = t.replace(/___([^_]+)___/g, "<strong><em>$1</em></strong>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  t = t.replace(/(^|[^_\w])_([^_\n]+)_/g, "$1<em>$2</em>");
  t = t.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  t = t.replace(/\u0000(\d+)\u0000/g, (m, i) => store[Number(i)]);
  return t;
}
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}
function isTableSep(line) {
  if (!line || line.indexOf("-") < 0 || line.indexOf("|") < 0) return false;
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}
function cellAlign(sep) {
  const l = sep.startsWith(":");
  const r = sep.endsWith(":");
  if (l && r) return "center";
  if (r) return "right";
  return "left";
}
function markdownToHtml(text) {
  const raw = String(text == null ? "" : text).replace(/\r\n?/g, "\n");
  const lines = raw.split("\n");
  const out = [];
  let listType = null;
  const closeList = () => {
    if (listType) {
      out.push("</" + listType + ">");
      listType = null;
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const fence = rawLine.match(/^\s*```([\w+-]*)\s*$/);
    if (fence) {
      closeList();
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      out.push(
        '<pre style="margin:0 0 16px 0;padding:12px 14px;background:#f6f7f9;border:1px solid #e3e8ee;border-radius:6px;max-width:100%;box-sizing:border-box;overflow-wrap:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.55;white-space:pre-wrap;"><code style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;">' + esc(buf.join("\n")) + "</code></pre>"
      );
      continue;
    }
    const expanded = rawLine.replace(/\t/g, "    ");
    const tabs = (rawLine.match(/\t/g) || []).length;
    const spaces = (expanded.match(/^ */) || [""])[0].length;
    const level = tabs + Math.floor(spaces / 2);
    const body = expanded.slice(spaces);
    if (!body.trim()) {
      closeList();
      continue;
    }
    if (body.indexOf("|") >= 0 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      closeList();
      const header = splitRow(body);
      const seps = splitRow(lines[i + 1]);
      const aligns = seps.map(cellAlign);
      const cellW = "padding:8px 10px;";
      const headCells = header.map(
        (c, idx) => '<th style="text-align:' + (aligns[idx] || "left") + ";" + cellW + 'border-bottom:2px solid #e3e8ee;background:#fafbfc;font-weight:600;overflow-wrap:break-word;">' + inlineMd(c) + "</th>"
      ).join("");
      const rowsHtml = [];
      i += 2;
      while (i < lines.length && lines[i].indexOf("|") >= 0 && lines[i].trim() !== "") {
        const cells = splitRow(lines[i]);
        rowsHtml.push(
          "<tr>" + cells.map(
            (c, idx) => '<td style="text-align:' + (aligns[idx] || "left") + ";" + cellW + 'border-bottom:1px solid #eef1f5;overflow-wrap:break-word;">' + inlineMd(c) + "</td>"
          ).join("") + "</tr>"
        );
        i++;
      }
      i--;
      out.push(
        '<table role="table" width="100%" border="0" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin:0 0 18px 0;font-size:14px;"><thead><tr>' + headCells + "</tr></thead><tbody>" + rowsHtml.join("") + "</tbody></table>"
      );
      continue;
    }
    const ulMatch = body.match(/^[-*+]\s+(.*)$/);
    const olMatch = body.match(/^(\d+)[.)]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        out.push('<ul style="margin:0 0 16px 0;padding:0 0 0 24px;list-style:disc outside;">');
        listType = "ul";
      }
      out.push(
        '<li style="margin:0 0 6px ' + level * 24 + 'px;padding:0;line-height:1.6;overflow-wrap:break-word;">' + inlineMd(ulMatch[1]) + "</li>"
      );
      continue;
    }
    if (olMatch) {
      if (listType !== "ol") {
        closeList();
        out.push('<ol style="margin:0 0 16px 0;padding:0 0 0 24px;list-style:decimal outside;">');
        listType = "ol";
      }
      out.push(
        '<li style="margin:0 0 6px ' + level * 24 + 'px;padding:0;line-height:1.6;overflow-wrap:break-word;">' + inlineMd(olMatch[2]) + "</li>"
      );
      continue;
    }
    closeList();
    if (/^>\s?/.test(body)) {
      const parts = [body.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && /^\s*>\s?/.test(lines[i + 1])) {
        i++;
        parts.push(lines[i].replace(/^\s*>\s?/, ""));
      }
      out.push(
        '<blockquote style="margin:0 0 16px 0;padding:8px 0 8px 16px;border-left:3px solid #F15A24;color:#4a5568;background:#fafbfc;">' + parts.map((p) => '<p style="margin:0 0 6px 0;line-height:1.6;overflow-wrap:break-word;">' + inlineMd(p) + "</p>").join("") + "</blockquote>"
      );
      continue;
    }
    const heading = body.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const lvl = heading[1].length;
      const sizes = ["24px", "20px", "17px", "15px", "14px", "13px"];
      out.push(
        "<h" + lvl + ' style="margin:0 0 12px 0;padding-left:' + level * 24 + "px;font-size:" + sizes[lvl - 1] + ';line-height:1.35;color:#0a0e14;overflow-wrap:break-word;">' + inlineMd(heading[2]) + "</h" + lvl + ">"
      );
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(body)) {
      out.push('<hr style="border:0;border-top:1px solid #e3e8ee;margin:20px 0;">');
      continue;
    }
    out.push(
      '<p style="margin:0 0 16px 0;padding-left:' + level * 24 + 'px;line-height:1.65;overflow-wrap:break-word;">' + inlineMd(body) + "</p>"
    );
  }
  closeList();
  return out.join("\n");
}
function wrapEmail(title, bodyHtml) {
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Hartwell Labs</title>
<style>
  @media only screen and (max-width:480px){
    .hm-shell{padding:12px 0 !important}
    .hm-head{padding:16px 18px !important}
    .hm-pad{padding:22px 18px !important}
    .hm-foot{padding:16px 18px !important}
    .hm-body{font-size:15px !important}
  }
  @media (prefers-color-scheme:dark){
    .hm-shell{background:#0b0f15 !important}
    .hm-card{background:#111821 !important;border-color:#243140 !important}
    .hm-body,.hm-body *{color:#dbe4ee !important}
    .hm-body a{color:#ff8a5c !important}
    .hm-foot{background:#0e141c !important;border-color:#243140 !important;color:#93a3b6 !important}
  }
</style></head>
<body class="hm-shell" style="margin:0;padding:0;background:#f4f6f8;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif">
<table role="presentation" class="hm-shell" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" class="hm-card" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;border:1px solid #e3e8ee;overflow:hidden">
<tr><td class="hm-head" style="background:#0a0e14;padding:22px 30px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:15px;font-weight:800;letter-spacing:2px;color:#ffffff">HARTWELL&nbsp;LABS</td>
<td align="right" style="font-size:11px;color:#8fa0b3">security \xB7 built in the open</td>
</tr></table><div style="height:3px;background:#F15A24;margin-top:14px;border-radius:2px"></div></td></tr>
<tr><td class="hm-pad" style="padding:30px 30px 26px"><div class="hm-body" style="font-size:16px;line-height:1.65;color:#1a202c">${bodyHtml}</div></td></tr>
<tr><td class="hm-foot" style="padding:18px 30px;background:#fafbfc;border-top:1px solid #e3e8ee;font-size:12px;color:#6b7a8c;line-height:1.6">
<strong style="color:#0a0e14">Hartwell Labs</strong> \xB7 <a href="https://${DOMAIN}" style="color:#F15A24;text-decoration:none">${DOMAIN}</a><br>
<span style="color:#9aa8b6">Wys\u0142ano z w\u0142asnego stacka pocztowego.</span></td></tr>
</table></td></tr></table></body></html>`;
}
function cookieToken(request) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === "hm") return rest.join("=");
  }
  return null;
}
async function auth(request, env) {
  const bearer = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (bearer && env.MAIL_TOKEN && bearer === env.MAIL_TOKEN) return "api";
  const token = cookieToken(request);
  if (!token) return null;
  const row = await env.KV.get(`session:${token}`);
  return row ? "session" : null;
}
function safeAttachments(raw) {
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function rowToSummary(r) {
  const fromName = r.from_name || "";
  return {
    id: r.id,
    folder: r.folder,
    from: r.from_addr,
    fromName,
    fromLabel: fromName ? `${fromName} <${r.from_addr}>` : r.from_addr,
    to: r.to_addr,
    toName: r.to_name || r.to_addr,
    cc: r.cc || "",
    subject: r.subject || "(bez tematu)",
    preview: r.preview || "",
    date: r.date,
    html: Boolean(r.has_html),
    attachmentCount: r.attachment_count || 0,
    attachmentNames: safeAttachments(r.attachments).slice(0, 3).map((a) => a && a.filename).filter(Boolean),
    read: Boolean(r.is_read),
    size: r.size || 0,
    via: r.via || "",
    category: r.category || "normal",
    sortScore: r.sort_score || 0,
    sortReason: r.sort_reason || "",
    sortLocked: Boolean(r.sort_locked)
  };
}
async function listFolder(env, folder, query, category, limit = 150, offset = 0) {
  const all = folder === "all";
  const scope = all
    ? "folder IN ('inbox','sent','dmarc')"
    : folder === "dmarc"
      ? `(folder = 'dmarc' OR (folder = 'inbox' AND ${DMARC_MATCH}))`
      : folder === "inbox"
        ? `(folder = 'inbox' AND NOT ${DMARC_MATCH})`
        : "folder = ?";
  const prefix = all || folder === "dmarc" || folder === "inbox" ? [] : [folder];
  const where = [scope];
  const binds = [...prefix];
  const cat = folder === "inbox" ? String(category || "").trim().toLowerCase() : "";
  let scopeCount = 1;
  if (cat && Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, cat)) {
    where.push("category = ?");
    binds.push(cat);
    scopeCount = 2;
  }
  let rows;
  if (query) {
    const like = `%${query.replace(/[%_]/g, "")}%`;
    where.push("(subject LIKE ? OR from_addr LIKE ? OR from_name LIKE ? OR preview LIKE ? OR body_text LIKE ?)");
    binds.push(like, like, like, like, like);
  }
  const order = folder === "inbox"
    ? `CASE category WHEN 'priority' THEN 0 WHEN 'sales' THEN 1 WHEN 'normal' THEN 2 WHEN 'hosting' THEN 3 WHEN 'spam' THEN 4 ELSE 5 END, date DESC`
    : "date DESC";
  const lim = Math.min(Math.max(Number.parseInt(limit, 10) || 150, 1), 200);
  const off = Math.max(Number.parseInt(offset, 10) || 0, 0);
  rows = await env.DB.prepare(
    `SELECT *, (body_html IS NOT NULL) AS has_html FROM messages
     WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ${lim} OFFSET ${off}`
  ).bind(...binds).all();
  const tracked = all ? new Map() : await deliveryMap(env, folder);
  const items = (rows.results || []).map((r) => ({
    ...rowToSummary(r),
    delivery: tracked.get(r.id) || null
  }));
  // Liczniki biorą wyłącznie warunki zakresu (folder + kategoria).
  // Wcześniej cięły tablicę bindów po indeksie, co przy pustym prefiksie
  // (inbox / dmarc / all) wrzucało bindy wyszukiwania do COUNT bez placeholderów.
  const countWhere = where.slice(0, scopeCount).join(" AND ");
  const countBinds = binds.slice(0, prefix.length + (scopeCount - 1));
  const unread = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM messages WHERE ${countWhere} AND is_read = 0`
  ).bind(...countBinds).first();
  const total = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM messages WHERE ${countWhere}`
  ).bind(...countBinds).first();
  const scopeTotal = (total && total.n) || 0;
  let matched = scopeTotal;
  if (query) {
    const found = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM messages WHERE ${where.join(" AND ")}`
    ).bind(...binds).first();
    matched = (found && found.n) || 0;
  }
  return {
    items,
    total: scopeTotal || items.length,
    matched,
    unread: (unread && unread.n) || 0,
    category: cat || "all",
    limit: lim,
    offset: off,
    hasMore: off + items.length < matched
  };
}

async function saveMessage(env, folder, msg) {
  const id = msg.id;
  let bodyHtml = msg.html || "";
  let bodyKey = null;
  if (bodyHtml.length > MAX_INLINE_BODY) {
    bodyKey = `body:${folder}:${id}`;
    await env.KV.put(bodyKey, bodyHtml);
    bodyHtml = null;
  }
  const atts = [];
  let stored = 0;
  for (let i = 0; i < (msg.attachments || []).length; i++) {
    const a = msg.attachments[i];
    const keep = a.content && stored + (a.size || 0) <= MAX_STORE_BYTES;
    if (keep) {
      stored += a.size || 0;
      await env.KV.put(`att:${folder}:${id}:${i}`, a.content, { expirationTtl: 60 * 60 * 24 * 365 });
    }
    atts.push({ filename: a.filename, type: a.type, size: a.size, available: Boolean(keep), key: keep ? i : null });
  }
  const text = msg.text || "";
  const preview = (text || stripHtml(msg.html || "")).replace(/\s+/g, " ").trim().slice(0, 180);
  await env.DB.prepare(
    `INSERT INTO messages
      (id, folder, from_addr, from_name, to_addr, to_name, cc, subject, preview,
       body_text, body_html, body_key, date, size, is_read, via, message_id,
       attachment_count, attachments, has_raw, category, sort_score, sort_reason, sort_locked)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).bind(
    id,
    folder,
    msg.from || "",
    msg.fromName || "",
    msg.to || "",
    msg.toName || msg.to || "",
    msg.cc || "",
    msg.subject || "(bez tematu)",
    preview,
    text.length > 1e5 ? text.slice(0, 1e5) : text,
    bodyHtml,
    bodyKey,
    msg.date || (/* @__PURE__ */ new Date()).toISOString(),
    msg.size || 0,
    msg.read ? 1 : 0,
    msg.via || "",
    msg.messageId || "",
    atts.length,
    JSON.stringify(atts),
    msg.hasRaw ? 1 : 0,
    msg.category || "normal",
    msg.sortScore || 0,
    msg.sortReason || (msg.via === "smtp" ? "" : "wychodzące"),
    msg.sortLocked ? 1 : 0
  ).run();
  return { id, folder, preview, attachmentCount: atts.length };
}
async function sendViaResend(env, { from, to, cc, replyTo, subject, html, text, attachments }) {
  const body = { from: `${from.name} <${from.email}>`, to, subject, html, text };
  if (cc) body.cc = cc;
  if (replyTo) body.reply_to = replyTo;
  if (attachments.length) {
    body.attachments = attachments.map((a) => ({ filename: a.filename, content: b64encode(a.bytes) }));
  }
  const rr = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const rj = await rr.json().catch(() => ({}));
  if (rr.ok && rj.id) return { via: "resend", messageId: rj.id };
  throw new Error(rj.message || `resend ${rr.status}`);
}
async function sendViaBinding(env, { from, to, cc, replyTo, subject, html, text, attachments }) {
  const payload = {
    to,
    from: { email: from.email, name: from.name },
    subject,
    html,
    text
  };
  if (replyTo) payload.replyTo = replyTo;
  if (cc) payload.cc = cc;
  if (attachments.length) {
    payload.attachments = attachments.map((a) => ({
      disposition: "attachment",
      filename: a.filename,
      type: a.type,
      content: a.bytes
    }));
  }
  const r = await env.EMAIL.send(payload);
  return { via: "cloudflare", messageId: r && r.messageId || "" };
}
async function deliver(env, msg) {
  const preferResend = Boolean(env.RESEND_API_KEY) && env.MAIL_VIA !== "cloudflare";
  const order = [];
  if (preferResend) order.push("resend");
  if (env.EMAIL) order.push("cloudflare");
  if (env.RESEND_API_KEY) order.push("resend");
  let lastError = null;
  const tried = /* @__PURE__ */ new Set();
  for (const channel of order) {
    if (tried.has(channel)) continue;
    tried.add(channel);
    try {
      return channel === "resend" ? await sendViaResend(env, msg) : await sendViaBinding(env, msg);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error("brak kana\u0142u wysy\u0142ki");
}
const SITE_ICONS = {
  "/favicon.svg": { type: "image/svg+xml", b64: "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZlcnNpb249IjEuMiIgYmFzZVByb2ZpbGU9InRpbnktcHMiIHZpZXdCb3g9IjAgMCA1MTIgNTEyIiB3aWR0aD0iNTEyIiBoZWlnaHQ9IjUxMiI+Cjx0aXRsZT5IYXJ0d2VsbCBMYWJzPC90aXRsZT4KPGNpcmNsZSBjeD0iMjU2IiBjeT0iMjU2IiByPSIyNTYiIGZpbGw9IiMwQTBFMTQiLz4KPGNpcmNsZSBjeD0iMjU2IiBjeT0iMjU2IiByPSIyMjQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFFMkEzOCIgc3Ryb2tlLXdpZHRoPSI4Ii8+CjxyZWN0IHg9IjE0NiIgeT0iMTI4IiB3aWR0aD0iNjIiIGhlaWdodD0iMjU2IiBmaWxsPSIjRjE1QTI0Ii8+CjxyZWN0IHg9IjMwNCIgeT0iMTI4IiB3aWR0aD0iNjIiIGhlaWdodD0iMjU2IiBmaWxsPSIjRjE1QTI0Ii8+CjxyZWN0IHg9IjIwOCIgeT0iMjI4IiB3aWR0aD0iOTYiIGhlaWdodD0iNTYiIGZpbGw9IiNGMTVBMjQiLz4KPC9zdmc+Cg==" },
  "/favicon.ico": { type: "image/x-icon", b64: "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" },
  "/apple-touch-icon.png": { type: "image/png", b64: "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" }
};
function serveSiteIcon(path) {
  const i = SITE_ICONS[path];
  const bin = Uint8Array.from(atob(i.b64), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { "content-type": i.type, "cache-control": "public, max-age=604800" } });
}
async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "GET" && SITE_ICONS[path]) {
    return serveSiteIcon(path);
  }
  if (path === "/health") {
    return json({ ok: true, service: "hartwell-mail", d1: Boolean(env.DB), time: (/* @__PURE__ */ new Date()).toISOString() });
  }
  let pm = path.match(/^\/t\/o\/([a-z0-9]{8,64})\.gif$/);
  if (pm && request.method === "GET") {
    await recordOpen(env, pm[1], request.headers.get("user-agent") || "");
    return new Response(PIXEL_GIF, {
      headers: {
        "content-type": "image/gif",
        "content-length": String(PIXEL_GIF.length),
        "cache-control": "no-store, no-cache, must-revalidate",
        pragma: "no-cache",
        expires: "0"
      }
    });
  }
  if (path === "/api/webhooks/resend" && request.method === "POST") {
    const raw = await request.text();
    const secret = env.RESEND_WEBHOOK_SECRET || "";
    if (!secret) {
      console.warn("[delivery] RESEND_WEBHOOK_SECRET nieustawiony \u2014 przyjmuj\u0119 webhook bez weryfikacji");
    } else if (!await verifySvix(secret, request.headers, raw)) {
      return fail("invalid webhook signature", 401);
    }
    let evt;
    try {
      evt = JSON.parse(raw);
    } catch {
      return fail("invalid JSON body", 400);
    }
    try {
      const updated = await recordResendEvent(env, evt);
      return json({ ok: true, updated });
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e) }, 500);
    }
  }
  if (path === "/" || path === "/app") {
    return new Response(APP_HTML, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-frame-options": "DENY",
        "content-security-policy": "frame-ancestors 'none'",
        "referrer-policy": "no-referrer",
        "x-robots-tag": "noindex, nofollow",
        "x-content-type-options": "nosniff"
      }
    });
  }
  if (path === "/api/login" && request.method === "POST") {
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const rlKey = `rl:login:${ip}`;
    const tries = Number(await env.KV.get(rlKey) || 0);
    if (tries >= 12) {
      return fail("zbyt wiele pr\xF3b \u2014 spr\xF3buj ponownie za 15 minut", 429);
    }
    const body = await request.json().catch(() => ({}));
    const pass = String(body.password || "");
    if (!env.MAIL_PASSWORD || pass !== env.MAIL_PASSWORD) {
      await env.KV.put(rlKey, String(tries + 1), { expirationTtl: 900 });
      await new Promise((r) => setTimeout(r, 400));
      return fail("nieprawid\u0142owe has\u0142o", 401);
    }
    await env.KV.delete(rlKey);
    const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
    await env.KV.put(`session:${token}`, "webmail", { expirationTtl: SESSION_TTL });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "set-cookie": `hm=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL}`
      }
    });
  }
  if (path === "/api/logout" && request.method === "POST") {
    const token = cookieToken(request);
    if (token) await env.KV.delete(`session:${token}`);
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "content-type": "application/json",
        "set-cookie": "hm=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"
      }
    });
  }
  if (!await auth(request, env)) return fail("unauthorized", 401);
  if (path === "/api/me") {
    return json({ ok: true, aliases: Object.keys(ALIASES), address: ALIASES.contact.email });
  }
  if (path === "/api/counts" && request.method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT folder, COUNT(*) AS n, SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS u FROM messages GROUP BY folder`
    ).all();
    const counts = {};
    for (const r of rows.results || []) counts[r.folder] = { total: r.n || 0, unread: r.u || 0 };
    const legacy = await env.DB.prepare(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS u FROM messages WHERE folder = 'inbox' AND ${DMARC_MATCH}`
    ).first();
    const moved = legacy && legacy.n || 0;
    const movedUnread = legacy && legacy.u || 0;
    const inbox = counts.inbox || { total: 0, unread: 0 };
    const dmarc = counts.dmarc || { total: 0, unread: 0 };
    counts.inbox = { total: Math.max(0, inbox.total - moved), unread: Math.max(0, inbox.unread - movedUnread) };
    counts.dmarc = { total: dmarc.total + moved, unread: dmarc.unread + movedUnread };
    await ensureSortSchema(env);
    await backfillSorting(env);
    const catRows = await env.DB.prepare(
      `SELECT category, COUNT(*) AS n, SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS u
       FROM messages WHERE folder = 'inbox' AND NOT ${DMARC_MATCH} GROUP BY category`
    ).all();
    const categories = { all: { total: counts.inbox.total, unread: counts.inbox.unread } };
    for (const r of catRows.results || []) {
      categories[r.category || "normal"] = { total: r.n || 0, unread: r.u || 0 };
    }
    return json({ ok: true, counts, categories, labels: CATEGORY_LABELS });
  }
  if (path === "/api/dmarc/all" && request.method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT folder, id, date, attachments FROM messages WHERE folder = 'dmarc' OR (folder = 'inbox' AND ${DMARC_MATCH}) ORDER BY date DESC`
    ).all();
    const files = [];
    const used = new Set();
    for (const r of rows.results || []) {
      for (const a of JSON.parse(r.attachments || "[]")) {
        if (a.available === false) continue;
        const key = a.key != null ? a.key : 0;
        let b64 = await env.KV.get(`att:${r.folder}:${r.id}:${key}`);
        if (!b64 && r.folder !== "inbox") b64 = await env.KV.get(`att:inbox:${r.id}:${key}`);
        if (!b64) continue;
        let name = String(a.filename || `${r.id}.xml`).replace(/[\/\\]/g, "_");
        if (used.has(name)) name = `${r.id}-${name}`;
        used.add(name);
        files.push({ name, data: b64decode(b64) });
      }
    }
    if (!files.length) return fail("brak raport\u00f3w DMARC", 404);
    const zip = zipStore(files);
    return new Response(zip, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="dmarc-hartwell-labs-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.zip"`,
        "cache-control": "no-store"
      }
    });
  }
  if (path === "/api/messages" && request.method === "GET") {
    await ensureSortSchema(env);
    await backfillSorting(env);
    const requested = url.searchParams.get("folder");
    const folder = ["sent", "dmarc", "all"].includes(requested) ? requested : "inbox";
    const q = (url.searchParams.get("q") || "").trim();
    const cat = (url.searchParams.get("cat") || url.searchParams.get("category") || "").trim().toLowerCase();
    const limit = url.searchParams.get("limit") || "";
    const offset = url.searchParams.get("offset") || "";
    return json({ ok: true, ...await listFolder(env, folder, q, cat, limit, offset) });
  }
  let sm = path.match(/^\/api\/messages\/(inbox|sent|dmarc)\/([\w-]+)\/category$/);
  if (sm && request.method === "POST") {
    const [, folder, id] = sm;
    const body = await request.json().catch(() => ({}));
    const category = String(body.category || "").trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) {
      return fail("nieznana kategoria", 400);
    }
    const r = await env.DB.prepare(`SELECT id FROM messages WHERE id = ? AND folder = ?`).bind(id, folder).first();
    if (!r) return fail("nie znaleziono wiadomości", 404);
    await ensureSortSchema(env);
    await env.DB.prepare(
      `UPDATE messages SET category = ?, sort_locked = 1, sort_reason = ? WHERE id = ? AND folder = ?`
    ).bind(category, `ręcznie: ${CATEGORY_LABELS[category]}`, id, folder).run();
    return json({ ok: true, category });
  }
  let m = path.match(/^\/api\/messages\/(inbox|sent|dmarc)\/([\w-]+)$/);
  if (m && request.method === "GET") {
    const [, folder, id] = m;
    const r = await env.DB.prepare(`SELECT * FROM messages WHERE id = ? AND folder = ?`).bind(id, folder).first();
    if (!r) return fail("nie znaleziono wiadomo\u015Bci", 404);
    let html = r.body_html || "";
    if (!html && r.body_key) html = await env.KV.get(r.body_key) || "";
    if (!r.is_read && folder === "inbox") {
      await env.DB.prepare(`UPDATE messages SET is_read = 1 WHERE id = ?`).bind(id).run();
    }
    const delivery = await deliveryDetail(env, folder, id);
    return json({
      ok: true,
      message: {
        ...rowToSummary({ ...r, has_html: Boolean(html) }),
        delivery,
        hasRaw: Boolean(r.has_raw),
        text: r.body_text || "",
        html,
        attachments: JSON.parse(r.attachments || "[]").map((a) => ({
          filename: a.filename,
          type: a.type,
          size: a.size,
          available: a.available !== false
        }))
      }
    });
  }
  if (m && request.method === "DELETE") {
    const [, folder, id] = m;
    const r = await env.DB.prepare(`SELECT attachments, body_key FROM messages WHERE id = ? AND folder = ?`).bind(id, folder).first();
    if (r) {
      for (const a of JSON.parse(r.attachments || "[]")) {
        if (a.available && a.key != null) await env.KV.delete(`att:${folder}:${id}:${a.key}`);
      }
      if (r.body_key) await env.KV.delete(r.body_key);
    }
    await env.KV.delete(`raw:${folder}:${id}`);
    await env.DB.prepare(`DELETE FROM messages WHERE id = ? AND folder = ?`).bind(id, folder).run();
    return json({ ok: true });
  }
  m = path.match(/^\/api\/attachments\/(inbox|sent|dmarc)\/([\w-]+)\/(\d+)$/);
  if (m && request.method === "GET") {
    const [, folder, id, idxStr] = m;
    const r = await env.DB.prepare(`SELECT attachments FROM messages WHERE id = ? AND folder = ?`).bind(id, folder).first();
    if (!r) return fail("nie znaleziono", 404);
    const att = JSON.parse(r.attachments || "[]")[Number(idxStr)];
    if (!att || att.available === false) return fail("za\u0142\u0105cznik niedost\u0119pny", 404);
    let b64 = await env.KV.get(`att:${folder}:${id}:${att.key != null ? att.key : idxStr}`);
    if (!b64 && folder === "dmarc") b64 = await env.KV.get(`att:inbox:${id}:${att.key != null ? att.key : idxStr}`);
    if (!b64) return fail("za\u0142\u0105cznik wygas\u0142", 410);
    const bytes = b64decode(b64);
    const name = (att.filename || "zalacznik").replace(/[\r\n"]/g, "");
    return new Response(bytes, {
      headers: {
        "content-type": att.type || "application/octet-stream",
        "content-disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "content-length": String(bytes.length),
        "cache-control": "private, max-age=600"
      }
    });
  }
  m = path.match(/^\/api\/raw\/(inbox|sent|dmarc)\/([\w-]+)$/);
  if (m && request.method === "GET") {
    const [, folder, id] = m;
    let raw = await env.KV.get(`raw:${folder}:${id}`);
    if (!raw && folder === "dmarc") raw = await env.KV.get(`raw:inbox:${id}`);
    if (!raw) return fail("brak orygina\u0142u", 404);
    return new Response(b64decode(raw), {
      headers: {
        "content-type": "message/rfc822",
        "content-disposition": `attachment; filename="${id}.eml"`
      }
    });
  }
  if (path === "/api/send" && request.method === "POST") {
    const ct = request.headers.get("content-type") || "";
    let to = "", cc = "", subject = "", text = "", html = "", fromKey = "contact", track = true;
    const files = [];
    try {
      if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
        const form = await request.formData();
        to = String(form.get("to") || "").trim();
        cc = String(form.get("cc") || "").trim();
        subject = String(form.get("subject") || "").trim();
        text = String(form.get("text") || "");
        html = form.get("html") ? String(form.get("html")) : "";
        fromKey = String(form.get("from") || "contact");
        if (form.has("track")) track = String(form.get("track")) !== "false";
        for (const f of form.getAll("attachments")) {
          if (typeof f === "string" || !f.size) continue;
          files.push({
            filename: f.name || "zalacznik",
            type: f.type || "application/octet-stream",
            bytes: await f.arrayBuffer(),
            size: f.size
          });
        }
      } else {
        const b = await request.json();
        to = String(b.to || "").trim();
        cc = String(b.cc || "").trim();
        subject = String(b.subject || "").trim();
        text = String(b.text || "");
        html = b.html || "";
        fromKey = String(b.from || "contact");
        if (b.track === false || b.track === "false") track = false;
        for (const a of b.attachments || []) {
          const bytes = b64decode(a.content || "");
          files.push({ filename: a.filename || "zalacznik", type: a.type || "application/octet-stream", bytes, size: bytes.length });
        }
      }
    } catch (e) {
      return fail("nieprawid\u0142owe dane \u017C\u0105dania", 400);
    }
    const toList = to.split(",").map((s) => s.trim()).filter(Boolean);
    if (!toList.length || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(toList[0])) {
      return fail("podaj poprawny adres odbiorcy", 400);
    }
    const total = files.reduce((a, f) => a + f.size, 0);
    if (total > MAX_SEND_BYTES) {
      return fail(`za\u0142\u0105czniki przekraczaj\u0105 ${Math.round(MAX_SEND_BYTES / 1048576)} MB`, 413);
    }
    const alias = ALIASES[fromKey] || ALIASES.contact;
    const htmlBody = html || wrapEmail(subject, markdownToHtml(text));
    const ccList = cc ? cc.split(",").map((s) => s.trim()).filter(Boolean) : [];
    const recipients = [...toList, ...ccList];
    const trackId = crypto.randomUUID().replace(/-/g, "");
    const outgoingHtml = track ? injectPixel(htmlBody, `${url.origin}/t/o/${trackId}.gif`) : htmlBody;
    if (/^HeartCore sales PDF$/i.test(subject) && files.length) {
      const pdf = files.find((f) => /pdf$/i.test(f.filename));
      if (!pdf) {
        return fail("brak pliku PDF w za\u0142\u0105czniku", 400);
      }
      if (pdf.size > 15 * 1024 * 1024) {
        return fail("PDF za du\u017Cy (max 15 MB)", 413);
      }
      text = "HeartCore v1.1.0 sales PDF attached.\n\nOne jar, no MySQL, configurable gameplay, full source included.\nPrice: $14.99 USD / 199 z\u0142 per server, one-time.\n\nPolski podsumowanie: " + plugin.dispatchPolishSummary();
    }
    if (/^HeartCore sales PDF$/i.test(subject) && files.length) {
      const pdf = files.find((f) => /pdf$/i.test(f.filename));
      if (!pdf) {
        return fail("brak pliku PDF w za\u0142\u0105czniku", 400);
      }
      if (pdf.size > 15 * 1024 * 1024) {
        return fail("PDF za du&#380;y (max 15 MB)", 413);
      }
    }
    let delivered;
    try {
      delivered = await deliver(env, {
        from: alias,
        to: toList,
        cc: cc ? cc.split(",").map((s) => s.trim()).filter(Boolean) : null,
        replyTo: alias.email,
        subject: subject || "(bez tematu)",
        html: outgoingHtml,
        text,
        attachments: files
      });
    } catch (e) {
      return fail(e && e.message ? e.message : "wysy\u0142ka nie powiod\u0142a si\u0119", 502);
    }
    const id = nowId();
    await saveMessage(env, "sent", {
      id,
      from: alias.email,
      fromName: alias.name,
      to: toList.join(", "),
      toName: toList.join(", "),
      cc,
      subject: subject || "(bez tematu)",
      text,
      html: htmlBody,
      date: (/* @__PURE__ */ new Date()).toISOString(),
      attachments: files.map((f) => ({
        filename: f.filename,
        type: f.type,
        size: f.size,
        content: b64encode(f.bytes)
      })),
      size: total,
      via: delivered.via,
      messageId: delivered.messageId || "",
      read: true,
      category: "normal",
      sortReason: "wychodzące"
    });
    await createDeliveryRow(env, {
      trackId,
      msgId: id,
      resendId: delivered.messageId || "",
      channel: delivered.via,
      subject: subject || "(bez tematu)",
      recipients
    });
    return json({
      ok: true,
      id,
      via: delivered.via,
      messageId: delivered.messageId || "",
      tracking_id: trackId
    });
  }
  return json({ ok: true, service: "hartwell-mail", path });
}
var index_default = {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (e) {
      return json({ ok: false, error: String(e && e.message || e), stack: String(e && e.stack || "").split("\n").slice(0, 6).join(" | ") }, 500);
    }
  },
  /* ---------------- inbound ---------------- */
  async email(message, env) {
    const id = nowId();
    let folder = "inbox";
    try {
      const rawBuf = await new Response(message.raw).arrayBuffer();
      let parsed = null;
      try {
        parsed = await PostalMime.parse(rawBuf);
      } catch (e) {
        parsed = null;
      }
      const fromAddr = parsed && parsed.from || parseAddr(message.from);
      const toAddr = message.to || addrList(parsed && parsed.to);
      const ccAddr = addrList(parsed && parsed.cc);
      const attachments = [];
      for (const a of parsed && parsed.attachments || []) {
        const size = a.content ? a.content.byteLength || a.content.length || 0 : 0;
        attachments.push({
          filename: a.filename || "zalacznik",
          type: a.mimeType || "application/octet-stream",
          size,
          content: a.content ? b64encode(a.content) : null
        });
      }
      const dmarcSignal = /dmarc/i.test(String(fromAddr && fromAddr.address || message.from || "")) ||
        /report\s*domain|dmarc/i.test(String(parsed && parsed.subject || "")) ||
        attachments.some((a) => /dmarc/i.test(a.filename) || /\.xml(\.gz)?$/i.test(a.filename));
      if (dmarcSignal) folder = "dmarc";
      const sort = folder === "dmarc"
        ? { category: "normal", spamScore: 0, reason: "raport DMARC" }
        : classifyEmail({
            from: fromAddr && fromAddr.address || message.from,
            fromName: fromAddr && fromAddr.name || "",
            subject: parsed && parsed.subject || "",
            text: parsed && parsed.text || "",
            html: parsed && parsed.html || ""
          });
      const keepRaw = rawBuf.byteLength <= 20 * 1024 * 1024;
      if (keepRaw) {
        await env.KV.put(`raw:${folder}:${id}`, b64encode(rawBuf));
      }
      await saveMessage(env, folder, {
        id,
        from: fromAddr && fromAddr.address || message.from,
        fromName: fromAddr && fromAddr.name || "",
        to: toAddr,
        toName: toAddr,
        cc: ccAddr,
        subject: parsed && parsed.subject || "(bez tematu)",
        text: parsed && parsed.text || "",
        html: parsed && parsed.html || "",
        date: parsed && parsed.date || (/* @__PURE__ */ new Date()).toISOString(),
        attachments,
        size: attachments.reduce((s, a) => s + (a.size || 0), 0),
        via: "smtp",
        hasRaw: keepRaw,
        read: false,
        category: sort.category,
        sortScore: sort.spamScore,
        sortReason: sort.reason
      });
    } catch (e) {
      await env.DB.prepare(
        `INSERT INTO messages (id, folder, from_addr, to_addr, subject, preview, date, is_read, attachments)
         VALUES (?,?,?,?,?,?,?,0,'[]')`
      ).bind(
        id,
        folder,
        message.from || "",
        message.to || "",
        "(b\u0142\u0105d parsowania)",
        String(e && e.message || e),
        (/* @__PURE__ */ new Date()).toISOString()
      ).run();
    }
    try {
      await message.forward("mmc29213@gmail.com");
    } catch (e) {
    }
  }
};
export {
  index_default as default
};
