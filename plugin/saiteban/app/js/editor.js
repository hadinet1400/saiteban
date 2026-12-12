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
	 * تبدیل HTML نوشته به متن خوانا برای ویرایش.
	 *
	 * چرا؟
	 * نوشته‌های وردپرس با HTML ذخیره می‌شوند. اگر همان کد خام داخل کادر
	 * ویرایش نشان داده شود، کاربر تگ‌هایی مثل <p> و <strong> می‌بیند و
	 * نمی‌تواند متن را بخواند. این تابع پاراگراف‌ها و تیترها را به خط
	 * تبدیل می‌کند و تگ‌های ساده را نگه می‌دارد تا با ذخیره دوباره ساخته شوند.
	 *
	 * @param {string} html متن.
	 * @returns {string}
	 */
	function htmlToText(html) {
		var value = String(html || '');

		if (!value) {
			return '';
		}

		// بلوک‌هایی که محتوایشان متن نیست، حذف شوند.
		value = value
			.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
			.replace(/<figure[\s\S]*?<\/figure>/gi, '\n\n');

		// تیترها و پاراگراف‌ها به خط تبدیل می‌شوند.
		value = value
			.replace(/<h[1-6][^>]*>/gi, '\n')
			.replace(/<\/h[1-6]>/gi, '\n')
			.replace(/<p[^>]*>/gi, '')
			.replace(/<\/p>/gi, '\n')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<li[^>]*>/gi, '• ')
			.replace(/<\/li>/gi, '\n')
			.replace(/<\/(ul|ol|blockquote|div|section)>/gi, '\n')
			.replace(/<(ul|ol|blockquote|div|section)[^>]*>/gi, '');

		// تگ‌های درون‌خطی ساده حذف می‌شوند تا متن تمیز بماند.
		value = value.replace(/<\/?(strong|b|em|i|u|span|a|small|mark|sup|sub)(\s[^>]*)?>/gi, '');

		// تگ‌های مهم (مثل iframe و img) به‌صورت کد می‌مانند تا با ذخیره گم نشوند.

		value = value
			.replace(/&nbsp;/g, ' ')
			.replace(/&amp;/g, '&')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'");

		return value
			.replace(/[ \t]+\n/g, '\n')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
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

	/* ---------- فیلدهای سفارشی سایت ---------- */

	/**
	 * فیلدهای اضافه‌ای که خود سایت/افزونه‌ها روی نوشته‌ها می‌گذارند
	 * (ACF، CMB2، register_post_meta و متاهای واقعی دیتابیس).
	 * از API گرفته می‌شود، نه از فهرست ثابت اپ.
	 */
	var SITE_FIELDS = [];
	var siteFieldsSource = '';

	/**
	 * تبدیل تعریف فیلد سرور به HTML فرم.
	 *
	 * @param {object} field تعریف.
	 * @param {string} value مقدار.
	 * @returns {string}
	 */
	function renderField(field, value) {
		var id = 'cf-' + String(field.key).replace(/[^a-zA-Z0-9_-]/g, '-');
		var label = field.label || field.key;
		var help = field.help ? '<div class="tiny muted field-help">' + esc(field.help) + '</div>' : '';
		var input;

		switch (field.type) {
			case 'textarea':
				input = '<textarea class="textarea" id="' + id + '" data-field="' + esc(field.key) +
					'" style="min-height:96px">' + esc(value) + '</textarea>';
				break;

			case 'toggle':
				return '<label class="switch-row"><input type="checkbox" id="' + id + '" data-field="' + esc(field.key) + '"' +
					(value === '1' || value === 'true' ? ' checked' : '') + ' /><span>' + esc(label) + '</span></label>' + help;

			case 'number':
				input = '<input class="input" id="' + id + '" data-field="' + esc(field.key) + '" inputmode="decimal" dir="ltr" value="' +
					esc(value) + '" />';
				break;

			case 'url':
				input = '<input class="input" id="' + id + '" data-field="' + esc(field.key) + '" dir="ltr" inputmode="url" placeholder="https://" value="' +
					esc(value) + '" />';
				break;

			case 'email':
				input = '<input class="input" id="' + id + '" data-field="' + esc(field.key) + '" dir="ltr" inputmode="email" placeholder="mail@example.com" value="' +
					esc(value) + '" />';
				break;

			case 'date':
				input = '<input class="input" id="' + id + '" data-field="' + esc(field.key) + '" dir="ltr" placeholder="YYYY-MM-DD" value="' +
					esc(value) + '" />';
				break;

			case 'color':
				input = '<div class="color-row"><input type="color" class="color-input" value="' + esc(value || '#000000') +
					'" data-color-for="' + esc(field.key) + '" /><input class="input" id="' + id + '" data-field="' + esc(field.key) +
					'" dir="ltr" placeholder="#000000" value="' + esc(value) + '" /></div>';
				break;

			case 'select':
				input = '<select class="select" id="' + id + '" data-field="' + esc(field.key) + '">' +
					'<option value="">— انتخاب کنید —</option>' +
					(field.options || []).map(function (option) {
						return '<option value="' + esc(option.value) + '"' +
							(option.value === value ? ' selected' : '') + '>' + esc(option.label) + '</option>';
					}).join('') + '</select>';
				break;

			case 'image':
				input = '<div class="media-field" data-media-field="' + esc(field.key) + '">' +
					'<div class="media-field-preview" data-media-preview>' +
					(value ? '<img src="' + esc(/^\d+$/.test(value) ? '' : value) + '" alt="" />' : Icons.svg('image', 22)) +
					'</div>' +
					'<div class="media-field-actions">' +
					'<button type="button" class="btn btn-sm" data-pick-field="' + esc(field.key) + '">' + Icons.svg('grid', 14) + ' انتخاب</button>' +
					'<button type="button" class="btn btn-sm btn-ghost" data-clear-field="' + esc(field.key) + '">حذف</button>' +
					'</div>' +
					'<input type="hidden" id="' + id + '" data-field="' + esc(field.key) + '" value="' + esc(value) + '" />' +
					'</div>';
				break;

			case 'gallery':
				input = '<textarea class="textarea" id="' + id + '" data-field="' + esc(field.key) +
					'" dir="ltr" style="min-height:64px" placeholder="شناسه تصاویر، هر خط یکی">' + esc(value) + '</textarea>' +
					'<button type="button" class="btn btn-sm" data-gallery-field="' + esc(field.key) + '">' +
					Icons.svg('image', 14) + ' افزودن از رسانه</button>';
				break;

			case 'repeater':
				var placeholder = 'هر خط یک مورد';

				if (field.subfields && field.subfields.length) {
					placeholder = 'هر خط یک ردیف: ' + field.subfields.join(' | ');
				}

				input = '<textarea class="textarea" id="' + id + '" data-field="' + esc(field.key) +
					'" style="min-height:84px" placeholder="' + esc(placeholder) + '">' + esc(value) + '</textarea>';
				break;

			case 'list':
				input = '<textarea class="textarea" id="' + id + '" data-field="' + esc(field.key) +
					'" style="min-height:60px" placeholder="هر خط یک مورد">' + esc(value) + '</textarea>';
				break;

			default:
				input = '<input class="input" id="' + id + '" data-field="' + esc(field.key) + '" value="' + esc(value) + '" />';
		}

		return '<div class="field" data-field-wrap="' + esc(field.key) + '"><label>' + esc(label) +
			(field.multiple ? '<span class="tiny muted">چند مقدار</span>' : '') + '</label>' + input + help + '</div>';
	}

	/**
	 * ساخت بخش فیلدهای سایت، گروه‌بندی‌شده و قابل جست‌وجو.
	 *
	 * @param {Array} fields تعریف‌ها.
	 * @param {object} values مقادیر.
	 * @returns {string}
	 */
	function buildSiteFields(fields, values) {
		if (!fields || !fields.length) {
			return '';
		}

		var groups = {};

		fields.forEach(function (field) {
			var group = field.group || 'فیلدهای سایت';

			if (!groups[group]) {
				groups[group] = [];
			}

			groups[group].push(field);
		});

		var body = Object.keys(groups).map(function (group) {
			var items = groups[group];
			var html = '';

			// فیلدهای کوتاه دوتایی کنار هم.
			var short = [];

			items.forEach(function (field) {
				var value = values[field.key] !== undefined ? values[field.key] : '';
				var rendered = renderField(field, value);
				var isWide = ['textarea', 'toggle', 'image', 'gallery', 'repeater', 'list', 'color'].indexOf(field.type) > -1 ||
					label_length(field.label) > 18;

				if (isWide) {
					html += rendered;
				} else {
					short.push(rendered);
				}
			});

			for (var i = 0; i < short.length; i += 2) {
				html += '<div class="grid-2">' + short[i] + (short[i + 1] || '') + '</div>';
			}

			return '<div class="field-group" data-field-group="' + esc(group) + '">' +
				'<div class="field-group-title">' + esc(group) +
				'<span class="tiny muted">' + UI.num(items.length) + '</span></div>' +
				html + '</div>';
		}).join('');

		// وقتی فیلدها زیاد شد، کادر جست‌وجو تا کاربر گم نشود.
		var search = fields.length > 8
			? '<div class="search field-search"><input class="input" id="field-search" placeholder="جست‌وجوی فیلد… (' + UI.num(fields.length) + ' فیلد)" /></div>'
			: '';

		return search + body;
	}

	function label_length(text) {
		return String(text || '').length;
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
		var taxonomies = [];

		if (!isPage) {
			// همه طبقه‌بندی‌های همین نوع محتوا: دسته، برچسب، و طبقه‌بندی‌های
			// سفارشی سایت مثل «ژانر»، «کیفیت» یا «سال».
			try {
				var taxData = await API.get('/taxonomies', { type: post.type || 'post' });
				taxonomies = (taxData.items || []).filter(function (item) {
					return Array.isArray(item.terms) && item.terms.length;
				});
			} catch (error) {
				taxonomies = [];
			}

			if (!taxonomies.length) {
				// اگر سرور قدیمی بود، دست‌کم دسته و برچسب.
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
		}

		// شناسه‌های انتخاب‌شده هر طبقه‌بندی روی این نوشته.
		var selectedTax = post.taxonomies || {};

		var meta = post.meta || {};
		meta.__excerpt = post.excerpt_raw || '';

		// فیلدها از خود سایت: ACF، CMB2، register_post_meta و متاهای واقعی.
		SITE_FIELDS = Array.isArray(post.field_schema) ? post.field_schema : [];

		if (!SITE_FIELDS.length) {
			try {
				var schema = await API.get('/fields', { type: post.type || 'post' });
				SITE_FIELDS = Array.isArray(schema.fields) ? schema.fields : [];
			} catch (error) {
				SITE_FIELDS = [];
			}
		}

		var excerptOpen = Boolean(post.excerpt_raw) || SITE_FIELDS.length === 0;

		var extraOpen = SITE_FIELDS.length > 0 && SITE_FIELDS.length <= 12;

		var selectedCats = (post.categories || []).map(function (item) {
			return item.id;
		});

		if (Array.isArray(selectedTax.category)) {
			selectedCats = selectedTax.category.slice();
		}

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
			'<button type="button" class="tool tool-accent" data-insert="more" title="افزودن بلوک">' + Icons.svg('grid', 18) + '</button>' +
			'</div>' +

			/* --- بدنه: ویرایشگر متن غنی، عکس‌ها همان‌جا دیده می‌شوند --- */
			'<div class="field">' +
			'<div class="editor-body rich" id="post-content" contenteditable="true" role="textbox" aria-multiline="true" ' +
			'data-placeholder="متن را اینجا بنویسید…">' + (post.content || '') + '</div>' +
			'<textarea class="textarea editor-body hidden" id="post-source" spellcheck="false" placeholder="کد HTML"></textarea>' +
			'<div class="editor-hint">' +
			'<button type="button" class="link-btn" id="toggle-preview">پیش‌نمایش</button>' +
			'<span class="dot-sep"></span>' +
			'<button type="button" class="link-btn" id="toggle-html">کد HTML</button>' +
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
			(!isPage
				? '<label class="switch-row"><input type="checkbox" id="post-sticky"' + (post.sticky ? ' checked' : '') + ' />' +
					'<span>چسبان در صفحه اصلی</span></label>'
				: '') +
			(isPage
				? '<div class="field" style="margin-top:10px"><label>برگه مادر</label>' +
					'<select class="select" id="post-parent"><option value="0">— بدون والد —</option></select></div>' +
					'<div class="field"><label>قالب برگه</label>' +
					'<select class="select" id="post-template"><option value="">قالب پیش‌فرض</option></select></div>'
				: '') +
			(isNew
				? ''
				: '<button type="button" class="btn btn-sm btn-block" id="open-revisions" style="margin-top:10px">' +
					Icons.svg('clock', 15) + ' نسخه‌های قبلی</button>') +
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

			// همه طبقه‌بندی‌های سایت: دسته، ژانر، کیفیت و هر چیز دیگری.
			(!isPage && taxonomies.length
				? taxonomies.map(function (tax) {
					var chosen = Array.isArray(selectedTax[tax.slug]) ? selectedTax[tax.slug] : [];

					// فهرست کوتاه: انتخاب‌شده‌ها + پرکاربردترین‌ها. بقیه با یک
					// ضربه باز می‌شود تا کارت دسته‌ها شلوغ و بلند نشود.
					var shown = [];
					var seenIds = {};

					tax.terms.forEach(function (term) {
						if (chosen.indexOf(term.id) > -1 && !seenIds[term.id]) {
							shown.push(term);
							seenIds[term.id] = true;
						}
					});

					tax.terms.forEach(function (term) {
						if (shown.length >= 8) {
							return;
						}

						if (!seenIds[term.id]) {
							shown.push(term);
							seenIds[term.id] = true;
						}
					});

					var hidden = tax.terms.length - shown.length;

					return '<div class="card" data-tax-card="' + esc(tax.slug) + '">' +
						'<div class="card-title">' + Icons.svg('tag', 18) + ' ' + esc(tax.label) +
						'<span class="row" style="gap:10px">' +
						(hidden > 0
							? '<button type="button" class="link" data-tax-more="' + esc(tax.slug) + '">همه (' + UI.num(tax.terms.length) + ')</button>'
							: '') +
						'<button type="button" class="link" data-add-term="' + esc(tax.slug) + '">+ تازه</button>' +
						'</span></div>' +
						// جست‌وجو همیشه بالای فهرست است، نه لای چیپ‌ها.
						'<div class="hidden tax-all" data-tax-all="' + esc(tax.slug) + '">' +
						'<input class="input" data-tax-filter="' + esc(tax.slug) + '" placeholder="جست‌وجوی ' + esc(tax.singular || tax.label) + '…" />' +
						'<div class="chip-row tax-chips" data-tax-full="' + esc(tax.slug) + '"></div>' +
						'</div>' +
						'<div class="chip-row tax-chips" data-tax-chips="' + esc(tax.slug) + '">' +
						shown.map(function (term) {
							return '<button type="button" class="chip ' + (chosen.indexOf(term.id) > -1 ? 'active' : '') + '" ' +
								'data-tax-term="' + esc(tax.slug) + '" data-term-id="' + term.id + '">' +
								esc(term.name) + '</button>';
						}).join('') +
						'</div>' +
						'<div class="new-term hidden" data-new-term="' + esc(tax.slug) + '">' +
						'<input class="input" data-term-name="' + esc(tax.slug) + '" placeholder="نام ' + esc(tax.singular || tax.label) + '" />' +
						'<button type="button" class="btn btn-sm" data-save-term="' + esc(tax.slug) + '">افزودن</button>' +
						'</div></div>';
				}).join('')
				: '') +

			(!isPage && !taxonomies.length && categories.length
				? '<div class="card"><div class="card-title">' + Icons.svg('tag', 18) + ' دسته‌بندی</div>' +
				'<div class="chip-row" id="cats">' +
				categories.map(function (cat) {
					return '<button type="button" class="chip ' + (selectedCats.indexOf(cat.id) > -1 ? 'active' : '') + '" data-cat="' + cat.id + '">' +
						esc(cat.name) + '</button>';
				}).join('') +
				'</div></div>'
				: '') +

			(!isPage
				? '<div class="card"><div class="card-title">' + Icons.svg('tag', 18) + ' برچسب‌ها' +
				(tags.length
					? '<button type="button" class="link" id="toggle-tag-suggest">پیشنهادها</button>'
					: '') + '</div>' +
				'<div class="tag-input">' +
				'<input class="input" id="tag-input" placeholder="برچسب بنویسید و Enter بزنید" list="tag-list" />' +
				'<datalist id="tag-list">' + tags.map(function (tag) {
					return '<option value="' + esc(tag.name) + '"></option>';
				}).join('') + '</datalist>' +
				'</div>' +
				(tags.length
					? '<div class="hidden" id="tag-suggest">' +
						'<input class="input" id="tag-filter" placeholder="جست‌وجوی برچسب موجود…" />' +
						'<div class="chip-row tax-chips" id="tag-suggest-list"></div>' +
						'</div>'
					: '') +
				'<div class="chip-row" id="tag-chips" style="margin-top:8px"></div>' +
				'</div>'
				: '') +

			/* --- فیلدهای تخصصی: از خود سایت خوانده می‌شود --- */
			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('sparkle', 18) + ' فیلدهای این سایت' +
			'<span class="row" style="gap:12px">' +
			'<button type="button" class="link" id="refresh-fields">بروزرسانی</button>' +
			'<button type="button" class="link" id="toggle-extra">' + (extraOpen ? 'بستن' : 'نمایش') + '</button>' +
			'</span></div>' +
			'<div class="profile-note tiny muted">' +
			(SITE_FIELDS.length
				? 'این فیلدها از خود سایت خوانده شده‌اند؛ همان‌هایی که در پیشخوان وردپرس پر می‌کنید.'
				: 'فیلد سفارشی روی این سایت پیدا نشد. اگر از ACF یا فیلد سفارشی استفاده می‌کنید، بعد از ذخیره یک نوشته دوباره امتحان کنید.') +
			'</div>' +
			'<div id="extra-fields" class="' + (extraOpen ? '' : 'hidden') + '">' +
			buildSiteFields(SITE_FIELDS, post.fields || {}) +
			'</div>' +
			'</div>' +
			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('list', 18) + ' فیلدهای دلخواه' +
			'<button type="button" class="link" id="add-custom-field">+ افزودن</button></div>' +
			'<p class="tiny muted" style="margin-bottom:8px">همان «فیلدهای سفارشی» وردپرس؛ برای داده‌هایی که افزونه‌ها یا قالب شما می‌خوانند.</p>' +
			'<div id="custom-fields"></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">' + Icons.svg('file', 18) + ' خلاصه' +
			'<span class="link" id="toggle-excerpt">' + (excerptOpen ? 'بستن' : 'نمایش') + '</span></div>' +
			'<div id="excerpt-fields" class="' + (excerptOpen ? '' : 'hidden') + '">' +
			'<div class="field"><label>لید / خلاصه</label><textarea class="textarea" id="post-excerpt" style="min-height:90px" placeholder="یک یا دو جمله که در فهرست و شبکه‌های اجتماعی دیده می‌شود">' + esc(post.excerpt_raw || '') + '</textarea></div>' +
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
				var bodySource = root.querySelector('#post-source');
				var stats = root.querySelector('#editor-stats');
				var draftState = root.querySelector('#draft-state');
				var preview = root.querySelector('#editor-preview');
				var previewBtn = root.querySelector('#toggle-preview');
				var modeLabel = root.querySelector('#editor-mode');
				var htmlBtn = root.querySelector('#toggle-html');
				var statusRow = root.querySelector('#status-row');

				// نمایش متن خوانا یا کد HTML خام.
				var htmlMode = false;

				/**
				 * HTML فعلی متن نوشته.
				 *
				 * @returns {string}
				 */
				function bodyHtml() {
					return htmlMode ? (bodySource ? bodySource.value : '') : bodyInput.innerHTML;
				}

				/**
				 * متن ساده متن نوشته (برای شمارش کلمه).
				 *
				 * @returns {string}
				 */
				function bodyText() {
					return String(bodyInput.textContent || '').replace(/\s+/g, ' ').trim();
				}

				if (htmlBtn) {
					htmlBtn.addEventListener('click', function () {
						htmlMode = !htmlMode;

						if (htmlMode) {
							if (bodySource) {
								bodySource.value = bodyInput.innerHTML.trim();
								bodySource.classList.remove('hidden');
							}

							bodyInput.classList.add('hidden');
							htmlBtn.textContent = 'حالت متن';

							if (modeLabel) {
								modeLabel.textContent = 'حالت HTML';
							}

							if (bodySource) {
								bodySource.focus();
							}
						} else {
							if (bodySource) {
								bodyInput.innerHTML = bodySource.value;
								bodySource.classList.add('hidden');
							}

							bodyInput.classList.remove('hidden');
							htmlBtn.textContent = 'کد HTML';

							if (modeLabel) {
								modeLabel.textContent = 'حالت متن';
							}
						}

						updateStats();
					});
				}

				var scheduleWrap = root.querySelector('#schedule-wrap');

				var chosenCats = selectedCats.slice();

				// شناسه‌های انتخاب‌شده در هر طبقه‌بندی (ژانر، کیفیت و…).
				var chosenTax = {};

				Object.keys(selectedTax || {}).forEach(function (slug) {
					chosenTax[slug] = (selectedTax[slug] || []).slice();
				});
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
					var text = htmlMode && bodySource ? bodySource.value : bodyText();
					var words = wordCount(text);

					stats.textContent = UI.num(words) + ' کلمه • ' + UI.num(readingMinutes(text)) + ' دقیقه خواندن';

					if (previewing) {
						preview.innerHTML = renderPreview(bodyHtml());
					}
				}

				bodyInput.addEventListener('input', function () {
					updateStats();
					scheduleDraft();
				});

				if (bodySource) {
					bodySource.addEventListener('input', function () {
						updateStats();
						scheduleDraft();
					});
				}

				// جای‌نگهدار کادر خالی (contenteditable خودش placeholder ندارد).
				function syncPlaceholder() {
					var empty = bodyInput.textContent.trim() === '' && !bodyInput.querySelector('img,iframe,table,figure');
					bodyInput.classList.toggle('is-empty', empty);
				}

				bodyInput.addEventListener('input', syncPlaceholder);
				syncPlaceholder();

				titleInput.addEventListener('input', scheduleDraft);

				/* --- پیش‌نویس خودکار --- */
				function scheduleDraft() {
					if (isNew && !titleInput.value.trim() && !bodyText()) {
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

				/**
				 * درج HTML در محل نشانگر.
				 *
				 * @param {string} html تکه کد.
				 */
				function insertAtCursor(html) {
					// در حالت HTML همان کادر متنی ساده است.
					if (htmlMode && bodySource) {
						var start = bodySource.selectionStart;
						var end = bodySource.selectionEnd;

						bodySource.setRangeText(html, start, end, 'end');
						bodySource.focus();
						updateStats();
						scheduleDraft();
						return;
					}

					bodyInput.focus();

					var selection = window.getSelection();
					var range = null;

					if (selection && selection.rangeCount && bodyInput.contains(selection.anchorNode)) {
						range = selection.getRangeAt(0);
					}

					if (!range) {
						// نشانگر جای دیگری بود: در انتهای متن درج می‌شود.
						bodyInput.insertAdjacentHTML('beforeend', html);
					} else {
						range.deleteContents();

						var holder = document.createElement('div');
						holder.innerHTML = html;

						var fragment = document.createDocumentFragment();
						var last = null;

						while (holder.firstChild) {
							last = fragment.appendChild(holder.firstChild);
						}

						range.insertNode(fragment);

						if (last) {
							range.setStartAfter(last);
							range.collapse(true);
							selection.removeAllRanges();
							selection.addRange(range);
						}
					}

					// پاراگراف تازه بعد از بلوک، تا کاربر بتواند ادامه بدهد.
					if (/<(figure|table|div|iframe|ul|ol|blockquote|h[1-6])\b/i.test(html)) {
						bodyInput.insertAdjacentHTML('beforeend', '<p><br /></p>');
					}

					syncPlaceholder();
					updateStats();
					scheduleDraft();
				}

				/**
				 * ساخت تگ تصویر برای محتوا.
				 *
				 * @param {object} media فایل.
				 * @param {string} caption عنوان.
				 * @returns {string}
				 */
				function figureHtml(media, caption) {
					var src = media.url || media.sizes && media.sizes.large || media.thumb;
					var alt = media.alt || media.title || '';
					var size = media.width ? ' width="' + Number(media.width) + '"' : '';

					// کلاس wp-image شناسه رسانه را نگه می‌دارد تا بعداً از داخل
					// خود متن هم بتوان عکس را برید و ویرایش کرد.
					return '<figure class="sb-figure">' +
						'<img class="wp-image-' + Number(media.id || 0) + '" data-id="' + Number(media.id || 0) + '" src="' +
						esc(src) + '" alt="' + esc(alt) + '"' + size + ' loading="lazy" />' +
						(caption ? '<figcaption>' + esc(caption) + '</figcaption>' : '') +
						'</figure>';
				}

				/**
				 * ساخت شبکه تصویرها.
				 *
				 * @param {Array}  items  فایل‌ها.
				 * @param {string} layout single|grid2|grid3|grid4|gallery
				 * @returns {string}
				 */
				function galleryHtml(items, layout) {
					if (layout === 'single') {
						return figureHtml(items[0], '');
					}

					if (layout === 'gallery') {
						return '<div class="sb-gallery">' + items.map(function (item) {
							return '<img class="wp-image-' + Number(item.id || 0) + '" data-id="' + Number(item.id || 0) + '" src="' +
							esc(item.url || item.thumb) + '" alt="' + esc(item.alt || item.title || '') + '" loading="lazy" />';
						}).join('') + '</div>';
					}

					var columns = layout === 'grid2' ? 2 : (layout === 'grid4' ? 4 : 3);

					return '<div class="sb-grid sb-grid-' + columns + '">' + items.map(function (item) {
						return '<figure><img class="wp-image-' + Number(item.id || 0) + '" data-id="' + Number(item.id || 0) +
							'" src="' + esc(item.url || item.thumb) + '" alt="' + esc(item.alt || item.title || '') + '" loading="lazy" /></figure>';
					}).join('') + '</div>';
				}

				/**
				 * پنجره بازبینی تصویرها پیش از درج: برش و ویرایش هر کدام.
				 *
				 * @param {Array}  items  فایل‌ها.
				 * @param {string} layout چیدمان.
				 */
				function reviewImages(items, layout) {
					var list = items.slice();
					var single = layout === 'single';

					UI.sheet({
						title: single ? 'درج تصویر' : 'درج ' + UI.num(items.length) + ' تصویر',
						html:
							'<div class="review-grid" id="rv-grid">' + list.map(function (item, index) {
								return '<div class="review-item" data-review="' + index + '">' +
									'<img src="' + esc(item.thumb || item.url) + '" alt="" />' +
									'<button type="button" class="review-edit" data-edit-image="' + index + '">' + Icons.svg('pen', 13) + ' ویرایش</button>' +
									'<button type="button" class="review-x" data-remove-image="' + index + '">×</button>' +
									'</div>';
							}).join('') + '</div>' +
							(single
								? '<div class="field" style="margin-top:12px"><label>توضیح زیر تصویر</label><input class="input" id="rv-caption" placeholder="اختیاری" /></div>'
								: '') +
							'<div class="row" style="gap:8px;margin-top:12px">' +
							'<button type="button" class="btn btn-primary" id="rv-insert" style="flex:1">درج در متن</button>' +
							'<button type="button" class="btn btn-ghost" id="rv-cancel">انصراف</button>' +
							'</div>',
						onMount: function (sheet, close) {
							function paint() {
								var grid = sheet.querySelector('#rv-grid');

								if (!list.length) {
									grid.innerHTML = '<div class="tiny muted">تصویری نمانده است.</div>';
								} else {
									grid.innerHTML = list.map(function (item, index) {
										return '<div class="review-item">' +
											'<img src="' + esc(item.thumb || item.url) + '" alt="" />' +
											'<button type="button" class="review-edit" data-edit-image="' + index + '">' + Icons.svg('pen', 13) + ' ویرایش</button>' +
											'<button type="button" class="review-x" data-remove-image="' + index + '">×</button>' +
											'</div>';
									}).join('');
								}

								bind();
							}

							function bind() {
								sheet.querySelectorAll('[data-edit-image]').forEach(function (button) {
									button.addEventListener('click', function () {
										var index = Number(button.getAttribute('data-edit-image'));
										var media = list[index];

										if (!media) {
											return;
										}

										ImageEditor.open(media, function (updated) {
											if (updated) {
												list[index] = updated;
												paint();
											}
										});
									});
								});

								sheet.querySelectorAll('[data-remove-image]').forEach(function (button) {
									button.addEventListener('click', function () {
										list.splice(Number(button.getAttribute('data-remove-image')), 1);
										paint();
									});
								});
							}

							bind();

							sheet.querySelector('#rv-cancel').addEventListener('click', close);

							sheet.querySelector('#rv-insert').addEventListener('click', function () {
								if (!list.length) {
									close();
									return;
								}

								var captionNode = sheet.querySelector('#rv-caption');
								var caption = captionNode ? captionNode.value.trim() : '';

								close();
								insertAtCursor('\n' + (single ? figureHtml(list[0], caption) : galleryHtml(list, layout)) + '\n');
							});
						}
					});
				}

				/**
				 * انتخاب تصویرها و درج.
				 *
				 * @param {string} layout چیدمان.
				 */
				function insertImages(layout) {
					var multi = layout !== 'single';

					UI.pickMedia(function (picked) {
						if (!picked) {
							return;
						}

						var items = Array.isArray(picked) ? picked : [picked];

						if (!items.length) {
							return;
						}

						if (!multi) {
							reviewImages([items[0]], 'single');
							return;
						}

						reviewImages(items, layout);
					}, { multi: multi, title: layout === 'single' ? 'انتخاب تصویر' : 'انتخاب تصویرها' });
				}

				/**
				 * درج یک بلوک از کتابخانه.
				 *
				 * @param {string} slug نام بلوک.
				 */
				function insertBlock(slug) {
					var blocks = {
						paragraph: '\n<p>متن پاراگراف…</p>\n',
						h2: '\n<h2>تیتر بخش</h2>\n',
						h3: '\n<h3>زیرتیتر</h3>\n',
						quote: '\n<blockquote>نقل قول…</blockquote>\n',
						list: '\n<ul>\n<li>مورد اول</li>\n<li>مورد دوم</li>\n</ul>\n',
						olist: '\n<ol>\n<li>مورد اول</li>\n<li>مورد دوم</li>\n</ol>\n',
						code: '\n<pre><code>کد یا متن فنی…</code></pre>\n',
						note: '\n<div class="sb-note">نکته مهم…</div>\n',
						button: '\n<p><a class="sb-btn" href="https://">دکمه</a></p>\n',
						divider: '\n<hr />\n',
						table: '\n<table class="sb-table">\n<thead><tr><th>ستون ۱</th><th>ستون ۲</th><th>ستون ۳</th></tr></thead>\n<tbody>\n<tr><td>مقدار</td><td>مقدار</td><td>مقدار</td></tr>\n<tr><td>مقدار</td><td>مقدار</td><td>مقدار</td></tr>\n</tbody>\n</table>\n',
						cols: '\n<div class="sb-cols sb-cols-2">\n<div>ستون اول…</div>\n<div>ستون دوم…</div>\n</div>\n',
						embed: '\n<div class="sb-embed"><iframe src="https://www.youtube.com/embed/" title="ویدیو" loading="lazy" allowfullscreen></iframe></div>\n',
						image: '',
						gallery: '',
						grid2: '',
						grid3: '',
						grid4: ''
					};

					if (slug === 'image') {
						insertImages('single');
						return;
					}

					if (slug === 'gallery' || slug === 'grid2' || slug === 'grid3' || slug === 'grid4') {
						insertImages(slug);
						return;
					}

					if (typeof blocks[slug] === 'string') {
						insertAtCursor(blocks[slug]);
					}
				}

				var BLOCK_GROUPS = [
					{
						title: 'متن',
						items: [
							{ slug: 'paragraph', label: 'پاراگراف', icon: 'headline' },
							{ slug: 'h2', label: 'تیتر', icon: 'headline' },
							{ slug: 'h3', label: 'زیرتیتر', icon: 'headline' },
							{ slug: 'quote', label: 'نقل قول', icon: 'quotes' },
							{ slug: 'list', label: 'فهرست', icon: 'list' },
							{ slug: 'olist', label: 'فهرست شماره‌دار', icon: 'list' },
							{ slug: 'note', label: 'نکته', icon: 'sparkle' },
							{ slug: 'code', label: 'کد', icon: 'file' }
						]
					},
					{
						title: 'تصویر',
						items: [
							{ slug: 'image', label: 'یک تصویر', icon: 'image' },
							{ slug: 'grid2', label: 'دو عکس کنار هم', icon: 'grid' },
							{ slug: 'grid3', label: 'سه عکس کنار هم', icon: 'grid' },
							{ slug: 'grid4', label: 'چهار عکس', icon: 'grid' },
							{ slug: 'gallery', label: 'گالری', icon: 'image' }
						]
					},
					{
						title: 'ساختار',
						items: [
							{ slug: 'table', label: 'جدول', icon: 'grid' },
							{ slug: 'cols', label: 'دو ستون', icon: 'grid' },
							{ slug: 'embed', label: 'ویدیو / جای‌گذاری', icon: 'video' },
							{ slug: 'button', label: 'دکمه', icon: 'link' },
							{ slug: 'divider', label: 'خط جداکننده', icon: 'list' }
						]
					}
				];

				function openBlocks() {
					UI.sheet({
						title: 'افزودن بلوک',
						html: BLOCK_GROUPS.map(function (group) {
							return '<div class="block-group">' +
								'<div class="field-group-title">' + esc(group.title) + '</div>' +
								'<div class="block-grid">' + group.items.map(function (item) {
									return '<button type="button" class="block-item" data-block="' + item.slug + '">' +
										'<span class="block-ico">' + Icons.svg(item.icon, 19) + '</span>' +
										'<span>' + esc(item.label) + '</span></button>';
								}).join('') + '</div></div>';
						}).join(''),
						onMount: function (sheet, close) {
							sheet.querySelectorAll('[data-block]').forEach(function (button) {
								button.addEventListener('click', function () {
									close();
									insertBlock(button.getAttribute('data-block'));
								});
							});
						}
					});
				}

				function insert(kind) {
					if (kind === 'image') {
						insertImages('single');
						return;
					}

					if (kind === 'more') {
						openBlocks();
						return;
					}

					if (kind === 'link') {
						var url = window.prompt('نشانی لینک:', 'https://');

						if (!url) {
							return;
						}

						if (htmlMode && bodySource) {
							var linkSelection = bodySource.value.slice(bodySource.selectionStart, bodySource.selectionEnd) || url;
							insertAtCursor('<a href="' + esc(url) + '">' + esc(linkSelection) + '</a>');
							return;
						}

						bodyInput.focus();
						var current = window.getSelection();
						var text = current ? String(current).trim() : '';

						if (text) {
							document.execCommand('createLink', false, url);
						} else {
							insertAtCursor('<a href="' + esc(url) + '">' + esc(url) + '</a>');
						}

						updateStats();
						scheduleDraft();
						return;
					}

					var wrap = {
						bold: ['<strong>', '</strong>'],
						italic: ['<em>', '</em>'],
						h2: ['<h2>', '</h2>'],
						h3: ['<h3>', '</h3>'],
						quote: ['<blockquote>', '</blockquote>'],
						list: ['<ul><li>', '</li></ul>']
					};

					var pair = wrap[kind];

					if (!pair) {
						return;
					}

					if (htmlMode && bodySource) {
						var start = bodySource.selectionStart;
						var end = bodySource.selectionEnd;
						var selected = bodySource.value.slice(start, end);

						bodySource.setRangeText(pair[0] + selected + pair[1], start, end, 'end');
						bodySource.focus();
						updateStats();
						scheduleDraft();
						return;
					}

					bodyInput.focus();

					// درشت/کج با دستور خود مرورگر؛ بقیه به‌صورت بلوک درج می‌شوند.
					if (kind === 'bold' || kind === 'italic') {
						try {
							document.execCommand(kind === 'bold' ? 'bold' : 'italic', false, null);
						} catch (error) {
							var chosen = String(window.getSelection() || '');
							insertAtCursor(pair[0] + esc(chosen) + pair[1]);
						}

						updateStats();
						scheduleDraft();
						return;
					}

					var selectionText = String(window.getSelection() || '').trim();
					insertAtCursor(pair[0] + esc(selectionText || (kind === 'list' ? 'مورد اول' : '')) + pair[1]);
				}

				/* --- پیش‌نمایش --- */
				previewBtn.addEventListener('click', function () {
					previewing = !previewing;

					preview.classList.toggle('hidden', !previewing);
					bodyInput.parentNode.classList.toggle('hidden', previewing);
					previewBtn.textContent = previewing ? 'بازگشت به متن' : 'پیش‌نمایش';
					modeLabel.textContent = previewing ? 'حالت نمایش' : 'حالت متن';

					if (previewing) {
						preview.innerHTML = renderPreview(bodyHtml());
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
				// چیپ‌های تازه (فهرست کامل یا ترم تازه) هم با همین کلیک مشترک کار می‌کنند.
				root.addEventListener('click', function (event) {
					var chip = event.target.closest('[data-tax-term]');

					if (chip) {
						toggleTaxTerm(chip, chip.getAttribute('data-tax-term'));
					}
				});

				/* --- باز کردن فهرست کامل یک طبقه‌بندی --- */
				function toggleTaxTerm(button, slug) {
					var termId = Number(button.getAttribute('data-term-id'));

					if (!chosenTax[slug]) {
						chosenTax[slug] = [];
					}

					var index = chosenTax[slug].indexOf(termId);

					if (index > -1) {
						chosenTax[slug].splice(index, 1);
					} else {
						chosenTax[slug].push(termId);
					}

					// همه چیپ‌های همین ترم (در فهرست کوتاه و کامل) هم‌زمان هم‌رنگ شوند.
					root.querySelectorAll('[data-tax-term="' + slug + '"][data-term-id="' + termId + '"]').forEach(function (chip) {
						chip.classList.toggle('active', chosenTax[slug].indexOf(termId) > -1);
					});

					scheduleDraft();
				}

				root.querySelectorAll('[data-tax-more]').forEach(function (button) {
					button.addEventListener('click', function () {
						var slug = button.getAttribute('data-tax-more');
						var panel = root.querySelector('[data-tax-all="' + slug + '"]');
						var card = root.querySelector('[data-tax-card="' + slug + '"]');

						if (!panel || !card) {
							return;
						}

						var open = panel.classList.toggle('hidden') === false;
						button.textContent = open ? 'بستن' : 'همه';

						// وقتی فهرست کامل باز است، فهرست کوتاه پنهان می‌شود تا
						// دو فهرست پشت هم و جست‌وجوی وسط چیپ‌ها دیده نشود.
						var short = card.querySelector('[data-tax-chips="' + slug + '"]');

						if (short) {
							short.classList.toggle('hidden', open);
						}

						var tax = taxonomies.filter(function (row) {
							return row.slug === slug;
						})[0];

						if (!open || !tax) {
							return;
						}

						var full = root.querySelector('[data-tax-full="' + slug + '"]');
						var filter = root.querySelector('[data-tax-filter="' + slug + '"]');

						function paint() {
							var term = filter ? filter.value.trim().toLowerCase() : '';

							full.innerHTML = (tax.terms || []).filter(function (item) {
								return !term || item.name.toLowerCase().indexOf(term) > -1;
							}).map(function (item) {
								return '<button type="button" class="chip ' + (chosenTax[slug] && chosenTax[slug].indexOf(item.id) > -1 ? 'active' : '') + '" ' +
									'data-tax-term="' + esc(slug) + '" data-term-id="' + item.id + '">' + esc(item.name) + '</button>';
							}).join('') || '<span class="tiny muted">چیزی پیدا نشد.</span>';
						}

						paint();

						if (filter && !filter.dataset.bound) {
							filter.dataset.bound = '1';
							filter.addEventListener('input', UI.debounce(paint, 150));
						}
					});
				});

				/* --- ساخت ترم تازه در هر طبقه‌بندی --- */
				root.querySelectorAll('[data-add-term]').forEach(function (button) {
					button.addEventListener('click', function () {
						var slug = button.getAttribute('data-add-term');
						var box = root.querySelector('[data-new-term="' + slug + '"]');

						if (!box) {
							return;
						}

						box.classList.toggle('hidden');

						if (!box.classList.contains('hidden')) {
							var input = box.querySelector('input');
							if (input) {
								input.focus();
							}
						}
					});
				});

				root.querySelectorAll('[data-save-term]').forEach(function (button) {
					button.addEventListener('click', async function () {
						var slug = button.getAttribute('data-save-term');
						var input = root.querySelector('[data-term-name="' + slug + '"]');
						var name = input ? input.value.trim() : '';

						if (!name) {
							UI.toast('نام را بنویسید', 'err');
							return;
						}

						button.disabled = true;

						try {
							var created = await API.post('/terms', {
								taxonomy: slug,
								name: name,
								type: post.type || 'post'
							});

							if (!chosenTax[slug]) {
								chosenTax[slug] = [];
							}

							if (chosenTax[slug].indexOf(created.id) === -1) {
								chosenTax[slug].push(created.id);
							}

							var card = root.querySelector('[data-tax-card="' + slug + '"]');

							if (card) {
								var row = card.querySelector('.chip-row');
								var chip = document.createElement('button');
								chip.type = 'button';
								chip.className = 'chip active';
								chip.setAttribute('data-tax-term', slug);
								chip.setAttribute('data-term-id', String(created.id));
								chip.textContent = created.name;
								row.appendChild(chip);
							}

							if (input) {
								input.value = '';
							}

							UI.toast('«' + created.name + '» اضافه شد', 'ok');
						} catch (error) {
							UI.toast(error.message, 'err');
						} finally {
							button.disabled = false;
						}
					});
				});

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
				var tagSuggest = root.querySelector('#tag-suggest');
				var tagSuggestBtn = root.querySelector('#toggle-tag-suggest');
				var tagFilter = root.querySelector('#tag-filter');
				var tagSuggestList = root.querySelector('#tag-suggest-list');

				function paintTagSuggest() {
					if (!tagSuggestList) {
						return;
					}

					var term = tagFilter ? tagFilter.value.trim().toLowerCase() : '';

					var list = tags.filter(function (tag) {
						return chosenTags.indexOf(tag.name) === -1 &&
							(!term || tag.name.toLowerCase().indexOf(term) > -1);
					}).slice(0, 60);

					tagSuggestList.innerHTML = list.length
						? list.map(function (tag) {
							return '<button type="button" class="chip" data-suggest-tag="' + esc(tag.name) + '">' + esc(tag.name) +
								(tag.count ? ' <span class="tiny muted">' + UI.num(tag.count) + '</span>' : '') + '</button>';
						}).join('')
						: '<span class="tiny muted">برچسب دیگری نیست.</span>';
				}

				if (tagSuggestBtn && tagSuggest) {
					tagSuggestBtn.addEventListener('click', function () {
						var open = tagSuggest.classList.toggle('hidden') === false;
						tagSuggestBtn.textContent = open ? 'بستن' : 'پیشنهادها';

						if (open) {
							paintTagSuggest();
						}
					});

					if (tagFilter) {
						tagFilter.addEventListener('input', UI.debounce(paintTagSuggest, 150));
					}

					tagSuggest.addEventListener('click', function (event) {
						var chip = event.target.closest('[data-suggest-tag]');

						if (!chip) {
							return;
						}

						var name = chip.getAttribute('data-suggest-tag');

						if (chosenTags.indexOf(name) === -1) {
							chosenTags.push(name);
							renderTags();
							paintTagSuggest();
							scheduleDraft();
						}
					});
				}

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
					UI.pickMedia(function (media) {
						if (media) {
							setFeatured(media);
						}
					}, { title: 'انتخاب تصویر شاخص' });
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

				var excerptToggle = root.querySelector('#toggle-excerpt');
				var excerptFields = root.querySelector('#excerpt-fields');

				if (excerptToggle && excerptFields) {
					excerptToggle.addEventListener('click', function () {
						var open = excerptFields.classList.toggle('hidden') === false;
						excerptToggle.textContent = open ? 'بستن' : 'نمایش';
					});
				}

				/* --- خواندن دوباره فیلدها از سایت --- */
				var refreshFields = root.querySelector('#refresh-fields');

				if (refreshFields) {
					refreshFields.addEventListener('click', async function () {
						refreshFields.disabled = true;
						refreshFields.textContent = '…';

						try {
							var schema = await API.get('/fields', { type: post.type || 'post', fresh: 1 });
							SITE_FIELDS = Array.isArray(schema.fields) ? schema.fields : SITE_FIELDS;

							var host = root.querySelector('#extra-fields');

							if (host) {
								host.innerHTML = buildSiteFields(SITE_FIELDS, post.fields || {});
								host.classList.remove('hidden');
							}

							bindFieldControls(root);

							UI.toast(UI.num(SITE_FIELDS.length) + ' فیلد خوانده شد', 'ok');
						} catch (error) {
							UI.toast(error.message, 'err');
						} finally {
							refreshFields.disabled = false;
							refreshFields.textContent = 'بروزرسانی';
						}
					});
				}

				/**
				 * اتصال کنترل‌های فیلدهای سایت.
				 *
				 * جدا شده تا بعد از «بروزرسانی فیلدها» هم روی فرم تازه
				 * دوباره وصل شود. نشانه‌گذاری جلوی اتصال دوباره را می‌گیرد.
				 *
				 * @param {HTMLElement} scope ریشه فرم.
				 */
				function bindFieldControls(scope) {
					var fieldSearch = scope.querySelector('#field-search');

					if (fieldSearch && !fieldSearch.dataset.bound) {
						fieldSearch.dataset.bound = '1';
						fieldSearch.addEventListener('input', UI.debounce(function () {
							var term = fieldSearch.value.trim().toLowerCase();

							scope.querySelectorAll('[data-field-wrap]').forEach(function (wrap) {
								var text = wrap.textContent.toLowerCase();
								wrap.classList.toggle('hidden', Boolean(term) && text.indexOf(term) === -1);
							});

							scope.querySelectorAll('[data-field-group]').forEach(function (group) {
								var visible = group.querySelectorAll('[data-field-wrap]:not(.hidden)').length;
								group.classList.toggle('hidden', visible === 0);
							});
						}, 200));
					}

					scope.querySelectorAll('[data-pick-field]').forEach(function (button) {
						if (button.dataset.bound) {
							return;
						}
						button.dataset.bound = '1';

						button.addEventListener('click', function () {
							var key = button.getAttribute('data-pick-field');

							UI.pickMedia(function (media) {
								if (!media) {
									return;
								}

								var wrap = scope.querySelector('[data-media-field="' + key + '"]');

								if (!wrap) {
									return;
								}

								var input = wrap.querySelector('[data-field]');
								var preview = wrap.querySelector('[data-media-preview]');

								if (input) {
									input.value = String(media.id);
								}

								if (preview) {
									preview.innerHTML = '<img src="' + esc(media.thumb || media.url) + '" alt="" />';
								}
							}, { title: 'انتخاب تصویر' });
						});
					});

					scope.querySelectorAll('[data-clear-field]').forEach(function (button) {
						if (button.dataset.bound) {
							return;
						}
						button.dataset.bound = '1';

						button.addEventListener('click', function () {
							var key = button.getAttribute('data-clear-field');
							var wrap = scope.querySelector('[data-media-field="' + key + '"]');

							if (!wrap) {
								return;
							}

							var input = wrap.querySelector('[data-field]');
							var preview = wrap.querySelector('[data-media-preview]');

							if (input) {
								input.value = '';
							}

							if (preview) {
								preview.innerHTML = Icons.svg('image', 22);
							}
						});
					});

					scope.querySelectorAll('[data-gallery-field]').forEach(function (button) {
						if (button.dataset.bound) {
							return;
						}
						button.dataset.bound = '1';

						button.addEventListener('click', function () {
							var key = button.getAttribute('data-gallery-field');
							var input = scope.querySelector('[data-field="' + key + '"]');

							if (!input) {
								return;
							}

							UI.pickMedia(function (media) {
								if (!media) {
									return;
								}

								var lines = input.value.split(/\r?\n/).map(function (line) {
									return line.trim();
								}).filter(Boolean);

								if (lines.indexOf(String(media.id)) === -1) {
									lines.push(String(media.id));
								}

								input.value = lines.join('\n');
							}, { title: 'افزودن به گالری' });
						});
					});

					scope.querySelectorAll('[data-color-for]').forEach(function (picker) {
						if (picker.dataset.bound) {
							return;
						}
						picker.dataset.bound = '1';

						picker.addEventListener('input', function () {
							var key = picker.getAttribute('data-color-for');
							var input = scope.querySelector('[data-field="' + key + '"]');

							if (input) {
								input.value = picker.value;
							}
						});
					});
				}

				bindFieldControls(root);

				/* --- برگه مادر و قالب --- */
				var parentSelect = root.querySelector('#post-parent');
				var templateSelect = root.querySelector('#post-template');

				if (isPage && (parentSelect || templateSelect)) {
					API.get('/page-options', { exclude: post.id || 0 }).then(function (options) {
						if (parentSelect) {
							var current = Number(post.parent || 0);

							(options.pages || []).forEach(function (page) {
								var option = document.createElement('option');
								option.value = String(page.id);
								option.textContent = page.title;
								option.selected = page.id === current;
								parentSelect.appendChild(option);
							});
						}

						if (templateSelect) {
							var currentTemplate = String(post.template || '');

							(options.templates || []).forEach(function (tpl) {
								var option = document.createElement('option');
								option.value = tpl.value;
								option.textContent = tpl.label;
								option.selected = tpl.value === currentTemplate;
								templateSelect.appendChild(option);
							});

							if (currentTemplate && !(options.templates || []).some(function (tpl) {
								return tpl.value === currentTemplate;
							})) {
								var extra = document.createElement('option');
								extra.value = currentTemplate;
								extra.textContent = currentTemplate;
								extra.selected = true;
								templateSelect.appendChild(extra);
							}
						}
					}).catch(function () {
						/* بی‌اثر: گزینه‌ها خالی می‌مانند */
					});
				}

				/* --- نسخه‌های قبلی --- */
				var revisionsBtn = root.querySelector('#open-revisions');

				if (revisionsBtn) {
					revisionsBtn.addEventListener('click', async function () {
						revisionsBtn.disabled = true;

						try {
							var data = await API.get('/posts/' + post.id + '/revisions');
							var items = data.items || [];

							UI.sheet({
								title: 'نسخه‌های قبلی',
								html: items.length
									? '<div class="stack">' + items.map(function (item) {
										return '<div class="row-between small">' +
											'<span><strong>' + esc(UI.trim(item.title || '(بدون عنوان)', 34)) + '</strong>' +
											'<br /><span class="tiny muted">' + esc(UI.relative(item.date)) + ' • ' + esc(item.author) + '</span></span>' +
											'<button class="btn btn-sm" data-restore-rev="' + item.id + '">بازگردانی</button>' +
											'</div>';
									}).join('') + '</div>'
									: UI.empty(Icons.svg('clock', 26), 'نسخه‌ای ثبت نشده است.'),
								onMount: function (sheet, close) {
									sheet.querySelectorAll('[data-restore-rev]').forEach(function (button) {
										button.addEventListener('click', function () {
											var revision = button.getAttribute('data-restore-rev');

											UI.confirm('این نسخه جای متن فعلی را بگیرد؟', async function () {
												try {
													await API.post('/posts/' + post.id + '/revisions/' + revision + '/restore', {});
													close();
													UI.toast('نسخه بازگردانده شد', 'ok');
													App.go('content/' + post.id, true);
												} catch (error) {
													UI.toast(error.message, 'err');
												}
											}, 'بازگردانی');
										});
									});
								}
							});
						} catch (error) {
							UI.toast(error.message, 'err');
						} finally {
							revisionsBtn.disabled = false;
						}
					});
				}

				/* --- ویرایش عکس داخل متن --- */
				bodyInput.addEventListener('click', function (event) {
					var image = event.target.closest('img');

					if (!image || htmlMode) {
						return;
					}

					event.preventDefault();
					openImageMenu(image);
				});

				/**
				 * شناسه رسانه یک عکس داخل متن.
				 *
				 * وردپرس کلاس wp-image-۱۲۳ را روی تگ می‌گذارد؛ اگر نبود از
				 * data-id یا آدرس تصویر استفاده می‌شود.
				 *
				 * @param {HTMLImageElement} image عکس.
				 * @returns {number}
				 */
				function imageMediaId(image) {
					var match = String(image.className || '').match(/wp-image-(\d+)/);

					if (match) {
						return Number(match[1]);
					}

					if (image.dataset && image.dataset.id) {
						return Number(image.dataset.id);
					}

					return 0;
				}

				/**
				 * منوی کارهای یک عکس داخل متن.
				 *
				 * @param {HTMLImageElement} image عکس.
				 */
				function openImageMenu(image) {
					var mediaId = imageMediaId(image);
					var media = {
						id: mediaId,
						url: image.currentSrc || image.src,
						thumb: image.src,
						width: image.naturalWidth || 0,
						height: image.naturalHeight || 0
					};

					UI.sheet({
						title: 'تصویر داخل نوشته',
						html:
							'<img src="' + esc(media.thumb) + '" alt="" style="width:100%;border-radius:12px" />' +
							'<div class="stack" style="margin-top:12px">' +
							(mediaId
								? '<button class="btn btn-block btn-primary" data-img="edit">' + Icons.svg('pen', 16) + ' برش و ویرایش</button>'
								: '<div class="tiny muted">این تصویر در کتابخانه رسانه پیدا نشد؛ می‌توانید جایگزینش کنید.</div>') +
							'<button class="btn btn-block" data-img="caption">' + Icons.svg('quotes', 16) + ' توضیح زیر تصویر</button>' +
							'<button class="btn btn-block" data-img="alt">' + Icons.svg('headline', 16) + ' متن جایگزین (alt)</button>' +
							'<button class="btn btn-block" data-img="replace">' + Icons.svg('image', 16) + ' جایگزینی تصویر</button>' +
							'<button class="btn btn-block btn-danger" data-img="delete">' + Icons.svg('trash', 16) + ' حذف از نوشته</button>' +
							'</div>',
						onMount: function (sheet, close) {
							function act(name) {
								var button = sheet.querySelector('[data-img="' + name + '"]');
								return button;
							}

							var editBtn = act('edit');

							if (editBtn) {
								editBtn.addEventListener('click', function () {
									close();

									ImageEditor.open(media, function (updated) {
										if (!updated) {
											return;
										}

										image.src = updated.url || updated.thumb;

										if (updated.width) {
											image.setAttribute('width', String(updated.width));
										}

										if (updated.height) {
											image.setAttribute('height', String(updated.height));
										}

										image.className = 'wp-image-' + updated.id;
										image.dataset.id = String(updated.id);

										UI.toast('تصویر تازه در متن گذاشته شد', 'ok');
										updateStats();
										scheduleDraft();
									});
								});
							}

							act('caption').addEventListener('click', function () {
								close();

								UI.sheet({
									title: 'توضیح زیر تصویر',
									html: '<div class="field"><input class="input" id="cap-text" value="' +
										esc((image.closest('figure') && image.closest('figure').querySelector('figcaption') || {}).textContent || '') +
										'" placeholder="اختیاری" /></div>' +
										'<button class="btn btn-primary btn-block" id="cap-save">ذخیره</button>',
									onMount: function (inner, closeInner) {
										inner.querySelector('#cap-save').addEventListener('click', function () {
											var text = inner.querySelector('#cap-text').value.trim();
											var figure = image.closest('figure');

											if (!figure) {
												var wrapper = document.createElement('figure');
												image.parentNode.insertBefore(wrapper, image);
												wrapper.appendChild(image);
												figure = wrapper;
											}

											var caption = figure.querySelector('figcaption');

											if (!text) {
												if (caption) {
													caption.remove();
												}
											} else {
												if (!caption) {
													caption = document.createElement('figcaption');
													figure.appendChild(caption);
												}

												caption.textContent = text;
											}

											closeInner();
											scheduleDraft();
										});
									}
								});
							});

							act('alt').addEventListener('click', function () {
								close();

								var value = window.prompt('متن جایگزین تصویر (برای دسترس‌پذیری و سئو):', image.alt || '');

								if (value !== null) {
									image.alt = value;
									scheduleDraft();
								}
							});

							act('replace').addEventListener('click', function () {
								close();

								UI.pickMedia(function (picked) {
									if (!picked) {
										return;
									}

									image.src = picked.url || picked.thumb;
									image.className = 'wp-image-' + picked.id;
									image.dataset.id = String(picked.id);

									if (picked.width) {
										image.setAttribute('width', String(picked.width));
									}

									if (picked.height) {
										image.setAttribute('height', String(picked.height));
									}

									updateStats();
									scheduleDraft();
								}, { title: 'جایگزینی تصویر' });
							});

							act('delete').addEventListener('click', function () {
								close();

								var figure = image.closest('figure');

								if (figure) {
									figure.remove();
								} else {
									image.remove();
								}

								syncPlaceholder();
								updateStats();
								scheduleDraft();
							});
						}
					});
				}

				/* --- فیلدهای دلخواه --- */
				var customList = root.querySelector('#custom-fields');
				var customRows = Array.isArray(post.custom_fields) ? post.custom_fields.slice() : [];

				function paintCustom() {
					if (!customList) {
						return;
					}

					if (!customRows.length) {
						customList.innerHTML = '<div class="tiny muted">فیلد دلخواهی نیست.</div>';
						return;
					}

					customList.innerHTML = customRows.map(function (row, index) {
						return '<div class="custom-field-row" data-custom-row="' + index + '">' +
							'<input class="input" data-custom-key="' + index + '" dir="ltr" placeholder="کلید" value="' + esc(row.key) + '" />' +
							'<input class="input" data-custom-value="' + index + '" placeholder="مقدار" value="' + esc(row.value) + '" />' +
							'<button type="button" class="btn btn-sm btn-ghost" data-custom-del="' + index + '">' + Icons.svg('trash', 14) + '</button>' +
							'</div>';
					}).join('');

					customList.querySelectorAll('[data-custom-del]').forEach(function (button) {
						button.addEventListener('click', function () {
							customRows.splice(Number(button.getAttribute('data-custom-del')), 1);
							paintCustom();
							scheduleDraft();
						});
					});
				}

				paintCustom();

				if (root.querySelector('#add-custom-field')) {
					root.querySelector('#add-custom-field').addEventListener('click', function () {
						customRows.push({ key: '', value: '' });
						paintCustom();

						var inputs = customList.querySelectorAll('[data-custom-key]');
						var last = inputs[inputs.length - 1];

						if (last) {
							last.focus();
						}
					});
				}

				/* --- جمع‌آوری داده --- */
				function collect() {
					var fields = {};

					// فیلدهای دلخواه از ورودی‌های روی صفحه خوانده می‌شوند.
					var customFields = [];

					if (customList) {
						customList.querySelectorAll('[data-custom-row]').forEach(function (row) {
							var keyNode = row.querySelector('[data-custom-key]');
							var valueNode = row.querySelector('[data-custom-value]');
							var key = keyNode ? keyNode.value.trim() : '';

							if (!key) {
								return;
							}

							customFields.push({
								key: key,
								value: valueNode ? valueNode.value : ''
							});
						});
					}

					// همه فیلدهای سایت، همان‌طور که در فرم نمایش داده شده‌اند.
					root.querySelectorAll('[data-field]').forEach(function (node) {
						var key = node.getAttribute('data-field');

						if (node.type === 'checkbox') {
							fields[key] = node.checked ? '1' : '';
						} else {
							fields[key] = String(node.value || '').trim();
						}
					});

					var excerptNode = root.querySelector('#post-excerpt');

					return {
						title: titleInput.value.trim(),
						content: htmlMode ? (bodySource ? bodySource.value : '') : bodyInput.innerHTML,
						excerpt: excerptNode ? excerptNode.value : '',
						status: status,
						featured_media: featuredId,
						categories: chosenCats,
						taxonomies: chosenTax,
						tags: chosenTags,
						type: post.type || (global.__sbContentState && global.__sbContentState.type) || 'post',
						fields: fields,
						custom_fields: customFields,
						sticky: !isPage && root.querySelector('#post-sticky') ? root.querySelector('#post-sticky').checked : undefined,
						parent: parentSelect ? Number(parentSelect.value) || 0 : undefined,
						template: templateSelect ? templateSelect.value : undefined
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
						(htmlMode && bodySource ? bodySource : bodyInput).focus();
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
