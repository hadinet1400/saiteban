<?php
/**
 * جریان اعلان‌های درون‌برنامه‌ای.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر اعلان‌ها.
 */
class SB_Feed {

	/**
	 * لیست اعلان‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		global $wpdb;

		$paging   = SB_REST::pagination( $request, 20, 50 );
		$table    = SB_Install::table( 'notifications' );
		$since_id = (int) $request->get_param( 'since_id' );
		$unread   = filter_var( $request->get_param( 'unread_only' ), FILTER_VALIDATE_BOOLEAN );

		$where = 'WHERE 1=1';
		$args  = array();

		if ( $since_id > 0 ) {
			$where .= ' AND id > %d';
			$args[] = $since_id;
		}

		if ( $unread ) {
			$where .= ' AND is_read = 0';
		}

		$sql = "SELECT * FROM {$table} {$where} ORDER BY id DESC LIMIT %d OFFSET %d";
		$args[] = $paging['per_page'];
		$args[] = $paging['offset'];

		$rows = $wpdb->get_results( $wpdb->prepare( $sql, $args ), ARRAY_A );

		$items = array();
		foreach ( (array) $rows as $row ) {
			$items[] = array(
				'id'      => (int) $row['id'],
				'type'    => $row['type'],
				'title'   => $row['title'],
				'body'    => $row['body'],
				'object'  => array(
					'type' => $row['object_type'],
					'id'   => (int) $row['object_id'],
				),
				'read'    => (bool) $row['is_read'],
				'date'    => $row['created_at'],
			);
		}

		return rest_ensure_response(
			array(
				'items'  => $items,
				'unread' => (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table} WHERE is_read = 0" ),
				'latest' => $items ? $items[0]['id'] : 0,
			)
		);
	}

	/**
	 * خواندن چند اعلان اخیر (برای داشبورد).
	 *
	 * @param int $limit تعداد.
	 * @return array
	 */
	public static function recent( $limit = 5 ) {
		global $wpdb;

		$table = SB_Install::table( 'notifications' );
		$rows  = $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$table} ORDER BY id DESC LIMIT %d", (int) $limit ),
			ARRAY_A
		);

		$items = array();
		foreach ( (array) $rows as $row ) {
			$items[] = array(
				'id'    => (int) $row['id'],
				'type'  => $row['type'],
				'title' => $row['title'],
				'body'  => $row['body'],
				'read'  => (bool) $row['is_read'],
				'date'  => $row['created_at'],
			);
		}

		return $items;
	}

	/**
	 * علامت خوانده‌شده.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function mark_read( $request ) {
		global $wpdb;

		$table = SB_Install::table( 'notifications' );
		$all   = filter_var( $request->get_param( 'all' ), FILTER_VALIDATE_BOOLEAN );

		if ( $all ) {
			$wpdb->query( "UPDATE {$table} SET is_read = 1 WHERE is_read = 0" );
		} else {
			$ids = array_map( 'intval', (array) $request->get_param( 'ids' ) );
			$ids = array_filter( $ids );

			if ( ! empty( $ids ) ) {
				$placeholders = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
				$wpdb->query( $wpdb->prepare( "UPDATE {$table} SET is_read = 1 WHERE id IN ({$placeholders})", $ids ) );
			}
		}

		return rest_ensure_response(
			array(
				'ok'     => true,
				'unread' => (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$table} WHERE is_read = 0" ),
			)
		);
	}
}
