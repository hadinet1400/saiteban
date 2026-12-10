/* سایت‌بان — ویرایشگر نوشته و برگه
 *
 * طراحی برای سه نوع سایت:
 *   - سایت خبری: تیتر، لید (خلاصه)، دسته، برچسب، زمان انتشار
 *   - سایت فیلم/سریال: سال، ژانر، امتیاز، لینک تماشا، تصویر پوستر
 *   - سایت معمولی: نوشته و برگه ساده
 *
 * همه فیلدها اختیاری‌اند و فقط وقتی پر شوند در متای نوشته ذخیره می‌شوند،
 * تا سایت‌های ساده شلوغ نشوند.
 */
(function (global) {
	'use strict';

	/* ---------- وضعیت ---------- */

	var draftTimer = null;
	var pendingDraft = null;

	var STATUS = [
		{ slug: 'draft', label: 'پیش‌نویس', icon: 'file' },
		{ slug: 'publish', label: 'انتشار', icon: 'check' },
		{ slug: 'future', label: 'زمان‌بندی', icon: 'clock' },
		{ slug: 'pending', label: 'در انتظار بازبینی', icon: 'eye' },
		{ slug: 'private', label: 'خصوصی', icon: 'lock' }
	];

	var FORMATS = [
		{ slug: 'paragraph', label: 'پاراگراف', icon: 'headline', html: '' },
		{ slug: 'h2', label: 'تیتر ۲', icon: 'headline', html: '<h2></h2>' },
		{ slug: 'h3', label: 'تیتر ۳', icon: 'headline', html: '<h3></h3>' },
		{ slug: 'quote', label: 'نقل قول', icon: 'quotes', html: '<blockquote></blockquote>' },
		{ slug: 'list', label: 'فهرست', icon: 'list', html: '<ul>\n<li></li>\n</ul>' },
		{ slug: 'image', label: 'تصویر', icon: 'image', html: '<figure><img src="" alt="" /><figcaption></figcaption></figure>' },
		{ slug: 'video', label: 'ویدیو', icon: 'video', html: '<figure class="wp-block-embed"><div class="sb-embed"></div><figcaption></figcaption></figure>' }
	];

	/* ---------- کمکی ---------- */

	function esc(value) {
		return UI.esc(value);
	}

	/**
	 * تبدیل متن ساده به HTML قابل قبول برای وردپرس.
	 * فقط پاراگراف‌بندی و تیتر ساده؛ بقیه دست‌نخورده می‌ماند.
	 *
	 * @param {string} text متن.
	 * @returns {string}
	 */
	function textToHtml(text) {
		var value = String(text || '').trim();

		if (!value) {
			return '';
		}

		// اگر از قبل تگ HTML دارد، همان را نگه می‌داریم.
		if (/<(p|h[1-6]|ul|ol|blockquote|figure|div|img|iframe)\b/i.test(value)) {
			return value;
		}

		return value
			.split(/\n{2,}/)
			.map(function (block) {
				var lines = block.split('\n').filter(function (line) {
					return line.trim() !== '';
				});

				if (!lines.length) {
					return '';
				}

				return '<p>' + lines.map(esc).join('<br />') + '</p>';
			})
			.filter(Boolean)
			.join('\n\n');
	}

	/**
	 * پیش‌نمایش خوانا از HTML.
	 *
	 * @param {string} html متن.
	 * @param {number} limit طول.
	 * @returns {string}
	 */
	function plain(html, limit) {
		var text = String(html || '')
			.replace(/<figure[\s\S]*?<\/figure>/gi, ' ')
			.replace(/<[^>]+>/g, ' ')
			.replace(/&nbsp;/g, ' ')
			.replace(/&amp;/g, '&')
			.replace(/\s+/g, ' ')
			.trim();

		if (limit && text.length > limit) {
			return text.slice(0, limit) + '…';
		}

		return text;
	}

	function wordCount(text) {
		var clean = plain(text, 0);
		return clean ? clean.split(/\s+/).length : 0;
	}

	function readingMinutes(text) {
		return Math.max(1, Math.round(wordCount(text) / 200));
	}

	/* ---------- فیلدهای هر نوع سایت ---------- */

	/**
	 * تعریف فیلدهای ممکن. کلید هر فیلد با نام متا در سرور یکی است.
	 */
	var FIELD_DEFS = {
		excerpt:  { label: 'لید / خلاصه', type: 'textarea', key: 'post-excerpt', placeholder: 'یک یا دو جمله که در فهرست و شبکه‌های اجتماعی دیده می‌شود', wide: true },
		year:     { label: 'سال ساخت / رویداد', type: 'text', key: 'meta-year', meta: 'sb_year', placeholder: '۱۴۰۳' },
		genre:    { label: 'ژانر / موضوع', type: 'text', key: 'meta-genre', meta: 'sb_genre', placeholder: 'اکشن، درام، خبری…' },
		rating:   { label: 'امتیاز (۰ تا ۱۰)', type: 'text', key: 'meta-rating', meta: 'sb_rating', placeholder: '۸.۵' },
		duration: { label: 'مدت زمان', type: 'text', key: 'meta-duration', meta: 'sb_duration', placeholder: '۱ ساعت و ۴۵ دقیقه' },
		quality:  { label: 'کیفیت', type: 'text', key: 'meta-quality', meta: 'sb_quality', placeholder: '1080p / BluRay' },
		source:   { label: 'لینک تماشا / منبع', type: 'text', key: 'meta-source', meta: 'sb_source', placeholder: 'https://', ltr: true },
		subtitle: { label: 'زیرنویس / نسخه', type: 'text', key: 'meta-subtitle', meta: 'sb_subtitle', placeholder: 'دوبله فارسی' },
		lead:     { label: 'لید خبر', type: 'textarea', key: 'meta-lead', meta: 'sb_lead', placeholder: 'خلاصه خبر در دو خط', wide: true },
		location: { label: 'مکان رویداد', type: 'text', key: 'meta-location', meta: 'sb_location', placeholder: 'تهران' },
		breaking: { label: 'خبر فوری', type: 'toggle', key: 'meta-breaking', meta: 'sb_breaking' },
		brand:    { label: 'برند', type: 'text', key: 'meta-brand', meta: 'sb_brand', placeholder: 'نام برند' }
	};

	/**
	 * مشخصات سایت؛ از پاسخ افزونه گرفته می‌شود.
	 * اگر نبود، حالت معمولی تا هیچ صفحه‌ای خالی نماند.
	 *
	 * @returns {object}
	 */
	function currentProfile() {
		var session = (global.App && global.App.session) || {};
		var profile = session.profile || (global.App && global.App.dashboard && global.App.dashboard.profile) || {};

		if (!profile || !profile.kind) {
			return { kind: 'blog', label: 'جزئیات بیشتر', fields: ['excerpt'] };
		}

		if (!Array.isArray(profile.fields) || !profile.fields.length) {
			profile.fields = ['excerpt'];
		}

		return profile;
	}

	/**
	 * ساخت HTML فیلدهای تخصصی بر اساس نوع سایت.
	 *
	 * @param {object} profile مشخصات سایت.
	 * @param {object} meta    متای ذخیره‌شده.
	 * @returns {string}
	 */
	function buildExtraFields(profile, meta) {
		var fields = (profile.fields || []).filter(function (name) {
			return FIELD_DEFS[name];
		});

		var wide = [];
		var narrow = [];

		fields.forEach(function (name) {
			var def = FIELD_DEFS[name];
			var value = def.key === 'excerpt' ? (meta.__excerpt || '') : (meta[def.meta] || '');

			if (def.key === 'excerpt') {
				value   = meta.__excerpt || '';
			}

			var input;

			if (def.type === 'textarea') {
				input = '<textarea class="textarea" id="' + def.key + '" style="min-height:90px" placeholder="' +
					esc(def.placeholder || '') + '">' + esc(value) + '</textarea>';
			} else if (def.type === 'toggle') {
				input = '<label class="switch-row"><input type="checkbox" id="' + def.key + '"' +
					(value === '1' || value === true ? ' checked' : '') + ' /><span>' + esc(def.label) + '</span></label>';
			} else {
				input = '<input class="input" id="' + def.key + '"' + (def.ltr ? ' dir="ltr"' : '') +
					' placeholder="' + esc(def.placeholder || '') + '" value="' + esc(value) + '" />';
			}

			var html = def.type === 'toggle' ? input : '<div class="field"><label>' + esc(def.label) + '</label>' + input + '</div>';

			if (def.wide || def.type === 'textarea') {
				wide.push(html);
			} else {
				narrow.push(html);
			}
		});

		var out = wide.join('');

		// فیلدهای کوتاه دوتایی کنار هم می‌نشینند.
		for (var i = 0; i < narrow.length; i += 2) {
			out += '<div class="grid-2">' + narrow[i] + (narrow[i + 1] || '') + '</div>';
		}

		return out || '<p class="tiny muted">برای این نوع سایت فیلد اضافه‌ای تعریف نشده است.</p>';
	}

	/* ---------- ویرایشگر ---------- */

	async function renderEditor(id) {
		var isNew = !id;
		var post;

		if (isNew) {
			post = {
				id: 0,
				title: '',
				content: '',
				status: 'draft',
				type: contentState().type,
				categories: [],
				tags: [],
				featured: '',
				featured_id: 0,
				excerpt_raw: '',
				meta: {}
			};
		} else {
			post = await API.get('/posts/' + id);
			post.meta = post.meta || {};
		}

		var isPage = post.type === 'page';

		var categories = [];
		var tags = [];

		if (!isPage) {
			try {
				var terms = await API.get('/terms', { taxonomy: 'category' });
				categories = terms.items || [];
			} catch (error) {
				categories = [];
			}

			try {
				var tagTerms = await API.get('/terms', { taxonomy: 'post_tag' });
				tags = tagTerms.items || [];
			} catch (error) {
				tags = [];
			}
		}

		var meta = post.meta || {};
		meta.__excerpt = post.excerpt_raw || '';

		// فیلدها از ساختار خود سایت می‌آید: فیلم ژانر دارد، خبر مکان و خبر فوری.
		var profile = currentProfile();
		if (isPage) {
			profile = { kind: 'page', label: 'جزئیات بیشتر', fields: ['excerpt'] };
		}

		var extraOpen = (profile.kind !== 'blog' && profile.kind !== 'page') || Object.keys(meta).length > 1;

		var selectedCats = (post.categories || []).map(function (item) {
			return item.id;
		});

		var html =
			/* --- سرصفحه: عنوان --- */
			'<div class="editor">' +

			'<div class="editor-head">' +
			'<textarea class="editor-title" id="post-title" rows="1" placeholder="' +
			(isPage ? 'عنوان برگه' : 'عنوان نوشته') + '">' + esc(post.title) + '</textarea>' +
			'<div class="editor-meta-line">' +
			'<span id="editor-stats">' + UI.num(wordCount(post.content)) + ' کلمه • ' + UI.num(readingMinutes(post.content)) + ' دقیقه خواندن</span>' +
			'<span class="dot-sep"></span>' +
			'<span id="draft-state" class="muted">' + (isNew ? 'پیش‌نویس خودکار روشن' : 'ذخیره‌شده') + '</span>' +
			'</div>' +
			'</div>' +

			/* --- نوار ابزار --- */
			'<div class="editor-toolbar" id="editor-toolbar">' +
			'<button type="button" class="tool" data-insert="bold" title="درشت"><b>B</b></button>' +
			'<button type="button" class="tool" data-insert="italic" title="کج"><i>I</i></button>' +
			'<button type="button" class="tool" data-insert="link" title="لینک">' + Icons.svg('link', 18) + '</button>' +
			'<span class="tool-sep"></span>' +
			'<button type="button" class="tool" data-insert="h2" title="تیتر">H2</button>' +
			'<button type="button" class="tool" data-insert="h3" title="زیرتیتر">H3</button>' +
			'<button type="button" class="tool" data-insert="quote" title="نقل قول">' + Icons.svg('quotes', 18) + '</button>' +
			'<button type="button" class="tool" data-insert="list" title="فهرست">' + Icons.svg('list', 18) + '</button>' +
			'<button type="button" class="tool" data-insert="image" title="تصویر">' + Icons.svg('image', 18) + '</button>' +
			'<span class="tool-sep"></span>' +
			'<button type="button" class="tool" data-insert="more" title="بیشتر">' + Icons.svg('sparkle', 18) + '</button>' +
			'</div>' +

			/* --- بدنه --- */
			'<div class="field">' +
			'<textarea class="textarea editor-body" id="post-content" placeholder="متن را اینجا بنویسید…\n\nبرای پاراگراف جدید یک خط خالی بگذارید. HTML هم پذیرفته می‌شود.">' + esc(post.content || '') + '</textarea>' +
			'<div class="editor-hint">' +
			'<button type="button" class="link-btn" id="toggle-preview">پیش‌نمایش</button>' +
			'<span class="tiny muted" id="editor-mode">حالت متن</span>' +
			'</div>' +
			'</div>' +

			'<div class="editor-preview hidden" id="editor-preview"></div>' +

			/* --- کارت‌های تنظیمات --- */
			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('calendar', 18) + ' انتشار</div>' +
			'<div class="field"><label>وضعیت</label>' +
			'<div class="chip-row" id="status-row">' +
			STATUS.map(function (option) {
				return '<button type="button" class="chip ' + (post.status === option.slug ? 'active' : '') + '" data-status="' + option.slug + '">' +
					Icons.svg(option.icon, 16) + '<span>' + option.label + '</span></button>';
			}).join('') +
			'</div></div>' +
			'<div class="field hidden" id="schedule-wrap"><label>زمان انتشار</label><input type="datetime-local" class="input" id="post-date" /></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('image', 18) + ' تصویر شاخص</div>' +
			'<div class="featured-row">' +
			'<div class="featured-preview" id="featured-box">' +
			(post.featured
				? '<img id="featured-preview" src="' + esc(post.featured) + '" alt="" />'
				: '<span class="featured-empty">' + Icons.svg('image', 26) + '</span>') +
			'</div>' +
			'<div class="featured-actions">' +
			'<button type="button" class="btn btn-sm" id="pick-featured">' + Icons.svg('grid', 16) + ' از رسانه</button>' +
			'<button type="button" class="btn btn-sm" id="upload-featured">' + Icons.svg('image', 16) + ' آپلود</button>' +
			'<button type="button" class="btn btn-sm btn-ghost hidden" id="clear-featured">' + Icons.svg('trash', 16) + ' حذف</button>' +
			'</div>' +
			'</div>' +
			'<input type="file" id="featured-file" accept="image/*" class="hidden" />' +
			'</div>' +

			(!isPage && categories.length
				? '<div class="card"><div class="card-title">' + Icons.svg('tag', 18) + ' دسته‌بندی</div>' +
				'<div class="chip-row" id="cats">' +
				categories.map(function (cat) {
					return '<button type="button" class="chip ' + (selectedCats.indexOf(cat.id) > -1 ? 'active' : '') + '" data-cat="' + cat.id + '">' +
						esc(cat.name) + '</button>';
				}).join('') +
				'</div></div>'
				: '') +

			(!isPage
				? '<div class="card"><div class="card-title">' + Icons.svg('tag', 18) + ' برچسب‌ها</div>' +
				'<div class="tag-input">' +
				'<input class="input" id="tag-input" placeholder="برچسب بنویسید و Enter بزنید" list="tag-list" />' +
				'<datalist id="tag-list">' + tags.map(function (tag) {
					return '<option value="' + esc(tag.name) + '"></option>';
				}).join('') + '</datalist>' +
				'</div>' +
				'<div class="chip-row" id="tag-chips" style="margin-top:8px"></div>' +
				'</div>'
				: '') +

			/* --- فیلدهای تخصصی: از خود سایت خوانده می‌شود --- */
			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('sparkle', 18) + ' ' + esc(profile.label || 'جزئیات بیشتر') +
			'<span class="link" id="toggle-extra">' + (extraOpen ? 'بستن' : 'نمایش') + '</span></div>' +
			'<div class="profile-note tiny muted">فیلدها بر اساس ساختار همین سایت نمایش داده می‌شوند' +
			(profile.kind && profile.kind !== 'blog' ? ' (' + esc(profile.label) + ')' : '') + '.</div>' +
			'<div id="extra-fields" class="' + (extraOpen ? '' : 'hidden') + '">' +
			buildExtraFields(profile, meta, post) +
			'</div>' +
			'</div>' +

			/* --- عملیات --- */
			'<div class="editor-actions">' +
			'<button class="btn btn-primary btn-block" id="save-post">' +
			Icons.svg('check', 18) + '<span>' + (isNew ? 'ساخت ' + (isPage ? 'برگه' : 'نوشته') : 'ذخیره تغییرات') + '</span></button>' +
			'<div class="row" style="gap:8px">' +
			(isNew ? '' : '<button class="btn" id="view-post" style="flex:1">' + Icons.svg('eye', 16) + ' مشاهده</button>') +
			(isNew ? '' : '<button class="btn" id="duplicate-post" style="flex:1">' + Icons.svg('file', 16) + ' کپی</button>') +
			(isNew ? '' : '<button class="btn btn-ghost" id="delete-post">' + Icons.svg('trash', 16) + '</button>') +
			'</div>' +
			'</div>' +

			'</div>';

		return {
			html: html,
			title: isNew ? (isPage ? 'برگه جدید' : 'نوشته جدید') : (post.title || 'ویرایش'),
			back: true,
			mount: function (root) {
				var titleInput = root.querySelector('#post-title');
				var bodyInput = root.querySelector('#post-content');
				var stats = root.querySelector('#editor-stats');
				var draftState = root.querySelector('#draft-state');
				var preview = root.querySelector('#editor-preview');
				var previewBtn = root.querySelector('#toggle-preview');
				var modeLabel = root.querySelector('#editor-mode');
				var statusRow = root.querySelector('#status-row');
				var scheduleWrap = root.querySelector('#schedule-wrap');

				var chosenCats = selectedCats.slice();
				var chosenTags = (post.tags || []).slice();
				var featuredId = Number(post.featured_id || 0);
				var status = post.status || 'draft';
				var previewing = false;

				/* --- عنوان: رشد خودکار --- */
				function autoGrow() {
					titleInput.style.height = 'auto';
					titleInput.style.height = Math.max(44, titleInput.scrollHeight) + 'px';
				}

				autoGrow();
				titleInput.addEventListener('input', autoGrow);

				/* --- آمار --- */
				function updateStats() {
					var words = wordCount(bodyInput.value);
					stats.textContent = UI.num(words) + ' کلمه • ' + UI.num(readingMinutes(bodyInput.value)) + ' دقیقه خواندن';

					if (previewing) {
						preview.innerHTML = renderPreview(bodyInput.value);
					}
				}

				bodyInput.addEventListener('input', function () {
					updateStats();
					scheduleDraft();
				});

				titleInput.addEventListener('input', scheduleDraft);

				/* --- پیش‌نویس خودکار --- */
				function scheduleDraft() {
					if (isNew && !titleInput.value.trim() && !bodyInput.value.trim()) {
						return;
					}

					clearTimeout(draftTimer);
					draftState.textContent = 'در حال نوشتن…';
					draftState.className = 'muted';

					draftTimer = setTimeout(saveDraft, 2500);
				}

				async function saveDraft() {
					var payload = collect();

					if (!payload.title.trim() && !payload.content.trim()) {
						return;
					}

					// پیش‌نویس خودکار هرگز نوشته منتشرشده را به پیش‌نویس برنمی‌گرداند.
					if (!isNew && status === 'publish') {
						draftState.textContent = 'ذخیره‌شده';
						return;
					}

					try {
						var saved = isNew
							? await API.post('/posts', Object.assign({}, payload, { status: 'draft' }))
							: await API.put('/posts/' + id, Object.assign({}, payload, { status: 'draft' }));

						pendingDraft = saved;
						draftState.textContent = 'پیش‌نویس ذخیره شد';
						draftState.className = 'muted ok-text';
					} catch (error) {
						draftState.textContent = 'پیش‌نویس ذخیره نشد';
						draftState.className = 'muted err-text';
					}
				}

				/* --- نوار ابزار --- */
				root.querySelectorAll('[data-insert]').forEach(function (button) {
					button.addEventListener('click', function () {
						insert(button.getAttribute('data-insert'));
					});
				});

				function insert(kind) {
					var start = bodyInput.selectionStart;
					var end = bodyInput.selectionEnd;
					var value = bodyInput.value;
					var selected = value.slice(start, end);

					var wrap = {
						bold: ['<strong>', '</strong>'],
						italic: ['<em>', '</em>'],
						h2: ['\n<h2>', '</h2>\n'],
						h3: ['\n<h3>', '</h3>\n'],
						quote: ['\n<blockquote>', '</blockquote>\n'],
						list: ['\n<ul>\n<li>', '</li>\n</ul>\n'],
						link: ['<a href="https://">', '</a>'],
						image: ['\n<figure><img src="', '" alt="" /><figcaption></figcaption></figure>\n']
					};

					if (kind === 'more') {
						UI.sheet({
							title: 'درج محتوا',
							html: '<div class="chip-row">' + FORMATS.map(function (item) {
								return '<button type="button" class="chip" data-format="' + item.slug + '">' + Icons.svg(item.icon, 16) + '<span>' + item.label + '</span></button>';
							}).join('') + '</div>',
							onMount: function (sheet, close) {
								sheet.querySelectorAll('[data-format]').forEach(function (item) {
									item.addEventListener('click', function () {
										close();
										var slug = item.getAttribute('data-format');
										var format = FORMATS.filter(function (row) {
											return row.slug === slug;
										})[0];

										if (format) {
											bodyInput.setRangeText('\n' + format.html + '\n', start, end, 'end');
											bodyInput.focus();
											updateStats();
											scheduleDraft();
										}
									});
								});
							}
						});
						return;
					}

					var pair = wrap[kind];

					if (!pair) {
						return;
					}

					bodyInput.setRangeText(pair[0] + selected + pair[1], start, end, 'end');
					bodyInput.focus();
					updateStats();
					scheduleDraft();
				}

				/* --- پیش‌نمایش --- */
				previewBtn.addEventListener('click', function () {
					previewing = !previewing;

					preview.classList.toggle('hidden', !previewing);
					bodyInput.parentNode.classList.toggle('hidden', previewing);
					previewBtn.textContent = previewing ? 'بازگشت به متن' : 'پیش‌نمایش';
					modeLabel.textContent = previewing ? 'حالت نمایش' : 'حالت متن';

					if (previewing) {
						preview.innerHTML = renderPreview(bodyInput.value);
					}
				});

				/* --- وضعیت --- */
				statusRow.querySelectorAll('[data-status]').forEach(function (button) {
					button.addEventListener('click', function () {
						status = button.getAttribute('data-status');

						statusRow.querySelectorAll('[data-status]').forEach(function (row) {
							row.classList.toggle('active', row === button);
						});

						syncSchedule();
					});
				});

				function syncSchedule() {
					scheduleWrap.classList.toggle('hidden', status !== 'future');
				}

				syncSchedule();

				if (post.date) {
					var date = UI.parseDate(post.date);
					if (date) {
						var local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
						root.querySelector('#post-date').value = local.toISOString().slice(0, 16);
					}
				}

				/* --- دسته --- */
				root.querySelectorAll('[data-cat]').forEach(function (button) {
					button.addEventListener('click', function () {
						var catId = Number(button.getAttribute('data-cat'));
						var index = chosenCats.indexOf(catId);

						if (index > -1) {
							chosenCats.splice(index, 1);
							button.classList.remove('active');
						} else {
							chosenCats.push(catId);
							button.classList.add('active');
						}
					});
				});

				/* --- برچسب --- */
				var tagInput = root.querySelector('#tag-input');
				var tagChips = root.querySelector('#tag-chips');

				function renderTags() {
					tagChips.innerHTML = chosenTags.map(function (tag, index) {
						return '<span class="chip active">' + esc(tag) +
							'<button type="button" class="chip-x" data-remove-tag="' + index + '">×</button></span>';
					}).join('');

					tagChips.querySelectorAll('[data-remove-tag]').forEach(function (button) {
						button.addEventListener('click', function () {
							chosenTags.splice(Number(button.getAttribute('data-remove-tag')), 1);
							renderTags();
						});
					});
				}

				if (tagInput) {
					tagInput.addEventListener('keydown', function (event) {
						if (event.key !== 'Enter' && event.key !== ',') {
							return;
						}

						event.preventDefault();
						var value = tagInput.value.trim();

						if (!value) {
							return;
						}

						value.split(',').forEach(function (part) {
							var clean = part.trim();
							if (clean && chosenTags.indexOf(clean) === -1) {
								chosenTags.push(clean);
							}
						});

						tagInput.value = '';
						renderTags();
					});

					renderTags();
				}

				/* --- تصویر شاخص --- */
				function setFeatured(media) {
					featuredId = media ? media.id : 0;

					var box = root.querySelector('#featured-box');
					box.innerHTML = media
						? '<img id="featured-preview" src="' + esc(media.thumb || media.url) + '" alt="" />'
						: '<span class="featured-empty">' + Icons.svg('image', 26) + '</span>';

					root.querySelector('#clear-featured').classList.toggle('hidden', !media);
				}

				root.querySelector('#clear-featured').classList.toggle('hidden', !featuredId);

				root.querySelector('#pick-featured').addEventListener('click', function () {
					pickMedia(function (media) {
						if (media) {
							setFeatured(media);
						}
					});
				});

				var fileInput = root.querySelector('#featured-file');

				root.querySelector('#upload-featured').addEventListener('click', function () {
					fileInput.click();
				});

				fileInput.addEventListener('change', async function () {
					if (!fileInput.files.length) {
						return;
					}

					UI.toast('در حال آپلود…');
					try {
						var media = await API.upload('/media', fileInput.files[0], { title: 'تصویر شاخص' });
						setFeatured(media);
						UI.toast('عکس آپلود شد', 'ok');
					} catch (error) {
						UI.toast(error.message, 'err');
					}
				});

				root.querySelector('#clear-featured').addEventListener('click', function () {
					setFeatured(null);
				});

				/* --- فیلدهای بیشتر --- */
				var extraToggle = root.querySelector('#toggle-extra');
				var extraFields = root.querySelector('#extra-fields');

				extraToggle.addEventListener('click', function () {
					var open = extraFields.classList.toggle('hidden') === false;
					extraToggle.textContent = open ? 'بستن' : 'نمایش';
				});

				/* --- جمع‌آوری داده --- */
				function collect() {
					var value = bodyInput.value;
					var extra = {};

					// فقط فیلدهایی که برای این نوع سایت نمایش داده شده‌اند خوانده می‌شوند.
					Object.keys(FIELD_DEFS).forEach(function (name) {
						var def = FIELD_DEFS[name];

						if (!def.meta) {
							return;
						}

						var node = root.querySelector('#' + def.key);

						if (!node) {
							return;
						}

						extra[def.meta] = def.type === 'toggle' ? (node.checked ? '1' : '') : node.value.trim();
					});

					var excerptNode = root.querySelector('#post-excerpt');

					return {
						title: titleInput.value.trim(),
						content: textToHtml(value),
						excerpt: excerptNode ? excerptNode.value : '',
						status: status,
						featured_media: featuredId,
						categories: chosenCats,
						tags: chosenTags,
						type: post.type || contentState().type,
						meta: extra
					};
				}

				/* --- ذخیره --- */
				var saveButton = root.querySelector('#save-post');

				saveButton.addEventListener('click', async function () {
					var payload = collect();

					if (!payload.title) {
						UI.toast('عنوان را بنویسید', 'err');
						titleInput.focus();
						return;
					}

					if (!payload.content && payload.status === 'publish') {
						UI.toast('متن نوشته خالی است', 'err');
						bodyInput.focus();
						return;
					}

					if (payload.status === 'future') {
						var dateValue = root.querySelector('#post-date').value;

						if (!dateValue) {
							UI.toast('زمان انتشار را انتخاب کنید', 'err');
							return;
						}

						payload.date = dateValue.replace('T', ' ') + ':00';
					}

					clearTimeout(draftTimer);
					saveButton.disabled = true;
					saveButton.innerHTML = '<span class="spin"></span><span>ذخیره…</span>';

					try {
						var saved = (isNew && !pendingDraft)
							? await API.post('/posts', payload)
							: await API.put('/posts/' + (id || (pendingDraft && pendingDraft.id)), payload);

						pendingDraft = null;
						UI.toast(payload.status === 'publish' ? 'منتشر شد' : 'ذخیره شد', 'ok');
						App.session = null;

						App.go('content/' + saved.id, true);
					} catch (error) {
						UI.toast(error.message, 'err');
						saveButton.disabled = false;
						saveButton.innerHTML = Icons.svg('check', 18) + '<span>' + (isNew ? 'ساخت' : 'ذخیره تغییرات') + '</span>';
					}
				});

				/* --- عملیات دیگر --- */
				var view = root.querySelector('#view-post');

				if (view) {
					view.addEventListener('click', function () {
						if (post.link) {
							App.openUrl(post.link);
						}
					});
				}

				var duplicate = root.querySelector('#duplicate-post');

				if (duplicate) {
					duplicate.addEventListener('click', function () {
						UI.confirm('یک کپی پیش‌نویس از این نوشته ساخته شود؟', async function () {
							try {
								var payload = collect();
								payload.title = payload.title + ' (کپی)';
								payload.status = 'draft';
								var copy = await API.post('/posts', payload);
								UI.toast('کپی ساخته شد', 'ok');
								App.session = null;
								App.go('content/' + copy.id, true);
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'ساخت کپی');
					});
				}

				var del = root.querySelector('#delete-post');

				if (del) {
					del.addEventListener('click', function () {
						UI.confirm('این مورد به سطل زباله منتقل شود؟', async function () {
							try {
								await API.del('/posts/' + (id || (pendingDraft && pendingDraft.id)));
								UI.toast('به سطل زباله منتقل شد', 'ok');
								App.session = null;
								App.go('content');
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				}

				updateStats();
			}
		};
	}

	/**
	 * رندر پیش‌نمایش امن.
	 *
	 * @param {string} html متن.
	 * @returns {string}
	 */
	function renderPreview(html) {
		var value = textToHtml(html);

		// تصاویر با آدرس خالی نباید شکسته نمایش داده شوند.
		value = value.replace(/<img([^>]*?)src=""([^>]*?)>/gi, '<span class="preview-img-missing">' + Icons.svg('image', 22) + ' تصویر انتخاب نشده</span>');

		return '<div class="preview-body">' + (value || '<p class="muted">هنوز چیزی نوشته نشده است.</p>') + '</div>';
	}

	function contentState() {
		return global.__sbContentState || { type: 'post' };
	}

	global.SBEditor = {
		render: renderEditor,
		textToHtml: textToHtml,
		plain: plain,
		wordCount: wordCount,
		readingMinutes: readingMinutes
	};
})(window);
