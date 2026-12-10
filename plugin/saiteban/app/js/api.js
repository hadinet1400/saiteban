/* سایت‌بان — کلاینت API با امضای HMAC */
(function (global) {
	'use strict';

	var NS = 'saiteban/v1';
	var STORAGE_KEY = 'sb.connection.v1';

	var API = {
		connection: null,
		base: '',
		onUnauthorized: null
	};

	/* ---------- ذخیره‌سازی ---------- */

	API.load = function () {
		try {
			var raw = localStorage.getItem(STORAGE_KEY);
			if (!raw) {
				return null;
			}
			var parsed = JSON.parse(raw);
			if (!parsed || !parsed.deviceId || !parsed.secret) {
				return null;
			}
			API.connection = parsed;
			return parsed;
		} catch (error) {
			return null;
		}
	};

	API.save = function (connection) {
		API.connection = connection;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(connection));
		} catch (error) {
			/* حالت خصوصی مرورگر */
		}
	};

	API.clear = function () {
		API.connection = null;
		try {
			localStorage.removeItem(STORAGE_KEY);
		} catch (error) {
			/* نادیده */
		}
	};

	/* ---------- ابزار ---------- */

	function restRoot() {
		if (global.SAITEBAN_REST) {
			return global.SAITEBAN_REST;
		}
		var base = (global.wpApiSettings && global.wpApiSettings.root) || '';
		if (base) {
			return base.replace(/\/$/, '');
		}
		return location.origin + '/wp-json';
	}

	function hex(buffer) {
		var bytes = new Uint8Array(buffer);
		var out = '';
		for (var i = 0; i < bytes.length; i++) {
			out += ('0' + bytes[i].toString(16)).slice(-2);
		}
		return out;
	}

	function hexToBytes(text) {
		var clean = String(text).replace(/[^0-9a-f]/gi, '');
		var bytes = new Uint8Array(clean.length / 2);
		for (var i = 0; i < bytes.length; i++) {
			bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
		}
		return bytes;
	}

	async function sha256Hex(text) {
		if (!global.crypto || !global.crypto.subtle) {
			return simpleHash(text);
		}
		var data = new TextEncoder().encode(text);
		var digest = await global.crypto.subtle.digest('SHA-256', data);
		return hex(digest);
	}

	/* جایگزین بسیار ساده فقط برای مرورگرهای بدون WebCrypto (باید HTTPS باشد). */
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

	/* ---------- درخواست ---------- */

	async function request(method, path, options) {
		options = options || {};

		var route = '/' + NS + path;
		var url = restRoot() + route;
		var bodyText = '';
		var headers = { Accept: 'application/json' };
		var body = null;

		if (options.query) {
			var params = [];
			Object.keys(options.query).forEach(function (key) {
				var value = options.query[key];
				if (value === undefined || value === null || value === '') {
					return;
				}
				params.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
			});
			if (params.length) {
				url += (url.indexOf('?') === -1 ? '?' : '&') + params.join('&');
			}
		}

		if (options.form) {
			body = options.form;
		} else if (options.body !== undefined) {
			bodyText = JSON.stringify(options.body);
			body = bodyText;
			headers['Content-Type'] = 'application/json';
		}

		var isMultipart = options.form instanceof FormData;

		if (API.connection) {
			var ts = String(Math.floor(Date.now() / 1000));
			var n = nonce();
			var bodyHash = isMultipart ? '-' : await sha256Hex(bodyText);
			var sig = await signature(API.connection.secret, method, route, ts, n, bodyHash);

			headers.Authorization = 'Bearer ' + API.connection.deviceId + '.' + API.connection.secret;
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
				cache: 'no-store'
			});
		} catch (error) {
			throw new API.Error('اتصال به سایت برقرار نشد. اینترنت یا دسترسی سایت را بررسی کنید.', 0, 'offline');
		}

		var text = await response.text();
		var data = null;

		try {
			data = text ? JSON.parse(text) : {};
		} catch (error) {
			data = { message: text ? text.slice(0, 200) : '' };
		}

		if (!response.ok) {
			var message = (data && data.message) || 'خطا در ارتباط با سایت';
			if (response.status === 401 && API.connection) {
				API.clear();
				if (typeof API.onUnauthorized === 'function') {
					API.onUnauthorized(message);
				}
			}
			throw new API.Error(message, response.status, data && data.code);
		}

		return data;
	}

	API.Error = function (message, status, code) {
		this.name = 'ApiError';
		this.message = message;
		this.status = status;
		this.code = code;
	};
	API.Error.prototype = Object.create(Error.prototype);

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

	/* ---------- اتصال ---------- */

	API.ping = async function () {
		try {
			return await request('GET', '/ping');
		} catch (error) {
			return null;
		}
	};

	API.pair = async function (code, deviceName) {
		var data = await request('POST', '/pair', {
			body: {
				code: code,
				device_name: deviceName || API.guessDeviceName(),
				platform: API.platform()
			}
		});

		API.save({
			deviceId: data.device_id,
			secret: data.secret,
			scope: data.scope,
			user: data.user,
			origin: location.origin,
			pairedAt: Date.now()
		});

		return data;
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

	API.logout = async function () {
		if (API.connection) {
			try {
				await request('POST', '/logout', { body: {} });
			} catch (error) {
				/* نادیده */
			}
		}
		API.clear();
	};

	global.API = API;
})(window);
