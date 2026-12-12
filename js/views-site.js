/* سایت‌بان — افزونه‌ها، قالب‌ها و نمای سایت */
(function () {
	'use strict';

	var pluginFilter = { filter: 'all', search: '' };

	/* ---------- افزونه‌ها ---------- */

	App.register('plugins', async function () {
		if (!App.module('plugins')) {
			return { html: UI.empty('🧩', 'بخش افزونه‌ها خاموش است.'), title: 'افزونه‌ها' };
		}

		var data = await API.get('/plugins', {
			filter: pluginFilter.filter === 'all' ? '' : pluginFilter.filter,
			search: pluginFilter.search
		});

		var filters = [
			{ slug: 'all', label: 'همه (' + UI.num(data.total) + ')' },
			{ slug: 'active', label: 'فعال' },
			{ slug: 'inactive', label: 'غیرفعال' },
			{ slug: 'updates', label: 'بروزرسانی' }
		];

		var html =
			// افزودن همیشه اول است؛ بعد فهرست و جست‌وجو.
			'<div class="row" style="gap:8px;margin-bottom:10px">' +
			'<button class="btn btn-primary" id="plugin-browse" style="flex:1">' + Icons.svg('plus', 15) + ' نصب از مخزن</button>' +
			'<button class="btn" id="plugin-upload" style="flex:1">' + Icons.svg('box', 15) + ' آپلود zip</button>' +
			'</div>' +
			'<input type="file" id="plugin-file" accept=".zip" class="hidden" />' +
			'<div class="seg">' + filters.map(function (item) {
				return '<button data-pfilter="' + item.slug + '" class="' + (pluginFilter.filter === item.slug ? 'active' : '') + '">' + item.label + '</button>';
			}).join('') + '</div>' +
			'<div class="search"><input class="input" id="plugin-search" placeholder="جست‌وجوی افزونه" value="' + UI.esc(pluginFilter.search) + '" /></div>';

		if (!data.items.length) {
			html += UI.empty('🧩', 'افزونه‌ای پیدا نشد.');
		} else {
			html += '<div class="list">' + data.items.map(function (plugin) {
				var meta = [plugin.version ? 'نسخه ' + plugin.version : '', plugin.author];

				return '<div class="list-item" data-plugin="' + UI.esc(plugin.file) + '">' +
					'<div class="main">' +
					'<div class="title">' + UI.esc(plugin.name) + '</div>' +
					'<div class="meta">' + meta.filter(Boolean).map(function (part) {
						return '<span>' + UI.esc(part) + '</span>';
					}).join('') + '</div>' +
					'</div>' +
					(plugin.update ? '<span class="pill warn">' + UI.esc(plugin.update) + '</span>' : '') +
					'<span class="pill ' + (plugin.active ? 'ok' : '') + '">' + (plugin.active ? 'فعال' : 'غیرفعال') + '</span>' +
					'</div>';
			}).join('') + '</div>';
		}

		return {
			html: html,
			title: 'افزونه‌ها',
			back: true,
			mount: function (root) {
				root.querySelectorAll('[data-pfilter]').forEach(function (button) {
					button.addEventListener('click', function () {
						pluginFilter.filter = button.getAttribute('data-pfilter');
						App.go('plugins', true);
					});
				});

				var search = root.querySelector('#plugin-search');
				search.addEventListener('input', UI.debounce(function () {
					pluginFilter.search = search.value.trim();
					App.go('plugins', true);
				}, 500));

				root.querySelectorAll('[data-plugin]').forEach(function (node) {
					node.addEventListener('click', function () {
						var file = node.getAttribute('data-plugin');
						var plugin = data.items.filter(function (row) {
							return row.file === file;
						})[0];

						if (plugin) {
							pluginSheet(plugin);
						}
					});
				});

				root.querySelector('#plugin-browse').addEventListener('click', browsePlugins);

				var input = root.querySelector('#plugin-file');
				root.querySelector('#plugin-upload').addEventListener('click', function () {
					input.click();
				});

				input.addEventListener('change', async function () {
					if (!input.files.length) {
						return;
					}
					UI.toast('در حال آپلود و نصب…');
					try {
						var result = await API.upload('/plugins/upload', input.files[0], {});
						UI.toast(result.message || 'نصب شد', 'ok');
						App.go('plugins', true);
					} catch (error) {
						UI.toast(error.message, 'err');
					}
				});
			}
		};
	});

	function pluginSheet(plugin) {
		UI.sheet({
			title: plugin.name,
			html:
				'<div class="tiny muted" style="margin-bottom:10px">' + UI.esc(plugin.file) +
				(plugin.version ? ' • نسخه ' + UI.esc(plugin.version) : '') + '</div>' +
				(plugin.description ? '<p class="small">' + UI.esc(UI.trim(plugin.description, 400)) + '</p>' : '') +
				(plugin.update ? '<div class="notice warn">نسخه ' + UI.esc(plugin.update) + ' در دسترس است.</div>' : '') +

				'<div class="stack" style="margin-top:12px">' +
				(plugin.is_self
					? '<p class="tiny muted">افزونه سایت‌بان از داخل خودش قابل تغییر نیست.</p>'
					: (plugin.active
						? '<button class="btn btn-block" data-deactivate>غیرفعال کردن</button>'
						: '<button class="btn btn-primary btn-block" data-activate>فعال کردن</button>')) +
				(!plugin.active && !plugin.is_self ? '<button class="btn btn-danger btn-block" data-delete>حذف افزونه</button>' : '') +
				'</div>',

			onMount: function (sheet, close) {
				var actions = {
					'[data-activate]': function () {
						return API.post('/plugins/activate', { file: plugin.file }).then(function () {
							UI.toast('فعال شد', 'ok');
							close();
							App.go('plugins', true);
						});
					},
					'[data-deactivate]': function () {
						return API.post('/plugins/deactivate', { file: plugin.file }).then(function () {
							UI.toast('غیرفعال شد', 'ok');
							close();
							App.go('plugins', true);
						});
					}
				};

				Object.keys(actions).forEach(function (selector) {
					var button = sheet.querySelector(selector);
					if (!button) {
						return;
					}
					button.addEventListener('click', function () {
						button.disabled = true;
						actions[selector]().catch(function (error) {
							UI.toast(error.message, 'err');
							button.disabled = false;
						});
					});
				});

				var del = sheet.querySelector('[data-delete]');
				if (del) {
					del.addEventListener('click', function () {
						close();
						UI.confirm('افزونه «' + plugin.name + '» برای همیشه حذف شود؟', async function () {
							try {
								await API.post('/plugins/delete', { file: plugin.file });
								UI.toast('حذف شد', 'ok');
								App.go('plugins', true);
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				}
			}
		});
	}

	function browsePlugins() {
		UI.sheet({
			title: 'نصب افزونه از مخزن وردپرس',
			html:
				'<div class="search"><input class="input" id="store-q" placeholder="نام افزونه، مثلاً woocommerce" dir="ltr" /></div>' +
				'<div id="store-results" class="small muted">حداقل دو حرف تایپ کنید.</div>',
			onMount: function (sheet) {
				var input = sheet.querySelector('#store-q');
				var results = sheet.querySelector('#store-results');

				var run = UI.debounce(async function () {
					var query = input.value.trim();
					if (query.length < 2) {
						results.innerHTML = '<span class="small muted">حداقل دو حرف تایپ کنید.</span>';
						return;
					}

					results.innerHTML = UI.loading('در حال جست‌وجو…');

					try {
						var data = await API.get('/plugins/search', { q: query });
						var items = data.items || [];

						if (!items.length) {
							results.innerHTML = '<span class="small muted">نتیجه‌ای نبود.</span>';
							return;
						}

						results.innerHTML = items.map(function (item) {
							return '<div class="list-item" style="border:1px solid var(--line);border-radius:12px;margin-bottom:6px" data-slug="' + UI.esc(item.slug) + '">' +
								'<div class="main"><div class="title">' + UI.esc(item.name) + '</div>' +
								'<div class="meta"><span>' + UI.num(item.installs) + ' نصب</span>' +
								'<span>⭐ ' + UI.num(item.rating) + '/100</span>' +
								(item.installed ? '<span>نصب‌شده</span>' : '') + '</div></div>' +
								(item.installed ? '<span class="pill ok">نصب است</span>' : '<button class="btn btn-sm btn-primary" data-install>نصب</button>') +
								'</div>';
						}).join('');

						results.querySelectorAll('[data-install]').forEach(function (button) {
							button.addEventListener('click', async function () {
								var slug = button.closest('[data-slug]').getAttribute('data-slug');
								button.disabled = true;
								button.innerHTML = '<span class="spin"></span>';
								try {
									var result = await API.post('/plugins/install', { slug: slug, activate: true });
									UI.toast(result.message || 'نصب شد', 'ok');
									button.outerHTML = '<span class="pill ok">نصب شد</span>';
								} catch (error) {
									UI.toast(error.message, 'err');
									button.disabled = false;
									button.textContent = 'نصب';
								}
							});
						});
					} catch (error) {
						results.innerHTML = '<span class="small">' + UI.esc(error.message) + '</span>';
					}
				}, 500);

				input.addEventListener('input', run);
			}
		});
	}

	/* ---------- سایت ---------- */

	App.register('site', async function () {
		if (!App.module('site')) {
			return { html: UI.empty('🌐', 'بخش سایت خاموش است.'), title: 'سایت' };
		}

		var data = await API.get('/site');
		var counts = data.counts || {};
		var env = data.env || {};
		var settings = data.settings || {};
		var theme = data.theme || {};

		var countItems = [
			['نوشته', counts.posts],
			['برگه', counts.pages],
			['پیش‌نویس', counts.drafts],
			['رسانه', counts.media],
			['کاربر', counts.users],
			['دیدگاه', counts.comments]
		];

		if (counts.products !== undefined) {
			countItems.splice(1, 0, ['محصول', counts.products]);
		}

		var html =
			'<div class="card">' +
			'<div class="row" style="gap:12px">' +
			(theme.screenshot ? '<img src="' + UI.esc(theme.screenshot) + '" alt="" style="width:70px;height:70px;border-radius:14px;object-fit:cover" />' : '') +
			'<div style="flex:1;min-width:0">' +
			'<div style="font-weight:700">' + UI.esc(data.site.name) + '</div>' +
			'<div class="tiny muted">' + UI.esc(data.site.url) + '</div>' +
			'<div class="tiny muted">قالب: ' + UI.esc(theme.name) + ' ' + UI.esc(theme.version) + (theme.parent ? ' — فرزند ' + UI.esc(theme.parent) : '') + '</div>' +
			'</div>' +
			'</div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">محتوای سایت</div>' +
			'<div class="metric-grid">' + countItems.map(function (item) {
				return '<div class="metric"><span class="label">' + item[0] + '</span><div class="value">' + UI.num(item[1] || 0) + '</div></div>';
			}).join('') + '</div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">محیط اجرا</div>' +
			'<div class="row-between small"><span class="muted">وردپرس</span><span>' + UI.esc(env.wp) + '</span></div>' +
			'<div class="row-between small"><span class="muted">PHP</span><span>' + UI.esc(env.php) + '</span></div>' +
			'<div class="row-between small"><span class="muted">حافظه / حداکثر آپلود</span><span>' + UI.esc(env.memory || '—') + ' / ' + UI.esc(env.upload_max || '—') + '</span></div>' +
			'<div class="row-between small"><span class="muted">HTTPS</span><span class="pill ' + (env.https ? 'ok' : 'danger') + '">' + (env.https ? 'فعال' : 'غیرفعال') + '</span></div>' +
			'<div class="row-between small"><span class="muted">چندسایتی</span><span>' + (env.multisite ? 'بله' : 'خیر') + '</span></div>' +
			'<div class="row-between small"><span class="muted">سرور</span><span class="tiny">' + UI.esc(env.server || '—') + '</span></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">قالب‌ها<span class="link" data-goto="themes">مدیریت</span></div>' +
			'<div class="small">' + UI.esc(theme.name) + ' ' + UI.esc(theme.version) + '</div>' +
			'<div class="tiny muted">' + UI.esc(theme.author || '') + (theme.updates ? ' • ' + UI.num(theme.updates) + ' بروزرسانی' : '') + '</div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">تنظیمات عمومی</div>' +
			'<div class="field"><label>عنوان سایت</label><input class="input" id="site-title" value="' + UI.esc(settings.title) + '"' + (settings.can_edit ? '' : ' disabled') + ' /></div>' +
			'<div class="field"><label>توضیح کوتاه</label><input class="input" id="site-tagline" value="' + UI.esc(settings.tagline) + '"' + (settings.can_edit ? '' : ' disabled') + ' /></div>' +
			'<div class="row-between small"><span class="muted">منطقه زمانی</span><span>' + UI.esc(settings.timezone) + '</span></div>' +
			'<div class="row-between small"><span class="muted">ساختار پیوند</span><span class="tiny">' + UI.esc(settings.permalink || 'ساده') + '</span></div>' +
			'<div class="row-between small"><span class="muted">ثبت‌نام کاربر</span><span>' + (settings.users_can_register ? 'باز' : 'بسته') + '</span></div>' +
			(settings.can_edit ? '<button class="btn btn-primary btn-block" id="save-site" style="margin-top:10px">ذخیره تنظیمات</button>' : '') +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">لاگ خطا<span class="link" data-goto="logs">مشاهده</span></div>' +
			'<div class="tiny muted">' + (env.has_debug_log ? 'فایل debug.log موجود است.' : 'فایلی ثبت نشده؛ WP_DEBUG_LOG خاموش است.') + '</div>' +
			'</div>';

		return {
			html: html,
			title: 'سایت',
			back: true,
			mount: function (root) {
				root.querySelectorAll('[data-goto]').forEach(function (node) {
					node.addEventListener('click', function () {
						App.go(node.getAttribute('data-goto'));
					});
				});

				var save = root.querySelector('#save-site');
				if (save) {
					save.addEventListener('click', async function () {
						save.disabled = true;
						try {
							var result = await API.put('/site/settings', {
								title: root.querySelector('#site-title').value,
								tagline: root.querySelector('#site-tagline').value
							});
							UI.toast(result.message || 'ذخیره شد', 'ok');
							App.session = null;
							App.go('site', true);
						} catch (error) {
							UI.toast(error.message, 'err');
						} finally {
							save.disabled = false;
						}
					});
				}
			}
		};
	});

	/* ---------- قالب‌ها ---------- */

	App.register('themes', async function () {
		if (!App.module('site')) {
			return { html: UI.empty('🎨', 'بخش سایت خاموش است.'), title: 'قالب‌ها' };
		}

		var data = await API.get('/site/themes');
		var items = data.items || [];
		var active = items.filter(function (row) { return row.active; })[0];

		var html =
			(active
				? '<div class="card active-theme-card">' +
				'<div class="card-title">' + Icons.svg('check', 17) + ' قالب فعال</div>' +
				'<div class="row" style="gap:12px">' +
				(active.screenshot ? '<img class="theme-shot" src="' + UI.esc(active.screenshot) + '" alt="" loading="lazy" />' : '') +
				'<div style="flex:1;min-width:0">' +
				'<strong>' + UI.esc(active.name) + '</strong>' +
				'<div class="tiny muted">نسخه ' + UI.esc(active.version) + ' • ' + UI.esc(active.author || '—') + '</div>' +
				(active.parent ? '<div class="tiny muted">قالب مادر: ' + UI.esc(active.parent) + '</div>' : '') +
				'</div>' +
				'</div>' +
				'<button class="btn btn-sm btn-block" id="customize-theme" style="margin-top:10px">' +
				Icons.svg('gear', 16) + ' سفارشی‌سازی ظاهر سایت</button>' +
				'</div>'
				: '') +

			'<div class="card-title" style="margin:4px 0 10px">' + Icons.svg('grid', 17) + ' همه قالب‌ها (' + UI.num(items.length) + ')</div>' +
			'<div class="theme-cards">' + items.map(function (theme) {
				return '<button class="theme-card ' + (theme.active ? 'active' : '') + '" data-theme-card="' + UI.esc(theme.stylesheet) + '">' +
					'<div class="theme-thumb">' +
					(theme.screenshot
						? '<img src="' + UI.esc(theme.screenshot) + '" alt="" loading="lazy" />'
						: '<span class="ph">' + Icons.svg('image', 20) + '</span>') +
					'</div>' +
					'<div class="theme-info">' +
					'<strong>' + UI.esc(theme.name) + '</strong>' +
					'<span class="tiny muted">' + UI.esc(theme.version) + '</span>' +
					'</div>' +
					(theme.active ? '<span class="pill ok">فعال</span>' : '') +
					(theme.update ? '<span class="pill warn">بروزرسانی</span>' : '') +
					'</button>';
			}).join('') + '</div>';

		return {
			html: html,
			title: 'قالب‌ها',
			back: true,
			mount: function (root) {
				var customize = root.querySelector('#customize-theme');

				if (customize) {
					customize.addEventListener('click', function () {
						if (API.site) {
							App.openUrl(API.site.base + '/wp-admin/customize.php');
						}
					});
				}

				root.querySelectorAll('[data-theme-card]').forEach(function (node) {
					node.addEventListener('click', function () {
						var stylesheet = node.getAttribute('data-theme-card');
						var theme = items.filter(function (row) {
							return row.stylesheet === stylesheet;
						})[0];

						if (!theme || theme.active) {
							if (theme && theme.active) {
								UI.toast('این قالب همین حالا فعال است', 'ok');
							}
							return;
						}

						UI.confirm('قالب «' + theme.name + '» فعال شود؟ ظاهر سایت تغییر می‌کند.', async function () {
							try {
								await API.post('/site/themes/activate', { stylesheet: stylesheet });
								UI.toast('قالب فعال شد', 'ok');
								App.session = null;
								App.go('themes', true);
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'فعال‌سازی');
					});
				});
			}
		};
	});

	/* ---------- لاگ خطا ---------- */

	App.register('logs', async function () {
		if (!App.module('site')) {
			return { html: UI.empty('🪵', 'بخش سایت خاموش است.'), title: 'لاگ خطا' };
		}

		var data = await API.get('/site/logs', { lines: 150 });

		if (!data.available) {
			return {
				html: '<div class="card"><p class="small">' + UI.esc(data.message) + '</p></div>',
				title: 'لاگ خطا',
				back: true
			};
		}

		var lines = data.lines || [];

		var html =
			'<div class="card">' +
			'<div class="row-between small">' +
			'<span class="muted">' + UI.bytes(data.size) + ' • ' + UI.relative(data.modified) + '</span>' +
			'<button class="btn btn-sm" id="refresh-logs">تازه‌سازی</button>' +
			'</div>' +
			(data.truncated ? '<p class="tiny muted" style="margin-top:6px">فقط انتهای فایل نمایش داده می‌شود.</p>' : '') +
			'</div>' +

			(lines.length
				? '<div class="card" style="padding:0;overflow:hidden">' + lines.map(function (line) {
					var color = line.level === 'error' ? 'var(--danger)' : (line.level === 'warn' ? 'var(--warn)' : 'var(--muted)');
					return '<div style="padding:8px 12px;border-bottom:1px solid var(--line);font-family:Consolas,monospace;font-size:11px;direction:ltr;text-align:left;color:' + color + ';word-break:break-word">' + UI.esc(line.text) + '</div>';
				}).join('') + '</div>'
				: UI.empty('✅', 'لاگ خالی است.')) +

			'<button class="btn btn-danger btn-block" id="clear-logs" style="margin-top:12px">خالی کردن لاگ</button>';

		return {
			html: html,
			title: 'لاگ خطا',
			back: true,
			mount: function (root) {
				root.querySelector('#refresh-logs').addEventListener('click', function () {
					App.go('logs', true);
				});

				root.querySelector('#clear-logs').addEventListener('click', function () {
					UI.confirm('کل فایل لاگ خالی شود؟', async function () {
						try {
							await API.post('/site/logs/clear', {});
							UI.toast('لاگ خالی شد', 'ok');
							App.go('logs', true);
						} catch (error) {
							UI.toast(error.message, 'err');
						}
					}, 'خالی کردن');
				});
			}
		};
	});
	/**
	 * برچسب فارسی سطح دسترسی دستگاه.
	 *
	 * @param {string} scope سطح.
	 * @returns {string}
	 */
	function scopeLabel(scope) {
		return { admin: 'مدیر کامل', write: 'ویرایشگر', read: 'فقط مشاهده' }[scope] || scope || '—';
	}

	/* ---------- تنظیمات سایت ---------- */

	App.register('site-settings', async function () {
		if (!App.module('site')) {
			return { html: UI.empty(Icons.svg('gear', 30), 'بخش سایت خاموش است.'), title: 'تنظیمات سایت' };
		}

		var data = await API.get('/site/settings');
		var canEdit = !!data.can_edit;
		var disabled = canEdit ? '' : ' disabled';

		var roleOptions = (data.role_slugs || []).map(function (slug, index) {
			return '<option value="' + UI.esc(slug) + '"' + (data.default_role === slug ? ' selected' : '') + '>' +
				UI.esc((data.roles || [])[index] || slug) + '</option>';
		}).join('');

		var permalinks = [
			{ value: '', label: 'ساده (/?p=123)' },
			{ value: '/%postname%/', label: 'نام نوشته' },
			{ value: '/%year%/%monthnum%/%postname%/', label: 'سال/ماه/نام نوشته' },
			{ value: '/%category%/%postname%/', label: 'دسته/نام نوشته' },
			{ value: '/archives/%post_id%', label: 'شناسه در archives' }
		];

		var permalinkOptions = permalinks.map(function (item) {
			return '<option value="' + UI.esc(item.value) + '"' +
				((data.permalink_structure || '') === item.value ? ' selected' : '') + '>' +
				UI.esc(item.label) + '</option>';
		}).join('');

		var html =
			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('globe', 17) + ' هویت سایت</div>' +
			'<div class="field"><label>عنوان سایت</label><input class="input" id="s-title" value="' + UI.esc(data.title) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>توضیح کوتاه</label><input class="input" id="s-tagline" value="' + UI.esc(data.tagline) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>ایمیل مدیر</label><input class="input" id="s-email" dir="ltr" value="' + UI.esc(data.admin_email) + '"' + disabled + ' /></div>' +
			'<div class="tiny muted">آدرس سایت: <span dir="ltr">' + UI.esc(data.url) + '</span></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('headline', 17) + ' نمایش و نشانی</div>' +
			'<div class="field"><label>تعداد نوشته در هر صفحه</label><input class="input" id="s-per-page" inputmode="numeric" value="' + UI.num(data.posts_per_page) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>ساختار پیوند یکتا</label><select class="select" id="s-permalink" dir="ltr"' + disabled + '>' + permalinkOptions + '</select></div>' +
			'<div class="grid-2">' +
			'<div class="field"><label>پیشوند دسته</label><input class="input" id="s-cat-base" dir="ltr" value="' + UI.esc(data.category_base || '') + '" placeholder="category"' + disabled + ' /></div>' +
			'<div class="field"><label>پیشوند برچسب</label><input class="input" id="s-tag-base" dir="ltr" value="' + UI.esc(data.tag_base || '') + '" placeholder="tag"' + disabled + ' /></div>' +
			'</div>' +
			'<label class="row-between small" style="padding:8px 0">' +
			'<span>سایت در موتورهای جست‌وجو دیده شود</span>' +
			'<input type="checkbox" id="s-public"' + (Number(data.blog_public) ? ' checked' : '') + disabled + ' /></label>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('pen', 17) + ' نوشتن</div>' +
			'<div class="field"><label>دسته پیش‌فرض نوشته</label><select class="select" id="s-def-cat"' + disabled + '>' +
			(data.categories || []).map(function (cat) {
				return '<option value="' + cat.id + '"' + (Number(data.default_category) === Number(cat.id) ? ' selected' : '') + '>' +
					UI.esc(cat.name) + '</option>';
			}).join('') + '</select></div>' +
			'<div class="field"><label>قالب پیش‌فرض نوشته</label><select class="select" id="s-def-format"' + disabled + '>' +
			(data.formats || []).map(function (item) {
				return '<option value="' + UI.esc(item.value) + '"' + (data.default_post_format === item.value ? ' selected' : '') + '>' +
					UI.esc(item.label) + '</option>';
			}).join('') + '</select></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('comment', 17) + ' دیدگاه و عضویت</div>' +
			'<label class="row-between small" style="padding:8px 0;border-bottom:1px dashed var(--line)">' +
			'<span>دیدگاه‌ها روی نوشته‌های تازه باز باشد</span>' +
			'<input type="checkbox" id="s-comments"' + (data.comments_open ? ' checked' : '') + disabled + ' /></label>' +
			'<label class="row-between small" style="padding:8px 0;border-bottom:1px dashed var(--line)">' +
			'<span>برای ثبت دیدگاه، ورود لازم باشد</span>' +
			'<input type="checkbox" id="s-comment-reg"' + (Number(data.comment_registration) ? ' checked' : '') + disabled + ' /></label>' +
			'<label class="row-between small" style="padding:8px 0;border-bottom:1px dashed var(--line)">' +
			'<span>دیدگاه‌ها پیش از انتشار تأیید شوند</span>' +
			'<input type="checkbox" id="s-comment-mod"' + (Number(data.comment_moderation) ? ' checked' : '') + disabled + ' /></label>' +
			'<div class="grid-2" style="margin-top:10px">' +
			'<div class="field"><label>ترتیب دیدگاه‌ها</label><select class="select" id="s-comment-order"' + disabled + '>' +
			'<option value="asc"' + (data.comment_order === 'asc' ? ' selected' : '') + '>قدیم به جدید</option>' +
			'<option value="desc"' + (data.comment_order === 'desc' ? ' selected' : '') + '>جدید به قدیم</option>' +
			'</select></div>' +
			'<div class="field"><label>بستن دیدگاه بعد از (روز)</label><input class="input" id="s-comment-days" inputmode="numeric" value="' + UI.num(data.close_comments_days_old || 0) + '"' + disabled + ' /></div>' +
			'</div>' +
			'<label class="row-between small" style="padding:8px 0;border-bottom:1px dashed var(--line)">' +
			'<span>ثبت‌نام کاربران باز باشد</span>' +
			'<input type="checkbox" id="s-register"' + (data.users_can_register ? ' checked' : '') + disabled + ' /></label>' +
			'<div class="field" style="margin-top:10px"><label>نقش پیش‌فرض کاربر جدید</label>' +
			'<select class="select" id="s-role"' + disabled + '>' + roleOptions + '</select></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('image', 17) + ' اندازه تصویرها</div>' +
			'<div class="grid-2">' +
			'<div class="field"><label>بندانگشتی (عرض)</label><input class="input" id="s-thumb-w" inputmode="numeric" value="' + UI.num(data.thumbnail_size_w || 0) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>بندانگشتی (ارتفاع)</label><input class="input" id="s-thumb-h" inputmode="numeric" value="' + UI.num(data.thumbnail_size_h || 0) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>متوسط (عرض)</label><input class="input" id="s-medium-w" inputmode="numeric" value="' + UI.num(data.medium_size_w || 0) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>متوسط (ارتفاع)</label><input class="input" id="s-medium-h" inputmode="numeric" value="' + UI.num(data.medium_size_h || 0) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>بزرگ (عرض)</label><input class="input" id="s-large-w" inputmode="numeric" value="' + UI.num(data.large_size_w || 0) + '"' + disabled + ' /></div>' +
			'<div class="field"><label>بزرگ (ارتفاع)</label><input class="input" id="s-large-h" inputmode="numeric" value="' + UI.num(data.large_size_h || 0) + '"' + disabled + ' /></div>' +
			'</div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('clock', 17) + ' زمان و زبان</div>' +
			'<div class="row-between small"><span class="muted">منطقه زمانی</span><span>' + UI.esc(data.timezone) + '</span></div>' +
			'<div class="row-between small"><span class="muted">قالب تاریخ</span><span dir="ltr">' + UI.esc(data.date_format) + '</span></div>' +
			'<div class="row-between small"><span class="muted">زبان</span><span>' + UI.esc(data.language) + '</span></div>' +
			'</div>' +

			(canEdit
				? '<button class="btn btn-primary btn-block" id="save-site-settings">' + Icons.svg('check', 18) + ' ذخیره تنظیمات</button>'
				: '<div class="notice warn">برای تغییر تنظیمات سایت به سطح دسترسی «مدیر کامل» نیاز است.</div>') +

			'<button class="btn btn-block" id="open-wp-settings" style="margin-top:8px">' + Icons.svg('gear', 16) + ' تنظیمات کامل در پیشخوان وردپرس</button>';

		return {
			html: html,
			title: 'تنظیمات سایت',
			back: true,
			mount: function (root) {
				var wpButton = root.querySelector('#open-wp-settings');

				if (wpButton) {
					wpButton.addEventListener('click', function () {
						if (API.site) {
							App.openUrl(API.site.base + '/wp-admin/options-general.php');
						}
					});
				}

				var save = root.querySelector('#save-site-settings');

				if (!save) {
					return;
				}

				function value(selector) {
					var node = root.querySelector(selector);
					return node ? node.value : '';
				}

				function checked(selector) {
					var node = root.querySelector(selector);
					return node ? node.checked : false;
				}

				save.addEventListener('click', async function () {
					save.disabled = true;
					save.innerHTML = '<span class="spin"></span> ذخیره…';

					try {
						await API.put('/site/settings', {
							title: value('#s-title'),
							tagline: value('#s-tagline'),
							admin_email: value('#s-email'),
							posts_per_page: Number(value('#s-per-page')) || 10,
							permalink: value('#s-permalink'),
							category_base: value('#s-cat-base'),
							tag_base: value('#s-tag-base'),
							blog_public: checked('#s-public'),
							comments_open: checked('#s-comments'),
							comment_registration: checked('#s-comment-reg'),
							comment_moderation: checked('#s-comment-mod'),
							comment_order: value('#s-comment-order'),
							close_comments_days_old: Number(value('#s-comment-days')) || 0,
							users_can_register: checked('#s-register'),
							default_role: value('#s-role'),
							thumbnail_size_w: Number(value('#s-thumb-w')) || 0,
							thumbnail_size_h: Number(value('#s-thumb-h')) || 0,
							medium_size_w: Number(value('#s-medium-w')) || 0,
							medium_size_h: Number(value('#s-medium-h')) || 0,
							large_size_w: Number(value('#s-large-w')) || 0,
							large_size_h: Number(value('#s-large-h')) || 0,
							default_category: Number(value('#s-def-cat')) || 0,
							default_post_format: value('#s-def-format')
						});

						UI.toast('تنظیمات سایت ذخیره شد', 'ok');
						App.session = null;
					} catch (error) {
						UI.toast(error.message, 'err');
					}

					save.disabled = false;
					save.innerHTML = Icons.svg('check', 18) + ' ذخیره تنظیمات';
				});
			}
		};
	});

	/* ---------- منوها ---------- */

	App.register('menus', async function () {
		if (!App.module('site')) {
			return { html: UI.empty(Icons.svg('list', 30), 'بخش سایت خاموش است.'), title: 'منوها' };
		}

		var data = await API.get('/menus');
		var menus = data.items || [];
		var canEdit = !!data.can_edit;
		var locations = data.locations || [];

		var html = '';

		if (canEdit) {
			html += '<div class="row" style="gap:8px;margin-bottom:10px">' +
				'<button class="btn btn-sm btn-primary" id="new-menu" style="flex:1">' + Icons.svg('plus', 15) + ' منوی تازه</button>' +
				'</div>';
		}

		if (!menus.length) {
			html += UI.empty(Icons.svg('list', 30), 'منویی در این سایت ساخته نشده است.');
		}

		menus.forEach(function (menu) {
			html += '<div class="card" data-menu="' + menu.id + '">' +
				'<div class="card-title">' + Icons.svg('list', 17) + ' ' + UI.esc(menu.name) +
				'<span class="row" style="gap:10px">' +
				'<span class="tiny muted">' + UI.num(menu.count) + ' آیتم</span>' +
				(canEdit
					? '<button class="link" data-rename-menu="' + menu.id + '" data-name="' + UI.esc(menu.name) + '">تغییر نام</button>' +
						'<button class="link danger" data-del-menu="' + menu.id + '">حذف</button>'
					: '') +
				'</span></div>' +
				renderMenuItems(menu.items || [], 0, canEdit) +
				(canEdit
					? '<button class="btn btn-sm btn-block" data-add-menu-item="' + menu.id + '" style="margin-top:10px">' +
						Icons.svg('plus', 14) + ' آیتم تازه</button>' +
						'<div class="menu-form hidden" data-menu-form="' + menu.id + '">' +
						'<input class="input" data-menu-title placeholder="عنوان" />' +
						'<input class="input" data-menu-url dir="ltr" placeholder="https://example.com" />' +
						'<div class="row" style="gap:6px">' +
						'<button class="btn btn-sm btn-primary" data-save-menu-item="' + menu.id + '" style="flex:1">افزودن</button>' +
						'<button class="btn btn-sm btn-ghost" data-cancel-menu-item="' + menu.id + '">انصراف</button>' +
						'</div></div>'
					: '') +
				'</div>';
		});

		if (locations.length) {
			html += '<div class="card">' +
				'<div class="card-title">' + Icons.svg('pin', 17) + ' جای منوها در قالب</div>' +
				locations.map(function (location) {
					var options = '<option value="0">— خالی —</option>' + menus.map(function (menu) {
						return '<option value="' + menu.id + '"' + (menu.id === location.menu_id ? ' selected' : '') + '>' +
							UI.esc(menu.name) + '</option>';
					}).join('');

					return '<div class="field"><label>' + UI.esc(location.label) + '</label>' +
						'<select class="select" data-location="' + UI.esc(location.slug) + '"' + (canEdit ? '' : ' disabled') + '>' + options + '</select></div>';
				}).join('') +
				'</div>';
		}

		function renderMenuItems(items, depth, editable) {
			if (!items.length) {
				return '<div class="tiny muted">آیتمی ندارد.</div>';
			}

			return '<div class="menu-tree">' + items.map(function (item) {
				return '<div class="menu-node" style="padding-inline-start:' + (depth * 14) + 'px">' +
					'<div class="row-between small">' +
					'<span class="menu-node-title">' + UI.esc(item.title) + '</span>' +
					(editable
						? '<span class="row" style="gap:8px">' +
							'<button class="link" data-move-item="' + item.id + '" data-dir="up" title="بالا">▲</button>' +
							'<button class="link" data-move-item="' + item.id + '" data-dir="down" title="پایین">▼</button>' +
							'<button class="link" data-edit-item="' + item.id + '" data-title="' + UI.esc(item.title) + '" data-url="' + UI.esc(item.url) + '">ویرایش</button>' +
							'<button class="link danger" data-del-menu-item="' + item.id + '">حذف</button>' +
							'</span>'
						: '') +
					'</div>' +
					'<div class="tiny muted" dir="ltr">' + UI.esc(item.url) + '</div>' +
					renderMenuItems(item.children || [], depth + 1, editable) +
					'</div>';
			}).join('') + '</div>';
		}

		return {
			html: html,
			title: 'منوها',
			back: true,
			mount: function (root) {
				var reload = function () {
					App.go('menus', true);
				};

				var newBtn = root.querySelector('#new-menu');

				if (newBtn) {
					newBtn.addEventListener('click', function () {
						UI.sheet({
							title: 'منوی تازه',
							html: '<div class="field"><label>نام منو</label><input class="input" id="nm-name" placeholder="مثلاً منوی اصلی" /></div>' +
								'<button class="btn btn-primary btn-block" id="nm-save">ساخت منو</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#nm-save').addEventListener('click', async function () {
									var name = sheet.querySelector('#nm-name').value.trim();

									if (!name) {
										UI.toast('نام را بنویسید', 'err');
										return;
									}

									try {
										await API.post('/menus', { name: name });
										close();
										UI.toast('منو ساخته شد', 'ok');
										reload();
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				}

				root.querySelectorAll('[data-rename-menu]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-rename-menu');

						UI.sheet({
							title: 'تغییر نام منو',
							html: '<div class="field"><label>نام تازه</label><input class="input" id="rn-name" value="' + UI.esc(button.getAttribute('data-name')) + '" /></div>' +
								'<button class="btn btn-primary btn-block" id="rn-save">ذخیره</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#rn-save').addEventListener('click', async function () {
									var name = sheet.querySelector('#rn-name').value.trim();

									if (!name) {
										UI.toast('نام را بنویسید', 'err');
										return;
									}

									try {
										await API.put('/menus/' + id, { name: name });
										close();
										UI.toast('نام عوض شد', 'ok');
										reload();
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				});

				root.querySelectorAll('[data-del-menu]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-del-menu');

						UI.confirm('این منو و همه آیتم‌هایش حذف شود؟', async function () {
							try {
								await API.del('/menus/' + id);
								UI.toast('منو حذف شد', 'ok');
								reload();
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف منو');
					});
				});

				root.querySelectorAll('[data-add-menu-item]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-add-menu-item');
						var form = root.querySelector('[data-menu-form="' + id + '"]');

						if (form) {
							form.classList.toggle('hidden');
						}
					});
				});

				root.querySelectorAll('[data-cancel-menu-item]').forEach(function (button) {
					button.addEventListener('click', function () {
						var form = root.querySelector('[data-menu-form="' + button.getAttribute('data-cancel-menu-item') + '"]');
						if (form) {
							form.classList.add('hidden');
						}
					});
				});

				root.querySelectorAll('[data-save-menu-item]').forEach(function (button) {
					button.addEventListener('click', async function () {
						var id = button.getAttribute('data-save-menu-item');
						var form = root.querySelector('[data-menu-form="' + id + '"]');
						var title = form.querySelector('[data-menu-title]').value.trim();
						var url = form.querySelector('[data-menu-url]').value.trim();

						if (!title || !url) {
							UI.toast('عنوان و نشانی را بنویسید', 'err');
							return;
						}

						button.disabled = true;

						try {
							await API.post('/menus/' + id + '/items', { title: title, url: url });
							UI.toast('آیتم اضافه شد', 'ok');
							reload();
						} catch (error) {
							UI.toast(error.message, 'err');
							button.disabled = false;
						}
					});
				});

				root.querySelectorAll('[data-edit-item]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-edit-item');

						UI.sheet({
							title: 'ویرایش آیتم منو',
							html: '<div class="field"><label>عنوان</label><input class="input" id="ei-title" value="' + UI.esc(button.getAttribute('data-title')) + '" /></div>' +
								'<div class="field"><label>نشانی</label><input class="input" id="ei-url" dir="ltr" value="' + UI.esc(button.getAttribute('data-url')) + '" /></div>' +
								'<button class="btn btn-primary btn-block" id="ei-save">ذخیره</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#ei-save').addEventListener('click', async function () {
									var title = sheet.querySelector('#ei-title').value.trim();
									var url = sheet.querySelector('#ei-url').value.trim();

									if (!title || !url) {
										UI.toast('عنوان و نشانی لازم است', 'err');
										return;
									}

									try {
										await API.put('/menus/items/' + id, { title: title, url: url });
										close();
										UI.toast('ذخیره شد', 'ok');
										reload();
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				});

				root.querySelectorAll('[data-move-item]').forEach(function (button) {
					button.addEventListener('click', async function () {
						try {
							await API.post('/menus/items/' + button.getAttribute('data-move-item') + '/move', {
								direction: button.getAttribute('data-dir')
							});
							reload();
						} catch (error) {
							UI.toast(error.message, 'err');
						}
					});
				});

				root.querySelectorAll('[data-del-menu-item]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-del-menu-item');

						UI.confirm('این آیتم از منو حذف شود؟', async function () {
							try {
								await API.del('/menus/items/' + id);
								UI.toast('حذف شد', 'ok');
								reload();
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				});

				root.querySelectorAll('[data-location]').forEach(function (select) {
					select.addEventListener('change', async function () {
						try {
							await API.post('/menus/location', {
								location: select.getAttribute('data-location'),
								menu_id: Number(select.value)
							});
							UI.toast('جای منو ذخیره شد', 'ok');
						} catch (error) {
							UI.toast(error.message, 'err');
						}
					});
				});
			}
		};
	});

	/* ---------- ویجت‌ها ---------- */

	App.register('widgets', async function () {
		if (!App.module('site')) {
			return { html: UI.empty(Icons.svg('grid', 30), 'بخش سایت خاموش است.'), title: 'ویجت‌ها' };
		}

		var data = await API.get('/widgets');
		var sidebars = data.sidebars || [];
		var canEdit = !!data.can_edit;
		var types = data.types || [];

		var html = '<p class="tiny muted" style="margin-bottom:10px">ویجت‌های هر ناحیه قالب؛ می‌توانید اضافه، ویرایش، جابه‌جا یا حذف کنید.</p>';

		sidebars.forEach(function (sidebar) {
			html += '<div class="card" data-sidebar="' + UI.esc(sidebar.id) + '">' +
				'<div class="card-title">' + Icons.svg('grid', 17) + ' ' + UI.esc(sidebar.name) +
				'<span class="tiny muted">' + UI.num(sidebar.items.length) + '</span></div>' +
				(sidebar.items.length
					? '<div class="stack">' + sidebar.items.map(function (item) {
						return '<div class="widget-row">' +
							'<div style="flex:1;min-width:0">' +
							'<div class="small" style="font-weight:600">' + UI.esc(item.title || item.name) + '</div>' +
							'<div class="tiny muted">' + UI.esc(item.name) + '</div>' +
							'</div>' +
							(canEdit
								? '<span class="row" style="gap:8px">' +
									'<button class="link" data-edit-widget="' + UI.esc(item.id) + '" data-title="' + UI.esc(item.title || '') + '">ویرایش</button>' +
									'<button class="link" data-move-widget="' + UI.esc(item.id) + '">جابه‌جایی</button>' +
									'<button class="link danger" data-del-widget="' + UI.esc(item.id) + '">حذف</button>' +
									'</span>'
								: '') +
							'</div>';
					}).join('') + '</div>'
					: '<div class="tiny muted">خالی است.</div>') +
				(canEdit
					? '<button class="btn btn-sm btn-block" data-add-widget="' + UI.esc(sidebar.id) + '" style="margin-top:10px">' +
						Icons.svg('plus', 14) + ' ویجت تازه</button>'
					: '') +
				'</div>';
		});

		var inactive = data.inactive || [];

		if (inactive.length) {
			html += '<div class="card">' +
				'<div class="card-title">' + Icons.svg('box', 17) + ' ویجت‌های غیرفعال</div>' +
				'<div class="stack">' + inactive.map(function (item) {
					return '<div class="widget-row">' +
						'<div style="flex:1;min-width:0"><div class="small">' + UI.esc(item.name) + '</div></div>' +
						(canEdit
							? '<span class="row" style="gap:8px">' +
								'<button class="link" data-enable-widget="' + UI.esc(item.id) + '">فعال‌سازی</button>' +
								'<button class="link danger" data-del-widget="' + UI.esc(item.id) + '">حذف</button>' +
								'</span>'
							: '') +
						'</div>';
				}).join('') + '</div></div>';
		}

		return {
			html: html,
			title: 'ویجت‌ها',
			back: true,
			mount: function (root) {
				var reload = function () {
					App.go('widgets', true);
				};

				async function move(widget, sidebar) {
					try {
						await API.post('/widgets/move', { widget: widget, sidebar: sidebar });
						UI.toast('جابه‌جا شد', 'ok');
						reload();
					} catch (error) {
						UI.toast(error.message, 'err');
					}
				}

				root.querySelectorAll('[data-add-widget]').forEach(function (button) {
					button.addEventListener('click', function () {
						var sidebar = button.getAttribute('data-add-widget');

						UI.sheet({
							title: 'ویجت تازه',
							html: '<div class="field"><label>نوع ویجت</label><select class="select" id="aw-type">' +
								types.map(function (type) {
									return '<option value="' + UI.esc(type.slug) + '">' + UI.esc(type.label) + '</option>';
								}).join('') + '</select></div>' +
								'<div class="field"><label>عنوان (اختیاری)</label><input class="input" id="aw-title" /></div>' +
								'<button class="btn btn-primary btn-block" id="aw-save">افزودن</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#aw-save').addEventListener('click', async function () {
									try {
										await API.post('/widgets', {
											type: sheet.querySelector('#aw-type').value,
											title: sheet.querySelector('#aw-title').value.trim(),
											sidebar: sidebar
										});
										close();
										UI.toast('ویجت اضافه شد', 'ok');
										reload();
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				});

				root.querySelectorAll('[data-edit-widget]').forEach(function (button) {
					button.addEventListener('click', function () {
						var widget = button.getAttribute('data-edit-widget');

						UI.sheet({
							title: 'عنوان ویجت',
							html: '<div class="field"><label>عنوان</label><input class="input" id="ew-title" value="' + UI.esc(button.getAttribute('data-title')) + '" /></div>' +
								'<button class="btn btn-primary btn-block" id="ew-save">ذخیره</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#ew-save').addEventListener('click', async function () {
									try {
										await API.put('/widgets', {
											widget: widget,
											title: sheet.querySelector('#ew-title').value.trim()
										});
										close();
										UI.toast('ذخیره شد', 'ok');
										reload();
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				});

				root.querySelectorAll('[data-del-widget]').forEach(function (button) {
					button.addEventListener('click', function () {
						var widget = button.getAttribute('data-del-widget');

						UI.confirm('این ویجت حذف شود؟', async function () {
							try {
								await API.del('/widgets', { widget: widget });
								UI.toast('حذف شد', 'ok');
								reload();
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				});

				root.querySelectorAll('[data-move-widget]').forEach(function (button) {
					button.addEventListener('click', function () {
						var widget = button.getAttribute('data-move-widget');

						UI.sheet({
							title: 'انتقال ویجت',
							html: '<div class="stack">' +
								sidebars.map(function (sidebar) {
									return '<button class="btn btn-block" data-target="' + UI.esc(sidebar.id) + '">' + UI.esc(sidebar.name) + '</button>';
								}).join('') +
								'<button class="btn btn-block btn-ghost" data-target="">غیرفعال کردن</button>' +
								'</div>',
							onMount: function (sheet, close) {
								sheet.querySelectorAll('[data-target]').forEach(function (target) {
									target.addEventListener('click', function () {
										close();
										move(widget, target.getAttribute('data-target'));
									});
								});
							}
						});
					});
				});

				root.querySelectorAll('[data-enable-widget]').forEach(function (button) {
					button.addEventListener('click', function () {
						var widget = button.getAttribute('data-enable-widget');
						var first = sidebars[0];

						if (!first) {
							UI.toast('ناحیه ویجتی در قالب نیست', 'err');
							return;
						}

						move(widget, first.id);
					});
				});
			}
		};
	});

	App.register('about', async function () {
		var site = (App.session && App.session.site) || {};
		var profile = (App.session && App.session.profile) || {};
		var user = (App.session && App.session.user) || {};
		var version = App.version();

		var html =
			'<div class="about-hero">' +
			'<div class="about-logo">' + Icons.svg('shield', 34) + '</div>' +
			'<h2>سایت‌بان</h2>' +
			'<p class="tiny">مدیریت سایت وردپرس از گوشی</p>' +
			'<span class="pill">نسخه ' + UI.esc(version) + '</span>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('globe', 17) + ' سایت متصل</div>' +
			'<div class="row-between small"><span class="muted">نام</span><span>' + UI.esc(site.name || '—') + '</span></div>' +
			'<div class="row-between small"><span class="muted">آدرس</span><span dir="ltr">' + UI.esc((site.url || '').replace(/^https?:\/\//, '')) + '</span></div>' +
			'<div class="row-between small"><span class="muted">وردپرس</span><span>' + UI.esc(site.wp_version || '—') + '</span></div>' +
			'<div class="row-between small"><span class="muted">افزونه سایت‌بان</span><span>' + UI.esc(site.plugin_version || '—') + '</span></div>' +
			(profile.label ? '<div class="row-between small"><span class="muted">نوع سایت</span><span>' + UI.esc(profile.label) + '</span></div>' : '') +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('puzzle', 17) + ' سازگاری با این سایت</div>' +
			((profile.integrations || []).length
				? '<p class="tiny muted" style="margin-bottom:8px">این افزونه‌ها روی سایت شما شناسایی شدند و امکاناتشان داخل اپ می‌آید:</p>' +
					'<div class="chip-row">' + (profile.integrations || []).map(function (item) {
						return '<span class="chip active">' + UI.esc(item.label) + '</span>';
					}).join('') + '</div>'
				: '<p class="tiny muted">افزونه خاصی شناسایی نشد؛ اپ با هر سایت وردپرسی کار می‌کند و فیلدهای خود سایت را می‌خواند.</p>') +
			((profile.post_types || []).length
				? '<p class="tiny muted" style="margin-top:10px">نوع محتوا: ' +
					(profile.post_types || []).map(function (type) {
						return UI.esc(type.name || type.slug);
					}).join(' • ') + '</p>'
				: '') +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('users', 17) + ' حساب شما</div>' +
			'<div class="row-between small"><span class="muted">نام</span><span>' + UI.esc(user.name || '—') + '</span></div>' +
			'<div class="row-between small"><span class="muted">ایمیل</span><span dir="ltr">' + UI.esc(user.email || '—') + '</span></div>' +
			'<div class="row-between small"><span class="muted">سطح دستگاه</span><span>' + UI.esc(scopeLabel((App.session.device || {}).scope)) + '</span></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('lock', 17) + ' امنیت</div>' +
			'<p class="tiny muted">این برنامه رمز وردپرس شما را ذخیره نمی‌کند. هر گوشی یک کلید اختصاصی دارد و هر درخواست امضای HMAC دارد.</p>' +
			'<p class="tiny muted" style="margin-top:6px">برای قطع دسترسی این گوشی، از پیشخوان سایت → سایت‌بان → اتصال اپ اقدام کنید.</p>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('sparkle', 17) + ' امکانات</div>' +
			'<div class="about-features">' +
			[
				{ icon: 'pen', text: 'نوشتن و ویرایش مطلب با فیلدهای خود سایت' },
				{ icon: 'chart', text: 'آمار محتوا و بازدید' },
				{ icon: 'cart', text: 'سفارش‌ها و محصولات ووکامرس' },
				{ icon: 'comment', text: 'تأیید و پاسخ دیدگاه‌ها' },
				{ icon: 'puzzle', text: 'نصب و مدیریت افزونه‌ها' },
				{ icon: 'image', text: 'آپلود و مدیریت رسانه' },
				{ icon: 'users', text: 'مدیریت کاربران و نقش‌ها' },
				{ icon: 'pulse', text: 'سلامت، بروزرسانی و امنیت' }
			].map(function (item) {
				return '<div class="about-feature">' + Icons.svg(item.icon, 16) + '<span>' + item.text + '</span></div>';
			}).join('') +
			'</div>' +
			'</div>' +

			'<p class="tiny muted" style="text-align:center;padding:10px 0 24px">سایت‌بان — بدون سرور واسط، داده‌ها از سایت خودتان خارج نمی‌شود.</p>';

		return { html: html, title: 'درباره', back: true };
	});

})();
