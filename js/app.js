/* سایت‌بان — پوسته اپ، مسیریابی، اتصال و قفل */
(function (global) {
	'use strict';

	var App = {
		session: null,
		dashboard: null,
		pages: {},
		locked: false,
		lastNotificationId: null,
		pollTimer: null,
		hideAt: 0,
		installPrompt: null,
		lastDash: null
	};

	var TABS = [
		{ name: 'dashboard', label: 'خانه', icon: 'home' },
		{ name: 'orders', label: 'سفارش‌ها', icon: 'cart', module: 'woo', badge: 'orders_pending' },
		{ name: 'content', label: 'محتوا', icon: 'pen', module: 'content' },
		{ name: 'comments', label: 'دیدگاه', icon: 'comment', module: 'comments', badge: 'comments_pending' },
		{ name: 'more', label: 'بیشتر', icon: 'menu' }
	];

	/**
	 * اعمال تم اپ روی ریشه سند.
	 *
	 * @param {string} theme auto | light | dark
	 */
	App.applyTheme = function (theme) {
		var root = document.documentElement;
		var value = ['light', 'dark'].indexOf(theme) > -1 ? theme : '';

		if (value) {
			root.setAttribute('data-theme', value);
		} else {
			root.removeAttribute('data-theme');
		}

		var meta = document.querySelector('meta[name="theme-color"]');

		if (meta) {
			var dark = value === 'dark' || (!value && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
			meta.setAttribute('content', dark ? '#0b1120' : '#0f766e');
		}
	};

	App.register = function (name, page) {
		App.pages[name] = page;
	};

	/**
	 * آیا یک بخش در تنظیمات سایت روشن است.
	 * اگر نشست هنوز نیامده باشد، روشن فرض می‌شود تا صفحه با خطای
	 * «modules undefined» باز نشود.
	 *
	 * @param {string} name نام بخش.
	 * @returns {boolean}
	 */
	App.module = function (name) {
		if (!App.session || !App.session.modules || typeof App.session.modules !== 'object') {
			return true;
		}

		return App.session.modules[name] !== 0 && App.session.modules[name] !== false;
	};

	/**
	 * پنهان‌کردن قطعی صفحه شروع.
	 * علاوه بر hidden، عنصر از DOM حذف می‌شود تا هیچ قاعده CSS
	 * نتواند دوباره آن را نشان دهد.
	 */
	function hideBoot() {
		var node = document.getElementById('boot');

		if (!node) {
			return;
		}

		node.hidden = true;
		node.style.display = 'none';

		if (node.parentNode) {
			node.parentNode.removeChild(node);
		}
	}

	/* ---------- مسیر ---------- */

	function parseHash() {
		var raw = String(location.hash || '').replace(/^#\/?/, '');
		var queryIndex = raw.indexOf('?');
		var pathPart = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
		var queryPart = queryIndex === -1 ? '' : raw.slice(queryIndex + 1);
		var parts = pathPart.split('/').filter(Boolean);

		return {
			name: parts[0] || 'dashboard',
			id: parts[1] || '',
			parts: parts,
			query: new URLSearchParams(queryPart)
		};
	}

	App.go = function (path, replace) {
		var target = '#/' + String(path).replace(/^#?\/?/, '');

		if (location.hash === target) {
			render();
			return;
		}

		if (replace) {
			history.replaceState(null, '', target);
			render();
		} else {
			location.hash = target;
		}
	};

	/**
	 * گرداننده‌های برگشت.
	 *
	 * صفحه‌هایی که تمام‌صفحه باز می‌شوند (مثل تنظیم قفل) با این فهرست
	 * می‌توانند برگشت را خودشان مدیریت کنند تا کاربر از برنامه بیرون نیفتد.
	 */
	App.backHandlers = [];

	/**
	 * ثبت گرداننده برگشت.
	 *
	 * @param {Function} handler تابعی که true برمی‌گرداند اگر مدیریت کرد.
	 * @returns {Function} تابع حذف.
	 */
	App.pushBackHandler = function (handler) {
		App.backHandlers.push(handler);

		return function () {
			var index = App.backHandlers.indexOf(handler);

			if (index > -1) {
				App.backHandlers.splice(index, 1);
			}
		};
	};

	/**
	 * اجرای گرداننده برگشت فعال (تازه‌ترین اول).
	 *
	 * @returns {boolean} درست اگر یکی مدیریت کرد.
	 */
	App.runBackHandler = function () {
		for (var i = App.backHandlers.length - 1; i >= 0; i--) {
			try {
				if (App.backHandlers[i]()) {
					return true;
				}
			} catch (error) {
				/* نادیده: گرداننده خراب نباید برگشت را قفل کند */
			}
		}

		return false;
	};

	App.back = function () {
		// اگر پنجره‌ای (انتخاب تصویر، بلوک، تنظیمات…) باز است، اول همان
		// بسته می‌شود. قبلاً برگشت کاربر را از صفحه بیرون می‌برد و نوشته
		// نیمه‌کاره رها می‌شد.
		if (UI.closeTopSheet && UI.closeTopSheet()) {
			return;
		}

		if (App.runBackHandler()) {
			return;
		}

		if (history.length > 1) {
			history.back();
		} else {
			App.go('dashboard', true);
		}
	};

	/**
	 * دکمه برگشت سخت‌افزاری گوشی (اندروید).
	 *
	 * APK این تابع را صدا می‌زند؛ «1» یعنی خودمان مدیریت کردیم و «0»
	 * یعنی اپ باید مسیر پیش‌فرض (بازگشت یا بستن) را اجرا کند.
	 *
	 * @returns {string}
	 */
	window.__sbHardwareBack = function () {
		if (UI.closeTopSheet && UI.closeTopSheet()) {
			return '1';
		}

		if (App.runBackHandler()) {
			return '1';
		}

		return '0';
	};

	/* ---------- پوسته ---------- */

	function tabBar(active) {
		var modules = (App.session && App.session.modules) || {};
		var counts = (App.session && App.session.counts) || {};

		// صفحه‌های زیرمجموعه هم تب مربوط خودشان را روشن نگه می‌دارند.
		var parents = {
			content: 'content',
			terms: 'content',
			media: 'content',
			comments: 'comments',
			orders: 'orders',
			products: 'orders',
			health: 'more',
			users: 'more',
			plugins: 'more',
			site: 'more',
			themes: 'more',
			menus: 'more',
			widgets: 'more',
			'site-settings': 'more',
			logs: 'more',
			settings: 'more',
			about: 'more',
			search: 'dashboard'
		};

		var current = parents[active] || active;

		var items = TABS.filter(function (tab) {
			return !tab.module || modules[tab.module];
		}).map(function (tab) {
			var badge = '';
			var value = tab.badge ? Number(counts[tab.badge] || 0) : 0;

			if (value > 0) {
				badge = '<span class="tab-badge">' + (value > 99 ? '99+' : UI.num(value)) + '</span>';
			}

			return '<a href="#/' + tab.name + '" class="tab' + (current === tab.name ? ' active' : '') + '" ' +
				'aria-label="' + UI.esc(tab.label) + '"' + (current === tab.name ? ' aria-current="page"' : '') + '>' +
				badge +
				'<span class="tab-ico">' + Icons.svg(tab.icon, 21) + '</span>' +
				'<span class="tab-label">' + UI.esc(tab.label) + '</span>' +
				'</a>';
		});

		return '<nav class="tabbar">' + items.join('') + '</nav>';
	}

	function topBar(options) {
		options = options || {};
		var site = (App.session && App.session.site) || {};
		var counts = (App.session && App.session.counts) || {};
		var unread = Number(counts.notifications_unread || 0);

		var right = '';

		if (options.back) {
			right += '<button class="icon-btn" data-action="back" aria-label="بازگشت">' + Icons.svg('back', 20) + '</button>';
		}

		right += '<button class="icon-btn" data-action="refresh" aria-label="تازه‌سازی">' + Icons.svg('refresh', 19) + '</button>';

		if (Store.hasLock()) {
			right += '<button class="icon-btn" data-action="lock" aria-label="قفل">' + Icons.svg('lock', 19) + '</button>';
		}

		right += '<button class="icon-btn" data-action="notifications" aria-label="اعلان‌ها">' + Icons.svg('bell', 19) +
			(unread > 0 ? '<span class="badge-dot">' + (unread > 9 ? '9+' : UI.num(unread)) + '</span>' : '') +
			'</button>';

		return '<header class="topbar">' +
			'<div class="topbar-title">' +
			'<span class="topbar-logo">' + Icons.svg('shield', 20) + '</span>' +
			'<div style="min-width:0">' +
			'<div class="topbar-page">' + UI.esc(options.title || 'سایت‌بان') + '</div>' +
			'<span class="site">' + UI.esc(site.name || '') + '</span>' +
			'</div>' +
			'</div>' +
			'<div class="topbar-actions">' + right + '</div>' +
			'</header>';
	}

	App.shell = function (inner, options) {
		options = options || {};
		var app = document.getElementById('app');
		var route = parseHash();

		app.innerHTML =
			(options.offline ? '<div class="offline-bar">حالت آفلاین — اتصال برقرار نیست</div>' : '') +
			topBar(options) +
			'<main class="page" id="page">' + inner + '</main>' +
			tabBar(route.name);
	};

	/* ---------- رندر ---------- */

	async function render() {
		if (App.locked) {
			return;
		}

		if (!API.site) {
			renderConnect();
			return;
		}

		var route = parseHash();
		var page = App.pages[route.name] || App.pages.dashboard;

		// صفحه داشبورد خودش نشست را همراه داده می‌آورد؛ درخواست /me اضافه
		// فقط یک رفت‌وبرگشت کامل به سایت اضافه می‌کند و باز شدن اپ را کند می‌کند.
		if (!App.session && route.name !== 'dashboard') {
			try {
				App.session = await API.get('/me');
			} catch (error) {
				handleLost(error);
				return;
			}
		}

		if (!page) {
			App.shell(UI.empty('🧭', 'این بخش وجود ندارد.'), {});
			return;
		}

		try {
			var result = await page(route);
			var html = typeof result === 'string' ? result : result.html;

			App.shell(html, {
				title: (result && result.title) || 'سایت‌بان',
				back: !!(result && result.back),
				offline: !navigator.onLine
			});

			// محتوای تازه بلافاصله از بالای صفحه دیده شود، حتی پیش از
			// کامل‌شدن mount.
			scrollToTop();

			if (result && typeof result.mount === 'function') {
				result.mount(document.getElementById('page'), route);
			}
		} catch (error) {
			if (error.status === 401) {
				handleLost(error);
				return;
			}

			App.shell(
				'<div class="notice warn">' + UI.esc(error.message || 'خطای نامشخص') + '</div>' +
				'<button class="btn btn-primary btn-block" data-action="refresh">تلاش دوباره</button>',
				{ back: route.name !== 'dashboard' }
			);
		}

		scrollToTop();
	}

	/**
	 * بردن صفحه به بالا.
	 *
	 * چرا چند روش؟
	 * در WebView اندروید گاهی بدنه صفحه اسکرول‌کننده اصلی است و گاهی
	 * عنصر ریشه؛ و اگر محتوا تازه ساخته شده باشد، یک بار اسکرول کافی
	 * نیست. برای همین هم اسکرول‌کننده واقعی پیدا می‌شود و هم چند بار
	 * (بلافاصله، بعد از رسم و کمی بعد) صفر می‌شود.
	 */
	function scrollToTop() {
		function reset() {
			try {
				window.scrollTo(0, 0);
				document.documentElement.scrollTop = 0;
				document.body.scrollTop = 0;

				if (document.scrollingElement) {
					document.scrollingElement.scrollTop = 0;
				}

				var app = document.getElementById('app');

				if (app) {
					app.scrollTop = 0;
				}

				var page = document.getElementById('page');

				if (page) {
					page.scrollTop = 0;
				}
			} catch (error) {
				/* نادیده */
			}
		}

		reset();

		if (typeof window.requestAnimationFrame === 'function') {
			window.requestAnimationFrame(reset);
		}

		setTimeout(reset, 60);
		setTimeout(reset, 220);
	}

	/**
	 * نسخه فعلی اپ.
	 * @returns {string}
	 */
	App.version = function () {
		if (global.SitebanNative && typeof global.SitebanNative.version === 'function') {
			try {
				var value = String(global.SitebanNative.version() || '');
				if (/^\d+(\.\d+)+$/.test(value)) {
					return value;
				}
			} catch (error) {
				/* نادیده */
			}
		}
		return 'web';
	};

	/**
	 * مقایسه دو نسخه عددی.
	 * @param {string} a نسخه اول.
	 * @param {string} b نسخه دوم.
	 * @returns {number} مثبت اگر a بزرگ‌تر باشد.
	 */
	App.compareVersions = function (a, b) {
		var left = String(a || '').split('.').map(function (part) { return parseInt(part, 10) || 0; });
		var right = String(b || '').split('.').map(function (part) { return parseInt(part, 10) || 0; });
		var size = Math.max(left.length, right.length);

		for (var i = 0; i < size; i++) {
			var diff = (left[i] || 0) - (right[i] || 0);
			if (diff !== 0) {
				return diff;
			}
		}

		return 0;
	};

	/**
	 * باز کردن یک آدرس بیرونی (مثل پیشخوان وردپرس).
	 * در اپ اندروید همان WebView خودش باز می‌کند تا کاربر از برنامه بیرون نرود.
	 * @param {string} url آدرس.
	 */
	/**
	 * اعلام آدرس سایت متصل به APK.
	 *
	 * فقط همین دامنه بعد از این داخل اپ باز می‌شود و لینک‌های ناشناس به
	 * مرورگر می‌روند؛ این‌طور هیچ صفحه‌ای بیرون از سایت کاربر به پل بومی
	 * (اثر انگشت) دسترسی ندارد.
	 */
	App.syncOrigin = function () {
		try {
			if (!global.SitebanNative || typeof global.SitebanNative.setOrigin !== 'function') {
				return;
			}

			var base = (API.site && API.site.base) || '';

			if (base) {
				global.SitebanNative.setOrigin(base);
			}
		} catch (error) {
			// بی‌اثر است؛ فقط محدودیت اضافه نمی‌شود.
		}
	};

	App.openUrl = function (url) {
		var target = String(url || '').trim();

		if (!target) {
			return;
		}

		if (/SitebanApp\//.test(navigator.userAgent)) {
			location.href = 'siteban://open?url=' + encodeURIComponent(target);
			return;
		}

		location.href = target;
	};

	/**
	 * ورود یک‌کلیکی به پیشخوان وردپرس.
	 *
	 * افزونه یک لینک ورود یک‌بارمصرف دوساعته می‌سازد؛ کاربر بدون دانستن نام
	 * کاربری و رمز وردپرس وارد پیشخوان می‌شود. لینک بعد از ورود باطل می‌شود.
	 *
	 * @param {HTMLElement} button دکمه‌ای که وضعیت انتظار رویش نشان داده می‌شود.
	 * @returns {Promise<void>}
	 */
	App.openWpAdmin = async function (button) {
		var label = button ? button.innerHTML : '';
		var base = (API.site && API.site.base) || '';

		if (button) {
			button.disabled = true;
			button.innerHTML = '<span class="spin"></span> در حال ساخت لینک ورود…';
		}

		try {
			var result = await API.post('/admin-login', {});
			var url = result && result.url;

			if (!url) {
				throw new Error('لینک ورود ساخته نشد. یک بار دیگر تلاش کنید.');
			}

			App.openUrl(url);
		} catch (error) {
			// اگر ساخت لینک ممکن نبود، مسیر جایگزین پیشنهاد می‌شود.
			UI.sheet({
				title: 'ورود به پیشخوان',
				html: '<p class="small">' + UI.esc(error.message || 'ورود خودکار ممکن نشد.') + '</p>' +
					'<p class="tiny muted">می‌توانید صفحه ورود وردپرس را باز کنید و با نام کاربری خودتان وارد شوید.</p>' +
					'<div class="row" style="margin-top:14px;gap:8px">' +
					'<button class="btn btn-block" data-go-login' + (base ? '' : ' disabled') + '>باز کردن صفحه ورود وردپرس</button>' +
					'<button class="btn btn-ghost btn-block" data-close>بستن</button>' +
					'</div>',
				onMount: function (root, close) {
					root.querySelector('[data-close]').addEventListener('click', close);

					var go = root.querySelector('[data-go-login]');
					if (base) {
						go.addEventListener('click', function () {
							close();
							App.openUrl(base.replace(/\/$/, '') + '/wp-login.php');
						});
					}
				}
			});
		} finally {
			if (button) {
				button.disabled = false;
				button.innerHTML = label;
			}
		}
	};

	App.refresh = async function (silent) {
		App.session = null;
		App.lastDash = null;

		if (!silent) {
			try {
				App.session = await API.get('/me');
			} catch (error) {
				handleLost(error);
				return;
			}
		}

		await render();
	};

	// خطاهایی که یعنی کلید این دستگاه دیگر روی سایت معتبر نیست.
	var HARD_AUTH_CODES = [
		'sb_device_revoked',
		'sb_unknown_device',
		'sb_bad_secret',
		'sb_missing_token',
		'sb_bad_token',
		'sb_user_missing'
	];

	/**
	 * آیا خطا یعنی اتصال باید از نو ساخته شود؟
	 * @param {object} error خطای API.
	 * @returns {boolean}
	 */
	function isHardAuthError(error) {
		if (!error || error.status !== 401) {
			return false;
		}

		// پیام ناشناخته از سایت (مثلاً فایروال یا افزونه امنیتی) دلیل پاک‌کردن اتصال نیست.
		if (!error.code) {
			return false;
		}

		return HARD_AUTH_CODES.indexOf(error.code) !== -1;
	}

	function handleLost(error) {
		App.session = null;

		if (!isHardAuthError(error)) {
			var app = document.getElementById('app');
			var message = (error && error.message) || 'شروع نشست ممکن نشد.';

			app.hidden = false;
			app.innerHTML =
				'<div class="auth-wrap">' +
				'<div class="auth-logo">🛡</div>' +
				'<h1 class="auth-title">دسترسی به حساب سایت باز نشد</h1>' +
				'<p class="auth-sub">' + UI.esc(message) + '</p>' +
				'<button class="btn btn-primary btn-block" id="lost-retry">تلاش دوباره</button>' +
				'<button class="btn btn-block btn-ghost" id="lost-other" style="margin-top:8px">اتصال با کد تازه</button>' +
				'<button class="btn btn-block btn-ghost" id="lost-diag" style="margin-top:8px">🩺 بررسی مشکل اتصال</button>' +
				'</div>';

			app.querySelector('#lost-retry').addEventListener('click', function () {
				location.reload();
			});

			app.querySelector('#lost-other').addEventListener('click', function () {
				renderConnect('با آدرس اتصال تازه از پیشخوان، دوباره وصل شوید.');
			});

			app.querySelector('#lost-diag').addEventListener('click', async function () {
				var steps = await API.diagnose(API.site ? API.site.base : '');
				UI.sheet({
					title: 'نتیجه بررسی اتصال',
					html: '<div class="stack">' + steps.map(function (item) {
						return '<div class="row-between small" style="align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line)">' +
							'<span style="white-space:nowrap">' + (item.ok ? '✅' : '❌') + ' ' + UI.esc(item.step) + '</span>' +
							'<span class="tiny muted" style="text-align:left">' + UI.esc(item.detail) + '</span>' +
							'</div>';
					}).join('') + '</div>'
				});
			});

			return;
		}

		if (API.site) {
			Store.removeSite(API.site.id);
			API.site = Store.active();
			API.router = API.site ? API.site.router : 'pretty';
		}

		App.locked = false;
		renderConnect('دسترسی این دستگاه لغو شده است؛ با کد تازه وصل شوید.');
	}

	/* ================= آدرس سایت ================= */

	function normalizeUrlInput(value) {
		return String(value || '').trim().replace(/\s+/g, '');
	}

	async function connectSite(rawBase, code, onProgress) {
		var base = normalizeUrlInput(rawBase);
		var cleanCode = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

		// اگر کاربر کل «آدرس اتصال» را چسبانده باشد، همان‌جا آدرس و کد جدا می‌شوند.
		var link = API.parsePairLink(base);

		if (link && link.code) {
			if (link.base) {
				base = link.base;
			}
			if (!cleanCode || cleanCode.length !== 8) {
				cleanCode = link.code;
			}
		}

		if (!base) {
			throw new Error('آدرس سایت را وارد کنید.');
		}

		if (cleanCode.length !== 8) {
			throw new Error('کد اتصال باید ۸ کاراکتر باشد.');
		}

		if (onProgress) {
			onProgress('در حال بررسی سایت…');
		}

		var result = await API.pair(base, cleanCode);

		if (onProgress) {
			onProgress('در حال آماده‌سازی…');
		}

		App.session = null;
		App.lastNotificationId = null;

		return result;
	}

	/* ================= صفحه اتصال ================= */

	function renderConnect(notice) {
		App.locked = false;

		var app = document.getElementById('app');
		var boot = document.getElementById('boot');
		var sites = Store.sites();
		var hashRoute = parseHash();
		var presetCode = hashRoute.query.get('c') || '';
		var siteParam = hashRoute.query.get('site') || '';
		var prefill = siteParam;

		hideBoot();

		app.hidden = false;

		app.innerHTML =
			'<div class="auth-wrap">' +
			'<div class="auth-logo">🛡</div>' +
			'<h1 class="auth-title">سایت‌بان</h1>' +
			'<p class="auth-sub">مدیریت سایت وردپرس از گوشی — امن، بدون سرور واسط</p>' +

			(notice ? '<div class="notice warn">' + UI.esc(notice) + '</div>' : '') +

			'<div class="card">' +
			'<div class="field">' +
			'<label>آدرس اتصال</label>' +
			'<input class="input" id="pair-site" inputmode="url" autocomplete="off" dir="ltr" placeholder="https://example.com/saiteban/#/pair?c=ABC12345" value="' + UI.esc(prefill) + '" />' +
			'<em class="hint">در پیشخوان: سایت‌بان → اتصال اپ → «کپی آدرس اتصال». همین آدرس را اینجا بچسبانید؛ آدرس سایت و کد با هم وارد می‌شوند. اگر فقط آدرس سایت را هم بزنید، کد را جدا وارد کنید.</em>' +
			'</div>' +

			'<div class="field">' +
			'<label>کد اتصال (اگر آدرس اتصال ندارید)</label>' +
			'<input class="input code-input" id="pair-code" inputmode="text" autocomplete="off" maxlength="8" placeholder="ABCD2345" value="' + UI.esc(presetCode) + '" />' +
			'<em class="hint">اگر آدرس اتصال را چسبانده باشید، این کادر خودش پر می‌شود.</em>' +
			'</div>' +

			'<button class="btn btn-primary btn-block" id="pair-submit">اتصال به سایت</button>' +
			'<button class="btn btn-block" id="pair-scan" style="margin-top:8px">📷 اسکن QR</button>' +
			'<button class="btn btn-block btn-ghost" id="pair-diag" style="margin-top:8px">🩺 بررسی مشکل اتصال</button>' +
			'<div id="pair-error" class="notice warn hidden" style="margin-top:12px"></div>' +
			'<div id="pair-progress" class="tiny muted hidden" style="margin-top:10px;text-align:center"></div>' +
			'</div>' +

			(sites.length ? '<div class="card">' +
				'<div class="card-title">سایت‌های قبلی</div>' +
				'<div class="stack">' + sites.map(function (site) {
					return '<button class="btn btn-block" data-old="' + UI.esc(site.id) + '" style="justify-content:flex-start;text-align:right">' +
						'<span style="font-size:16px">🌐</span>' +
						'<span style="flex:1;min-width:0;margin-inline-start:8px">' +
						'<strong style="display:block">' + UI.esc(site.name) + '</strong>' +
						'<span class="tiny muted" dir="ltr" style="display:block;overflow:hidden;text-overflow:ellipsis">' + UI.esc(site.base) + '</span>' +
						'</span></button>';
				}).join('') + '</div></div>' : '') +

			'<div class="card">' +
			'<div class="card-title">چطور وصل شوم؟</div>' +
			'<ol class="auth-steps">' +
			'<li>افزونه «سایت‌بان» را در سایت وردپرس نصب و فعال کنید.</li>' +
			'<li>در پیشخوان به «سایت‌بان → اتصال اپ» بروید.</li>' +
			'<li>دکمه «ساخت آدرس اتصال» را بزنید.</li>' +
			'<li>«کپی آدرس اتصال» را بزنید و همان را در کادر بالا بچسبانید.</li>' +
			'<li>بعد از اتصال، یک رمز چهار تا شش رقمی یا الگو برای خود برنامه می‌گذارید.</li>' +
			'</ol>' +
			'<p class="tiny muted" style="margin-top:10px">این اپ رمز عبور شما را ذخیره نمی‌کند؛ فقط یک کلید مخصوص همین گوشی می‌گیرد.</p>' +
			'</div>' +

			'<div id="install-slot"></div>' +
			'</div>';

		var siteInput = app.querySelector('#pair-site');
		var codeInput = app.querySelector('#pair-code');
		var button = app.querySelector('#pair-submit');
		var errorBox = app.querySelector('#pair-error');
		var progress = app.querySelector('#pair-progress');

		function showError(message) {
			errorBox.textContent = message;
			errorBox.classList.remove('hidden');
		}

		function normalizeCode(value) {
			return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
		}

		codeInput.addEventListener('input', function () {
			codeInput.value = normalizeCode(codeInput.value);
		});

		// چسباندن «آدرس اتصال» در کادر آدرس سایت: آدرس و کد با هم پر می‌شوند.
		function absorbConnectLink() {
			var value = siteInput.value.trim();

			if (value.length < 12 || !/[?&#]c=/.test(value)) {
				return;
			}

			var link = API.parsePairLink(value);

			if (!link || !link.code) {
				return;
			}

			if (link.base) {
				siteInput.value = link.base;
			}

			codeInput.value = link.code;
		}

		siteInput.addEventListener('paste', function () {
			setTimeout(absorbConnectLink, 30);
		});

		siteInput.addEventListener('blur', absorbConnectLink);

		function busy(state, label) {
			button.disabled = state;
			button.innerHTML = state ? '<span class="spin"></span> ' + UI.esc(label || 'در حال اتصال…') : 'اتصال به سایت';
		}

		async function submit() {
			errorBox.classList.add('hidden');
			errorBox.textContent = '';
			progress.classList.remove('hidden');
			progress.textContent = 'در حال بررسی سایت…';
			busy(true);

			try {
				var result = await connectSite(siteInput.value, codeInput.value);

				progress.textContent = '';
				progress.classList.add('hidden');

				UI.toast('به ' + result.record.name + ' متصل شدید', 'ok');

				history.replaceState(null, '', '#/dashboard');

				if (Store.hasLock()) {
					App.locked = false;
					enterApp();
				} else {
					renderLockSetup({ firstRun: true });
				}
			} catch (error) {
				progress.classList.add('hidden');
				showError(error.message);
				busy(false);
			}
		}

		button.addEventListener('click', submit);

		codeInput.addEventListener('keydown', function (event) {
			if (event.key === 'Enter') {
				submit();
			}
		});

		siteInput.addEventListener('keydown', function (event) {
			if (event.key === 'Enter') {
				codeInput.focus();
			}
		});

		app.querySelector('#pair-diag').addEventListener('click', async function () {
			var target = normalizeUrlInput(siteInput.value);
			errorBox.classList.add('hidden');
			progress.classList.remove('hidden');
			progress.textContent = 'در حال بررسی…';

			var steps = await API.diagnose(target);

			progress.classList.add('hidden');

			UI.sheet({
				title: 'نتیجه بررسی اتصال',
				html: '<div class="stack">' + steps.map(function (item) {
					return '<div class="row-between small" style="align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line)">' +
						'<span style="white-space:nowrap">' + (item.ok ? '✅' : '❌') + ' ' + UI.esc(item.step) + '</span>' +
						'<span class="tiny muted" style="text-align:left">' + UI.esc(item.detail) + '</span>' +
						'</div>';
				}).join('') + '</div>' +
				'<p class="tiny muted" style="margin-top:10px">اگر «دسترسی به سرور» سبز بود ولی «REST» قرمز، مشکل از هدر CORS یا فایروال سایت است.</p>'
			});
		});

		app.querySelector('#pair-scan').addEventListener('click', function () {
			scanQR(function (text) {
				var parsed = API.parsePairLink(text);

				if (!parsed || !parsed.code) {
					showError('در تصویر کد اتصال پیدا نشد.');
					return;
				}

				if (parsed.base) {
					siteInput.value = parsed.base;
				}

				codeInput.value = parsed.code;

				if (!normalizeUrlInput(siteInput.value)) {
					showError('آدرس سایت را وارد کنید.');
					siteInput.focus();
					return;
				}

				submit();
			});
		});

		app.querySelectorAll('[data-old]').forEach(function (node) {
			node.addEventListener('click', function () {
				var id = node.getAttribute('data-old');
				API.useSite(id);
				App.session = null;

				if (Store.hasLock()) {
					showLockScreen();
				} else {
					enterApp();
				}
			});
		});

		renderInstallCard(app.querySelector('#install-slot'));

		// اگر اپ از روی خود سایت وردپرس سرو می‌شود، آدرس را از قبل پر کن.
		// (روی هاست ثابت مثل GitHub Pages این کار انجام نمی‌شود.)
		function autoConnect() {
			if (presetCode && normalizeUrlInput(siteInput.value)) {
				submit();
			}
		}

		if (!prefill) {
			detectSelfHosted().then(function (detected) {
				if (detected && siteInput && !siteInput.value.trim()) {
					siteInput.value = detected;
					autoConnect();
				}
			});
		}

		if (presetCode && prefill) {
			setTimeout(submit, 400);
		} else if (presetCode) {
			setTimeout(autoConnect, 1200);
		}
	}

	/* ---------- کارت نصب ---------- */

	/**
	 * آیا همین دامنه یک سایت وردپرس با سایت‌بان است؟
	 * @returns {Promise<string>} آدرس یا رشته خالی.
	 */
	async function detectSelfHosted() {
		var path = String(location.pathname || '');

		// فقط در مسیر /saiteban/ معنی دارد.
		if (!/\/saiteban\/?$/i.test(path)) {
			return '';
		}

		try {
			var response = await fetch('/wp-json/saiteban/v1/ping', {
				headers: { Accept: 'application/json' },
				credentials: 'omit',
				cache: 'no-store'
			});

			if (!response.ok) {
				return '';
			}

			var data = await response.json();

			return data && data.plugin === 'saiteban' ? location.origin : '';
		} catch (error) {
			return '';
		}
	}

	function renderInstallCard(slot) {
		if (!slot) {
			return;
		}

		var standalone = window.matchMedia('(display-mode: standalone)').matches
			|| navigator.standalone === true
			|| /SitebanApp/i.test(navigator.userAgent);

		if (standalone) {
			slot.innerHTML = '';
			return;
		}

		var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

		slot.innerHTML =
			'<div class="card install-card">' +
			'<div class="card-title">📲 نصب روی گوشی</div>' +
			'<p class="small muted" style="margin:0 0 10px">این اپ را روی صفحه اصلی نصب کنید تا تمام‌صفحه و با آیکون خودش باز شود.</p>' +
			(isIOS
				? '<p class="small">در سافاری: دکمه <strong>اشتراک‌گذاری</strong> → <strong>Add to Home Screen</strong></p>'
				: '<button class="btn btn-block" id="install-app">نصب روی گوشی</button>' +
					'<p class="tiny muted" style="margin-top:8px;text-align:center">یا از منوی مرورگر «افزودن به صفحه اصلی» را بزنید.</p>') +
			'</div>';

		var button = slot.querySelector('#install-app');

		if (button) {
			button.addEventListener('click', async function () {
				if (!App.installPrompt) {
					UI.toast('از منوی مرورگر «افزودن به صفحه اصلی» را بزنید.', 'err');
					return;
				}

				App.installPrompt.prompt();
				await App.installPrompt.userChoice;
				App.installPrompt = null;
			});
		}
	}

	/* ================= صفحه قفل ================= */

	function showLockScreen() {
		App.locked = true;
		document.body.classList.add('lock-screen');

		var app = document.getElementById('app');
		var boot = document.getElementById('boot');
		var site = API.site || {};
		var lock = Store.lock();

		hideBoot();

		app.hidden = false;

		var blocked = Lock.blockedUntil();

		if (blocked > 0) {
			app.innerHTML = '<div class="auth-wrap"><div class="lock-body"><div class="lock-head">' +
				'<div class="lock-avatar">' + Icons.svg('clock', 30) + '</div><h2>کمی صبر کنید</h2>' +
				'<p class="lock-sub" data-wait></p></div></div></div>';

			var waitNode = app.querySelector('[data-wait]');

			var tick = function () {
				var left = Lock.blockedUntil();

				if (left <= 0) {
					showLockScreen();
					return;
				}

				waitNode.textContent = 'تا ' + UI.num(Math.ceil(left / 1000)) + ' ثانیه دیگر دوباره تلاش کنید.';
				setTimeout(tick, 500);
			};

			tick();
			return;
		}

		var bioReady = lock.type === 'bio' && (lock.native || !!Lock.hasNativeBridge() || !!lock.credId);
		var host = document.createElement('div');
		host.className = 'auth-wrap';
		app.innerHTML = '';
		app.appendChild(host);

		function unlocked() {
			Lock.resetFailures();
			App.locked = false;
			App.bioPrompted = false;
			document.body.classList.remove('lock-screen');
			enterApp();
		}

		function wrong(entered) {
			var state = Lock.registerFailure();
			var expected = Store.lock().len || 0;

			if (state.delay) {
				UI.toast('تلاش‌های ناموفق زیاد شد؛ ' + UI.num(state.delay) + ' ثانیه صبر کنید.', 'err');
				setTimeout(showLockScreen, 50);
			} else if (expected && entered !== expected) {
				UI.toast('رمز شما ' + UI.num(expected) + ' رقم است؛ ' + UI.num(entered) + ' رقم وارد کردید.', 'err');
			}

			return false;
		}

		function forgot() {
			UI.confirm(
				'اگر قفل را فراموش کرده‌اید، باید با یک کد اتصال تازه از پیشخوان سایت دوباره وصل شوید. ادامه می‌دهید؟',
				function () {
					Store.clearLock();
					document.body.classList.remove('lock-screen');
					if (API.site) {
						Store.removeSite(API.site.id);
						API.site = Store.active();
					}
					App.locked = false;
					renderConnect('برای بازیابی دسترسی، کد اتصال تازه بسازید.');
				},
				'شروع دوباره'
			);
		}

		var extra =
			'<div class="lock-foot">' +
			'<button class="btn btn-ghost btn-sm" data-forgot>رمز را فراموش کرده‌ام</button>' +
			'</div>';

		if (lock.type === 'pattern') {
			Lock.renderPattern(host, {
				title: 'الگو را بکشید',
				subtitle: site.name || '',
				icon: 'grid',
				extra: extra,
				onSubmit: function (seq) {
					return Lock.checkPattern(lockedLock(), seq).then(function (ok) {
						if (ok) {
							unlocked();
							return true;
						}
						return wrong();
					});
				}
			});
		} else {
			Lock.renderPinPad(host, {
				title: bioReady ? 'رمز یا اثر انگشت' : 'رمز را وارد کنید',
				subtitle: site.name || '',
				length: lock.len || 4,
				icon: bioReady ? 'fingerprint' : 'lock',
				bio: bioReady,
				extra: extra,
				onBio: bioReady ? runBio : null,
				onSubmit: function (pin) {
					return Lock.checkPin(lockedLock(), pin).then(function (ok) {
						if (ok) {
							unlocked();
							return true;
						}
						return wrong(pin.length);
					}).catch(function (error) {
						UI.toast('بررسی رمز ممکن نشد: ' + error.message, 'err');
						return false;
					});
				}
			});
		}

		var forgotButton = host.querySelector('[data-forgot]');

		if (forgotButton) {
			forgotButton.addEventListener('click', forgot);
		}

		var bioAttempts = 0;
		var bioBusy = false;

		if (bioReady) {
			// یک بار خودکار پیشنهاد می‌شود؛ نه در هر بار رندر.
			if (!App.bioPrompted) {
				App.bioPrompted = true;
				setTimeout(runBio, 450);
			} else {
				Lock.showNotice('برای ورود دکمه اثر انگشت را بزنید.', '');
			}
		}

		async function runBio() {
			if (bioBusy) {
				return;
			}

			bioBusy = true;
			bioAttempts += 1;

			Lock.showNotice('در انتظار تأیید اثر انگشت…', '');

			try {
				var ok = await Lock.verifyBio(lockedLock());

				if (ok) {
					Lock.clearNotice();
					unlocked();
					return;
				}

				Lock.showNotice('تأیید انجام نشد. دوباره تلاش کنید یا رمز را بزنید.', 'err');
			} catch (error) {
				var reason = (error && error.message) ? String(error.message) : '';

				// پیام خود سیستم‌عامل را نشان می‌دهیم، نه یک جمله کلی.
				Lock.showNotice(
					reason && reason !== 'لغو شد.'
						? 'اثر انگشت انجام نشد: ' + reason + ' — می‌توانید رمز را وارد کنید.'
						: 'اثر انگشت لغو شد. رمز را وارد کنید یا دوباره تلاش کنید.',
					'err'
				);

				// بعد از چند خطای پشت‌سرهم، دکمه اثر انگشت را کنار می‌گذاریم
				// تا کاربر گیر نکند و مستقیم رمز بزند.
				if (bioAttempts >= 3) {
					var bioBtn = host.querySelector('[data-bio]');

					if (bioBtn) {
						bioBtn.hidden = true;
					}
				}
			} finally {
				bioBusy = false;
			}
		}
	}

	function lockedLock() {
		return Store.lock();
	}

	/* ================= تنظیم قفل ================= */

	function renderLockSetup(options) {
		options = options || {};

		var app = document.getElementById('app');
		var boot = document.getElementById('boot');
		var site = API.site || {};

		hideBoot();

		document.body.classList.remove('lock-screen');
		App.bioPrompted = false;

		app.hidden = false;
		app.innerHTML = '';

		var host = document.createElement('div');
		host.className = 'auth-wrap';

		var step = 'choose';
		var removeBack = null;

		// برگشت (دکمه اپ و دکمه گوشی) اول یک مرحله عقب می‌رود و اگر در
		// مرحله اول بودیم، از تنظیم قفل بیرون می‌آید؛ برنامه بسته نمی‌شود.
		if (App.pushBackHandler) {
			removeBack = App.pushBackHandler(function () {
				if (step === 'choose') {
					finish();
					return true;
				}

				paintChoose();
				return true;
			});
		}

		function paintChoose() {
			step = 'choose';

			host.innerHTML =
				'<div class="lock-body">' +
				(!options.firstRun
					? '<button class="btn btn-sm btn-ghost lock-back" data-lock-back>' + Icons.svg('back', 15) + ' بازگشت</button>'
					: '') +
				'<div class="lock-head">' +
				'<div class="lock-avatar">' + Icons.svg('lock', 30) + '</div>' +
				'<h2>' + (options.firstRun ? 'یک قفل برای اپ بگذارید' : 'قفل اپ') + '</h2>' +
				'<p class="lock-sub">' + UI.esc(site.name || '') + ' — هر بار باز کردن اپ از شما رمز می‌خواهد.</p>' +
				'</div>' +

				'<div class="lock-options">' +
				'<button class="lock-option" data-type="pin"><span class="lo-icon">' + Icons.svg('grid', 20) + '</span><span class="lo-text"><strong>پین عددی</strong><em>۴ تا ۶ رقم؛ ساده و سریع</em></span><span class="lo-arrow">' + Icons.svg('back', 18) + '</span></button>' +
				'<button class="lock-option" data-type="pattern"><span class="lo-icon">' + Icons.svg('star', 20) + '</span><span class="lo-text"><strong>الگوی ۹ نقطه‌ای</strong><em>بدون نگاه‌کردن هم می‌شود کشید</em></span><span class="lo-arrow">' + Icons.svg('back', 18) + '</span></button>' +
				'<button class="lock-option" data-type="bio" hidden><span class="lo-icon">' + Icons.svg('shield', 20) + '</span><span class="lo-text"><strong>اثر انگشت / چهره</strong><em>با پین پشتیبان برای مواقع لازم</em></span><span class="lo-arrow">' + Icons.svg('back', 18) + '</span></button>' +
				'</div>' +

				'<p class="tiny muted lock-note">این رمز فقط برای باز کردن همین برنامه است و ربطی به رمز وردپرس ندارد.</p>' +

				(options.firstRun
					? '<button class="btn btn-ghost btn-block" data-skip style="margin-top:14px">فعلاً بدون قفل</button>'
					: '<button class="btn btn-block" data-cancel style="margin-top:14px">انصراف</button>') +
				'</div>';

			host.querySelectorAll('[data-type]').forEach(function (button) {
				button.addEventListener('click', function () {
					var type = button.getAttribute('data-type');

					if (type === 'pin') {
						paintPin();
					} else if (type === 'pattern') {
						paintPattern();
					} else {
						paintBio();
					}
				});
			});

			var skip = host.querySelector('[data-skip]');
			if (skip) {
				skip.addEventListener('click', function () {
					Store.clearLock();
					finish();
				});
			}

			var cancel = host.querySelector('[data-cancel]');
			if (cancel) {
				cancel.addEventListener('click', function () {
					finish();
				});
			}

			var backTop = host.querySelector('[data-lock-back]');
			if (backTop) {
				backTop.addEventListener('click', finish);
			}
		}

		function finish() {
			if (removeBack) {
				removeBack();
				removeBack = null;
			}

			if (options.onDone) {
				options.onDone();
			} else {
				enterApp();
			}
		}

		function paintPin() {
			// انتخاب طول پین: ۴ رقم سریع‌تر، ۶ رقم امن‌تر.
			host.innerHTML =
				'<div class="lock-body">' +
				'<div class="lock-head">' +
				'<div class="lock-avatar">' + Icons.svg('grid', 30) + '</div>' +
				'<h2>طول پین را انتخاب کنید</h2>' +
				'<p class="lock-sub">هر بار باز کردن اپ همین تعداد رقم می‌خواهید.</p>' +
				'</div>' +
				'<div class="lock-options">' +
				'<button class="lock-option" data-len="4"><span class="lo-icon">4</span><span class="lo-text"><strong>۴ رقمی</strong><em>سریع‌تر، برای گوشی شخصی</em></span><span class="lo-arrow">' + Icons.svg('back', 18) + '</span></button>' +
				'<button class="lock-option" data-len="6"><span class="lo-icon">6</span><span class="lo-text"><strong>۶ رقمی</strong><em>امن‌تر، پیشنهادی</em></span><span class="lo-arrow">' + Icons.svg('back', 18) + '</span></button>' +
				'</div>' +
				'<button class="btn btn-ghost btn-block" data-back style="margin-top:14px">بازگشت</button>' +
				'</div>';

			host.querySelectorAll('[data-len]').forEach(function (button) {
				button.addEventListener('click', function () {
					startPin(Number(button.getAttribute('data-len')));
				});
			});

			host.querySelector('[data-back]').addEventListener('click', paintChoose);
		}

		function startPin(length) {
			var first = '';

			Lock.renderPinPad(host, {
				title: 'پین جدید را وارد کنید',
				subtitle: length + ' رقم، بعد «تأیید» را بزنید',
				length: length,
				min: length,
				confirm: true,
				icon: 'pin',
				onSubmit: function (value) {
					first = value;

					setTimeout(function () {
						Lock.renderPinPad(host, {
							title: 'پین را دوباره وارد کنید',
							subtitle: 'برای اطمینان',
							length: length,
							min: length,
							icon: 'pin',
							wrongMessage: 'تکرار پین مطابقت ندارد',
							onSubmit: async function (second) {
								if (second !== first) {
									return false;
								}

								var lock = await Lock.makePin(first);
								Store.setLock(lock);
								UI.toast('قفل پین فعال شد', 'ok');
								finish();
								return true;
							}
						});
					}, 200);

					return true;
				}
			});
		}

		function paintPattern() {
			var first = null;

			Lock.renderPattern(host, {
				title: 'الگوی جدید را بکشید',
				subtitle: 'حداقل ۴ نقطه',
				onSubmit: function (seq) {
					first = seq.slice();

					setTimeout(function () {
						Lock.renderPattern(host, {
							title: 'الگو را دوباره بکشید',
							subtitle: 'برای اطمینان',
							wrongMessage: 'الگو مطابقت ندارد',
							onSubmit: async function (second) {
								if (second.join('') !== first.join('')) {
									return false;
								}

								var lock = await Lock.makePattern(first);
								Store.setLock(lock);
								UI.toast('قفل الگو فعال شد', 'ok');
								finish();
								return true;
							}
						});
					}, 200);

					return true;
				}
			});
		}

		function paintBio() {
			Lock.renderPinPad(host, {
				title: 'پین پشتیبان بگیرید',
				subtitle: 'اگر اثر انگشت یا چهره کار نکرد، با این وارد می‌شوید',
				length: 6,
				min: 4,
				confirm: true,
				icon: 'pin',
				onSubmit: async function (pin) {
					var useNative = Lock.hasNativeBridge();
					var lock;

					try {
						if (useNative) {
							// در اپ اندروید، تأیید با اثر انگشت خود سیستم انجام می‌شود.
							lock = await Lock.makeBio(pin, true);
						} else {
							var credId = await Lock.registerBio();
							lock = await Lock.makeBio(pin, false);
							lock.credId = credId;
						}

						Store.setLock(lock);
						UI.toast('قفل اثر انگشت فعال شد', 'ok');
						finish();
						return true;
					} catch (error) {
						// اگر بیومتریک ممکن نشد، پین به‌تنهایی ذخیره می‌شود.
						var fallback = await Lock.makePin(pin);
						Store.setLock(fallback);
						UI.toast('اثر انگشت ثبت نشد؛ پین فعال شد.', 'err');
						finish();
						return true;
					}
				}
			});
		}

		paintChoose();

		Lock.bioSupported().then(function (supported) {
			var bioButton = host.querySelector('[data-type="bio"]');
			if (bioButton && supported) {
				bioButton.hidden = false;
			}
		});

		app.appendChild(host);
	}

	App.openLockSettings = renderLockSetup;

	/* ================= ورود به اپ ================= */

	async function enterApp() {
		var boot = document.getElementById('boot');
		var app = document.getElementById('app');

		hideBoot();

		app.hidden = false;

		App.syncOrigin();

		try {
			App.session = await API.get('/me');
		} catch (error) {
			if (error.status === 401) {
				handleLost(error);
				return;
			}

			app.innerHTML =
				'<div class="auth-wrap">' +
				'<div class="auth-logo">🛡</div>' +
				'<h1 class="auth-title">سایت در دسترس نیست</h1>' +
				'<p class="auth-sub">' + UI.esc(error.message) + '</p>' +
				'<button class="btn btn-primary btn-block" id="retry">تلاش دوباره</button>' +
				'<button class="btn btn-block btn-ghost" id="other" style="margin-top:8px">سایت دیگر / اتصال دوباره</button>' +
				'</div>';

			app.querySelector('#retry').addEventListener('click', function () {
				location.reload();
			});

			app.querySelector('#other').addEventListener('click', function () {
				renderConnect();
			});

			return;
		}

		await render();
		startPolling();
	}

	/* ---------- داشبورد ---------- */

	var iconByType = {
		order_new: '🛒',
		order_status: '📦',
		comment_new: '💬',
		user_new: '👤',
		update_available: '⬆️',
		login_fail: '🔐',
		ssl_expiring: '🔒',
		disk_low: '💾'
	};

	App.register('dashboard', async function () {
		// کش کوتاه‌مدت: برگشت به خانه فوراً باز می‌شود و درخواست تکراری
		// نمی‌فرستد. دکمه بروزرسانی و ورود دوباره به اپ آن را تازه می‌کند.
		var cached = App.lastDash;
		var data;

		if (cached && Date.now() - cached.at < 45000) {
			data = cached.data;
		} else {
			data = await API.get('/dashboard');
			App.lastDash = { at: Date.now(), data: data };
		}

		App.dashboard = data;
		App.session = data.session;

		var site = data.session.site;

		// شمارش‌ها از پاسخ /stats می‌آید؛ اگر نبود از نشست.
		// (نسخه‌های قبلی کلیدهای آمار را نداشتند و همه صفر می‌شدند.)
		var counts = data.stats || data.session.counts || {};
		var visits = data.visits || null;
		var woo = data.woo;
		var health = data.health;
		var user = data.session.user || {};
		var symbol = (woo && woo.symbol) || '';
		var html = '';

		/* ---------- هدر خوش‌آمد ---------- */
		var hour = new Date().getHours();
		var greeting = hour < 12 ? 'صبح بخیر' : (hour < 18 ? 'ظهر بخیر' : 'شب بخیر');

		html += '<section class="dash-hero">' +
			'<div class="dash-hero-main">' +
			'<div class="dash-hello">' + UI.esc(greeting) + '، ' + UI.esc((user.name || '').split(' ')[0] || 'مدیر') + '</div>' +
			'<div class="dash-site">' + UI.esc(site.name || '') + '</div>' +
			'<div class="dash-sub">' + Icons.svg('globe', 13) + ' <span dir="ltr">' + UI.esc((site.url || '').replace(/^https?:\/\//, '').replace(/\/$/, '')) + '</span>' +
			'<span class="dot-sep"></span>' + Icons.svg('pulse', 13) + ' وردپرس ' + UI.esc(site.wp_version || '') + '</div>' +
			((Number(counts.comments_pending) || Number(counts.orders_pending) || Number(counts.updates))
				? '<div class="dash-badges">' +
					(Number(counts.comments_pending) ? '<span class="dash-badge">' + UI.num(counts.comments_pending) + ' دیدگاه در انتظار</span>' : '') +
					(Number(counts.orders_pending) ? '<span class="dash-badge">' + UI.num(counts.orders_pending) + ' سفارش در انتظار</span>' : '') +
					(Number(counts.updates) ? '<span class="dash-badge">' + UI.num(counts.updates) + ' بروزرسانی</span>' : '') +
					'</div>'
				: '') +
			'</div>' +
			'<button class="dash-new" data-nav="content/new" aria-label="نوشته جدید">' + Icons.svg('plus', 22) + '</button>' +
			'</section>' +

			// جست‌وجوی سراسری در نوشته، رسانه، کاربر و محصول.
			'<button class="dash-search" data-nav="search">' +
			Icons.svg('search', 17) + '<span>جست‌وجو در نوشته‌ها، رسانه، کاربران…</span></button>' +

			// ورود یک‌کلیکی به پیشخوان وردپرس؛ بدون نام کاربری و رمز وردپرس.
			'<div class="quick-actions">' +
			'<button class="quick-action" data-open-admin>' + Icons.svg('globe', 18) + '<span>پیشخوان وردپرس</span></button>' +
			'<button class="quick-action" data-nav="content/new">' + Icons.svg('pen', 18) + '<span>نوشته جدید</span></button>' +
			'<button class="quick-action" data-nav="media">' + Icons.svg('image', 18) + '<span>رسانه</span></button>' +
			'</div>';

		/* ---------- هشدارها ---------- */
		if (counts.notifications_unread) {
			html += '<div class="notice">' + Icons.svg('bell', 16) + ' ' + UI.num(counts.notifications_unread) + ' اعلان خوانده‌نشده دارید.</div>';
		}

		if (data.session.license && data.session.license.demo) {
			html += '<div class="notice">حالت نمایشی فعال است؛ محدودیت لایسنس اعمال نمی‌شود.</div>';
		} else if (data.session.license && data.session.license.blocking) {
			html += '<div class="notice warn">لایسنس معتبر نیست: فقط مشاهده فعال است.</div>';
		}

		/* ---------- آمار سایت ---------- */
		var stats = [
			{ label: 'نوشته', value: counts.posts || 0, icon: 'pen', nav: 'content' },
			{ label: 'برگه', value: counts.pages || 0, icon: 'file', nav: 'content' },
			{ label: 'دیدگاه', value: counts.comments || 0, icon: 'comment', nav: 'comments' },
			{ label: 'رسانه', value: counts.media || 0, icon: 'image', nav: 'media' }
		];

		if (typeof counts.products !== 'undefined' && Number(counts.products) > 0) {
			stats.push({ label: 'محصول', value: counts.products || 0, icon: 'box', nav: 'products' });
		}

		// انواع سفارشی محتوا (فیلم، سریال، خبر، …) هم شمرده می‌شوند.
		(Array.isArray(counts.post_types) ? counts.post_types : []).forEach(function (type) {
			if (Number(type.count) > 0) {
				stats.push({ label: type.name, value: type.count, icon: 'video', nav: 'content' });
			}
		});

		stats.push({ label: 'کاربر', value: counts.users || 0, icon: 'users', nav: 'users' });

		html += '<section class="stat-grid">' + stats.map(function (item) {
			return '<button class="stat-card" data-nav="' + item.nav + '">' +
				'<span class="stat-icon">' + Icons.svg(item.icon, 20) + '</span>' +
				'<span class="stat-value">' + UI.num(item.value) + '</span>' +
				'<span class="stat-label">' + UI.esc(item.label) + '</span>' +
				'</button>';
		}).join('') + '</section>';

		/* ---------- همه بخش‌های سایت ---------- */
		var sections = [
			{ path: 'content', icon: 'pen', label: 'نوشته‌ها' },
			{ path: 'content', icon: 'file', label: 'برگه‌ها', type: 'page' },
			{ path: 'media', icon: 'image', label: 'رسانه' },
			{ path: 'terms', icon: 'tag', label: 'طبقه‌بندی‌ها' },
			{ path: 'comments', icon: 'comment', label: 'دیدگاه‌ها' },
			{ path: 'content', icon: 'trash', label: 'زباله‌دان', status: 'trash' },
			{ path: 'users', icon: 'users', label: 'کاربران' },
			{ path: 'plugins', icon: 'puzzle', label: 'افزونه‌ها' },
			{ path: 'site', icon: 'globe', label: 'سایت و قالب' },
			{ path: 'themes', icon: 'image', label: 'قالب‌ها' },
			{ path: 'menus', icon: 'list', label: 'منوها' },
			{ path: 'widgets', icon: 'grid', label: 'ویجت‌ها' },
			{ path: 'site-settings', icon: 'gear', label: 'تنظیمات سایت' },
			{ path: 'logs', icon: 'file', label: 'لاگ خطا' },
			{ path: 'health', icon: 'pulse', label: 'سلامت و امنیت' }
		];

		if (typeof counts.products !== 'undefined') {
			sections.splice(2, 0, { path: 'products', icon: 'box', label: 'محصولات' });
			sections.splice(3, 0, { path: 'orders', icon: 'cart', label: 'سفارش‌ها' });
		}

		html += '<div class="card">' +
			'<div class="card-title">' + Icons.svg('grid', 17) + ' همه بخش‌ها' +
			'<span class="link" data-nav="more">بیشتر</span></div>' +
			'<div class="section-grid">' + sections.map(function (item) {
				return '<button class="section-tile" data-section="' + item.path + '"' +
					(item.type ? ' data-section-type="' + item.type + '"' : '') +
					(item.status ? ' data-section-status="' + item.status + '"' : '') + '>' +
					'<span class="section-ico">' + Icons.svg(item.icon, 20) + '</span>' +
					'<span>' + UI.esc(item.label) + '</span>' +
					'</button>';
			}).join('') + '</div></div>';

		/* ---------- آمار بازدید ---------- */
		if (visits && visits.available) {
			var todayVisits = Number(visits.today || 0);
			var yesterdayVisits = Number(visits.yesterday || 0);
			var vdelta = yesterdayVisits > 0 ? Math.round(((todayVisits - yesterdayVisits) / yesterdayVisits) * 100) : 0;
			var maxVisit = Math.max.apply(null, (visits.series || [0]).concat([1]));
			var sourceLabel = visits.source_label || '';

			html += '<div class="card visit-card">' +
				'<div class="card-title">' + Icons.svg('chart', 17) + ' بازدید سایت' +
				(sourceLabel ? '<span class="tiny muted" style="font-weight:500">' + UI.esc(sourceLabel) + '</span>' : '') +
				'</div>' +
				'<div class="visit-head">' +
				'<div class="visit-big"><span class="visit-num">' + UI.num(todayVisits) + '</span>' +
				'<span class="tiny muted">بازدید امروز</span></div>' +
				'<div class="visit-side">' +
				'<div class="tiny"><span class="muted">یکتای امروز: </span><strong>' + UI.num(visits.today_uniq || 0) + '</strong></div>' +
				'<div class="tiny"><span class="muted">۷ روز: </span><strong>' + UI.num(visits.week || 0) + '</strong></div>' +
				(Number(visits.total) > 0
					? '<div class="tiny"><span class="muted">کل: </span><strong>' + UI.num(visits.total) + '</strong></div>'
					: '') +
				'</div>' +
				'</div>' +
				(yesterdayVisits > 0
					? '<div class="visit-delta ' + (vdelta >= 0 ? 'up' : 'down') + '">' + (vdelta >= 0 ? '▲ ' : '▼ ') + UI.num(Math.abs(vdelta)) + '٪ نسبت به دیروز</div>'
					: '') +
				'<div class="visit-bars">' + (visits.series || []).map(function (value, index) {
					var height = Math.max(4, Math.round((Number(value) / maxVisit) * 100));
					return '<div class="visit-bar" title="' + UI.num(value) + '"><span style="height:' + height + '%"></span>' +
						'<em>' + UI.esc((visits.labels || [])[index] || '') + '</em></div>';
				}).join('') + '</div>' +
				(visits.empty
					? '<p class="tiny muted" style="margin-top:8px">افزونه ' + UI.esc(sourceLabel || 'آمار') + ' روی سایت هست ولی هنوز داده‌ای ثبت نکرده است. آمار از اولین بازدید بعد از نصب افزونه پر می‌شود.</p>'
					: (visits.source === 'internal'
						? '<p class="tiny muted" style="margin-top:8px">شمارنده داخلی سایت‌بان. برای اعداد دقیق‌تر، افزونه آمار (مثل WP Statistics) را روی سایت فعال کنید.</p>'
						: '<p class="tiny muted" style="margin-top:8px">اعداد مستقیم از جدول‌های ' + UI.esc(sourceLabel) + ' خوانده شده است.</p>')) +
				'</div>';
		} else {
			html += '<div class="card">' +
				'<div class="card-title">' + Icons.svg('chart', 17) + ' بازدید سایت</div>' +
				'<p class="small muted">هنوز آماری ثبت نشده است.</p>' +
				'<p class="tiny muted" style="margin-top:6px">شمارش از اولین بازدید صفحه‌های سایت شروع می‌شود. اگر افزونه آمار (WP Statistics، Koko، Slimstat) روی سایت فعال باشد، اعداد همان‌ها نمایش داده می‌شود.</p>' +
				'</div>';
		}

		/* ---------- کارهای امروز ---------- */
		var todos = [];

		if (Number(counts.orders_pending) > 0) {
			todos.push({
				icon: 'cart',
				title: UI.num(counts.orders_pending) + ' سفارش در انتظار',
				sub: 'وضعیت سفارش‌ها را بررسی کنید',
				nav: 'orders'
			});
		}

		if (Number(counts.comments_pending) > 0) {
			todos.push({
				icon: 'comment',
				title: UI.num(counts.comments_pending) + ' دیدگاه در انتظار تأیید',
				sub: 'تأیید یا اسپم کنید',
				nav: 'comments'
			});
		}

		if (Number(counts.updates) > 0) {
			todos.push({
				icon: 'bolt',
				title: UI.num(counts.updates) + ' بروزرسانی آماده',
				sub: 'افزونه، قالب یا هسته وردپرس',
				nav: 'health'
			});
		}

		if (counts.drafts) {
			todos.push({
				icon: 'file',
				title: UI.num(counts.drafts) + ' پیش‌نویس نیمه‌کاره',
				sub: 'ادامه بدهید و منتشر کنید',
				nav: 'content'
			});
		}

		if (todos.length) {
			html += '<div class="card">' +
				'<div class="card-title">' + Icons.svg('bolt', 17) + ' کارهای امروز</div>' +
				'<div class="todo-list">' + todos.map(function (item) {
					return '<button class="todo" data-nav="' + item.nav + '">' +
						'<span class="todo-icon">' + Icons.svg(item.icon, 18) + '</span>' +
						'<span class="todo-body"><strong>' + item.title + '</strong><span class="tiny muted">' + item.sub + '</span></span>' +
						'<span class="todo-arrow">' + Icons.svg('back', 16) + '</span>' +
						'</button>';
				}).join('') + '</div></div>';
		}

		/* ---------- ووکامرس ---------- */
		if (woo) {
			var today = Number(woo.revenue.today || 0);
			var yesterday = Number(woo.revenue.yesterday || 0);
			var delta = yesterday > 0 ? Math.round(((today - yesterday) / yesterday) * 100) : 0;

			html += '<div class="card">' +
				'<div class="card-title">فروش امروز<span class="link" data-nav="orders">همه سفارش‌ها</span></div>' +
				'<div class="metric-grid">' +
				'<div class="metric ' + (delta >= 0 ? 'up' : 'down') + '">' +
				'<span class="label">درآمد امروز</span>' +
				'<div class="value">' + UI.money(today, symbol) + '</div>' +
				'<span class="sub">' + (delta === 0 ? 'بدون تغییر' : (delta > 0 ? '▲ ' : '▼ ') + UI.num(Math.abs(delta)) + '٪ نسبت به دیروز') + '</span>' +
				'</div>' +
				'<div class="metric">' +
				'<span class="label">سفارش امروز</span>' +
				'<div class="value">' + UI.num(woo.orders.today || 0) + '</div>' +
				'<span class="sub">' + UI.num(woo.pending || 0) + ' سفارش در انتظار</span>' +
				'</div>' +
				'</div>' +
				chart(woo.chart) +
				'</div>';

			if (woo.low_stock && woo.low_stock.length) {
				html += '<div class="card">' +
					'<div class="card-title">' + Icons.svg('box', 17) + ' موجودی رو به اتمام</div>' +
					'<div class="stack">' +
					woo.low_stock.map(function (item) {
						return '<div class="row-between small"><span>' + UI.esc(UI.trim(item.name, 42)) + '</span><span class="pill warn">' + UI.num(item.stock) + ' عدد</span></div>';
					}).join('') +
					'</div></div>';
			}
		}

		/* ---------- سلامت ---------- */
		if (health) {
			html += '<div class="card">' +
				'<div class="row" style="gap:16px">' +
				'<div class="score-ring" style="--score:' + Number(health.score || 0) + '"><span>' + UI.num(health.score || 0) + '</span></div>' +
				'<div style="flex:1">' +
				'<div style="font-weight:700;margin-bottom:4px">سلامت سایت</div>' +
				'<div class="tiny muted">وردپرس ' + UI.esc(health.core.version) + ' • PHP ' + UI.esc(health.php.version) + '</div>' +
				'<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' +
				'<span class="pill ' + (health.updates.plugins + health.updates.themes + health.updates.core ? 'warn' : 'ok') + '">' + (health.updates.plugins + health.updates.themes + health.updates.core ? UI.num(health.updates.plugins + health.updates.themes + health.updates.core) + ' بروزرسانی' : 'همه‌چیز بروز') + '</span>' +
				'<span class="pill ' + (health.ssl.enabled ? 'ok' : 'danger') + '">' + (health.ssl.enabled ? 'SSL فعال' : 'بدون SSL') + '</span>' +
				(health.disk.percent !== null ? '<span class="pill ' + (health.disk.percent < 15 ? 'warn' : '') + '">فضا ' + UI.num(health.disk.percent) + '٪</span>' : '') +
				'</div>' +
				'</div>' +
				'</div>' +
				'<button class="btn btn-sm btn-block" data-nav="health" style="margin-top:12px">مشاهده جزئیات سلامت</button>' +
				'</div>';
		}

		/* ---------- رویدادها ---------- */
		var notifications = data.notifications || [];

		html += '<div class="card">' +
			'<div class="card-title">' + Icons.svg('clock', 17) + ' رویدادهای اخیر</div>';

		if (!notifications.length) {
			html += '<div class="empty small">فعلاً رویدادی ثبت نشده است.</div>';
		} else {
			html += '<div class="timeline">' + notifications.map(function (item) {
				return '<div class="timeline-item">' +
					'<div class="small">' + (iconByType[item.type] || '•') + ' ' + UI.esc(item.title) + '</div>' +
					(item.body ? '<div class="tiny muted">' + UI.esc(UI.trim(item.body, 90)) + '</div>' : '') +
					'<div class="tiny muted">' + UI.relative(item.date) + '</div>' +
					'</div>';
			}).join('') + '</div>';
		}

		html += '</div>';

		/* ---------- آخرین محتوا ---------- */
		var recent = (data.content && data.content.recent) || [];

		if (recent.length) {
			html += '<div class="card">' +
				'<div class="card-title">آخرین تغییرات محتوا<span class="link" data-nav="content">همه</span></div>' +
				'<div class="stack">' + recent.map(function (post) {
					return '<div class="row-between small" data-nav="content/' + post.id + '" style="cursor:pointer">' +
						'<span>' + UI.esc(UI.trim(post.title, 40)) + '</span>' +
						UI.statusPill(post.status) +
						'</div>';
				}).join('') + '</div></div>';
		}

		html += '<p class="tiny muted" style="text-align:center;padding:8px 0 20px">' + UI.esc(site.name) + ' • نسخه اپ ' + UI.esc(site.plugin_version) + '</p>';

		return {
			html: html,
			title: 'خانه',
			mount: function (root) {
				root.addEventListener('click', function (event) {
					var admin = event.target.closest('[data-open-admin]');

					if (admin) {
						App.openWpAdmin(admin);
						return;
					}

					var section = event.target.closest('[data-section]');
					if (section) {
						var type = section.getAttribute('data-section-type');
						var status = section.getAttribute('data-section-status');

						if (window.__sbContentState) {
							if (type) {
								window.__sbContentState.type = type;
								window.__sbContentState.page = 1;
							}

							if (status) {
								window.__sbContentState.status = status;
								window.__sbContentState.page = 1;
							}
						}

						App.go(section.getAttribute('data-section'));
						return;
					}

					var nav = event.target.closest('[data-nav]');
					if (nav) {
						App.go(nav.getAttribute('data-nav'));
					}
				});
			}
		};
	});

	function chart(items) {
		if (!items || !items.length) {
			return '';
		}

		var max = Math.max.apply(null, items.map(function (item) {
			return Number(item.total || 0);
		}));

		if (max <= 0) {
			return '';
		}

		return '<div class="chart-wrap"><div class="chart">' + items.map(function (item) {
			var height = Math.max(4, Math.round((Number(item.total || 0) / max) * 80));
			return '<div class="bar" style="height:' + height + 'px" title="' + UI.esc(item.label) + '">' +
				'<span>' + UI.esc(item.label) + '</span></div>';
		}).join('') + '</div></div>';
	}

	/* ---------- اعلان‌ها ---------- */

	function openNotifications() {
		API.get('/notifications', { per_page: 30 }).then(function (data) {
			var items = data.items || [];

			UI.sheet({
				title: 'اعلان‌ها',
				html: items.length
					? '<div class="timeline">' + items.map(function (item) {
						return '<div class="timeline-item">' +
							'<div class="small">' + (iconByType[item.type] || '•') + ' ' + UI.esc(item.title) + '</div>' +
							(item.body ? '<div class="tiny muted">' + UI.esc(item.body) + '</div>' : '') +
							'<div class="tiny muted">' + UI.relative(item.date) + '</div>' +
							'</div>';
					}).join('') + '</div>' +
					'<button class="btn btn-block" id="mark-all" style="margin-top:10px">همه را خوانده‌شده کن</button>'
					: UI.empty('🔔', 'اعلانی ندارید.'),
				onMount: function (root, close) {
					var markAll = root.querySelector('#mark-all');

					if (!markAll) {
						return;
					}

					markAll.addEventListener('click', async function () {
						try {
							await API.post('/notifications/read', { all: true });
							App.session = null;
							close();
							UI.toast('همه اعلان‌ها خوانده شد', 'ok');
							render();
						} catch (error) {
							UI.toast(error.message, 'err');
						}
					});
				}
			});

			if (data.unread) {
				API.post('/notifications/read', { all: true }).catch(function () {});
			}
		}).catch(function (error) {
			UI.toast(error.message, 'err');
		});
	}

	/* ---------- پایش دوره‌ای ---------- */

	function startPolling() {
		if (App.pollTimer) {
			clearInterval(App.pollTimer);
		}

		App.pollTimer = setInterval(async function () {
			if (document.hidden || !API.site || App.locked) {
				return;
			}

			try {
				var query = App.lastNotificationId ? { since_id: App.lastNotificationId } : { per_page: 1 };
				var data = await API.get('/notifications', query);
				var items = data.items || [];

				if (items.length) {
					var latest = items[0];

					if (App.lastNotificationId && latest.id > App.lastNotificationId) {
						UI.toast(latest.title, latest.type === 'order_new' ? 'ok' : '');
					}

					App.lastNotificationId = Math.max(App.lastNotificationId || 0, latest.id);
				}

				if (data.unread !== undefined && App.session && App.session.counts) {
					var previous = App.session.counts.notifications_unread;
					App.session.counts.notifications_unread = data.unread;

					if (previous !== data.unread) {
						updateBadges();
					}
				}
			} catch (error) {
				/* شبکه قطع است */
			}
		}, 25000);
	}

	function updateBadges() {
		var dot = document.querySelector('[data-action="notifications"] .badge-dot');
		var unread = Number((App.session && App.session.counts && App.session.counts.notifications_unread) || 0);

		if (!dot && unread > 0) {
			render();
			return;
		}

		if (dot) {
			if (unread > 0) {
				dot.textContent = unread > 9 ? '9+' : UI.num(unread);
			} else {
				dot.remove();
			}
		}
	}

	/* ---------- بستن خودکار ---------- */

	function timeoutMs() {
		var seconds = Store.lockTimeout();

		if (seconds < 0) {
			return Infinity;
		}

		return seconds * 1000;
	}

	document.addEventListener('visibilitychange', function () {
		if (!Store.hasLock() || !API.site) {
			return;
		}

		if (document.hidden) {
			App.hideAt = Date.now();
			return;
		}

		if (App.hideAt && Date.now() - App.hideAt >= timeoutMs()) {
			showLockScreen();
		}

		App.hideAt = 0;
	});

	/* ---------- رویدادهای عمومی ---------- */

	document.addEventListener('click', function (event) {
		var action = event.target.closest('[data-action]');

		if (!action) {
			return;
		}

		var name = action.getAttribute('data-action');

		if (name === 'refresh') {
			App.refresh();
		} else if (name === 'back') {
			App.back();
		} else if (name === 'notifications') {
			openNotifications();
		} else if (name === 'lock') {
			showLockScreen();
		}
	});

	window.addEventListener('hashchange', function () {
		if (!App.locked) {
			render();
		}
	});

	window.addEventListener('online', function () {
		UI.toast('اتصال برقرار شد', 'ok');
		if (!App.locked) {
			App.refresh();
		}
	});

	window.addEventListener('offline', function () {
		UI.toast('اتصال قطع شد', 'err');
	});

	window.addEventListener('beforeinstallprompt', function (event) {
		event.preventDefault();
		App.installPrompt = event;
	});

	/* ---------- شروع ---------- */

	App.lockNow = showLockScreen;
	App.showConnect = renderConnect;
	App.lockSetup = renderLockSetup;

	/**
	 * ثبت سرویس‌ورکر برای نصب کامل PWA.
	 * داخل اپ اندروید لازم نیست.
	 */
	function registerWorker() {
		if (!('serviceWorker' in navigator) || /SitebanApp/i.test(navigator.userAgent)) {
			return;
		}

		var url = 'sw.js';

		// روی مسیرهای تودرتو، مسیر نسبی را دقیق نگه می‌داریم.
		try {
			url = new URL('sw.js', location.href.replace(/#.*$/, '')).toString();
		} catch (error) {
			url = 'sw.js';
		}

		navigator.serviceWorker.register(url, { scope: './' }).catch(function () {
			/* بدون سرویس‌ورکر هم اپ کار می‌کند */
		});
	}

	function boot() {
		API.onUnauthorized = function (error) {
			handleLost(error);
		};

		registerWorker();

		Store.load();

		App.applyTheme(Store.theme());

		var site = Store.active();

		if (!site) {
			renderConnect();
			return;
		}

		// مسیر و روش احراز هویتی که بار قبل جواب داده، مستقیم استفاده شود.
		API.router = site.router || 'pretty';

		API.useSite(site.id);

		if (Store.hasLock()) {
			showLockScreen();
			return;
		}

		enterApp();
	}

	/**
	 * اگر راه‌اندازی اپ شکست خورد، صفحه شروع نباید روی صفحه بماند.
	 * @param {string} message پیام.
	 */
	function showFatal(message) {
		var app = document.getElementById('app');

		hideBoot();

		if (!app) {
			return;
		}

		app.hidden = false;
		app.innerHTML =
			'<div class="auth-wrap">' +
			'<div class="auth-logo">⚠️</div>' +
			'<h1 class="auth-title">اپ اجرا نشد</h1>' +
			'<p class="auth-sub">' + UI.esc(message || 'خطای نامشخص') + '</p>' +
			'<button class="btn btn-primary btn-block" id="fatal-retry">تلاش دوباره</button>' +
			'</div>';

		var retry = document.getElementById('fatal-retry');

		if (retry) {
			retry.addEventListener('click', function () {
				location.reload();
			});
		}
	}

	window.addEventListener('error', function (event) {
		// فقط خطاهای پیش از آماده شدن اپ را نشان می‌دهیم.
		if (!App.session && !API.site) {
			showFatal(event && event.message ? event.message : 'خطا در بارگذاری');
		}
	});

	global.App = App;

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', function () {
			try {
				boot();
			} catch (error) {
				showFatal(error && error.message ? error.message : 'خطا در راه‌اندازی');
			}
		});
	} else {
		try {
			boot();
		} catch (error) {
			showFatal(error && error.message ? error.message : 'خطا در راه‌اندازی');
		}
	}
})(window);
