<?php
/**
 * ثبت مسیرهای REST و احراز هویت مشترک.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * جدول مسیرها.
 */
class SB_REST {

	/**
	 * ثبت همه مسیرها.
	 */
	public static function register_routes() {
		$public = '__return_true';

		register_rest_route(
			SAITEBAN_REST_NS,
			'/ping',
			array(
				'methods'             => 'GET',
				'callback'            => array( __CLASS__, 'ping' ),
				'permission_callback' => $public,
			)
		);

		register_rest_route(
			SAITEBAN_REST_NS,
			'/pair',
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'pair' ),
				'permission_callback' => $public,
			)
		);

		$routes = array(
			// نشست.
			array( 'GET', '/me', array( __CLASS__, 'me' ), 'read' ),
			array( 'POST', '/logout', array( __CLASS__, 'logout' ), 'read' ),
			array( 'GET', '/dashboard', array( __CLASS__, 'dashboard' ), 'read' ),

			// محتوا.
			array( 'GET', '/posts', array( 'SB_Content', 'index' ), 'read', 'content' ),
			array( 'GET', '/posts/(?P<id>\d+)', array( 'SB_Content', 'show' ), 'read', 'content' ),
			array( 'POST', '/posts', array( 'SB_Content', 'store' ), 'write', 'content' ),
			array( 'PUT', '/posts/(?P<id>\d+)', array( 'SB_Content', 'update' ), 'write', 'content' ),
			array( 'DELETE', '/posts/(?P<id>\d+)', array( 'SB_Content', 'destroy' ), 'write', 'content' ),
			array( 'POST', '/posts/(?P<id>\d+)/restore', array( 'SB_Content', 'restore' ), 'write', 'content' ),
			array( 'GET', '/posts/(?P<id>\d+)/revisions', array( 'SB_Content', 'revisions' ), 'read', 'content' ),
			array( 'POST', '/posts/(?P<id>\d+)/revisions/(?P<revision>\d+)/restore', array( 'SB_Content', 'restore_revision' ), 'write', 'content' ),
			array( 'GET', '/terms', array( 'SB_Content', 'terms' ), 'read', 'content' ),
			array( 'GET', '/types', array( 'SB_Content', 'types' ), 'read', 'content' ),
			array( 'GET', '/taxonomies', array( 'SB_Content', 'taxonomies' ), 'read', 'content' ),
			array( 'POST', '/terms', array( 'SB_Content', 'create_term' ), 'write', 'content' ),
			array( 'DELETE', '/terms/(?P<term>\d+)', array( 'SB_Content', 'delete_term' ), 'write', 'content' ),
			array( 'GET', '/fields', array( 'SB_Content', 'fields' ), 'read', 'content' ),
			array( 'GET', '/page-options', array( 'SB_Content', 'page_options' ), 'read', 'content' ),

			// رسانه.
			array( 'GET', '/media', array( 'SB_Media', 'index' ), 'read', 'media' ),
			array( 'POST', '/media', array( 'SB_Media', 'store' ), 'write', 'media' ),
			array( 'DELETE', '/media/(?P<id>\d+)', array( 'SB_Media', 'destroy' ), 'write', 'media' ),
			array( 'POST', '/media/(?P<id>\d+)/edit', array( 'SB_Media', 'edit' ), 'write', 'media' ),

			// دیدگاه‌ها.
			array( 'GET', '/comments', array( 'SB_Comments', 'index' ), 'read', 'comments' ),
			array( 'GET', '/comments/counts', array( 'SB_Comments', 'counts' ), 'read', 'comments' ),
			array( 'POST', '/comments/(?P<id>\d+)/moderate', array( 'SB_Comments', 'moderate' ), 'write', 'comments' ),
			array( 'POST', '/comments/(?P<id>\d+)/reply', array( 'SB_Comments', 'reply' ), 'write', 'comments' ),

			// سلامت و امنیت.
			array( 'GET', '/health', array( 'SB_Health', 'index' ), 'read', 'health' ),
			array( 'GET', '/health/updates', array( 'SB_Health', 'updates' ), 'read', 'health' ),
			array( 'POST', '/health/updates/apply', array( 'SB_Health', 'apply_update' ), 'admin', 'health' ),
			array( 'POST', '/health/cache/clear', array( 'SB_Health', 'clear_cache' ), 'admin', 'health' ),
			array( 'POST', '/health/maintenance', array( 'SB_Health', 'maintenance' ), 'admin', 'health' ),
			array( 'GET', '/health/activity', array( 'SB_Health', 'activity' ), 'admin', 'health' ),
			array( 'GET', '/health/logins', array( 'SB_Health', 'logins' ), 'admin', 'health' ),
			array( 'POST', '/health/logins/block', array( 'SB_Health', 'block_ip' ), 'admin', 'health' ),
			array( 'GET', '/health/backups', array( 'SB_Health', 'backups' ), 'admin', 'health' ),

			// کاربران.
			array( 'GET', '/users', array( 'SB_Users', 'index' ), 'admin', 'users' ),
			array( 'POST', '/users', array( 'SB_Users', 'store' ), 'admin', 'users' ),
			array( 'PUT', '/users/(?P<id>\d+)', array( 'SB_Users', 'update' ), 'admin', 'users' ),
			array( 'POST', '/users/(?P<id>\d+)/password', array( 'SB_Users', 'password' ), 'admin', 'users' ),
			array( 'POST', '/users/(?P<id>\d+)/revoke-sessions', array( 'SB_Users', 'revoke_sessions' ), 'admin', 'users' ),
			array( 'DELETE', '/users/(?P<id>\d+)', array( 'SB_Users', 'destroy' ), 'admin', 'users' ),

			// ووکامرس.
			array( 'GET', '/woo/summary', array( 'SB_Woo', 'summary' ), 'read', 'woo' ),
			array( 'GET', '/woo/orders', array( 'SB_Woo', 'orders' ), 'read', 'woo' ),
			array( 'GET', '/woo/orders/(?P<id>\d+)', array( 'SB_Woo', 'order' ), 'read', 'woo' ),
			array( 'POST', '/woo/orders/(?P<id>\d+)/status', array( 'SB_Woo', 'order_status' ), 'write', 'woo' ),
			array( 'POST', '/woo/orders/(?P<id>\d+)/tracking', array( 'SB_Woo', 'order_tracking' ), 'write', 'woo' ),
			array( 'GET', '/woo/products', array( 'SB_Woo', 'products' ), 'read', 'woo' ),
			array( 'GET', '/woo/products/(?P<id>\d+)', array( 'SB_Woo', 'product' ), 'read', 'woo' ),
			array( 'POST', '/woo/products', array( 'SB_Woo', 'product_create' ), 'write', 'woo' ),
			array( 'POST', '/woo/products/(?P<id>\d+)/stock', array( 'SB_Woo', 'product_stock' ), 'write', 'woo' ),
			array( 'POST', '/woo/products/(?P<id>\d+)/price', array( 'SB_Woo', 'product_price' ), 'write', 'woo' ),

			// افزونه‌ها.
			array( 'GET', '/plugins', array( 'SB_Plugins', 'index' ), 'admin', 'plugins' ),
			array( 'POST', '/plugins/activate', array( 'SB_Plugins', 'activate' ), 'admin', 'plugins' ),
			array( 'POST', '/plugins/deactivate', array( 'SB_Plugins', 'deactivate' ), 'admin', 'plugins' ),
			array( 'POST', '/plugins/delete', array( 'SB_Plugins', 'destroy' ), 'admin', 'plugins' ),
			array( 'GET', '/plugins/search', array( 'SB_Plugins', 'search' ), 'admin', 'plugins' ),
			array( 'POST', '/plugins/install', array( 'SB_Plugins', 'install' ), 'admin', 'plugins' ),
			array( 'POST', '/plugins/upload', array( 'SB_Plugins', 'upload' ), 'admin', 'plugins' ),

			// سایت، قالب و تنظیمات عمومی.
			array( 'GET', '/site', array( 'SB_Site', 'overview' ), 'read', 'site' ),
			array( 'GET', '/site/themes', array( 'SB_Site', 'themes' ), 'admin', 'site' ),
			array( 'POST', '/site/themes/activate', array( 'SB_Site', 'activate_theme' ), 'admin', 'site' ),
			array( 'GET', '/site/settings', array( 'SB_Site', 'settings' ), 'admin', 'site' ),
			array( 'PUT', '/site/settings', array( 'SB_Site', 'save_settings' ), 'admin', 'site' ),
			array( 'GET', '/site/logs', array( 'SB_Site', 'logs' ), 'admin', 'site' ),
			array( 'POST', '/site/logs/clear', array( 'SB_Site', 'clear_logs' ), 'admin', 'site' ),

			// اعلان‌ها و تنظیمات.
			array( 'GET', '/notifications', array( 'SB_Feed', 'index' ), 'read' ),
			array( 'POST', '/notifications/read', array( 'SB_Feed', 'mark_read' ), 'read' ),
			array( 'GET', '/config', array( 'SB_Config', 'show' ), 'read' ),
			array( 'PUT', '/config', array( 'SB_Config', 'save' ), 'admin' ),
			array( 'POST', '/config/test-telegram', array( 'SB_Config', 'test_telegram' ), 'admin' ),
			array( 'POST', '/license/activate', array( 'SB_Config', 'activate_license' ), 'admin' ),
			array( 'GET', '/devices', array( 'SB_Config', 'devices' ), 'admin' ),
			array( 'POST', '/devices', array( 'SB_Config', 'create_pair_code' ), 'admin' ),
			array( 'POST', '/devices/(?P<id>\d+)/revoke', array( 'SB_Config', 'revoke_device' ), 'admin' ),

			// منوها و ویجت‌ها.
			array( 'GET', '/menus', array( 'SB_Menus', 'menus' ), 'read', 'site' ),
			array( 'POST', '/menus', array( 'SB_Menus', 'create_menu' ), 'admin', 'site' ),
			array( 'PUT', '/menus/(?P<menu_id>\d+)', array( 'SB_Menus', 'rename_menu' ), 'admin', 'site' ),
			array( 'DELETE', '/menus/(?P<menu_id>\d+)', array( 'SB_Menus', 'delete_menu' ), 'admin', 'site' ),
			array( 'POST', '/menus/location', array( 'SB_Menus', 'assign_location' ), 'admin', 'site' ),
			array( 'POST', '/menus/(?P<menu_id>\d+)/items', array( 'SB_Menus', 'add_item' ), 'admin', 'site' ),
			array( 'PUT', '/menus/items/(?P<item>\d+)', array( 'SB_Menus', 'update_item' ), 'admin', 'site' ),
			array( 'POST', '/menus/items/(?P<item>\d+)/move', array( 'SB_Menus', 'move_item' ), 'admin', 'site' ),
			array( 'DELETE', '/menus/items/(?P<item>\d+)', array( 'SB_Menus', 'delete_item' ), 'admin', 'site' ),
			array( 'GET', '/widgets', array( 'SB_Menus', 'widgets' ), 'read', 'site' ),
			array( 'POST', '/widgets', array( 'SB_Menus', 'add_widget' ), 'admin', 'site' ),
			array( 'PUT', '/widgets', array( 'SB_Menus', 'update_widget' ), 'admin', 'site' ),
			array( 'DELETE', '/widgets', array( 'SB_Menus', 'delete_widget' ), 'admin', 'site' ),
			array( 'POST', '/widgets/move', array( 'SB_Menus', 'move_widget' ), 'admin', 'site' ),

			// ورود به پیشخوان وردپرس بدون رمز وردپرس (لینک یک‌بارمصرف).
			array( 'POST', '/admin-login', array( 'SB_Connect', 'rest_login_link' ), 'admin' ),

			// نسخه اپ اندروید که همین افزونه سرو می‌کند (برای پیشنهاد به‌روزرسانی).
			array( 'GET', '/app', array( __CLASS__, 'app_info' ), 'read' ),

			// آمار محتوا، بازدید و مشخصات نوع سایت.
			array( 'GET', '/stats', array( __CLASS__, 'stats' ), 'read' ),
			array( 'GET', '/stats/visits', array( __CLASS__, 'stats_visits' ), 'read' ),
		);

		foreach ( $routes as $route ) {
			list( $method, $path, $callback, $scope ) = $route;
			$module = isset( $route[4] ) ? $route[4] : '';

			register_rest_route(
				SAITEBAN_REST_NS,
				$path,
				array(
					'methods'             => $method,
					'callback'            => $callback,
					'permission_callback' => self::perm( $scope, $module ),
					'args'                => array(
						'id' => array(
							'validate_callback' => static function ( $value ) {
								return is_numeric( $value );
							},
						),
					),
				)
			);
		}
	}

	/**
	 * سازنده permission_callback.
	 *
	 * @param string $scope  سطح لازم.
	 * @param string $module ماژول لازم.
	 * @return callable
	 */
	public static function perm( $scope = 'read', $module = '' ) {
		return static function ( $request ) use ( $scope, $module ) {
			try {
				return self::check_access( $request, $scope, $module );
			} catch ( Throwable $error ) {
				// خطای برنامه‌نویسی نباید به صفحه سفید ۵۰۰ تبدیل شود.
				SB_Safe::record( 'permission', $error );

				return SB_Auth::error(
					'sb_internal',
					'خطای داخلی افزونه: ' . $error->getMessage(),
					500
				);
			}
		};
	}

	/**
	 * بررسی دسترسی برای یک درخواست.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @param string          $scope   سطح لازم.
	 * @param string          $module  ماژول لازم.
	 * @return true|WP_Error
	 */
	private static function check_access( $request, $scope, $module ) {
		$device = SB_Auth::authenticate( $request );

		if ( is_wp_error( $device ) ) {
			return $device;
		}

		$allowed = SB_Auth::require_scope( $device, $scope );
		if ( is_wp_error( $allowed ) ) {
			return $allowed;
		}

		if ( '' !== $module && ! SB_Settings::module_enabled( $module ) ) {
			return SB_Auth::error( 'sb_module_disabled', 'این بخش در تنظیمات افزونه غیرفعال است.', 403 );
		}

		// لایسنس: فقط وقتی سخت‌گیری روشن است و حالت نمایشی خاموش.
		// مسیرهای لایسنس، تنظیمات و دستگاه‌ها همیشه باز می‌مانند تا راه رهایی وجود داشته باشد.
		$route = (string) $request->get_route();
		$exempt = (
			false !== strpos( $route, '/license/' )
			|| false !== strpos( $route, '/config' )
			|| false !== strpos( $route, '/devices' )
			|| false !== strpos( $route, '/admin-login' )
		);

		if ( 'read' !== $scope && ! $exempt && SB_License::is_blocking() ) {
			return SB_Auth::error( 'sb_license_required', 'برای تغییر سایت، لایسنس را فعال کنید یا حالت نمایشی را روشن بگذارید.', 402 );
		}

		SB_Activity::set_device( $device );
		self::remember_device( $request, $device );

		return true;
	}

	/**
	 * دستگاه جاری درخواست (نگهداری سمت PHP).
	 *
	 * WP_REST_Request متد set_attribute ندارد؛ فقط get_attributes و
	 * set_attributes دارد. برای همین دستگاه را هم در ویژگی‌های درخواست
	 * و هم در یک متغیر استاتیک نگه می‌داریم. متغیر استاتیک پشتیبان است:
	 * بعضی افزونه‌ها ویژگی‌های درخواست را بازنویسی می‌کنند.
	 *
	 * @var array
	 */
	private static $current_device = array();

	/**
	 * ثبت دستگاه روی درخواست.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @param array           $device  دستگاه.
	 */
	public static function remember_device( $request, $device ) {
		self::$current_device = is_array( $device ) ? $device : array();

		if ( ! is_object( $request ) || ! method_exists( $request, 'set_attributes' ) ) {
			return;
		}

		$attributes = method_exists( $request, 'get_attributes' ) ? $request->get_attributes() : array();
		$attributes = is_array( $attributes ) ? $attributes : array();
		$attributes['sb_device'] = self::$current_device;

		$request->set_attributes( $attributes );
	}

	/**
	 * دستگاه جاری درخواست.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return array
	 */
	public static function device( $request ) {
		$device = array();

		if ( is_object( $request ) && method_exists( $request, 'get_attributes' ) ) {
			$attributes = $request->get_attributes();
			$device     = ( is_array( $attributes ) && isset( $attributes['sb_device'] ) ) ? $attributes['sb_device'] : array();
		}

		if ( ! is_array( $device ) || empty( $device ) ) {
			$device = self::$current_device;
		}

		return is_array( $device ) ? $device : array();
	}

	/**
	 * اطلاعات نسخه اپ اندروید.
	 *
	 * @return WP_REST_Response
	 */
	public static function app_info() {
		$apk = SB_App::apk_info();

		return rest_ensure_response(
			array(
				'ok'            => true,
				'plugin_version'=> SAITEBAN_VERSION,
				'apk'           => array(
					'available' => (bool) $apk['available'],
					'version'   => (string) $apk['version'],
					'size'      => (int) $apk['size'],
					'sha256'    => (string) $apk['sha256'],
					'url'       => (string) $apk['url'],
					'built'     => (string) $apk['built'],
				),
				'info_url'      => SB_App::apk_info_url(),
			)
		);
	}

	/**
	 * آمار سایت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function stats( $request ) {
		$fresh = filter_var( $request->get_param( 'fresh' ), FILTER_VALIDATE_BOOLEAN );

		return rest_ensure_response(
			array(
				'counts'  => SB_Stats::counts( $fresh ),
				'visits'  => SB_Stats::visits(),
				'profile' => SB_Stats::site_profile(),
			)
		);
	}

	/**
	 * آمار بازدید تنها (برای نمودار).
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function stats_visits( $request ) {
		$data = SB_Stats::visits();

		// فهرست منابع آماری که روی سایت پیدا شده؛ برای صفحه سلامت و
		// توضیح اینکه عدد از کجا آمده است.
		if ( class_exists( 'SB_Analytics' ) ) {
			$sources = array();

			foreach ( SB_Analytics::sources() as $source ) {
				$sources[] = array(
					'slug'  => $source['slug'],
					'label' => $source['label'],
				);
			}

			$data['sources'] = $sources;
		}

		return rest_ensure_response( $data );
	}

	/**
	 * پاسخ سلامت عمومی.
	 *
	 * @return WP_REST_Response
	 */
	public static function ping() {
		return rest_ensure_response(
			array(
				'ok'      => true,
				'plugin'  => 'saiteban',
				'version' => SAITEBAN_VERSION,
			)
		);
	}

	/**
	 * اتصال دستگاه با کد یک‌بارمصرف.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function pair( $request ) {
		$code = (string) $request->get_param( 'code' );

		$device = array(
			'name'     => (string) $request->get_param( 'device_name' ),
			'platform' => (string) $request->get_param( 'platform' ),
		);

		$result = SB_Auth::pair( $code, $device );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( $result );
	}

	/**
	 * اطلاعات نشست.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function me( $request ) {
		$device = self::device( $request );
		$user   = wp_get_current_user();

		return rest_ensure_response( self::session_payload( $device, $user ) );
	}

	/**
	 * داده نشست.
	 *
	 * @param array   $device دستگاه.
	 * @param WP_User $user   کاربر.
	 * @return array
	 */
	public static function session_payload( $device, $user ) {
		return array(
			'site'         => self::site_info(),
			'device'       => array(
				'id'     => $device['id'] ?? 0,
				'name'   => $device['name'] ?? '',
				'scope'  => $device['scope'] ?? 'read',
				'paired' => $device['created_at'] ?? '',
			),
			'user'         => array(
				'id'      => (int) $user->ID,
				'name'    => $user->display_name,
				'login'   => $user->user_login,
				'email'   => $user->user_email,
				'avatar'  => get_avatar_url( $user->ID, array( 'size' => 96 ) ),
				'roles'   => array_values( (array) $user->roles ),
				'can'     => array(
					'write' => current_user_can( 'edit_posts' ) || current_user_can( 'manage_woocommerce' ) || current_user_can( 'manage_options' ),
					'admin' => current_user_can( 'manage_options' ),
				),
			),
			'modules'      => self::active_modules(),
			'counts'       => self::badge_counts(),
			'license'      => SB_License::status(),
			'profile'      => SB_Stats::site_profile(),
			'module_report' => SB_Settings::modules_report(),
			'capabilities' => array(
				'scope' => $device['scope'] ?? 'read',
			),
		);
	}

	/**
	 * اطلاعات عمومی سایت.
	 *
	 * @return array
	 */
	public static function site_info() {
		$logo = get_theme_mod( 'custom_logo' );
		$icon = '';
		if ( $logo ) {
			$src  = wp_get_attachment_image_src( $logo, 'thumbnail' );
			$icon = $src ? $src[0] : '';
		}

		return array(
			'name'        => get_bloginfo( 'name' ),
			'description' => get_bloginfo( 'description' ),
			'url'         => home_url( '/' ),
			'locale'      => get_locale(),
			'timezone'    => wp_timezone_string(),
			'currency'    => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : '',
			'currency_symbol' => function_exists( 'get_woocommerce_currency_symbol' ) ? html_entity_decode( get_woocommerce_currency_symbol(), ENT_QUOTES, 'UTF-8' ) : '',
			'icon'        => $icon,
			'wp_version'  => get_bloginfo( 'version' ),
			'plugin_version' => SAITEBAN_VERSION,
			'theme'       => wp_get_theme()->get( 'Name' ),
		);
	}

	/**
	 * ماژول‌های فعال.
	 *
	 * @return array
	 */
	public static function active_modules() {
		$out = array();
		foreach ( array( 'content', 'media', 'comments', 'health', 'users', 'woo', 'plugins', 'site' ) as $module ) {
			$out[ $module ] = SB_Settings::module_enabled( $module );
		}
		return $out;
	}

	/**
	 * گزارش کامل بخش‌ها برای صفحه تنظیمات اپ.
	 *
	 * @return array
	 */
	public static function modules_report() {
		return SB_Settings::modules_report();
	}

	/**
	 * شمارنده‌های نشان (badge).
	 *
	 * @return array
	 */
	public static function badge_counts() {
		global $wpdb;

		// شمارش‌های واقعی سایت (نوشته، برگه، رسانه، کاربر، دیدگاه، محصول…).
		// این‌ها همان کلیدهایی هستند که داشبورد اپ می‌خواند.
		$counts = SB_Stats::counts();

		$counts['notifications_unread'] = (int) $wpdb->get_var( 'SELECT COUNT(id) FROM ' . SB_Install::table( 'notifications' ) . ' WHERE is_read = 0' );
		$counts['updates']              = (int) get_option( 'saiteban_last_update_count', 0 );

		if ( ! SB_Settings::module_enabled( 'woo' ) ) {
			$counts['orders_pending'] = 0;
		}

		return $counts;
	}

	/**
	 * داشبورد یکجا.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function dashboard( $request ) {
		$device = self::device( $request );
		$user   = wp_get_current_user();

		$payload = array(
			'session'   => self::session_payload( $device, $user ),
			'health'    => SB_Settings::module_enabled( 'health' ) ? SB_Health::snapshot() : null,
			'woo'       => SB_Settings::module_enabled( 'woo' ) ? SB_Woo::summary_data() : null,
			'content'   => array(
				'recent' => self::recent_posts(),
			),
			'stats'     => SB_Stats::counts(),
			'visits'    => SB_Stats::visits(),
			'profile'   => SB_Stats::site_profile(),
			'notifications' => SB_Feed::recent( 8 ),
			'updated_at'    => gmdate( 'c' ),
		);

		return rest_ensure_response( $payload );
	}

	/**
	 * آخرین نوشته‌ها.
	 *
	 * @return array
	 */
	private static function recent_posts() {
		$posts = get_posts(
			array(
				'post_type'      => array( 'post', 'page' ),
				'post_status'    => array( 'publish', 'draft', 'pending', 'future', 'private' ),
				'posts_per_page' => 5,
				'orderby'        => 'modified',
				'order'          => 'DESC',
			)
		);

		$out = array();
		foreach ( $posts as $post ) {
			$out[] = array(
				'id'     => $post->ID,
				'title'  => get_the_title( $post ) ? get_the_title( $post ) : '(بدون عنوان)',
				'status' => $post->post_status,
				'type'   => $post->post_type,
				'modified' => $post->post_modified_gmt,
			);
		}

		return $out;
	}

	/**
	 * خروج دستگاه جاری.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function logout( $request ) {
		$device = self::device( $request );

		if ( ! empty( $device['id'] ) ) {
			SB_Auth::revoke_device( (int) $device['id'] );
		}

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * صفحه‌بندی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @param int             $default تعداد پیش‌فرض.
	 * @param int             $max     حداکثر.
	 * @return array{page:int,per_page:int,offset:int}
	 */
	public static function pagination( $request, $default = 20, $max = 50 ) {
		$page     = max( 1, (int) $request->get_param( 'page' ) );
		$per_page = (int) $request->get_param( 'per_page' );
		$per_page = $per_page > 0 ? min( $max, $per_page ) : $default;

		return array(
			'page'     => $page,
			'per_page' => $per_page,
			'offset'   => ( $page - 1 ) * $per_page,
		);
	}
}
