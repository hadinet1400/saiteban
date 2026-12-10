<?php
/**
 * سرو کردن اپلیکیشن وب نصب‌شدنی از روی خود سایت.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * مسیر /saiteban/ و فایل‌های PWA.
 */
class SB_App {

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'add_rewrite_rules' ), 5 );
		add_filter( 'query_vars', array( __CLASS__, 'query_vars' ) );
		add_action( 'template_redirect', array( __CLASS__, 'serve' ), 0 );
	}

	/**
	 * افزودن قواعد بازنویسی.
	 */
	public static function add_rewrite_rules() {
		add_rewrite_rule( '^' . SAITEBAN_APP_SLUG . '/?$', 'index.php?saiteban_app=1', 'top' );
		add_rewrite_rule( '^' . SAITEBAN_APP_SLUG . '/(.+)$', 'index.php?saiteban_app=1&saiteban_path=$matches[1]', 'top' );
	}

	/**
	 * متغیرهای کوئری.
	 *
	 * @param array $vars متغیرها.
	 * @return array
	 */
	public static function query_vars( $vars ) {
		$vars[] = 'saiteban_app';
		$vars[] = 'saiteban_path';
		return $vars;
	}

	/**
	 * آدرس اپ.
	 *
	 * @return string
	 */
	public static function app_url() {
		return home_url( '/' . SAITEBAN_APP_SLUG . '/' );
	}

	/**
	 * آیا پیوندهای یکتا فعال است.
	 *
	 * @return bool
	 */
	public static function pretty_permalinks() {
		return (bool) get_option( 'permalink_structure' );
	}

	/**
	 * آدرس اپ با در نظر گرفتن حالت جایگزین.
	 *
	 * @return string
	 */
	public static function runtime_url() {
		if ( self::pretty_permalinks() ) {
			return self::app_url();
		}
		return home_url( '/?saiteban_app=1' );
	}

	/**
	 * آدرس اتصال: یک لینک که آدرس سایت و کد را با هم دارد.
	 *
	 * @param string $code کد اتصال.
	 * @return string
	 */
	public static function connect_url( $code ) {
		return self::runtime_url() . '#/pair?c=' . rawurlencode( (string) $code );
	}

	/**
	 * آدرس اتصال برای اپ نصب‌شده روی گوشی.
	 *
	 * @param string $code کد اتصال.
	 * @return string
	 */
	public static function standalone_connect_url( $code ) {
		$external = trim( (string) SB_Settings::get( 'standalone_app_url', '' ) );

		if ( '' === $external ) {
			return '';
		}

		return esc_url_raw(
			add_query_arg(
				array(
					'site' => home_url( '/' ),
					'c'    => (string) $code,
				),
				$external
			) . '#/pair?c=' . rawurlencode( (string) $code )
		);
	}

	/**
	 * سرو کردن فایل اپ.
	 */
	public static function serve() {
		if ( ! get_query_var( 'saiteban_app' ) ) {
			return;
		}

		$path = (string) get_query_var( 'saiteban_path' );
		$path = wp_unslash( $path );
		$path = rawurldecode( $path );
		$path = ltrim( $path, '/' );

		if ( '' === $path ) {
			$path = 'index.html';
		}

		// پشتیبانی از مسیرهای کلاینتی SPA (hash routing نیازی ندارد، ولی امن است).
		if ( ! preg_match( '/\.[a-z0-9]{2,5}$/i', $path ) ) {
			$path = 'index.html';
		}

		$path = str_replace( array( "\0", '..' ), '', $path );

		$base = realpath( SAITEBAN_DIR . 'app' );
		if ( ! $base ) {
			status_header( 500 );
			nocache_headers();
			echo 'App directory missing';
			exit;
		}

		$file = realpath( $base . DIRECTORY_SEPARATOR . $path );

		if ( ! $file || 0 !== strpos( $file, $base . DIRECTORY_SEPARATOR ) ) {
			status_header( 404 );
			nocache_headers();
			echo 'Not found';
			exit;
		}

		$ext  = strtolower( pathinfo( $file, PATHINFO_EXTENSION ) );
		$mime = self::mime( $ext );

		if ( ! $mime ) {
			status_header( 403 );
			nocache_headers();
			echo 'Forbidden';
			exit;
		}

		status_header( 200 );
		header( 'Content-Type: ' . $mime . '; charset=utf-8' );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Referrer-Policy: no-referrer' );
		header( 'X-Frame-Options: SAMEORIGIN' );
		header( 'Permissions-Policy: camera=(self), microphone=()' );

		if ( 'sw.js' === basename( $file ) ) {
			header( 'Service-Worker-Allowed: /' . SAITEBAN_APP_SLUG . '/' );
		}

		if ( in_array( $ext, array( 'html', 'webmanifest', 'json' ), true ) || 'sw.js' === basename( $file ) ) {
			header( 'Cache-Control: no-cache, must-revalidate, max-age=0' );
		} else {
			header( 'Cache-Control: public, max-age=86400' );
		}

		header( 'Content-Length: ' . filesize( $file ) );
		readfile( $file );
		exit;
	}

	/**
	 * نگاشت پسوند به نوع محتوا.
	 *
	 * @param string $ext پسوند.
	 * @return string|false
	 */
	private static function mime( $ext ) {
		$map = array(
			'html'        => 'text/html',
			'js'          => 'application/javascript',
			'css'         => 'text/css',
			'json'        => 'application/json',
			'webmanifest' => 'application/manifest+json',
			'png'         => 'image/png',
			'svg'         => 'image/svg+xml',
			'ico'         => 'image/x-icon',
			'webp'        => 'image/webp',
			'txt'         => 'text/plain',
			'woff2'       => 'font/woff2',
		);

		return isset( $map[ $ext ] ) ? $map[ $ext ] : false;
	}
}
