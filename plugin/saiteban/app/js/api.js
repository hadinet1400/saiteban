/* سایت‌بان — کلاینت API با امضای HMAC و پشتیبانی چند سایت */
(function (global) {
	'use strict';

	var NS = 'saiteban/v1';

	var API = {
		site: null,
		router: 'pretty',
		onUnauthorized: null
	};

	/* سازگاری با کدهای قدیمی. */
	Object.defineProperty(API, 'connection', {
		get: function () {
			return API.site;
		}
	});

	/* ---------- ابزار ---------- */

	function stripTrailing(value) {
		return String(value || '').replace(/\/+$/, '');
	}

	/**
	 * نرمال‌سازی آدرسی که کاربر تایپ می‌کند.
	 * @param {string} raw ورودی.
	 * @returns {string} آدرس پایه یا رشته خالی.
	 */
	API.normalizeBase = function (raw) {
		var value = String(raw || '').trim();

		if (!value) {
			return '';
		}

		// اگر کاربر فقط دامنه داد.
		if (!/^https?:\/\//i.test(value)) {
			value = 'https://' + value.replace(/^\/+/, '');
		}

		// حذف بخش‌های اضافی رایج.
		value = value
			.replace(/\/wp-admin\/?.*$/i, '')
			.replace(/\/wp-login\.php.*$/i, '')
			.replace(/\/wp-json\/?.*$/i, '')
			.replace(/\/saiteban\/?.*$/i, '')
			.replace(/\/\?rest_route=.*$/i, '');

		try {
			var url = new URL(value);

			if (url.protocol !== 'https:' && url.protocol !== 'http:') {
				return '';
			}

			var path = url.pathname.replace(/\/+$/, '');

			return stripTrailing(url.origin + path);
		} catch (error) {
			return '';
		}
	};

	/**
	 * آدرس‌های نامزد برای آزمایش.
	 * @param {string} raw ورودی.
	 * @returns {string[]}
	 */
	API.candidates = function (raw) {
		var base = API.normalizeBase(raw);

		if (!base) {
			return [];
		}

		var list = [base];

		try {
			var url = new URL(base);
			var root = stripTrailing(url.origin);

			if (root !== base) {
				list.push(root);
			}
		} catch (error) {
			/* نادیده */
		}

		return list;
	};

	function hostOf(base) {
		try {
			return new URL(base).host.replace(/^www\./, '');
		} catch (error) {
			return base;
		}
	}

	function buildUrl(route, query) {
		var base = stripTrailing(API.site ? API.site.base : location.origin);
		var params = [];

		Object.keys(query || {}).forEach(function (key) {
			var value = query[key];
			if (value === undefined || value === null || value === '') {
				return;
			}
			params.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
		});

		var tail = params.join('&');

		if (API.router === 'query') {
			var q = 'rest_route=' + encodeURIComponent(route);
			return base + '/?' + q + (tail ? '&' + tail : '');
		}

		return base + '/wp-json' + route + (tail ? '?' + tail : '');
	}

	function hex(buffer) {
		var bytes = new Uint8Array(buffer);
		var out = '';
		for (var i = 0; i < bytes.length; i++) {
			out += ('0' + bytes[i].toString(16)).slice(-2);
		}
		return out;
	}

	async function sha256Hex(text) {
		if (!global.crypto || !global.crypto.subtle) {
			return simpleHash(text);
		}
		var data = new TextEncoder().encode(text);
		var digest = await global.crypto.subtle.digest('SHA-256', data);
		return hex(digest);
	}

	/* جایگزین بسیار ساده فقط برای مرورگرهای بدون WebCrypto. */
	function simpleHash(text) {
		var hash = 5381;
		for (var i = 0; i < text.length; i++) {
			hash = ((hash << 5) + hash + text.charCodeAt(i)) >>> 0;
		}
		return ('0000000' + hash.toString(16)).slice(-8) + ('0000000' + text.length.toString(16)).slice(-8);
	}

	async function signature(secret, method, route, ts, nonce, bodyHash) {
		var payload = method.toUpperCase() + '\n' + route + '\n' + ts + '\n' + nonce + '\n' + bodyHash;

		if (!global.crypto || !global.crypto.subtle) {
			return simpleHash(secret + payload);
		}

		var key = await global.crypto.subtle.importKey(
			'raw',
			new TextEncoder().encode(secret),
			{ name: 'HMAC', hash: 'SHA-256' },
			false,
			['sign']
		);

		var sig = await global.crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
		return hex(sig);
	}

	function nonce() {
		var bytes = new Uint8Array(12);
		if (global.crypto && global.crypto.getRandomValues) {
			global.crypto.getRandomValues(bytes);
		} else {
			for (var i = 0; i < bytes.length; i++) {
				bytes[i] = Math.floor(Math.random() * 256);
			}
		}
		return hex(bytes.buffer);
	}

	/* ---------- خطا ---------- */

	API.Error = function (message, status, code) {
		this.name = 'ApiError';
		this.message = message;
		this.status = status;
		this.code = code;
	};
	API.Error.prototype = Object.create(Error.prototype);

	/* ---------- درخواست ---------- */

	async function request(method, path, options) {
		options = options || {};

		var route = '/' + NS + path;
		var url = buildUrl(route, options.query);
		var bodyText = '';
		var headers = { Accept: 'application/json' };
		var body = null;

		if (options.form) {
			body = options.form;
		} else if (options.body !== undefined) {
			bodyText = JSON.stringify(options.body);
			body = bodyText;
			headers['Content-Type'] = 'application/json';
		}

		var isMultipart = options.form instanceof FormData;
		var hasCredentials = API.site && API.site.deviceId && API.site.secret;

		if (hasCredentials) {
			var ts = String(Math.floor(Date.now() / 1000));
			var n = nonce();
			var bodyHash = isMultipart ? '-' : await sha256Hex(bodyText);
			var sig = await signature(API.site.secret, method, route, ts, n, bodyHash);

			headers.Authorization = 'Bearer ' + API.site.deviceId + '.' + API.site.secret;
			headers['X-SB-Authorization'] = headers.Authorization;
			headers['X-SB-Timestamp'] = ts;
			headers['X-SB-Nonce'] = n;
			headers['X-SB-Route'] = route;
			headers['X-SB-Signature'] = sig;
		}

		var response;

		try {
			response = await fetch(url, {
				method: method,
				headers: headers,
				body: body,
				credentials: 'omit',
				cache: 'no-store',
				mode: 'cors'
			});
		} catch (error) {
			throw new API.Error('اتصال به سایت برقرار نشد. اینترنت، HTTPS یا دسترسی سایت را بررسی کنید.', 0, 'offline');
		}

		var text = await response.text();
		var data = null;

		try {
			data = text ? JSON.parse(text) : {};
		} catch (error) {
			data = { message: text ? String(text).replace(/<[^>]*>/g, ' ').slice(0, 160) : '' };
		}

		if (!response.ok) {
			var message = (data && data.message) || 'خطا در ارتباط با سایت';

			if (response.status === 401 && hasCredentials && path !== '/pair') {
				if (typeof API.onUnauthorized === 'function') {
					API.onUnauthorized(message);
				}
			}

			throw new API.Error(message, response.status, data && data.code);
		}

		return data;
	}

	API.get = function (path, query) {
		return request('GET', path, { query: query });
	};
	API.post = function (path, body) {
		return request('POST', path, { body: body });
	};
	API.put = function (path, body) {
		return request('PUT', path, { body: body });
	};
	API.del = function (path, query) {
		return request('DELETE', path, { query: query });
	};
	API.upload = function (path, file, fields) {
		var form = new FormData();
		form.append('file', file, file.name || 'upload.jpg');
		Object.keys(fields || {}).forEach(function (key) {
			form.append(key, fields[key]);
		});
		return request('POST', path, { form: form });
	};

	/* ---------- پیدا کردن سایت ---------- */

	/**
	 * بررسی اینکه آدرس داده‌شده یک سایت سایت‌بان است.
	 * @param {string} raw آدرس.
	 * @returns {Promise<{ok:boolean, base?:string, router?:string, info?:object, reason?:string, message?:string}>}
	 */
	API.probe = async function (raw) {
		var list = API.candidates(raw);

		if (!list.length) {
			return { ok: false, reason: 'invalid', message: 'آدرس سایت معتبر نیست. نمونه: https://example.com' };
		}

		var routers = ['pretty', 'query'];
		var networkError = false;

		for (var i = 0; i < list.length; i++) {
			for (var j = 0; j < routers.length; j++) {
				var base = list[i];
				var router = routers[j];
				var route = '/' + NS + '/ping';
				var url = router === 'pretty'
					? base + '/wp-json' + route
					: base + '/?rest_route=' + encodeURIComponent(route);

				try {
					var response = await fetch(url, {
						method: 'GET',
						headers: { Accept: 'application/json' },
						mode: 'cors',
						cache: 'no-store',
						credentials: 'omit'
					});

					if (!response.ok) {
						continue;
					}

					var data = await response.json();

					if (data && data.ok && data.plugin === 'saiteban') {
						return { ok: true, base: base, router: router, info: data };
					}
				} catch (error) {
					networkError = true;
				}
			}
		}

		if (networkError) {
			var insecure = /^http:\/\//i.test(raw) || /^http:\/\//i.test(list[0]);

			return {
				ok: false,
				reason: 'network',
				message: insecure
					? 'سایت شما HTTPS ندارد. اپ اندروید فقط با HTTPS کار می‌کند؛ اول گواهی SSL سایت را فعال کنید.'
					: 'به سایت وصل نشد. سه چیز را بررسی کنید: ۱) آدرس درست باشد ۲) سایت با https باز شود ۳) افزونه سایت‌بان فعال باشد و دسترسی REST بسته نباشد. اگر CDN یا فایروال دارید، مسیر /wp-json/ را باز بگذارید.'
			};
		}

		return {
			ok: false,
			reason: 'notfound',
			message: 'در این آدرس پاسخی از سایت‌بان نیامد. مطمئن شوید افزونه فعال است و در «تنظیمات → پیوندهای یکتا» یک بار ذخیره زده‌اید.'
		};
	};

	/* ---------- تشخیص مشکل ---------- */

	/**
	 * آزمون گام‌به‌گام اتصال به سایت.
	 * تفاوت «سرور در دسترس نیست» و «هدر CORS نمی‌آید» را مشخص می‌کند:
	 * درخواست no-cors اگر موفق شود یعنی سرور جواب می‌دهد.
	 *
	 * @param {string} raw آدرس سایت.
	 * @returns {Promise<Array<{step:string, ok:boolean, detail:string}>>}
	 */
	API.diagnose = async function (raw) {
		var steps = [];
		var base = API.normalizeBase(raw);

		if (!base) {
			return [{ step: 'آدرس', ok: false, detail: 'آدرس معتبر نیست. نمونه: https://example.com' }];
		}

		steps.push({ step: 'آدرس', ok: true, detail: base });

		if (/^http:\/\//i.test(base)) {
			steps.push({ step: 'HTTPS', ok: false, detail: 'آدرس با http شروع می‌شود؛ اپ فقط با https کار می‌کند.' });
		} else {
			steps.push({ step: 'HTTPS', ok: true, detail: 'آدرس امن است.' });
		}

		// ۱) آیا سرور جواب می‌دهد؟ (بدون نیاز به CORS)
		var reachable = false;

		try {
			await fetch(base + '/', { mode: 'no-cors', cache: 'no-store', credentials: 'omit' });
			reachable = true;
		} catch (error) {
			reachable = false;
		}

		steps.push({
			step: 'دسترسی به سرور',
			ok: reachable,
			detail: reachable
				? 'سرور جواب می‌دهد.'
				: 'به سرور نرسیدیم: DNS، SSL یا فایروال. سایت را در مرورگر گوشی باز کنید و ببینید بالا می‌آید یا نه.'
		});

		// ۲) REST وردپرس
		if (reachable) {
			try {
				var root = await fetch(base + '/wp-json/', { mode: 'cors', cache: 'no-store', credentials: 'omit' });
				steps.push({
					step: 'REST وردپرس',
					ok: root.ok,
					detail: root.ok
						? 'دسترسی REST باز است.'
						: 'کد پاسخ ' + root.status + '؛ احتمالاً افزونه امنیتی یا فایروال مسیر /wp-json/ را بسته است.'
				});
			} catch (error) {
				steps.push({
					step: 'REST وردپرس',
					ok: false,
					detail: 'درخواست بلوکه شد؛ یا دسترسی REST بسته است یا هدر CORS نمی‌آید (افزونه را به ۱.۴.۰ به‌روز کنید).'
				});
			}
		}

		// ۳) خود افزونه
		if (reachable) {
			try {
				var ping = await fetch(base + '/wp-json/saiteban/v1/ping', { mode: 'cors', cache: 'no-store', credentials: 'omit' });
				var body = null;

				try {
					body = await ping.json();
				} catch (error) {
					body = null;
				}

				var isPlugin = body && body.plugin === 'saiteban';

				steps.push({
					step: 'افزونه سایت‌بان',
					ok: isPlugin,
					detail: isPlugin
						? 'افزونه فعال است (نسخه ' + (body.version || '؟') + ').'
						: 'پاسخ افزونه نیامد. مطمئن شوید افزونه فعال است و پیوندهای یکتا ذخیره شده‌اند.'
				});
			} catch (error) {
				steps.push({
					step: 'افزونه سایت‌بان',
					ok: false,
					detail: 'پاسخ افزونه گرفته نشد؛ نسخه ۱.۴.۰ یا بالاتر را نصب کنید.'
				});
			}
		}

		return steps;
	};

	/* ---------- اتصال ---------- */

	API.pair = async function (rawBase, code, deviceName) {
		var probe = await API.probe(rawBase);

		if (!probe.ok) {
			throw new API.Error(probe.message, 0, probe.reason);
		}

		API.site = { base: probe.base, router: probe.router };
		API.router = probe.router;

		var data;

		try {
			data = await request('POST', '/pair', {
				body: {
					code: code,
					device_name: deviceName || API.guessDeviceName(),
					platform: API.platform()
				}
			});
		} catch (error) {
			API.site = null;
			throw error;
		}

		var record = {
			id: probe.base + '|' + data.device_id,
			base: probe.base,
			router: probe.router,
			name: hostOf(probe.base),
			deviceId: data.device_id,
			secret: data.secret,
			scope: data.scope,
			user: data.user || null,
			addedAt: Date.now(),
			lastUsed: Date.now()
		};

		API.site = record;

		// نام واقعی سایت را از خود سایت می‌گیریم.
		try {
			var me = await API.get('/me');
			record.name = (me.site && me.site.name) || record.name;
			record.user = me.user || record.user;
			record.scope = (me.device && me.device.scope) || record.scope;
		} catch (error) {
			/* نام دامنه کافی است */
		}

		Store.addSite(record);
		Store.setActive(record.id);
		API.site = Store.active();
		API.router = API.site.router;

		return { record: API.site, data: data };
	};

	API.useSite = function (id) {
		Store.setActive(id);
		API.site = Store.active();
		API.router = API.site ? API.site.router : 'pretty';
		return API.site;
	};

	API.logout = async function () {
		if (API.site) {
			try {
				await request('POST', '/logout', { body: {} });
			} catch (error) {
				/* نادیده */
			}
			Store.removeSite(API.site.id);
		}

		API.site = Store.active();
		API.router = API.site ? API.site.router : 'pretty';

		return API.site;
	};

	API.forgetSite = function (id) {
		var removed = id || (API.site && API.site.id);
		Store.removeSite(removed);
		API.site = Store.active();
		API.router = API.site ? API.site.router : 'pretty';
		return API.site;
	};

	API.guessDeviceName = function () {
		var ua = navigator.userAgent;
		if (/iPhone/.test(ua)) {
			return 'آیفون';
		}
		if (/iPad/.test(ua)) {
			return 'آیپد';
		}
		if (/Android/.test(ua)) {
			return 'گوشی اندروید';
		}
		return 'مرورگر';
	};

	API.platform = function () {
		return navigator.platform || '';
	};

	/* ---------- ابزار مسیر ---------- */

	/**
	 * استخراج آدرس سایت و کد از یک QR یا لینک.
	 * @param {string} text متن.
	 * @returns {{base:string, code:string}|null}
	 */
	API.parsePairLink = function (text) {
		var value = String(text || '').trim();

		if (!value) {
			return null;
		}

		var code = '';

		var match = value.match(/[?&#]c=([A-Za-z0-9]{8})/);
		if (match) {
			code = match[1].toUpperCase();
		}

		// لینک کامل: آدرس سایت را از پارامتر site یا از همان دامنه برمی‌داریم.
		if (/^https?:\/\//i.test(value)) {
			try {
				var url = new URL(value);
				var siteParam = url.searchParams.get('site');

				if (siteParam) {
					return { base: API.normalizeBase(siteParam), code: code };
				}

				// اگر لینک از خود سایت است (‎/saiteban/#/pair?c=…‎)
				if (/\/saiteban(\/|$)/i.test(url.pathname)) {
					return { base: API.normalizeBase(url.origin), code: code };
				}

				// اگر آدرس همین اپ باشد، برای سایت اطلاعاتی ندارد.
				if (url.origin !== location.origin) {
					return { base: API.normalizeBase(url.origin), code: code };
				}
			} catch (error) {
				return null;
			}
		}

		// فقط کد.
		if (/^[A-Za-z0-9]{8}$/.test(value)) {
			return { base: '', code: value.toUpperCase() };
		}

		return null;
	};

	global.API = API;
})(window);
