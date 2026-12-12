#!/usr/bin/env node
/**
 * آزمون دود رابط کاربری (بدون مرورگر).
 *
 * چرا؟
 * چون نمی‌شود مرورگر اجرا کرد، این اسکریپت همان HTML و JS واقعی اپ را در
 * jsdom بار می‌کند و مطمئن می‌شود:
 *   - صفحه خانه با «همه بخش‌ها» و دکمه پیشخوان وردپرس ساخته می‌شود،
 *   - صفحه دیدگاه‌ها بدون خطا رندر می‌شود،
 *   - انتخاب‌گر تصویر شاخص در ویرایشگر واقعاً باز می‌شود و تصویر را برمی‌گرداند.
 *
 * اجرا:  node tools/ui-smoke.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const APP = path.join(__dirname, '..', 'plugin', 'saiteban', 'app');
const BASE = 'https://example.test';

const virtualConsole = new VirtualConsole();
const pageErrors = [];

virtualConsole.on('jsdomError', (error) => {
	pageErrors.push(error.message);
});
virtualConsole.on('error', (message) => {
	pageErrors.push(String(message));
});

const html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const dom = new JSDOM(html, {
	url: BASE + '/saiteban/index.html',
	runScripts: 'outside-only',
	pretendToBeVisual: true,
	virtualConsole
});

const { window } = dom;

/* ---------- بدل شبکه ---------- */

const media = [
	{ id: 11, title: 'پوستر ۱', url: BASE + '/a.jpg', thumb: BASE + '/a-300.jpg' },
	{ id: 12, title: 'پوستر ۲', url: BASE + '/b.jpg', thumb: BASE + '/b-300.jpg' }
];

const routes = {
	'/me': {
		site: { name: 'سایت نمونه', url: BASE, wp_version: '6.7', plugin_version: '2.5.0', base: BASE },
		device: { scope: 'admin', name: 'گوشی' },
		user: { name: 'مدیر', email: 'a@b.c', can: { admin: true } },
		modules: { content: 1, media: 1, comments: 1, health: 1, users: 1, plugins: 1, site: 1 },
		counts: { posts: 12, pages: 3, comments: 4, media: 8, users: 2, products: 0, drafts: 1, comments_pending: 2 },
		license: {},
		profile: { kind: 'video' }
	},
	'/dashboard': {
		session: {
			site: { name: 'سایت نمونه', url: BASE, wp_version: '6.7', plugin_version: '2.5.0' },
			device: { scope: 'admin' },
			user: { name: 'مدیر', can: { admin: true } },
			counts: { posts: 12, pages: 3, comments: 4, media: 8, users: 2, products: 0 },
			modules: { content: 1, media: 1, comments: 1, health: 1, users: 1, plugins: 1, site: 1 },
			license: {}
		},
		stats: { posts: 12, pages: 3, comments: 4, media: 8, users: 2, products: 0 },
		visits: null,
		woo: null,
		health: null,
		notifications: [],
		content: { recent: [] }
	},
	'/comments': {
		counts: { pending: 2, approved: 1, spam: 0 },
		items: [
			{
				id: 5,
				author: 'کاربر',
				avatar: BASE + '/av.png',
				date: '2026-12-01T10:00:00',
				post_title: 'یک نوشته با عنوان خیلی طولانی برای آزمون سرریز',
				content: 'دیدگاه کوتاه',
				status: 'pending'
			}
		]
	},
	'/media': { items: media },
	'/types': {
		items: [
			{ slug: 'post', name: 'نوشته‌ها', count: 12 },
			{ slug: 'movie', name: 'فیلم‌ها', count: 5 },
			{ slug: 'page', name: 'برگه‌ها', count: 3 }
		]
	},
	'/taxonomies': {
		items: [
			{ slug: 'category', label: 'دسته‌ها', singular: 'دسته', hierarchical: true, terms: [{ id: 1, name: 'خبر', slug: 'news', count: 3 }] },
			{ slug: 'genre', label: 'ژانرها', singular: 'ژانر', hierarchical: false, terms: [{ id: 7, name: 'اکشن', slug: 'action', count: 9 }] }
		]
	},
	'/posts': { items: [], total: 0, pages: 1, page: 1 },
	'/fields': { items: [] },
	'/page-options': { pages: [{ id: 20, title: 'درباره', parent: 0 }], templates: [{ value: 'full-width.php', label: 'تمام‌عرض' }] },
	'/site/settings': {
		title: 'سایت نمونه', tagline: 'تست', admin_email: 'a@b.c', url: BASE,
		timezone: 'Asia/Tehran', date_format: 'Y/m/d', language: 'fa_IR',
		permalink_structure: '/%postname%/', posts_per_page: 10,
		comments_open: true, users_can_register: false, default_role: 'subscriber',
		role_slugs: ['administrator', 'editor', 'subscriber'],
		roles: ['مدیر', 'ویرایشگر', 'مشترک'],
		can_edit: true, blog_public: 1, comment_order: 'asc'
	},
	'/menus': {
		can_edit: true,
		items: [{
			id: 3, name: 'منوی اصلی', slug: 'main', count: 2,
			items: [{ id: 10, title: 'خانه', url: BASE + '/', children: [] }]
		}],
		locations: [{ slug: 'primary', label: 'منوی اصلی قالب', menu_id: 3 }]
	},
	'/widgets': {
		can_edit: true,
		types: [{ slug: 'text', label: 'متن / HTML' }, { slug: 'search', label: 'جست‌وجو' }],
		sidebars: [{ id: 'sidebar-1', name: 'ستون کنار', description: '', items: [{ id: 'search-2', name: 'جست‌وجو', type: 'search', empty: false }] }],
		inactive: []
	}
};

function payloadFor(url) {
	const clean = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
	const marker = '/saiteban/v1';
	const index = clean.indexOf(marker);
	const route = index === -1 ? clean : clean.slice(index + marker.length);

	if (routes[route]) {
		return routes[route];
	}

	if (/^\/posts\/\d+$/.test(route)) {
		return {
			id: 0,
			type: 'movie',
			status: 'draft',
			title: 'یک فیلم',
			content: '<p>پاراگراف اول با <strong>تأکید</strong>.</p><h2>تیتر بخش</h2><p>پاراگراف دوم.</p>',
			excerpt: '',
			featured_id: 0,
			featured: '',
			categories: [],
			tags: [],
			taxonomies: {},
			field_schema: [],
			fields: {}
		};
	}

	return { ok: true, items: [] };
}

window.fetch = function (url) {
	const text = JSON.stringify(payloadFor(String(url)));

	return Promise.resolve({
		ok: true,
		status: 200,
		headers: { get: () => 'application/json' },
		text: () => Promise.resolve(text),
		json: () => Promise.resolve(JSON.parse(text))
	});
};

// jsdom اخیر crypto.subtle دارد؛ اگر نداشت تنها چیزی که لازم است نانس است.
if (!window.crypto || !window.crypto.getRandomValues) {
	Object.defineProperty(window, 'crypto', {
		configurable: true,
		value: { getRandomValues: (buffer) => buffer }
	});
}

window.matchMedia = window.matchMedia || function () {
	return { matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
};

window.scrollTo = () => {};

/* ---------- بارگذاری اسکریپت‌های واقعی اپ ---------- */

const scripts = [
	'icons.js', 'store.js', 'ui.js', 'image-editor.js', 'api.js', 'qr.js', 'lock.js', 'app.js',
	'views-sale.js', 'editor.js', 'views-content.js', 'views-system.js', 'views-site.js'
];

window.localStorage.setItem('sb.store.v2', JSON.stringify({
	v: 2,
	activeId: 'site-1',
	sites: [{
		id: 'site-1',
		base: BASE,
		router: 'pretty',
		auth: 'header',
		name: 'سایت نمونه',
		deviceId: 'dev',
		secret: 'sec',
		scope: 'admin',
		addedAt: Date.now(),
		lastUsed: Date.now()
	}],
	lock: { type: 'none', salt: '', hash: '', iter: 0, credId: '', timeout: 60 }
}));

for (const file of scripts) {
	try {
		window.eval(fs.readFileSync(path.join(APP, 'js', file), 'utf8'));
	} catch (error) {
		console.error('خطا در بارگذاری ' + file + ': ' + error.message);
		process.exit(1);
	}
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function go(hash) {
	window.location.hash = hash;
	await wait(900);
}

const problems = [];

function check(label, condition) {
	if (condition) {
		console.log('  ✓ ' + label);
	} else {
		console.log('  ✗ ' + label);
		problems.push(label);
	}
}

(async () => {
	window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
	await wait(700);

	const doc = window.document;
	const app = doc.getElementById('app');

	console.log('صفحه خانه:');
	app.querySelector('[data-nav="dashboard"]');
	check('دکمه پیشخوان وردپرس هست', !!app.querySelector('[data-open-admin]'));
	check('همه بخش‌ها نمایش داده می‌شود', app.querySelectorAll('.section-grid .section-tile').length >= 9);
	check('کارت آمار ساخته شد', app.querySelectorAll('.stat-card').length >= 4);

	console.log('صفحه دیدگاه‌ها:');
	await go('#/comments');
	check('کارت دیدگاه ساخته شد', !!app.querySelector('.card .avatar'));
	check('دکمه‌های اقدام دیدگاه هست', app.querySelectorAll('[data-approve]').length === 1);

	console.log('ویرایشگر و تصویر شاخص:');
	await go('#/content/new');
	const pick = app.querySelector('#pick-featured');
	check('دکمه «از رسانه» هست', !!pick);

	if (pick) {
		pick.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(300);

		const sheet = doc.querySelector('#sheet-host .sheet');
		check('پنجره انتخاب تصویر باز شد', !!sheet);
		check('تصاویر کتابخانه نشان داده شد', (doc.querySelectorAll('#sheet-host [data-pick]').length === 2));

		const first = doc.querySelector('#sheet-host [data-pick]');
		if (first) {
			first.dispatchEvent(new window.Event('click', { bubbles: true }));
			await wait(200);

			const preview = app.querySelector('#featured-box img');
			check('تصویر انتخابی در پیش‌نمایش نشست', !!preview && /a-300\.jpg/.test(preview.getAttribute('src')));
			check('دکمه حذف تصویر فعال شد', !app.querySelector('#clear-featured').classList.contains('hidden'));
		}
	}

	console.log('دکمه برگشت و جای جست‌وجو:');
	var imageBtn = app.querySelector('[data-insert="image"]');
	if (imageBtn) {
		imageBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(250);
		check('پنجره تصویر باز شد', !!doc.querySelector('#sheet-host .sheet-backdrop'));
		check('برگشت اول پنجره را می‌بندد', window.__sbHardwareBack() === '1');
		await wait(150);
		check('پنجره بعد از برگشت بسته شد', !doc.querySelector('#sheet-host .sheet-backdrop'));
		check('برگشت دوم مسیر را عوض می‌کند', window.__sbHardwareBack() === '0');
	}

	var taxMore = app.querySelector('[data-tax-more]');
	if (taxMore) {
		taxMore.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(200);
		var card = app.querySelector('[data-tax-card="category"]');
		var searchBox = card ? card.querySelector('[data-tax-filter]') : null;
		var shortChips = card ? card.querySelector('[data-tax-chips]') : null;
		check('جست‌وجو بالای فهرست است', !!searchBox && card.firstElementChild.nextElementSibling === searchBox.parentNode);
		check('فهرست کوتاه هنگام باز شدن پنهان می‌شود', !!shortChips && shortChips.classList.contains('hidden'));
	}

	console.log('متن نوشته و حالت HTML:');
	await go('#/content');
	await go('#/content/5');
	var bodyBox = app.querySelector('#post-content');
	check('متن نوشته در ویرایشگر غنی است', !!bodyBox && bodyBox.getAttribute('contenteditable') === 'true');
	check('متن خوانا نمایش داده می‌شود نه کد', !!bodyBox && bodyBox.textContent.indexOf('پاراگراف اول') > -1);
	check('دکمه کد HTML هست', !!app.querySelector('#toggle-html'));

	if (app.querySelector('#toggle-html')) {
		app.querySelector('#toggle-html').dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(120);
		var source = app.querySelector('#post-source');
		check('در حالت HTML کد خام دیده می‌شود', !!source && source.value.indexOf('<p>') > -1);

		app.querySelector('#toggle-html').dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(120);
	}

	console.log('درج عکس و ابزار برش:');
	var imgBtn = app.querySelector('[data-insert="image"]');
	check('دکمه تصویر در نوار ابزار هست', !!imgBtn);

	if (imgBtn) {
		imgBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(300);

		var pickItem = doc.querySelector('#sheet-host [data-pick]');
		check('انتخاب‌گر تصویر باز شد', !!pickItem);

		if (pickItem) {
			pickItem.dispatchEvent(new window.Event('click', { bubbles: true }));
			await wait(250);

			check('پنجره بازبینی تصویر باز شد', !!doc.querySelector('#sheet-host [data-edit-image]'));

			var editBtn = doc.querySelector('#sheet-host [data-edit-image]');
			if (editBtn) {
				editBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
				await wait(250);
				check('ابزار برش تصویر باز شد', !!doc.querySelector('#ie-stage') && !!doc.querySelector('#ie-box'));

				var cancel = doc.querySelector('#ie-cancel');
				if (cancel) {
					cancel.dispatchEvent(new window.Event('click', { bubbles: true }));
					await wait(150);
				}
			}

			var insertBtn = doc.querySelector('#rv-insert');
			if (insertBtn) {
				insertBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
				await wait(150);
				check('عکس در متن درج شد', app.querySelector('#post-content').innerHTML.indexOf('sb-figure') > -1);
			}
		}
	}

	console.log('عکس داخل متن:');
	var insertedImg = app.querySelector('#post-content img');
	check('عکس در متن واقعاً دیده می‌شود', !!insertedImg);

	if (insertedImg) {
		insertedImg.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(250);
		check('منوی عکس باز شد', !!doc.querySelector('[data-img="edit"]') || !!doc.querySelector('[data-img="replace"]'));

		var closeImg = doc.querySelector('#sheet-host .sheet-backdrop');
		if (closeImg) {
			closeImg.dispatchEvent(new window.Event('click', { bubbles: true }));
			await wait(150);
		}
	}

	console.log('بلوک‌های محتوا و فیلد دلخواه:');
	var blockBtn = app.querySelector('[data-insert="more"]');
	check('دکمه افزودن بلوک هست', !!blockBtn);

	if (blockBtn) {
		blockBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(250);

		var sheet = doc.querySelector('#sheet-host .sheet');
		check('کتابخانه بلوک باز شد', !!sheet);
		check('بلوک جدول و چند عکس هست', !!doc.querySelector('[data-block="table"]') && !!doc.querySelector('[data-block="grid3"]'));

		var tableBlock = doc.querySelector('[data-block="table"]');
		if (tableBlock) {
			tableBlock.dispatchEvent(new window.Event('click', { bubbles: true }));
			await wait(150);
			check('جدول در متن درج شد', app.querySelector('#post-content').innerHTML.indexOf('sb-table') > -1);
		}
	}

	check('کارت فیلد دلخواه هست', !!app.querySelector('#add-custom-field'));

	var addCustom = app.querySelector('#add-custom-field');
	if (addCustom) {
		addCustom.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(120);
		check('ردیف فیلد دلخواه ساخته شد', !!app.querySelector('[data-custom-key]'));
	}

	console.log('طبقه‌بندی‌ها (ژانر):');
	await go('#/content');
	await go('#/content/new');
	const taxLabels = Array.from(app.querySelectorAll('[data-tax-term]')).map((node) => node.getAttribute('data-tax-term'));
	check('تاکسونومی ژانر با گزینه‌هایش آمد', app.querySelector('[data-tax-term="genre"][data-term-id="7"]') !== null);
	check('تاکسونومی دسته هم آمد', app.querySelector('[data-tax-term="category"]') !== null);
	check('دکمه ساخت ترم تازه هست', !!app.querySelector('[data-add-term="genre"]'));

	console.log('دکمه افزودن در بخش‌ها:');
	await go('#/plugins');
	var pluginHtml = app.innerHTML;
	check('افزودن افزونه اول صفحه است', pluginHtml.indexOf('plugin-browse') > -1 &&
		pluginHtml.indexOf('plugin-browse') < pluginHtml.indexOf('plugin-search'));

	await go('#/users');
	var usersPage = app.innerHTML;
	var newUserAt = usersPage.indexOf('new-user');
	var userListAt = usersPage.indexOf('class="list"');
	check('کاربر جدید اول صفحه است', newUserAt > -1 && (userListAt === -1 || newUserAt < userListAt));

	await go('#/media');
	check('آپلود عکس اول صفحه است', app.innerHTML.indexOf('upload-media') < app.innerHTML.indexOf('media-search'));

	console.log('منوها و ویجت‌ها:');
	await go('#/menus');
	check('منو و آیتمش آمد', !!app.querySelector('[data-menu="3"]') && app.textContent.indexOf('خانه') > -1);
	check('دکمه منوی تازه هست', !!app.querySelector('#new-menu'));
	check('ویرایش و حذف آیتم منو هست', !!app.querySelector('[data-edit-item]') && !!app.querySelector('[data-del-menu-item]'));
	check('جابه‌جایی آیتم منو هست', !!app.querySelector('[data-move-item]'));
	check('اتصال منو به جایگاه قالب هست', !!app.querySelector('[data-location]'));

	await go('#/widgets');
	check('ناحیه ویجت آمد', app.textContent.indexOf('ستون کنار') > -1);
	check('افزودن ویجت هست', !!app.querySelector('[data-add-widget]'));
	check('ویرایش و حذف ویجت هست', !!app.querySelector('[data-edit-widget]') && !!app.querySelector('[data-del-widget]'));

	console.log('زباله‌دان و نسخه‌ها:');
	await go('#/content');
	var trashBtn = app.querySelector('[data-status="trash"]');
	check('فیلتر زباله‌دان هست', !!trashBtn);

	await go('#/content/5');
	check('دکمه نسخه‌های قبلی هست', !!app.querySelector('#open-revisions'));

	console.log('تنظیمات سایت:');
	await go('#/site-settings');
	check('ساختار پیوند یکتا هست', !!app.querySelector('#s-permalink'));
	check('تنظیم اندازه تصویر هست', !!app.querySelector('#s-thumb-w'));

	console.log('جست‌وجوی سراسری:');
	await go('#/search');
	check('کادر جست‌وجو باز شد', !!app.querySelector('#global-search'));

	console.log('برگشت در تغییر رمز:');
	await go('#/more');
	var lockBtn = app.querySelector('#lock-settings');
	check('دکمه تغییر رمز در کارت امنیت هست', !!lockBtn);

	if (lockBtn) {
		lockBtn.dispatchEvent(new window.Event('click', { bubbles: true }));
		await wait(300);
		check('صفحه قفل باز شد', !!doc.querySelector('[data-type="pin"]'));
		check('برگشت از صفحه قفل اپ را بیرون نمی‌برد', window.__sbHardwareBack() === '1');
		await wait(250);
		check('بعد از برگشت به صفحه قبل برگشتیم', !!app.querySelector('#lock-settings'));
	}

	if (pageErrors.length) {
		console.log('\nخطاهای صفحه:');
		pageErrors.forEach((line) => console.log('  - ' + line));
		problems.push('خطای اجرای صفحه');
	}

	if (problems.length) {
		console.log('\nنتیجه: ' + problems.length + ' مورد ناموفق.');
		process.exit(1);
	}

	console.log('\nنتیجه: همه بررسی‌ها موفق.');
	process.exit(0);
})();
