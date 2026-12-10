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

	/**
	 * ساخت آدرس برای یک مسیر روی یک درگاه مشخص.
	 *
	 * @param {string} router  pretty | query | gateway | ajax
	 * @param {string} route   مسیر کامل REST.
	 * @param {object} query   پارامترها.
	 * @returns {string}
	 */
	function buildUrlFor(router, route, query) {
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

		if (router === 'gateway') {
			// درگاه افزونه؛ وقتی /wp-json/ بسته است از مسیر سادهٔ سایت استفاده می‌شود.
			return base + '/?saiteban_api=1' + (tail ? '&' + tail : '');
		}

		if (router === 'ajax') {
			// admin-ajax معمولاً توسط فایروال‌ها بسته نیست.
			return base + '/wp-admin/admin-ajax.php?action=saiteban_api' + (tail ? '&' + tail : '');
		}

		if (router === 'query') {
			return base + '/?rest_route=' + encodeURIComponent(route) + (tail ? '&' + tail : '');
		}

		return base + '/wp-json' + route + (tail ? '?' + tail : '');
	}

	function buildUrl(route, query) {
		return buildUrlFor(API.router, route, query);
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

	/**
	 * رمزها در هدر یا در پارامتر.
	 *
	 * بعضی سایت‌ها هر درخواستی که هدر Authorization داشته باشد را با پیام
	 * «نشست منقضی» رد می‌کنند (افزونه امنیتی یا WAF هاست). در حالت
	 * «param» همه چیز در پارامتر آدرس می‌رود و هیچ هدر سفارشی نمی‌فرستیم؛
	 * در نتیجه درخواست شبیه یک صفحهٔ معمولی است و بلاک نمی‌شود.
	 */
	var AUTH_PARAM_KEYS = ['sb_d', 'sb_s', 'sb_ts', 'sb_n', 'sb_sig', 'sb_route'];

	/**
	 * ترتیب موارد قابل امتحان برای یک درخواست.
	 *
	 * @param {string} path مسیر.
	 * @returns {Array<{router:string, auth:string}>}
	 */
	function plansFor(path) {
		var current = {
			router: API.site && API.site.router ? API.site.router : API.router || 'pretty',
			auth: (API.site && API.site.auth) || 'header'
		};

		var saved = API.site && API.site.transport;

		var list = [];

		if (saved && saved.router && saved.auth) {
			list.push({ router: saved.router, auth: saved.auth });
		}

		list.push(current);
		list.push({ router: current.router, auth: 'param' });
		list.push({ router: 'gateway', auth: 'param' });
		list.push({ router: 'ajax', auth: 'param' });
		list.push({ router: 'pretty', auth: 'param' });

		var seen = {};
		return list.filter(function (item) {
			var key = item.router + '|' + item.auth;
			if (seen[key]) {
				return false;
			}
			seen[key] = true;
			return true;
		});
	}

	/**
	 * یک تلاش برای ارسال درخواست.
	 *
	 * @param {string} method روش.
	 * @param {string} path   مسیر.
	 * @param {object} options گزینه‌ها.
	 * @param {string} router درگاه.
	 * @param {string} auth   header | param.
	 * @returns {Promise<object>} پاسخ.
	 */
	async function attempt(method, path, options, router, auth) {
		var route = '/' + NS + path;
		var query = {};
		var key;

		for (key in options.query || {}) {
			if (Object.prototype.hasOwnProperty.call(options.query, key)) {
				query[key] = options.query[key];
			}
		}

		var headers = { Accept: 'application/json' };
		var body = null;
		var bodyText = '';

		if (options.form) {
			body = options.form;
		} else if (options.body !== undefined) {
			bodyText = JSON.stringify(options.body);
			body = bodyText;

			// text/plain درخواست را «ساده» نگه می‌دارد؛ preflight و OPTIONS لازم نیست
			// و روی هاست‌هایی که OPTIONS را ۴۰۵ می‌دهند هم کار می‌کند.
			headers['Content-Type'] = auth === 'param' ? 'text/plain;charset=UTF-8' : 'application/json';
		}

		var isMultipart = typeof FormData !== 'undefined' && options.form instanceof FormData;
		var hasCredentials = API.site && API.site.deviceId && API.site.secret;

		if (router !== 'pretty' && router !== 'query') {
			query.sb_route = route;
		}

		if (hasCredentials) {
			var ts = String(Math.floor(Date.now() / 1000));
			var n = nonce();
			var bodyHash = isMultipart ? '-' : await sha256Hex(bodyText);
			var sig = await signature(API.site.secret, method, route, ts, n, bodyHash);

			if (auth === 'param') {
				query.sb_d = API.site.deviceId;
				query.sb_s = API.site.secret;
				query.sb_ts = ts;
				query.sb_n = n;
				query.sb_sig = sig;
			} else {
				headers.Authorization = 'Bearer ' + API.site.deviceId + '.' + API.site.secret;
				headers['X-SB-Authorization'] = headers.Authorization;
				headers['X-SB-Timestamp'] = ts;
				headers['X-SB-Nonce'] = n;
				headers['X-SB-Route'] = route;
				headers['X-SB-Signature'] = sig;
			}
		}

		var url = buildUrlFor(router, route, query);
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
			var offline = new API.Error('اتصال به سایت برقرار نشد. اینترنت، HTTPS یا دسترسی سایت را بررسی کنید.', 0, 'offline');
			offline.transport = { router: router, auth: auth };
			throw offline;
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
			var code = (data && data.code) || '';
			var failure = new API.Error(message, response.status, code);
			failure.transport = { router: router, auth: auth };

			throw failure;
		}

		return { data: data, transport: { router: router, auth: auth } };
	}

	/**
	 * آیا با مورد بعدی هم امتحان کنیم؟
	 *
	 * @param {object} error  خطا.
	 * @param {string} method روش.
	 * @param {string} path   مسیر.
	 * @returns {boolean}
	 */
	function shouldTryNext(error, method, path) {
		// پاسخ پیام اتصال یا ثبت دستگاه را دوباره نمی‌فرستیم.
		if (path === '/pair' || path === '/admin-login') {
			return false;
		}

		if (error.status === 0) {
			// شبکه قطع بود؛ فقط درخواست خواندنی را دوباره امتحان کن.
			return method === 'GET';
		}

		var code = error.code || '';

		// پیام از خود افزونه آمده و یعنی درخواست ردشده — تکرار بی‌فایده است،
		// به‌جز حالت‌هایی که خودشان نشانهٔ نرسیدن امضا به سرور هستند.
		if (/^sb_/.test(code)) {
			return [
				'sb_unsigned',
				'sb_bad_signature',
				'sb_missing_token',
				'sb_bad_token',
				'sb_route_mismatch',
				'sb_clock'
			].indexOf(code) !== -1;
		}

		// پاسخ از افزونه نیست: WAF، افزونه امنیتی یا خطای کش. مسیر دیگری امتحان کن.
		return true;
	}

	/**
	 * ثبت مسیری که جواب داد تا درخواست بعدی همان‌جا برود.
	 *
	 * @param {{router:string, auth:string}} transport مورد.
	 */
	function rememberTransport(transport) {
		if (!API.site || !transport) {
			return;
		}

		var changed = API.site.router !== transport.router || API.site.auth !== transport.auth;

		API.site.router = transport.router;
		API.site.auth = transport.auth;
		API.site.transport = transport;
		API.router = transport.router;

		if (changed && typeof Store !== 'undefined' && Store && typeof Store.updateSite === 'function') {
			Store.updateSite(API.site.id, { router: transport.router, auth: transport.auth, transport: transport });
		}
	}

	async function request(method, path, options) {
		options = options || {};

		var plans = plansFor(path);
		var hasCredentials = API.site && API.site.deviceId && API.site.secret;
		var lastError = null;

		for (var i = 0; i < plans.length; i++) {
			var plan = plans[i];

			// بدون کلید دستگاه، فقط یک بار و با مسیر فعلی امتحان می‌کنیم.
			if (!hasCredentials && i > 0) {
				break;
			}

			// حالت پارامتر برای آپلود فایل معنی ندارد (multipart نمی‌شود تغییرش داد).
			if (plan.auth === 'param' && typeof FormData !== 'undefined' && options.form instanceof FormData && i > 0) {
				continue;
			}

			try {
				var result = await attempt(method, path, options, plan.router, plan.auth);

				rememberTransport(result.transport);

				return result.data;
			} catch (error) {
				lastError = error;

				if (!shouldTryNext(error, method, path)) {
					break;
				}
			}
		}

		if (lastError) {
			if (lastError.status === 401 && hasCredentials && path !== '/pair' && typeof API.onUnauthorized === 'function') {
				API.onUnauthorized(lastError);
			}

			throw lastError;
		}

		throw new API.Error('درخواست انجام نشد.', 0, 'unknown');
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

		var routers = ['pretty', 'query', 'gateway', 'ajax'];
		var route = '/' + NS + '/ping';
		var sawBlocked = false;
		var blockedDetail = '';

		for (var i = 0; i < list.length; i++) {
			for (var j = 0; j < routers.length; j++) {
				var base = list[i];
				var router = routers[j];
				var url;
				var headers = { Accept: 'application/json' };

				if (router === 'pretty') {
					url = base + '/wp-json' + route;
				} else if (router === 'query') {
					url = base + '/?rest_route=' + encodeURIComponent(route);
				} else if (router === 'ajax') {
					url = base + '/wp-admin/admin-ajax.php?action=saiteban_api&sb_route=' + encodeURIComponent(route);
				} else {
					url = base + '/?saiteban_api=1&sb_route=' + encodeURIComponent(route);
				}

				var response;

				try {
					response = await fetch(url, {
						method: 'GET',
						headers: headers,
						mode: 'cors',
						cache: 'no-store',
						credentials: 'omit'
					});
				} catch (error) {
					continue;
				}

				var text = await response.text();
				var data = null;

				try {
					data = text ? JSON.parse(text) : null;
				} catch (error) {
					data = null;
				}

				if (data && data.ok && data.plugin === 'saiteban') {
					return {
						ok: true,
						base: base,
						router: router,
						info: data,
						// درخواست‌های بعدی هم از همان مسیری بروند که جواب داد.
						restBase: base,
						blocked: sawBlocked ? blockedDetail : ''
					};
				}

				// سرور جواب داد ولی افزونه پاسخ نداد یا فایروال پیام داد.
				if (!sawBlocked) {
					sawBlocked = true;
					blockedDetail = (response.status || '') + (data && data.message ? ' — ' + String(data.message).slice(0, 160) : '');
				}
			}
		}

		if (sawBlocked) {
			return {
				ok: false,
				reason: 'blocked',
				message: 'سایت پاسخ داد ولی افزونه سایت‌بان جواب نداد (' + blockedDetail + '). اگر افزونه فعال است، احتمالاً افزونهٔ امنیتی یا فایروال هاست مسیر /wp-json/ و مسیر ساده را بسته است. یک بار افزونه را غیرفعال و دوباره فعال کنید تا مسیرهای تازه ساخته شوند.'
			};
		}

		var insecure = /^http:\/\//i.test(raw) || /^http:\/\//i.test(list[0]);

		return {
			ok: false,
			reason: 'network',
			message: insecure
				? 'سایت شما HTTPS ندارد. اپ اندروید فقط با HTTPS کار می‌کند؛ اول گواهی SSL سایت را فعال کنید.'
				: 'به سایت وصل نشد. سه چیز را بررسی کنید: ۱) آدرس درست باشد ۲) سایت با https باز شود ۳) افزونه سایت‌بان فعال باشد. اگر CDN یا فایروال دارید، مسیر /wp-json/ را باز بگذارید.'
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

		// ۳) خود افزونه از مسیرهای ممکن
		if (reachable) {
			var tried = [
				{ name: 'wp-json', url: base + '/wp-json/saiteban/v1/ping', headers: {} },
				{ name: 'rest_route', url: base + '/?rest_route=' + encodeURIComponent('/saiteban/v1/ping'), headers: {} },
				{ name: 'درگاه افزونه', url: base + '/?saiteban_api=1', headers: { 'X-SB-Route': '/saiteban/v1/ping' } }
			];
			var found = null;
			var last = '';

			for (var k = 0; k < tried.length && !found; k++) {
				try {
					var ping = await fetch(tried[k].url, {
						mode: 'cors',
						cache: 'no-store',
						credentials: 'omit',
						headers: tried[k].headers
					});
					var body = null;

					try {
						body = await ping.json();
					} catch (error) {
						body = null;
					}

					if (body && body.plugin === 'saiteban') {
						found = { path: tried[k].name, version: body.version || '؟' };
					} else {
						last = tried[k].name + ': کد ' + ping.status + (body && body.message ? ' — ' + String(body.message).slice(0, 120) : '');
					}
				} catch (error) {
					last = tried[k].name + ': درخواست بلوکه شد (CORS یا فایروال)';
				}
			}

			steps.push({
				step: 'افزونه سایت‌بان',
				ok: !!found,
				detail: found
					? 'افزونه فعال است (نسخه ' + found.version + ')؛ مسیر پاسخ‌دهنده: ' + found.path + '.'
					: 'پاسخ افزونه نیامد. ' + last
			});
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
			auth: 'header',
			name: hostOf(probe.base),
			deviceId: data.device_id,
			secret: data.secret,
			scope: data.scope,
			user: data.user || null,
			addedAt: Date.now(),
			lastUsed: Date.now()
		};

		API.site = record;
		API.router = probe.router;

		// مهم: نشست تازه باید واقعاً کار کند. اگر سایت درخواست‌های بعد از اتصال را
		// رد کند (هدر Authorization، WAF یا کش)، هیچ‌وقت «متصل شد» اعلام نمی‌کنیم.
		var me;

		try {
			me = await API.get('/me');
		} catch (error) {
			API.site = null;

			var reason = (error && error.message) ? error.message : '';

			throw new API.Error(
				'نشست ساخته شد ولی سایت اجازهٔ ورود نداد' + (reason ? ': ' + reason : '.') +
				' در پیشخوان: سایت‌بان → بررسی و سلامت → «آزمون اتصال» را بزنید.',
				error && error.status ? error.status : 0,
				'pair_verify_failed'
			);
		}

		// نام واقعی سایت و نام دستگاه را از خود سایت می‌گیریم.
		record.name = (me.site && me.site.name) || record.name;
		record.user = me.user || record.user;
		record.scope = (me.device && me.device.scope) || record.scope;

		Store.addSite(record);
		Store.setActive(record.id);

		API.site = Store.active();
		API.router = API.site.router;

		return { record: API.site, data: data };
	};

	API.useSite = function (id) {
		Store.setActive(id);
		API.site = Store.active();
		API.router = API.site ? (API.site.router || 'pretty') : 'pretty';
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
			// مدل واقعی گوشی داخل UA است؛ در فهرست دستگاه‌ها همین نشان داده می‌شود.
			var model = ua.match(/\(Linux; Android[^;]*;\s*([^;)]+?)(?:\s+Build\/[^)]*)?\)/);

			if (model && model[1] && model[1].length <= 30) {
				return model[1].trim();
			}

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

		var match = value.match(/[?&#]c=([A-Za-z0-9]{8})/) || value.match(/[?&#]saiteban=([A-Za-z0-9]{8})/);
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
