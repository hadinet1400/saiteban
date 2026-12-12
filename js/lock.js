/* سایت‌بان — قفل اپ: پین، الگو و بیومتریک */
(function (global) {
	'use strict';

	var ITER = 150000;

	var Lock = {};

	/* ---------- ابزار رمز ---------- */

	function hexToBytes(text) {
		var clean = String(text).replace(/[^0-9a-f]/gi, '');
		var bytes = new Uint8Array(clean.length / 2);
		for (var i = 0; i < bytes.length; i++) {
			bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
		}
		return bytes;
	}

	function toHex(buffer) {
		var bytes = new Uint8Array(buffer);
		var out = '';
		for (var i = 0; i < bytes.length; i++) {
			out += ('0' + bytes[i].toString(16)).slice(-2);
		}
		return out;
	}

	function randomHex(bytes) {
		var arr = new Uint8Array(bytes);

		if (global.crypto && global.crypto.getRandomValues) {
			global.crypto.getRandomValues(arr);
		} else {
			for (var i = 0; i < bytes; i++) {
				arr[i] = Math.floor(Math.random() * 256);
			}
		}

		return toHex(arr.buffer);
	}

	function fallbackHash(text, salt) {
		var hash = 2166136261;
		var input = text + '|' + salt;

		for (var i = 0; i < input.length; i++) {
			hash ^= input.charCodeAt(i);
			hash = Math.imul(hash, 16777619) >>> 0;
		}

		return ('00000000' + hash.toString(16)).slice(-8).repeat(4);
	}

	/**
	 * مشتق‌کردن کلید از پین/الگو.
	 * اگر WebCrypto در دسترس باشد PBKDF2 و در غیر این صورت تابع جایگزین
	 * استفاده می‌شود؛ روش استفاده‌شده برگردانده می‌شود تا هنگام بررسی،
	 * دقیقاً همان روش به کار برود.
	 *
	 * @param {string} secret راز.
	 * @param {string} saltHex نمک.
	 * @param {number} [iterations] تعداد دور.
	 * @param {string} [forceMethod] روش اجباری: subtle یا fallback.
	 * @returns {Promise<{hash:string, method:string}>}
	 */
	async function derive(secret, saltHex, iterations, forceMethod) {
		var rounds = iterations || ITER;
		var canSubtle = !!(global.crypto && global.crypto.subtle);

		if (forceMethod !== 'fallback' && canSubtle) {
			try {
				var key = await global.crypto.subtle.importKey(
					'raw',
					new TextEncoder().encode(secret),
					'PBKDF2',
					false,
					['deriveBits']
				);

				var bits = await global.crypto.subtle.deriveBits(
					{ name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: rounds, hash: 'SHA-256' },
					key,
					256
				);

				return { hash: toHex(bits), method: 'subtle' };
			} catch (error) {
				// بعضی WebViewها PBKDF2 را پشتیبانی نمی‌کنند؛ به جایگزین می‌رویم.
				if (forceMethod === 'subtle') {
					throw error;
				}
			}
		}

		return { hash: fallbackHash(secret, saltHex), method: 'fallback' };
	}

	Lock.canCrypto = function () {
		return !!(global.crypto && global.crypto.subtle);
	};

	/* ---------- ساخت قفل ---------- */

	/**
	 * ساخت بدنه قفل با هش ذخیره‌شده.
	 *
	 * @param {string} type نوع.
	 * @param {string} secret راز.
	 * @param {number} length طول.
	 * @returns {Promise<object>}
	 */
	async function buildLock(type, secret, length) {
		var salt = randomHex(16);
		var result = await derive(secret, salt);

		return {
			type: type,
			salt: salt,
			hash: result.hash,
			method: result.method,
			iter: ITER,
			len: length,
			credId: '',
			native: 0,
			timeout: 60,
			fails: 0,
			until: 0
		};
	}

	/**
	 * ذخیره قفل پین.
	 *
	 * @param {string} pin پین.
	 * @returns {Promise<object>}
	 */
	Lock.makePin = function (pin) {
		return buildLock('pin', 'pin:' + pin, String(pin).length);
	};

	/**
	 * ذخیره قفل الگو.
	 *
	 * @param {number[]} seq ترتیب گره‌ها.
	 * @returns {Promise<object>}
	 */
	Lock.makePattern = function (seq) {
		return buildLock('pattern', 'pattern:' + seq.join(''), seq.length);
	};

	/**
	 * ساخت قفل بیومتریک با پین پشتیبان.
	 *
	 * @param {string} pin پین پشتیبان.
	 * @param {boolean} [native] استفاده از بیومتریک بومی اندروید.
	 * @returns {Promise<object>}
	 */
	Lock.makeBio = async function (pin, native) {
		var lock = await Lock.makePin(pin);
		lock.type = 'bio';
		lock.native = native ? 1 : 0;
		return lock;
	};

	/**
	 * بررسی یک راز در برابر قفل.
	 * ابتدا با روش ذخیره‌شده و سپس با روش دیگر تلاش می‌کند تا اگر
	 * دسترسی WebCrypto بین دو اجرا تغییر کند، کاربر بیرون نماند.
	 *
	 * @param {object} lock قفل.
	 * @param {string} secret راز.
	 * @returns {Promise<{ok:boolean, migrated:object|null}>}
	 */
	async function verify(lock, secret) {
		var iterations = lock.iter || ITER;
		var order = lock.method === 'fallback' ? ['fallback', 'subtle'] : ['subtle', 'fallback'];
		var lastError = null;

		for (var i = 0; i < order.length; i++) {
			try {
				var result = await derive(secret, lock.salt, iterations, order[i]);

				if (result.hash === lock.hash) {
					var migrated = null;

					if (lock.method !== result.method) {
						migrated = Object.assign({}, lock, { method: result.method });
					}

					return { ok: true, migrated: migrated };
				}
			} catch (error) {
				lastError = error;
			}
		}

		if (lastError) {
			throw lastError;
		}

		return { ok: false, migrated: null };
	}

	/**
	 * بررسی پین.
	 *
	 * @param {object} lock قفل.
	 * @param {string} pin ورودی.
	 * @returns {Promise<boolean>}
	 */
	/**
	 * آیکون قفل: نام برداری یا ایموجی قدیمی.
	 *
	 * @param {string} name نام.
	 * @param {string} fallback ایموجی پیش‌فرض.
	 * @returns {string} HTML.
	 */
	function lockIcon(name, fallback) {
		if (name && typeof global.Icons !== 'undefined' && global.Icons.has(name)) {
			return global.Icons.svg(name, 30);
		}

		return name && !global.Icons ? name : fallback;
	}

	Lock.checkPin = async function (lock, pin) {
		var result = await verify(lock, 'pin:' + pin);

		if (result.ok && result.migrated) {
			Store.setLock(result.migrated);
		}

		return result.ok;
	};

	/**
	 * بررسی الگو.
	 *
	 * @param {object} lock قفل.
	 * @param {number[]} seq ورودی.
	 * @returns {Promise<boolean>}
	 */
	Lock.checkPattern = async function (lock, seq) {
		var result = await verify(lock, 'pattern:' + seq.join(''));

		if (result.ok && result.migrated) {
			Store.setLock(result.migrated);
		}

		return result.ok;
	};

	/**
	 * آزمون خودکار قفل (برای عیب‌یابی).
	 *
	 * @returns {Promise<object>}
	 */
	Lock.selfTest = async function () {
		var report = { crypto: Lock.canCrypto(), method: 'unknown', ok: false, error: '' };

		try {
			var lock = await Lock.makePin('1234');
			report.method = lock.method;
			report.ok = await Lock.checkPin(lock, '1234');
		} catch (error) {
			report.error = error && error.message ? error.message : String(error);
		}

		return report;
	};

	/* ---------- بیومتریک ---------- */

	/**
	 * پل بومی اندروید (اگر اپ داخل APK اجرا شود).
	 *
	 * @returns {object|null}
	 */
	function nativeBridge() {
		return global.SitebanNative && typeof global.SitebanNative === 'object' ? global.SitebanNative : null;
	}

	Lock.hasNativeBridge = function () {
		return !!nativeBridge();
	};

	/**
	 * آیا اثر انگشت/چهره در این دستگاه هست.
	 * @returns {Promise<boolean>}
	 */
	Lock.bioSupported = async function () {
		var bridge = nativeBridge();

		if (bridge && typeof bridge.hasBiometric === 'function') {
			try {
				return String(bridge.hasBiometric()) === '1';
			} catch (error) {
				return false;
			}
		}

		if (!global.PublicKeyCredential || !navigator.credentials) {
			return false;
		}

		try {
			if (typeof global.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
				return await global.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
			}
		} catch (error) {
			return false;
		}

		return false;
	};

	/* ---------- WebAuthn ---------- */

	function b64urlToBytes(value) {
		var text = String(value).replace(/-/g, '+').replace(/_/g, '/');
		while (text.length % 4) {
			text += '=';
		}
		var raw = atob(text);
		var bytes = new Uint8Array(raw.length);
		for (var i = 0; i < raw.length; i++) {
			bytes[i] = raw.charCodeAt(i);
		}
		return bytes;
	}

	function bytesToB64url(buffer) {
		var bytes = new Uint8Array(buffer);
		var text = '';
		for (var i = 0; i < bytes.length; i++) {
			text += String.fromCharCode(bytes[i]);
		}
		return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}

	/**
	 * ثبت اثر انگشت/چهره در مرورگر (WebAuthn).
	 * @returns {Promise<string>} شناسه اعتبارنامه.
	 */
	Lock.registerBio = async function () {
		var challenge = new Uint8Array(32);
		global.crypto.getRandomValues(challenge);

		var userId = new Uint8Array(16);
		global.crypto.getRandomValues(userId);

		var credential = await navigator.credentials.create({
			publicKey: {
				challenge: challenge,
				rp: { name: 'سایت‌بان', id: location.hostname },
				user: {
					id: userId,
					name: 'siteban-user',
					displayName: 'سایت‌بان'
				},
				pubKeyCredParams: [
					{ type: 'public-key', alg: -7 },
					{ type: 'public-key', alg: -257 }
				],
				authenticatorSelection: {
					authenticatorAttachment: 'platform',
					userVerification: 'required',
					residentKey: 'preferred'
				},
				timeout: 60000,
				attestation: 'none'
			}
		});

		if (!credential || !credential.rawId) {
			throw new Error('ثبت بیومتریک انجام نشد.');
		}

		return bytesToB64url(credential.rawId);
	};

	/* ---------- اثر انگشت بومی اندروید ---------- */

	var nativeCallbacks = {};
	var nativeSeq = 0;

	global.__sbBioResult = function (id, ok, message) {
		var entry = nativeCallbacks[id];

		if (!entry) {
			return;
		}

		delete nativeCallbacks[id];

		if (ok) {
			entry.resolve(true);
		} else {
			entry.reject(new Error(message || 'تأیید انجام نشد.'));
		}
	};

	/**
	 * درخواست تأیید اثر انگشت/چهره از سیستم‌عامل.
	 * @returns {Promise<boolean>}
	 */
	Lock.verifyNativeBio = function () {
		var bridge = nativeBridge();

		if (!bridge || typeof bridge.prompt !== 'function') {
			return Promise.reject(new Error('اثر انگشت در این نسخه در دسترس نیست.'));
		}

		return new Promise(function (resolve, reject) {
			nativeSeq += 1;
			var id = 'bio' + Date.now() + nativeSeq;

			nativeCallbacks[id] = { resolve: resolve, reject: reject };

			setTimeout(function () {
				if (nativeCallbacks[id]) {
					delete nativeCallbacks[id];
					reject(new Error('زمان تأیید تمام شد.'));
				}
			}, 90000);

			try {
				bridge.prompt(id);
			} catch (error) {
				delete nativeCallbacks[id];
				reject(error);
			}
		});
	};

	/**
	 * تأیید بیومتریک (بومی یا WebAuthn).
	 *
	 * @param {object} lock قفل.
	 * @returns {Promise<boolean>}
	 */
	Lock.verifyBio = async function (lock) {
		if (nativeBridge() && (lock.native || !lock.credId)) {
			return Lock.verifyNativeBio();
		}

		var challenge = new Uint8Array(32);
		global.crypto.getRandomValues(challenge);

		var options = {
			publicKey: {
				challenge: challenge,
				userVerification: 'required',
				timeout: 60000
			}
		};

		if (lock.credId) {
			options.publicKey.allowCredentials = [{ id: b64urlToBytes(lock.credId), type: 'public-key' }];
		}

		var assertion = await navigator.credentials.get(options);
		return !!assertion;
	};

	/* ---------- محدودیت تلاش ---------- */

	Lock.delayFor = function (fails) {
		if (fails < 3) {
			return 0;
		}
		if (fails < 5) {
			return 5;
		}
		if (fails < 7) {
			return 30;
		}
		if (fails < 10) {
			return 120;
		}
		return 300;
	};

	Lock.registerFailure = function () {
		var lock = Store.lock();
		lock.fails = (lock.fails || 0) + 1;
		var delay = Lock.delayFor(lock.fails);
		lock.until = delay ? Date.now() + delay * 1000 : 0;
		Store.setLock(lock);
		return { fails: lock.fails, delay: delay, until: lock.until };
	};

	Lock.resetFailures = function () {
		var lock = Store.lock();
		if (lock.fails || lock.until) {
			lock.fails = 0;
			lock.until = 0;
			Store.setLock(lock);
		}
	};

	Lock.blockedUntil = function () {
		var lock = Store.lock();
		return Math.max(0, (lock.until || 0) - Date.now());
	};

	/* ================= رابط کاربری ================== */

	function pad(value) {
		return value < 10 ? '0' + value : String(value);
	}

	/**
	 * صفحه پین.
	 * @param {HTMLElement} root مقصد.
	 * @param {object} opts گزینه‌ها.
	 */
	Lock.renderPinPad = function (root, opts) {
		var length = opts.length || 6;
		var min = opts.min || length;
		var allowConfirm = !!opts.confirm;
		var value = '';
		var disabled = false;

		root.innerHTML =
			'<div class="lock-body">' +
			'<div class="lock-head">' +
			'<div class="lock-avatar">' + lockIcon(opts.icon, '🔒') + '</div>' +
			'<h2>' + UI.esc(opts.title || 'رمز را وارد کنید') + '</h2>' +
			(opts.subtitle ? '<p class="lock-sub">' + UI.esc(opts.subtitle) + '</p>' : '') +
			'</div>' +
			'<div class="pin-dots" data-dots></div>' +
			'<div class="pin-error" data-error></div>' +
			'<div class="pin-pad" data-pad>' +
			[1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
				return '<button type="button" data-key="' + n + '">' + UI.num(n) + '</button>';
			}).join('') +
			'<button type="button" class="pin-fn" data-bio aria-label="تأیید با اثر انگشت" ' + (opts.bio ? '' : 'hidden') + '>' +
			(typeof global.Icons !== 'undefined' ? global.Icons.svg('fingerprint', 26) : '👆') + '</button>' +
			'<button type="button" data-key="0">۰</button>' +
			'<button type="button" class="pin-fn" data-back>⌫</button>' +
			'<button type="button" class="pin-ok" data-ok hidden>تأیید</button>' +
			'</div>' +
			(opts.extra || '') +
			'</div>';

		var dots = root.querySelector('[data-dots]');
		var error = root.querySelector('[data-error]');

		// پیام وضعیت زیر نقطه‌ها (برای اثر انگشت)؛ تا پیام شناور روی دکمه‌ها نیفتد.
		Lock.showNotice = function (message, kind) {
			if (!error) {
				return;
			}

			error.textContent = message || '';
			error.classList.remove('ok-text', 'err-text');

			if (kind === 'ok') {
				error.classList.add('ok-text');
			} else if (kind === 'err') {
				error.classList.add('err-text');
			}
		};

		Lock.clearNotice = function () {
			Lock.showNotice('');
		};

		function paint() {
			var html = '';
			for (var i = 0; i < length; i++) {
				html += '<span class="' + (i < value.length ? 'on' : '') + '"></span>';
			}
			dots.innerHTML = html;
		}

		function fail(message) {
			error.textContent = message || '';
			root.querySelector('.lock-avatar').classList.add('shake');
			setTimeout(function () {
				root.querySelector('.lock-avatar').classList.remove('shake');
			}, 500);
			value = '';
			paint();
			syncOk();
		}

		async function submit() {
			if (disabled) {
				return;
			}

			disabled = true;
			error.textContent = '';

			try {
				var ok = await opts.onSubmit(value);

				if (ok === false) {
					fail(opts.wrongMessage || 'رمز نادرست است');
				}
			} catch (e) {
				fail(e.message || 'خطا در بررسی رمز');
			} finally {
				disabled = false;
			}
		}

		function press(digit) {
			if (disabled) {
				return;
			}

			if (value.length >= length) {
				return;
			}

			value += digit;
			paint();
			syncOk();

			if (!allowConfirm && value.length === length) {
				setTimeout(submit, 120);
			}
		}

		function syncOk() {
			if (!allowConfirm) {
				return;
			}

			var okButton = root.querySelector('[data-ok]');

			if (okButton) {
				okButton.hidden = value.length < min;
			}
		}

		root.querySelector('[data-pad]').addEventListener('click', function (event) {
			var key = event.target.closest('[data-key]');

			if (event.target.closest('[data-ok]')) {
				if (value.length >= min) {
					submit();
				}
				return;
			}

			if (key) {
				press(key.getAttribute('data-key'));
				return;
			}

			if (event.target.closest('[data-back]')) {
				value = value.slice(0, -1);
				paint();
				syncOk();
				return;
			}

			var bioButton = event.target.closest('[data-bio]');

			if (bioButton && opts.onBio) {
				bioButton.classList.add('busy');

				Promise.resolve(opts.onBio()).then(function () {
					bioButton.classList.remove('busy');
				}).catch(function () {
					bioButton.classList.remove('busy');
				});
			}
		});

		document.addEventListener('keydown', function handler(event) {
			if (!document.body.contains(root)) {
				document.removeEventListener('keydown', handler);
				return;
			}

			if (/^[0-9]$/.test(event.key)) {
				press(event.key);
			} else if (event.key === 'Backspace') {
				value = value.slice(0, -1);
				paint();
			} else if (event.key === 'Enter' && value.length === length) {
				submit();
			}
		});

		paint();
	};

	/**
	 * صفحه الگو.
	 * @param {HTMLElement} root مقصد.
	 * @param {object} opts گزینه‌ها.
	 */
	Lock.renderPattern = function (root, opts) {
		var sequence = [];
		var drawing = false;
		var disabled = false;
		var size = 300;
		var radius = 22;

		root.innerHTML =
			'<div class="lock-body">' +
			'<div class="lock-head">' +
			'<div class="lock-avatar">' + lockIcon(opts.icon, '✋') + '</div>' +
			'<h2>' + UI.esc(opts.title || 'الگو را بکشید') + '</h2>' +
			(opts.subtitle ? '<p class="lock-sub">' + UI.esc(opts.subtitle) + '</p>' : '') +
			'</div>' +
			'<div class="pattern-wrap"><svg class="pattern" viewBox="0 0 ' + size + ' ' + size + '">' +
			'<g data-lines></g><g data-nodes></g>' +
			'</svg></div>' +
			'<div class="pin-error" data-error></div>' +
			(opts.extra || '') +
			'</div>';

		var svg = root.querySelector('.pattern');
		var lines = root.querySelector('[data-lines]');
		var nodesGroup = root.querySelector('[data-nodes]');
		var error = root.querySelector('[data-error]');

		var points = [];
		var cell = size / 3;

		for (var i = 0; i < 9; i++) {
			points.push({
				x: cell * (i % 3) + cell / 2,
				y: cell * Math.floor(i / 3) + cell / 2
			});
		}

		nodesGroup.innerHTML = points.map(function (point, index) {
			return '<circle data-node="' + index + '" cx="' + point.x + '" cy="' + point.y + '" r="' + radius + '" class="node"/>';
		}).join('');

		function paint() {
			var list = '';

			for (var i = 0; i < sequence.length - 1; i++) {
				var a = points[sequence[i]];
				var b = points[sequence[i + 1]];
				list += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" class="pline"/>';
			}

			lines.innerHTML = list;

			Array.prototype.forEach.call(nodesGroup.children, function (node, index) {
				node.classList.toggle('on', sequence.indexOf(index) > -1);
			});
		}

		function nearest(event) {
			var rect = svg.getBoundingClientRect();
			var x = ((event.clientX - rect.left) / rect.width) * size;
			var y = ((event.clientY - rect.top) / rect.height) * size;

			for (var i = 0; i < points.length; i++) {
				var dx = points[i].x - x;
				var dy = points[i].y - y;

				if (Math.sqrt(dx * dx + dy * dy) < radius * 2.2) {
					return i;
				}
			}

			return -1;
		}

		function add(index) {
			if (index < 0 || sequence.indexOf(index) > -1) {
				return;
			}
			sequence.push(index);
			paint();
		}

		svg.addEventListener('pointerdown', function (event) {
			if (disabled) {
				return;
			}
			event.preventDefault();
			drawing = true;
			sequence = [];
			add(nearest(event));
			svg.setPointerCapture(event.pointerId);
		});

		svg.addEventListener('pointermove', function (event) {
			if (!drawing || disabled) {
				return;
			}
			add(nearest(event));
		});

		function finish() {
			if (!drawing) {
				return;
			}

			drawing = false;

			if (sequence.length < 4) {
				error.textContent = 'حداقل ۴ نقطه را وصل کنید.';
				sequence = [];
				paint();
				return;
			}

			run();
		}

		svg.addEventListener('pointerup', finish);
		svg.addEventListener('pointercancel', finish);
		svg.addEventListener('pointerleave', finish);

		async function run() {
			if (disabled) {
				return;
			}

			disabled = true;
			error.textContent = '';

			try {
				var ok = await opts.onSubmit(sequence.slice());

				if (ok === false) {
					error.textContent = opts.wrongMessage || 'الگو نادرست است';
					root.querySelector('.pattern-wrap').classList.add('shake');
					setTimeout(function () {
						root.querySelector('.pattern-wrap').classList.remove('shake');
					}, 500);
				}
			} catch (e) {
				error.textContent = e.message || 'خطا در بررسی الگو';
			} finally {
				sequence = [];
				paint();
				disabled = false;
			}
		}

		paint();
	};

	global.Lock = Lock;
})(window);
