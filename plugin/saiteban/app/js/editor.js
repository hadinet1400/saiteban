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
			'<span class="tool-sep"></span>' +
			'<button type="button" class="tool" data-insert="more" title="بیشتر">' + Icons.svg('sparkle', 18) + '</button>' +
			'</div>' +

			/* --- بدنه --- */
			'<div class="field">' +
			'<textarea class="textarea editor-body" id="post-content" placeholder="متن را اینجا بنویسید…\n\nبرای پاراگراف جدید یک خط خالی بگذارید.">' + esc(htmlToText(post.content || '')) + '</textarea>' +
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

					return '<div class="card" data-tax-card="' + esc(tax.slug) + '">' +
						'<div class="card-title">' + Icons.svg('tag', 18) + ' ' + esc(tax.label) +
						'<button type="button" class="link" data-add-term="' + esc(tax.slug) + '">+ تازه</button></div>' +
						'<div class="chip-row">' +
						tax.terms.map(function (term) {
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
				var stats = root.querySelector('#editor-stats');
				var draftState = root.querySelector('#draft-state');
				var preview = root.querySelector('#editor-preview');
				var previewBtn = root.querySelector('#toggle-preview');
				var modeLabel = root.querySelector('#editor-mode');
				var htmlBtn = root.querySelector('#toggle-html');
				var statusRow = root.querySelector('#status-row');

				// نمایش متن خوانا یا کد HTML خام.
				var htmlMode = false;

				if (htmlBtn) {
					htmlBtn.addEventListener('click', function () {
						htmlMode = !htmlMode;

						if (htmlMode) {
							bodyInput.value = post.content || textToHtml(bodyInput.value);
							htmlBtn.textContent = 'حالت متن';

							if (modeLabel) {
								modeLabel.textContent = 'حالت HTML';
							}
						} else {
							bodyInput.value = htmlToText(bodyInput.value);
							htmlBtn.textContent = 'کد HTML';

							if (modeLabel) {
								modeLabel.textContent = 'حالت متن';
							}
						}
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
				root.querySelectorAll('[data-tax-term]').forEach(function (button) {
					button.addEventListener('click', function () {
						var slug = button.getAttribute('data-tax-term');
						var termId = Number(button.getAttribute('data-term-id'));

						if (!chosenTax[slug]) {
							chosenTax[slug] = [];
						}

						var index = chosenTax[slug].indexOf(termId);

						if (index > -1) {
							chosenTax[slug].splice(index, 1);
							button.classList.remove('active');
						} else {
							chosenTax[slug].push(termId);
							button.classList.add('active');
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

								chip.addEventListener('click', function () {
									var index = chosenTax[slug].indexOf(Number(created.id));
									if (index > -1) {
										chosenTax[slug].splice(index, 1);
										chip.classList.remove('active');
									} else {
										chosenTax[slug].push(Number(created.id));
										chip.classList.add('active');
									}
								});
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

				/* --- جمع‌آوری داده --- */
				function collect() {
					var value = bodyInput.value;
					var fields = {};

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
						content: htmlMode ? value : textToHtml(value),
						excerpt: excerptNode ? excerptNode.value : '',
						status: status,
						featured_media: featuredId,
						categories: chosenCats,
						taxonomies: chosenTax,
						tags: chosenTags,
						type: post.type || (global.__sbContentState && global.__sbContentState.type) || 'post',
						fields: fields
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
