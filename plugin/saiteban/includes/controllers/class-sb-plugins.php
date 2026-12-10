<?php
/**
 * مدیریت افزونه‌ها از اپ.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * نصب، فعال‌سازی، غیرفعال‌سازی و حذف افزونه.
 */
class SB_Plugins {

	/**
	 * فایل خود افزونه (قابل حذف نیست).
	 */
	const SELF_BASENAME = 'saiteban/saiteban.php';

	/**
	 * اعتبارسنجی نام فایل افزونه.
	 *
	 * @param string $file نام فایل.
	 * @return string فایل معتبر یا رشته خالی.
	 */
	private static function valid_file( $file ) {
		$file = (string) $file;
		$file = str_replace( '\\', '/', $file );

		if ( preg_match( '#^[A-Za-z0-9._\-]+(/[A-Za-z0-9._\-]+)?\.php$#', $file ) ) {
			return $file;
		}

		return '';
	}

	/**
	 * بارگذاری توابع لازم وردپرس.
	 */
	private static function load() {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/misc.php';
		require_once ABSPATH . 'wp-admin/includes/update.php';
	}

	/**
	 * لیست افزونه‌های نصب‌شده.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		self::load();
		wp_update_plugins();

		$all     = get_plugins();
		$updates = get_site_transient( 'update_plugins' );
		$update  = ( $updates && ! empty( $updates->response ) ) ? $updates->response : array();

		$search = strtolower( trim( (string) $request->get_param( 'search' ) ) );
		$only   = (string) $request->get_param( 'filter' );

		$items = array();

		foreach ( $all as $file => $data ) {
			$is_active = is_plugin_active( $file );
			$has_update = isset( $update[ $file ] );

			$item = array(
				'file'        => $file,
				'slug'        => dirname( $file ) === '.' ? basename( $file, '.php' ) : dirname( $file ),
				'name'        => $data['Name'],
				'version'     => $data['Version'],
				'author'      => wp_strip_all_tags( $data['Author'] ),
				'description' => wp_strip_all_tags( $data['Description'] ),
				'active'      => (bool) $is_active,
				'is_self'     => self::SELF_BASENAME === $file,
				'update'      => $has_update ? (string) $update[ $file ]->new_version : '',
				'requires_php'=> isset( $data['RequiresPHP'] ) ? $data['RequiresPHP'] : '',
				'requires_wp' => isset( $data['RequiresWP'] ) ? $data['RequiresWP'] : '',
			);

			if ( 'active' === $only && ! $is_active ) {
				continue;
			}
			if ( 'inactive' === $only && $is_active ) {
				continue;
			}
			if ( 'updates' === $only && ! $has_update ) {
				continue;
			}

			if ( '' !== $search ) {
				$haystack = strtolower( $item['name'] . ' ' . $item['slug'] . ' ' . $item['description'] );
				if ( false === strpos( $haystack, $search ) ) {
					continue;
				}
			}

			$items[] = $item;
		}

		// فعال‌ها اول.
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
				'items'      => $items,
				'total'      => count( $items ),
				'active'     => count( array_filter( $items, static function ( $row ) { return $row['active']; } ) ),
				'updates'    => count( $update ),
				'can_install'=> current_user_can( 'install_plugins' ),
				'can_delete' => current_user_can( 'delete_plugins' ),
			)
		);
	}

	/**
	 * فعال‌سازی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function activate( $request ) {
		self::load();

		$file = self::valid_file( (string) $request->get_param( 'file' ) );

		if ( '' === $file || ! file_exists( WP_PLUGIN_DIR . '/' . $file ) ) {
			return SB_Auth::error( 'sb_not_found', 'افزونه پیدا نشد.', 404 );
		}

		if ( ! current_user_can( 'activate_plugins' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه فعال‌سازی افزونه را ندارید.', 403 );
		}

		$result = activate_plugin( $file, '', false, true );

		if ( is_wp_error( $result ) ) {
			return SB_Auth::error( 'sb_activate_failed', $result->get_error_message(), 400 );
		}

		SB_Activity::log( 'plugin_activated', 'plugin', 0, 'افزونه فعال شد: ' . $file );

		return rest_ensure_response( array( 'ok' => true, 'active' => true ) );
	}

	/**
	 * غیرفعال‌سازی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function deactivate( $request ) {
		self::load();

		$file = self::valid_file( (string) $request->get_param( 'file' ) );

		if ( '' === $file || ! file_exists( WP_PLUGIN_DIR . '/' . $file ) ) {
			return SB_Auth::error( 'sb_not_found', 'افزونه پیدا نشد.', 404 );
		}

		if ( self::SELF_BASENAME === $file ) {
			return SB_Auth::error( 'sb_self_plugin', 'افزونه سایت‌بان را از داخل خودش نمی‌توانید غیرفعال کنید.', 400 );
		}

		if ( ! current_user_can( 'activate_plugins' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه غیرفعال‌سازی افزونه را ندارید.', 403 );
		}

		deactivate_plugins( array( $file ), true );

		SB_Activity::log( 'plugin_deactivated', 'plugin', 0, 'افزونه غیرفعال شد: ' . $file );

		return rest_ensure_response( array( 'ok' => true, 'active' => false ) );
	}

	/**
	 * حذف افزونه (فقط غیرفعال).
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function destroy( $request ) {
		self::load();

		$file = self::valid_file( (string) $request->get_param( 'file' ) );

		if ( '' === $file || ! file_exists( WP_PLUGIN_DIR . '/' . $file ) ) {
			return SB_Auth::error( 'sb_not_found', 'افزونه پیدا نشد.', 404 );
		}

		if ( self::SELF_BASENAME === $file ) {
			return SB_Auth::error( 'sb_self_plugin', 'افزونه سایت‌بان را از داخل خودش نمی‌توانید حذف کنید.', 400 );
		}

		if ( is_plugin_active( $file ) ) {
			return SB_Auth::error( 'sb_plugin_active', 'اول افزونه را غیرفعال کنید، بعد حذف.', 400 );
		}

		if ( ! current_user_can( 'delete_plugins' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه حذف افزونه را ندارید.', 403 );
		}

		$result = delete_plugins( array( $file ) );

		if ( is_wp_error( $result ) ) {
			return SB_Auth::error( 'sb_delete_failed', $result->get_error_message(), 400 );
		}

		SB_Activity::log( 'plugin_deleted', 'plugin', 0, 'افزونه حذف شد: ' . $file );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * جست‌وجو در مخزن وردپرس.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function search( $request ) {
		self::load();
		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';

		$query = sanitize_text_field( (string) $request->get_param( 'q' ) );

		if ( strlen( $query ) < 2 ) {
			return rest_ensure_response( array( 'items' => array() ) );
		}

		$api = plugins_api(
			'query_plugins',
			array(
				'search'   => $query,
				'per_page' => 12,
				'page'     => 1,
				'fields'   => array(
					'short_description' => true,
					'icons'             => true,
					'active_installs'   => true,
					'rating'            => true,
				),
			)
		);

		if ( is_wp_error( $api ) ) {
			return SB_Auth::error( 'sb_catalog_unavailable', 'دسترسی به مخزن وردپرس ممکن نشد: ' . $api->get_error_message(), 400 );
		}

		$installed = get_plugins();
		$slugs     = array();

		foreach ( array_keys( $installed ) as $file ) {
			$slugs[] = dirname( $file ) === '.' ? basename( $file, '.php' ) : dirname( $file );
		}

		$items = array();

		foreach ( (array) $api->plugins as $plugin ) {
			$slug = isset( $plugin->slug ) ? (string) $plugin->slug : '';

			if ( '' === $slug ) {
				continue;
			}

			$items[] = array(
				'slug'        => $slug,
				'name'        => wp_strip_all_tags( $plugin->name ),
				'author'      => isset( $plugin->author ) ? wp_strip_all_tags( $plugin->author ) : '',
				'description' => wp_strip_all_tags( isset( $plugin->short_description ) ? $plugin->short_description : '' ),
				'rating'      => isset( $plugin->rating ) ? (int) $plugin->rating : 0,
				'installs'    => isset( $plugin->active_installs ) ? (int) $plugin->active_installs : 0,
				'icon'        => isset( $plugin->icons['1x'] ) ? $plugin->icons['1x'] : '',
				'installed'   => in_array( $slug, $slugs, true ),
			);
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * نصب از مخزن وردپرس.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function install( $request ) {
		self::load();
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';
		require_once ABSPATH . 'wp-admin/includes/plugin-install.php';

		if ( ! current_user_can( 'install_plugins' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه نصب افزونه را ندارید.', 403 );
		}

		$slug = strtolower( (string) $request->get_param( 'slug' ) );

		if ( ! preg_match( '/^[a-z0-9][a-z0-9-]{1,70}$/', $slug ) ) {
			return SB_Auth::error( 'sb_bad_slug', 'نامک افزونه معتبر نیست.', 400 );
		}

		$source = self::download_url( $slug );

		if ( is_wp_error( $source ) ) {
			return $source;
		}

		$skin     = new Automatic_Upgrader_Skin();
		$upgrader = new Plugin_Upgrader( $skin );
		$result   = $upgrader->install( $source );

		if ( is_wp_error( $result ) ) {
			return SB_Auth::error( 'sb_install_failed', $result->get_error_message(), 500 );
		}

		if ( true !== $result ) {
			$messages = $skin->get_upgrade_messages();
			return SB_Auth::error( 'sb_install_failed', implode( ' ', array_map( 'wp_strip_all_tags', (array) $messages ) ) ?: 'نصب انجام نشد.', 500 );
		}

		$file    = (string) $upgrader->plugin_info();
		$active  = filter_var( $request->get_param( 'activate' ), FILTER_VALIDATE_BOOLEAN );
		$message = 'افزونه نصب شد.';

		if ( $active && $file ) {
			$activated = activate_plugin( $file, '', false, true );
			if ( is_wp_error( $activated ) ) {
				$message = 'نصب شد ولی فعال‌سازی ناموفق بود: ' . $activated->get_error_message();
			} else {
				$message = 'نصب و فعال شد.';
			}
		}

		SB_Activity::log( 'plugin_installed', 'plugin', 0, 'افزونه نصب شد: ' . $slug );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'file'    => $file,
				'active'  => $file ? is_plugin_active( $file ) : false,
				'message' => $message,
			)
		);
	}

	/**
	 * نصب از فایل zip.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function upload( $request ) {
		self::load();
		require_once ABSPATH . 'wp-admin/includes/class-wp-upgrader.php';

		if ( ! current_user_can( 'install_plugins' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه نصب افزونه را ندارید.', 403 );
		}

		$files = $request->get_file_params();

		if ( empty( $files['file'] ) || ! empty( $files['file']['error'] ) ) {
			return SB_Auth::error( 'sb_no_file', 'فایل zip ارسال نشده است.', 400 );
		}

		$name = isset( $files['file']['name'] ) ? (string) $files['file']['name'] : '';

		if ( '.zip' !== strtolower( substr( $name, -4 ) ) ) {
			return SB_Auth::error( 'sb_bad_type', 'فقط فایل zip مجاز است.', 400 );
		}

		$max_mb = max( 1, (int) SB_Settings::get( 'max_upload_mb', 16 ) );
		if ( $files['file']['size'] > $max_mb * 4 * MB_IN_BYTES ) {
			return SB_Auth::error( 'sb_too_large', 'حجم فایل بیشتر از حد مجاز است.', 400 );
		}

		$overrides = array(
			'test_form' => false,
			'test_type' => false,
			'mimes'     => array( 'zip' => 'application/zip' ),
		);

		$uploaded = wp_handle_upload( $files['file'], $overrides );

		if ( isset( $uploaded['error'] ) ) {
			return SB_Auth::error( 'sb_upload_failed', $uploaded['error'], 400 );
		}

		$skin     = new Automatic_Upgrader_Skin();
		$upgrader = new Plugin_Upgrader( $skin );
		$result   = $upgrader->install( $uploaded['file'] );

		if ( ! empty( $uploaded['file'] ) && file_exists( $uploaded['file'] ) ) {
			@unlink( $uploaded['file'] );
		}

		if ( is_wp_error( $result ) ) {
			return SB_Auth::error( 'sb_install_failed', $result->get_error_message(), 500 );
		}

		if ( true !== $result ) {
			return SB_Auth::error( 'sb_install_failed', 'فایل نصب نشد؛ ساختار zip را بررسی کنید.', 500 );
		}

		$file = (string) $upgrader->plugin_info();

		SB_Activity::log( 'plugin_uploaded', 'plugin', 0, 'افزونه از فایل نصب شد: ' . $name );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'file'    => $file,
				'message' => 'افزونه نصب شد.',
			)
		);
	}

	/**
	 * دریافت لینک دانلود افزونه از مخزن.
	 *
	 * @param string $slug نامک.
	 * @return string|WP_Error
	 */
	private static function download_url( $slug ) {
		$info = plugins_api( 'plugin_information', array( 'slug' => $slug, 'fields' => array( 'sections' => false ) ) );

		if ( ! is_wp_error( $info ) && ! empty( $info->download_link ) ) {
			return (string) $info->download_link;
		}

		// جایگزین: آدرس مستقیم مخزن.
		$url = 'https://downloads.wordpress.org/plugin/' . $slug . '.zip';

		$probe = wp_remote_head( $url, array( 'timeout' => 10 ) );

		if ( is_wp_error( $probe ) ) {
			return SB_Auth::error( 'sb_catalog_unavailable', 'دسترسی به مخزن وردپرس ممکن نشد.', 400 );
		}

		$code = (int) wp_remote_retrieve_response_code( $probe );

		if ( $code < 200 || $code >= 400 ) {
			return SB_Auth::error( 'sb_not_found', 'افزونه‌ای با این نامک در مخزن وردپرس پیدا نشد.', 404 );
		}

		return $url;
	}
}
