/* سایت‌بان — ابزارهای رابط کاربری */
(function (global) {
	'use strict';

	var UI = {};

	UI.esc = function (value) {
		if (value === null || value === undefined) {
			return '';
		}
		return String(value)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	};

	UI.$ = function (selector, root) {
		return (root || document).querySelector(selector);
	};

	UI.$$ = function (selector, root) {
		return Array.prototype.slice.call((root || document).querySelectorAll(selector));
	};

	/* ---------- عدد و تاریخ ---------- */

	UI.num = function (value) {
		var n = Number(value || 0);
		try {
			return n.toLocaleString('fa-IR');
		} catch (error) {
			return String(n);
		}
	};

	UI.money = function (value, symbol) {
		var n = Number(value || 0);
		var text = UI.num(Math.round(n));
		return text + (symbol ? ' ' + symbol : '');
	};

	UI.shortMoney = function (value) {
		var n = Number(value || 0);
		if (n >= 1000000000) {
			return UI.num((n / 1000000000).toFixed(1)) + ' میلیارد';
		}
		if (n >= 1000000) {
			return UI.num((n / 1000000).toFixed(1)) + ' میلیون';
		}
		if (n >= 1000) {
			return UI.num((n / 1000).toFixed(0)) + ' هزار';
		}
		return UI.num(n);
	};

	UI.parseDate = function (value) {
		if (!value) {
			return null;
		}
		var normalized = String(value).replace(' ', 'T');
		if (!/Z$|[+-]\d\d:\d\d$/.test(normalized)) {
			normalized += 'Z';
		}
		var date = new Date(normalized);
		return isNaN(date.getTime()) ? null : date;
	};

	UI.relative = function (value) {
		var date = UI.parseDate(value);
		if (!date) {
			return '';
		}

		var diff = Math.round((Date.now() - date.getTime()) / 1000);
		var abs = Math.abs(diff);

		if (abs < 60) {
			return diff >= 0 ? 'همین حالا' : 'لحظه‌ای بعد';
		}
		if (abs < 3600) {
			var m = Math.round(abs / 60);
			return diff >= 0 ? UI.num(m) + ' دقیقه پیش' : UI.num(m) + ' دقیقه بعد';
		}
		if (abs < 86400) {
			var h = Math.round(abs / 3600);
			return diff >= 0 ? UI.num(h) + ' ساعت پیش' : UI.num(h) + ' ساعت بعد';
		}
		if (abs < 86400 * 30) {
			var d = Math.round(abs / 86400);
			return diff >= 0 ? UI.num(d) + ' روز پیش' : UI.num(d) + ' روز بعد';
		}

		try {
			return date.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
		} catch (error) {
			return date.toISOString().slice(0, 10);
		}
	};

	UI.dateTime = function (value) {
		var date = UI.parseDate(value);
		if (!date) {
			return '';
		}
		try {
			return date.toLocaleString('fa-IR', {
				year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
			});
		} catch (error) {
			return date.toISOString();
		}
	};

	UI.bytes = function (bytes) {
		var n = Number(bytes || 0);
		if (!n) {
			return '—';
		}
		if (n >= 1073741824) {
			return UI.num((n / 1073741824).toFixed(1)) + ' گیگابایت';
		}
		if (n >= 1048576) {
			return UI.num((n / 1048576).toFixed(1)) + ' مگابایت';
		}
		if (n >= 1024) {
			return UI.num((n / 1024).toFixed(0)) + ' کیلوبایت';
		}
		return UI.num(n) + ' بایت';
	};

	/* ---------- پیام و شیت ---------- */

	UI.toast = function (message, type) {
		var host = document.getElementById('toasts');
		if (!host) {
			return;
		}
		var node = document.createElement('div');
		node.className = 'toast' + (type ? ' ' + type : '');
		node.textContent = message;
		host.appendChild(node);
		setTimeout(function () {
			node.style.opacity = '0';
			node.style.transition = 'opacity .25s';
			setTimeout(function () {
				node.remove();
			}, 260);
		}, 2600);
	};

	UI.sheet = function (options) {
		var host = document.getElementById('sheet-host');
		var previous = host.innerHTML;
		var backdrop = document.createElement('div');
		backdrop.className = 'sheet-backdrop';

		var sheet = document.createElement('div');
		sheet.className = 'sheet';

		if (options.title) {
			sheet.innerHTML = '<div class="sheet-grab"></div><h3>' + UI.esc(options.title) + '</h3>' + (options.html || '');
		} else {
			sheet.innerHTML = '<div class="sheet-grab"></div>' + (options.html || '');
		}

		backdrop.appendChild(sheet);
		host.appendChild(backdrop);

		var cleanup = null;
		var closed = false;

		function close() {
			if (closed) {
				return;
			}
			closed = true;

			if (typeof cleanup === 'function') {
				try {
					cleanup();
				} catch (error) {
					/* نادیده */
				}
			}

			backdrop.remove();
			host.innerHTML = previous;

			if (typeof options.onClose === 'function') {
				options.onClose();
			}
		}

		backdrop.addEventListener('click', function (event) {
			if (event.target === backdrop) {
				close();
			}
		});

		if (typeof options.onMount === 'function') {
			cleanup = options.onMount(sheet, close);
		}

		return { close: close, element: sheet };
	};

	UI.confirm = function (message, onYes, confirmLabel) {
		UI.sheet({
			html:
				'<p class="small">' + UI.esc(message) + '</p>' +
				'<div class="row" style="margin-top:14px">' +
				'<button class="btn btn-danger" style="flex:1" data-yes>' + UI.esc(confirmLabel || 'تأیید') + '</button>' +
				'<button class="btn" style="flex:1" data-no>انصراف</button>' +
				'</div>',
			onMount: function (root, close) {
				root.querySelector('[data-yes]').addEventListener('click', function () {
					close();
					onYes();
				});
				root.querySelector('[data-no]').addEventListener('click', close);
			}
		});
	};

	UI.loading = function (label) {
		return '<div class="empty"><span class="spin"></span><div class="small" style="margin-top:8px">' + UI.esc(label || 'در حال بارگذاری…') + '</div></div>';
	};

	UI.empty = function (icon, text) {
		return '<div class="empty"><span class="big">' + icon + '</span>' + UI.esc(text) + '</div>';
	};

	/* ---------- وضعیت‌ها ---------- */

	UI.orderStatus = {
		processing: { label: 'در حال انجام', cls: 'info' },
		completed: { label: 'تکمیل شده', cls: 'ok' },
		'on-hold': { label: 'در انتظار', cls: 'warn' },
		pending: { label: 'در انتظار پرداخت', cls: 'warn' },
		cancelled: { label: 'لغو شده', cls: 'danger' },
		refunded: { label: 'مسترد شده', cls: 'danger' },
		failed: { label: 'ناموفق', cls: 'danger' },
		trash: { label: 'حذف شده', cls: 'danger' },
		'draft': { label: 'پیش‌نویس', cls: '' },
		'auto-draft': { label: 'پیش‌نویس', cls: '' },
		publish: { label: 'منتشرشده', cls: 'ok' },
		future: { label: 'زمان‌بندی‌شده', cls: 'info' },
		private: { label: 'خصوصی', cls: 'warn' },
		approved: { label: 'تأییدشده', cls: 'ok' },
		pending_comment: { label: 'در انتظار', cls: 'warn' },
		spam: { label: 'اسپم', cls: 'danger' },
		instock: { label: 'موجود', cls: 'ok' },
		outofstock: { label: 'ناموجود', cls: 'danger' },
		onbackorder: { label: 'پیش‌خرید', cls: 'warn' },
		lowstock: { label: 'موجودی کم', cls: 'warn' }
	};

	UI.pill = function (key, override) {
		var item = UI.orderStatus[key] || { label: override || key, cls: '' };
		return '<span class="pill ' + (item.cls || '') + '">' + UI.esc(override || item.label) + '</span>';
	};

	UI.statusPill = function (status, label) {
		var item = UI.orderStatus[status];
		var cls = item ? item.cls : '';
		return '<span class="pill ' + cls + '">' + UI.esc(label || (item ? item.label : status)) + '</span>';
	};

	/* ---------- تصویر ---------- */

	UI.placeholder = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="10" fill="#e2e8f0"/><path d="M14 32l7-9 5 6 4-4 4 7z" fill="#94a3b8"/><circle cx="18" cy="17" r="3" fill="#94a3b8"/></svg>'
	);

	/* ---------- کمکی ---------- */

	UI.debounce = function (fn, wait) {
		var timer = null;
		return function () {
			var args = arguments;
			var context = this;
			clearTimeout(timer);
			timer = setTimeout(function () {
				fn.apply(context, args);
			}, wait || 300);
		};
	};

	UI.trim = function (value, length) {
		var text = String(value || '').replace(/\s+/g, ' ').trim();
		if (length && text.length > length) {
			return text.slice(0, length) + '…';
		}
		return text;
	};

	UI.render = function (element, html) {
		element.innerHTML = html;
	};

	global.UI = UI;
})(window);
