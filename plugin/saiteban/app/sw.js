/* سایت‌بان — سرویس‌ورکر (کش پوسته اپ) */
'use strict';

var VERSION = 'sb-v4';
var SHELL = [
	'./',
	'index.html',
	'css/app.css?v=4',
	'js/store.js?v=4',
	'js/ui.js?v=4',
	'js/api.js?v=4',
	'js/qr.js?v=4',
	'js/lock.js?v=4',
	'js/app.js?v=4',
	'js/views-sale.js?v=4',
	'js/views-content.js?v=4',
	'js/views-system.js?v=4',
	'js/views-site.js?v=4',
	'manifest.webmanifest',
	'icons/icon-192.png'
];

self.addEventListener('install', function (event) {
	event.waitUntil(
		caches.open(VERSION).then(function (cache) {
			return cache.addAll(SHELL.map(function (url) {
				return new Request(url, { cache: 'reload' });
			}));
		}).then(function () {
			return self.skipWaiting();
		})
	);
});

self.addEventListener('activate', function (event) {
	event.waitUntil(
		caches.keys().then(function (keys) {
			return Promise.all(keys.map(function (key) {
				if (key !== VERSION) {
					return caches.delete(key);
				}
				return null;
			}));
		}).then(function () {
			return self.clients.claim();
		})
	);
});

self.addEventListener('fetch', function (event) {
	var request = event.request;

	if (request.method !== 'GET') {
		return;
	}

	var url = new URL(request.url);

	// درخواست‌های API هرگز کش نمی‌شوند.
	if (url.pathname.indexOf('/wp-json') !== -1 || url.search.indexOf('rest_route=') !== -1) {
		return;
	}

	// فقط منابع همین اپ.
	if (url.origin !== self.location.origin) {
		return;
	}

	if (request.mode === 'navigate') {
		event.respondWith(
			fetch(request).catch(function () {
				return caches.match('index.html');
			})
		);
		return;
	}

	event.respondWith(
		caches.match(request).then(function (cached) {
			if (cached) {
				return cached;
			}
			return fetch(request).then(function (response) {
				if (response && response.status === 200 && response.type === 'basic') {
					var copy = response.clone();
					caches.open(VERSION).then(function (cache) {
						cache.put(request, copy);
					});
				}
				return response;
			});
		})
	);
});
