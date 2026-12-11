/* سایت‌بان — ویرایشگر تصویر
 *
 * چرا ابزار جدا؟
 * ویرایشگر نوشته باید بتواند عکس را ببرد، بچرخاند و اندازه‌اش را عوض کند.
 * این کار در خود مرورگر با کشیدن کادر روی عکس انجام می‌شود و فقط نتیجه
 * (مختصات برش و چرخش) به سایت فرستاده می‌شود؛ سایت با کتابخانه تصویر
 * وردپرس فایل تازه می‌سازد و عکس اصلی دست‌نخورده می‌ماند.
 */
(function (global) {
	'use strict';

	var PRESETS = [
		{ slug: 'free', label: 'آزاد', ratio: 0 },
		{ slug: 'square', label: 'مربع', ratio: 1 },
		{ slug: '16:9', label: '۱۶:۹', ratio: 16 / 9 },
		{ slug: '4:3', label: '۴:۳', ratio: 4 / 3 },
		{ slug: '3:2', label: '۳:۲', ratio: 3 / 2 },
		{ slug: '9:16', label: '۹:۱۶', ratio: 9 / 16 }
	];

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	/**
	 * باز کردن ویرایشگر تصویر.
	 *
	 * @param {object}   media    فایل رسانه (id، url، thumb).
	 * @param {Function} callback با تصویر تازه یا null.
	 */
	function open(media, callback) {
		if (!media || !media.id) {
			return;
		}

		var state = {
			x: 0,
			y: 0,
			w: 100,
			h: 100,
			rotate: 0,
			preset: 'free',
			scale: 1
		};

		var natural = { w: media.width || 0, h: media.height || 0 };
		var done = false;

		var shell = UI.sheet({
			title: 'ویرایش تصویر',
			html:
				'<div class="img-editor">' +
				'<div class="img-stage" id="ie-stage">' +
				'<img id="ie-image" src="' + UI.esc(media.thumb || media.url) + '" alt="" draggable="false" />' +
				'<div class="crop-box" id="ie-box">' +
				'<span class="crop-handle" data-corner="nw"></span>' +
				'<span class="crop-handle" data-corner="ne"></span>' +
				'<span class="crop-handle" data-corner="sw"></span>' +
				'<span class="crop-handle" data-corner="se"></span>' +
				'</div>' +
				'</div>' +
				'<div class="chip-row" id="ie-presets">' +
				PRESETS.map(function (item) {
					return '<button type="button" class="chip' + (item.slug === 'free' ? ' active' : '') + '" data-preset="' + item.slug + '">' + item.label + '</button>';
				}).join('') +
				'</div>' +
				'<div class="row" style="gap:8px;margin-top:10px;flex-wrap:wrap">' +
				'<button type="button" class="btn btn-sm" id="ie-rot-left">' + Icons.svg('refresh', 14) + ' چرخش چپ</button>' +
				'<button type="button" class="btn btn-sm" id="ie-rot-right">چرخش راست ' + Icons.svg('refresh', 14) + '</button>' +
				'<button type="button" class="btn btn-sm btn-ghost" id="ie-reset">بازنشانی</button>' +
				'</div>' +
				'<div class="field" style="margin-top:12px"><label>عرض خروجی (اختیاری)</label>' +
				'<input class="input" id="ie-width" inputmode="numeric" dir="ltr" placeholder="مثلاً 800" /></div>' +
				'<p class="tiny muted" id="ie-info">کادر را با کشیدن گوشه‌ها تغییر دهید.</p>' +
				'<div class="row" style="gap:8px;margin-top:12px">' +
				'<button type="button" class="btn btn-primary" id="ie-apply" style="flex:1">ذخیره نسخه تازه</button>' +
				'<button type="button" class="btn btn-ghost" id="ie-cancel">انصراف</button>' +
				'</div>' +
				'</div>',
			onMount: function (root, close) {
				var stage = root.querySelector('#ie-stage');
				var image = root.querySelector('#ie-image');
				var box = root.querySelector('#ie-box');
				var info = root.querySelector('#ie-info');
				var apply = root.querySelector('#ie-apply');

				var dragging = null;

				function finish(result) {
					if (done) {
						return;
					}
					done = true;
					close();
					callback(result || null);
				}

				function stageRect() {
					return stage.getBoundingClientRect();
				}

				function paint() {
					box.style.left = state.x + '%';
					box.style.top = state.y + '%';
					box.style.width = state.w + '%';
					box.style.height = state.h + '%';

					if (natural.w && natural.h) {
						var cw = Math.round(natural.w * state.w / 100);
						var ch = Math.round(natural.h * state.h / 100);
						info.textContent = 'ناحیه برش: ' + cw + ' × ' + ch + ' پیکسل';
					}
				}

				function setRatio(ratio) {
					if (!ratio) {
						paint();
						return;
					}

					var rect = stageRect();
					var imgRatio = natural.w && natural.h ? natural.w / natural.h : 1;
					var boxW = state.w / 100 * rect.width;
					var boxH = state.h / 100 * rect.height;
					var target = ratio / imgRatio;

					if (boxW / boxH > target) {
						boxW = boxH * target;
					} else {
						boxH = boxW / target;
					}

					state.w = clamp(boxW / rect.width * 100, 5, 100);
					state.h = clamp(boxH / rect.height * 100, 5, 100);
					state.x = clamp(state.x, 0, 100 - state.w);
					state.y = clamp(state.y, 0, 100 - state.h);
					paint();
				}

				image.addEventListener('load', function () {
					natural.w = image.naturalWidth || natural.w;
					natural.h = image.naturalHeight || natural.h;
					paint();
				});

				paint();

				/* --- کشیدن کادر --- */
				function pointerPercent(event) {
					var rect = stageRect();

					return {
						x: clamp((event.clientX - rect.left) / rect.width * 100, 0, 100),
						y: clamp((event.clientY - rect.top) / rect.height * 100, 0, 100)
					};
				}

				function onMove(event) {
					if (!dragging) {
						return;
					}

					var point = pointerPercent(event);

					if (dragging.mode === 'move') {
						state.x = clamp(point.x - dragging.offsetX, 0, 100 - state.w);
						state.y = clamp(point.y - dragging.offsetY, 0, 100 - state.h);
					} else {
						var corner = dragging.corner;
						var left = dragging.startX;
						var top = dragging.startY;
						var right = dragging.startX + dragging.startW;
						var bottom = dragging.startY + dragging.startH;

						if (corner.indexOf('w') > -1) {
							left = clamp(point.x, 0, right - 5);
						}
						if (corner.indexOf('e') > -1) {
							right = clamp(point.x, left + 5, 100);
						}
						if (corner.indexOf('n') > -1) {
							top = clamp(point.y, 0, bottom - 5);
						}
						if (corner.indexOf('s') > -1) {
							bottom = clamp(point.y, top + 5, 100);
						}

						state.x = left;
						state.y = top;
						state.w = right - left;
						state.h = bottom - top;

						var preset = PRESETS.filter(function (item) { return item.slug === state.preset; })[0];

						if (preset && preset.ratio) {
							var rect = stageRect();
							var imgRatio = natural.w && natural.h ? natural.w / natural.h : 1;
							var target = preset.ratio / imgRatio;
							var boxW = state.w / 100 * rect.width;
							var boxH = state.h / 100 * rect.height;

							if (boxW / boxH > target) {
								state.w = clamp(boxH * target / rect.width * 100, 5, 100);
							} else {
								state.h = clamp(boxW / target / rect.height * 100, 5, 100);
							}
						}
					}

					paint();
					event.preventDefault();
				}

				function onUp() {
					dragging = null;
					document.removeEventListener('pointermove', onMove);
					document.removeEventListener('pointerup', onUp);
				}

				box.addEventListener('pointerdown', function (event) {
					if (event.target.closest('.crop-handle')) {
						return;
					}

					var point = pointerPercent(event);

					dragging = {
						mode: 'move',
						offsetX: point.x - state.x,
						offsetY: point.y - state.y
					};

					document.addEventListener('pointermove', onMove);
					document.addEventListener('pointerup', onUp);
					event.preventDefault();
				});

				box.querySelectorAll('.crop-handle').forEach(function (handle) {
					handle.addEventListener('pointerdown', function (event) {
						dragging = {
							mode: 'resize',
							corner: handle.getAttribute('data-corner'),
							startX: state.x,
							startY: state.y,
							startW: state.w,
							startH: state.h
						};

						document.addEventListener('pointermove', onMove);
						document.addEventListener('pointerup', onUp);
						event.preventDefault();
						event.stopPropagation();
					});
				});

				/* --- پیش‌تنظیم‌ها --- */
				root.querySelectorAll('[data-preset]').forEach(function (button) {
					button.addEventListener('click', function () {
						state.preset = button.getAttribute('data-preset');

						root.querySelectorAll('[data-preset]').forEach(function (row) {
							row.classList.toggle('active', row === button);
						});

						var preset = PRESETS.filter(function (item) {
							return item.slug === state.preset;
						})[0];

						setRatio(preset ? preset.ratio : 0);
					});
				});

				/* --- چرخش --- */
				root.querySelector('#ie-rot-left').addEventListener('click', function () {
					state.rotate = (state.rotate + 270) % 360;
					image.style.transform = 'rotate(' + state.rotate + 'deg)';
					info.textContent = 'چرخش: ' + state.rotate + ' درجه';
				});

				root.querySelector('#ie-rot-right').addEventListener('click', function () {
					state.rotate = (state.rotate + 90) % 360;
					image.style.transform = 'rotate(' + state.rotate + 'deg)';
					info.textContent = 'چرخش: ' + state.rotate + ' درجه';
				});

				root.querySelector('#ie-reset').addEventListener('click', function () {
					state = { x: 0, y: 0, w: 100, h: 100, rotate: 0, preset: 'free', scale: 1 };
					image.style.transform = '';
					root.querySelectorAll('[data-preset]').forEach(function (row) {
						row.classList.toggle('active', row.getAttribute('data-preset') === 'free');
					});
					paint();
				});

				root.querySelector('#ie-cancel').addEventListener('click', function () {
					finish(null);
				});

				/* --- ذخیره --- */
				apply.addEventListener('click', async function () {
					var crop = null;
					var fullCrop = state.w >= 99.5 && state.h >= 99.5 && state.x <= 0.5 && state.y <= 0.5;

					if (!fullCrop && natural.w && natural.h) {
						crop = {
							x: Math.round(natural.w * state.x / 100),
							y: Math.round(natural.h * state.y / 100),
							width: Math.max(1, Math.round(natural.w * state.w / 100)),
							height: Math.max(1, Math.round(natural.h * state.h / 100))
						};
					}

					var width = Number(root.querySelector('#ie-width').value) || 0;

					if (!crop && !state.rotate && !width) {
						UI.toast('تغییری انتخاب نکرده‌اید', 'err');
						return;
					}

					apply.disabled = true;
					apply.innerHTML = '<span class="spin"></span> در حال ذخیره…';

					try {
						var result = await API.post('/media/' + media.id + '/edit', {
							crop: crop,
							rotate: state.rotate,
							width: width
						});

						UI.toast('نسخه تازه ساخته شد', 'ok');
						finish(result);
					} catch (error) {
						UI.toast(error.message, 'err');
						apply.disabled = false;
						apply.textContent = 'ذخیره نسخه تازه';
					}
				});
			},
			onClose: function () {
				if (!done) {
					done = true;
					callback(null);
				}
			}
		});

		return shell;
	}

	global.ImageEditor = { open: open };
})(window);
