/* سایت‌بان — پوسته اپ، مسیریابی و داشبورد */
(function (global) {
	'use strict';

	var App = {
		session: null,
		dashboard: null,
		pages: {},
		installed: false,
		lastNotificationId: null,
		pollTimer: null
	};

	var TABS = [
		{ name: 'dashboard', label: 'داشبورد', icon: '🏠' },
		{ name: 'orders', label: 'سفارش‌ها', icon: '🛒', module: 'woo', badge: 'orders_pending' },
		{ name: 'content', label: 'محتوا', icon: '📝', module: 'content' },
		{ name: 'health', label: 'سلامت', icon: '🩺', module: 'health' },
		{ name: 'more', label: 'بیشتر', icon: '☰' }
	];

	App.register = function (name, page) {
		App.pages[name] = page;
	};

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

	App.back = function () {
		if (history.length > 1) {
			history.back();
		} else {
			App.go('dashboard', true);
		}
	};

	/* ---------- پوسته ---------- */

	function tabBar(active) {
		var modules = (App.session && App.session.modules) || {};
		var counts = (App.session && App.session.counts) || {};

		var items = TABS.filter(function (tab) {
			return !tab.module || modules[tab.module];
		}).map(function (tab) {
			var badge = '';
			var value = tab.badge ? Number(counts[tab.badge] || 0) : 0;

			if (value > 0) {
				badge = '<span class="tab-badge">' + (value > 99 ? '99+' : UI.num(value)) + '</span>';
			}

			return '<a href="#/' + tab.name + '" class="' + (active === tab.name ? 'active' : '') + '">' +
				badge +
				'<span class="ico">' + tab.icon + '</span>' +
				'<span>' + tab.label + '</span>' +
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
			right += '<button class="icon-btn" data-action="back" aria-label="بازگشت">‹</button>';
		}

		right += '<button class="icon-btn" data-action="refresh" aria-label="تازه‌سازی">↻</button>';
		right += '<button class="icon-btn" data-action="notifications" aria-label="اعلان‌ها">🔔' +
			(unread > 0 ? '<span class="badge-dot">' + (unread > 9 ? '9+' : UI.num(unread)) + '</span>' : '') +
			'</button>';

		return '<header class="topbar">' +
			'<div class="topbar-title">' +
			'<span class="ico">🛡</span>' +
			'<div style="min-width:0">' +
			'<div>' + UI.esc(options.title || 'سایت‌بان') + '</div>' +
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
		var route = parseHash();
		var page = App.pages[route.name] || App.pages.dashboard;

		if (!API.connection) {
			renderPairing(route);
			return;
		}

		if (!App.session) {
			try {
				App.session = await API.get('/me');
			} catch (error) {
				if (error.status === 401) {
					renderPairing(route);
					return;
				}
				App.shell('<div class="notice warn">' + UI.esc(error.message) + '</div>' +
					'<button class="btn btn-primary btn-block" data-action="refresh">تلاش دوباره</button>', { back: false });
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

			if (result && typeof result.mount === 'function') {
				result.mount(document.getElementById('page'), route);
			}
		} catch (error) {
			if (error.status === 401) {
				renderPairing(route);
				return;
			}
			App.shell(
				'<div class="notice warn">' + UI.esc(error.message || 'خطای نامشخص') + '</div>' +
				'<button class="btn btn-primary btn-block" data-action="refresh">تلاش دوباره</button>',
				{ back: route.name !== 'dashboard' }
			);
		}

		window.scrollTo(0, 0);
	}

	App.refresh = async function (silent) {
		App.session = null;
		if (!silent) {
			try {
				App.session = await API.get('/me');
			} catch (error) {
				if (error.status === 401) {
					renderPairing(parseHash());
					return;
				}
			}
		}
		await render();
	};

	/* ---------- اتصال ---------- */

	function renderPairing(route) {
		var app = document.getElementById('app');
		var code = (route.query && route.query.get('c')) || '';
		var bootstrap = document.getElementById('boot');

		if (bootstrap) {
			bootstrap.hidden = true;
		}

		app.hidden = false;
		app.innerHTML =
			'<div class="auth-wrap">' +
			'<div class="auth-logo">🛡</div>' +
			'<h1 class="auth-title">سایت‌بان</h1>' +
			'<p class="auth-sub">مدیریت سایت وردپرس از گوشی — امن، بدون سرور واسط</p>' +

			'<div class="card">' +
			'<div class="field">' +
			'<label>کد اتصال</label>' +
			'<input class="input code-input" id="pair-code" inputmode="text" autocomplete="off" maxlength="8" placeholder="ABCD2345" value="' + UI.esc(code) + '" />' +
			'</div>' +
			'<button class="btn btn-primary btn-block" id="pair-submit">اتصال به سایت</button>' +
			'<button class="btn btn-block btn-ghost" id="pair-scan" style="margin-top:8px">📷 اسکن QR</button>' +
			'<div id="pair-error" class="notice warn hidden" style="margin-top:12px"></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">چطور کد بگیرم؟</div>' +
			'<ol class="auth-steps">' +
			'<li>در پیشخوان وردپرس به «سایت‌بان → اتصال اپ» بروید.</li>' +
			'<li>دکمه «ساخت کد اتصال» را بزنید.</li>' +
			'<li>کد ۸ رقمی را همین‌جا وارد کنید یا QR را اسکن کنید.</li>' +
			'</ol>' +
			'<p class="tiny muted" style="margin-top:10px">این اپ رمز عبور شما را ذخیره نمی‌کند؛ فقط یک کلید مخصوص همین گوشی می‌گیرد.</p>' +
			'</div>' +
			'</div>';

		var input = document.getElementById('pair-code');
		var button = document.getElementById('pair-submit');
		var errorBox = document.getElementById('pair-error');

		function showError(message) {
			errorBox.textContent = message;
			errorBox.classList.remove('hidden');
		}

		function normalize(value) {
			return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
		}

		input.addEventListener('input', function () {
			input.value = normalize(input.value);
		});

		input.addEventListener('keydown', function (event) {
			if (event.key === 'Enter') {
				submit();
			}
		});

		async function submit() {
			var value = normalize(input.value);

			if (value.length !== 8) {
				showError('کد باید ۸ کاراکتر باشد.');
				return;
			}

			button.disabled = true;
			button.innerHTML = '<span class="spin"></span> در حال اتصال…';
			errorBox.classList.add('hidden');

			try {
				var data = await API.pair(value);
				App.session = null;
				UI.toast('به ' + (data.site ? data.site.name : 'سایت') + ' متصل شدید', 'ok');
				history.replaceState(null, '', '#/dashboard');
				await render();
				startPolling();
			} catch (error) {
				showError(error.message);
				button.disabled = false;
				button.textContent = 'اتصال به سایت';
			}
		}

		button.addEventListener('click', submit);

		document.getElementById('pair-scan').addEventListener('click', function () {
			scanQR(function (text) {
				var match = String(text).match(/[?&]c=([A-Za-z0-9]{8})/);
				if (match) {
					input.value = normalize(match[1]);
					submit();
					return;
				}

				var plain = normalize(text);
				if (plain.length === 8) {
					input.value = plain;
					submit();
					return;
				}

				showError('کد در تصویر پیدا نشد.');
			 });
		});

		if (code) {
			setTimeout(submit, 350);
		}

		if (bootstrap) {
			bootstrap.hidden = true;
		}
	}

	/* ---------- اسکنر ---------- */

	function scanQR(onResult) {
		if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
			UI.toast('دوربین در این مرورگر در دسترس نیست؛ کد را دستی وارد کنید.', 'err');
			return;
		}

		UI.sheet({
			title: 'اسکن کد اتصال',
			html:
				'<div style="border-radius:14px;overflow:hidden;background:#000">' +
				'<video id="qr-video" playsinline muted style="width:100%;display:block"></video>' +
				'</div>' +
				'<p class="tiny muted" style="margin-top:10px">دوربین را روی QR صفحه پیشخوان بگیرید.</p>',
			onMount: function (root, close) {
				var video = root.querySelector('#qr-video');
				var stream = null;
				var stopped = false;

				function stop() {
					stopped = true;
					if (stream) {
						stream.getTracks().forEach(function (track) {
							track.stop();
						});
					}
				}

				navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
					.then(function (media) {
						stream = media;
						video.srcObject = media;
						return video.play();
					})
					.then(function () {
						if (!('BarcodeDetector' in global)) {
							UI.toast('مرورگر شما اسکن خودکار ندارد؛ کد را دستی وارد کنید.', 'err');
							stop();
							close();
							return;
						}

						var detector = new global.BarcodeDetector({ formats: ['qr_code'] });

						var tick = function () {
							if (stopped) {
								return;
							}
							detector.detect(video)
								.then(function (codes) {
									if (codes && codes.length) {
										var value = codes[0].rawValue;
										stop();
										close();
										onResult(value);
										return;
									}
									requestAnimationFrame(tick);
								})
								.catch(function () {
									requestAnimationFrame(tick);
								});
						};

						tick();
					})
					.catch(function () {
						UI.toast('دسترسی به دوربین ممکن نشد.', 'err');
						close();
					});

				return function () {
					stop();
				};
			},
			onClose: function () {
				/* دوربین در onMount بسته شده است */
			}
		});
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
		var data = await API.get('/dashboard');
		App.dashboard = data;
		App.session = data.session;

		var site = data.session.site;
		var woo = data.woo;
		var health = data.health;
		var symbol = (woo && woo.symbol) || '';
		var html = '';

		if (data.session.counts.notifications_unread) {
			html += '<div class="notice">' + UI.num(data.session.counts.notifications_unread) + ' اعلان خوانده‌نشده دارید.</div>';
		}

		if (data.session.license && data.session.license.demo) {
			html += '<div class="notice">حالت نمایشی فعال است؛ محدودیت لایسنس اعمال نمی‌شود.</div>';
		} else if (data.session.license && data.session.license.blocking) {
			html += '<div class="notice warn">لایسنس معتبر نیست: فقط مشاهده فعال است. برای تغییر سایت، لایسنس را از تنظیمات فعال или حالت نمایشی را روشن کنید.</div>';
		}

		/* فروش */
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
					'<div class="card-title">موجودی رو به اتمام</div>' +
					'<div class="stack">' +
					woo.low_stock.map(function (item) {
						return '<div class="row-between small"><span>' + UI.esc(UI.trim(item.name, 42)) + '</span><span class="pill warn">' + UI.num(item.stock) + ' عدد</span></div>';
					}).join('') +
					'</div></div>';
			}
		}

		/* سلامت */
		if (health) {
			html += '<div class="card">' +
				'<div class="row" style="gap:16px">' +
				'<div class="score-ring" style="--score:' + Number(health.score || 0) + '"><span>' + UI.num(health.score || 0) + '</span></div>' +
				'<div style="flex:1">' +
				'<div style="font-weight:700;margin-bottom:4px">سلامت سایت</div>' +
				'<div class="tiny muted">وردپرس ' + UI.esc(health.core.version) + ' • PHP ' + UI.esc(health.php.version) + '</div>' +
				'<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">' +
				'<span class="pill ' + (health.updates.total ? 'warn' : 'ok') + '">' + (health.updates.plugins + health.updates.themes + health.updates.core ? UI.num(health.updates.plugins + health.updates.themes + health.updates.core) + ' بروزرسانی' : 'همه‌چیز بروز') + '</span>' +
				'<span class="pill ' + (health.ssl.enabled ? 'ok' : 'danger') + '">' + (health.ssl.enabled ? 'SSL فعال' : 'بدون SSL') + '</span>' +
				(health.disk.percent !== null ? '<span class="pill ' + (health.disk.percent < 15 ? 'warn' : '') + '">فضا ' + UI.num(health.disk.percent) + '٪</span>' : '') +
				'</div>' +
				'</div>' +
				'</div>' +
				'<button class="btn btn-sm btn-block" data-nav="health" style="margin-top:12px">مشاهده جزئیات سلامت</button>' +
				'</div>';
		}

		/* اعلان‌های تازه */
		var notifications = data.notifications || [];

		html += '<div class="card">' +
			'<div class="card-title">رویدادهای اخیر</div>';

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

		/* محتوای اخیر */
		var recent = (data.content && data.content.recent) || [];

		if (recent.length) {
			html += '<div class="card">' +
				'<div class="card-title">آخرین تغییرات محتوا<span class="link" data-nav="content">همه</span></div>' +
				'<div class="stack">' + recent.map(function (post) {
					return '<div class="row-between small">' +
						'<span>' + UI.esc(UI.trim(post.title, 40)) + '</span>' +
						UI.statusPill(post.status) +
						'</div>';
				}).join('') + '</div></div>';
		}

		html += '<p class="tiny muted" style="text-align:center;padding:8px 0 20px">' + UI.esc(site.name) + ' • نسخه اپ ' + UI.esc(site.plugin_version) + '</p>';

		return {
			html: html,
			title: 'داشبورد',
			mount: function (root) {
				root.addEventListener('click', function (event) {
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
					: UI.empty('🔔', 'اعلانی ندارید.')
				,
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
			if (document.hidden || !API.connection) {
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

				if (data.unread !== undefined && App.session) {
					var previous = App.session.counts.notifications_unread;
					App.session.counts.notifications_unread = data.unread;
					if (previous !== data.unread) {
						updateBadges();
					}
				}
			} catch (error) {
				/* شبکه قطع است؛ بی‌صدا رد می‌شویم */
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
		}
	});

	window.addEventListener('hashchange', function () {
		render();
	});

	window.addEventListener('online', function () {
		UI.toast('اتصال برقرار شد', 'ok');
		App.refresh();
	});

	window.addEventListener('offline', function () {
		UI.toast('اتصال قطع شد', 'err');
	});

	window.addEventListener('beforeinstallprompt', function (event) {
		event.preventDefault();
		App.installPrompt = event;
	});

	/* ---------- شروع ---------- */

	async function boot() {
		var app = document.getElementById('app');
		var bootstrap = document.getElementById('boot');

		API.onUnauthorized = function () {
			App.session = null;
			renderPairing(parseHash());
			UI.toast('دسترسی دستگاه لغو شده است؛ دوباره متصل شوید.', 'err');
		};

		API.load();

		if (!API.connection) {
			renderPairing(parseHash());
			return;
		}

		try {
			App.session = await API.get('/me');
		} catch (error) {
			if (error.status === 401) {
				renderPairing(parseHash());
				return;
			}
			/* سایت در دسترس نیست ولی کلید داریم: صفحه اتصال با پیام */
			if (bootstrap) {
				bootstrap.hidden = true;
			}
			app.hidden = false;
			app.innerHTML =
				'<div class="auth-wrap">' +
				'<div class="auth-logo">🛡</div>' +
				'<h1 class="auth-title">سایت در دسترس نیست</h1>' +
				'<p class="auth-sub">' + UI.esc(error.message) + '</p>' +
				'<button class="btn btn-primary btn-block" id="retry">تلاش دوباره</button>' +
				'<button class="btn btn-block btn-ghost" id="unlink" style="margin-top:8px">قطع اتصال این دستگاه</button>' +
				'</div>';
			document.getElementById('retry').addEventListener('click', function () {
				location.reload();
			});
			document.getElementById('unlink').addEventListener('click', function () {
				API.clear();
				location.reload();
			});
			return;
		}

		if (bootstrap) {
			bootstrap.hidden = true;
		}
		app.hidden = false;

		await render();
		startPolling();

		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () {
				/* بدون سرویس‌ورکر هم اپ کار می‌کند */
			});
		}
	}

	global.App = App;

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', boot);
	} else {
		boot();
	}
})(window);
