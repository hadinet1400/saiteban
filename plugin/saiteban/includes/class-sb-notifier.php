<?php
/**
 * اعلان‌ها: صندوق درون‌برنامه‌ای + تلگرام + پایش روزانه.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * موتور اعلان.
 */
class SB_Notifier {

	/**
	 * ثبت هوک‌ها.
	 */
	public static function init() {
		add_action( 'woocommerce_new_order', array( __CLASS__, 'on_new_order' ), 20, 2 );
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'on_order_status' ), 20, 4 );
		add_action( 'wp_insert_comment', array( __CLASS__, 'on_comment' ), 20, 2 );
		add_action( 'user_register', array( __CLASS__, 'on_user' ), 20, 1 );
		add_action( 'wp_login_failed', array( __CLASS__, 'on_login_failed' ), 20, 1 );
		add_action( SB_Install::CRON_HOOK, array( __CLASS__, 'run_daily' ) );
	}

	/**
	 * ثبت اعلان و ارسال به تلگرام.
	 *
	 * @param string $type        نوع.
	 * @param string $title       عنوان.
	 * @param string $body        متن.
	 * @param string $object_type نوع آبجکت.
	 * @param int    $object_id   شناسه.
	 * @return int
	 */
	public static function push( $type, $title, $body = '', $object_type = '', $object_id = 0 ) {
		global $wpdb;

		$wpdb->insert(
			SB_Install::table( 'notifications' ),
			array(
				'type'        => substr( (string) $type, 0, 40 ),
				'title'       => substr( (string) $title, 0, 200 ),
				'body'        => (string) $body,
				'object_type' => substr( (string) $object_type, 0, 30 ),
				'object_id'   => (int) $object_id,
				'is_read'     => 0,
				'created_at'  => current_time( 'mysql', true ),
			),
			array( '%s', '%s', '%s', '%s', '%d', '%d', '%s' )
		);

		$id = (int) $wpdb->insert_id;

		self::maybe_telegram( $type, $title, $body );

		return $id;
	}

	/**
	 * ارسال تلگرام در صورت فعال بودن.
	 *
	 * @param string $type  نوع.
	 * @param string $title عنوان.
	 * @param string $body  متن.
	 * @return void
	 */
	public static function maybe_telegram( $type, $title, $body ) {
		$tg = SB_Settings::get( 'telegram', array() );

		if ( empty( $tg['enabled'] ) || empty( $tg['token'] ) || empty( $tg['chat_id'] ) ) {
			return;
		}

		$events = isset( $tg['events'] ) ? (array) $tg['events'] : array();
		if ( ! in_array( $type, $events, true ) && ! in_array( 'all', $events, true ) ) {
			return;
		}

		if ( self::in_quiet_hours() ) {
			return;
		}

		$text = '<b>' . self::esc( $title ) . '</b>';
		if ( '' !== $body ) {
			$text .= "\n" . self::esc( $body );
		}
		$text .= "\n\n" . self::esc( get_bloginfo( 'name' ) );

		self::send_telegram( $tg['token'], $tg['chat_id'], $text );
	}

	/**
	 * ارسال پیام تلگرام.
	 *
	 * @param string $token   توکن ربات.
	 * @param string $chat_id چت.
	 * @param string $text    متن HTML.
	 * @return true|WP_Error
	 */
	public static function send_telegram( $token, $chat_id, $text ) {
		$token = trim( (string) $token );
		if ( ! preg_match( '/^[0-9]{6,12}:[A-Za-z0-9_-]{30,50}$/', $token ) ) {
			return new WP_Error( 'sb_tg_token', 'قالب توکن ربات تلگرام درست نیست.' );
		}

		$response = wp_remote_post(
			'https://api.telegram.org/bot' . $token . '/sendMessage',
			array(
				'timeout' => 12,
				'headers' => array( 'Content-Type' => 'application/json' ),
				'body'    => wp_json_encode(
					array(
						'chat_id'                  => $chat_id,
						'text'                     => $text,
						'parse_mode'               => 'HTML',
						'disable_web_page_preview' => true,
					)
				),
			)
		);

		if ( is_wp_error( $response ) ) {
			return $response;
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		if ( $code < 200 || $code >= 300 ) {
			$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );
			$msg  = isset( $data['description'] ) ? $data['description'] : 'پاسخ نامعتبر تلگرام';
			return new WP_Error( 'sb_tg_api', $msg );
		}

		return true;
	}

	/**
	 * در ساعات سکوت هستیم؟
	 *
	 * @return bool
	 */
	public static function in_quiet_hours() {
		$q = SB_Settings::get( 'quiet_hours', array() );
		if ( empty( $q['enabled'] ) ) {
			return false;
		}

		$now  = (int) current_time( 'H' ) * 60 + (int) current_time( 'i' );
		$from = self::to_minutes( $q['from'] ?? '23:00' );
		$to   = self::to_minutes( $q['to'] ?? '07:00' );

		if ( $from === $to ) {
			return false;
		}
		if ( $from < $to ) {
			return $now >= $from && $now < $to;
		}
		return $now >= $from || $now < $to;
	}

	/**
	 * تبدیل ساعت به دقیقه.
	 *
	 * @param string $value ساعت.
	 * @return int
	 */
	private static function to_minutes( $value ) {
		$parts = explode( ':', (string) $value );
		$h     = isset( $parts[0] ) ? (int) $parts[0] : 0;
		$m     = isset( $parts[1] ) ? (int) $parts[1] : 0;
		return max( 0, min( 1439, $h * 60 + $m ) );
	}

	/**
	 * فرار HTML برای تلگرام.
	 *
	 * @param string $text متن.
	 * @return string
	 */
	private static function esc( $text ) {
		return htmlspecialchars( (string) $text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8' );
	}

	/**
	 * سفارش جدید.
	 *
	 * @param int      $order_id شناسه سفارش.
	 * @param WC_Order $order    سفارش.
	 * @return void
	 */
	public static function on_new_order( $order_id, $order = null ) {
		if ( ! SB_Settings::module_enabled( 'woo' ) ) {
			return;
		}

		if ( ! $order && function_exists( 'wc_get_order' ) ) {
			$order = wc_get_order( $order_id );
		}
		if ( ! $order ) {
			return;
		}

		$name  = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
		$total = html_entity_decode( wp_strip_all_tags( $order->get_formatted_order_total() ), ENT_QUOTES, 'UTF-8' );

		self::push(
			'order_new',
			'سفارش جدید #' . $order->get_order_number(),
			( $name ? $name . ' — ' : '' ) . $total,
			'order',
			(int) $order_id
		);
	}

	/**
	 * تغییر وضعیت سفارش.
	 *
	 * @param int    $order_id شناسه.
	 * @param string $from     از.
	 * @param string $to       به.
	 * @param mixed  $order    سفارش.
	 * @return void
	 */
	public static function on_order_status( $order_id, $from, $to, $order = null ) {
		if ( ! SB_Settings::module_enabled( 'woo' ) ) {
			return;
		}

		if ( 'order_new' === $to ) {
			return;
		}

		$labels = function_exists( 'wc_get_order_status_name' ) ? wc_get_order_status_name( $to ) : $to;

		self::push(
			'order_status',
			'وضعیت سفارش #' . $order_id . ' تغییر کرد',
			'وضعیت جدید: ' . $labels,
			'order',
			(int) $order_id
		);
	}

	/**
	 * دیدگاه جدید.
	 *
	 * @param int        $comment_id شناسه.
	 * @param WP_Comment $comment    دیدگاه.
	 * @return void
	 */
	public static function on_comment( $comment_id, $comment ) {
		if ( ! SB_Settings::module_enabled( 'comments' ) ) {
			return;
		}

		if ( ! $comment || 'spam' === $comment->comment_approved ) {
			return;
		}

		if ( ! empty( $comment->comment_type ) && 'comment' !== $comment->comment_type ) {
			return;
		}

		$author = $comment->comment_author ? $comment->comment_author : 'مهمان';
		$post   = get_post( (int) $comment->comment_post_ID );
		$title  = 'دیدگاه تازه از ' . $author;

		if ( $post ) {
			$title .= ' روی «' . get_the_title( $post ) . '»';
		}

		self::push( 'comment_new', $title, wp_trim_words( wp_strip_all_tags( $comment->comment_content ), 30 ), 'comment', (int) $comment_id );
	}

	/**
	 * کاربر جدید.
	 *
	 * @param int $user_id شناسه.
	 * @return void
	 */
	public static function on_user( $user_id ) {
		$user = get_user_by( 'id', (int) $user_id );
		if ( ! $user ) {
			return;
		}
		self::push( 'user_new', 'کاربر جدید ثبت‌نام کرد', $user->display_name . ' (' . $user->user_email . ')', 'user', (int) $user_id );
	}

	/**
	 * ورود ناموفق.
	 *
	 * @param string $username نام کاربری.
	 * @return void
	 */
	public static function on_login_failed( $username ) {
		global $wpdb;

		$ip   = SB_Auth::client_ip();
		$ua   = isset( $_SERVER['HTTP_USER_AGENT'] ) ? substr( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ), 0, 200 ) : '';
		$user = sanitize_text_field( (string) $username );

		$wpdb->insert(
			SB_Install::table( 'logins' ),
			array(
				'ip'         => $ip,
				'username'   => substr( $user, 0, 120 ),
				'success'    => 0,
				'user_agent' => $ua,
				'created_at' => current_time( 'mysql', true ),
			),
			array( '%s', '%s', '%d', '%s', '%s' )
		);

		$guard = SB_Settings::get( 'login_guard', array() );
		if ( empty( $guard['enabled'] ) ) {
			return;
		}

		$limit  = max( 1, (int) ( $guard['max_attempts'] ?? 5 ) );
		$window = max( 1, (int) ( $guard['window'] ?? 15 ) );
		$since  = gmdate( 'Y-m-d H:i:s', time() - ( $window * MINUTE_IN_SECONDS ) );

		$count = (int) $wpdb->get_var(
			$wpdb->prepare(
				'SELECT COUNT(id) FROM ' . SB_Install::table( 'logins' ) . ' WHERE ip = %s AND success = 0 AND created_at > %s',
				$ip,
				$since
			)
		);

		if ( $count === $limit ) {
			self::push( 'login_fail', 'تلاش‌های ناموفق ورود', sprintf( '%d تلاش ناموفق از %s در %d دقیقه گذشته', $count, $ip, $window ), 'ip', 0 );

			if ( ! empty( $guard['auto_block'] ) ) {
				SB_Settings::set_blocked_ip( $ip, true );
			}
		}
	}

	/**
	 * اجرای پایش روزانه.
	 *
	 * @return void
	 */
	public static function run_daily() {
		SB_License::recheck();

		self::check_updates();
		self::check_ssl();
		self::check_disk();

		SB_Activity::prune( (int) SB_Settings::get( 'activity_days', 90 ) );
	}

	/**
	 * بررسی بروزرسانی‌ها.
	 *
	 * @return void
	 */
	private static function check_updates() {
		if ( ! function_exists( 'get_plugin_updates' ) ) {
			require_once ABSPATH . 'wp-admin/includes/update.php';
		}

		wp_update_plugins();
		wp_update_themes();

		$plugins = get_site_transient( 'update_plugins' );
		$themes  = get_site_transient( 'update_themes' );
		$core    = get_site_transient( 'update_core' );

		$plugin_count = ( $plugins && ! empty( $plugins->response ) ) ? count( $plugins->response ) : 0;
		$theme_count  = ( $themes && ! empty( $themes->response ) ) ? count( $themes->response ) : 0;
		$core_count   = ( $core && ! empty( $core->updates ) && 'upgrade' === $core->updates[0]->response ) ? 1 : 0;

		$total = $plugin_count + $theme_count + $core_count;
		$last  = (int) get_option( 'saiteban_last_update_count', 0 );

		update_option( 'saiteban_last_update_count', $total, false );

		if ( $total > 0 && $total !== $last ) {
			self::push(
				'update_available',
				'بروزرسانی در دسترس است',
				sprintf( '%d مورد: %d افزونه، %d قالب، %d هسته', $total, $plugin_count, $theme_count, $core_count ),
				'update',
				$total
			);
		}
	}

	/**
	 * بررسی انقضای SSL.
	 *
	 * @return void
	 */
	private static function check_ssl() {
		$host = wp_parse_url( home_url(), PHP_URL_HOST );
		if ( ! $host ) {
			return;
		}

		$cache = get_option( 'saiteban_ssl_info', array() );
		if ( is_array( $cache ) && ! empty( $cache['checked'] ) && ( time() - (int) $cache['checked'] ) < 12 * HOUR_IN_SECONDS ) {
			return;
		}

		$days = null;
		if ( 'https' === wp_parse_url( home_url(), PHP_URL_SCHEME ) && function_exists( 'openssl_x509_parse' ) ) {
			$context  = stream_context_create( array( 'ssl' => array( 'capture_peer_cert' => true, 'verify_peer' => false, 'verify_peer_name' => false ) ) );
			$socket   = @stream_socket_client( 'ssl://' . $host . ':443', $errno, $errstr, 8, STREAM_CLIENT_CONNECT, $context );
			if ( $socket ) {
				$params = @stream_context_get_params( $socket );
				fclose( $socket );
				if ( ! empty( $params['options']['ssl']['peer_certificate'] ) ) {
					$info = @openssl_x509_parse( $params['options']['ssl']['peer_certificate'] );
					if ( ! empty( $info['validTo_time_t'] ) ) {
						$days = (int) floor( ( $info['validTo_time_t'] - time() ) / DAY_IN_SECONDS );
					}
				}
			}
		}

		update_option(
			'saiteban_ssl_info',
			array(
				'checked' => time(),
				'days'    => $days,
			),
			false
		);

		if ( null !== $days && $days <= 14 ) {
			self::push( 'ssl_expiring', 'گواهی SSL در حال انقضاست', sprintf( '%d روز تا انقضا باقی مانده است.', $days ), 'ssl', $days );
		}
	}

	/**
	 * بررسی فضای دیسک.
	 *
	 * @return void
	 */
	private static function check_disk() {
		$free  = @disk_free_space( ABSPATH );
		$total = @disk_total_space( ABSPATH );

		if ( ! $free || ! $total ) {
			return;
		}

		$percent = (int) round( ( $free / $total ) * 100 );
		if ( $percent < 10 ) {
			self::push( 'disk_low', 'فضای هاست رو به اتمام است', sprintf( 'تنها %d درصد فضا آزاد است (%s).', $percent, size_format( $free ) ), 'disk', $percent );
		}
	}
}
