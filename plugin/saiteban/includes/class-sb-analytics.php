<?php
/**
 * خواندن آمار بازدید از افزونه‌های تحلیلی که روی سایت نصب‌اند.
 *
 * چرا؟
 * شمارنده داخلی سایت‌بان فقط وقتی کار می‌کند که PHP برای هر بازدید اجرا شود.
 * روی سایت‌هایی که افزونه کش دارند (WP Rocket، LiteSpeed، Cloudflare APO…)
 * صفحه از کش سرو می‌شود و شمارنده صفر می‌ماند.
 *
 * این کلاس اول سراغ داده‌های واقعی سایت می‌رود: اگر افزونه آمار مثل
 * WP Statistics، Koko، Slimstat، Independent Analytics یا Burst نصب باشد،
 * اعداد همان‌ها خوانده می‌شود. اگر هیچ‌کدام نبود، شمارنده داخلی استفاده
 * می‌شود و برای سایت‌های کش‌دار یک سیگنال سبک هم اضافه شده است.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * منابع آمار بازدید.
 */
class SB_Analytics {

	const CACHE_KEY = 'sb_analytics_cache';
	const CACHE_TTL = 600;

	/**
	 * آیا جدولی با این نام وجود دارد.
	 *
	 * @param string $table نام کامل جدول.
	 * @return bool
	 */
	private static function has_table( $table ) {
		global $wpdb;

		static $cache = array();

		if ( isset( $cache[ $table ] ) ) {
			return $cache[ $table ];
		}

		$found = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$cache[ $table ] = ( $found === $table );

		return $cache[ $table ];
	}

	/**
	 * فهرست منابع موجود روی سایت.
	 *
	 * @return array
	 */
	public static function sources() {
		global $wpdb;

		$out = array();

		// WP Statistics.
		if ( self::has_table( $wpdb->prefix . 'statistics_visit' ) ) {
			$out[] = array( 'slug' => 'wp-statistics', 'label' => 'WP Statistics', 'table' => $wpdb->prefix . 'statistics_visit' );
		}

		// Koko Analytics.
		if ( self::has_table( $wpdb->prefix . 'koko_analytics_dates' ) ) {
			$out[] = array( 'slug' => 'koko', 'label' => 'Koko Analytics', 'table' => $wpdb->prefix . 'koko_analytics_dates' );
		}

		// Slimstat.
		if ( self::has_table( $wpdb->prefix . 'slim_stats' ) ) {
			$out[] = array( 'slug' => 'slimstat', 'label' => 'Slimstat', 'table' => $wpdb->prefix . 'slim_stats' );
		}

		// Independent Analytics.
		if ( self::has_table( $wpdb->prefix . 'independent_analytics_views' ) ) {
			$out[] = array( 'slug' => 'independent', 'label' => 'Independent Analytics', 'table' => $wpdb->prefix . 'independent_analytics_views' );
		}

		// Burst Statistics.
		if ( self::has_table( $wpdb->prefix . 'burst_statistics' ) ) {
			$out[] = array( 'slug' => 'burst', 'label' => 'Burst Statistics', 'table' => $wpdb->prefix . 'burst_statistics' );
		}

		// Jetpack (فقط اگر ماژول آمار فعال باشد؛ داده محلی محدود است).
		if ( class_exists( 'Jetpack' ) && function_exists( 'stats_get_csv' ) ) {
			$out[] = array( 'slug' => 'jetpack', 'label' => 'Jetpack Stats', 'table' => '' );
		}

		return $out;
	}

	/**
	 * آمار بازدید از منبع بیرونی.
	 *
	 * @param bool $fresh نادیده گرفتن کش.
	 * @return array|null null یعنی منبعی نیست.
	 */
	public static function external( $fresh = false ) {
		if ( ! $fresh ) {
			$cached = get_transient( self::CACHE_KEY );

			if ( is_array( $cached ) && isset( $cached['available'] ) ) {
				return $cached['available'] ? $cached : null;
			}
		}

		$list = self::sources();

		foreach ( $list as $source ) {
			$data = self::read( $source );

			if ( is_array( $data ) && ! empty( $data['available'] ) ) {
				set_transient( self::CACHE_KEY, $data, self::CACHE_TTL );
				return $data;
			}
		}

		set_transient( self::CACHE_KEY, array( 'available' => false ), self::CACHE_TTL );

		return null;
	}

	/**
	 * خواندن از یک منبع.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read( $source ) {
		switch ( $source['slug'] ) {
			case 'wp-statistics':
				return self::read_wp_statistics( $source );

			case 'koko':
				return self::read_koko( $source );

			case 'slimstat':
				return self::read_slimstat( $source );

			case 'independent':
				return self::read_independent( $source );

			case 'burst':
				return self::read_burst( $source );
		}

		return null;
	}

	/**
	 * خروجی یکدست.
	 *
	 * @param string $slug     نام فنی منبع.
	 * @param string $label    نام نمایشی.
	 * @param array  $series   هفت عدد روزانه (قدیم به جدید).
	 * @param int    $today    امروز.
	 * @param int    $todayUniq امروز یکتا.
	 * @param int    $yesterday دیروز.
	 * @param int    $week     هفت روز.
	 * @param int    $weekUniq هفت روز یکتا.
	 * @param int    $total    کل.
	 * @param int    $totalUniq کل یکتا.
	 * @return array
	 */
	private static function shape( $slug, $label, $series, $today, $todayUniq, $yesterday, $week, $weekUniq, $total, $totalUniq ) {
		$labels = array();

		for ( $i = 6; $i >= 0; $i-- ) {
			$labels[] = wp_date( 'j M', strtotime( '-' . $i . ' days' ) );
		}

		return array(
			'available'  => true,
			'source'     => $slug,
			'source_label' => $label,
			'today'      => (int) $today,
			'today_uniq' => (int) $todayUniq,
			'yesterday'  => (int) $yesterday,
			'week'       => (int) $week,
			'week_uniq'  => (int) $weekUniq,
			'total'      => (int) $total,
			'total_uniq' => (int) $totalUniq,
			'series'     => array_map( 'intval', array_values( $series ) ),
			'labels'     => $labels,
		);
	}

	/**
	 * WP Statistics.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_wp_statistics( $source ) {
		global $wpdb;

		$table = $source['table'];
		$today = current_time( 'Y-m-d' );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT last_counter AS day, visit, visitor FROM {$table} WHERE last_counter >= %s ORDER BY last_counter ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ $row['day'] ] = array( 'views' => (int) $row['visit'], 'uniq' => (int) $row['visitor'] );
		}

		return self::series_from_map( $map, 'wp-statistics', $source['label'], $today );
	}

	/**
	 * Koko Analytics.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_koko( $source ) {
		global $wpdb;

		$dates = $source['table'];
		$stats = $wpdb->prefix . 'koko_analytics_statistics';

		if ( ! self::has_table( $stats ) ) {
			return null;
		}

		$today = current_time( 'Y-m-d' );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT d.date AS day, COALESCE(SUM(s.pageviews),0) AS views, COALESCE(SUM(s.visitors),0) AS uniq
				FROM {$dates} d
				LEFT JOIN {$stats} s ON s.date_id = d.id
				WHERE d.date >= %s
				GROUP BY d.date ORDER BY d.date ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ $row['day'] ] = array( 'views' => (int) $row['views'], 'uniq' => (int) $row['uniq'] );
		}

		return self::series_from_map( $map, 'koko', $source['label'], $today );
	}

	/**
	 * Slimstat.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_slimstat( $source ) {
		global $wpdb;

		$table = $source['table'];
		$today = current_time( 'Y-m-d' );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(FROM_UNIXTIME(dt)) AS day, COUNT(*) AS views, COUNT(DISTINCT ip) AS uniq
				FROM {$table} WHERE dt >= %d
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				strtotime( gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) ) . ' 00:00:00' )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ $row['day'] ] = array( 'views' => (int) $row['views'], 'uniq' => (int) $row['uniq'] );
		}

		return self::series_from_map( $map, 'slimstat', $source['label'], $today );
	}

	/**
	 * Independent Analytics.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_independent( $source ) {
		global $wpdb;

		$table = $source['table'];
		$today = current_time( 'Y-m-d' );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(created_at) AS day, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS uniq
				FROM {$table} WHERE created_at >= %s
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) ) . ' 00:00:00'
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ $row['day'] ] = array( 'views' => (int) $row['views'], 'uniq' => (int) $row['uniq'] );
		}

		return self::series_from_map( $map, 'independent', $source['label'], $today );
	}

	/**
	 * Burst Statistics.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_burst( $source ) {
		global $wpdb;

		$table = $source['table'];
		$today = current_time( 'Y-m-d' );

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(FROM_UNIXTIME(time)) AS day, COUNT(*) AS views, COUNT(DISTINCT uid) AS uniq
				FROM {$table} WHERE time >= %d
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				strtotime( gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) ) . ' 00:00:00' )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ $row['day'] ] = array( 'views' => (int) $row['views'], 'uniq' => (int) $row['uniq'] );
		}

		return self::series_from_map( $map, 'burst', $source['label'], $today );
	}

	/**
	 * ساخت خروجی یکدست از نقشه روزها.
	 *
	 * @param array  $map   نقشه روز => views/uniq.
	 * @param string $slug  نام فنی.
	 * @param string $label نام نمایشی.
	 * @param string $today امروز.
	 * @return array|null
	 */
	private static function series_from_map( $map, $slug, $label, $today ) {
		if ( empty( $map ) ) {
			return null;
		}

		$series    = array();
		$week      = 0;
		$week_uniq = 0;

		for ( $i = 6; $i >= 0; $i-- ) {
			$day   = gmdate( 'Y-m-d', strtotime( $today . ' -' . $i . ' days' ) );
			$views = isset( $map[ $day ] ) ? (int) $map[ $day ]['views'] : 0;

			$series[]   = $views;
			$week      += $views;
			$week_uniq += isset( $map[ $day ] ) ? (int) $map[ $day ]['uniq'] : 0;
		}

		$yesterday = gmdate( 'Y-m-d', strtotime( $today . ' -1 day' ) );

		return self::shape(
			$slug,
			$label,
			$series,
			isset( $map[ $today ] ) ? $map[ $today ]['views'] : 0,
			isset( $map[ $today ] ) ? $map[ $today ]['uniq'] : 0,
			isset( $map[ $yesterday ] ) ? $map[ $yesterday ]['views'] : 0,
			$week,
			$week_uniq,
			0,
			0
		);
	}
}
