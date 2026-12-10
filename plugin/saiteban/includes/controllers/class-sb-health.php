<?php
/**
 * سلامت سایت، بروزرسانی‌ها، کش، نگهداری و لاگ‌ها.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر سلامت.
 */
class SB_Health {

	/**
	 * نمای کامل سلامت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		$snapshot = self::snapshot();
		$snapshot['activity'] = current_user_can( 'manage_options' ) ? SB_Activity::recent( 1, 12 ) : null;

		return rest_ensure_response( $snapshot );
	}

	/**
	 * داده سلامت (مشترک با داشبورد).
	 *
	 * @return array
	 */
	public static function snapshot() {
		$core = get_site_transient( 'update_core' );
		$core_update = '';
		if ( $core && ! empty( $core->updates ) && 'upgrade' === $core->updates[0]->response ) {
			$core_update = $core->updates[0]->current;
		}

		$plugin_updates = get_site_transient( 'update_plugins' );
		$theme_updates  = get_site_transient( 'update_themes' );

		$ssl = get_option( 'saiteban_ssl_info', array() );

		$free  = @disk_free_space( ABSPATH );
		$total = @disk_total_space( ABSPATH );

		$checks = array();

		if ( version_compare( PHP_VERSION, '8.0', '<' ) ) {
			$checks[] = array(
				'level'   => 'warn',
				'label'   => 'نسخه PHP',
				'message' => 'نسخه PHP پایین‌تر از ۸ است.',
			);
		}

		if ( defined( 'WP_DEBUG' ) && WP_DEBUG ) {
			$checks[] = array(
				'level'   => 'warn',
				'label'   => 'حالت اشکال‌زدایی',
				'message' => 'WP_DEBUG فعال است؛ روی سایت زنده توصیه نمی‌شود.',
			);
		}

		if ( ! defined( 'DISALLOW_FILE_EDIT' ) || ! DISALLOW_FILE_EDIT ) {
			$checks[] = array(
				'level'   => 'info',
				'label'   => 'ویرایشگر فایل',
				'message' => 'ویرایش فایل از پیشخوان وردپرس باز است.',
			);
		}

		if ( 'https' !== wp_parse_url( home_url(), PHP_URL_SCHEME ) ) {
			$checks[] = array(
				'level'   => 'error',
				'label'   => 'SSL',
				'message' => 'سایت روی HTTP اجرا می‌شود.',
			);
		}

		if ( ! empty( $ssl['days'] ) && (int) $ssl['days'] <= 14 ) {
			$checks[] = array(
				'level'   => 'warn',
				'label'   => 'انقضای SSL',
				'message' => sprintf( '%d روز تا انقضا', (int) $ssl['days'] ),
			);
		}

		$problems = 0;
		foreach ( $checks as $check ) {
			if ( 'error' === $check['level'] ) {
				$problems += 2;
			} elseif ( 'warn' === $check['level'] ) {
				$problems += 1;
			}
		}

		$score = max( 0, 100 - ( $problems * 8 ) );

		return array(
			'score'    => $score,
			'checks'   => $checks,
			'core'     => array(
				'version'    => get_bloginfo( 'version' ),
				'update'     => $core_update,
				'needs_update' => (bool) $core_update,
			),
			'php'      => array(
				'version'     => PHP_VERSION,
				'limit'       => ini_get( 'memory_limit' ),
				'max_upload'  => ini_get( 'upload_max_filesize' ),
				'timezone'    => wp_timezone_string(),
				'server'      => isset( $_SERVER['SERVER_SOFTWARE'] ) ? sanitize_text_field( wp_unslash( $_SERVER['SERVER_SOFTWARE'] ) ) : '',
			),
			'database' => array(
				'version' => self::db_version(),
				'size'    => self::db_size(),
			),
			'disk'     => array(
				'free'    => $free ? (int) $free : 0,
				'total'   => $total ? (int) $total : 0,
				'percent' => ( $free && $total ) ? (int) round( ( $free / $total ) * 100 ) : null,
			),
			'ssl'      => array(
				'days'    => isset( $ssl['days'] ) ? $ssl['days'] : null,
				'enabled' => 'https' === wp_parse_url( home_url(), PHP_URL_SCHEME ),
			),
			'updates'  => array(
				'plugins' => ( $plugin_updates && ! empty( $plugin_updates->response ) ) ? count( $plugin_updates->response ) : 0,
				'themes'  => ( $theme_updates && ! empty( $theme_updates->response ) ) ? count( $theme_updates->response ) : 0,
				'core'    => $core_update ? 1 : 0,
			),
			'maintenance' => file_exists( ABSPATH . '.maintenance' ),
			'debug'    => array(
				'wp_debug'   => defined( 'WP_DEBUG' ) && WP_DEBUG,
				'file_edit'  => ! defined( 'DISALLOW_FILE_EDIT' ) || ! DISALLOW_FILE_EDIT,
				'permalinks' => (bool) get_option( 'permalink_structure' ),
			),
			'cron'     => array(
				'disabled'    => defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON,
				'next'        => wp_next_scheduled( 'wp_version_check' ),
				'late'        => self::cron_late_count(),
			),
		);
	}

	/**
	 * تعداد رویدادهای کرون عقب‌افتاده.
	 *
	 * @return int
	 */
	private static function cron_late_count() {
		$cron = _get_cron_array();
		if ( ! is_array( $cron ) ) {
			return 0;
		}

		$late = 0;
		foreach ( $cron as $timestamp => $hooks ) {
			if ( $timestamp < time() - ( 2 * HOUR_IN_SECONDS ) ) {
				$late++;
			}
		}
		return $late;
	}

	/**
	 * نسخه سرور دیتابیس.
	 *
	 * @return string
	 */
	private static function db_version() {
		global $wpdb;
		return method_exists( $wpdb, 'db_version' ) ? (string) $wpdb->db_version() : '';
	}

	/**
	 * حجم پایگاه داده.
	 *
	 * @return int
	 */
	private static function db_size() {
		global $wpdb;

		$size = $wpdb->get_var(
			$wpdb->prepare(
				'SELECT SUM(data_length + index_length) FROM information_schema.TABLES WHERE table_schema = %s',
				DB_NAME
			)
		);

		return $size ? (int) $size : 0;
	}

	/**
	 * لیست بروزرسانی‌های موجود.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function updates( $request ) {
		require_once ABSPATH . 'wp-admin/includes/update.php';
		require_once ABSPATH . 'wp-admin/includes/plugin.php';

		wp_update_plugins();
		wp_update_themes();

		$plugins_t = get_site_transient( 'update_plugins' );
		$themes_t  = get_site_transient( 'update_themes' );
		$core_t    = get_site_transient( 'update_core' );

		$plugins = array();
		$current = get_plugins();

		if ( $plugins_t && ! empty( $plugins_t->response ) ) {
			foreach ( $plugins_t->response as $file => $info ) {
				$data = isset( $current[ $file ] ) ? $current[ $file ] : array();
				$plugins[] = array(
					'file'    => $file,
					'slug'    => isset( $info->slug ) ? $info->slug : dirname( $file ),
					'name'    => isset( $data['Name'] ) ? $data['Name'] : $file,
					'current' => isset( $data['Version'] ) ? $data['Version'] : '',
					'new'     => isset( $info->new_version ) ? $info->new_version : '',
					'active'  => is_plugin_active( $file ),
				);
			}
		}

		$themes = array();
		$installed_themes = wp_get_themes();

		if ( $themes_t && ! empty( $themes_t->response ) ) {
			foreach ( $themes_t->response as $slug => $info ) {
				$themes[] = array(
					'slug'    => $slug,
					'name'    => isset( $installed_themes[ $slug ] ) ? $installed_themes[ $slug ]->get( 'Name' ) : $slug,
					'current' => isset( $info['version'] ) ? $info['version'] : '',
					'new'     => isset( $info['new_version'] ) ? $info['new_version'] : '',
				);
			}
		}

		$core = array();
		if ( $core_t && ! empty( $core_t->updates ) && 'upgrade' === $core_t->updates[0]->response ) {
			$core = array(
				'current' => get_bloginfo( 'version' ),
				'new'     => $core_t->updates[0]->current,
			);
		}

		return rest_ensure_response(
			array(
				'core'    => $core,
				'plugins' => $plugins,
				'themes'  => $themes,
				'total'   => count( $plugins ) + count( $themes ) + ( $core ? 1 : 0 ),
				'backup_enabled' => (bool) SB_Settings::get( 'backup_before_update', 1 ),
			)
		);
	}

	/**
	 * اجرای بروزرسانی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function apply_update( $request ) {
		$kind = (string) $request->get_param( 'kind' );
		$slug = (string) $request->get_param( 'slug' );

		if ( ! in_array( $kind, array( 'plugin', 'theme', 'core' ), true ) ) {
			return SB_Auth::error( 'sb_bad_kind', 'نوع بروزرسانی نامعتبر است.', 400 );
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
		require_once ABSPATH . 'wp-admin/includes/update.php';
		require_once ABSPATH . 'wp-admin/includes/plugin.php';

		$backup = null;
		if ( SB_Settings::get( 'backup_before_update', 1 ) && 'core' !== $kind ) {
			$backup = self::backup( $kind, $slug );
		}

		$skin     = new Automatic_Upgrader_Skin();
		$messages = array();

		if ( 'plugin' === $kind ) {
			$upgrader = new Plugin_Upgrader( $skin );
			$result   = $upgrader->upgrade( $slug );
		} elseif ( 'theme' === $kind ) {
			$upgrader = new Theme_Upgrader( $skin );
			$result   = $upgrader->upgrade( $slug );
		} else {
			$upgrader = new Core_Upgrader( $skin );
			$result   = $upgrader->upgrade( isset( $GLOBALS['wp_version'] ) ? $GLOBALS['wp_version'] : get_bloginfo( 'version' ) );
			$slug     = 'core';
		}

		if ( empty( $result ) || is_wp_error( $result ) || true !== $result ) {
			$error = is_wp_error( $result ) ? $result->get_error_message() : 'بروزرسانی ناموفق بود.';
			return SB_Auth::error( 'sb_update_failed', $error, 500 );
		}

		foreach ( (array) $skin->get_upgrade_messages() as $message ) {
			$messages[] = wp_strip_all_tags( (string) $message );
		}

		wp_update_plugins();
		wp_update_themes();

		SB_Activity::log( 'update_applied', $kind, 0, sprintf( 'بروزرسانی %s انجام شد: %s', $kind, $slug ) );

		return rest_ensure_response(
			array(
				'ok'       => true,
				'kind'     => $kind,
				'slug'     => $slug,
				'messages' => array_slice( $messages, -4 ),
				'backup'   => is_array( $backup ) ? $backup : null,
			)
		);
	}

	/**
	 * پشتیبان‌گیری از پوشه افزونه یا قالب.
	 *
	 * @param string $kind plugin|theme.
	 * @param string $slug نام.
	 * @return array|WP_Error
	 */
	public static function backup( $kind, $slug ) {
		if ( ! class_exists( 'ZipArchive' ) ) {
			return new WP_Error( 'sb_zip', 'پسوند Zip روی این هاست فعال نیست.' );
		}

		$base = 'plugin' === $kind ? WP_PLUGIN_DIR : get_theme_root();
		$path = 'plugin' === $kind ? WP_PLUGIN_DIR . '/' . $slug : get_theme_root() . '/' . $slug;

		if ( ! is_dir( $path ) || 0 !== strpos( realpath( $path ), realpath( $base ) ) ) {
			return new WP_Error( 'sb_bad_path', 'مسیر بروزرسانی معتبر نیست.' );
		}

		$dir = self::backup_dir();

		$zip_path = $dir . '/' . sanitize_file_name( $kind . '-' . $slug . '-' . gmdate( 'Ymd-His' ) ) . '.zip';

		$zip = new ZipArchive();
		if ( true !== $zip->open( $zip_path, ZipArchive::CREATE | ZipArchive::OVERWRITE ) ) {
			return new WP_Error( 'sb_zip_open', 'ساخت فایل پشتیبان ممکن نشد.' );
		}

		$files  = 0;
		$bytes  = 0;
		$limit  = 150 * MB_IN_BYTES;

		try {
			$iterator = new RecursiveIteratorIterator(
				new RecursiveDirectoryIterator( $path, FilesystemIterator::SKIP_DOTS ),
				RecursiveIteratorIterator::LEAVES_ONLY
			);
		} catch ( Exception $e ) {
			return new WP_Error( 'sb_backup_read', 'خواندن پوشه برای پشتیبان‌گیری ممکن نشد.' );
		}

		foreach ( $iterator as $file ) {
			if ( $file->isDir() ) {
				continue;
			}

			$size = $file->getSize();
			$bytes += $size;

			if ( $files > 8000 || $bytes > $limit ) {
				$zip->close();
				@unlink( $zip_path );
				return new WP_Error( 'sb_backup_too_big', 'حجم پوشه برای پشتیبان‌گیری در این حالت زیاد است.' );
			}

			$zip->addFile( $file->getPathname(), substr( $file->getPathname(), strlen( $path ) + 1 ) );
			$files++;
		}

		$zip->close();

		SB_Activity::log( 'backup_created', 'backup', 0, 'پشتیبان قبل از بروزرسانی: ' . basename( $zip_path ) );

		return array(
			'file'  => basename( $zip_path ),
			'bytes' => (int) @filesize( $zip_path ),
			'files' => $files,
		);
	}

	/**
	 * پوشه پشتیبان.
	 *
	 * @return string
	 */
	private static function backup_dir() {
		$upload = wp_upload_dir();
		$dir    = trailingslashit( $upload['basedir'] ) . 'saiteban-backups';

		if ( ! is_dir( $dir ) ) {
			wp_mkdir_p( $dir );
		}

		if ( ! is_dir( $dir ) ) {
			$dir = trailingslashit( WP_CONTENT_DIR ) . 'saiteban-backups';
			wp_mkdir_p( $dir );
		}

		return $dir;
	}

	/**
	 * لیست پشتیبان‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function backups( $request ) {
		$dir  = self::backup_dir();
		$out  = array();
		$glob = glob( $dir . '/*.zip' );

		if ( is_array( $glob ) ) {
			rsort( $glob );
			foreach ( array_slice( $glob, 0, 30 ) as $file ) {
				$out[] = array(
					'file' => basename( $file ),
					'size' => (int) @filesize( $file ),
					'date' => gmdate( 'c', (int) @filemtime( $file ) ),
				);
			}
		}

		return rest_ensure_response( array( 'items' => $out ) );
	}

	/**
	 * پاک‌سازی کش.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function clear_cache( $request ) {
		$target = (string) $request->get_param( 'target' );
		$target = in_array( $target, array( 'auto', 'object', 'page', 'all' ), true ) ? $target : 'all';
		$done   = array();

		if ( in_array( $target, array( 'object', 'all' ), true ) ) {
			wp_cache_flush();
			$done[] = 'کش آبجکت';
		}

		if ( in_array( $target, array( 'page', 'all', 'auto' ), true ) ) {
			if ( function_exists( 'rocket_clean_domain' ) ) {
				rocket_clean_domain();
				$done[] = 'WP Rocket';
			}

			if ( has_action( 'litespeed_purge_all' ) ) {
				do_action( 'litespeed_purge_all' );
				$done[] = 'LiteSpeed';
			}

			if ( function_exists( 'w3tc_flush_all' ) ) {
				w3tc_flush_all();
				$done[] = 'W3 Total Cache';
			}

			if ( function_exists( 'wp_cache_clear_cache' ) ) {
				wp_cache_clear_cache();
				$done[] = 'WP Super Cache';
			}

			if ( function_exists( 'autoptimizeCache' ) && method_exists( 'autoptimizeCache', 'clearall' ) ) {
				autoptimizeCache::clearall();
				$done[] = 'Autoptimize';
			}

			if ( class_exists( '\Elementor\Plugin' ) ) {
				do_action( 'elementor/core/files/clear_cache' );
				$done[] = 'المنتور';
			}
		}

		if ( empty( $done ) ) {
			$done[] = 'کش آبجکت';
			wp_cache_flush();
		}

		SB_Activity::log( 'cache_cleared', 'cache', 0, 'پاک‌سازی کش: ' . implode( '، ', $done ) );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'cleared' => $done,
			)
		);
	}

	/**
	 * حالت تعمیرات.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function maintenance( $request ) {
		$enable = filter_var( $request->get_param( 'enabled' ), FILTER_VALIDATE_BOOLEAN );
		$file   = ABSPATH . '.maintenance';

		if ( $enable ) {
			$content = "<?php\n\$upgrading = " . time() . ";\n";
			if ( false === @file_put_contents( $file, $content ) ) {
				return SB_Auth::error( 'sb_write_failed', 'ساخت فایل تعمیرات ممکن نشد (دسترسی نوشتن).', 500 );
			}
		} else {
			if ( file_exists( $file ) ) {
				@unlink( $file );
			}
		}

		SB_Activity::log( $enable ? 'maintenance_on' : 'maintenance_off', 'site', 0, $enable ? 'حالت تعمیرات روشن شد' : 'حالت تعمیرات خاموش شد' );

		return rest_ensure_response(
			array(
				'ok'          => true,
				'maintenance' => file_exists( $file ),
			)
		);
	}

	/**
	 * گزارش فعالیت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function activity( $request ) {
		$paging = SB_REST::pagination( $request, 30, 100 );
		$data   = SB_Activity::recent( $paging['page'], $paging['per_page'] );

		return rest_ensure_response( $data );
	}

	/**
	 * لاگ ورودها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function logins( $request ) {
		global $wpdb;

		$paging = SB_REST::pagination( $request, 30, 100 );
		$table  = SB_Install::table( 'logins' );

		$rows = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$table} ORDER BY id DESC LIMIT %d OFFSET %d", $paging['per_page'], $paging['offset'] ),
			ARRAY_A
		);

		$total    = (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table}" );
		$failed   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(id) FROM {$table} WHERE success = 0 AND created_at > %s", gmdate( 'Y-m-d H:i:s', time() - DAY_IN_SECONDS ) ) );
		$blocked  = SB_Settings::blocked_ips();

		$items = array();
		foreach ( (array) $rows as $row ) {
			$items[] = array(
				'id'        => (int) $row['id'],
				'ip'        => $row['ip'],
				'username'  => $row['username'],
				'success'   => (int) $row['success'] === 1,
				'agent'     => $row['user_agent'],
				'date'      => $row['created_at'],
				'is_blocked' => in_array( $row['ip'], $blocked, true ),
			);
		}

		return rest_ensure_response(
			array(
				'items'         => $items,
				'total'         => $total,
				'failed_24h'    => $failed,
				'blocked_ips'   => $blocked,
				'pages'         => (int) ceil( $total / $paging['per_page'] ),
				'guard'         => SB_Settings::get( 'login_guard', array() ),
			)
		);
	}

	/**
	 * مسدود/آزاد کردن IP.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function block_ip( $request ) {
		$ip    = trim( (string) $request->get_param( 'ip' ) );
		$block = filter_var( $request->get_param( 'block' ), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE );

		if ( ! filter_var( $ip, FILTER_VALIDATE_IP ) ) {
			return SB_Auth::error( 'sb_bad_ip', 'آدرس IP معتبر نیست.', 400 );
		}

		$ips = SB_Settings::set_blocked_ip( $ip, null === $block ? true : $block );

		SB_Activity::log( 'ip_' . ( $block ? 'blocked' : 'unblocked' ), 'ip', 0, 'تغییر وضعیت IP: ' . $ip );

		return rest_ensure_response( array( 'ok' => true, 'blocked_ips' => $ips ) );
	}
}
