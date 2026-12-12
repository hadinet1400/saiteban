/* سایت‌بان — مجموعه آیکون برداری
 *
 * چرا SVG و نه ایموجی؟
 * ایموجی روی هر گوشی شکل و اندازهٔ متفاوتی دارد و در حالت تیره رنگ عوض می‌کند.
 * این آیکون‌ها با currentColor رنگ می‌گیرند، در همه اندازه‌ها تیز می‌مانند و
 * با تم روشن/تیره هماهنگ‌اند.
 */
(function (global) {
	'use strict';

	var paths = {
		home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h4v-6h3v6h4a1 1 0 0 0 1-1V9.5"/>',
		cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h2.2l2.4 11.2h11.3l2.1-8H6"/>',
		pen: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 6.5l4 4"/>',
		pulse: '<path d="M2.5 12h4l2.5-6 4 12 2.5-6h6"/>',
		menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h10"/>',
		bell: '<path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5h-15S6 13 6 9z"/><path d="M10 18.5a2 2 0 0 0 4 0"/>',
		refresh: '<path d="M20 11a8 8 0 1 0-2.3 6"/><path d="M20 4.5V11h-6.5"/>',
		back: '<path d="M14.5 5 8 12l6.5 7"/>',
		lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
		shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
		plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
		search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
		image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5"/>',
		comment: '<path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-5.5A8 8 0 0 1 11 4h2a8 8 0 0 1 8 8z"/>',
		users: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16.5 5.5a3.5 3.5 0 0 1 0 7"/><path d="M17.5 14.5A6 6 0 0 1 22 20"/>',
		puzzle: '<path d="M10 3.5h4v3a2 2 0 1 0 4 0v-3h3v4h-3a2 2 0 1 0 0 4h3v4h-4v-3a2 2 0 1 0-4 0v3H9v-4H6a2 2 0 1 0 0-4h3v-4z"/>',
		globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.4 3.8 5.4 3.8 8.5S14.5 18.1 12 20.5c-2.5-2.4-3.8-5.4-3.8-8.5S9.5 5.9 12 3.5z"/>',
		gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 7l2.6 1.5M17.2 15.5l2.6 1.5M4.2 17l2.6-1.5M17.2 8.5l2.6-1.5"/>',
		chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
		box: '<path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3z"/><path d="M3.5 7.5 12 12l8.5-4.5"/><path d="M12 12v9"/>',
		file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
		tag: '<path d="M3.5 11.5 11 4h8v8l-7.5 7.5z"/><circle cx="15.5" cy="8.5" r="1.4"/>',
		calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17"/><path d="M8 3v4M16 3v4"/>',
		clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
		trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/>',
		check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
		eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
		send: '<path d="M21 3 3 10.5l7 2.5 2.5 7L21 3z"/><path d="m10 13 4-4"/>',
		sparkle: '<path d="M12 3.5 13.8 9l5.7 1.8-5.7 1.8L12 18.5l-1.8-5.9L4.5 10.8 10.2 9z"/>',
		cloud: '<path d="M7 18.5h10a4 4 0 0 0 .5-8A5.5 5.5 0 0 0 7 9.5 4.5 4.5 0 0 0 7 18.5z"/>',
		download: '<path d="M12 4v10"/><path d="m8 10.5 4 4 4-4"/><path d="M5 19h14"/>',
		headline: '<path d="M5 5.5h14"/><path d="M5 10h9"/><path d="M5 14.5h14"/><path d="M5 19h7"/>',
		list: '<path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4" cy="6.5" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="17.5" r="1"/>',
		grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
		bolt: '<path d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>',
		quotes: '<path d="M9 6.5c-3 1-4.5 3-4.5 6.5V17h5v-5H6.5c0-2 .8-3.2 2.5-3.8z"/><path d="M19 6.5c-3 1-4.5 3-4.5 6.5V17h5v-5h-3c0-2 .8-3.2 2.5-3.8z"/>',
		link: '<path d="M10 13.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1.5 1.5"/><path d="M14 10.5a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1.5-1.5"/>',
		video: '<rect x="2.5" y="5.5" width="13" height="13" rx="2.5"/><path d="m15.5 10 5-3v10l-5-3z"/>',
		music: '<circle cx="7" cy="17.5" r="2.5"/><circle cx="18" cy="15" r="2.5"/><path d="M9.5 17.5V7l11-2v10"/>',
		pin: '<path d="M12 21s7-6.5 7-11.5a7 7 0 1 0-14 0C5 14.5 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.6"/>',
		star: '<path d="m12 3.5 2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.9l6-.8z"/>',
		fingerprint: '<path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5"/><path d="M3.5 12A8.5 8.5 0 0 1 12 3.5"/><path d="M6.2 12a5.8 5.8 0 0 1 11.6 0c0 3.2-.4 5.4-1.2 7.4"/><path d="M9 12a3 3 0 0 1 6 0c0 3.6-.6 6.2-1.9 8.7"/><path d="M12 12c0 3-.3 5.4-1.4 8"/><path d="M5.4 16.6c.5-1.5.7-3 .7-4.6"/>',
		keypad: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'
	};

	var ICONS = {
		/**
		 * ساخت آیکون.
		 * @param {string} name نام.
		 * @param {number} size اندازه به پیکسل.
		 * @returns {string} HTML.
		 */
		svg: function (name, size) {
			var body = paths[name] || paths.sparkle;
			var dimension = size || 20;

			return '<svg class="ico-svg" viewBox="0 0 24 24" width="' + dimension + '" height="' + dimension +
				'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
				body + '</svg>';
		},

		has: function (name) {
			return Object.prototype.hasOwnProperty.call(paths, name);
		},

		names: function () {
			return Object.keys(paths);
		}
	};

	global.Icons = ICONS;

	if (global.UI) {
		global.UI.icon = function (name, size) {
			return ICONS.svg(name, size);
		};
	}
})(window);
