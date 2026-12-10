/*
 * سایت‌بان — مولد کد QR
 * حالت byte، سطح تصحیح خطا L، نسخه ۱ تا ۹ (بدون بلوک اطلاعات نسخه تا ۶، دارای آن از ۷).
 * بدون وابستگی خارجی؛ هم در پیشخوان وردپرس و هم در اپ استفاده می‌شود.
 */
(function (root, factory) {
	if (typeof module === 'object' && module.exports) {
		module.exports = factory();
	} else {
		root.SBQR = factory();
	}
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';

	// گروه‌های بلوک برای سطح L: [تعداد بلوک، تعداد کدواژه داده]
	var TABLE = {
		1: { ec: 7, groups: [[1, 19]], align: [] },
		2: { ec: 10, groups: [[1, 34]], align: [6, 18] },
		3: { ec: 15, groups: [[1, 55]], align: [6, 22] },
		4: { ec: 20, groups: [[1, 80]], align: [6, 26] },
		5: { ec: 26, groups: [[1, 108]], align: [6, 30] },
		6: { ec: 18, groups: [[2, 68]], align: [6, 34] },
		7: { ec: 20, groups: [[2, 78]], align: [6, 22, 38] },
		8: { ec: 24, groups: [[2, 97]], align: [6, 24, 42] },
		9: { ec: 30, groups: [[2, 116]], align: [6, 26, 46] }
	};

	var ECC_L_BITS = 1;

	function dataCodewords(version) {
		var spec = TABLE[version];
		var total = 0;
		for (var i = 0; i < spec.groups.length; i++) {
			total += spec.groups[i][0] * spec.groups[i][1];
		}
		return total;
	}

	function capacityBytes(version) {
		return dataCodewords(version) - 2;
	}

	function pickVersion(byteLength) {
		for (var v = 1; v <= 9; v++) {
			if (byteLength <= capacityBytes(v)) {
				return v;
			}
		}
		return 0;
	}

	/* ---------- GF(256) ---------- */

	function gfMul(x, y) {
		var z = 0;
		for (var i = 7; i >= 0; i--) {
			z = (z << 1) ^ ((z >>> 7) * 0x11d);
			z ^= ((y >>> i) & 1) * x;
		}
		return z & 0xff;
	}

	function rsGenerator(degree) {
		var result = [];
		for (var i = 0; i < degree; i++) {
			result.push(0);
		}
		result[degree - 1] = 1;

		var root = 1;
		for (var d = 0; d < degree; d++) {
			for ( var j = 0; j < degree; j++) {
				result[j] = gfMul(result[j], root);
				if (j + 1 < degree) {
					result[j] ^= result[j + 1];
				}
			}
			root = gfMul(root, 0x02);
		}
		return result;
	}

	function rsRemainder(data, degree) {
		var generator = rsGenerator(degree);
		var result = [];
		for (var i = 0; i < degree; i++) {
			result.push(0);
		}

		for (var k = 0; k < data.length; k++) {
			var factor = data[k] ^ result.shift();
			result.push(0);
			for (var j = 0; j < degree; j++) {
				result[j] ^= gfMul(generator[j], factor);
			}
		}
		return result;
	}

	/* ---------- کدگذاری داده ---------- */

	function toBytes(text) {
		if (typeof TextEncoder !== 'undefined') {
			return Array.prototype.slice.call(new TextEncoder().encode(text));
		}
		// جایگزین ساده برای محیط‌های قدیمی.
		var out = [];
		var encoded = unescape(encodeURIComponent(text));
		for (var i = 0; i < encoded.length; i++) {
			out.push(encoded.charCodeAt(i));
		}
		return out;
	}

	function buildCodewords(bytes, version) {
		var capacity = dataCodewords(version);
		var bits = [];

		function push(value, length) {
			for (var i = length - 1; i >= 0; i--) {
				bits.push((value >>> i) & 1);
			}
		}

		push(0x4, 4); // byte mode
		push(bytes.length, 8);

		for (var i = 0; i < bytes.length; i++) {
			push(bytes[i], 8);
		}

		var maxBits = capacity * 8;
		var terminator = Math.min(4, maxBits - bits.length);
		push(0, terminator);

		while (bits.length % 8 !== 0) {
			bits.push(0);
		}

		var data = [];
		for (var b = 0; b < bits.length; b += 8) {
			var value = 0;
			for (var k = 0; k < 8; k++) {
				value = (value << 1) | bits[b + k];
			}
			data.push(value);
		}

		var pad = [0xec, 0x11];
		var p = 0;
		while (data.length < capacity) {
			data.push(pad[p % 2]);
			p++;
		}

		return data;
	}

	function interleave(data, version) {
		var spec = TABLE[version];
		var blocks = [];
		var offset = 0;

		for (var g = 0; g < spec.groups.length; g++) {
			var count = spec.groups[g][0];
			var size = spec.groups[g][1];
			for (var c = 0; c < count; c++) {
				var chunk = data.slice(offset, offset + size);
				offset += size;
				blocks.push({
					data: chunk,
					ec: rsRemainder(chunk, spec.ec)
				});
			}
		}

		var maxLen = 0;
		var i;
		for (i = 0; i < blocks.length; i++) {
			maxLen = Math.max(maxLen, blocks[i].data.length);
		}

		var result = [];

		for (var d = 0; d < maxLen; d++) {
			for (i = 0; i < blocks.length; i++) {
				if (d < blocks[i].data.length) {
					result.push(blocks[i].data[d]);
				}
			}
		}

		for (var e = 0; e < spec.ec; e++) {
			for (i = 0; i < blocks.length; i++) {
				result.push(blocks[i].ec[e]);
			}
		}

		return result;
	}

	/* ---------- ماتریس ---------- */

	function Matrix(size) {
		this.size = size;
		this.modules = [];
		this.func = [];
		for (var r = 0; r < size; r++) {
			var row = [];
			var frow = [];
			for (var c = 0; c < size; c++) {
				row.push(0);
				frow.push(false);
			}
			this.modules.push(row);
			this.func.push(frow);
		}
	}

	Matrix.prototype.set = function (row, col, dark, isFunction) {
		this.modules[row][col] = dark ? 1 : 0;
		if (isFunction) {
			this.func[row][col] = true;
		}
	};

	function drawFinder(matrix, row, col) {
		var size = matrix.size;
		for (var dy = -4; dy <= 4; dy++) {
			for (var dx = -4; dx <= 4; dx++) {
				var dist = Math.max(Math.abs(dx), Math.abs(dy));
				var r = row + dy;
				var c = col + dx;
				if (r >= 0 && r < size && c >= 0 && c < size) {
					matrix.set(r, c, dist !== 2 && dist !== 4, true);
				}
			}
		}
	}

	function drawAlignment(matrix, row, col) {
		for (var dy = -2; dy <= 2; dy++) {
			for (var dx = -2; dx <= 2; dx++) {
				matrix.set(row + dy, col + dx, Math.max(Math.abs(dx), Math.abs(dy)) !== 1, true);
			}
		}
	}

	function drawFunctionPatterns(matrix, version) {
		var size = matrix.size;
		var i;

		for (i = 0; i < size; i++) {
			matrix.set(6, i, i % 2 === 0, true);
			matrix.set(i, 6, i % 2 === 0, true);
		}

		drawFinder(matrix, 3, 3);
		drawFinder(matrix, 3, size - 4);
		drawFinder(matrix, size - 4, 3);

		var align = TABLE[version].align;
		for (var a = 0; a < align.length; a++) {
			for (var b = 0; b < align.length; b++) {
				var row = align[a];
				var col = align[b];
				var overlaps = (row === 6 && col === 6) ||
					(row === 6 && col === size - 7) ||
					(row === size - 7 && col === 6);
				if (!overlaps) {
					drawAlignment(matrix, row, col);
				}
			}
		}

		drawFormatBits(matrix, 0);
		drawVersionBits(matrix, version);
	}

	function bchFormat(data) {
		var rem = data;
		for (var i = 0; i < 10; i++) {
			rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
		}
		return ((data << 10) | rem) ^ 0x5412;
	}

	function drawFormatBits(matrix, mask) {
		var size = matrix.size;
		var data = (ECC_L_BITS << 3) | mask;
		var bits = bchFormat(data);
		var i;

		function bit(index) {
			return ((bits >>> index) & 1) !== 0;
		}

		for (i = 0; i <= 5; i++) {
			matrix.set(i, 8, bit(i), true);
		}
		matrix.set(7, 8, bit(6), true);
		matrix.set(8, 8, bit(7), true);
		matrix.set(8, 7, bit(8), true);
		for (i = 9; i < 15; i++) {
			matrix.set(8, 14 - i, bit(i), true);
		}

		for (i = 0; i < 8; i++) {
			matrix.set(8, size - 1 - i, bit(i), true);
		}
		for (i = 8; i < 15; i++) {
			matrix.set(size - 15 + i, 8, bit(i), true);
		}

		matrix.set(size - 8, 8, true, true);
	}

	function drawVersionBits(matrix, version) {
		if (version < 7) {
			return;
		}

		var size = matrix.size;
		var rem = version;
		for (var i = 0; i < 12; i++) {
			rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
		}
		var bits = (version << 12) | rem;

		for (var j = 0; j < 18; j++) {
			var bit = ((bits >>> j) & 1) !== 0;
			var a = size - 11 + (j % 3);
			var b = Math.floor(j / 3);
			matrix.set(b, a, bit, true);
			matrix.set(a, b, bit, true);
		}
	}

	function drawCodewords(matrix, codewords) {
		var size = matrix.size;
		var totalBits = codewords.length * 8;
		var index = 0;

		for (var right = size - 1; right >= 1; right -= 2) {
			if (right === 6) {
				right = 5;
			}
			for (var vert = 0; vert < size; vert++) {
				for (var j = 0; j < 2; j++) {
					var col = right - j;
					var upward = ((right + 1) & 2) === 0;
					var row = upward ? size - 1 - vert : vert;
					if (!matrix.func[row][col] && index < totalBits) {
						var byteValue = codewords[index >>> 3];
						matrix.modules[row][col] = (byteValue >>> (7 - (index & 7))) & 1;
						index++;
					}
				}
			}
		}
	}

	function applyMask(matrix, mask) {
		var size = matrix.size;
		for (var row = 0; row < size; row++) {
			for (var col = 0; col < size; col++) {
				if (matrix.func[row][col]) {
					continue;
				}
				var invert;
				switch (mask) {
					case 0: invert = (row + col) % 2 === 0; break;
					case 1: invert = row % 2 === 0; break;
					case 2: invert = col % 3 === 0; break;
					case 3: invert = (row + col) % 3 === 0; break;
					case 4: invert = (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0; break;
					case 5: invert = ((row * col) % 2) + ((row * col) % 3) === 0; break;
					case 6: invert = (((row * col) % 2) + ((row * col) % 3)) % 2 === 0; break;
					default: invert = (((row + col) % 2) + ((row * col) % 3)) % 2 === 0; break;
				}
				if (invert) {
					matrix.modules[row][col] ^= 1;
				}
			}
		}
	}

	function penalty(matrix) {
		var size = matrix.size;
		var score = 0;
		var row;
		var col;

		// قاعده ۱: طول رشته‌های یک‌رنگ
		for (row = 0; row < size; row++) {
			var runColor = -1;
			var runLength = 0;
			for (col = 0; col < size; col++) {
				var value = matrix.modules[row][col];
				if (value === runColor) {
					runLength++;
				} else {
					if (runLength >= 5) {
						score += 3 + (runLength - 5);
					}
					runColor = value;
					runLength = 1;
				}
			}
			if (runLength >= 5) {
				score += 3 + (runLength - 5);
			}
		}

		for (col = 0; col < size; col++) {
			var runColorV = -1;
			var runLengthV = 0;
			for (row = 0; row < size; row++) {
				var valueV = matrix.modules[row][col];
				if (valueV === runColorV) {
					runLengthV++;
				} else {
					if (runLengthV >= 5) {
						score += 3 + (runLengthV - 5);
					}
					runColorV = valueV;
					runLengthV = 1;
				}
			}
			if (runLengthV >= 5) {
				score += 3 + (runLengthV - 5);
			}
		}

		// قاعده ۲: بلوک‌های ۲×۲ هم‌رنگ
		for (row = 0; row < size - 1; row++) {
			for (col = 0; col < size - 1; col++) {
				var a = matrix.modules[row][col];
				if (a === matrix.modules[row][col + 1] && a === matrix.modules[row + 1][col] && a === matrix.modules[row + 1][col + 1]) {
					score += 3;
				}
			}
		}

		// قاعده ۳: الگوی شبیه Finder
		var patternA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
		var patternB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];

		function matches(seq, pattern, start) {
			for (var i = 0; i < 11; i++) {
				if (seq[start + i] !== pattern[i]) {
					return false;
				}
			}
			return true;
		}

		for (row = 0; row < size; row++) {
			for (col = 0; col <= size - 11; col++) {
				var rowSeq = [];
				for (var k = 0; k < 11; k++) {
					rowSeq.push(matrix.modules[row][col + k]);
				}
				if (matches(rowSeq, patternA, 0) || matches(rowSeq, patternB, 0)) {
					score += 40;
				}
			}
		}

		for (col = 0; col < size; col++) {
			for (row = 0; row <= size - 11; row++) {
				var colSeq = [];
				for (var m = 0; m < 11; m++) {
					colSeq.push(matrix.modules[row + m][col]);
				}
				if (matches(colSeq, patternA, 0) || matches(colSeq, patternB, 0)) {
					score += 40;
				}
			}
		}

		// قاعده ۴: تعادل روشن/تیره
		var dark = 0;
		for (row = 0; row < size; row++) {
			for (col = 0; col < size; col++) {
				dark += matrix.modules[row][col];
			}
		}
		var total = size * size;
		var percent = (dark * 100) / total;
		score += Math.floor(Math.abs(percent - 50) / 5) * 10;

		return score;
	}

	/**
	 * ساخت ماتریس QR.
	 * @param {string} text متن.
	 * @param {number} [forcedMask] ماسک اجباری (برای تست).
	 * @param {number} [forcedVersion] نسخه اجباری (برای تست).
	 * @returns {{size:number, modules:number[][], version:number, mask:number}}
	 */
	function matrix(text, forcedMask, forcedVersion) {
		var bytes = toBytes(String(text));
		var version = forcedVersion || pickVersion(bytes.length);

		if (!version) {
			throw new Error('متن برای QR طولانی است.');
		}

		if (bytes.length > capacityBytes(version)) {
			throw new Error('متن برای این نسخه طولانی است.');
		}

		var size = 17 + 4 * version;
		var codewords = interleave(buildCodewords(bytes, version), version);

		var best = null;

		var masks = typeof forcedMask === 'number' ? [forcedMask] : [0, 1, 2, 3, 4, 5, 6, 7];

		for (var i = 0; i < masks.length; i++) {
			var candidate = new Matrix(size);
			drawFunctionPatterns(candidate, version);
			drawCodewords(candidate, codewords);
			applyMask(candidate, masks[i]);
			drawFormatBits(candidate, masks[i]);

			var score = penalty(candidate);

			if (!best || score < best.score) {
				best = { matrix: candidate, mask: masks[i], score: score };
			}
		}

		return {
			size: size,
			modules: best.matrix.modules,
			version: version,
			mask: best.mask
		};
	}

	/**
	 * رندر SVG در یک عنصر.
	 * @param {Element} el عنصر مقصد.
	 * @param {string} text متن.
	 * @param {Object} [options] گزینه‌ها.
	 */
	function render(el, text, options) {
		if (!el) {
			return null;
		}

		var opts = options || {};
		var quiet = typeof opts.quiet === 'number' ? opts.quiet : 4;
		var dark = opts.dark || '#0f172a';
		var light = opts.light || '#ffffff';

		var data;
		try {
			data = matrix(text);
		} catch (error) {
			el.textContent = 'ساخت QR ممکن نشد: ' + error.message;
			return null;
		}

		var total = data.size + quiet * 2;
		var parts = [];
		parts.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="QR">');
		parts.push('<rect width="100%" height="100%" fill="' + light + '"/>');

		for (var row = 0; row < data.size; row++) {
			var col = 0;
			while (col < data.size) {
				if (data.modules[row][col]) {
					var start = col;
					while (col < data.size && data.modules[row][col]) {
						col++;
					}
					parts.push('<rect x="' + (start + quiet) + '" y="' + (row + quiet) + '" width="' + (col - start) + '" height="1" fill="' + dark + '"/>');
				} else {
					col++;
				}
			}
		}

		parts.push('</svg>');
		el.innerHTML = parts.join('');
		return data;
	}

	return {
		matrix: matrix,
		render: render,
		capacity: capacityBytes,
		pickVersion: pickVersion
	};
});
