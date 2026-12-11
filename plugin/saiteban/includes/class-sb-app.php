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
		// پیش از init، وردپرس $wp_rewrite را نساخته و این فراخوانی کشنده است.
		if ( ! isset( $GLOBALS['wp_rewrite'] ) || ! is_object( $GLOBALS['wp_rewrite'] ) ) {
			return;
		}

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

		if ( SB_Safe::is_safe_mode() ) {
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

		// فایل APK که همراه افزونه منتشر می‌شود؛ از دامنه خود سایت کاربر سرو می‌شود.
		if ( 0 === strpos( $path, 'apk/' ) ) {
			self::serve_apk( substr( $path, 4 ) );
			return;
		}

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

		// افزونه‌های کش صفحه نباید خروجی اپ را ذخیره کنند.
		if ( ! defined( 'DONOTCACHEPAGE' ) ) {
			define( 'DONOTCACHEPAGE', true );
		}
		if ( ! defined( 'DONOTCACHEOBJECT' ) ) {
			define( 'DONOTCACHEOBJECT', true );
		}

		nocache_headers();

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

		header( 'X-Robots-Tag: noindex, nofollow' );
		header( 'Content-Length: ' . filesize( $file ) );

		if ( self::is_head_request() ) {
			exit;
		}

		if ( 'apk' === $ext ) {
			while ( ob_get_level() > 0 ) {
				@ob_end_clean(); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			}
		}

		readfile( $file );
		exit;
	}

	/**
	 * ارسال فایل با پشتیبانی از Range (دانلود ادامه‌دار).
	 *
	 * @param string $file مسیر فایل.
	 * @return bool درست اگر پاسخ ارسال شد.
	 */
	private static function stream_range( $file ) {
		$size  = (int) filesize( $file );
		$start = 0;
		$end   = $size - 1;

		if ( empty( $_SERVER['HTTP_RANGE'] ) ) {
			return false;
		}

		$range = sanitize_text_field( wp_unslash( $_SERVER['HTTP_RANGE'] ) );

		if ( ! preg_match( '/^bytes=(\d*)-(\d*)$/', trim( $range ), $matches ) ) {
			return false;
		}

		if ( '' !== $matches[1] ) {
			$start = (int) $matches[1];
			if ( '' !== $matches[2] ) {
				$end = min( (int) $matches[2], $size - 1 );
			}
		} elseif ( '' !== $matches[2] ) {
			// bytes=-500 یعنی ۵۰۰ بایت آخر.
			$start = max( 0, $size - (int) $matches[2] );
		}

		if ( $start > $end || $start >= $size ) {
			status_header( 416 );
			header( 'Content-Range: bytes */' . $size );
			exit;
		}

		status_header( 206 );
		header( 'Content-Range: bytes ' . $start . '-' . $end . '/' . $size );
		header( 'Content-Length: ' . ( $end - $start + 1 ) );

		if ( self::is_head_request() ) {
			exit;
		}

		$handle = fopen( $file, 'rb' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen
		if ( ! $handle ) {
			return false;
		}

		// هر بافر باقی‌مانده پاک شود تا بایت‌های فایل بدون تغییر برسند.
		while ( ob_get_level() > 0 ) {
			@ob_end_clean(); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
		}


		fseek( $handle, $start );
		$remaining = $end - $start + 1;

		while ( $remaining > 0 && ! feof( $handle ) ) {
			$chunk = fread( $handle, min( 65536, $remaining ) );
			if ( false === $chunk ) {
				break;
			}
			echo $chunk; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
			$remaining -= strlen( $chunk );
		}

		fclose( $handle );
		return true;
	}

	/**
	 * آیا درخواست HEAD است.
	 *
	 * @return bool
	 */
	private static function is_head_request() {
		return isset( $_SERVER['REQUEST_METHOD'] ) && 'HEAD' === strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) );
	}

	/**
	 * مسیر ساده دانلود APK: ?saiteban_apk=1
	 *
	 * این مسیر به پیوند یکتا و قواعد بازنویسی وابسته نیست؛ روی هر هاستی کار می‌کند.
	 */
	public static function maybe_serve_apk() {
		if ( empty( $_GET['saiteban_apk'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}

		$name = isset( $_GET['file'] ) ? sanitize_file_name( wp_unslash( $_GET['file'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended

		self::serve_apk( '' !== $name ? $name : 'saiteban.apk' );
	}

	/**
	 * سرو فایل APK یا فهرست نسخه.
	 *
	 * @param string $name نام فایل.
	 */
	private static function serve_apk( $name ) {
		$name = basename( str_replace( '..', '', (string) $name ) );

		if ( '' === $name ) {
			$name = 'saiteban.apk';
		}

		if ( ! preg_match( '/^[a-z0-9.\-]+\.(apk|json|txt)$/i', $name ) ) {
			status_header( 404 );
			nocache_headers();
			echo 'Not found';
			exit;
		}

		// نام نسخه‌دار (saiteban-2.4.1.apk) به همان فایل اصلی اشاره می‌کند؛
		// نام یکتا هم برای نصب‌کننده خوشایندتر است و هم کش نمی‌شود.
		if ( preg_match( '/^saiteban-[0-9.]+\.[a-z]+$/i', $name ) ) {
			$name = preg_replace( '/^saiteban-[0-9.]+\./i', 'saiteban.', $name );
		}

		$file = SAITEBAN_DIR . 'apk/' . $name;

		if ( ! file_exists( $file ) || ! is_readable( $file ) ) {
			status_header( 404 );
			nocache_headers();
			header( 'Content-Type: text/plain; charset=utf-8' );
			echo 'این فایل در این نسخه افزونه نیست.';
			exit;
		}

		$ext = strtolower( pathinfo( $file, PATHINFO_EXTENSION ) );

		status_header( 200 );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'Referrer-Policy: no-referrer' );

		if ( 'apk' === $ext ) {
			// فایل نصب نباید فشرده یا بافر شود؛ اگر حتی یک بایت کم یا زیاد
			// شود، اندروید فایل را معیوب می‌بیند و «در حال نصب» گیر می‌کند.
			@ini_set( 'zlib.output_compression', 'Off' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.PHP.IniSet.Risky
			@ini_set( 'output_buffering', 'Off' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged, WordPress.PHP.IniSet.Risky

			while ( ob_get_level() > 0 ) {
				@ob_end_clean(); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged
			}

			// نوع محتوای درست تا مرورگر و نصب‌کننده فایل را APK بشناسند.
			header( 'Content-Type: application/vnd.android.package-archive' );
			header( 'Content-Disposition: attachment; filename="' . $name . '"' );
			// فایل نصب نباید از کش مرورگر بیاید؛ اگر نسخه عوض شود، کاربر
			// باید همیشه فایل تازه بگیرد (دلیل گیر کردن نصب، همین بود).
			header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
			header( 'Pragma: no-cache' );
			// دانلود ادامه‌دار (Range): روی اینترنت کند اگر اتصال قطع شود،
			// مرورگر از همان‌جا ادامه می‌دهد و نصب گیر نمی‌کند.
			header( 'Accept-Ranges: bytes' );
			if ( self::stream_range( $file ) ) {
				exit;
			}
		} else {
			header( 'Content-Type: application/json; charset=utf-8' );
			header( 'Cache-Control: no-cache, must-revalidate, max-age=0' );
		}

		header( 'X-Robots-Tag: noindex, nofollow' );
		header( 'Content-Length: ' . filesize( $file ) );

		if ( self::is_head_request() ) {
			exit;
		}

		readfile( $file );
		exit;
	}

	/**
	 * آدرس دانلود APK روی همین سایت.
	 *
	 * @return string
	 */
	public static function apk_url() {
		// مسیر ساده روی هر هاستی کار می‌کند و به بازنویسی وابسته نیست.
		// نسخه در آدرس می‌آید تا مرورگر هیچ‌وقت فایل کش‌شده قدیمی را ندهد؛
		// همین موضوع باعث می‌شد دانلود «قدیمی» باشد و نصب گیر کند.
		return add_query_arg(
			array(
				'saiteban_apk' => 1,
				'v'            => rawurlencode( self::apk_version_number() ),
			),
			home_url( '/' )
		);
	}

	/**
	 * شماره نسخه APK از فایل version.json.
	 *
	 * این تابع عمداً از apk_info استفاده نمی‌کند: apk_info خودش آدرس را
	 * از همین تابع می‌سازد و فراخوانی متقابل باعث حلقه بی‌پایان می‌شد.
	 *
	 * @return string
	 */
	private static function apk_version_number() {
		static $version = null;

		if ( null !== $version ) {
			return $version;
		}

		$json = SAITEBAN_DIR . 'apk/version.json';

		if ( file_exists( $json ) ) {
			$data = json_decode( (string) file_get_contents( $json ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions

			if ( is_array( $data ) && ! empty( $data['version'] ) ) {
				$version = (string) $data['version'];
				return $version;
			}
		}

		$version = SAITEBAN_VERSION;

		return $version;
	}

	/**
	 * آدرس نسخه‌دار APK با نام فایل مشخص.
	 *
	 * @return string
	 */
	public static function apk_versioned_url() {
		$version = self::apk_version_number();

		return add_query_arg(
			array(
				'saiteban_apk' => 1,
				'file'         => 'saiteban-' . $version . '.apk',
			),
			home_url( '/' )
		);
	}

	/**
	 * آدرس زیبای APK (اگر پیوند یکتا فعال باشد).
	 *
	 * @return string
	 */
	public static function apk_pretty_url() {
		if ( ! self::pretty_permalinks() ) {
			return '';
		}

		return home_url( '/' . SAITEBAN_APP_SLUG . '/apk/saiteban.apk' );
	}

	/**
	 * آدرس فهرست نسخه APK.
	 *
	 * @return string
	 */
	public static function apk_info_url() {
		if ( self::pretty_permalinks() ) {
			return home_url( '/' . SAITEBAN_APP_SLUG . '/apk/version.json' );
		}

		return add_query_arg(
			array(
				'saiteban_app'  => 1,
				'saiteban_path' => 'apk/version.json',
			),
			home_url( '/' )
		);
	}

	/**
	 * اطلاعات APK همراه افزونه.
	 *
	 * @return array{version:string,size:int,sha256:string,built:string,url:string,available:bool}
	 */
	public static function apk_info() {
		$file = SAITEBAN_DIR . 'apk/saiteban.apk';
		$meta = array(
			'version'   => '',
			'size'      => 0,
			'sha256'    => '',
			'built'     => '',
			'url'       => '',
			'available' => false,
		);

		if ( file_exists( $file ) && is_readable( $file ) ) {
			$meta['available'] = true;
			$meta['size']      = (int) filesize( $file );
			$meta['url']       = self::apk_url();

			// هش فقط وقتی فایل عوض شود محاسبه می‌شود؛ در هر بار بازکردن پیشخوان
			// دوباره روی ۲۳۵ کیلوبایت حساب نمی‌کنیم.
			$stamp = (int) filemtime( $file );
			$cache = get_transient( 'sb_apk_info' );

			if ( is_array( $cache ) && isset( $cache['stamp'] ) && (int) $cache['stamp'] === $stamp && ! empty( $cache['sha256'] ) ) {
				$meta['sha256'] = (string) $cache['sha256'];
			} elseif ( function_exists( 'hash_file' ) ) {
				$meta['sha256'] = (string) hash_file( 'sha256', $file );
				set_transient( 'sb_apk_info', array( 'stamp' => $stamp, 'sha256' => $meta['sha256'] ), DAY_IN_SECONDS );
			}
		}

		$json = SAITEBAN_DIR . 'apk/version.json';

		if ( file_exists( $json ) ) {
			$data = json_decode( (string) file_get_contents( $json ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions

			if ( is_array( $data ) ) {
				foreach ( array( 'version', 'built', 'sha256', 'url' ) as $key ) {
					if ( ! empty( $data[ $key ] ) && empty( $meta[ $key ] ) ) {
						$meta[ $key ] = (string) $data[ $key ];
					}
				}
			}
		}

		if ( '' === $meta['version'] ) {
			$meta['version'] = SAITEBAN_VERSION;
		}

		if ( '' === $meta['url'] && $meta['available'] ) {
			$meta['url'] = self::apk_url();
		}

		return $meta;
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
