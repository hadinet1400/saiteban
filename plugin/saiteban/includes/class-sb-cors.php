<?php
/**
 * پشتیبانی CORS برای اپ مستقل.
 *
 * اپ می‌تواند روی دامنه دیگری (مثلاً GitHub Pages) نصب شود و به این سایت وصل شود.
 * احراز هویت با کلید دستگاه است، نه کوکی؛ بنابراین نیازی به Allow-Credentials نیست.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * هدرهای CORS و پاسخ Preflight.
 */
class SB_Cors {

	/**
	 * هدرهای مجاز.
	 */
	const HEADERS = 'Authorization, X-SB-Authorization, X-SB-Timestamp, X-SB-Nonce, X-SB-Route, X-SB-Signature, Content-Type, Accept, X-Requested-With';

	/**
	 * ثبت هوک‌ها.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'handle' ), 0 );
	}

	/**
	 * آیا درخواست مربوط به API سایت‌بان است.
	 *
	 * @return bool
	 */
	private static function is_api_request() {
		$uri = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '';

		// درگاه اپ که بدون /wp-json کار می‌کند.
		if ( isset( $_GET['saiteban_api'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return true;
		}

		if ( false !== strpos( $uri, '/' . SAITEBAN_APP_SLUG . '/api' ) ) {
			return true;
		}

		if ( false !== strpos( $uri, 'action=saiteban_api' ) ) {
			return true;
		}

		if ( false !== strpos( $uri, '/wp-json/' . SAITEBAN_REST_NS ) ) {
			return true;
		}

		// پیوند یکتای ساده: ?rest_route=/saiteban/v1/... (ممکن است URL-encoded باشد).
		$rest_route = isset( $_GET['rest_route'] ) ? (string) wp_unslash( $_GET['rest_route'] ) : '';

		if ( '' !== $rest_route && 0 === strpos( ltrim( $rest_route, '/' ), SAITEBAN_REST_NS ) ) {
			return true;
		}

		// پشتیبان: نسخه کدشده و خامِ پارامتر در URI.
		if ( preg_match( '/rest_route=([%A-Za-z0-9\/_-]*' . preg_quote( SAITEBAN_REST_NS, '/' ) . ')/', $uri, $matches ) ) {
			return true;
		}

		if ( false !== strpos( urldecode( $uri ), 'rest_route=/' . SAITEBAN_REST_NS ) ) {
			return true;
		}

		return false;
	}

	/**
	 * منشأهای مجاز.
	 *
	 * @return array
	 */
	private static function allowed_origins() {
		$list = SB_Settings::get( 'cors_origins', array() );

		if ( ! is_array( $list ) ) {
			return array();
		}

		return array_values( array_filter( array_map( 'trim', array_map( 'strval', $list ) ) ) );
	}

	/**
	 * انتخاب مقدار Access-Control-Allow-Origin.
	 *
	 * @param string $origin منشأ درخواست.
	 * @return string خالی یعنی رد.
	 */
	private static function resolve_origin( $origin ) {
		$allowed = self::allowed_origins();

		// فهرست خالی = همه منشأها مجاز (احراز هویت با کلید دستگاه انجام می‌شود).
		if ( empty( $allowed ) ) {
			return '*';
		}

		if ( ! $origin ) {
			return '';
		}

		foreach ( $allowed as $item ) {
			if ( '*' === $item || strtolower( rtrim( $item, '/' ) ) === strtolower( rtrim( $origin, '/' ) ) ) {
				return $origin;
			}
		}

		return '';
	}

	/**
	 * اعمال هدرها.
	 */
	public static function handle() {
		if ( ! self::is_api_request() ) {
			return;
		}

		$origin = isset( $_SERVER['HTTP_ORIGIN'] ) ? esc_url_raw( wp_unslash( $_SERVER['HTTP_ORIGIN'] ) ) : '';
		$allow  = self::resolve_origin( $origin );

		if ( '' === $allow ) {
			return;
		}

		header( 'Access-Control-Allow-Origin: ' . $allow );

		if ( '*' !== $allow ) {
			header( 'Vary: Origin', false );
		}

		header( 'Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS' );
		header( 'Access-Control-Allow-Headers: ' . self::HEADERS );
		header( 'Access-Control-Expose-Headers: X-WP-Total, X-WP-TotalPages' );
		header( 'Access-Control-Max-Age: 600' );

		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) : 'GET';

		if ( 'OPTIONS' === $method ) {
			status_header( 204 );
			nocache_headers();
			exit;
		}
	}
}
