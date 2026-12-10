<?php
/**
 * ابزارهای رمزنگاری و تولید کد.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * توابع کمکی امنیتی.
 */
class SB_Crypto {

	/**
	 * رشته تصادفی hex.
	 *
	 * @param int $bytes تعداد بایت.
	 * @return string
	 */
	public static function random_hex( $bytes = 32 ) {
		try {
			return bin2hex( random_bytes( $bytes ) );
		} catch ( Exception $e ) {
			if ( function_exists( 'openssl_random_pseudo_bytes' ) ) {
				return bin2hex( openssl_random_pseudo_bytes( $bytes ) );
			}
			return hash( 'sha256', uniqid( (string) wp_rand(), true ) . microtime( true ) );
		}
	}

	/**
	 * کد اتصال خوانا (بدون حروف مبهم).
	 *
	 * @param int $length طول کد.
	 * @return string
	 */
	public static function pairing_code( $length = 8 ) {
		$alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		$max      = strlen( $alphabet ) - 1;
		$code     = '';
		for ( $i = 0; $i < $length; $i++ ) {
			$code .= $alphabet[ wp_rand( 0, $max ) ];
		}
		return $code;
	}

	/**
	 * هش امن.
	 *
	 * @param string $value مقدار.
	 * @return string
	 */
	public static function hash( $value ) {
		return hash( 'sha256', (string) $value );
	}

	/**
	 * مقایسه ثابت‌زمان.
	 *
	 * @param string $known مقدار شناخته‌شده.
	 * @param string $user  مقدار ورودی.
	 * @return bool
	 */
	public static function equals( $known, $user ) {
		return is_string( $known ) && is_string( $user ) && hash_equals( $known, $user );
	}

	/**
	 * امضای HMAC.
	 *
	 * @param string $secret کلید.
	 * @param string $data   داده.
	 * @return string
	 */
	public static function hmac( $secret, $data ) {
		return hash_hmac( 'sha256', $data, $secret );
	}

	/**
	 * قالب استاندارد امضا.
	 *
	 * @param string $method متد.
	 * @param string $route  مسیر.
	 * @param string $ts     زمان.
	 * @param string $nonce  نانس.
	 * @param string $body   هش بدنه.
	 * @return string
	 */
	public static function signing_payload( $method, $route, $ts, $nonce, $body ) {
		return strtoupper( $method ) . "\n" . $route . "\n" . $ts . "\n" . $nonce . "\n" . $body;
	}

	/**
	 * توکن دستگاه.
	 *
	 * @return array{device_id:string,secret:string,token:string}
	 */
	public static function new_device_token() {
		$device_id = self::random_hex( 8 );
		$secret    = self::random_hex( 32 );
		return array(
			'device_id' => $device_id,
			'secret'    => $secret,
			'token'     => $device_id . '.' . $secret,
		);
	}
}
