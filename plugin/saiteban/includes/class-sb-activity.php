<?php
/**
 * گزارش فعالیت.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * ثبت و خواندن رویدادها.
 */
class SB_Activity {

	/**
	 * دستگاه جاری درخواست.
	 *
	 * @var array|null
	 */
	private static $device = null;

	/**
	 * تعیین دستگاه جاری.
	 *
	 * @param array|null $device دستگاه.
	 */
	public static function set_device( $device ) {
		self::$device = $device;
	}

	/**
	 * ثبت رویداد.
	 *
	 * @param string   $action      اکشن.
	 * @param string   $object_type نوع آبجکت.
	 * @param int      $object_id   شناسه آبجکت.
	 * @param string   $summary     توضیح.
	 * @param int|null $user_id     کاربر.
	 * @return void
	 */
	public static function log( $action, $object_type = '', $object_id = 0, $summary = '', $user_id = null ) {
		global $wpdb;

		$user_id = null === $user_id ? get_current_user_id() : (int) $user_id;
		$device  = self::$device;

		$wpdb->insert(
			SB_Install::table( 'activity' ),
			array(
				'user_id'     => $user_id,
				'device_id'   => $device ? (string) $device['device_id'] : '',
				'action'      => substr( (string) $action, 0, 60 ),
				'object_type' => substr( (string) $object_type, 0, 30 ),
				'object_id'   => (int) $object_id,
				'summary'     => (string) $summary,
				'ip'          => SB_Auth::client_ip(),
				'created_at'  => current_time( 'mysql', true ),
			),
			array( '%d', '%s', '%s', '%s', '%d', '%s', '%s', '%s' )
		);
	}

	/**
	 * خواندن گزارش.
	 *
	 * @param int $page     صفحه.
	 * @param int $per_page تعداد.
	 * @return array{items:array,total:int}
	 */
	public static function recent( $page = 1, $per_page = 30 ) {
		global $wpdb;

		$table    = SB_Install::table( 'activity' );
		$per_page = max( 1, min( 100, (int) $per_page ) );
		$offset   = ( max( 1, (int) $page ) - 1 ) * $per_page;

		$total = (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table}" );
		$rows  = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$table} ORDER BY id DESC LIMIT %d OFFSET %d", $per_page, $offset ),
			ARRAY_A
		);

		$items = array();
		foreach ( (array) $rows as $row ) {
			$user  = $row['user_id'] ? get_user_by( 'id', (int) $row['user_id'] ) : null;
			$items[] = array(
				'id'      => (int) $row['id'],
				'action'  => $row['action'],
				'summary' => $row['summary'],
				'type'    => $row['object_type'],
				'object'  => (int) $row['object_id'],
				'user'    => $user ? $user->display_name : 'سیستم',
				'ip'      => $row['ip'],
				'date'    => $row['created_at'],
			);
		}

		return array(
			'items' => $items,
			'total' => $total,
			'pages' => (int) ceil( $total / $per_page ),
		);
	}

	/**
	 * پاک‌سازی رکوردهای قدیمی.
	 *
	 * @param int $days تعداد روز نگهداری.
	 * @return void
	 */
	public static function prune( $days = 90 ) {
		global $wpdb;

		$days  = max( 7, (int) $days );
		$limit = gmdate( 'Y-m-d H:i:s', time() - ( $days * DAY_IN_SECONDS ) );

		$wpdb->query( $wpdb->prepare( 'DELETE FROM ' . SB_Install::table( 'activity' ) . ' WHERE created_at < %s', $limit ) );
		$wpdb->query( $wpdb->prepare( 'DELETE FROM ' . SB_Install::table( 'logins' ) . ' WHERE created_at < %s', $limit ) );
		$wpdb->query( $wpdb->prepare( 'DELETE FROM ' . SB_Install::table( 'notifications' ) . ' WHERE created_at < %s', $limit ) );
	}
}
