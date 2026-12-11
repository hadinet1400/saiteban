/* سایت‌بان — محتوا، رسانه و دیدگاه‌ها */
(function () {
	'use strict';

	var contentState = { type: 'post', status: 'any', search: '', page: 1 };
	window.__sbContentState = contentState;
	var commentState = { status: 'hold', search: '' };
	var mediaState = { search: '' };

	/* ---------- لیست محتوا ---------- */

	App.register('content', async function (route) {
		if (!App.module('content')) {
			return { html: UI.empty('📝', 'بخش محتوا خاموش است.'), title: 'محتوا' };
		}

		if (route.id) {
			if (route.id === 'new') {
				return SBEditor.render(0);
			}
			return SBEditor.render(Number(route.id));
		}

		// انواع محتوای همین سایت (نوشته، برگه، فیلم، خبر، …).
		var typeList = [];

		try {
			var typesData = await API.get('/types');
			typeList = (typesData.items || []).filter(function (item) {
				return Number(item.count) > 0 || item.slug === 'post' || item.slug === 'page';
			});
		} catch (error) {
			typeList = [];
		}

		if (!typeList.length) {
			typeList = [{ slug: 'post', name: 'نوشته‌ها' }, { slug: 'page', name: 'برگه‌ها' }];
		}

		// اگر نوع انتخاب‌شده در این سایت نیست، برگرد به نوشته.
		if (!typeList.some(function (item) { return item.slug === contentState.type; })) {
			contentState.type = 'post';
		}

		var data = await API.get('/posts', {
			type: contentState.type,
			status: contentState.status,
			search: contentState.search,
			page: contentState.page,
			per_page: 20
		});

		var statuses = [
			{ slug: 'any', label: 'همه' },
			{ slug: 'publish', label: 'منتشرشده' },
			{ slug: 'draft', label: 'پیش‌نویس' },
			{ slug: 'pending', label: 'در انتظار' },
			{ slug: 'future', label: 'زمان‌بندی' },
			{ slug: 'trash', label: 'زباله‌دان' }
		];

		var isPage = contentState.type === 'page';
		var typeIcons = { post: 'pen', page: 'file', product: 'box' };
		var currentType = typeList.filter(function (item) { return item.slug === contentState.type; })[0];

		var html =
			'<div class="content-hero">' +
			'<div class="content-top">' +
			'<button class="btn btn-primary btn-sm" id="new-post-top">' + Icons.svg('plus', 16) + ' ' + (isPage ? 'برگه جدید' : 'نوشته جدید') + '</button>' +
			'<span class="tiny muted">' + UI.num(data.total || 0) + ' مورد</span>' +
			'</div>' +
			'<div class="seg seg-block">' + typeList.map(function (item) {
				return '<button data-type="' + UI.esc(item.slug) + '" class="' + (contentState.type === item.slug ? 'active' : '') + '">' +
					Icons.svg(typeIcons[item.slug] || 'video', 16) + ' ' + UI.esc(item.name) +
					(Number(item.count) ? ' <span class="type-count">' + UI.num(item.count) + '</span>' : '') +
					'</button>';
			}).join('') + '</div>' +
			'<div class="search"><input class="input" id="content-search" placeholder="جست‌وجو در ' + (isPage ? 'برگه‌ها' : 'نوشته‌ها') + '" value="' + UI.esc(contentState.search) + '" /></div>' +
			'<div class="seg">' + statuses.map(function (item) {
				return '<button data-status="' + item.slug + '" class="' + (contentState.status === item.slug ? 'active' : '') + '">' + item.label + '</button>';
			}).join('') + '</div>' +
			'</div>';

		if (!data.items.length) {
			html += '<div class="empty-state">' +
				'<div class="empty-icon">' + Icons.svg(isPage ? 'file' : 'pen', 30) + '</div>' +
				'<strong>' + (isPage ? 'برگه‌ای' : 'نوشته‌ای') + ' نیست</strong>' +
				'<p class="tiny muted">' + (contentState.search ? 'برای این جست‌وجو چیزی پیدا نشد.' : 'اولین ' + (isPage ? 'برگه' : 'نوشته') + ' را بسازید.') + '</p>' +
				'<button class="btn btn-primary" id="new-post">' + Icons.svg('plus', 18) + ' ' + (isPage ? 'برگه جدید' : 'نوشته جدید') + '</button>' +
				'</div>';
		} else {
			html += '<div class="post-cards">' + data.items.map(function (post) {
				var excerpt = UI.trim(post.excerpt || '', 110);
				var badges = '';

				if (post.rating) {
					badges += '<span class="pill info">' + Icons.svg('star', 12) + ' ' + UI.esc(post.rating) + '</span>';
				}

				if (post.comment_count) {
					badges += '<span class="pill">' + Icons.svg('comment', 12) + ' ' + UI.num(post.comment_count) + '</span>';
				}

				if (post.reading_time) {
					badges += '<span class="pill">' + Icons.svg('clock', 12) + ' ' + UI.num(post.reading_time) + ' دقیقه</span>';
				}

				return '<article class="post-card" data-post="' + post.id + '">' +
					(post.status === 'trash'
						? '<button type="button" class="btn btn-sm btn-primary" data-restore-post="' + post.id + '" style="position:absolute;top:8px;inset-inline-end:8px;z-index:2">بازگردانی</button>'
						: '') +
					'<div class="post-card-thumb">' +
					(post.featured
						? '<img src="' + UI.esc(post.featured) + '" alt="" loading="lazy" />'
						: '<span class="ph">' + Icons.svg('image', 22) + '</span>') +
					'</div>' +
					'<div class="post-card-body">' +
					'<div class="post-card-top">' + UI.statusPill(post.status) + '</div>' +
					'<h3 class="post-card-title">' + UI.esc(post.title) + '</h3>' +
					(excerpt ? '<p class="post-card-excerpt">' + UI.esc(excerpt) + '</p>' : '') +
					'<div class="post-card-meta">' +
					'<span>' + Icons.svg('clock', 12) + ' ' + UI.relative(post.modified) + '</span>' +
					badges +
					'</div>' +
					'</div>' +
					'</article>';
			}).join('') + '</div>';

			if (data.pages > 1) {
				html += '<div class="pager">' +
					'<button class="btn btn-sm" data-page="' + (contentState.page - 1) + '"' + (contentState.page <= 1 ? ' disabled' : '') + '>قبلی</button>' +
					'<span class="tiny muted">صفحه ' + UI.num(contentState.page) + ' از ' + UI.num(data.pages) + '</span>' +
					'<button class="btn btn-sm" data-page="' + (contentState.page + 1) + '"' + (contentState.page >= data.pages ? ' disabled' : '') + '>بعدی</button>' +
					'</div>';
			}


		}

		return {
			html: html,
			title: (currentType && currentType.name) || 'محتوا',
			mount: function (root) {
				root.querySelectorAll('[data-type]').forEach(function (button) {
					button.addEventListener('click', function () {
						contentState.type = button.getAttribute('data-type');
						contentState.page = 1;
						App.go('content');
					});
				});

				root.querySelectorAll('[data-status]').forEach(function (button) {
					button.addEventListener('click', function () {
						contentState.status = button.getAttribute('data-status');
						contentState.page = 1;
						App.go('content');
					});
				});

				root.querySelectorAll('[data-page]').forEach(function (button) {
					button.addEventListener('click', function () {
						if (button.disabled) {
							return;
						}
						contentState.page = Number(button.getAttribute('data-page'));
						App.go('content');
					});
				});

				var search = root.querySelector('#content-search');
				search.addEventListener('input', UI.debounce(function () {
					contentState.search = search.value.trim();
					contentState.page = 1;
					App.go('content');
				}, 500));

				root.querySelectorAll('[data-post]').forEach(function (item) {
					item.addEventListener('click', function (event) {
						// دکمه بازگردانی نباید ویرایشگر را باز کند.
						if (event.target.closest('[data-restore-post]')) {
							return;
						}

						App.go('content/' + item.getAttribute('data-post'));
					});
				});

				root.querySelectorAll('[data-restore-post]').forEach(function (button) {
					button.addEventListener('click', async function (event) {
						event.stopPropagation();
						button.disabled = true;

						try {
							await API.post('/posts/' + button.getAttribute('data-restore-post') + '/restore', {});
							UI.toast('بازگردانده شد', 'ok');
							App.go('content', true);
						} catch (error) {
							UI.toast(error.message, 'err');
							button.disabled = false;
						}
					});
				});

				['#new-post', '#new-post-top'].forEach(function (selector) {
					var node = root.querySelector(selector);

					if (node) {
						node.addEventListener('click', function () {
							App.go('content/new');
						});
					}
				});
			}
		};
	});

	/* ---------- انتخابگر رسانه ---------- */

	/* انتخاب‌گر مشترک رسانه در ui.js است؛ اینجا فقط میان‌بر نگه داشته می‌شود. */
	function pickMedia(callback, options) {
		UI.pickMedia(callback, options);
	}

	/* ---------- رسانه ---------- */

	App.register('media', async function () {
		if (!App.module('media')) {
			return { html: UI.empty('🖼', 'بخش رسانه خاموش است.'), title: 'رسانه' };
		}

		var data = await API.get('/media', { per_page: 36, search: mediaState.search });
		var items = data.items || [];

		var html =
			'<button class="btn btn-primary btn-block" id="upload-media" style="margin-bottom:10px">' + Icons.svg('plus', 16) + ' آپلود عکس</button>' +
			'<input type="file" id="media-file" accept="image/*" class="hidden" />' +
			'<div class="search"><input class="input" id="media-search" placeholder="جست‌وجوی فایل" value="' + UI.esc(mediaState.search) + '" /></div>';

		if (!items.length) {
			html += UI.empty('🖼', 'فایلی وجود ندارد.');
		} else {
			html += '<div class="media-grid">' + items.map(function (item) {
				return '<div class="media-item" data-media="' + item.id + '">' +
					(item.is_image
						? '<img src="' + UI.esc(item.thumb) + '" alt="" loading="lazy" />'
						: '<div class="ext">' + UI.esc((item.mime || '').split('/').pop()) + '</div>') +
					'</div>';
			}).join('') + '</div>';
		}

		return {
			html: html,
			title: 'رسانه',
			back: true,
			mount: function (root) {
				var search = root.querySelector('#media-search');
				search.addEventListener('input', UI.debounce(function () {
					mediaState.search = search.value.trim();
					App.go('media', true);
				}, 500));

				var input = root.querySelector('#media-file');

				root.querySelector('#upload-media').addEventListener('click', function () {
					input.click();
				});

				input.addEventListener('change', async function () {
					if (!input.files.length) {
						return;
					}
					UI.toast('در حال آپلود…');
					try {
						await API.upload('/media', input.files[0], { title: input.files[0].name });
						UI.toast('آپلود شد', 'ok');
						App.go('media', true);
					} catch (error) {
						UI.toast(error.message, 'err');
					}
				});

				root.querySelectorAll('[data-media]').forEach(function (node) {
					node.addEventListener('click', function () {
						var id = Number(node.getAttribute('data-media'));
						var media = items.filter(function (row) {
							return row.id === id;
						})[0];

						if (!media) {
							return;
						}

						UI.sheet({
							title: media.title,
							html:
								'<img src="' + UI.esc(media.url) + '" alt="" style="width:100%;border-radius:14px" />' +
								'<p class="tiny muted" style="margin-top:8px">' + UI.esc(media.mime) + ' • ' + UI.bytes(media.filesize) +
								(media.width ? ' • ' + UI.num(media.width) + '×' + UI.num(media.height) : '') + '</p>' +
								'<div class="row" style="gap:8px;margin-top:10px">' +
								(media.is_image
									? '<button class="btn btn-sm btn-primary" id="edit-file" style="flex:1">' + Icons.svg('pen', 14) + ' ویرایش و برش</button>'
									: '') +
								'<button class="btn btn-sm" id="copy-url" style="flex:1">کپی لینک</button>' +
								'<button class="btn btn-sm" id="open-file" style="flex:1">باز کردن</button>' +
								'</div>' +
								'<button class="btn btn-sm btn-danger btn-block" id="del-file" style="margin-top:8px">حذف فایل</button>',
							onMount: function (sheet, close) {
								var editBtn = sheet.querySelector('#edit-file');

								if (editBtn) {
									editBtn.addEventListener('click', function () {
										close();

										ImageEditor.open(media, function (updated) {
											if (updated) {
												UI.toast('نسخه تازه در کتابخانه ساخته شد', 'ok');
												App.go('media', true);
											}
										});
									});
								}

								sheet.querySelector('#copy-url').addEventListener('click', function () {
									if (navigator.clipboard) {
										navigator.clipboard.writeText(media.url);
									}
									UI.toast('لینک کپی شد', 'ok');
								});

								sheet.querySelector('#open-file').addEventListener('click', function () {
									window.open(media.url, '_blank', 'noopener');
								});

								sheet.querySelector('#del-file').addEventListener('click', function () {
									close();
									UI.confirm('این فایل برای همیشه حذف شود؟', async function () {
										try {
											await API.del('/media/' + media.id);
											UI.toast('حذف شد', 'ok');
											App.go('media', true);
										} catch (error) {
											UI.toast(error.message, 'err');
										}
									}, 'حذف');
								});
							}
						});
					});
				});
			}
		};
	});

	/* ---------- دیدگاه‌ها ---------- */

	App.register('comments', async function () {
		if (!App.module('comments')) {
			return { html: UI.empty('💬', 'بخش دیدگاه‌ها خاموش است.'), title: 'دیدگاه‌ها' };
		}

		var data = await API.get('/comments', {
			status: commentState.status,
			search: commentState.search,
			per_page: 25
		});

		var counts = data.counts || {};
		var filters = [
			{ slug: 'hold', label: 'در انتظار (' + UI.num(counts.pending || 0) + ')' },
			{ slug: 'approve', label: 'تأییدشده' },
			{ slug: 'spam', label: 'اسپم' },
			{ slug: 'all', label: 'همه' }
		];

		var html =
			'<div class="seg">' + filters.map(function (item) {
				return '<button data-cstatus="' + item.slug + '" class="' + (commentState.status === item.slug ? 'active' : '') + '">' + item.label + '</button>';
			}).join('') + '</div>';

		if (!data.items.length) {
			html += UI.empty('💬', 'دیدگاهی در این بخش نیست.');
		} else {
			html += data.items.map(function (comment) {
				var actions = '';

				if (comment.status !== 'approved') {
					actions += '<button class="btn btn-sm" data-approve="' + comment.id + '">تأیید</button>';
				}
				actions += '<button class="btn btn-sm" data-reply="' + comment.id + '">پاسخ</button>';
				actions += '<button class="btn btn-sm btn-danger" data-spam="' + comment.id + '">اسپم</button>';
				actions += '<button class="btn btn-sm" data-trash="' + comment.id + '">حذف</button>';

				return '<div class="card">' +
					'<div class="row" style="gap:10px;align-items:flex-start">' +
					'<img class="avatar" src="' + UI.esc(comment.avatar) + '" alt="" />' +
					'<div style="flex:1;min-width:0">' +
					'<div class="row-between"><strong class="small">' + UI.esc(comment.author) + '</strong>' + UI.statusPill(comment.status === 'approved' ? 'approved' : (comment.status === 'pending' ? 'pending_comment' : comment.status)) + '</div>' +
					'<div class="tiny muted">' + UI.relative(comment.date) + ' • ' + UI.esc(UI.trim(comment.post_title, 30)) + '</div>' +
					'<div class="small" style="margin-top:6px">' + UI.esc(UI.trim(comment.content, 240)) + '</div>' +
					'</div>' +
					'</div>' +
					'<div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">' + actions + '</div>' +
					'</div>';
			}).join('');
		}

		return {
			html: html,
			title: 'دیدگاه‌ها',
			back: true,
			mount: function (root) {
				root.querySelectorAll('[data-cstatus]').forEach(function (button) {
					button.addEventListener('click', function () {
						commentState.status = button.getAttribute('data-cstatus');
						App.go('comments', true);
					});
				});

				function moderate(id, action) {
					API.post('/comments/' + id + '/moderate', { action: action })
						.then(function () {
							UI.toast('انجام شد', 'ok');
							App.session = null;
							App.go('comments', true);
						})
						.catch(function (error) {
							UI.toast(error.message, 'err');
						});
				}

				root.querySelectorAll('[data-approve]').forEach(function (button) {
					button.addEventListener('click', function () {
						moderate(button.getAttribute('data-approve'), 'approve');
					});
				});

				root.querySelectorAll('[data-spam]').forEach(function (button) {
					button.addEventListener('click', function () {
						moderate(button.getAttribute('data-spam'), 'spam');
					});
				});

				root.querySelectorAll('[data-trash]').forEach(function (button) {
					button.addEventListener('click', function () {
						moderate(button.getAttribute('data-trash'), 'trash');
					});
				});

				root.querySelectorAll('[data-reply]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-reply');

						UI.sheet({
							title: 'پاسخ به دیدگاه',
							html:
								'<div class="field"><textarea class="textarea" id="reply-text" style="min-height:110px" placeholder="متن پاسخ…"></textarea></div>' +
								'<button class="btn btn-primary btn-block" id="reply-send">ارسال پاسخ</button>',
							onMount: function (sheet, close) {
								sheet.querySelector('#reply-send').addEventListener('click', async function () {
									var content = sheet.querySelector('#reply-text').value.trim();
									if (!content) {
										UI.toast('متن پاسخ خالی است', 'err');
										return;
									}
									try {
										await API.post('/comments/' + id + '/reply', { content: content });
										close();
										UI.toast('پاسخ ارسال شد', 'ok');
										App.go('comments', true);
									} catch (error) {
										UI.toast(error.message, 'err');
									}
								});
							}
						});
					});
				});
			}
		};
	});

	/* ---------- طبقه‌بندی‌ها ---------- */

	var termsState = { type: 'post' };

	App.register('terms', async function () {
		if (!App.module('content')) {
			return { html: UI.empty(Icons.svg('tag', 30), 'بخش محتوا خاموش است.'), title: 'طبقه‌بندی‌ها' };
		}

		var types = [];

		try {
			var typesData = await API.get('/types');
			types = (typesData.items || []).filter(function (item) {
				return item.slug !== 'page';
			});
		} catch (error) {
			types = [];
		}

		if (!types.length) {
			types = [{ slug: 'post', name: 'نوشته‌ها' }];
		}

		if (!types.some(function (item) { return item.slug === termsState.type; })) {
			termsState.type = types[0].slug;
		}

		var data = await API.get('/taxonomies', { type: termsState.type });
		var taxonomies = (data.items || []).filter(function (item) {
			return item.slug !== 'post_format';
		});

		var html =
			'<div class="seg seg-block">' + types.map(function (item) {
				return '<button data-term-type="' + UI.esc(item.slug) + '" class="' + (termsState.type === item.slug ? 'active' : '') + '">' +
					UI.esc(item.name) + '</button>';
			}).join('') + '</div>';

		if (!taxonomies.length) {
			html += UI.empty(Icons.svg('tag', 30), 'طبقه‌بندی‌ای برای این نوع محتوا نیست.');
		}

		taxonomies.forEach(function (tax) {
			html += '<div class="card" data-tax-manage="' + UI.esc(tax.slug) + '">' +
				'<div class="card-title">' + Icons.svg('tag', 17) + ' ' + UI.esc(tax.label) +
				'<span class="tiny muted">' + UI.num((tax.terms || []).length) + '</span></div>' +
				'<div class="stack">' + (tax.terms || []).map(function (term) {
					return '<div class="row-between small">' +
						'<span>' + UI.esc(term.name) + '</span>' +
						'<span class="row" style="gap:8px">' +
						'<span class="pill">' + UI.num(term.count) + '</span>' +
						'<button class="link" data-del-term="' + term.id + '" data-tax="' + UI.esc(tax.slug) + '">حذف</button>' +
						'</span></div>';
				}).join('') + '</div>' +
				'<div class="new-term">' +
				'<input class="input" data-new-term-name="' + UI.esc(tax.slug) + '" placeholder="نام ' + UI.esc(tax.singular || tax.label) + ' تازه" />' +
				'<button class="btn btn-sm" data-new-term-save="' + UI.esc(tax.slug) + '">افزودن</button>' +
				'</div></div>';
		});

		return {
			html: html,
			title: 'طبقه‌بندی‌ها',
			back: true,
			mount: function (root) {
				root.querySelectorAll('[data-term-type]').forEach(function (button) {
					button.addEventListener('click', function () {
						termsState.type = button.getAttribute('data-term-type');
						App.go('terms', true);
					});
				});

				root.querySelectorAll('[data-new-term-save]').forEach(function (button) {
					button.addEventListener('click', async function () {
						var slug = button.getAttribute('data-new-term-save');
						var input = root.querySelector('[data-new-term-name="' + slug + '"]');
						var name = input ? input.value.trim() : '';

						if (!name) {
							UI.toast('نام را بنویسید', 'err');
							return;
						}

						button.disabled = true;

						try {
							await API.post('/terms', { taxonomy: slug, name: name, type: termsState.type });
							UI.toast('اضافه شد', 'ok');
							App.go('terms', true);
						} catch (error) {
							UI.toast(error.message, 'err');
							button.disabled = false;
						}
					});
				});

				root.querySelectorAll('[data-del-term]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = button.getAttribute('data-del-term');
						var tax = button.getAttribute('data-tax');

						UI.confirm('این ترم حذف شود؟ نوشته‌ها پاک نمی‌شوند، فقط از این دسته خارج می‌شوند.', async function () {
							try {
								await API.del('/terms/' + id, { taxonomy: tax, type: termsState.type });
								UI.toast('حذف شد', 'ok');
								App.go('terms', true);
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				});
			}
		};
	});

	/* ---------- جست‌وجوی سراسری ---------- */

	App.register('search', async function (route) {
		var term = (route.query && route.query.get('q')) || '';

		var html =
			'<div class="search search-hero">' +
			'<input class="input" id="global-search" placeholder="جست‌وجو در نوشته‌ها، رسانه، کاربران و محصولات" value="' + UI.esc(term) + '" autofocus />' +
			'</div>' +
			'<div id="search-results">' +
			(term ? UI.loading('در حال جست‌وجو…') : '<div class="empty small">عبارتی بنویسید تا در همه بخش‌های سایت جست‌وجو شود.</div>') +
			'</div>';

		return {
			html: html,
			title: 'جست‌وجو',
			back: true,
			mount: function (root) {
				var input = root.querySelector('#global-search');
				var results = root.querySelector('#search-results');

				async function run(value) {
					var query = value.trim();

					if (!query) {
						results.innerHTML = '<div class="empty small">عبارتی بنویسید تا در همه بخش‌های سایت جست‌وجو شود.</div>';
						return;
					}

					results.innerHTML = UI.loading('در حال جست‌وجو…');

					var tasks = [
						API.get('/posts', { search: query, per_page: 8 }).then(function (data) {
							return { key: 'content', title: 'نوشته‌ها', items: (data.items || []).map(function (post) {
								return {
									title: post.title,
									sub: post.status,
									nav: 'content/' + post.id,
									icon: 'pen'
								};
							}) };
						}).catch(function () { return null; }),

						API.get('/media', { search: query, per_page: 8 }).then(function (data) {
							return { key: 'media', title: 'رسانه', items: (data.items || []).map(function (item) {
								return {
									title: item.title,
									sub: item.mime,
									nav: 'media',
									icon: 'image'
								};
							}) };
						}).catch(function () { return null; })
					];

					if (App.module('users')) {
						tasks.push(API.get('/users', { search: query, per_page: 8 }).then(function (data) {
							return { key: 'users', title: 'کاربران', items: (data.items || []).map(function (user) {
								return {
									title: user.name,
									sub: user.email,
									nav: 'users',
									icon: 'users'
								};
							}) };
						}).catch(function () { return null; }));
					}

					if (App.module('woo')) {
						tasks.push(API.get('/woo/products', { search: query, per_page: 8 }).then(function (data) {
							return { key: 'products', title: 'محصولات', items: (data.items || []).map(function (product) {
								return {
									title: product.name,
									sub: product.price,
									nav: 'products/' + product.id,
									icon: 'box'
								};
							}) };
						}).catch(function () { return null; }));
					}

					var groups = (await Promise.all(tasks)).filter(function (group) {
						return group && group.items.length;
					});

					if (!groups.length) {
						results.innerHTML = UI.empty(Icons.svg('search', 30), 'چیزی برای «' + query + '» پیدا نشد.');
						return;
					}

					results.innerHTML = groups.map(function (group) {
						return '<div class="card">' +
							'<div class="card-title">' + Icons.svg(group.items[0].icon, 17) + ' ' + UI.esc(group.title) +
							'<span class="tiny muted">' + UI.num(group.items.length) + '</span></div>' +
							'<div class="list">' + group.items.map(function (item) {
								return '<div class="list-item" data-go="' + UI.esc(item.nav) + '">' +
									'<span class="menu-ico">' + Icons.svg(item.icon, 18) + '</span>' +
									'<div class="main"><div class="title">' + UI.esc(UI.trim(item.title, 60)) + '</div>' +
									'<div class="meta">' + UI.esc(UI.trim(item.sub, 40)) + '</div></div>' +
									'<span class="muted">›</span></div>';
							}).join('') + '</div></div>';
					}).join('');

					results.querySelectorAll('[data-go]').forEach(function (row) {
						row.addEventListener('click', function () {
							App.go(row.getAttribute('data-go'));
						});
					});
				}

				input.addEventListener('input', UI.debounce(function () {
					var value = input.value;

					// نشانی هم به‌روز شود تا با برگشت، همان جست‌وجو بماند.
					if (history.replaceState) {
						history.replaceState(null, '', '#/search?q=' + encodeURIComponent(value));
					}

					run(value);
				}, 400));

				if (term) {
					run(term);
				}
			}
		};
	});
})();
