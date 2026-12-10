/* سایت‌بان — اسکریپت پیشخوان */
(function () {
	'use strict';

	function ready(fn) {
		if (document.readyState !== 'loading') {
			fn();
		} else {
			document.addEventListener('DOMContentLoaded', fn);
		}
	}

	ready(function () {
		/* QR */
		if (window.SBQR) {
			document.querySelectorAll('[data-qr]').forEach(function (qrEl) {
				if (qrEl.getAttribute('data-qr')) {
					window.SBQR.render(qrEl, qrEl.getAttribute('data-qr'), { dark: '#0f172a', quiet: 4 });
				}
			});
		}

		/* کپی */
		document.querySelectorAll('[data-copy]').forEach(function (button) {
			button.addEventListener('click', function () {
				var target = document.querySelector(button.getAttribute('data-copy'));
				if (!target) {
					return;
				}
				target.select();
				target.setSelectionRange(0, 99999);

				var done = function () {
					var old = button.textContent;
					button.textContent = 'کپی شد';
					setTimeout(function () {
						button.textContent = old;
					}, 1600);
				};

				if (navigator.clipboard && navigator.clipboard.writeText) {
					navigator.clipboard.writeText(target.value).then(done, function () {
						document.execCommand('copy');
						done();
					});
				} else {
					document.execCommand('copy');
					done();
				}
			});
		});

		/* شمارش معکوس کد */
		var counter = document.getElementById('sb-countdown');
		if (counter) {
			var remaining = parseInt(counter.getAttribute('data-until'), 10) || 0;

			var tick = function () {
				if (remaining <= 0) {
					counter.textContent = 'منقضی شد — کد جدید بسازید';
					return;
				}
				var m = Math.floor(remaining / 60);
				var s = remaining % 60;
				counter.textContent = m + ' دقیقه و ' + (s < 10 ? '0' + s : s) + ' ثانیه';
				remaining--;
				setTimeout(tick, 1000);
			};

			tick();
		}
	});
})();
