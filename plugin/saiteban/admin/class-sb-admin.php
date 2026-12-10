<?php
/**
 * پنل مدیریت افزونه.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * منوها و فرم‌های پیشخوان.
 */
class SB_Admin {

	const SLUG        = 'saiteban';
	const SLUG_SETTINGS = 'saiteban-settings';
	const SLUG_HEALTH   = 'saiteban-health';

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_saiteban_action', array( __CLASS__, 'handle_action' ) );
		add_action( 'admin_post_saiteban_apk', array( __CLASS__, 'download_apk' ) );
		add_action( 'admin_notices', array( __CLASS__, 'notices' ) );
		add_action( 'admin_init', array( __CLASS__, 'maybe_repair_routes' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( SAITEBAN_FILE ), array( __CLASS__, 'action_links' ) );
	}

	/**
	 * پیوندهای سریع در لیست افزونه‌ها.
	 *
	 * @param array $links پیوندها.
	 * @return array
	 */
	public static function action_links( $links ) {
		$links[] = '<a href="' . esc_url( admin_url( 'admin.php?page=' . self::SLUG ) ) . '">اتصال اپ</a>';
		return $links;
	}

	/**
	 * منوها.
	 */
	public static function menu() {
		add_menu_page(
			'سایت‌بان',
			'سایت‌بان',
			'manage_options',
			self::SLUG,
			array( __CLASS__, 'render_connect' ),
			'dashicons-smartphone',
			58
		);

		add_submenu_page(
			self::SLUG,
			'اتصال اپ',
			'اتصال اپ',
			'manage_options',
			self::SLUG,
			array( __CLASS__, 'render_connect' )
		);

		add_submenu_page(
			self::SLUG,
			'تنظیمات سایت‌بان',
			'تنظیمات',
			'manage_options',
			self::SLUG_SETTINGS,
			array( __CLASS__, 'render_settings' )
		);

		add_submenu_page(
			self::SLUG,
			'بررسی و سلامت',
			'بررسی و سلامت',
			'manage_options',
			self::SLUG_HEALTH,
			array( __CLASS__, 'render_health' )
		);
	}

	/**
	 * دارایی‌ها.
	 *
	 * @param string $hook صفحه.
	 */
	public static function assets( $hook ) {
		if ( false === strpos( (string) $hook, self::SLUG ) ) {
			return;
		}

		wp_enqueue_style( 'saiteban-admin', SAITEBAN_URL . 'admin/assets/admin.css', array(), SAITEBAN_VERSION );
		wp_enqueue_script( 'saiteban-qr', SAITEBAN_URL . 'app/js/qr.js', array(), SAITEBAN_VERSION, true );
		wp_enqueue_script( 'saiteban-admin', SAITEBAN_URL . 'admin/assets/admin.js', array( 'saiteban-qr' ), SAITEBAN_VERSION, true );
	}

	/**
	 * اگر مسیرهای افزونه از جدول بازنویسی افتاده باشند، روزی یک بار ترمیم می‌کند.
	 */
	public static function maybe_repair_routes() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		// مسیرهای افزونه که از فعال‌سازی عقب افتاده‌اند.
		SB_Install::maybe_finish_activation();

		if ( get_transient( 'sb_routes_checked' ) ) {
			return;
		}

		set_transient( 'sb_routes_checked', 1, DAY_IN_SECONDS );

		if ( ! get_option( 'permalink_structure' ) ) {
			return;
		}

		$rules = get_option( 'rewrite_rules' );

		if ( ! is_array( $rules ) || empty( $rules ) ) {
			return;
		}

		foreach ( array_keys( $rules ) as $rule ) {
			if ( false !== strpos( (string) $rule, 'saiteban' ) ) {
				return;
			}
		}

		SB_Install::refresh_rewrite_rules();
	}

	/**
	 * پیام‌های سیستمی.
	 */
	public static function notices() {
		$screen = get_current_screen();
		if ( ! $screen || false === strpos( (string) $screen->id, self::SLUG ) ) {
			return;
		}

		if ( ! SB_App::pretty_permalinks() ) {
			echo '<div class="notice notice-warning"><p>برای کارکرد صحیح اپ، ساختار پیوندهای یکتا را در «تنظیمات → پیوندهای یکتا» به «نام نوشته» تغییر دهید.</p></div>';
		}

		$last_error = current_user_can( 'manage_options' ) ? SB_Safe::last_error() : null;

		if ( $last_error ) {
			printf(
				'<div class="notice notice-error"><p><strong>سایت‌بان:</strong> آخرین خطای ثبت‌شده: %s (%s خط %d). <a href="%s">بررسی و سلامت</a></p></div>',
				esc_html( $last_error['message'] ),
				esc_html( $last_error['file'] ),
				(int) $last_error['line'],
				esc_url( admin_url( 'admin.php?page=' . self::SLUG_HEALTH ) )
			);
		}

		$flash = get_transient( 'sb_admin_flash_' . get_current_user_id() );
		if ( is_array( $flash ) && ! empty( $flash['message'] ) ) {
			delete_transient( 'sb_admin_flash_' . get_current_user_id() );
			$type = 'error' === ( $flash['type'] ?? 'success' ) ? 'error' : 'success';
			printf( '<div class="notice notice-%s is-dismissible"><p>%s</p></div>', esc_attr( $type ), esc_html( $flash['message'] ) );
		}
	}

	/**
	 * صفحه اتصال اپ.
	 */
	public static function render_connect() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی ندارید.' );
		}

		$last_code = get_transient( 'sb_last_code_' . get_current_user_id() );
		$devices   = SB_Auth::list_devices();
		$app_url   = SB_App::runtime_url();
		$apk       = SB_App::apk_info();

		$pair_url = '';
		$standalone_url = '';
		$connect_url = '';
		$standalone_connect = '';

		if ( is_array( $last_code ) && ! empty( $last_code['code'] ) ) {
			$pair_url            = SB_App::connect_url( $last_code['code'] );
			$connect_url         = $pair_url;
			$standalone_url      = SB_App::standalone_connect_url( $last_code['code'] );
			$standalone_connect  = $standalone_url;
		}

		include SAITEBAN_DIR . 'admin/views/connect.php';
	}

	/**
	 * کوتاه‌کردن متن بدون وابستگی به mbstring.
	 *
	 * @param string $text  متن.
	 * @param int    $limit طول.
	 * @return string
	 */
	private static function clip( $text, $limit = 120 ) {
		$text = (string) $text;

		if ( function_exists( 'mb_substr' ) ) {
			return mb_substr( $text, 0, $limit );
		}

		return substr( $text, 0, $limit );
	}

	/**
	 * بستن نشست‌های تکراری که هیچ‌وقت استفاده نشده‌اند.
	 *
	 * وقتی اتصال بارها تکرار می‌شود، چند ردیف با همان گوشی ساخته می‌شود.
	 * فقط ردیف‌هایی بسته می‌شوند که هرگز فعالیتی نداشته‌اند؛ نشست فعالِ
	 * کاربر دست‌نخورده می‌ماند.
	 *
	 * @return int تعداد بسته‌شده.
	 */
	private static function cleanup_devices() {
		global $wpdb;

		$table = SB_Install::table( 'devices' );
		$rows  = $wpdb->get_results( "SELECT id, user_id, name, platform, created_at, last_seen_at FROM {$table} WHERE revoked = 0 ORDER BY id DESC", ARRAY_A );

		$keep  = array();
		$stale = array();

		foreach ( (array) $rows as $row ) {
			$key = (int) $row['user_id'] . '|' . $row['platform'];

			if ( ! isset( $keep[ $key ] ) ) {
				$keep[ $key ] = (int) $row['id'];
				continue;
			}

			$never_used = empty( $row['last_seen_at'] ) || $row['last_seen_at'] === $row['created_at'];

			if ( $never_used ) {
				$stale[] = (int) $row['id'];
			}
		}

		foreach ( $stale as $id ) {
			SB_Auth::revoke_device( $id );
		}

		return count( $stale );
	}

	/**
	 * آزمون واقعی مسیرهای اتصال با یک دستگاه موقت.
	 *
	 * یک دستگاه آزمایشی می‌سازد، از بیرون (loopback) با هر چهار مسیر
	 * یک درخواست امضاشده می‌فرستد و بعد دستگاه را حذف می‌کند.
	 *
	 * @return array
	 */
	public static function run_selftest() {
		$token  = SB_Crypto::new_device_token();
		$user   = get_current_user_id();
		$device = SB_Auth::create_test_device( $token, $user );

		$results = array();

		if ( is_wp_error( $device ) ) {
			return array(
				array(
					'step'   => 'ساخت دستگاه آزمایشی',
					'ok'     => false,
					'detail' => $device->get_error_message(),
				),
			);
		}

		$base   = home_url( '/' );
		$route  = '/' . SAITEBAN_REST_NS . '/me';
		$plans  = array(
			'wp-json (هدر)'      => $base . 'wp-json' . $route,
			'rest_route (هدر)'   => $base . '?rest_route=' . rawurlencode( $route ),
			'درگاه (پارامتر)'    => $base . '?saiteban_api=1',
			'admin-ajax (پارامتر)' => $base . 'wp-admin/admin-ajax.php?action=saiteban_api',
		);

		foreach ( $plans as $label => $url ) {
			$ts       = (string) time();
			$nonce    = SB_Crypto::random_hex( 12 );
			$param    = ( false !== strpos( $label, 'پارامتر' ) );
			$payload  = SB_Crypto::signing_payload( 'GET', $route, $ts, $nonce, hash( 'sha256', '' ) );
			$sig      = SB_Crypto::hmac( $token['secret'], $payload );

			$args = array(
				'timeout'   => 12,
				'sslverify' => false,
				'headers'   => array( 'Accept' => 'application/json' ),
			);

			if ( $param ) {
				$url = add_query_arg(
					array(
						'sb_route' => $route,
						'sb_d'     => $token['device_id'],
						'sb_s'     => $token['secret'],
						'sb_ts'    => $ts,
						'sb_n'     => $nonce,
						'sb_sig'   => $sig,
					),
					$url
				);
			} else {
				$args['headers']['Authorization']    = 'Bearer ' . $token['device_id'] . '.' . $token['secret'];
				$args['headers']['X-SB-Timestamp']   = $ts;
				$args['headers']['X-SB-Nonce']       = $nonce;
				$args['headers']['X-SB-Route']       = $route;
				$args['headers']['X-SB-Signature']   = $sig;
			}

			$response = wp_remote_get( $url, $args );

			if ( is_wp_error( $response ) ) {
				$results[] = array(
					'step'   => $label,
					'ok'     => false,
					'detail' => 'درخواست بیرونی انجام نشد: ' . $response->get_error_message(),
				);
				continue;
			}

			$code = (int) wp_remote_retrieve_response_code( $response );
			$body = json_decode( (string) wp_remote_retrieve_body( $response ), true );

			$ok = 200 === $code && is_array( $body ) && ! empty( $body['site'] );

			$detail = 'کد پاسخ ' . $code;

			if ( is_array( $body ) && ! empty( $body['message'] ) ) {
				$detail .= ' — ' . self::clip( (string) $body['message'], 120 );
			} elseif ( ! is_array( $body ) ) {
				$detail .= ' — پاسخ JSON نبود (احتمالاً صفحه HTML فایروال یا پلاگین امنیتی)';
			}

			$results[] = array(
				'step'   => $label,
				'ok'     => $ok,
				'detail' => $detail,
			);
		}

		SB_Auth::delete_device( (int) $device );

		$working = array();

		foreach ( $results as $row ) {
			if ( $row['ok'] ) {
				$working[] = $row['step'];
			}
		}

		array_unshift(
			$results,
			array(
				'step'   => 'نتیجه',
				'ok'     => (bool) $working,
				'detail' => $working
					? 'اپ با این مسیرها وصل می‌شود: ' . implode( '، ', $working )
					: 'هیچ مسیری جواب نداد؛ افزونه را غیرفعال و دوباره فعال کنید و اگر افزونه امنیتی دارید، آدرس سایت‌بان را در آن مجاز کنید.',
			)
		);

		return $results;
	}

	/**
	 * صفحه بررسی و سلامت.
	 */
	public static function render_health() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی ندارید.' );
		}

		$checks = self::health_checks();
		$error  = SB_Safe::last_error();
		$safe   = SB_Safe::is_safe_mode();
		$selftest = get_transient( 'sb_selftest_' . get_current_user_id() );

		include SAITEBAN_DIR . 'admin/views/health.php';
	}

	/**
	 * بررسی‌های وضعیت افزونه.
	 *
	 * @return array
	 */
	public static function health_checks() {
		$rules     = get_option( 'rewrite_rules' );
		$rules     = is_array( $rules ) ? $rules : array();
		$has_app   = false;
		$has_api   = false;

		foreach ( array_keys( $rules ) as $rule ) {
			if ( false !== strpos( (string) $rule, 'saiteban/api' ) ) {
				$has_api = true;
			} elseif ( false !== strpos( (string) $rule, 'saiteban' ) ) {
				$has_app = true;
			}
		}

		$apk = SB_App::apk_info();

		$checks = array();

		$checks[] = array(
			'label'  => 'نسخه PHP',
			'ok'     => version_compare( PHP_VERSION, '8.0', '>=' ),
			'value'  => PHP_VERSION,
			'hint'   => 'افزونه به PHP 8.0 یا بالاتر نیاز دارد.',
		);

		$checks[] = array(
			'label'  => 'پیوندهای یکتا',
			'ok'     => (bool) get_option( 'permalink_structure' ),
			'value'  => get_option( 'permalink_structure' ) ? 'فعال' : 'غیرفعال (ساده)',
			'hint'   => 'با پیوند ساده هم کار می‌کند، ولی نصب PWA و آدرس کوتاه اپ فقط با پیوند یکتا فعال است.',
		);

		$checks[] = array(
			'label'  => 'مسیر اپ در جدول بازنویسی',
			'ok'     => $has_app,
			'value'  => $has_app ? 'ثبت شده' : 'ثبت نشده',
			'hint'   => 'اگر ثبت نشده، دکمه «بازسازی مسیرها» را بزنید.',
		);

		$checks[] = array(
			'label'  => 'مسیر درگاه API',
			'ok'     => $has_api,
			'value'  => $has_api ? 'ثبت شده' : 'ثبت نشده',
			'hint'   => 'درگاه ?saiteban_api=1 بدون /wp-json کار می‌کند.',
		);

		$checks[] = array(
			'label'  => 'فایل APK',
			'ok'     => ! empty( $apk['available'] ),
			'value'  => ! empty( $apk['available'] )
				? 'نسخه ' . $apk['version'] . ' — ' . size_format( (int) $apk['size'], 1 )
				: 'در این بسته نیست',
			'hint'   => 'اپ از دامنه همین سایت دانلود می‌شود.',
		);

		$checks[] = array(
			'label'  => 'آدرس REST وردپرس',
			'ok'     => (bool) get_option( 'permalink_structure' ),
			'value'  => rest_url( SAITEBAN_REST_NS . '/ping' ),
			'hint'   => 'اگر این آدرس ۴۰۴ داد، افزونه امنیتی یا فایروال آن را بسته است؛ اپ از درگاه جایگزین استفاده می‌کند.',
		);

		$checks[] = array(
			'label'  => 'آخرین بازسازی مسیرها',
			'ok'     => (bool) get_option( 'saiteban_routes_at', 0 ),
			'value'  => get_option( 'saiteban_routes_at', 0 )
				? wp_date( 'Y/m/d H:i', (int) get_option( 'saiteban_routes_at', 0 ) )
				: 'هنوز انجام نشده',
			'hint'   => '',
		);

		return $checks;
	}

	/**
	 * صفحه تنظیمات.
	 */
	public static function render_settings() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی ندارید.' );
		}

		$settings = SB_Settings::all();
		$license  = SB_License::status();
		$roles    = wp_roles()->get_names();

		include SAITEBAN_DIR . 'admin/views/settings.php';
	}

	/**
	 * پردازش فرم‌ها.
	 */
	public static function handle_action() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی ندارید.' );
		}

		check_admin_referer( 'saiteban_action' );

		$task   = isset( $_POST['task'] ) ? sanitize_key( wp_unslash( $_POST['task'] ) ) : '';
		$redirect = admin_url( 'admin.php?page=' . self::SLUG );

		switch ( $task ) {
			case 'create_code':
				$scope = isset( $_POST['scope'] ) ? sanitize_key( wp_unslash( $_POST['scope'] ) ) : 'admin';
				// آدرس اتصال باید وقتی کاربر به اپ می‌رود هنوز معتبر باشد.
				$code  = SB_Auth::create_pairing_code( $scope, get_current_user_id(), 'اتصال از پیشخوان', HOUR_IN_SECONDS );

				set_transient(
					'sb_last_code_' . get_current_user_id(),
					array(
						'code'    => $code['code'],
						'scope'   => $scope,
						'expires' => time() + (int) $code['expires'],
					),
					(int) $code['expires']
				);

				self::flash( 'آدرس اتصال ساخته شد. تا ۱ ساعت دیگر معتبر است.' );
				break;

			case 'revoke_device':
				$id = isset( $_POST['device_id'] ) ? absint( $_POST['device_id'] ) : 0;
				if ( $id ) {
					SB_Auth::revoke_device( $id );
					self::flash( 'دستگاه از فهرست فعال خارج شد.' );
				}
				break;

			case 'save_settings':
				self::save_settings();
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_SETTINGS );
				break;

			case 'test_telegram':
				$tg = SB_Settings::get( 'telegram', array() );
				if ( empty( $tg['token'] ) || empty( $tg['chat_id'] ) ) {
					self::flash( 'اول توکن ربات و شناسه چت را ذخیره کنید.', 'error' );
				} else {
					$sent = SB_Notifier::send_telegram(
						$tg['token'],
						$tg['chat_id'],
						'<b>سایت‌بان متصل شد</b>' . "\n" . 'این پیام آزمایشی است.' . "\n\n" . esc_html( get_bloginfo( 'name' ) )
					);

					if ( is_wp_error( $sent ) ) {
						self::flash( 'ارسال ناموفق: ' . $sent->get_error_message(), 'error' );
					} else {
						self::flash( 'پیام آزمایشی ارسال شد.' );
					}
				}
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_SETTINGS );
				break;

			case 'license_mode':
				$demo     = isset( $_POST['license_demo'] ) ? 1 : 0;
				$enforced = isset( $_POST['license_enforced'] ) ? 1 : 0;

				SB_License::set_demo( (bool) $demo );
				SB_License::set_enforced( (bool) $enforced );

				self::flash( 'حالت لایسنس ذخیره شد.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_SETTINGS );
				break;

			case 'rebuild_routes':
				SB_Install::refresh_rewrite_rules();
				self::flash( 'مسیرهای افزونه بازسازی شد.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_HEALTH );
				break;

			case 'run_selftest':
				set_transient( 'sb_selftest_' . get_current_user_id(), self::run_selftest(), 600 );
				self::flash( 'آزمون اتصال انجام شد. نتیجه پایین نشان داده شده است.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_HEALTH );
				break;

			case 'cleanup_devices':
				$removed = self::cleanup_devices();
				self::flash( $removed ? $removed . ' نشست تکراری بسته شد.' : 'نشست تکراری پیدا نشد.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG );
				break;

			case 'clear_error':
				SB_Safe::clear_error();
				self::flash( 'خطای ثبت‌شده پاک شد.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_HEALTH );
				break;

			case 'toggle_safe':
				$enable = isset( $_POST['enable'] ) ? (bool) absint( $_POST['enable'] ) : ! SB_Safe::is_safe_mode();
				SB_Safe::set_safe_mode( $enable );
				self::flash( $enable ? 'حالت ایمن روشن شد؛ اپ فعلاً خاموش است.' : 'حالت ایمن خاموش شد؛ اپ دوباره فعال است.' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_HEALTH );
				break;

			case 'activate_license':
				$key    = isset( $_POST['license_key'] ) ? sanitize_text_field( wp_unslash( $_POST['license_key'] ) ) : '';
				$result = SB_License::activate( $key );
				self::flash( $result['message'], empty( $result['ok'] ) ? 'error' : 'success' );
				$redirect = admin_url( 'admin.php?page=' . self::SLUG_SETTINGS );
				break;
		}

		wp_safe_redirect( $redirect );
		exit;
	}

	/**
	 * دانلود APK از مسیر PHP پیشخوان.
	 * برای هاست‌هایی که دانلود مستقیم فایل .apk را بلاک می‌کنند.
	 */
	public static function download_apk() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( 'دسترسی ندارید.' );
		}

		check_admin_referer( 'saiteban_apk' );

		$file = SAITEBAN_DIR . 'apk/saiteban.apk';

		if ( ! file_exists( $file ) || ! is_readable( $file ) ) {
			wp_die( 'فایل APK در این نسخه افزونه نیست.' );
		}

		nocache_headers();
		header( 'Content-Type: application/vnd.android.package-archive' );
		header( 'Content-Disposition: attachment; filename="saiteban.apk"' );
		header( 'Content-Length: ' . filesize( $file ) );
		header( 'X-Content-Type-Options: nosniff' );

		readfile( $file );
		exit;
	}

	/**
	 * ذخیره تنظیمات از فرم.
	 */
	private static function save_settings() {
		$current = SB_Settings::all();

		$modules = array();
		foreach ( array( 'content', 'media', 'comments', 'health', 'users', 'woo', 'plugins', 'site' ) as $key ) {
			$modules[ $key ] = isset( $_POST['modules'][ $key ] ) ? 1 : 0;
		}

		$token = isset( $_POST['telegram_token'] ) ? trim( sanitize_text_field( wp_unslash( $_POST['telegram_token'] ) ) ) : '';
		if ( '' !== $token && ! preg_match( '/^[0-9]{6,12}:[A-Za-z0-9_-]{30,50}$/', $token ) ) {
			self::flash( 'قالب توکن ربات تلگرام درست نیست.', 'error' );
			return;
		}

		$events = isset( $_POST['telegram_events'] ) ? (array) wp_unslash( $_POST['telegram_events'] ) : array();

		$roles  = isset( $_POST['allowed_roles'] ) ? (array) wp_unslash( $_POST['allowed_roles'] ) : array();
		$valid  = array_keys( wp_roles()->get_names() );
		$roles  = array_values( array_intersect( array_map( 'sanitize_key', $roles ), $valid ) );

		$update = array(
			'modules'  => $modules,
			'telegram' => array(
				'enabled' => isset( $_POST['telegram_enabled'] ) ? 1 : 0,
				'token'   => '' !== $token ? $token : (string) ( $current['telegram']['token'] ?? '' ),
				'chat_id' => isset( $_POST['telegram_chat'] ) ? sanitize_text_field( wp_unslash( $_POST['telegram_chat'] ) ) : '',
				'events'  => array_values( array_map( 'sanitize_key', $events ) ),
			),
			'quiet_hours' => array(
				'enabled' => isset( $_POST['quiet_enabled'] ) ? 1 : 0,
				'from'    => self::time_value( $_POST['quiet_from'] ?? '23:00' ),
				'to'      => self::time_value( $_POST['quiet_to'] ?? '07:00' ),
			),
			'login_guard' => array(
				'enabled'      => isset( $_POST['guard_enabled'] ) ? 1 : 0,
				'max_attempts' => isset( $_POST['guard_max'] ) ? max( 1, min( 50, absint( $_POST['guard_max'] ) ) ) : 5,
				'window'       => isset( $_POST['guard_window'] ) ? max( 1, min( 1440, absint( $_POST['guard_window'] ) ) ) : 15,
				'auto_block'   => isset( $_POST['guard_block'] ) ? 1 : 0,
			),
			'allowed_roles'        => $roles ? $roles : array( 'administrator' ),
			'backup_before_update' => isset( $_POST['backup_before_update'] ) ? 1 : 0,
			'activity_days'        => isset( $_POST['activity_days'] ) ? max( 7, min( 365, absint( $_POST['activity_days'] ) ) ) : 90,
			'max_upload_mb'        => isset( $_POST['max_upload_mb'] ) ? max( 1, min( 128, absint( $_POST['max_upload_mb'] ) ) ) : 16,
			'standalone_app_url'   => isset( $_POST['standalone_app_url'] ) ? esc_url_raw( wp_unslash( $_POST['standalone_app_url'] ) ) : '',
			'cors_origins'         => self::parse_origins( $_POST['cors_origins'] ?? '' ),
		);

		SB_Settings::set( $update );
		SB_Activity::log( 'settings_updated', 'settings', 0, 'تنظیمات از پیشخوان تغییر کرد' );
		self::flash( 'تنظیمات ذخیره شد.' );
	}

	/**
	 * تجزیه فهرست منشأهای مجاز (هر خط یکی).
	 *
	 * @param string $raw ورودی.
	 * @return array
	 */
	private static function parse_origins( $raw ) {
		$lines = preg_split( '/[\r\n,]+/', (string) wp_unslash( $raw ) );
		$out   = array();

		foreach ( (array) $lines as $line ) {
			$line = trim( $line );

			if ( '' === $line ) {
				continue;
			}

			$line = esc_url_raw( $line );
			$line = rtrim( $line, '/' );

			if ( $line && ( 0 === strpos( $line, 'http://' ) || 0 === strpos( $line, 'https://' ) ) ) {
				$out[] = $line;
			}
		}

		return array_values( array_unique( $out ) );
	}

	/**
	 * اعتبارسنجی ساعت.
	 *
	 * @param mixed $value مقدار.
	 * @return string
	 */
	private static function time_value( $value ) {
		$value = sanitize_text_field( (string) wp_unslash( $value ) );
		if ( preg_match( '/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/', $value ) ) {
			return str_pad( $value, 5, '0', STR_PAD_LEFT );
		}
		return '23:00';
	}

	/**
	 * پیام موقت.
	 *
	 * @param string $message متن.
	 * @param string $type    نوع.
	 */
	private static function flash( $message, $type = 'success' ) {
		set_transient(
			'sb_admin_flash_' . get_current_user_id(),
			array(
				'message' => $message,
				'type'    => $type,
			),
			60
		);
	}
}
