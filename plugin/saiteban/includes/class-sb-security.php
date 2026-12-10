<?php
/**
 * لایه امنیتی: محدودیت IP مسدود و ثبت ورودهای موفق.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * محافظت‌های پایه.
 */
class SB_Security {

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		add_action( 'init', array( __CLASS__, 'enforce_blocked_ips' ), 1 );
		add_action( 'wp_login', array( __CLASS__, 'log_success' ), 20, 2 );
		add_filter( 'xmlrpc_enabled', array( __CLASS__, 'maybe_disable_xmlrpc' ) );
	}

	/**
	 * مسدودسازی IPهای فهرست‌شده.
	 */
	public static function enforce_blocked_ips() {
		$blocked = SB_Settings::blocked_ips();
		if ( empty( $blocked ) ) {
			return;
		}

		if ( is_user_logged_in() || ( defined( 'WP_CLI' ) && WP_CLI ) ) {
			return;
		}

		if ( in_array( SB_Auth::client_ip(), $blocked, true ) ) {
			status_header( 403 );
			nocache_headers();
			echo '<!doctype html><html dir="rtl"><meta charset="utf-8"><title>دسترسی مسدود است</title><body style="font-family:Tahoma,sans-serif;padding:40px;text-align:center"><h1>دسترسی مسدود است</h1><p>آدرس شبکه شما توسط مدیر سایت مسدود شده است.</p></body></html>';
			exit;
		}
	}

	/**
	 * ثبت ورود موفق.
	 *
	 * @param string  $user_login نام کاربری.
	 * @param WP_User $user       کاربر.
	 */
	public static function log_success( $user_login, $user ) {
		global $wpdb;

		$wpdb->insert(
			SB_Install::table( 'logins' ),
			array(
				'ip'         => SB_Auth::client_ip(),
				'username'   => substr( (string) $user_login, 0, 120 ),
				'success'    => 1,
				'user_agent' => isset( $_SERVER['HTTP_USER_AGENT'] ) ? substr( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ), 0, 200 ) : '',
				'created_at' => current_time( 'mysql', true ),
			),
			array( '%s', '%s', '%d', '%s', '%s' )
		);
	}

	/**
	 * آیا XML-RPC باید غیرفعال بماند.
	 *
	 * @param bool $enabled وضعیت.
	 * @return bool
	 */
	public static function maybe_disable_xmlrpc( $enabled ) {
		$blocked = SB_Settings::blocked_ips();
		if ( ! empty( $blocked ) && in_array( SB_Auth::client_ip(), $blocked, true ) ) {
			return false;
		}
		return $enabled;
	}

	/**
	 * تغییر رمز عبور کاربر بدون ایمیل.
	 *
	 * @param int    $user_id  شناسه.
	 * @param string $password رمز جدید.
	 * @return true|WP_Error
	 */
	public static function set_password( $user_id, $password ) {
		if ( strlen( (string) $password ) < 8 ) {
			return new WP_Error( 'sb_weak_password', 'رمز عبور باید حداقل ۸ کاراکتر باشد.', array( 'status' => 400 ) );
		}

		$result = wp_update_user(
			array(
				'ID'        => (int) $user_id,
				'user_pass' => (string) $password,
			)
		);

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		WP_Session_Tokens::get_instance( (int) $user_id )->destroy_all();

		return true;
	}
}
