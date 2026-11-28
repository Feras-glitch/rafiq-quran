/* Minimal QR Code encoder (byte mode, ISO/IEC 18004), written for this project so short teacher reviews can travel as a picture instead of a file.
   No dependencies. Output: a square boolean matrix. Verified by round-trip decoding in tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RQQr = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const ECC_CODEWORDS_PER_BLOCK = {
    L: [
      -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30,
      30, 30, 30, 30, 30, 30, 30
    ],
    M: [
      -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
      28, 28, 28, 28, 28, 28, 28, 28
    ],
    Q: [
      -1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30,
      30, 30, 30, 30, 30, 30, 30, 30
    ],
    H: [
      -1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
      30, 30, 30, 30, 30, 30, 30, 30
    ]
  };
  const NUM_ERROR_CORRECTION_BLOCKS = {
    L: [
      -1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22,
      24, 25
    ],
    M: [
      -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40,
      43, 45, 47, 49
    ],
    Q: [
      -1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53,
      56, 59, 62, 65, 68
    ],
    H: [
      -1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63,
      66, 70, 74, 77, 81
    ]
  };
  const ECL_BITS = { L: 1, M: 0, Q: 3, H: 2 };
  function rawDataModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const n = Math.floor(ver / 7) + 2;
      r -= (25 * n - 10) * n - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  function dataCodewords(ver, ecl) {
    return Math.floor(rawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ecl][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl][ver];
  }
  function countBits(ver) {
    return ver <= 9 ? 8 : 16;
  }
  function byteCapacity(ver, ecl) {
    return Math.floor((dataCodewords(ver, ecl) * 8 - 4 - countBits(ver)) / 8);
  }
  // Galois field GF(2^8) with the QR primitive polynomial 0x11D.
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
  }
  function rsDivisor(degree) {
    const r = new Uint8Array(degree);
    r[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        r[j] = gfMul(r[j], root);
        if (j + 1 < degree) r[j] ^= r[j + 1];
      }
      root = gfMul(root, 2);
    }
    return r;
  }
  function rsRemainder(data, div) {
    const r = new Uint8Array(div.length);
    for (const b of data) {
      const f = b ^ r[0];
      r.copyWithin(0, 1);
      r[r.length - 1] = 0;
      for (let i = 0; i < div.length; i++) r[i] ^= gfMul(div[i], f);
    }
    return r;
  }
  function alignmentPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2,
      size = ver * 4 + 17,
      step = ver === 32 ? 26 : Math.ceil((size - 13) / (2 * n - 2)) * 2,
      out = [6];
    for (let p = size - 7; out.length < n; p -= step) out.splice(1, 0, p);
    return out;
  }
  function encodeBytes(bytes, ecl = 'L', minVersion = 1, forceMask = null) {
    let ver = minVersion;
    while (ver <= 40 && byteCapacity(ver, ecl) < bytes.length) ver++;
    if (ver > 40) throw Error('البيانات أكبر من سعة رمز QR.');
    const bits = [];
    const push = (v, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1);
    };
    push(4, 4);
    push(bytes.length, countBits(ver));
    for (const b of bytes) push(b, 8);
    const capacity = dataCodewords(ver, ecl) * 8;
    push(0, Math.min(4, capacity - bits.length));
    while (bits.length % 8) bits.push(0);
    for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) push(pad, 8);
    const data = new Uint8Array(bits.length / 8);
    for (let i = 0; i < bits.length; i++) data[i >>> 3] |= bits[i] << (7 - (i & 7));
    // Split into blocks, append ECC, interleave.
    const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecl][ver],
      blockEcc = ECC_CODEWORDS_PER_BLOCK[ecl][ver],
      raw = Math.floor(rawDataModules(ver) / 8),
      numShort = numBlocks - (raw % numBlocks),
      shortLen = Math.floor(raw / numBlocks);
    const blocks = [],
      div = rsDivisor(blockEcc);
    let k = 0;
    for (let i = 0; i < numBlocks; i++) {
      const len = shortLen - blockEcc + (i < numShort ? 0 : 1),
        dat = data.slice(k, k + len);
      k += len;
      const ecc = rsRemainder(dat, div);
      const block = new Uint8Array(shortLen + 1);
      block.set(dat);
      if (i < numShort) block[shortLen - blockEcc] = 0;
      block.set(ecc, shortLen + 1 - blockEcc);
      blocks.push({ block, len });
    }
    const result = [];
    for (let i = 0; i < shortLen + 1; i++)
      for (let j = 0; j < numBlocks; j++) {
        if (i !== shortLen - blockEcc || j >= numShort) result.push(blocks[j].block[i]);
      }
    const size = ver * 4 + 17,
      modules = Array.from({ length: size }, () => new Array(size).fill(false)),
      isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => {
      modules[y][x] = dark;
      isFunction[y][x] = true;
    };
    for (let i = 0; i < size; i++) {
      set(6, i, i % 2 === 0);
      set(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++)
        for (let dx = -4; dx <= 4; dx++) {
          const d = Math.max(Math.abs(dx), Math.abs(dy)),
            x = cx + dx,
            y = cy + dy;
          if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    const ap = alignmentPositions(ver);
    for (let i = 0; i < ap.length; i++)
      for (let j = 0; j < ap.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) set(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    function drawFormat(mask) {
      const d = (ECL_BITS[ecl] << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const b = ((d << 10) | rem) ^ 0x5412;
      const bit = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6));
      set(8, 8, bit(7));
      set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const b = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((b >>> i) & 1) === 1,
          a = size - 11 + (i % 3),
          c = Math.floor(i / 3);
        set(a, c, bit);
        set(c, a, bit);
      }
    }
    // Data placement in the zigzag.
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++)
        for (let j = 0; j < 2; j++) {
          const x = right - j,
            upward = ((right + 1) & 2) === 0,
            y = upward ? size - 1 - vert : vert;
          if (!isFunction[y][x] && i < result.length * 8) {
            modules[y][x] = ((result[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
            i++;
          }
        }
    }
    // Choose the mask with the lowest penalty.
    const maskFn = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x, y) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
    ];
    const apply = m => {
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) if (!isFunction[y][x] && maskFn[m](x, y)) modules[y][x] = !modules[y][x];
    };
    function penalty() {
      let p = 0;
      const dark = modules.flat().filter(Boolean).length;
      for (let y = 0; y < size; y++) {
        let run = 1;
        for (let x = 1; x < size; x++) {
          if (modules[y][x] === modules[y][x - 1]) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else run = 1;
        }
      }
      for (let x = 0; x < size; x++) {
        let run = 1;
        for (let y = 1; y < size; y++) {
          if (modules[y][x] === modules[y - 1][x]) {
            run++;
            if (run === 5) p += 3;
            else if (run > 5) p++;
          } else run = 1;
        }
      }
      for (let y = 0; y < size - 1; y++)
        for (let x = 0; x < size - 1; x++) {
          const c = modules[y][x];
          if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) p += 3;
        }
      const pat = [true, false, true, true, true, false, true];
      const hasPat = (get, n) => {
        for (let s = 0; s + 7 <= n; s++) {
          let ok = true;
          for (let k = 0; k < 7; k++)
            if (get(s + k) !== pat[k]) {
              ok = false;
              break;
            }
          if (ok) {
            const before = s >= 4 && [0, 1, 2, 3].every(k => !get(s - 1 - k)),
              after = s + 7 + 4 <= n && [0, 1, 2, 3].every(k => !get(s + 7 + k));
            if (before || after) p += 40;
          }
        }
      };
      for (let y = 0; y < size; y++) hasPat(x => modules[y][x], size);
      for (let x = 0; x < size; x++) hasPat(y => modules[y][x], size);
      const total = size * size,
        kk = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      p += kk * 10;
      return p;
    }
    let best = 0,
      bestP = Infinity;
    for (let m = 0; m < 8; m++) {
      apply(m);
      drawFormat(m);
      const p = penalty();
      if (p < bestP) {
        bestP = p;
        best = m;
      }
      apply(m);
    }
    if (Number.isInteger(forceMask)) best = forceMask;
    apply(best);
    drawFormat(best);
    return { version: ver, size, modules, mask: best, ecl };
  }
  function encodeText(text, ecl = 'L') {
    return encodeBytes(new TextEncoder().encode(text), ecl);
  }
  function toSvg(code, { scale = 4, margin = 4, dark = '#000', light = '#fff' } = {}) {
    const s = code.size + margin * 2;
    let d = '';
    for (let y = 0; y < code.size; y++)
      for (let x = 0; x < code.size; x++) if (code.modules[y][x]) d += `M${x + margin} ${y + margin}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" width="${s * scale}" height="${s * scale}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }
  return { encodeBytes, encodeText, toSvg, byteCapacity, alignmentPositions };
});
