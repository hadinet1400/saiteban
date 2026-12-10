/* سایت‌بان — محتوا، رسانه و دیدگاه‌ها */
(function () {
	'use strict';

	var contentState = { type: 'post', status: 'any', search: '', page: 1 };
	var commentState = { status: 'hold', search: '' };
	var mediaState = { search: '' };

	/* ---------- لیست محتوا ---------- */

	App.register('content', async function (route) {
		if (!App.session || !App.session.modules.content) {
			return { html: UI.empty('📝', 'بخش محتوا خاموش است.'), title: 'محتوا' };
		}

		if (route.id) {
			return postEditor(Number(route.id));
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
			{ slug: 'future', label: 'زمان‌بندی' }
		];

		var html =
			'<div class="seg">' +
			'<button data-type="post" class="' + (contentState.type === 'post' ? 'active' : '') + '">نوشته‌ها</button>' +
			'<button data-type="page" class="' + (contentState.type === 'page' ? 'active' : '') + '">برگه‌ها</button>' +
			'</div>' +
			'<div class="seg">' + statuses.map(function (item) {
				return '<button data-status="' + item.slug + '" class="' + (contentState.status === item.slug ? 'active' : '') + '">' + item.label + '</button>';
			}).join('') + '</div>' +
			'<div class="search"><input class="input" id="content-search" placeholder="جست‌وجو در محتوا" value="' + UI.esc(contentState.search) + '" /></div>';

		if (!data.items.length) {
			html += UI.empty('🗂', 'موردی پیدا نشد.');
		} else {
			html += '<div class="list">' + data.items.map(function (post) {
				return '<div class="list-item" data-post="' + post.id + '">' +
					(post.featured ? '<img class="thumb" src="' + UI.esc(post.featured) + '" alt="" loading="lazy" />' : '') +
					'<div class="main">' +
					'<div class="title">' + UI.esc(post.title) + '</div>' +
					'<div class="meta"><span>' + UI.relative(post.modified) + '</span>' +
					(post.comment_count ? '<span>💬 ' + UI.num(post.comment_count) + '</span>' : '') +
					'</div>' +
					'</div>' +
					UI.statusPill(post.status) +
					'</div>';
			}).join('') + '</div>';

			if (data.pages > 1) {
				html += '<div class="row" style="gap:8px;margin-top:12px">' +
					(contentState.page > 1 ? '<button class="btn btn-sm" data-page="' + (contentState.page - 1) + '" style="flex:1">قبلی</button>' : '') +
					(contentState.page < data.pages ? '<button class="btn btn-sm" data-page="' + (contentState.page + 1) + '" style="flex:1">بعدی</button>' : '') +
					'</div>';
			}
		}

		html += '<button class="btn btn-primary btn-block" id="new-post" style="margin-top:12px">+ نوشته جدید</button>';

		return {
			html: html,
			title: 'محتوا',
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
					item.addEventListener('click', function () {
						App.go('content/' + item.getAttribute('data-post'));
					});
				});

				root.querySelector('#new-post').addEventListener('click', function () {
					App.go('content/new');
				});
			}
		};
	});

	/* ---------- ویرایشگر ---------- */

	async function postEditor(id) {
		var isNew = !id;
		var post = isNew
			? { id: 0, title: '', content: '', status: 'draft', categories: [], tags: [], featured: '', featured_id: 0, type: contentState.type }
			: await API.get('/posts/' + id);

		var categories = [];
		if (post.type !== 'page') {
			try {
				categories = (await API.get('/terms', { taxonomy: 'category' })).items || [];
			} catch (error) {
				categories = [];
			}
		}

		var statusOptions = [
			{ slug: 'draft', label: 'پیش‌نویس' },
			{ slug: 'publish', label: 'انتشار' },
			{ slug: 'future', label: 'زمان‌بندی' },
			{ slug: 'pending', label: 'در انتظار بازبینی' },
			{ slug: 'private', label: 'خصوصی' }
		];

		var selected = (post.categories || []).map(function (item) {
			return item.id;
		});

		var html =
			'<div class="field">' +
			'<input class="input" id="post-title" placeholder="عنوان" value="' + UI.esc(post.title) + '" style="font-size:17px;font-weight:700" />' +
			'</div>' +

			'<div class="field">' +
			'<textarea class="textarea" id="post-content" placeholder="متن نوشته… (HTML هم پشتیبانی می‌شود)">' + UI.esc(post.content || '') + '</textarea>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">انتشار</div>' +
			'<div class="field"><label>وضعیت</label>' +
			'<select class="select" id="post-status">' +
			statusOptions.map(function (option) {
				return '<option value="' + option.slug + '"' + (post.status === option.slug ? ' selected' : '') + '>' + option.label + '</option>';
			}).join('') +
			'</select></div>' +
			'<div class="field hidden" id="schedule-wrap"><label>زمان انتشار</label><input type="datetime-local" class="input" id="post-date" /></div>' +
			'</div>' +

			'<div class="card">' +
			'<div class="card-title">تصویر شاخص</div>' +
			'<div class="row" style="gap:10px">' +
			'<img id="featured-preview" class="thumb" style="width:64px;height:64px" src="' + UI.esc(post.featured || UI.placeholder) + '" alt="" />' +
			'<button class="btn btn-sm" id="pick-featured">انتخاب از رسانه</button>' +
			'<button class="btn btn-sm" id="upload-featured">آپلود عکس</button>' +
			'</div>' +
			'<input type="file" id="featured-file" accept="image/*" class="hidden" />' +
			'</div>' +

			(categories.length ? '<div class="card"><div class="card-title">دسته‌بندی</div><div class="row" style="flex-wrap:wrap;gap:6px" id="cats">' +
				categories.map(function (cat) {
					return '<button class="btn btn-sm ' + (selected.indexOf(cat.id) > -1 ? 'btn-primary' : '') + '" data-cat="' + cat.id + '">' + UI.esc(cat.name) + '</button>';
				}).join('') + '</div></div>' : '') +

			'<div class="card">' +
			'<div class="field"><label>خلاصه (اختیاری)</label><textarea class="textarea" id="post-excerpt" style="min-height:80px">' + UI.esc(post.excerpt_raw || '') + '</textarea></div>' +
			'</div>' +

			'<div class="stack">' +
			'<button class="btn btn-primary btn-block" id="save-post">' + (isNew ? 'ساخت نوشته' : 'ذخیره تغییرات') + '</button>' +
			(!isNew ? '<button class="btn btn-block" id="view-post">مشاهده در سایت</button>' : '') +
			(!isNew ? '<button class="btn btn-danger btn-block" id="delete-post">انتقال به سطل زباله</button>' : '') +
			'</div>';

		return {
			html: html,
			title: isNew ? 'نوشته جدید' : (post.title || 'ویرایش نوشته'),
			back: true,
			mount: function (root) {
				var chosenCats = selected.slice();
				var featuredId = Number(post.featured_id || 0);
				var featuredUrl = post.featured || '';
				var scheduleWrap = root.querySelector('#schedule-wrap');
				var statusSelect = root.querySelector('#post-status');

				function syncSchedule() {
					scheduleWrap.classList.toggle('hidden', statusSelect.value !== 'future');
				}

				statusSelect.addEventListener('change', syncSchedule);
				syncSchedule();

				if (post.date) {
					var date = UI.parseDate(post.date);
					if (date) {
						var local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
						root.querySelector('#post-date').value = local.toISOString().slice(0, 16);
					}
				}

				root.querySelectorAll('[data-cat]').forEach(function (button) {
					button.addEventListener('click', function () {
						var id = Number(button.getAttribute('data-cat'));
						var index = chosenCats.indexOf(id);

						if (index > -1) {
							chosenCats.splice(index, 1);
							button.classList.remove('btn-primary');
						} else {
							chosenCats.push(id);
							button.classList.add('btn-primary');
						}
					});
				});

				function setFeatured(media) {
					featuredId = media.id;
					featuredUrl = media.thumb || media.url;
					root.querySelector('#featured-preview').src = featuredUrl || UI.placeholder;
				}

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

				root.querySelector('#save-post').addEventListener('click', async function (event) {
					var button = event.currentTarget;
					var payload = {
						title: root.querySelector('#post-title').value,
						content: root.querySelector('#post-content').value,
						excerpt: root.querySelector('#post-excerpt').value,
						status: statusSelect.value,
						featured_media: featuredId,
						categories: chosenCats,
						type: post.type || contentState.type
					};

					if (statusSelect.value === 'future') {
						var dateValue = root.querySelector('#post-date').value;
						if (!dateValue) {
							UI.toast('زمان انتشار را انتخاب کنید', 'err');
							return;
						}
						payload.date = dateValue.replace('T', ' ') + ':00';
					}

					button.disabled = true;
					button.innerHTML = '<span class="spin"></span> ذخیره…';

					try {
						var saved = isNew
							? await API.post('/posts', payload)
							: await API.put('/posts/' + id, payload);

						UI.toast('ذخیره شد', 'ok');
						App.session = null;
						contentState.page = 1;
						App.go('content/' + saved.id, true);
					} catch (error) {
						UI.toast(error.message, 'err');
						button.disabled = false;
						button.textContent = isNew ? 'ساخت نوشته' : 'ذخیره تغییرات';
					}
				});

				var view = root.querySelector('#view-post');
				if (view) {
					view.addEventListener('click', function () {
						if (post.link) {
							window.open(post.link, '_blank', 'noopener');
						}
					});
				}

				var del = root.querySelector('#delete-post');
				if (del) {
					del.addEventListener('click', function () {
						UI.confirm('این نوشته به سطل زباله منتقل شود؟', async function () {
							try {
								await API.del('/posts/' + id);
								UI.toast('به سطل زباله منتقل شد', 'ok');
								App.session = null;
								App.go('content');
							} catch (error) {
								UI.toast(error.message, 'err');
							}
						}, 'حذف');
					});
				}
			}
		};
	}

	/* ---------- انتخابگر رسانه ---------- */

	var mediaCallback = null;

	function pickMedia(callback) {
		mediaCallback = callback;

		API.get('/media', { per_page: 36 }).then(function (data) {
			var items = data.items || [];

			UI.sheet({
				title: 'انتخاب تصویر',
				html: items.length
					? '<div class="media-grid">' + items.map(function (item) {
						return '<div class="media-item" data-pick="' + item.id + '">' +
							'<img src="' + UI.esc(item.thumb || item.url) + '" alt="" loading="lazy" />' +
							'</div>';
					}).join('') + '</div>'
					: UI.empty('🖼', 'کتابخانه خالی است.'),
				onMount: function (root, close) {
					root.querySelectorAll('[data-pick]').forEach(function (item) {
						item.addEventListener('click', function () {
							var id = Number(item.getAttribute('data-pick'));
							var media = items.filter(function (row) {
								return row.id === id;
							})[0];

							close();
							mediaCallback(media);
							mediaCallback = null;
						});
					});
				},
				onClose: function () {
					if (mediaCallback) {
						mediaCallback(null);
						mediaCallback = null;
					}
				}
			});
		}).catch(function (error) {
			UI.toast(error.message, 'err');
		});
	}

	/* ---------- رسانه ---------- */

	App.register('media', async function () {
		if (!App.session || !App.session.modules.media) {
			return { html: UI.empty('🖼', 'بخش رسانه خاموش است.'), title: 'رسانه' };
		}

		var data = await API.get('/media', { per_page: 36, search: mediaState.search });
		var items = data.items || [];

		var html =
			'<div class="search"><input class="input" id="media-search" placeholder="جست‌وجوی فایل" value="' + UI.esc(mediaState.search) + '" /></div>' +
			'<button class="btn btn-primary btn-block" id="upload-media" style="margin-bottom:12px">📷 آپلود عکس</button>' +
			'<input type="file" id="media-file" accept="image/*" class="hidden" />';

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
								'<button class="btn btn-sm" id="copy-url" style="flex:1">کپی لینک</button>' +
								'<button class="btn btn-sm" id="open-file" style="flex:1">باز کردن</button>' +
								'<button class="btn btn-sm btn-danger" id="del-file" style="flex:1">حذف</button>' +
								'</div>',
							onMount: function (sheet, close) {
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
		if (!App.session || !App.session.modules.comments) {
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
})();
