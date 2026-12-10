<?php
/**
 * تنظیمات اپ و دستگاه‌ها از طریق REST.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر تنظیمات.
 */
class SB_Config {

	/**
	 * خواندن تنظیمات.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function show( $request ) {
		$settings = SB_Settings::all();
		$tg       = $settings['telegram'];

		$payload = array(
			'modules'      => SB_REST::active_modules(),
			'telegram'     => array(
				'enabled'   => (bool) $tg['enabled'],
				'has_token' => ! empty( $tg['token'] ),
				'token_hint'=> ! empty( $tg['token'] ) ? substr( $tg['token'], 0, 6 ) . '…' : '',
				'chat_id'   => (string) $tg['chat_id'],
				'events'    => array_values( (array) $tg['events'] ),
			),
			'quiet_hours'  => $settings['quiet_hours'],
			'login_guard'  => $settings['login_guard'],
			'backup_before_update' => (bool) $settings['backup_before_update'],
			'activity_days' => (int) $settings['activity_days'],
			'max_upload_mb' => (int) $settings['max_upload_mb'],
			'allowed_roles' => array_values( (array) $settings['allowed_roles'] ),
			'license'      => SB_License::status(),
			'app_url'      => SB_App::runtime_url(),
			'standalone_app_url' => (string) SB_Settings::get( 'standalone_app_url', '' ),
			'cors_origins'       => array_values( (array) SB_Settings::get( 'cors_origins', array() ) ),
			'permalink_ok' => SB_App::pretty_permalinks(),
			'events'       => array(
				array( 'slug' => 'order_new', 'label' => 'سفارش جدید' ),
				array( 'slug' => 'order_status', 'label' => 'تغییر وضعیت سفارش' ),
				array( 'slug' => 'comment_new', 'label' => 'دیدگاه جدید' ),
				array( 'slug' => 'user_new', 'label' => 'کاربر جدید' ),
				array( 'slug' => 'update_available', 'label' => 'بروزرسانی موجود' ),
				array( 'slug' => 'login_fail', 'label' => 'ورود ناموفق' ),
				array( 'slug' => 'ssl_expiring', 'label' => 'انقضای SSL' ),
				array( 'slug' => 'disk_low', 'label' => 'کمبود فضای هاست' ),
				array( 'slug' => 'all', 'label' => 'همه رویدادها' ),
			),
			'license_toggle' => array(
				'demo'     => ! empty( SB_Settings::get( 'license' )['demo'] ),
				'enforced' => ! empty( SB_Settings::get( 'license' )['enforced'] ),
			),
		);

		return rest_ensure_response( $payload );
	}

	/**
	 * ذخیره تنظیمات.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function save( $request ) {
		$update = array();

		$modules = $request->get_param( 'modules' );
		if ( is_array( $modules ) ) {
			$clean = array();
			foreach ( array( 'content', 'media', 'comments', 'health', 'users', 'woo', 'plugins', 'site' ) as $key ) {
				$clean[ $key ] = ! empty( $modules[ $key ] ) ? 1 : 0;
			}
			$update['modules'] = $clean;
		}

		$tg = $request->get_param( 'telegram' );
		if ( is_array( $tg ) ) {
			$current = SB_Settings::get( 'telegram', array() );
			$token   = isset( $tg['token'] ) ? trim( (string) $tg['token'] ) : '';

			if ( '' !== $token && ! preg_match( '/^[0-9]{6,12}:[A-Za-z0-9_-]{30,50}$/', $token ) ) {
				return SB_Auth::error( 'sb_bad_token', 'قالب توکن ربات تلگرام درست نیست.', 400 );
			}

			$update['telegram'] = array(
				'enabled' => ! empty( $tg['enabled'] ) ? 1 : 0,
				'token'   => '' !== $token ? $token : (string) ( $current['token'] ?? '' ),
				'chat_id' => isset( $tg['chat_id'] ) ? sanitize_text_field( (string) $tg['chat_id'] ) : (string) ( $current['chat_id'] ?? '' ),
				'events'  => isset( $tg['events'] ) && is_array( $tg['events'] ) ? array_values( array_map( 'sanitize_key', $tg['events'] ) ) : (array) ( $current['events'] ?? array() ),
			);
		}

		$quiet = $request->get_param( 'quiet_hours' );
		if ( is_array( $quiet ) ) {
			$update['quiet_hours'] = array(
				'enabled' => ! empty( $quiet['enabled'] ) ? 1 : 0,
				'from'    => self::time_value( $quiet['from'] ?? '23:00' ),
				'to'      => self::time_value( $quiet['to'] ?? '07:00' ),
			);
		}

		$guard = $request->get_param( 'login_guard' );
		if ( is_array( $guard ) ) {
			$update['login_guard'] = array(
				'enabled'      => ! empty( $guard['enabled'] ) ? 1 : 0,
				'max_attempts' => max( 1, min( 50, (int) ( $guard['max_attempts'] ?? 5 ) ) ),
				'window'       => max( 1, min( 1440, (int) ( $guard['window'] ?? 15 ) ) ),
				'auto_block'   => ! empty( $guard['auto_block'] ) ? 1 : 0,
			);
		}

		$roles = $request->get_param( 'allowed_roles' );
		if ( is_array( $roles ) ) {
			$valid = array_keys( wp_roles()->get_names() );
			$clean = array();
			foreach ( $roles as $role ) {
				$role = sanitize_key( (string) $role );
				if ( in_array( $role, $valid, true ) ) {
					$clean[] = $role;
				}
			}
			$update['allowed_roles'] = $clean ? $clean : array( 'administrator' );
		}

		if ( $request->has_param( 'backup_before_update' ) ) {
			$update['backup_before_update'] = filter_var( $request->get_param( 'backup_before_update' ), FILTER_VALIDATE_BOOLEAN ) ? 1 : 0;
		}

		if ( $request->has_param( 'activity_days' ) ) {
			$update['activity_days'] = max( 7, min( 365, (int) $request->get_param( 'activity_days' ) ) );
		}

		if ( $request->has_param( 'standalone_app_url' ) ) {
			$update['standalone_app_url'] = esc_url_raw( (string) $request->get_param( 'standalone_app_url' ) );
		}

		if ( $request->has_param( 'max_upload_mb' ) ) {
			$update['max_upload_mb'] = max( 1, min( 128, (int) $request->get_param( 'max_upload_mb' ) ) );
		}

		if ( $request->has_param( 'license_demo' ) ) {
			SB_License::set_demo( filter_var( $request->get_param( 'license_demo' ), FILTER_VALIDATE_BOOLEAN ) );
		}

		if ( $request->has_param( 'license_enforced' ) ) {
			SB_License::set_enforced( filter_var( $request->get_param( 'license_enforced' ), FILTER_VALIDATE_BOOLEAN ) );
		}

		if ( $update ) {
			SB_Settings::set( $update );
			SB_Activity::log( 'settings_updated', 'settings', 0, 'تنظیمات اپ تغییر کرد' );
		}

		return self::show( $request );
	}

	/**
	 * اعتبارسنجی ساعت.
	 *
	 * @param string $value مقدار.
	 * @return string
	 */
	private static function time_value( $value ) {
		$value = (string) $value;
		if ( preg_match( '/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/', $value ) ) {
			return str_pad( $value, 5, '0', STR_PAD_LEFT );
		}
		return '23:00';
	}

	/**
	 * تست ربات تلگرام.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function test_telegram( $request ) {
		$tg = SB_Settings::get( 'telegram', array() );

		if ( empty( $tg['token'] ) || empty( $tg['chat_id'] ) ) {
			return SB_Auth::error( 'sb_tg_missing', 'اول توکن ربات و شناسه چت را ذخیره کنید.', 400 );
		}

		$sent = SB_Notifier::send_telegram(
			$tg['token'],
			$tg['chat_id'],
			'<b>سایت‌بان متصل شد</b>' . "\n" . 'این پیام آزمایشی است؛ اعلان‌ها را در تنظیمات اپ روشن کنید.' . "\n\n" . esc_html( get_bloginfo( 'name' ) )
		);

		if ( is_wp_error( $sent ) ) {
			return SB_Auth::error( 'sb_tg_failed', 'ارسال ناموفق: ' . $sent->get_error_message(), 400 );
		}

		return rest_ensure_response( array( 'ok' => true, 'message' => 'پیام آزمایشی ارسال شد.' ) );
	}

	/**
	 * فعال‌سازی لایسنس.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function activate_license( $request ) {
		$key    = (string) $request->get_param( 'key' );
		$result = SB_License::activate( $key );

		if ( empty( $result['ok'] ) ) {
			return SB_Auth::error( 'sb_license_failed', $result['message'], 400 );
		}

		return rest_ensure_response(
			array(
				'ok'      => true,
				'message' => $result['message'],
				'license' => SB_License::status(),
			)
		);
	}

	/**
	 * لیست دستگاه‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function devices( $request ) {
		$current = SB_REST::device( $request );

		return rest_ensure_response(
			array(
				'items'   => SB_Auth::list_devices(),
				'current' => isset( $current['id'] ) ? (int) $current['id'] : 0,
			)
		);
	}

	/**
	 * ساخت کد اتصال از داخل اپ.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function create_pair_code( $request ) {
		$scope = SB_Auth::normalize_scope( (string) $request->get_param( 'scope' ) );
		$label = (string) $request->get_param( 'label' );

		$code = SB_Auth::create_pairing_code( $scope, get_current_user_id(), $label );

		return rest_ensure_response(
			array_merge(
				$code,
				array(
					'url' => add_query_arg( 'saiteban_pair', $code['code'], home_url( '/' ) ),
				)
			)
		);
	}

	/**
	 * ابطال دستگاه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function revoke_device( $request ) {
		$id = (int) $request->get_param( 'id' );

		if ( ! SB_Auth::revoke_device( $id ) ) {
			return SB_Auth::error( 'sb_failed', 'لغو دستگاه ممکن نشد.', 400 );
		}

		return rest_ensure_response( array( 'ok' => true, 'items' => SB_Auth::list_devices() ) );
	}
}
