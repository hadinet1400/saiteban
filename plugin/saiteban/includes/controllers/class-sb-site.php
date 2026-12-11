<?php
/**
 * نمای کلی سایت، قالب‌ها، تنظیمات عمومی و لاگ خطا.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر سایت.
 */
class SB_Site {

	/**
	 * نمای کلی سایت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function overview( $request ) {
		global $wpdb;

		$counts = array(
			'posts'    => (int) wp_count_posts( 'post' )->publish,
			'pages'    => (int) wp_count_posts( 'page' )->publish,
			'drafts'   => (int) wp_count_posts( 'post' )->draft + (int) wp_count_posts( 'page' )->draft,
			'media'    => (int) $wpdb->get_var( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type = 'attachment'" ),
			'users'    => (int) count_users()['total_users'],
			'comments' => (int) wp_count_comments()->approved,
		);

		if ( class_exists( 'WooCommerce' ) ) {
			$counts['products'] = (int) $wpdb->get_var( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type = 'product' AND post_status = 'publish'" );
		}

		$theme     = wp_get_theme();
		$parent    = $theme->parent();
		$uploads   = wp_upload_dir();
		$debug_log = WP_CONTENT_DIR . '/debug.log';
		$is_admin  = current_user_can( 'manage_options' );

		return rest_ensure_response(
			array(
				'site'      => SB_REST::site_info(),
				'counts'    => $counts,
				'theme'     => array(
					'name'    => $theme->get( 'Name' ),
					'version' => $theme->get( 'Version' ),
					'author'  => wp_strip_all_tags( $theme->get( 'Author' ) ),
					'stylesheet' => get_stylesheet(),
					'template'   => get_template(),
					'parent'     => $parent ? $parent->get( 'Name' ) : '',
					'screenshot' => $theme->get_screenshot(),
					'updates'    => self::theme_updates(),
				),
				'env'       => array(
					'wp'         => get_bloginfo( 'version' ),
					'php'        => PHP_VERSION,
					'memory'     => ini_get( 'memory_limit' ),
					'upload_max' => ini_get( 'upload_max_filesize' ),
					'post_max'   => ini_get( 'post_max_size' ),
					'max_exec'   => ini_get( 'max_execution_time' ),
					'server'     => isset( $_SERVER['SERVER_SOFTWARE'] ) ? sanitize_text_field( wp_unslash( $_SERVER['SERVER_SOFTWARE'] ) ) : '',
					'https'      => is_ssl(),
					'multisite'  => is_multisite(),
					// مسیرهای سرور و فایل لاگ فقط برای مدیر.
					'uploads_dir'=> $is_admin ? $uploads['basedir'] : '',
					'debug_log'  => $is_admin && file_exists( $debug_log ) && is_readable( $debug_log ) ? $debug_log : '',
					'has_debug_log' => file_exists( $debug_log ) && is_readable( $debug_log ),
				),
				'settings'  => self::settings_data(),
			)
		);
	}

	/**
	 * لیست قالب‌های نصب‌شده.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function themes( $request ) {
		$themes   = wp_get_themes();
		$active   = get_stylesheet();
		$updates  = get_site_transient( 'update_themes' );
		$response = ( $updates && ! empty( $updates->response ) ) ? $updates->response : array();

		$items = array();

		foreach ( $themes as $stylesheet => $theme ) {
			$parent = $theme->parent();

			$items[] = array(
				'stylesheet'  => $stylesheet,
				'name'        => $theme->get( 'Name' ),
				'version'     => $theme->get( 'Version' ),
				'author'      => wp_strip_all_tags( $theme->get( 'Author' ) ),
				'description' => wp_strip_all_tags( $theme->get( 'Description' ) ),
				'screenshot'  => $theme->get_screenshot(),
				'active'      => $stylesheet === $active,
				'parent'      => $parent ? $parent->get( 'Name' ) : '',
				'update'      => isset( $response[ $stylesheet ]['new_version'] ) ? (string) $response[ $stylesheet ]['new_version'] : '',
			);
		}

		usort(
			$items,
			static function ( $a, $b ) {
				if ( $a['active'] === $b['active'] ) {
					return strcasecmp( $a['name'], $b['name'] );
				}
				return $a['active'] ? -1 : 1;
			}
		);

		return rest_ensure_response(
			array(
				'items' => $items,
				'can_switch' => current_user_can( 'switch_themes' ),
			)
		);
	}

	/**
	 * فعال‌سازی قالب.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function activate_theme( $request ) {
		if ( ! current_user_can( 'switch_themes' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر قالب را ندارید.', 403 );
		}

		$stylesheet = sanitize_text_field( (string) $request->get_param( 'stylesheet' ) );
		$theme      = wp_get_theme( $stylesheet );

		if ( ! $theme->exists() ) {
			return SB_Auth::error( 'sb_not_found', 'قالب پیدا نشد.', 404 );
		}

		switch_theme( $theme->get_stylesheet() );

		SB_Activity::log( 'theme_activated', 'theme', 0, 'قالب فعال شد: ' . $theme->get( 'Name' ) );

		return rest_ensure_response(
			array(
				'ok'    => true,
				'theme' => array(
					'name'       => $theme->get( 'Name' ),
					'stylesheet' => $theme->get_stylesheet(),
				),
			)
		);
	}

	/**
	 * خواندن تنظیمات عمومی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function settings( $request ) {
		return rest_ensure_response( self::settings_data() );
	}

	/**
	 * داده تنظیمات عمومی (فقط خواندنی + چند مورد قابل ویرایش).
	 *
	 * @return array
	 */
	private static function settings_data() {
		$is_admin = current_user_can( 'manage_options' );

		return array(
			'title'            => get_option( 'blogname' ),
			'tagline'          => get_option( 'blogdescription' ),
			'url'              => home_url( '/' ),
			'admin_email'      => $is_admin ? get_option( 'admin_email' ) : '',
			'timezone'         => wp_timezone_string(),
			'date_format'      => get_option( 'date_format' ),
			'time_format'      => get_option( 'time_format' ),
			'start_of_week'    => (int) get_option( 'start_of_week' ),
			'language'         => get_option( 'WPLANG' ) ? get_option( 'WPLANG' ) : 'fa_IR',
			'permalink'        => (string) get_option( 'permalink_structure' ),
			'posts_per_page'   => (int) get_option( 'posts_per_page' ),
			'comments_open'    => (bool) get_option( 'default_comment_status' ) && 'open' === get_option( 'default_comment_status' ),
			'comments_moderation' => (bool) get_option( 'comment_moderation' ),
			'users_can_register'  => (bool) get_option( 'users_can_register' ),
			'default_role'     => (string) get_option( 'default_role' ),
			'front_page'       => 'posts' === get_option( 'show_on_front' ) ? 'posts' : (int) get_option( 'page_on_front' ),
			'front_page_id'    => (int) get_option( 'page_on_front' ),
			'posts_page_id'    => (int) get_option( 'page_for_posts' ),
			// خواندن/نوشتن.
			'blog_public'      => (int) get_option( 'blog_public', 1 ),
			'blog_charset'     => (string) get_option( 'blog_charset' ),
			'show_on_front'    => (string) get_option( 'show_on_front' ),

			// پیوند یکتا.
			'permalink_structure' => (string) get_option( 'permalink_structure' ),
			'category_base'    => (string) get_option( 'category_base' ),
			'tag_base'         => (string) get_option( 'tag_base' ),

			// گفت‌وگو.
			'comment_registration' => (int) get_option( 'comment_registration' ),
			'close_comments_for_old_posts' => (int) get_option( 'close_comments_for_old_posts' ),
			'close_comments_days_old'      => (int) get_option( 'close_comments_days_old', 14 ),
			'comment_order'    => (string) get_option( 'comment_order', 'asc' ),
			'comment_moderation' => (int) get_option( 'comment_moderation' ),

			// رسانه.
			'thumbnail_size_w' => (int) get_option( 'thumbnail_size_w', 150 ),
			'thumbnail_size_h' => (int) get_option( 'thumbnail_size_h', 150 ),
			'medium_size_w'    => (int) get_option( 'medium_size_w', 300 ),
			'medium_size_h'    => (int) get_option( 'medium_size_h', 300 ),
			'large_size_w'     => (int) get_option( 'large_size_w', 1024 ),
			'large_size_h'     => (int) get_option( 'large_size_h', 1024 ),

			// نوشتن.
			'default_category'    => (int) get_option( 'default_category' ),
			'default_post_format' => (string) get_option( 'default_post_format' ),
			'default_ping_status' => (string) get_option( 'default_ping_status', 'open' ),
			'categories'          => array_map(
				static function ( $term ) {
					return array( 'id' => (int) $term->term_id, 'name' => $term->name );
				},
				(array) get_terms( array( 'taxonomy' => 'category', 'hide_empty' => false, 'number' => 300 ) )
			),
			'formats'             => array(
				array( 'value' => '', 'label' => 'استاندارد' ),
				array( 'value' => 'aside', 'label' => 'یادداشت' ),
				array( 'value' => 'gallery', 'label' => 'گالری' ),
				array( 'value' => 'link', 'label' => 'پیوند' ),
				array( 'value' => 'image', 'label' => 'تصویر' ),
				array( 'value' => 'quote', 'label' => 'نقل قول' ),
				array( 'value' => 'status', 'label' => 'وضعیت' ),
				array( 'value' => 'video', 'label' => 'ویدیو' ),
				array( 'value' => 'audio', 'label' => 'صدا' ),
			),

			'editable'         => array(
				'title', 'tagline', 'posts_per_page', 'comments_open', 'users_can_register',
				'default_role', 'front_page_id', 'date_format', 'time_format', 'admin_email',
				'blog_public', 'permalink', 'category_base', 'tag_base',
				'comment_registration', 'close_comments_for_old_posts', 'close_comments_days_old',
				'comment_order', 'comment_moderation',
				'thumbnail_size_w', 'thumbnail_size_h', 'medium_size_w', 'medium_size_h',
				'large_size_w', 'large_size_h',
			),
			'can_edit'         => current_user_can( 'manage_options' ),
			'roles'            => array_map(
				static function ( $role ) {
					return (string) $role['name'];
				},
				array_values( wp_roles()->roles )
			),
			'role_slugs'       => array_keys( wp_roles()->roles ),
		);
	}

	/**
	 * ویرایش محدود تنظیمات عمومی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function save_settings( $request ) {
		if ( ! current_user_can( 'manage_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر تنظیمات را ندارید.', 403 );
		}

		$changes = array();

		if ( $request->has_param( 'title' ) ) {
			$title = sanitize_text_field( (string) $request->get_param( 'title' ) );
			if ( '' !== $title ) {
				update_option( 'blogname', $title );
				$changes[] = 'عنوان سایت';
			}
		}

		if ( $request->has_param( 'tagline' ) ) {
			update_option( 'blogdescription', sanitize_text_field( (string) $request->get_param( 'tagline' ) ) );
			$changes[] = 'توضیح کوتاه';
		}

		if ( $request->has_param( 'admin_email' ) ) {
			$email = sanitize_email( (string) $request->get_param( 'admin_email' ) );

			if ( is_email( $email ) ) {
				update_option( 'admin_email', $email );
				$changes[] = 'ایمیل مدیر';
			}
		}

		if ( $request->has_param( 'posts_per_page' ) ) {
			update_option( 'posts_per_page', max( 1, min( 100, (int) $request->get_param( 'posts_per_page' ) ) ) );
			$changes[] = 'تعداد نوشته در هر صفحه';
		}

		if ( $request->has_param( 'comments_open' ) ) {
			$open = filter_var( $request->get_param( 'comments_open' ), FILTER_VALIDATE_BOOLEAN );
			update_option( 'default_comment_status', $open ? 'open' : 'closed' );
			$changes[] = 'وضعیت پیش‌فرض دیدگاه';
		}

		if ( $request->has_param( 'users_can_register' ) ) {
			update_option( 'users_can_register', filter_var( $request->get_param( 'users_can_register' ), FILTER_VALIDATE_BOOLEAN ) ? 1 : 0 );
			$changes[] = 'ثبت‌نام کاربران';
		}

		if ( $request->has_param( 'default_role' ) ) {
			$role  = sanitize_key( (string) $request->get_param( 'default_role' ) );
			$valid = array_keys( wp_roles()->roles );

			if ( in_array( $role, $valid, true ) ) {
				update_option( 'default_role', $role );
				$changes[] = 'نقش پیش‌فرض';
			}
		}

		if ( $request->has_param( 'front_page_id' ) ) {
			$page_id = (int) $request->get_param( 'front_page_id' );

			if ( $page_id > 0 && 'page' === get_post_type( $page_id ) ) {
				update_option( 'show_on_front', 'page' );
				update_option( 'page_on_front', $page_id );
				$changes[] = 'صفحه اصلی';
			} elseif ( 0 === $page_id ) {
				update_option( 'show_on_front', 'posts' );
				$changes[] = 'صفحه اصلی';
			}
		}

		if ( $request->has_param( 'blog_public' ) ) {
			update_option( 'blog_public', filter_var( $request->get_param( 'blog_public' ), FILTER_VALIDATE_BOOLEAN ) ? 1 : 0 );
			$changes[] = 'دیده‌شدن در موتور جست‌وجو';
		}

		if ( $request->has_param( 'permalink' ) ) {
			$structure = (string) $request->get_param( 'permalink' );
			$allowed   = array( '', '/%postname%/', '/%year%/%monthnum%/%postname%/', '/archives/%post_id%', '/%category%/%postname%/' );

			if ( in_array( $structure, $allowed, true ) ) {
				update_option( 'permalink_structure', $structure );
				$changes[] = 'ساختار پیوند یکتا';
			}
		}

		foreach ( array( 'category_base', 'tag_base' ) as $base_key ) {
			if ( $request->has_param( $base_key ) ) {
				update_option( $base_key, sanitize_title( (string) $request->get_param( $base_key ) ) );
				$changes[] = 'پیشوند نشانی';
			}
		}

		foreach ( array( 'comment_registration', 'close_comments_for_old_posts', 'comment_moderation' ) as $flag ) {
			if ( $request->has_param( $flag ) ) {
				update_option( $flag, filter_var( $request->get_param( $flag ), FILTER_VALIDATE_BOOLEAN ) ? 1 : 0 );
				$changes[] = 'تنظیم گفت‌وگو';
			}
		}

		if ( $request->has_param( 'close_comments_days_old' ) ) {
			update_option( 'close_comments_days_old', max( 0, min( 365, (int) $request->get_param( 'close_comments_days_old' ) ) ) );
			$changes[] = 'بستن دیدگاه قدیمی';
		}

		if ( $request->has_param( 'comment_order' ) ) {
			$order = 'desc' === (string) $request->get_param( 'comment_order' ) ? 'desc' : 'asc';
			update_option( 'comment_order', $order );
			$changes[] = 'ترتیب دیدگاه‌ها';
		}

		if ( $request->has_param( 'default_category' ) ) {
			$cat_id = (int) $request->get_param( 'default_category' );

			if ( $cat_id > 0 && 'category' === get_term( $cat_id )->taxonomy ) {
				update_option( 'default_category', $cat_id );
				$changes[] = 'دسته پیش‌فرض';
			}
		}

		if ( $request->has_param( 'default_post_format' ) ) {
			$format = sanitize_key( (string) $request->get_param( 'default_post_format' ) );
			update_option( 'default_post_format', $format );
			$changes[] = 'قالب پیش‌فرض نوشته';
		}

		if ( $request->has_param( 'default_ping_status' ) ) {
			$ping = 'closed' === (string) $request->get_param( 'default_ping_status' ) ? 'closed' : 'open';
			update_option( 'default_ping_status', $ping );
			$changes[] = 'وضعیت پیوندها';
		}

		foreach ( array( 'thumbnail_size_w', 'thumbnail_size_h', 'medium_size_w', 'medium_size_h', 'large_size_w', 'large_size_h' ) as $size_key ) {
			if ( $request->has_param( $size_key ) ) {
				update_option( $size_key, max( 0, min( 4000, (int) $request->get_param( $size_key ) ) ) );
				$changes[] = 'اندازه تصویرها';
			}
		}

		if ( $changes ) {
			// تغییر ساختار پیوند یکتا نیاز به بازسازی قواعد دارد.
			if ( in_array( 'ساختار پیوند یکتا', $changes, true ) || in_array( 'پیشوند نشانی', $changes, true ) ) {
				SB_Install::queue_rewrite_refresh();
			}

			SB_Activity::log( 'site_settings_updated', 'site', 0, 'تغییر تنظیمات: ' . implode( '، ', $changes ) );
		}

		return rest_ensure_response(
			array(
				'ok'       => true,
				'settings' => self::settings_data(),
				'message'  => $changes ? 'ذخیره شد.' : 'تغییری اعمال نشد.',
			)
		);
	}

	/**
	 * خواندن انتهای لاگ خطا.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function logs( $request ) {
		$path = WP_CONTENT_DIR . '/debug.log';

		if ( ! file_exists( $path ) ) {
			return rest_ensure_response(
				array(
					'available' => false,
					'message'   => 'فایل debug.log وجود ندارد. برای فعال‌سازی، WP_DEBUG_LOG را در wp-config.php روشن کنید.',
					'lines'     => array(),
				)
			);
		}

		if ( ! is_readable( $path ) ) {
			return rest_ensure_response(
				array(
					'available' => false,
					'message'   => 'فایل لاگ قابل خواندن نیست (دسترسی فایل).',
					'lines'     => array(),
				)
			);
		}

		$limit = (int) $request->get_param( 'lines' );
		$limit = $limit > 0 ? min( 400, $limit ) : 120;

		$size  = (int) @filesize( $path );
		$handle = @fopen( $path, 'rb' );

		if ( ! $handle ) {
			return rest_ensure_response( array( 'available' => false, 'message' => 'باز کردن لاگ ممکن نشد.', 'lines' => array() ) );
		}

		// خواندن انتهای فایل (حداکثر ۵۱۲ کیلوبایت).
		$read = min( $size, 512 * KB_IN_BYTES );
		@fseek( $handle, -$read, SEEK_END );
		$content = (string) fread( $handle, $read );
		fclose( $handle );

		$all   = preg_split( '/\r\n|\n|\r/', $content );
		$out   = array();
		$found = array_slice( $all, max( 0, count( $all ) - $limit ) );

		foreach ( $found as $line ) {
			$line = trim( $line );
			if ( '' === $line ) {
				continue;
			}
			$level = 'info';
			if ( false !== stripos( $line, 'fatal' ) ) {
				$level = 'error';
			} elseif ( false !== stripos( $line, 'warning' ) ) {
				$level = 'warn';
			} elseif ( false !== stripos( $line, 'notice' ) || false !== stripos( $line, 'deprecated' ) ) {
				$level = 'notice';
			}
			$out[] = array( 'text' => $line, 'level' => $level );
		}

		return rest_ensure_response(
			array(
				'available' => true,
				'size'      => $size,
				'modified'  => gmdate( 'c', (int) @filemtime( $path ) ),
				'truncated' => $size > $read,
				'lines'     => array_reverse( $out ),
			)
		);
	}

	/**
	 * پاک کردن لاگ خطا.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function clear_logs( $request ) {
		$path = WP_CONTENT_DIR . '/debug.log';

		if ( file_exists( $path ) && is_writable( $path ) ) {
			@file_put_contents( $path, '' );
			SB_Activity::log( 'debug_log_cleared', 'site', 0, 'لاگ خطا خالی شد' );
		}

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * تعداد بروزرسانی قالب‌ها.
	 *
	 * @return int
	 */
	private static function theme_updates() {
		$updates = get_site_transient( 'update_themes' );
		return ( $updates && ! empty( $updates->response ) ) ? count( $updates->response ) : 0;
	}
}
