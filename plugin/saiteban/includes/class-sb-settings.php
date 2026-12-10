<?php
/**
 * تنظیمات افزونه.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * خواندن/نوشتن تنظیمات.
 */
class SB_Settings {

	const OPTION = 'saiteban_settings';

	/**
	 * مقادیر پیش‌فرض.
	 *
	 * @return array
	 */
	public static function defaults() {
		return array(
			'modules'            => array(
				'content'  => 1,
				'media'    => 1,
				'comments' => 1,
				'health'   => 1,
				'users'    => 1,
				'woo'      => 1,
				'plugins'  => 1,
				'site'     => 1,
			),
			'telegram'           => array(
				'enabled' => 0,
				'token'   => '',
				'chat_id' => '',
				'events'  => array( 'order_new', 'order_status', 'comment_new', 'update_available', 'login_fail' ),
			),
			'quiet_hours'        => array(
				'enabled' => 0,
				'from'    => '23:00',
				'to'      => '07:00',
			),
			'license'            => array(
				'key'        => '',
				'status'     => '',
				'message'    => '',
				'plan'       => '',
				'last_check' => 0,
				'demo'       => 0,
				'enforced'   => 0,
			),
			'backup_before_update' => 1,
			'activity_days'      => 90,
			'login_guard'        => array(
				'enabled'      => 1,
				'max_attempts' => 5,
				'window'       => 15,
				'auto_block'   => 0,
			),
			'blocked_ips'        => array(),
			'allowed_roles'      => array( 'administrator', 'editor', 'shop_manager' ),
			'max_upload_mb'      => 16,
			'pairing_ttl'        => 600,
			'cors_origins'       => array(),
			'standalone_app_url' => '',
		);
	}

	/**
	 * نصب پیش‌فرض‌ها فقط اگر موجود نبود.
	 */
	public static function install_defaults() {
		$current = get_option( self::OPTION, null );
		if ( ! is_array( $current ) ) {
			add_option( self::OPTION, self::defaults(), '', 'no' );
			return;
		}
		update_option( self::OPTION, self::merge( self::defaults(), $current ), 'no' );
	}

	/**
	 * ادغام بازگشتی ساده.
	 *
	 * @param array $defaults پیش‌فرض.
	 * @param array $saved    ذخیره‌شده.
	 * @return array
	 */
	public static function merge( $defaults, $saved ) {
		foreach ( $saved as $key => $value ) {
			if ( is_array( $value ) && isset( $defaults[ $key ] ) && is_array( $defaults[ $key ] ) ) {
				$defaults[ $key ] = self::merge( $defaults[ $key ], $value );
			} else {
				$defaults[ $key ] = $value;
			}
		}
		return $defaults;
	}

	/**
	 * همه تنظیمات.
	 *
	 * @return array
	 */
	public static function all() {
		$saved = get_option( self::OPTION, array() );
		if ( ! is_array( $saved ) ) {
			$saved = array();
		}
		return self::merge( self::defaults(), $saved );
	}

	/**
	 * یک مقدار.
	 *
	 * @param string $key     کلید.
	 * @param mixed  $default پیش‌فرض.
	 * @return mixed
	 */
	public static function get( $key, $default = null ) {
		$all = self::all();
		if ( array_key_exists( $key, $all ) ) {
			return $all[ $key ];
		}
		return $default;
	}

	/**
	 * ذخیره چند کلید.
	 *
	 * @param array $values مقادیر.
	 */
	public static function set( array $values ) {
		$all = self::all();
		foreach ( $values as $key => $value ) {
			$all[ $key ] = $value;
		}
		update_option( self::OPTION, $all, 'no' );
	}

	/**
	 * آیا ماژول فعال است.
	 *
	 * @param string $module نام ماژول.
	 * @return bool
	 */
	public static function module_enabled( $module ) {
		$modules = self::get( 'modules', array() );
		if ( 'woo' === $module && ! class_exists( 'WooCommerce' ) ) {
			return false;
		}
		return ! empty( $modules[ $module ] );
	}

	/**
	 * دریافت لیست IPهای مسدود.
	 *
	 * @return array
	 */
	public static function blocked_ips() {
		$ips = self::get( 'blocked_ips', array() );
		return is_array( $ips ) ? array_values( array_filter( array_map( 'strval', $ips ) ) ) : array();
	}

	/**
	 * افزودن/حذف IP مسدود.
	 *
	 * @param string $ip     آی‌پی.
	 * @param bool   $block  مسدود یا آزاد.
	 * @return array
	 */
	public static function set_blocked_ip( $ip, $block = true ) {
		$ip  = trim( $ip );
		$ips = self::blocked_ips();
		if ( $block ) {
			if ( filter_var( $ip, FILTER_VALIDATE_IP ) && ! in_array( $ip, $ips, true ) ) {
				$ips[] = $ip;
			}
		} else {
			$ips = array_values( array_diff( $ips, array( $ip ) ) );
		}
		$ips = array_slice( $ips, -500 );
		self::set( array( 'blocked_ips' => $ips ) );
		return $ips;
	}
}
