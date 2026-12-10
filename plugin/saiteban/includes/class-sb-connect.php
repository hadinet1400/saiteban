<?php
/**
 * درگاه اتصال و ورود یک‌بارمصرف به پیشخوان.
 *
 * چرا درگاه جدا؟
 * بعضی هاست‌ها و افزونه‌های امنیتی مسیر /wp-json/ را می‌بندند یا هدر CORS را حذف
 * می‌کنند. اپ با این درگاه می‌تواند همان API را از مسیر سادهٔ خود سایت
 * (?saiteban_api=1) یا از admin-ajax صدا بزند و بدون /wp-json کار کند.
 *
 * ورود به پیشخوان:
 * اپ یک لینک یک‌بارمصرف با عمر ۲ دقیقه می‌گیرد که کاربر را با همان حساب
 * مالک دستگاه وارد wp-admin می‌کند؛ بدون اینکه رمز وردپرس جایی ذخیره شود.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * درگاه API و ورود یک‌بارمصرف.
 */
class SB_Connect {

	const LOGIN_TTL = 120;

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'rewrite_rules' ), 6 );
		add_filter( 'query_vars', array( __CLASS__, 'query_vars' ) );

		// درگاه: /saiteban/api/ و ?saiteban_api=1
		add_action( 'template_redirect', array( __CLASS__, 'maybe_serve_api' ), 0 );
		add_action( 'wp_ajax_nopriv_saiteban_api', array( __CLASS__, 'serve_api' ) );
		add_action( 'wp_ajax_saiteban_api', array( __CLASS__, 'serve_api' ) );

		// ورود یک‌بارمصرف به پیشخوان.
		add_action( 'template_redirect', array( __CLASS__, 'maybe_login' ), 1 );
	}

	/**
	 * قواعد بازنویسی.
	 */
	public static function rewrite_rules() {
		if ( ! isset( $GLOBALS['wp_rewrite'] ) || ! is_object( $GLOBALS['wp_rewrite'] ) ) {
			return;
		}

		add_rewrite_rule( '^' . SAITEBAN_APP_SLUG . '/api/?$', 'index.php?saiteban_api=1', 'top' );
	}

	/**
	 * متغیرهای کوئری.
	 *
	 * @param array $vars متغیرها.
	 * @return array
	 */
	public static function query_vars( $vars ) {
		$vars[] = 'saiteban_api';
		return $vars;
	}

	/* ---------- درگاه API ---------- */

	/**
	 * اگر درخواست مربوط به درگاه است، پاسخ می‌دهد.
	 */
	public static function maybe_serve_api() {
		if ( SB_Safe::is_safe_mode() ) {
			return;
		}

		if ( get_query_var( 'saiteban_api' ) || isset( $_GET['saiteban_api'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			self::serve_api();
		}
	}

	/**
	 * اجرای همان مسیر REST از مسیر سادهٔ سایت.
	 */
	public static function serve_api() {
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
		if ( ! defined( 'DONOTCACHEOBJECT' ) ) {
			define( 'DONOTCACHEOBJECT', true );
		}

		nocache_headers();

		$request = self::build_request();

		if ( is_wp_error( $request ) ) {
			status_header( 400 );
			header( 'Content-Type: application/json; charset=utf-8' );
			echo wp_json_encode(
				array(
					'code'    => $request->get_error_code(),
					'message' => $request->get_error_message(),
					'data'    => array( 'status' => 400 ),
				),
				JSON_UNESCAPED_UNICODE
			);
			exit;
		}

		try {
			$server   = rest_get_server();
			$response = $server->dispatch( $request );
			$payload  = $server->response_to_data( $response, false );
			$status   = $response->get_status();
		} catch ( Throwable $error ) {
			SB_Safe::record( 'gateway', $error );

			status_header( 500 );
			header( 'Content-Type: application/json; charset=utf-8' );
			echo wp_json_encode(
				array(
					'code'    => 'sb_internal',
					'message' => 'خطای داخلی سایت. در پیشخوان: سایت‌بان → بررسی و سلامت.',
					'data'    => array( 'status' => 500 ),
				),
				JSON_UNESCAPED_UNICODE
			);
			exit;
		}

		status_header( $status );
		header( 'Content-Type: application/json; charset=utf-8' );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'X-Robots-Tag: noindex, nofollow' );

		echo wp_json_encode( $payload, JSON_UNESCAPED_UNICODE );
		exit;
	}

	/**
	 * ساخت درخواست REST از درخواست فعلی.
	 *
	 * @return WP_REST_Request|WP_Error
	 */
	private static function build_request() {
		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) : 'GET';
		$route  = '';

		if ( ! empty( $_SERVER['HTTP_X_SB_ROUTE'] ) ) {
			$route = sanitize_text_field( wp_unslash( $_SERVER['HTTP_X_SB_ROUTE'] ) );
		} elseif ( ! empty( $_GET['sb_route'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$route = sanitize_text_field( wp_unslash( $_GET['sb_route'] ) );
		} elseif ( ! empty( $_GET['route'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$route = sanitize_text_field( wp_unslash( $_GET['route'] ) );
		}

		$route = '/' . ltrim( (string) $route, '/' );

		if ( 0 !== strpos( $route, '/' . SAITEBAN_REST_NS . '/' ) ) {
			return new WP_Error( 'sb_bad_route', 'مسیر درخواست معتبر نیست.' );
		}

		$request = new WP_REST_Request( $method, $route );

		foreach ( $_SERVER as $key => $value ) {
			if ( 0 === strpos( (string) $key, 'HTTP_' ) ) {
				$request->set_header( strtolower( str_replace( '_', '-', substr( $key, 5 ) ) ), (string) wp_unslash( $value ) );
			}
		}

		$content_type = isset( $_SERVER['CONTENT_TYPE'] ) ? sanitize_text_field( wp_unslash( $_SERVER['CONTENT_TYPE'] ) ) : '';
		if ( '' !== $content_type ) {
			$request->set_header( 'content-type', $content_type );
		}

		// پارامترهای متنی آدرس (به‌جز پارامترهای خود درگاه).
		$query = array();
		foreach ( $_GET as $key => $value ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			if ( in_array( $key, array( 'saiteban_api', 'route', 'rest_route' ), true ) ) {
				continue;
			}
			$query[ sanitize_key( $key ) ] = wp_unslash( $value );
		}
		$request->set_query_params( $query );

		// بدنه JSON یا فرم.
		if ( in_array( $method, array( 'POST', 'PUT', 'PATCH' ), true ) ) {
			if ( false !== strpos( $content_type, 'multipart/form-data' ) ) {
				$body = false;
			} else {
				$body = file_get_contents( 'php://input' );
			}

			if ( ! is_string( $body ) ) {
				// آپلود فایل از اپ: همان فایل‌هایی که PHP دریافت کرده به REST داده می‌شوند.
				$files = array();
				foreach ( (array) $_FILES as $field => $file ) { // phpcs:ignore WordPress.Security.NonceVerification.Missing
					$files[ $field ] = $file;
				}
				if ( $files ) {
					$request->set_file_params( $files );
				}
				$request->set_body_params( wp_unslash( $_POST ) ); // phpcs:ignore WordPress.Security.NonceVerification.Missing
			} elseif ( '' !== $body ) {
				$request->set_body( $body );

				// parse_json_params() در وردپرس protected است و از بیرون قابل صدا زدن نیست.
				// بدنه را خودمان رمزگشایی می‌کنیم؛ این کار text/plain را هم پوشش می‌دهد
				// (text/plain درخواست را «ساده» نگه می‌دارد و preflight ندارد).
				$decoded = json_decode( $body, true );

				if ( is_array( $decoded ) ) {
					$request->set_body_params( $decoded );
				}
			} elseif ( false !== strpos( $content_type, 'application/x-www-form-urlencoded' ) ) {
				$request->set_body_params( wp_unslash( $_POST ) ); // phpcs:ignore WordPress.Security.NonceVerification.Missing
			}
		}

		return $request;
	}

	/* ---------- ورود یک‌بارمصرف به پیشخوان ---------- */

	/**
	 * مسیر REST برای گرفتن لینک ورود.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rest_login_link( $request ) {
		if ( ! current_user_can( 'manage_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'این دستگاه اجازه ورود به پیشخوان را ندارد.', 403 );
		}

		$device = SB_REST::device( $request );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'url'     => self::create_login_url( get_current_user_id(), isset( $device['device_id'] ) ? (string) $device['device_id'] : '' ),
				'expires' => self::LOGIN_TTL,
			)
		);
	}

	/**
	 * ساخت لینک ورود یک‌بارمصرف.
	 *
	 * @param int    $user_id   شناسه کاربر.
	 * @param string $device_id شناسه دستگاه.
	 * @return string
	 */
	public static function create_login_url( $user_id, $device_id = '' ) {
		$token = bin2hex( random_bytes( 24 ) );

		set_transient(
			'sb_login_' . SB_Crypto::hash( $token ),
			array(
				'user_id' => (int) $user_id,
				'device'  => (string) $device_id,
				'ip'      => SB_Auth::client_ip(),
			),
			self::LOGIN_TTL
		);

		return add_query_arg( 'saiteban_login', $token, home_url( '/' ) );
	}

	/**
	 * مصرف لینک ورود.
	 */
	public static function maybe_login() {
		if ( empty( $_GET['saiteban_login'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}

		if ( SB_Safe::is_safe_mode() ) {
			return;
		}

		// کش سایت نباید این لینک یک‌بارمصرف را نگه دارد.
		nocache_headers();
		header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
		// نشانی ورود نباید از طریق Referer به سایت دیگری درز کند
		// (وگرنه هر اسکریپتی که روی صفحه باشد می‌تواند همان نشست را بگیرد).
		header( 'Referrer-Policy: no-referrer' );
		header( 'X-Robots-Tag: noindex, nofollow' );
		header( 'X-Content-Type-Options: nosniff' );

		$token = sanitize_text_field( wp_unslash( $_GET['saiteban_login'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		if ( ! preg_match( '/^[a-f0-9]{48}$/', $token ) ) {
			return;
		}

		$key  = 'sb_login_' . SB_Crypto::hash( $token );
		$data = get_transient( $key );

		if ( ! is_array( $data ) || empty( $data['user_id'] ) ) {
			wp_safe_redirect( admin_url( 'index.php?saiteban_enter=expired' ) );
			exit;
		}

		// یک‌بارمصرف: پیش از ورود پاک می‌شود تا حتی خطای بعدی هم دوباره قابل استفاده نباشد.
		delete_transient( $key );

		$user = get_user_by( 'id', (int) $data['user_id'] );

		if ( ! $user ) {
			wp_safe_redirect( admin_url( 'index.php?saiteban_enter=expired' ) );
			exit;
		}

		wp_set_current_user( (int) $user->ID );
		wp_set_auth_cookie( (int) $user->ID, true, is_ssl() );

		SB_Activity::log( 'admin_login', 'device', 0, 'ورود به پیشخوان از اپ سایت‌بان', (int) $user->ID );

		wp_safe_redirect( admin_url( 'index.php?saiteban_enter=1' ) );
		exit;
	}
}
