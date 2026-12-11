<?php
/**
 * خواندن آمار بازدید از افزونه‌های تحلیلی که روی سایت نصب‌اند.
 *
 * چرا؟
 * شمارنده داخلی سایت‌بان فقط وقتی کار می‌کند که PHP برای هر بازدید اجرا شود.
 * روی سایت‌هایی که افزونه کش دارند (WP Rocket، LiteSpeed، Cloudflare APO…)
 * صفحه از کش سرو می‌شود و شمارنده صفر می‌ماند.
 *
 * این کلاس فقط عدد واقعی می‌خواند: اگر افزونه آمار روی سایت باشد، مستقیم از
 * جدول‌های خودش خوانده می‌شود و اگر داده‌ای نبود، صفر گزارش می‌شود (نه عدد
 * ساختگی). تنها وقتی هیچ افزونه آماری نیست، شمارنده داخلی سایت‌بان استفاده
 * می‌شود و همین هم در خروجی اعلام می‌شود.
 *
 * منابع پشتیبانی‌شده:
 *   - WP Statistics (نسخه ۱۳ و ۱۴)
 *   - Koko Analytics
 *   - Slimstat
 *   - Independent Analytics
 *   - Burst Statistics
 *   - Matomo for WordPress
 *   - Jetpack Stats (اگر تابع قدیمی‌اش موجود باشد)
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

		if ( '' === (string) $table ) {
			return false;
		}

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

		if ( self::has_table( $wpdb->prefix . 'statistics_visit' ) ) {
			$out[] = array( 'slug' => 'wp-statistics', 'label' => 'WP Statistics', 'table' => $wpdb->prefix . 'statistics_visit' );
		}

		if ( self::has_table( $wpdb->prefix . 'koko_analytics_dates' ) && self::has_table( $wpdb->prefix . 'koko_analytics_statistics' ) ) {
			$out[] = array( 'slug' => 'koko', 'label' => 'Koko Analytics', 'table' => $wpdb->prefix . 'koko_analytics_dates' );
		}

		if ( self::has_table( $wpdb->prefix . 'slim_stats' ) ) {
			$out[] = array( 'slug' => 'slimstat', 'label' => 'Slimstat', 'table' => $wpdb->prefix . 'slim_stats' );
		}

		if ( self::has_table( $wpdb->prefix . 'independent_analytics_views' ) ) {
			$out[] = array( 'slug' => 'independent', 'label' => 'Independent Analytics', 'table' => $wpdb->prefix . 'independent_analytics_views' );
		}

		if ( self::has_table( $wpdb->prefix . 'burst_statistics' ) ) {
			$out[] = array( 'slug' => 'burst', 'label' => 'Burst Statistics', 'table' => $wpdb->prefix . 'burst_statistics' );
		}

		if ( self::has_table( $wpdb->prefix . 'matomo_log_visit' ) ) {
			$out[] = array( 'slug' => 'matomo', 'label' => 'Matomo', 'table' => $wpdb->prefix . 'matomo_log_visit' );
		}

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

		// منبع هست ولی هنوز داده‌ای ثبت نکرده: صفر را با نام همان منبع
		// برمی‌گردانیم تا کاربر بداند چرا عدد صفر است.
		if ( $list ) {
			$first = $list[0];

			$empty = self::shape( $first['slug'], $first['label'], array( 0, 0, 0, 0, 0, 0, 0 ), 0, 0, 0, 0, 0, 0, 0 );
			$empty['empty'] = true;

			set_transient( self::CACHE_KEY, $empty, self::CACHE_TTL );

			return $empty;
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

			case 'matomo':
				return self::read_matomo( $source );

			case 'jetpack':
				return self::read_jetpack( $source );
		}

		return null;
	}

	/**
	 * هفت روز اخیر به وقت محلی سایت.
	 *
	 * @return array
	 */
	private static function days() {
		$out = array();

		for ( $i = 6; $i >= 0; $i-- ) {
			$out[] = wp_date( 'Y-m-d', strtotime( '-' . $i . ' days' ) );
		}

		return $out;
	}

	/**
	 * نیمه‌شب محلی یک روز، به وقت UTC (برای ستون‌های timestamp).
	 *
	 * @param string $day تاریخ Y-m-d.
	 * @return int
	 */
	private static function local_midnight( $day ) {
		try {
			$zone = wp_timezone();
			$date = new DateTimeImmutable( $day . ' 00:00:00', $zone );

			return $date->getTimestamp();
		} catch ( Exception $error ) {
			return (int) strtotime( $day . ' 00:00:00' );
		}
	}

	/**
	 * خروجی یکدست.
	 *
	 * @param string $slug      نام فنی منبع.
	 * @param string $label     نام نمایشی.
	 * @param array  $series    هفت عدد روزانه (قدیم به جدید).
	 * @param int    $today     امروز.
	 * @param int    $todayUniq امروز یکتا.
	 * @param int    $yesterday دیروز.
	 * @param int    $week      هفت روز.
	 * @param int    $weekUniq  هفت روز یکتا.
	 * @param int    $total     کل.
	 * @param int    $totalUniq کل یکتا.
	 * @return array
	 */
	private static function shape( $slug, $label, $series, $today, $todayUniq, $yesterday, $week, $weekUniq, $total, $totalUniq ) {
		$labels = array();

		foreach ( self::days() as $day ) {
			$labels[] = wp_date( 'j M', strtotime( $day ) );
		}

		return array(
			'available'    => true,
			'source'       => $slug,
			'source_label' => $label,
			'today'        => (int) $today,
			'today_uniq'   => (int) $todayUniq,
			'yesterday'    => (int) $yesterday,
			'week'         => (int) $week,
			'week_uniq'    => (int) $weekUniq,
			'total'        => (int) $total,
			'total_uniq'   => (int) $totalUniq,
			'series'       => array_map( 'intval', array_values( $series ) ),
			'labels'       => $labels,
		);
	}

	/**
	 * WP Statistics.
	 *
	 * جدول statistics_visit برای هر روز یک ردیف دارد: visit (بازدید) و
	 * visitor (بازدیدکننده یکتا). ستون last_counter تاریخ محلی سایت است.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_wp_statistics( $source ) {
		global $wpdb;

		$table = $source['table'];
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT last_counter AS day, visit, visitor FROM {$table} WHERE last_counter >= %s ORDER BY last_counter ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$days[0]
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['visit'],
				'uniq'  => (int) $row['visitor'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COALESCE(SUM(visit),0) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'wp-statistics', $source['label'], $total );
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
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT d.date AS day, COALESCE(SUM(s.pageviews),0) AS views, COALESCE(SUM(s.visitors),0) AS uniq
				FROM {$dates} d
				LEFT JOIN {$stats} s ON s.date_id = d.id
				WHERE d.date >= %s
				GROUP BY d.date ORDER BY d.date ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$days[0]
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['views'],
				'uniq'  => (int) $row['uniq'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COALESCE(SUM(pageviews),0) FROM {$stats}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'koko', $source['label'], $total );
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
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(FROM_UNIXTIME(dt)) AS day, COUNT(*) AS views, COUNT(DISTINCT ip) AS uniq
				FROM {$table} WHERE dt >= %d
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				self::local_midnight( $days[0] )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['views'],
				'uniq'  => (int) $row['uniq'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'slimstat', $source['label'], $total );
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
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(created_at) AS day, COUNT(*) AS views, COUNT(DISTINCT visitor_id) AS uniq
				FROM {$table} WHERE created_at >= %s
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$days[0] . ' 00:00:00'
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['views'],
				'uniq'  => (int) $row['uniq'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'independent', $source['label'], $total );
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
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(FROM_UNIXTIME(time)) AS day, COUNT(*) AS views, COUNT(DISTINCT uid) AS uniq
				FROM {$table} WHERE time >= %d
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				self::local_midnight( $days[0] )
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['views'],
				'uniq'  => (int) $row['uniq'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'burst', $source['label'], $total );
	}

	/**
	 * Matomo for WordPress.
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_matomo( $source ) {
		global $wpdb;

		$table = $source['table'];
		$days  = self::days();

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT DATE(visit_first_action_time) AS day, COUNT(*) AS views, COUNT(DISTINCT idvisitor) AS uniq
				FROM {$table} WHERE visit_first_action_time >= %s
				GROUP BY day ORDER BY day ASC", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$days[0] . ' 00:00:00'
			),
			ARRAY_A
		);

		if ( ! is_array( $rows ) ) {
			return null;
		}

		$map = array();

		foreach ( $rows as $row ) {
			$map[ (string) $row['day'] ] = array(
				'views' => (int) $row['views'],
				'uniq'  => (int) $row['uniq'],
			);
		}

		$total = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" ); // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.DirectDatabaseQuery

		return self::series_from_map( $map, 'matomo', $source['label'], $total );
	}

	/**
	 * Jetpack Stats (فقط اگر تابع قدیمی در دسترس باشد).
	 *
	 * @param array $source منبع.
	 * @return array|null
	 */
	private static function read_jetpack( $source ) {
		if ( ! function_exists( 'stats_get_csv' ) ) {
			return null;
		}

		try {
			$rows = stats_get_csv( 'postviews', array( 'days' => 7 ) );
		} catch ( Throwable $error ) {
			return null;
		}

		if ( ! is_array( $rows ) || empty( $rows ) ) {
			return null;
		}

		// Jetpack ردیف‌ها را از جدید به قدیم می‌دهد.
		$map = array();

		foreach ( $rows as $row ) {
			$date = isset( $row['date'] ) ? substr( (string) $row['date'], 0, 10 ) : '';

			if ( '' === $date ) {
				continue;
			}

			$map[ $date ] = array(
				'views' => isset( $row['views'] ) ? (int) $row['views'] : 0,
				'uniq'  => 0,
			);
		}

		return self::series_from_map( $map, 'jetpack', $source['label'], 0 );
	}

	/**
	 * ساخت خروجی یکدست از نقشه روزها.
	 *
	 * @param array  $map   نقشه روز => views/uniq.
	 * @param string $slug  نام فنی.
	 * @param string $label نام نمایشی.
	 * @param int    $total کل بازدید از ابتدا.
	 * @return array|null
	 */
	private static function series_from_map( $map, $slug, $label, $total = 0 ) {
		$days      = self::days();
		$series    = array();
		$week      = 0;
		$week_uniq = 0;

		foreach ( $days as $day ) {
			$views = isset( $map[ $day ] ) ? (int) $map[ $day ]['views'] : 0;

			$series[]   = $views;
			$week      += $views;
			$week_uniq += isset( $map[ $day ] ) ? (int) $map[ $day ]['uniq'] : 0;
		}

		$today     = $days[6];
		$yesterday = $days[5];

		return self::shape(
			$slug,
			$label,
			$series,
			isset( $map[ $today ] ) ? $map[ $today ]['views'] : 0,
			isset( $map[ $today ] ) ? $map[ $today ]['uniq'] : 0,
			isset( $map[ $yesterday ] ) ? $map[ $yesterday ]['views'] : 0,
			$week,
			$week_uniq,
			$total,
			0
		);
	}
}
