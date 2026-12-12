/* سایت‌بان — ذخیره‌سازی محلی: سایت‌ها و قفل اپ */
(function (global) {
	'use strict';

	var KEY = 'sb.store.v2';
	var LEGACY = 'sb.connection.v1';

	var Store = {
		data: null
	};

	function blank() {
		return {
			v: 2,
			activeId: '',
			sites: [],
			lock: { type: 'none', salt: '', hash: '', iter: 0, credId: '', timeout: 60 }
		};
	}

	function read() {
		try {
			return JSON.parse(localStorage.getItem(KEY) || 'null');
		} catch (error) {
			return null;
		}
	}

	function write() {
		try {
			localStorage.setItem(KEY, JSON.stringify(Store.data));
			return true;
		} catch (error) {
			return false;
		}
	}

	/* ---------- مهاجرت از نسخه قبلی ---------- */

	function migrate() {
		try {
			var raw = localStorage.getItem(LEGACY);
			if (!raw) {
				return;
			}

			var old = JSON.parse(raw);

			if (old && old.deviceId && old.secret) {
				var base = (old.origin || location.origin).replace(/\/+$/, '');
				var record = {
					id: base + '|' + old.deviceId,
					base: base,
					router: 'pretty',
					name: old.siteName || base.replace(/^https?:\/\//, ''),
					deviceId: old.deviceId,
					secret: old.secret,
					scope: old.scope || 'read',
					user: old.user || null,
					addedAt: old.pairedAt || Date.now(),
					lastUsed: Date.now()
				};

				Store.data.sites.push(record);
				Store.data.activeId = record.id;
			}

			localStorage.removeItem(LEGACY);
		} catch (error) {
			/* نادیده */
		}
	}

	/* ---------- بارگذاری ---------- */

	Store.load = function () {
		var data = read();

		if (!data || data.v !== 2 || !Array.isArray(data.sites)) {
			Store.data = blank();
			migrate();
			write();
		} else {
			Store.data = data;
		}

		if (!Store.data.lock || typeof Store.data.lock !== 'object') {
			Store.data.lock = blank().lock;
		}

		// اگر سایت فعال حذف شده باشد (بدون فراخوانی Store.site که خودش load می‌کند).
		if (Store.data.activeId) {
			var present = false;

			for (var i = 0; i < Store.data.sites.length; i++) {
				if (Store.data.sites[i].id === Store.data.activeId) {
					present = true;
					break;
				}
			}

			if (!present) {
				Store.data.activeId = Store.data.sites.length ? Store.data.sites[0].id : '';
				write();
			}
		} else if (Store.data.sites.length) {
			Store.data.activeId = Store.data.sites[0].id;
			write();
		}

		return Store.data;
	};

	Store.save = write;

	/* ---------- سایت‌ها ---------- */

	Store.sites = function () {
		if (!Store.data) {
			Store.load();
		}
		return Store.data.sites.slice();
	};

	Store.site = function (id) {
		if (!Store.data) {
			Store.load();
		}
		for (var i = 0; i < Store.data.sites.length; i++) {
			if (Store.data.sites[i].id === id) {
				return Store.data.sites[i];
			}
		}
		return null;
	};

	Store.active = function () {
		if (!Store.data) {
			Store.load();
		}
		return Store.site(Store.data.activeId);
	};

	Store.setActive = function (id) {
		if (!Store.data) {
			Store.load();
		}
		if (Store.site(id)) {
			Store.data.activeId = id;
			Store.touch(id);
		}
		return Store.active();
	};

	Store.touch = function (id) {
		if (!Store.data) {
			Store.load();
		}
		var site = Store.site(id);
		if (site) {
			site.lastUsed = Date.now();
			write();
		}
	};

	Store.addSite = function (record) {
		if (!Store.data) {
			Store.load();
		}

		var existing = Store.site(record.id);

		if (existing) {
			Object.keys(record).forEach(function (key) {
				existing[key] = record[key];
			});
		} else {
			Store.data.sites.push(record);
		}

		Store.data.activeId = record.id;
		write();

		return Store.site(record.id);
	};

	Store.updateSite = function (id, patch) {
		if (!Store.data) {
			Store.load();
		}
		var site = Store.site(id);
		if (!site) {
			return null;
		}
		Object.keys(patch).forEach(function (key) {
			site[key] = patch[key];
		});
		write();
		return site;
	};

	Store.removeSite = function (id) {
		if (!Store.data) {
			Store.load();
		}

		Store.data.sites = Store.data.sites.filter(function (site) {
			return site.id !== id;
		});

		if (Store.data.activeId === id) {
			Store.data.activeId = Store.data.sites.length ? Store.data.sites[0].id : '';
		}

		write();
		return Store.active();
	};

	Store.hasSites = function () {
		return Store.sites().length > 0;
	};

	/* ---------- قفل ---------- */

	/**
	 * تم اپ: auto | light | dark
	 *
	 * @returns {string}
	 */
	Store.theme = function () {
		if (!Store.data) {
			Store.load();
		}

		return (Store.data && Store.data.theme) || 'auto';
	};

	/**
	 * ذخیره تم و اعمال فوری.
	 *
	 * @param {string} value مقدار.
	 */
	Store.setTheme = function (value) {
		if (!Store.data) {
			Store.load();
		}

		Store.data.theme = ['auto', 'light', 'dark'].indexOf(value) > -1 ? value : 'auto';
		write();

		if (global.App && typeof global.App.applyTheme === 'function') {
			global.App.applyTheme(Store.data.theme);
		}
	};

	Store.lock = function () {
		if (!Store.data) {
			Store.load();
		}
		return Store.data.lock;
	};

	Store.setLock = function (lock) {
		if (!Store.data) {
			Store.load();
		}
		Store.data.lock = lock;
		write();
		return Store.data.lock;
	};

	Store.clearLock = function () {
		if (!Store.data) {
			Store.load();
		}
		Store.data.lock = blank().lock;
		write();
	};

	Store.hasLock = function () {
		var lock = Store.lock();
		return lock.type === 'pin' || lock.type === 'pattern' || lock.type === 'bio';
	};

	Store.lockTimeout = function () {
		var lock = Store.lock();
		return typeof lock.timeout === 'number' ? lock.timeout : 60;
	};

	Store.setLockTimeout = function (seconds) {
		var lock = Store.lock();
		lock.timeout = seconds;
		Store.setLock(lock);
	};

	/* ---------- پاک‌سازی کامل ---------- */

	Store.wipe = function () {
		Store.data = blank();
		write();
		try {
			localStorage.removeItem(LEGACY);
		} catch (error) {
			/* نادیده */
		}
	};

	global.Store = Store;
})(window);
