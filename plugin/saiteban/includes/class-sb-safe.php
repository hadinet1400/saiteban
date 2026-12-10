<?php
/**
 * لایه ایمنی: هیچ خطای افزونه نباید کل سایت را از کار بیندازد.
 *
 * چرا؟
 * در نسخه ۱.۶.۰ بازسازی مسیرها به plugins_loaded منتقل شد؛ در آن لحظه
 * وردپرس هنوز $wp_rewrite را نساخته و add_rewrite_rule باعث خطای کشنده
 * در هر صفحه می‌شد. چون ثبت نسخه هم بعد از همان خطا بود، سایت در حلقه
 * خطا می‌ماند و بالا نمی‌آمد.
 *
 * این کلاس سه کار می‌کند:
 *   ۱. هر بخش افزونه جداگانه اجرا می‌شود؛ خطای یک بخش بقیه را نمی‌خواباند.
 *   ۲. خطاها ثبت می‌شوند و در پیشخوان نمایش داده می‌شوند.
 *   ۳. «حالت ایمن» امکان خاموش‌کردن بخش‌های عمومی اپ را بدون غیرفعال‌کردن
 *      کل افزونه می‌دهد.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * محافظ خطا و حالت ایمن.
 */
class SB_Safe {

	const OPTION_ERROR = 'saiteban_last_error';
	const OPTION_MODE  = 'saiteban_safe_mode';

	/**
	 * آیا هوک‌ها ثبت شده‌اند.
	 *
	 * @var bool
	 */
	private static $ready = false;

	/**
	 * ثبت هوک‌ها.
	 */
	public static function init() {
		if ( self::$ready ) {
			return;
		}

		self::$ready = true;

		add_action( 'shutdown', array( __CLASS__, 'capture_fatal' ) );
	}

	/**
	 * اجرای امن یک بخش افزونه.
	 *
	 * @param string   $label    نام بخش.
	 * @param callable $callback تابع.
	 * @return mixed خروجی تابع یا null در صورت خطا.
	 */
	public static function guard( $label, $callback ) {
		try {
			return call_user_func( $callback );
		} catch ( Throwable $error ) {
			self::record( $label, $error );
			return null;
		}
	}

	/**
	 * ثبت خطا.
	 *
	 * @param string    $label نام بخش.
	 * @param Throwable $error خطا.
	 */
	public static function record( $label, $error ) {
		$data = array(
			'label'   => (string) $label,
			'message' => $error->getMessage(),
			'file'    => self::short_path( $error->getFile() ),
			'line'    => (int) $error->getLine(),
			'time'    => time(),
			'version' => defined( 'SAITEBAN_VERSION' ) ? SAITEBAN_VERSION : '',
		);

		// ثبت روی option ممکن است در زمان shutdown خطا بدهد؛ نباید خطای تازه بسازد.
		try {
			update_option( self::OPTION_ERROR, $data, false );
		} catch ( Throwable $ignored ) {
			// نادیده: مهم این است که سایت بالا بماند.
		}

		if ( function_exists( 'error_log' ) ) {
			error_log( // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
				sprintf( '[saiteban] %s: %s in %s:%d', $label, $data['message'], $data['file'], $data['line'] )
			);
		}
	}

	/**
	 * کوتاه‌کردن مسیر فایل برای نمایش.
	 *
	 * @param string $path مسیر.
	 * @return string
	 */
	private static function short_path( $path ) {
		$path = (string) $path;

		if ( defined( 'WP_PLUGIN_DIR' ) ) {
			$path = str_replace( WP_PLUGIN_DIR . '/', '', $path );
		}

		if ( defined( 'ABSPATH' ) ) {
			$path = str_replace( ABSPATH, '', $path );
		}

		return $path;
	}

	/**
	 * ثبت خطای کشنده PHP که با try/catch گرفته نمی‌شود.
	 */
	public static function capture_fatal() {
		$error = error_get_last();

		if ( ! is_array( $error ) ) {
			return;
		}

		if ( ! in_array( (int) $error['type'], array( E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR ), true ) ) {
			return;
		}

		$file = isset( $error['file'] ) ? (string) $error['file'] : '';

		// فقط خطاهای همین افزونه ثبت شوند.
		if ( '' === $file || false === strpos( $file, 'saiteban' ) ) {
			return;
		}

		try {
			update_option(
				self::OPTION_ERROR,
				array(
					'label'   => 'fatal',
					'message' => isset( $error['message'] ) ? (string) $error['message'] : 'خطای کشنده',
					'file'    => self::short_path( $file ),
					'line'    => isset( $error['line'] ) ? (int) $error['line'] : 0,
					'time'    => time(),
					'version' => defined( 'SAITEBAN_VERSION' ) ? SAITEBAN_VERSION : '',
				),
				false
			);
		} catch ( Throwable $ignored ) {
			// نادیده.
		}
	}

	/**
	 * آخرین خطای ثبت‌شده.
	 *
	 * @return array|null
	 */
	public static function last_error() {
		$data = get_option( self::OPTION_ERROR, null );

		if ( ! is_array( $data ) || empty( $data['message'] ) ) {
			return null;
		}

		return $data;
	}

	/**
	 * پاک‌کردن خطای ثبت‌شده.
	 */
	public static function clear_error() {
		delete_option( self::OPTION_ERROR );
	}

	/**
	 * آیا حالت ایمن روشن است.
	 *
	 * @return bool
	 */
	public static function is_safe_mode() {
		return (bool) get_option( self::OPTION_MODE, 0 );
	}

	/**
	 * روشن/خاموش کردن حالت ایمن.
	 *
	 * @param bool $enabled وضعیت.
	 */
	public static function set_safe_mode( $enabled ) {
		update_option( self::OPTION_MODE, $enabled ? 1 : 0, false );
	}
}
