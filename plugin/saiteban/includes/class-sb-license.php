<?php
/**
 * اتصال به سرویس گارد ژاکت.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * فعال‌سازی و بررسی لایسنس.
 */
class SB_License {

	const API_PRIMARY   = 'https://guard.zhaket.com/api/';
	const API_SECONDARY = 'https://guard.zhaket.org/api/';
	const CACHE_TTL     = 86400;

	/**
	 * توکن محصول (از ثابت افزونه یا تنظیمات).
	 *
	 * @return string
	 */
	public static function product_token() {
		if ( defined( 'SAITEBAN_PRODUCT_TOKEN' ) && SAITEBAN_PRODUCT_TOKEN ) {
			return (string) SAITEBAN_PRODUCT_TOKEN;
		}
		return '';
	}

	/**
	 * وضعیت جاری لایسنس به‌همراه اطلاعات نمایشی.
	 *
	 * @return array
	 */
	public static function status() {
		$saved = SB_Settings::get( 'license', array() );
		$token = self::product_token();

		$state = array(
			'product_configured' => (bool) $token,
			'key'                => self::mask( $saved['key'] ?? '' ),
			'has_key'            => ! empty( $saved['key'] ),
			'status'             => $saved['status'] ?? '',
			'message'            => $saved['message'] ?? '',
			'plan'               => $saved['plan'] ?? '',
			'last_check'         => (int) ( $saved['last_check'] ?? 0 ),
			'valid'              => self::is_valid(),
			'demo'               => ! empty( $saved['demo'] ),
			'enforced'           => ! empty( $saved['enforced'] ),
			'blocking'           => self::is_blocking(),
		);

		if ( ! $token ) {
			$state['status']  = 'unlicensed';
			$state['message'] = 'نسخه بدون توکن محصول (حالت توسعه)؛ همه امکانات آزاد است.';
		} elseif ( $state['demo'] ) {
			$state['message'] = $state['has_key'] ? ( $state['message'] ?: 'حالت نمایشی فعال است.' ) : 'حالت نمایشی/آزمایشی فعال است؛ لایسنس لازم نیست.';
		} elseif ( ! $state['has_key'] ) {
			$state['status']  = 'inactive';
			$state['message'] = 'کد لایسنس وارد نشده است.';
		}

		return $state;
	}

	/**
	 * آیا لایسنس معتبر است.
	 *
	 * @return bool
	 */
	public static function is_valid() {
		$product = self::product_token();
		if ( ! $product ) {
			return true; // حالت توسعه: محدودیتی اعمال نمی‌شود.
		}

		$saved = SB_Settings::get( 'license', array() );
		if ( empty( $saved['key'] ) ) {
			return false;
		}

		return 'valid' === ( $saved['status'] ?? '' );
	}

	/**
	 * آیا لایسنس مانع عملیات نوشتن می‌شود؟
	 * فقط وقتی توکن محصول تنظیم شده، سخت‌گیری روشن باشد، حالت نمایشی خاموش
	 * و لایسنس معتبر نباشد.
	 *
	 * @return bool
	 */
	public static function is_blocking() {
		if ( ! self::product_token() ) {
			return false;
		}

		$saved = SB_Settings::get( 'license', array() );

		if ( ! empty( $saved['demo'] ) ) {
			return false;
		}

		if ( empty( $saved['enforced'] ) ) {
			return false;
		}

		return 'valid' !== ( $saved['status'] ?? '' );
	}

	/**
	 * تنظیم حالت نمایشی.
	 *
	 * @param bool $enabled فعال یا غیرفعال.
	 * @return array
	 */
	public static function set_demo( $enabled ) {
		$saved = SB_Settings::get( 'license', array() );

		$saved['demo'] = $enabled ? 1 : 0;

		SB_Settings::set( array( 'license' => $saved ) );

		return self::status();
	}

	/**
	 * تنظیم سخت‌گیری لایسنس.
	 *
	 * @param bool $enabled فعال یا غیرفعال.
	 * @return array
	 */
	public static function set_enforced( $enabled ) {
		$saved = SB_Settings::get( 'license', array() );

		$saved['enforced'] = $enabled ? 1 : 0;

		SB_Settings::set( array( 'license' => $saved ) );

		return self::status();
	}

	/**
	 * ماسک کردن کلید برای نمایش.
	 *
	 * @param string $key کلید.
	 * @return string
	 */
	private static function mask( $key ) {
		$key = (string) $key;
		if ( strlen( $key ) < 12 ) {
			return $key;
		}
		return substr( $key, 0, 6 ) . '••••' . substr( $key, -6 );
	}

	/**
	 * فعال‌سازی لایسنس با کد خریدار.
	 *
	 * @param string $license_key کد لایسنس.
	 * @return array
	 */
	public static function activate( $license_key ) {
		$license_key = trim( (string) $license_key );
		$product     = self::product_token();

		if ( ! $product ) {
			return array(
				'ok'      => false,
				'message' => 'این نسخه به محصول ژاکت متصل نیست؛ لایسنس لازم ندارد.',
			);
		}

		if ( '' === $license_key ) {
			return array(
				'ok'      => false,
				'message' => 'کد لایسنس را وارد کنید.',
			);
		}

		$response = self::request( 'install-license', array( 'product_token' => $product, 'token' => $license_key ) );
		$status   = self::interpret( $response );

		$saved = SB_Settings::get( 'license', array() );

		SB_Settings::set(
			array(
				'license' => array(
					'key'        => $license_key,
					'status'     => $status['status'],
					'message'    => $status['message'],
					'plan'       => $status['plan'],
					'last_check' => time(),
					'demo'       => ! empty( $saved['demo'] ) ? 1 : 0,
					'enforced'   => ! empty( $saved['enforced'] ) ? 1 : 0,
				),
			)
		);

		return array(
			'ok'      => 'valid' === $status['status'],
			'message' => $status['message'],
		);
	}

	/**
	 * بررسی مجدد (کرون روزانه).
	 *
	 * @return void
	 */
	public static function recheck() {
		$saved = SB_Settings::get( 'license', array() );

		if ( empty( $saved['key'] ) || ! self::product_token() ) {
			return;
		}

		if ( ! empty( $saved['last_check'] ) && ( time() - (int) $saved['last_check'] ) < self::CACHE_TTL ) {
			return;
		}

		$status = self::validate_key( $saved['key'] );

		SB_Settings::set(
			array(
				'license' => array(
					'key'        => $saved['key'],
					'status'     => $status['status'],
					'message'    => $status['message'],
					'plan'       => $status['plan'],
					'last_check' => time(),
					'demo'       => ! empty( $saved['demo'] ) ? 1 : 0,
					'enforced'   => ! empty( $saved['enforced'] ) ? 1 : 0,
				),
			)
		);
	}

	/**
	 * اعتبارسنجی کد.
	 *
	 * @param string $license_key کد.
	 * @return array
	 */
	public static function validate_key( $license_key ) {
		$response = self::request( 'validation-license', array( 'token' => $license_key ) );
		return self::interpret( $response );
	}

	/**
	 * تفسیر پاسخ سرویس گارد.
	 *
	 * @param mixed $response پاسخ.
	 * @return array{status:string,message:string,plan:string}
	 */
	private static function interpret( $response ) {
		if ( is_wp_error( $response ) ) {
			return array(
				'status'  => 'error',
				'message' => 'ارتباط با سرویس گارد برقرار نشد: ' . $response->get_error_message(),
				'plan'    => '',
			);
		}

		$data = is_array( $response ) ? $response : json_decode( (string) $response, true );

		if ( ! is_array( $data ) ) {
			return array(
				'status'  => 'error',
				'message' => 'پاسخ سرویس گارد قابل خواندن نبود.',
				'plan'    => '',
			);
		}

		if ( isset( $data['status'] ) && 'successful' === $data['status'] ) {
			$plan    = '';
			$message = '';

			if ( isset( $data['message'] ) ) {
				if ( is_array( $data['message'] ) ) {
					$message = implode( ' ', array_map( 'strval', $data['message'] ) );
				} else {
					$message = (string) $data['message'];
				}
			}

			if ( isset( $data['data'] ) && is_array( $data['data'] ) ) {
				$plan = isset( $data['data']['title'] ) ? (string) $data['data']['title'] : '';
			}

			return array(
				'status'  => 'valid',
				'message' => '' !== $message ? $message : 'لایسنس معتبر است.',
				'plan'    => $plan,
			);
		}

		$message = '';

		if ( isset( $data['message'] ) ) {
			if ( is_array( $data['message'] ) ) {
				$lines = array();
				foreach ( $data['message'] as $item ) {
					if ( is_array( $item ) ) {
						$lines = array_merge( $lines, array_map( 'strval', $item ) );
					} else {
						$lines[] = (string) $item;
					}
				}
				$message = implode( ' ', $lines );
			} else {
				$message = (string) $data['message'];
			}
		}

		return array(
			'status'  => 'invalid',
			'message' => '' !== $message ? $message : 'لایسنس معتبر نیست.',
			'plan'    => '',
		);
	}

	/**
	 * درخواست به سرویس گارد.
	 *
	 * @param string $method متد.
	 * @param array  $params پارامترها.
	 * @return array|WP_Error
	 */
	private static function request( $method, array $params ) {
		$params['domain'] = self::host();

		$urls = array(
			self::API_PRIMARY . $method,
			self::API_SECONDARY . $method,
		);

		$last_error = null;

		foreach ( $urls as $url ) {
			$response = wp_remote_get(
				add_query_arg( $params, $url ),
				array(
					'timeout'    => 15,
					'user-agent' => 'Siteban/' . SAITEBAN_VERSION . '; ' . home_url(),
				)
			);

			if ( is_wp_error( $response ) ) {
				$last_error = $response;
				continue;
			}

			$code = (int) wp_remote_retrieve_response_code( $response );
			if ( $code >= 200 && $code < 300 ) {
				return json_decode( (string) wp_remote_retrieve_body( $response ), true );
			}

			$last_error = new WP_Error( 'sb_guard_http', 'کد پاسخ ' . $code );
		}

		return $last_error ? $last_error : new WP_Error( 'sb_guard_unknown', 'خطای نامشخص' );
	}

	/**
	 * دامنه سایت بدون پروتکل.
	 *
	 * @return string
	 */
	public static function host() {
		$host = wp_parse_url( home_url(), PHP_URL_HOST );
		return $host ? $host : '';
	}
}
