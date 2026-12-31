// src/contract.mjs
var ID = "opencode-folders";
var string = { type: "string" };
var shape = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false
});
var row = shape({ name: string, path: string, description: string, hidden: { type: "boolean" } });
var rpc = {
  id: ID,
  methods: {
    catalog: { input: shape({}), output: { type: "object" } },
    put: {
      input: shape({
        id: string,
        revision: string,
        name: string,
        folders: { type: "array", items: row }
      }),
      output: { type: "object" }
    },
    forget: { input: shape({ id: string, revision: string }), output: { type: "object" } },
    switchSession: {
      input: shape({ id: string, revision: string, sessionID: string, from: string, to: string }),
      output: { type: "object" }
    },
    list: { input: shape({}), output: { type: "object" } },
    save: {
      input: shape({
        root: string,
        scope: { type: "string", enum: ["project"] },
        revision: string,
        entries: { type: "array", items: row }
      }),
      output: { type: "object" }
    }
  },
  events: {}
};
function aliasError(name) {
  if (!name) return "请填写别名";
  if (name === "__proto__" || /[\s,@\x60/\\\x00-\x1f\x7f]|\{(?:env|file):/i.test(name))
    return "别名不能包含空格、@、斜线、逗号、反引号或配置变量";
  return "";
}
function rowData({ name, path: path6, description, hidden }) {
  return { name, path: path6, description, hidden };
}

// src/service.mjs
import path5 from "node:path";

// src/folders.mjs
import path from "node:path";
import { realpath, stat, access } from "node:fs/promises";
import { constants } from "node:fs";
import { createHash } from "node:crypto";
var fold = (value) => process.platform === "win32" ? value.toLowerCase() : value;
var keyOf = (value) => fold(path.resolve(value));
var digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
var network = (p) => process.platform === "win32" && /^[\\/]{2}/.test(p);
function sameSource(row2, ref) {
  return ref?.source?.type === "local" && keyOf(row2.path) === keyOf(ref.path) && (ref.description ?? "") === row2.description && !!ref.hidden === row2.hidden;
}
async function checkFolder(folder) {
  try {
    const info = await stat(folder);
    if (!info.isDirectory()) return "路径不是文件夹";
    await access(folder, constants.R_OK);
    return "";
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return "文件夹不存在";
    if (e.code === "EACCES" || e.code === "EPERM") return "没有读取权限";
    return "无法访问文件夹";
  }
}
async function timed(probe, fallback) {
  let timer;
  try {
    return await Promise.race([
      probe,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(fallback), 2500);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}
var inspect = (folder) => timed(checkFolder(folder), "检查文件夹超时");
var identity = async (p) => network(p) ? keyOf(p) : keyOf(
  await timed(
    realpath(p).catch(() => p),
    p
  )
);
async function validate(rows, current, others, reserved, root) {
  if (!Array.isArray(rows)) throw new Error("未收到文件夹列表。");
  const names = new Set([...reserved, ...others.map((r) => r.name)].map((n) => n.toLowerCase()));
  const folders = new Set(await Promise.all([root, ...others.map((r) => r.path)].map(identity)));
  const oldPaths = new Set(current.map((r) => keyOf(r.path)));
  const clean = [];
  for (const row2 of rows) {
    if (!row2 || !["name", "path", "description"].every((k) => typeof row2[k] === "string") || typeof row2.hidden !== "boolean" || !path.isAbsolute(row2.path) || /[\0\r\n]/.test(row2.path)) {
      throw new Error("请使用文件夹的完整路径，并检查别名和用途。");
    }
    const { name, hidden } = row2;
    const issue = aliasError(name);
    if (issue) throw new Error(issue);
    const lower = name.toLowerCase();
    if (names.has(lower)) throw new Error("别名 @" + name + " 已被占用，请换一个别名。");
    names.add(lower);
    const folder = path.resolve(row2.path);
    if (process.platform === "win32" && !/^(?:[A-Za-z]:[\\/]|\\\\[^?\\.]+)/.test(row2.path))
      throw new Error("请选择有效的 Windows 文件夹。");
    const actual = await identity(folder);
    if (folders.has(actual)) throw new Error("已添加该文件夹，或它就是当前项目目录。请检查 @" + name + "。");
    folders.add(actual);
    if (!oldPaths.has(keyOf(folder))) {
      const issue2 = await inspect(folder);
      if (issue2) throw new Error("@" + name + " " + issue2 + "，请重新选择。");
    }
    clean.push({ name, path: folder, description: row2.description, hidden });
  }
  return clean;
}

// src/service.mjs
import { setTimeout as delay } from "node:timers/promises";

// src/project-config.mjs
import { createHash as createHash2, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath as realpath2, rename, rmdir, unlink } from "node:fs/promises";
import { homedir, hostname } from "node:os";
import path2 from "node:path";

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
function createScanner(text, ignoreTrivia = false) {
  const len = text.length;
  let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
  function scanHexDigits(count, exact) {
    let digits = 0;
    let value2 = 0;
    while (digits < count || !exact) {
      let ch = text.charCodeAt(pos);
      if (ch >= 48 && ch <= 57) {
        value2 = value2 * 16 + ch - 48;
      } else if (ch >= 65 && ch <= 70) {
        value2 = value2 * 16 + ch - 65 + 10;
      } else if (ch >= 97 && ch <= 102) {
        value2 = value2 * 16 + ch - 97 + 10;
      } else {
        break;
      }
      pos++;
      digits++;
    }
    if (digits < count) {
      value2 = -1;
    }
    return value2;
  }
  function setPosition(newPosition) {
    pos = newPosition;
    value = "";
    tokenOffset = 0;
    token = 16;
    scanError = 0;
  }
  function scanNumber() {
    let start = pos;
    if (text.charCodeAt(pos) === 48) {
      pos++;
    } else {
      pos++;
      while (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
      }
    }
    if (pos < text.length && text.charCodeAt(pos) === 46) {
      pos++;
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
      } else {
        scanError = 3;
        return text.substring(start, pos);
      }
    }
    let end = pos;
    if (pos < text.length && (text.charCodeAt(pos) === 69 || text.charCodeAt(pos) === 101)) {
      pos++;
      if (pos < text.length && text.charCodeAt(pos) === 43 || text.charCodeAt(pos) === 45) {
        pos++;
      }
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
        end = pos;
      } else {
        scanError = 3;
      }
    }
    return text.substring(start, end);
  }
  function scanString() {
    let result = "", start = pos;
    while (true) {
      if (pos >= len) {
        result += text.substring(start, pos);
        scanError = 2;
        break;
      }
      const ch = text.charCodeAt(pos);
      if (ch === 34) {
        result += text.substring(start, pos);
        pos++;
        break;
      }
      if (ch === 92) {
        result += text.substring(start, pos);
        pos++;
        if (pos >= len) {
          scanError = 2;
          break;
        }
        const ch2 = text.charCodeAt(pos++);
        switch (ch2) {
          case 34:
            result += '"';
            break;
          case 92:
            result += "\\";
            break;
          case 47:
            result += "/";
            break;
          case 98:
            result += "\b";
            break;
          case 102:
            result += "\f";
            break;
          case 110:
            result += "\n";
            break;
          case 114:
            result += "\r";
            break;
          case 116:
            result += "	";
            break;
          case 117:
            const ch3 = scanHexDigits(4, true);
            if (ch3 >= 0) {
              result += String.fromCharCode(ch3);
            } else {
              scanError = 4;
            }
            break;
          default:
            scanError = 5;
        }
        start = pos;
        continue;
      }
      if (ch >= 0 && ch <= 31) {
        if (isLineBreak(ch)) {
          result += text.substring(start, pos);
          scanError = 2;
          break;
        } else {
          scanError = 6;
        }
      }
      pos++;
    }
    return result;
  }
  function scanNext() {
    value = "";
    scanError = 0;
    tokenOffset = pos;
    lineStartOffset = lineNumber;
    prevTokenLineStartOffset = tokenLineStartOffset;
    if (pos >= len) {
      tokenOffset = len;
      return token = 17;
    }
    let code = text.charCodeAt(pos);
    if (isWhiteSpace(code)) {
      do {
        pos++;
        value += String.fromCharCode(code);
        code = text.charCodeAt(pos);
      } while (isWhiteSpace(code));
      return token = 15;
    }
    if (isLineBreak(code)) {
      pos++;
      value += String.fromCharCode(code);
      if (code === 13 && text.charCodeAt(pos) === 10) {
        pos++;
        value += "\n";
      }
      lineNumber++;
      tokenLineStartOffset = pos;
      return token = 14;
    }
    switch (code) {
      // tokens: []{}:,
      case 123:
        pos++;
        return token = 1;
      case 125:
        pos++;
        return token = 2;
      case 91:
        pos++;
        return token = 3;
      case 93:
        pos++;
        return token = 4;
      case 58:
        pos++;
        return token = 6;
      case 44:
        pos++;
        return token = 5;
      // strings
      case 34:
        pos++;
        value = scanString();
        return token = 10;
      // comments
      case 47:
        const start = pos - 1;
        if (text.charCodeAt(pos + 1) === 47) {
          pos += 2;
          while (pos < len) {
            if (isLineBreak(text.charCodeAt(pos))) {
              break;
            }
            pos++;
          }
          value = text.substring(start, pos);
          return token = 12;
        }
        if (text.charCodeAt(pos + 1) === 42) {
          pos += 2;
          const safeLength = len - 1;
          let commentClosed = false;
          while (pos < safeLength) {
            const ch = text.charCodeAt(pos);
            if (ch === 42 && text.charCodeAt(pos + 1) === 47) {
              pos += 2;
              commentClosed = true;
              break;
            }
            pos++;
            if (isLineBreak(ch)) {
              if (ch === 13 && text.charCodeAt(pos) === 10) {
                pos++;
              }
              lineNumber++;
              tokenLineStartOffset = pos;
            }
          }
          if (!commentClosed) {
            pos++;
            scanError = 1;
          }
          value = text.substring(start, pos);
          return token = 13;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
      // numbers
      case 45:
        value += String.fromCharCode(code);
        pos++;
        if (pos === len || !isDigit(text.charCodeAt(pos))) {
          return token = 16;
        }
      // found a minus, followed by a number so
      // we fall through to proceed with scanning
      // numbers
      case 48:
      case 49:
      case 50:
      case 51:
      case 52:
      case 53:
      case 54:
      case 55:
      case 56:
      case 57:
        value += scanNumber();
        return token = 11;
      // literals and unknown symbols
      default:
        while (pos < len && isUnknownContentCharacter(code)) {
          pos++;
          code = text.charCodeAt(pos);
        }
        if (tokenOffset !== pos) {
          value = text.substring(tokenOffset, pos);
          switch (value) {
            case "true":
              return token = 8;
            case "false":
              return token = 9;
            case "null":
              return token = 7;
          }
          return token = 16;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
    }
  }
  function isUnknownContentCharacter(code) {
    if (isWhiteSpace(code) || isLineBreak(code)) {
      return false;
    }
    switch (code) {
      case 125:
      case 93:
      case 123:
      case 91:
      case 34:
      case 58:
      case 44:
      case 47:
        return false;
    }
    return true;
  }
  function scanNextNonTrivia() {
    let result;
    do {
      result = scanNext();
    } while (result >= 12 && result <= 15);
    return result;
  }
  return {
    setPosition,
    getPosition: () => pos,
    scan: ignoreTrivia ? scanNextNonTrivia : scanNext,
    getToken: () => token,
    getTokenValue: () => value,
    getTokenOffset: () => tokenOffset,
    getTokenLength: () => pos - tokenOffset,
    getTokenStartLine: () => lineStartOffset,
    getTokenStartCharacter: () => tokenOffset - prevTokenLineStartOffset,
    getTokenError: () => scanError
  };
}
function isWhiteSpace(ch) {
  return ch === 32 || ch === 9;
}
function isLineBreak(ch) {
  return ch === 10 || ch === 13;
}
function isDigit(ch) {
  return ch >= 48 && ch <= 57;
}
var CharacterCodes;
(function(CharacterCodes2) {
  CharacterCodes2[CharacterCodes2["lineFeed"] = 10] = "lineFeed";
  CharacterCodes2[CharacterCodes2["carriageReturn"] = 13] = "carriageReturn";
  CharacterCodes2[CharacterCodes2["space"] = 32] = "space";
  CharacterCodes2[CharacterCodes2["_0"] = 48] = "_0";
  CharacterCodes2[CharacterCodes2["_1"] = 49] = "_1";
  CharacterCodes2[CharacterCodes2["_2"] = 50] = "_2";
  CharacterCodes2[CharacterCodes2["_3"] = 51] = "_3";
  CharacterCodes2[CharacterCodes2["_4"] = 52] = "_4";
  CharacterCodes2[CharacterCodes2["_5"] = 53] = "_5";
  CharacterCodes2[CharacterCodes2["_6"] = 54] = "_6";
  CharacterCodes2[CharacterCodes2["_7"] = 55] = "_7";
  CharacterCodes2[CharacterCodes2["_8"] = 56] = "_8";
  CharacterCodes2[CharacterCodes2["_9"] = 57] = "_9";
  CharacterCodes2[CharacterCodes2["a"] = 97] = "a";
  CharacterCodes2[CharacterCodes2["b"] = 98] = "b";
  CharacterCodes2[CharacterCodes2["c"] = 99] = "c";
  CharacterCodes2[CharacterCodes2["d"] = 100] = "d";
  CharacterCodes2[CharacterCodes2["e"] = 101] = "e";
  CharacterCodes2[CharacterCodes2["f"] = 102] = "f";
  CharacterCodes2[CharacterCodes2["g"] = 103] = "g";
  CharacterCodes2[CharacterCodes2["h"] = 104] = "h";
  CharacterCodes2[CharacterCodes2["i"] = 105] = "i";
  CharacterCodes2[CharacterCodes2["j"] = 106] = "j";
  CharacterCodes2[CharacterCodes2["k"] = 107] = "k";
  CharacterCodes2[CharacterCodes2["l"] = 108] = "l";
  CharacterCodes2[CharacterCodes2["m"] = 109] = "m";
  CharacterCodes2[CharacterCodes2["n"] = 110] = "n";
  CharacterCodes2[CharacterCodes2["o"] = 111] = "o";
  CharacterCodes2[CharacterCodes2["p"] = 112] = "p";
  CharacterCodes2[CharacterCodes2["q"] = 113] = "q";
  CharacterCodes2[CharacterCodes2["r"] = 114] = "r";
  CharacterCodes2[CharacterCodes2["s"] = 115] = "s";
  CharacterCodes2[CharacterCodes2["t"] = 116] = "t";
  CharacterCodes2[CharacterCodes2["u"] = 117] = "u";
  CharacterCodes2[CharacterCodes2["v"] = 118] = "v";
  CharacterCodes2[CharacterCodes2["w"] = 119] = "w";
  CharacterCodes2[CharacterCodes2["x"] = 120] = "x";
  CharacterCodes2[CharacterCodes2["y"] = 121] = "y";
  CharacterCodes2[CharacterCodes2["z"] = 122] = "z";
  CharacterCodes2[CharacterCodes2["A"] = 65] = "A";
  CharacterCodes2[CharacterCodes2["B"] = 66] = "B";
  CharacterCodes2[CharacterCodes2["C"] = 67] = "C";
  CharacterCodes2[CharacterCodes2["D"] = 68] = "D";
  CharacterCodes2[CharacterCodes2["E"] = 69] = "E";
  CharacterCodes2[CharacterCodes2["F"] = 70] = "F";
  CharacterCodes2[CharacterCodes2["G"] = 71] = "G";
  CharacterCodes2[CharacterCodes2["H"] = 72] = "H";
  CharacterCodes2[CharacterCodes2["I"] = 73] = "I";
  CharacterCodes2[CharacterCodes2["J"] = 74] = "J";
  CharacterCodes2[CharacterCodes2["K"] = 75] = "K";
  CharacterCodes2[CharacterCodes2["L"] = 76] = "L";
  CharacterCodes2[CharacterCodes2["M"] = 77] = "M";
  CharacterCodes2[CharacterCodes2["N"] = 78] = "N";
  CharacterCodes2[CharacterCodes2["O"] = 79] = "O";
  CharacterCodes2[CharacterCodes2["P"] = 80] = "P";
  CharacterCodes2[CharacterCodes2["Q"] = 81] = "Q";
  CharacterCodes2[CharacterCodes2["R"] = 82] = "R";
  CharacterCodes2[CharacterCodes2["S"] = 83] = "S";
  CharacterCodes2[CharacterCodes2["T"] = 84] = "T";
  CharacterCodes2[CharacterCodes2["U"] = 85] = "U";
  CharacterCodes2[CharacterCodes2["V"] = 86] = "V";
  CharacterCodes2[CharacterCodes2["W"] = 87] = "W";
  CharacterCodes2[CharacterCodes2["X"] = 88] = "X";
  CharacterCodes2[CharacterCodes2["Y"] = 89] = "Y";
  CharacterCodes2[CharacterCodes2["Z"] = 90] = "Z";
  CharacterCodes2[CharacterCodes2["asterisk"] = 42] = "asterisk";
  CharacterCodes2[CharacterCodes2["backslash"] = 92] = "backslash";
  CharacterCodes2[CharacterCodes2["closeBrace"] = 125] = "closeBrace";
  CharacterCodes2[CharacterCodes2["closeBracket"] = 93] = "closeBracket";
  CharacterCodes2[CharacterCodes2["colon"] = 58] = "colon";
  CharacterCodes2[CharacterCodes2["comma"] = 44] = "comma";
  CharacterCodes2[CharacterCodes2["dot"] = 46] = "dot";
  CharacterCodes2[CharacterCodes2["doubleQuote"] = 34] = "doubleQuote";
  CharacterCodes2[CharacterCodes2["minus"] = 45] = "minus";
  CharacterCodes2[CharacterCodes2["openBrace"] = 123] = "openBrace";
  CharacterCodes2[CharacterCodes2["openBracket"] = 91] = "openBracket";
  CharacterCodes2[CharacterCodes2["plus"] = 43] = "plus";
  CharacterCodes2[CharacterCodes2["slash"] = 47] = "slash";
  CharacterCodes2[CharacterCodes2["formFeed"] = 12] = "formFeed";
  CharacterCodes2[CharacterCodes2["tab"] = 9] = "tab";
})(CharacterCodes || (CharacterCodes = {}));

// node_modules/jsonc-parser/lib/esm/impl/string-intern.js
var cachedSpaces = new Array(20).fill(0).map((_, index) => {
  return " ".repeat(index);
});
var maxCachedValues = 200;
var cachedBreakLinesWithSpaces = {
  " ": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + " ".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + " ".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + " ".repeat(index);
    })
  },
  "	": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + "	".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + "	".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + "	".repeat(index);
    })
  }
};

// node_modules/jsonc-parser/lib/esm/impl/parser.js
var ParseOptions;
(function(ParseOptions2) {
  ParseOptions2.DEFAULT = {
    allowTrailingComma: false
  };
})(ParseOptions || (ParseOptions = {}));
function parseTree(text, errors = [], options = ParseOptions.DEFAULT) {
  let currentParent = { type: "array", offset: -1, length: -1, children: [], parent: void 0 };
  function ensurePropertyComplete(endOffset) {
    if (currentParent.type === "property") {
      currentParent.length = endOffset - currentParent.offset;
      currentParent = currentParent.parent;
    }
  }
  function onValue(valueNode) {
    currentParent.children.push(valueNode);
    return valueNode;
  }
  const visitor = {
    onObjectBegin: (offset) => {
      currentParent = onValue({ type: "object", offset, length: -1, parent: currentParent, children: [] });
    },
    onObjectProperty: (name, offset, length) => {
      currentParent = onValue({ type: "property", offset, length: -1, parent: currentParent, children: [] });
      currentParent.children.push({ type: "string", value: name, offset, length, parent: currentParent });
    },
    onObjectEnd: (offset, length) => {
      ensurePropertyComplete(offset + length);
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onArrayBegin: (offset, length) => {
      currentParent = onValue({ type: "array", offset, length: -1, parent: currentParent, children: [] });
    },
    onArrayEnd: (offset, length) => {
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onLiteralValue: (value, offset, length) => {
      onValue({ type: getNodeType(value), offset, length, parent: currentParent, value });
      ensurePropertyComplete(offset + length);
    },
    onSeparator: (sep, offset, length) => {
      if (currentParent.type === "property") {
        if (sep === ":") {
          currentParent.colonOffset = offset;
        } else if (sep === ",") {
          ensurePropertyComplete(offset);
        }
      }
    },
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text, visitor, options);
  const result = currentParent.children[0];
  if (result) {
    delete result.parent;
  }
  return result;
}
function visit(text, visitor, options = ParseOptions.DEFAULT) {
  const _scanner = createScanner(text, false);
  const _jsonPath = [];
  let suppressedCallbacks = 0;
  function toNoArgVisit(visitFunction) {
    return visitFunction ? () => suppressedCallbacks === 0 && visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisit(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisitWithPath(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) : () => true;
  }
  function toBeginVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks++;
      } else {
        let cbReturn = visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice());
        if (cbReturn === false) {
          suppressedCallbacks = 1;
        }
      }
    } : () => true;
  }
  function toEndVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks--;
      }
      if (suppressedCallbacks === 0) {
        visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter());
      }
    } : () => true;
  }
  const onObjectBegin = toBeginVisit(visitor.onObjectBegin), onObjectProperty = toOneArgVisitWithPath(visitor.onObjectProperty), onObjectEnd = toEndVisit(visitor.onObjectEnd), onArrayBegin = toBeginVisit(visitor.onArrayBegin), onArrayEnd = toEndVisit(visitor.onArrayEnd), onLiteralValue = toOneArgVisitWithPath(visitor.onLiteralValue), onSeparator = toOneArgVisit(visitor.onSeparator), onComment = toNoArgVisit(visitor.onComment), onError = toOneArgVisit(visitor.onError);
  const disallowComments = options && options.disallowComments;
  const allowTrailingComma = options && options.allowTrailingComma;
  function scanNext() {
    while (true) {
      const token = _scanner.scan();
      switch (_scanner.getTokenError()) {
        case 4:
          handleError(
            14
            /* ParseErrorCode.InvalidUnicode */
          );
          break;
        case 5:
          handleError(
            15
            /* ParseErrorCode.InvalidEscapeCharacter */
          );
          break;
        case 3:
          handleError(
            13
            /* ParseErrorCode.UnexpectedEndOfNumber */
          );
          break;
        case 1:
          if (!disallowComments) {
            handleError(
              11
              /* ParseErrorCode.UnexpectedEndOfComment */
            );
          }
          break;
        case 2:
          handleError(
            12
            /* ParseErrorCode.UnexpectedEndOfString */
          );
          break;
        case 6:
          handleError(
            16
            /* ParseErrorCode.InvalidCharacter */
          );
          break;
      }
      switch (token) {
        case 12:
        case 13:
          if (disallowComments) {
            handleError(
              10
              /* ParseErrorCode.InvalidCommentToken */
            );
          } else {
            onComment();
          }
          break;
        case 16:
          handleError(
            1
            /* ParseErrorCode.InvalidSymbol */
          );
          break;
        case 15:
        case 14:
          break;
        default:
          return token;
      }
    }
  }
  function handleError(error, skipUntilAfter = [], skipUntil = []) {
    onError(error);
    if (skipUntilAfter.length + skipUntil.length > 0) {
      let token = _scanner.getToken();
      while (token !== 17) {
        if (skipUntilAfter.indexOf(token) !== -1) {
          scanNext();
          break;
        } else if (skipUntil.indexOf(token) !== -1) {
          break;
        }
        token = scanNext();
      }
    }
  }
  function parseString(isValue) {
    const value = _scanner.getTokenValue();
    if (isValue) {
      onLiteralValue(value);
    } else {
      onObjectProperty(value);
      _jsonPath.push(value);
    }
    scanNext();
    return true;
  }
  function parseLiteral() {
    switch (_scanner.getToken()) {
      case 11:
        const tokenValue = _scanner.getTokenValue();
        let value = Number(tokenValue);
        if (isNaN(value)) {
          handleError(
            2
            /* ParseErrorCode.InvalidNumberFormat */
          );
          value = 0;
        }
        onLiteralValue(value);
        break;
      case 7:
        onLiteralValue(null);
        break;
      case 8:
        onLiteralValue(true);
        break;
      case 9:
        onLiteralValue(false);
        break;
      default:
        return false;
    }
    scanNext();
    return true;
  }
  function parseProperty() {
    if (_scanner.getToken() !== 10) {
      handleError(3, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
      return false;
    }
    parseString(false);
    if (_scanner.getToken() === 6) {
      onSeparator(":");
      scanNext();
      if (!parseValue()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
    } else {
      handleError(5, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
    }
    _jsonPath.pop();
    return true;
  }
  function parseObject() {
    onObjectBegin();
    scanNext();
    let needsComma = false;
    while (_scanner.getToken() !== 2 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 2 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (!parseProperty()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onObjectEnd();
    if (_scanner.getToken() !== 2) {
      handleError(7, [
        2
        /* SyntaxKind.CloseBraceToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseArray() {
    onArrayBegin();
    scanNext();
    let isFirstElement = true;
    let needsComma = false;
    while (_scanner.getToken() !== 4 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 4 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (isFirstElement) {
        _jsonPath.push(0);
        isFirstElement = false;
      } else {
        _jsonPath[_jsonPath.length - 1]++;
      }
      if (!parseValue()) {
        handleError(4, [], [
          4,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onArrayEnd();
    if (!isFirstElement) {
      _jsonPath.pop();
    }
    if (_scanner.getToken() !== 4) {
      handleError(8, [
        4
        /* SyntaxKind.CloseBracketToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseValue() {
    switch (_scanner.getToken()) {
      case 3:
        return parseArray();
      case 1:
        return parseObject();
      case 10:
        return parseString(true);
      default:
        return parseLiteral();
    }
  }
  scanNext();
  if (_scanner.getToken() === 17) {
    if (options.allowEmptyContent) {
      return true;
    }
    handleError(4, [], []);
    return false;
  }
  if (!parseValue()) {
    handleError(4, [], []);
    return false;
  }
  if (_scanner.getToken() !== 17) {
    handleError(9, [], []);
  }
  return true;
}
function getNodeType(value) {
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "string":
      return "string";
    case "object": {
      if (!value) {
        return "null";
      } else if (Array.isArray(value)) {
        return "array";
      }
      return "object";
    }
    default:
      return "null";
  }
}

// node_modules/jsonc-parser/lib/esm/impl/edit.js
function applyEdit(text, edit) {
  return text.substring(0, edit.offset) + edit.content + text.substring(edit.offset + edit.length);
}

// node_modules/jsonc-parser/lib/esm/main.js
var createScanner2 = createScanner;
var ScanError;
(function(ScanError2) {
  ScanError2[ScanError2["None"] = 0] = "None";
  ScanError2[ScanError2["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
  ScanError2[ScanError2["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
  ScanError2[ScanError2["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
  ScanError2[ScanError2["InvalidUnicode"] = 4] = "InvalidUnicode";
  ScanError2[ScanError2["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
  ScanError2[ScanError2["InvalidCharacter"] = 6] = "InvalidCharacter";
})(ScanError || (ScanError = {}));
var SyntaxKind;
(function(SyntaxKind2) {
  SyntaxKind2[SyntaxKind2["OpenBraceToken"] = 1] = "OpenBraceToken";
  SyntaxKind2[SyntaxKind2["CloseBraceToken"] = 2] = "CloseBraceToken";
  SyntaxKind2[SyntaxKind2["OpenBracketToken"] = 3] = "OpenBracketToken";
  SyntaxKind2[SyntaxKind2["CloseBracketToken"] = 4] = "CloseBracketToken";
  SyntaxKind2[SyntaxKind2["CommaToken"] = 5] = "CommaToken";
  SyntaxKind2[SyntaxKind2["ColonToken"] = 6] = "ColonToken";
  SyntaxKind2[SyntaxKind2["NullKeyword"] = 7] = "NullKeyword";
  SyntaxKind2[SyntaxKind2["TrueKeyword"] = 8] = "TrueKeyword";
  SyntaxKind2[SyntaxKind2["FalseKeyword"] = 9] = "FalseKeyword";
  SyntaxKind2[SyntaxKind2["StringLiteral"] = 10] = "StringLiteral";
  SyntaxKind2[SyntaxKind2["NumericLiteral"] = 11] = "NumericLiteral";
  SyntaxKind2[SyntaxKind2["LineCommentTrivia"] = 12] = "LineCommentTrivia";
  SyntaxKind2[SyntaxKind2["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
  SyntaxKind2[SyntaxKind2["LineBreakTrivia"] = 14] = "LineBreakTrivia";
  SyntaxKind2[SyntaxKind2["Trivia"] = 15] = "Trivia";
  SyntaxKind2[SyntaxKind2["Unknown"] = 16] = "Unknown";
  SyntaxKind2[SyntaxKind2["EOF"] = 17] = "EOF";
})(SyntaxKind || (SyntaxKind = {}));
var parseTree2 = parseTree;
var ParseErrorCode;
(function(ParseErrorCode2) {
  ParseErrorCode2[ParseErrorCode2["InvalidSymbol"] = 1] = "InvalidSymbol";
  ParseErrorCode2[ParseErrorCode2["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
  ParseErrorCode2[ParseErrorCode2["PropertyNameExpected"] = 3] = "PropertyNameExpected";
  ParseErrorCode2[ParseErrorCode2["ValueExpected"] = 4] = "ValueExpected";
  ParseErrorCode2[ParseErrorCode2["ColonExpected"] = 5] = "ColonExpected";
  ParseErrorCode2[ParseErrorCode2["CommaExpected"] = 6] = "CommaExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBraceExpected"] = 7] = "CloseBraceExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBracketExpected"] = 8] = "CloseBracketExpected";
  ParseErrorCode2[ParseErrorCode2["EndOfFileExpected"] = 9] = "EndOfFileExpected";
  ParseErrorCode2[ParseErrorCode2["InvalidCommentToken"] = 10] = "InvalidCommentToken";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
  ParseErrorCode2[ParseErrorCode2["InvalidUnicode"] = 14] = "InvalidUnicode";
  ParseErrorCode2[ParseErrorCode2["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
  ParseErrorCode2[ParseErrorCode2["InvalidCharacter"] = 16] = "InvalidCharacter";
})(ParseErrorCode || (ParseErrorCode = {}));
function applyEdits(text, edits) {
  let sortedEdits = edits.slice(0).sort((a, b) => {
    const diff = a.offset - b.offset;
    if (diff === 0) {
      return a.length - b.length;
    }
    return diff;
  });
  let lastModifiedOffset = text.length;
  for (let i = sortedEdits.length - 1; i >= 0; i--) {
    let e = sortedEdits[i];
    if (e.offset + e.length <= lastModifiedOffset) {
      text = applyEdit(text, e);
    } else {
      throw new Error("Overlapping edit");
    }
    lastModifiedOffset = e.offset;
  }
  return text;
}

// src/project-config.mjs
var candidates = [".opencode/opencode.jsonc", ".opencode/opencode.json", "opencode.jsonc", "opencode.json"];
var variable = /\{(?:file|env):/i;
var aliasOK = (name) => typeof name === "string" && !aliasError(name);
var conflict = () => new Error("项目配置已被其他窗口或程序修改，请重新加载后再保存。");
async function inspect2(file) {
  try {
    return await lstat(file);
  } catch (err) {
    if (err.code === "ENOENT") return void 0;
    throw err;
  }
}
async function locate(root) {
  if (typeof root !== "string" || !path2.isAbsolute(root)) throw new Error("无法确定项目目录。");
  const base = await realpath2(root);
  const global = path2.join(process.env.XDG_CONFIG_HOME || path2.join(homedir(), ".config"), "opencode");
  if (!path2.relative(global, base)) throw new Error("当前目录为 OpenCode 全局配置，禁止作为项目配置写入。");
  const sub = await inspect2(path2.join(base, ".opencode"));
  if (sub?.isSymbolicLink()) throw new Error("项目的 .opencode 是链接，不支持写入。");
  for (const name of candidates) {
    if (name.startsWith(".") && !sub?.isDirectory()) continue;
    const file = path2.join(base, name);
    const stat3 = await inspect2(file);
    if (!stat3) continue;
    if (!stat3.isFile() || stat3.nlink !== 1 || path2.relative(file, await realpath2(file)) !== "") {
      throw new Error("请使用常规项目配置文件，不支持链接或特殊文件。");
    }
    return { file, stat: stat3 };
  }
  return { file: path2.join(base, "opencode.jsonc") };
}
function fields(node) {
  if (node?.type !== "object") throw new Error("项目配置及 references 必须是 JSON 对象。");
  const values = /* @__PURE__ */ new Map();
  for (const property of node.children) {
    const [key2, value] = property.children;
    if (values.has(key2.value)) throw new Error("项目配置中存在重复键，请修复后重试。");
    values.set(key2.value, value);
  }
  return values;
}
function decode(text, file) {
  const errors = [];
  const tree = parseTree2(text, errors, { allowTrailingComma: true });
  if (errors.length || !tree) {
    const line = text.slice(0, errors[0]?.offset ?? 0).split("\n").length;
    throw new Error(`项目配置第 ${line} 行附近的 JSON 格式有误，请修复后重试。`);
  }
  const refs = fields(tree).get("references");
  const source = refs ? fields(refs) : /* @__PURE__ */ new Map();
  const entries = [];
  const reserved = [];
  for (const [name, node] of source) {
    const object = node.type === "object" ? fields(node) : void 0;
    const shorthand = node.type === "string" && /^[./~]/.test(node.value);
    const raw = shorthand ? node.value : object?.get("path")?.value;
    const desc = object?.get("description");
    const hidden = object?.get("hidden");
    if (!aliasOK(name) || object?.has("repository") || !raw || typeof raw !== "string" || desc && desc.type !== "string" || hidden && hidden.type !== "boolean" || variable.test(raw) || variable.test(desc?.value) || raw.includes("\0")) {
      reserved.push(name);
      continue;
    }
    entries.push({
      name,
      path: raw.startsWith("~/") ? path2.join(homedir(), raw.slice(2)) : path2.resolve(path2.dirname(file), raw),
      description: desc?.value ?? "",
      hidden: hidden?.value ?? false
    });
  }
  return { tree, refs, source, entries, reserved };
}
async function snapshot(root) {
  const { file, stat: stat3 } = await locate(root);
  const bytes = stat3 ? await readFile(file) : Buffer.alloc(0);
  const raw = bytes.toString("utf8");
  if (!Buffer.from(raw, "utf8").equals(bytes)) throw new Error("项目配置必须使用 UTF-8 编码。");
  const bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = stat3 ? raw.slice(bom.length) : "{}\n";
  const revision = createHash2("sha256").update(file).update(stat3 ? "" : "\0").update(bytes).digest("hex");
  const parsed = decode(text, file);
  return {
    ...parsed,
    text,
    stat: stat3,
    bom,
    info: { file, revision, entries: parsed.entries, reserved: parsed.reserved }
  };
}
async function readProject(root) {
  return (await snapshot(root)).info;
}
function relative(file, folder) {
  const rel = path2.relative(path2.dirname(file), folder).split(path2.sep).join("/");
  if (!rel) return ".";
  return rel.startsWith(".") || path2.isAbsolute(rel) ? rel : "./" + rel;
}
function validate2(entries, reserved) {
  if (!Array.isArray(entries)) throw new Error("无效的项目文件夹列表。");
  const taken = new Set(reserved);
  for (const row2 of entries) {
    if (!aliasOK(row2?.name)) throw new Error("引用别名格式不正确。");
    if (taken.has(row2.name)) throw new Error(`别名 @${row2.name} 已被占用。`);
    taken.add(row2.name);
    if (typeof row2.path !== "string" || !path2.isAbsolute(row2.path) || row2.path.includes("\0") || typeof row2.description !== "string" || typeof row2.hidden !== "boolean") {
      throw new Error("无效的项目文件夹信息。");
    }
    if (variable.test(row2.path) || variable.test(row2.description))
      throw new Error("共享引用不能包含配置变量。");
  }
}
function render(doc, rows) {
  const {
    tree,
    refs,
    text,
    source,
    entries,
    info: { file }
  } = doc;
  const edits = [];
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const unit = text.match(/\n([ \t]+)"/)?.[1] ?? "  ";
  const indent = (node) => text.slice(text.lastIndexOf("\n", node.offset) + 1, node.offset).match(/^[ \t]*/)[0];
  const pretty = (value, pad) => JSON.stringify(value, null, unit).replaceAll("\n", eol + pad);
  const replace = (node, content) => edits.push({ offset: node.offset, length: node.length, content });
  const scanner = createScanner2(text, true);
  function comma(node) {
    scanner.setPosition(node.offset + node.length);
    return scanner.scan() === SyntaxKind.CommaToken ? scanner.getTokenOffset() : -1;
  }
  function patchObject(node, remove, add) {
    const keep = node.children.filter((p) => !remove.has(p.children[0].value));
    const trailing = node.children.length && comma(node.children.at(-1)) !== -1;
    for (const prop of node.children) {
      const drop = remove.has(prop.children[0].value);
      if (!drop && (prop !== keep.at(-1) || trailing)) continue;
      const index = comma(prop);
      if (drop) {
        const start = text.lastIndexOf("\n", prop.offset) + 1;
        const end = prop.offset + prop.length;
        const lineEnd = text.indexOf("\n", end);
        if (lineEnd >= 0 && !text.slice(start, prop.offset).trim() && /^[ \t,\r]*$/.test(text.slice(end, lineEnd)) && index < lineEnd) {
          edits.push({ offset: start, length: lineEnd - start + 1, content: "" });
          continue;
        }
        replace(prop, "");
      }
      if (index !== -1) edits.push({ offset: index, length: 1, content: "" });
    }
    if (!add.length) return;
    const pad = indent(node) + unit;
    const added = add.map(([key2, value]) => JSON.stringify(key2) + ": " + pretty(value, pad));
    const separator = keep.length || trailing ? "," : "";
    const tail = text.slice(node.offset + 1, node.offset + node.length - 1);
    const suffix = /^[ \t]*\r?\n/.test(tail) ? "" : eol + (keep.length ? pad : indent(node));
    edits.push({
      offset: node.offset + 1,
      length: 0,
      content: eol + pad + added.join("," + eol + pad) + separator + suffix
    });
  }
  const fresh = (row2) => ({
    path: relative(file, row2.path),
    ...row2.description && { description: row2.description },
    ...row2.hidden && { hidden: true }
  });
  if (!refs) {
    if (!rows.length) return text;
    patchObject(tree, /* @__PURE__ */ new Set(), [
      ["references", Object.fromEntries(rows.map((row2) => [row2.name, fresh(row2)]))]
    ]);
    return applyEdits(text, edits);
  }
  const used = new Set(rows.map((row2) => row2.name));
  const old = new Map(entries.map((row2) => [row2.name, row2]));
  const additions = [];
  for (const row2 of rows) {
    const prior = old.get(row2.name) ?? [...old.values()].find((r) => !used.has(r.name) && r.path === row2.path);
    if (!prior) {
      additions.push([row2.name, fresh(row2)]);
      continue;
    }
    old.delete(prior.name);
    const value = source.get(prior.name);
    if (prior.name !== row2.name) replace(value.parent.children[0], JSON.stringify(row2.name));
    const changed = ["path", "description", "hidden"].filter((k) => row2[k] !== prior[k]);
    if (!changed.length) continue;
    if (value.type === "string") {
      replace(value, pretty(fresh(row2), indent(value)));
      continue;
    }
    const props = fields(value);
    const added = [];
    const removed = /* @__PURE__ */ new Set();
    for (const key2 of changed) {
      const next = key2 === "path" ? relative(file, row2.path) : row2[key2];
      if (!next) removed.add(key2);
      else if (props.has(key2)) replace(props.get(key2), JSON.stringify(next));
      else added.push([key2, next]);
    }
    patchObject(value, removed, added);
  }
  patchObject(refs, new Set(old.keys()), additions);
  return applyEdits(text, edits);
}
var machine = createHash2("sha256").update(hostname()).digest("hex").slice(0, 16);
async function acquire(lock) {
  try {
    await mkdir(lock, { mode: 448 });
    return;
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  const busy2 = new Error("项目配置正在保存，请稍后重试。");
  const stat3 = await inspect2(lock);
  if (!stat3?.isDirectory() || Date.now() - stat3.mtimeMs < 3e4) throw busy2;
  const files = await readdir(lock);
  if (files.length) {
    const marker = /^([a-f0-9]{16})\.(\d+)\.[a-f0-9-]{36}\.tmp$/.exec(files[0]);
    if (files.length !== 1 || marker?.[1] !== machine) throw busy2;
    try {
      process.kill(Number(marker[2]), 0);
      throw busy2;
    } catch (err) {
      if (err.code !== "ESRCH") throw busy2;
    }
    await unlink(path2.join(lock, files[0]));
  }
  await rmdir(lock);
  await mkdir(lock, { mode: 448 });
}
async function saveProject(root, revision, entries) {
  const doc = await snapshot(root);
  if (doc.info.revision !== revision) throw conflict();
  validate2(entries, doc.reserved);
  const text = render(doc, entries);
  if (text === doc.text) return doc.info;
  const { file } = doc.info;
  const checked = decode(text, file);
  const actual = new Map(checked.entries.map((item) => [item.name, item]));
  if (checked.entries.length !== entries.length || checked.reserved.length !== doc.reserved.length || entries.some((row2) => {
    const item = actual.get(row2.name);
    return !item || path2.relative(item.path, row2.path) || row2.description !== item.description || row2.hidden !== item.hidden;
  })) {
    throw new Error("项目配置校验失败，未写入。");
  }
  const lock = file + ".opencode-folders.lock";
  const tmp = path2.join(lock, `${machine}.${process.pid}.${randomUUID()}.tmp`);
  await acquire(lock);
  let committed = false;
  let warning = "";
  try {
    const handle = await open(tmp, "wx", doc.stat ? doc.stat.mode & 511 : 384);
    try {
      await handle.writeFile(doc.bom + text, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    if ((await readProject(root)).revision !== revision) throw conflict();
    await rename(tmp, file);
    committed = true;
  } finally {
    if (!committed) await unlink(tmp).catch(() => {
    });
    try {
      await rmdir(lock);
    } catch {
      warning = "配置已写入，未能清理临时锁。请检查目录权限。";
    }
  }
  try {
    const result = await readProject(root);
    return warning ? { ...result, warning } : result;
  } catch {
    return { warning: "项目配置已写入，但未能回读。请刷新后检查。" };
  }
}

// src/rows.mjs
var folderKey = (p) => p.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
function sameEntry(a, b) {
  return !a.git && !b.git && a.name === b.name && folderKey(a.path) === folderKey(b.path) && a.description === b.description && a.hidden === b.hidden;
}

// src/projects.mjs
import path4 from "node:path";
import { realpath as realpath4 } from "node:fs/promises";
import { randomUUID as randomUUID2 } from "node:crypto";

// src/move.mjs
import { constants as constants2 } from "node:fs";
import { access as access2, realpath as realpath3, stat as stat2 } from "node:fs/promises";
import path3 from "node:path";
var pending = /* @__PURE__ */ new Set();
var absolute = (dir) => typeof dir === "string" && path3.isAbsolute(dir) && !/[\0\r\n]/.test(dir) && (process.platform !== "win32" || /^[A-Za-z]:[\\/]/.test(dir));
var same = (left, right) => absolute(left) && absolute(right) && path3.relative(left, right) === "";
var local = (where) => where?.workspaceID == null && absolute(where?.directory);
var busy = ({ time }) => time?.busy != null && (time.idle == null || time.busy > time.idle);
async function rootAt(api, sessionID, from) {
  let root;
  try {
    root = await api.get({ sessionID });
  } catch {
    throw new Error("无法读取当前会话，请刷新后检查。");
  }
  if (root?.id !== sessionID || root.time?.archived != null) throw new Error("当前会话不存在或已归档。");
  if (root.parentID != null) throw new Error("请在主会话操作，不能单独移动子会话。");
  if (!local(root.location)) throw new Error("只支持移动本机工作目录中的会话。");
  if (!same(root.location.directory, from)) throw new Error("会话已切换目录，请刷新后再操作。");
  if (busy(root)) throw new Error("会话正在运行，请等它结束后再移动。");
  return root;
}
async function childrenAt(api, root) {
  const seen = /* @__PURE__ */ new Set([root.id]);
  const ids = [];
  const directory = root.location.directory;
  for (const parentID of seen) {
    let cursor;
    const limit = 100;
    do {
      let page;
      try {
        page = await api.list(cursor ? { cursor, limit } : { parentID, directory, limit });
      } catch {
        throw new Error("无法核对子会话，暂未移动。");
      }
      if (!Array.isArray(page?.data)) throw new Error("无法核对子会话，暂未移动。");
      for (const child of page.data) {
        if (child.parentID !== parentID || seen.has(child.id) || !local(child.location)) continue;
        if (!same(child.location.directory, directory)) continue;
        if (busy(child)) throw new Error("有子会话正在运行，请等它结束后再移动。");
        seen.add(child.id);
        ids.push(child.id);
      }
      const next = page.cursor?.next;
      if (next && next === cursor) throw new Error("子会话列表发生变化，请刷新后重试。");
      cursor = page.data.length === limit ? next : void 0;
    } while (cursor);
  }
  return ids;
}
async function destination(from, to) {
  if (!absolute(to)) throw new Error("请选择本机的完整目标目录。");
  let source, target;
  try {
    source = await realpath3(from);
    target = await realpath3(to);
    if (!absolute(target) || !(await stat2(target)).isDirectory()) throw new Error();
    await access2(target, constants2.R_OK);
  } catch {
    throw new Error("原目录或目标目录已失效、不可读或不在本机。");
  }
  if (same(source, target)) throw new Error("目标目录与当前目录相同。");
  return target;
}
async function verify(api, id, directory) {
  try {
    const current = await api.get({ sessionID: id });
    if (current?.id !== id || !local(current.location)) return false;
    return same(current.location.directory, directory);
  } catch {
    return false;
  }
}
async function moveCurrent(ctx, { sessionID, from, to }) {
  if (typeof sessionID !== "string" || !sessionID.trim()) throw new Error("请先打开已有的主会话。");
  if (!local(ctx.location) || !same(ctx.location.directory, from)) {
    throw new Error("本机项目位置已变化，请重新打开资源文件夹。");
  }
  if (pending.has(sessionID)) throw new Error("正在移动当前会话，请勿重复操作。");
  pending.add(sessionID);
  try {
    const api = ctx.session;
    const root = await rootAt(api, sessionID, from);
    const directory = await destination(from, to);
    const children = await childrenAt(api, root);
    await rootAt(api, sessionID, from);
    let failed = false;
    try {
      await api.move({ sessionID, directory });
    } catch {
      failed = true;
    }
    if (!await verify(api, sessionID, directory)) {
      throw new Error("未确认当前会话已移至目标目录，请先刷新核对，避免重复移动。");
    }
    for (const id of children) {
      if (!await verify(api, id, directory)) {
        throw Object.assign(new Error("主会话已移动，部分子会话未确认跟随，请检查。"), {
          moved: true,
          directory
        });
      }
    }
    if (failed) {
      throw Object.assign(new Error("已确认主会话位置变更，但移动过程中出现异常，请核对关联会话。"), {
        moved: true,
        directory
      });
    }
    return { moved: true, directory };
  } finally {
    pending.delete(sessionID);
  }
}

// src/projects.mjs
var key = "projects";
var slot = Symbol.for(ID + "/location-coordinator");
var coordinator = globalThis[slot] ??= { views: /* @__PURE__ */ new Set(), tail: Promise.resolve() };
var { views } = coordinator;
var stale = () => new Error("项目已在其他窗口更改，请刷新后重试。");
var same2 = (a, b) => keyOf(a) === keyOf(b);
function exclusive(ctx, fn) {
  if (ctx.location.workspaceID != null) return Promise.reject(Error("远程工作区不能修改本地项目。"));
  const next = coordinator.tail.then(fn);
  coordinator.tail = next.then(
    () => {
    },
    () => {
    }
  );
  return next;
}
function observe(ctx, root, sync) {
  if (ctx.location.workspaceID != null) return () => {
  };
  const view = { root, sync, read: async () => (await ctx.reference.list()).data };
  views.add(view);
  return () => views.delete(view);
}
async function readBook(ctx) {
  if (ctx.location.workspaceID != null) return { items: [] };
  const data = await ctx.storage.get(key);
  if (data == null) return { items: [] };
  if (!Array.isArray(data.items) || data.items.some(
    (g) => ![g?.id, g?.revision, g?.name].every((value) => typeof value === "string" && value.trim()) || !Array.isArray(g.folders) || !g.folders.length || g.folders.some(
      (r) => typeof r?.name !== "string" || !r.name || typeof r.path !== "string" || !path4.isAbsolute(r.path) || typeof r.description !== "string" || typeof r.hidden !== "boolean"
    )
  )) {
    throw Error("本地项目清单格式有误，已停止写入并保留原数据。");
  }
  return data;
}
function lookup(book, root) {
  return book.items.find((item) => same2(item.folders[0].path, root));
}
function projectInfo(item) {
  return { id: item.id, name: item.name, folders: item.folders.map(rowData), revision: item.revision };
}
var catalog = (book) => ({ projects: book.items.map(projectInfo) });
function existing(book, req) {
  const g = book.items.find((p) => p.id === req.id);
  if (!g || g.revision !== req.revision) throw stale();
  return g;
}
function checkScope(ctx) {
  if (ctx.location.workspaceID != null) throw Error("请连接本机的 OpenCode 服务。");
}
async function publish(ctx, before, next, roots) {
  if (digest(await readBook(ctx)) !== digest(before)) throw stale();
  await ctx.storage.set(key, next);
  try {
    const refreshed = await readBook(ctx);
    if (digest(next) !== digest(refreshed)) return "项目清单刚刚又有变化，请刷新后核对。";
    const affected = Array.from(views).filter((v) => roots.some((dir) => same2(dir, v.root)));
    const results = await Promise.allSettled(affected.map((v) => v.sync(refreshed)));
    if (results.some((r) => r.status === "rejected"))
      return "项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。";
    return "";
  } catch {
    return "项目已保存，部分目录暂未刷新，请重开项目或执行 /reload。";
  }
}
function projects(ctx, root, snapshot2) {
  async function put(req) {
    const book = await readBook(ctx);
    if (!req.id && req.revision) throw stale();
    const prev = req.id ? existing(book, req) : null;
    const name = req.name.trim();
    if (!name || /[\x00-\x1f\x7f]/.test(name)) throw Error("请填写有效的项目名称。");
    if (book.items.some((g) => g.id !== req.id && g.name.toLowerCase() === name.toLowerCase()))
      throw Error("本地项目名称已存在。");
    const primary = req.folders?.[0];
    if (!primary || !path4.isAbsolute(primary.path)) throw Error("请先选择主文件夹。");
    const issue = aliasError(primary.name);
    if (issue) throw Error(issue);
    const status = await inspect(primary.path);
    if (status) throw Error("主文件夹" + status + "，请重新选择。");
    const canonical = await realpath4(primary.path);
    if (!same2(canonical, root)) throw Error("主文件夹与当前项目位置不符，请选择实际路径后重试。");
    const owner = lookup(book, canonical);
    if (owner && owner.id !== req.id) throw Error("此主目录已归属「" + owner.name + "」，请直接编辑该项目。");
    const state = await snapshot2();
    const shared = [...state.project.entries, ...state.inherited];
    const external = shared.filter(
      (r) => !req.folders.slice(1).some(
        (f) => !r.git && r.name === f.name && same2(r.path, f.path) && r.description === f.description && r.hidden === f.hidden
      )
    );
    const refs = await validate(
      req.folders.slice(1),
      prev?.folders ?? [],
      external,
      [...state.project.reserved, primary.name],
      canonical
    );
    const item = {
      id: prev?.id ?? randomUUID2(),
      revision: randomUUID2(),
      name,
      folders: [{ ...rowData(primary), path: canonical }, ...refs]
    };
    const next = {
      items: prev ? book.items.map((g) => g.id === prev.id ? item : g) : [...book.items, item]
    };
    const previous = prev?.folders[0].path;
    const warning = await publish(ctx, book, next, previous ? [canonical, previous] : [canonical]);
    const response = { ...catalog(next), group: projectInfo(item), warning };
    try {
      const live = new Map((await ctx.reference.list()).data.map((r) => [r.name, r]));
      if (!refs.every((r) => sameSource(r, live.get(r.name))))
        response.warning = "已保存，请检查同名引用或执行 /reload 重新加载。";
    } catch {
      response.warning = "已保存，但无法确认引用是否刷新，请重新打开项目。";
    }
    return response;
  }
  async function forget(req) {
    const book = await readBook(ctx);
    const group = existing(book, req);
    const next = { items: book.items.filter((g) => g.id !== req.id) };
    const warning = await publish(ctx, book, next, [group.folders[0].path]);
    return { ...catalog(next), warning };
  }
  async function switchSession(req) {
    const book = await readBook(ctx);
    const project = existing(book, req);
    const [main, ...others] = project.folders;
    if (!same2(main.path, req.to) || !same2(root, req.from) || !others.some((r) => same2(r.path, req.from)))
      throw Error("当前会话与目标主目录不属于同一项目，请重新选择。");
    const target = Array.from(views).findLast((v) => same2(v.root, main.path));
    if (!target) throw Error("新主目录尚未加载，请打开目标项目后再移动会话。");
    await target.sync(book);
    const live = await target.read();
    if (!views.has(target) || !others.every((f) => live.some((r) => r.name === f.name && sameSource(f, r))))
      throw Error("新主目录的引用尚未生效，未移动当前会话。");
    existing(await readBook(ctx), req);
    return moveCurrent(ctx, req);
  }
  return {
    catalog: async () => {
      checkScope(ctx);
      return catalog(await readBook(ctx));
    },
    put: (req) => exclusive(ctx, () => put(req)),
    forget: (req) => exclusive(ctx, () => forget(req)),
    switchSession: (req) => exclusive(ctx, () => switchSession(req))
  };
}

// src/service.mjs
var message = (e) => e instanceof Error ? e.message : String(e?.message ?? e);
var conflict2 = "资源文件夹列表已经变化，请刷新后再保存。";
async function createManager(ctx) {
  if (ctx.location.workspaceID != null) throw new Error("请连接本机的 OpenCode 服务。");
  const root = path5.resolve(ctx.location.directory);
  const references = (book) => lookup(book, root)?.folders.slice(1) ?? [];
  let local2 = references(await readBook(ctx));
  let needsReload = false;
  async function reload() {
    needsReload = true;
    await ctx.reference.reload();
    needsReload = false;
  }
  await ctx.reference.transform((editor) => {
    for (const row2 of local2) {
      if (editor.get(row2.name)) continue;
      editor.add(row2.name, {
        type: "local",
        path: row2.path,
        ...row2.description ? { description: row2.description } : {},
        ...row2.hidden ? { hidden: true } : {}
      });
    }
  });
  const live = async () => (await ctx.reference.list()).data;
  async function synchronize(book) {
    const actual = references(book);
    if (needsReload || digest(actual) !== digest(local2)) {
      local2 = actual;
      await reload();
    }
  }
  const dispose = observe(ctx, root, synchronize);
  async function snapshot2() {
    const book = await readBook(ctx);
    const group = lookup(book, root);
    await synchronize(book);
    let project;
    let projectError = "";
    try {
      project = await readProject(root);
    } catch (err) {
      projectError = message(err);
      project = { revision: "", file: "", entries: [], reserved: [] };
    }
    const refs = await live();
    const active = new Map(refs.map((r) => [r.name, r]));
    const matched = /* @__PURE__ */ new Set();
    async function decorate(rows) {
      return Promise.all(
        rows.map(async (row2) => {
          const exists = sameSource(row2, active.get(row2.name));
          if (exists) matched.add(row2.name);
          return {
            ...row2,
            status: network(row2.path) ? "网络路径未自动检测" : await inspect(row2.path),
            active: exists
          };
        })
      );
    }
    const localEntries = await decorate(local2);
    const projectEntries = await decorate(project.entries);
    const inherited = refs.filter((r) => !matched.has(r.name)).map((r) => ({
      name: r.name,
      path: r.path,
      description: r.description ?? "",
      hidden: !!r.hidden,
      git: r.source.type === "git"
    }));
    return {
      root,
      rootStatus: await inspect(root),
      group: group ? projectInfo(group) : null,
      local: { entries: localEntries },
      project: { ...project, entries: projectEntries, error: projectError },
      inherited
    };
  }
  async function save({ root: requested, scope, revision, entries }) {
    if (requested !== root || scope !== "project") throw new Error("项目位置已变化，请重新打开管理窗口。");
    const before = await snapshot2();
    if (before.project.error) throw new Error(before.project.error);
    if (revision !== before.project.revision) throw new Error(conflict2);
    const clean = await validate(
      entries,
      before.project.entries,
      [...before.local.entries.filter((r) => !entries.some((e) => sameEntry(e, r))), ...before.inherited],
      before.project.reserved,
      root
    );
    const saved = await saveProject(root, revision, clean);
    try {
      const oldNames = before.project.entries.filter((row2) => row2.active && ![...clean, ...before.local.entries].some((r) => r.name === row2.name)).map((row2) => row2.name);
      let confirmed = false;
      for (const wait of [0, 80, 170, 300, 500, 800]) {
        if (wait) await delay(wait);
        await reload();
        const refs = new Map((await live()).map((r) => [r.name, r]));
        if (clean.every((r) => sameSource(r, refs.get(r.name))) && !oldNames.some((n) => refs.has(n))) {
          confirmed = true;
          break;
        }
      }
      const state = await snapshot2();
      return {
        state,
        warning: saved.warning || (confirmed ? "" : "已保存，但当前引用与配置还不一致。请刷新检查同名引用，或在输入框执行 /reload。")
      };
    } catch (e) {
      return { warning: "已保存，重新读取失败。请执行 /reload 后重新检查。" + message(e) };
    }
  }
  return {
    list: () => exclusive(ctx, async () => ({ state: await snapshot2() })),
    save: (req) => exclusive(ctx, () => save(req)),
    ...projects(ctx, root, snapshot2),
    dispose
  };
}

// src/server.mjs
var server_default = {
  id: ID,
  async setup(ctx) {
    if (ctx.location.workspaceID != null) return;
    const manager = await createManager(ctx);
    const handler = (method) => async (input) => {
      try {
        return { ok: true, ...await manager[method](input) };
      } catch (error) {
        return {
          ok: false,
          error: error?.message ?? "无法处理资源文件夹，请检查目录和访问权限。",
          ...error?.moved === true ? { moved: true, directory: error.directory } : {}
        };
      }
    };
    try {
      await ctx.rpc.register(
        rpc,
        Object.fromEntries(Object.keys(rpc.methods).map((method) => [method, handler(method)]))
      );
      return () => manager.dispose();
    } catch (error) {
      manager.dispose();
      throw error;
    }
  }
};
export {
  server_default as default
};
