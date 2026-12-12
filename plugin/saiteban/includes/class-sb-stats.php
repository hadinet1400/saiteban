<?php
/**
 * آمار سایت برای اپ.
 *
 * چرا این کلاس؟
 * شمارش‌ها قبلاً در badge_counts با کلیدهای دیگری برگردانده می‌شدند و
 * داشبورد اپ دنبال posts/pages/media/users می‌گشت؛ نتیجه این بود که
 * همه میله‌های آمار «۰» نشان می‌دادند.
 *
 * این کلاس:
 *   ۱. همه شمارش‌ها را با کلیدهای یکسان و درست می‌دهد.
 *   ۲. نتیجه را ۵ دقیقه کش می‌کند تا هر باز کردن اپ کوئری سنگین نزند.
 *   ۳. آمار بازدید دارد: بازدید امروز، دیروز، ۷ روز، کل، و بازدیدکننده یکتا.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * آمار محتوا و بازدید.
 */
class SB_Stats {

	const CACHE_KEY = 'sb_stats_cache';
	const CACHE_TTL = 300;
	const VISIT_TABLE_VERSION = '1';

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		// شمارش بازدید صفحه‌های عمومی سایت (نه اپ و نه پیشخوان).
		add_action( 'template_redirect', array( __CLASS__, 'track_visit' ), 99 );

		// سیگنال سبک از سمت مرورگر: روی سایت‌هایی که صفحه کش می‌شود،
		// PHP برای هر بازدید اجرا نمی‌شود؛ این مسیر از کش رد نمی‌شود.
		add_action( 'wp_footer', array( __CLASS__, 'print_beacon' ), 99 );
		add_action( 'wp_ajax_nopriv_saiteban_view', array( __CLASS__, 'beacon' ) );
		add_action( 'wp_ajax_saiteban_view', array( __CLASS__, 'beacon' ) );

		// شمارش‌ها بلافاصله بعد از تغییر محتوا تازه شوند.
		foreach ( array( 'save_post', 'deleted_post', 'trashed_post', 'untrashed_post', 'wp_insert_comment', 'edit_comment', 'deleted_comment', 'profile_update', 'user_register', 'deleted_user', 'created_term', 'edited_term', 'delete_term' ) as $hook ) {
			add_action( $hook, array( __CLASS__, 'flush' ) );
		}
	}

	/**
	 * ساخت جدول بازدید در صورت نبود.
	 */
	public static function ensure_table() {
		global $wpdb;

		if ( self::VISIT_TABLE_VERSION === get_option( 'sb_visits_table', '' ) ) {
			return;
		}

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$table   = SB_Install::table( 'visits' );
		$charset = $wpdb->get_charset_collate();

		dbDelta(
			"CREATE TABLE {$table} (
				id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
				day date NOT NULL,
				views bigint(20) unsigned NOT NULL DEFAULT 0,
				visitors bigint(20) unsigned NOT NULL DEFAULT 0,
				PRIMARY KEY  (id),
				UNIQUE KEY day (day)
			) {$charset};"
		);

		update_option( 'sb_visits_table', self::VISIT_TABLE_VERSION, false );
	}

	/**
	 * شمارش یک بازدید.
	 */
	public static function track_visit() {
		if ( is_admin() || is_user_logged_in() || wp_doing_ajax() || wp_doing_cron() ) {
			return;
		}

		// درخواست‌های REST و فید و اپ حساب نمی‌شوند.
		if ( defined( 'REST_REQUEST' ) && REST_REQUEST ) {
			return;
		}

		if ( get_query_var( 'saiteban_app' ) || isset( $_GET['saiteban_api'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return;
		}

		if ( is_feed() || is_robots() || is_trackback() || is_preview() || is_404() ) {
			return;
		}

		// فقط بازدید صفحه واقعی (نوشته/برگه/آرشیو).
		if ( ! is_singular() && ! is_home() && ! is_archive() ) {
			return;
		}

		// ربات‌ها را نشمار.
		$ua = isset( $_SERVER['HTTP_USER_AGENT'] ) ? strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) ) : '';

		if ( '' === $ua || preg_match( '/bot|crawl|spider|slurp|bing|yandex|baidu|facebookexternalhit|curl|wget|python|monitor/i', $ua ) ) {
			return;
		}

		// پیش‌بارگذاری مرورگر و لینک‌های پیش‌نمایش بازدید نیستند.
		if ( self::is_prefetch() ) {
			return;
		}

		self::record_visit( 'php' );
	}

	/**
	 * آیا این درخواست پیش‌بارگذاری یا پیش‌نمایش است.
	 *
	 * مرورگرها گاهی صفحه را پیش از کلیک کاربر یا برای پیش‌نمایش لینک
	 * می‌گیرند؛ شمردنشان عدد بازدید را الکی بالا می‌برد.
	 *
	 * @return bool
	 */
	private static function is_prefetch() {
		$purpose = '';

		if ( ! empty( $_SERVER['HTTP_SEC_PURPOSE'] ) ) {
			$purpose = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_SEC_PURPOSE'] ) ) );
		} elseif ( ! empty( $_SERVER['HTTP_X_PURPOSE'] ) ) {
			$purpose = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_X_PURPOSE'] ) ) );
		} elseif ( ! empty( $_SERVER['HTTP_PURPOSE'] ) ) {
			$purpose = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_PURPOSE'] ) ) );
		}

		if ( '' === $purpose ) {
			return false;
		}

		return false !== strpos( $purpose, 'prefetch' ) || false !== strpos( $purpose, 'prerender' ) || false !== strpos( $purpose, 'preview' );
	}

	/**
	 * ثبت یک بازدید در جدول خودمان.
	 */
	private static function record_visit( $source = 'php' ) {
		global $wpdb;

		self::ensure_table();

		$visitor = md5( self::visitor_hash() );

		// همان بازدید یک بار شمرده می‌شود.
		//
		// چرا؟
		// صفحه‌های عادی هم از PHP شمرده می‌شدند و هم اسکریپت فوتر یک
		// بازدید دیگر اضافه می‌کرد؛ نتیجه دو برابر شدن عدد بود. حالا اگر
		// PHP همین بازدیدکننده را در دو دقیقه اخیر شمرده باشد، اسکریپت
		// نادیده گرفته می‌شود. روی سایت‌های کش‌شده که PHP اجرا نمی‌شود،
		// اسکریپت تنها شمارنده است و درست کار می‌کند.
		$recent = 'sb_counted_' . $visitor;

		if ( 'beacon' === $source && get_transient( $recent ) ) {
			return;
		}

		set_transient( $recent, 1, 120 );

		$day     = current_time( 'Y-m-d' );
		$day_key = 'sb_visitor_' . $visitor;
		$new     = ! get_transient( $day_key );

		set_transient( $day_key, 1, DAY_IN_SECONDS );

		$table = SB_Install::table( 'visits' );

		$wpdb->query(
			$wpdb->prepare(
				"INSERT INTO {$table} (day, views, visitors) VALUES (%s, 1, %d)
				ON DUPLICATE KEY UPDATE views = views + 1, visitors = visitors + %d",
				$day,
				$new ? 1 : 0,
				$new ? 1 : 0
			)
		);

		delete_transient( self::CACHE_KEY );
	}

	/**
	 * چاپ اسکریپت کوچک شمارش بازدید در فوتر صفحه‌های عمومی.
	 */
	public static function print_beacon() {
		if ( is_admin() || ! is_singular() && ! is_home() && ! is_archive() ) {
			return;
		}

		$endpoint = admin_url( 'admin-ajax.php' );

		echo '<script>(function(){try{var k="sb_seen";if(sessionStorage.getItem(k))return;sessionStorage.setItem(k,"1");'
			. 'var x=new XMLHttpRequest();x.open("POST",' . wp_json_encode( $endpoint ) . ',true);'
			. 'x.setRequestHeader("Content-Type","application/x-www-form-urlencoded");'
			. 'x.send("action=saiteban_view");}catch(e){}})();</script>' . "\n";
	}

	/**
	 * دریافت سیگنال بازدید از مرورگر.
	 */
	public static function beacon() {
		if ( ! empty( $_SERVER['HTTP_USER_AGENT'] ) ) {
			$ua = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) );

			if ( preg_match( '/bot|crawl|spider|slurp|curl|wget|python/i', $ua ) ) {
				wp_die( '0', '', array( 'response' => 204 ) );
			}
		}

		if ( is_user_logged_in() || self::is_prefetch() ) {
			wp_die( '0', '', array( 'response' => 204 ) );
		}

		self::record_visit( 'beacon' );
		wp_die( '1', '', array( 'response' => 200 ) );
	}

	/**
	 * هش ناشناس بازدیدکننده (بدون ذخیره IP خام).
	 *
	 * @return string
	 */
	private static function visitor_hash() {
		$ip  = SB_Auth::client_ip();
		$ua  = isset( $_SERVER['HTTP_USER_AGENT'] ) ? (string) wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) : '';
		$url = home_url( '/' );

		// روز در هش می‌آید تا هویت ثابت ردیابی نشود.
		return wp_hash( $ip . '|' . $ua . '|' . $url . '|' . current_time( 'Y-m-d' ) );
	}

	/**
	 * شمارش‌های محتوا.
	 *
	 * @param bool $fresh نادیده گرفتن کش.
	 * @return array
	 */
	public static function counts( $fresh = false ) {
		if ( ! $fresh ) {
			$cached = get_transient( self::CACHE_KEY );

			if ( is_array( $cached ) && ! empty( $cached['counts'] ) ) {
				return $cached['counts'];
			}
		}

		global $wpdb;

		$post   = wp_count_posts( 'post' );
		$page   = wp_count_posts( 'page' );
		$comm   = wp_count_comments();

		$users = function_exists( 'count_users' ) ? count_users() : array( 'total_users' => 0 );

		$counts = array(
			'posts'            => (int) $post->publish,
			'pages'            => (int) $page->publish,
			'drafts'           => (int) $post->draft + (int) $page->draft + (int) $post->pending + (int) $page->pending,
			'scheduled'        => (int) $post->future + (int) $page->future,
			'posts_total'      => (int) $post->publish + (int) $post->draft + (int) $post->pending + (int) $post->future + (int) $post->private,
			'pages_total'      => (int) $page->publish + (int) $page->draft + (int) $page->pending + (int) $page->future + (int) $page->private,
			'media'            => (int) $wpdb->get_var( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type = 'attachment' AND post_status <> 'trash'" ),
			'users'            => (int) ( isset( $users['total_users'] ) ? $users['total_users'] : 0 ),
			'comments'         => (int) $comm->approved,
			'comments_pending' => (int) $comm->moderated,
			'comments_spam'    => (int) $comm->spam,
			'categories'       => (int) wp_count_terms( array( 'taxonomy' => 'category', 'hide_empty' => false ) ),
		);

		if ( is_wp_error( $counts['categories'] ) ) {
			$counts['categories'] = 0;
		}

		$tags = wp_count_terms( array( 'taxonomy' => 'post_tag', 'hide_empty' => false ) );
		$counts['tags'] = is_wp_error( $tags ) ? 0 : (int) $tags;

		// ووکامرس.
		if ( class_exists( 'WooCommerce' ) ) {
			$counts['products'] = (int) $wpdb->get_var( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type = 'product' AND post_status = 'publish'" );
			$counts['products_total'] = (int) $wpdb->get_var( "SELECT COUNT(ID) FROM {$wpdb->posts} WHERE post_type = 'product' AND post_status <> 'trash'" );

			if ( function_exists( 'wc_get_orders' ) ) {
				$pending = wc_get_orders(
					array(
						'limit'    => 1,
						'status'   => array( 'processing', 'on-hold' ),
						'paginate' => true,
						'return'   => 'ids',
					)
				);

				$counts['orders_pending'] = isset( $pending->total ) ? (int) $pending->total : 0;

				$all = wc_get_orders(
					array(
						'limit'    => 1,
						'paginate' => true,
						'return'   => 'ids',
					)
				);

				$counts['orders'] = isset( $all->total ) ? (int) $all->total : 0;
			}
		} else {
			$counts['products'] = 0;
		}

		// انواع سفارشی محتوا (فیلم، سریال، خبر، محصول و…).
		$counts['post_types'] = self::custom_post_types();

		set_transient(
			self::CACHE_KEY,
			array(
				'counts' => $counts,
				'time'   => time(),
			),
			self::CACHE_TTL
		);

		return $counts;
	}

	/**
	 * انواع سفارشی محتوای عمومی.
	 *
	 * @return array
	 */
	public static function custom_post_types() {
		$out = array();

		$types = get_post_types(
			array(
				'public'  => true,
				'show_ui' => true,
			),
			'objects'
		);

		foreach ( (array) $types as $slug => $type ) {
			if ( in_array( $slug, array( 'post', 'page', 'attachment', 'product', 'revision', 'nav_menu_item' ), true ) ) {
				continue;
			}

			$out[] = array(
				'slug'  => $slug,
				'name'  => (string) $type->labels->name,
				'count' => (int) wp_count_posts( $slug )->publish,
			);
		}

		return $out;
	}

	/**
	 * آمار بازدید.
	 *
	 * @return array
	 */
	public static function visits() {
		// اگر افزونه آمار روی سایت نصب است، اعداد همان خوانده می‌شود.
		// این تنها راه درست روی سایت‌هایی است که صفحه‌شان کش می‌شود.
		if ( class_exists( 'SB_Analytics' ) ) {
			$external = SB_Analytics::external();

			if ( is_array( $external ) && ! empty( $external['available'] ) ) {
				return $external;
			}
		}

		global $wpdb;

		self::ensure_table();

		$table = SB_Install::table( 'visits' );

		$today     = current_time( 'Y-m-d' );
		$yesterday = gmdate( 'Y-m-d', strtotime( $today . ' -1 day' ) );
		$week_ago  = gmdate( 'Y-m-d', strtotime( $today . ' -6 days' ) );

		$row = $wpdb->get_row(
			$wpdb->prepare( "SELECT views, visitors FROM {$table} WHERE day = %s", $today ),
			ARRAY_A
		);

		$y_row = $wpdb->get_row(
			$wpdb->prepare( "SELECT views FROM {$table} WHERE day = %s", $yesterday ),
			ARRAY_A
		);

		$week = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT COALESCE(SUM(views),0) AS views, COALESCE(SUM(visitors),0) AS visitors FROM {$table} WHERE day >= %s",
				$week_ago
			),
			ARRAY_A
		);

		$total = $wpdb->get_row(
			"SELECT COALESCE(SUM(views),0) AS views, COALESCE(SUM(visitors),0) AS visitors FROM {$table}",
			ARRAY_A
		);

		$chart = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT day, views FROM {$table} WHERE day >= %s ORDER BY day ASC",
				$week_ago
			),
			ARRAY_A
		);

		$series = array();

		for ( $i = 6; $i >= 0; $i-- ) {
			$day = gmdate( 'Y-m-d', strtotime( $today . ' -' . $i . ' days' ) );
			$series[ $day ] = 0;
		}

		foreach ( (array) $chart as $point ) {
			if ( isset( $series[ $point['day'] ] ) ) {
				$series[ $point['day'] ] = (int) $point['views'];
			}
		}

		// روزهایی که بازدیدی نداشته‌اند هم در نمودار باشند.
		$labels = array();
		foreach ( array_keys( $series ) as $day ) {
			$labels[] = wp_date( 'j M', strtotime( $day ) );
		}

		return array(
			'available'  => true,
			'source'     => 'internal',
			'source_label' => 'شمارنده سایت‌بان',
			'today'      => (int) ( $row ? $row['views'] : 0 ),
			'today_uniq' => (int) ( $row ? $row['visitors'] : 0 ),
			'yesterday'  => (int) ( $y_row ? $y_row['views'] : 0 ),
			'week'       => (int) ( $week ? $week['views'] : 0 ),
			'week_uniq'  => (int) ( $week ? $week['visitors'] : 0 ),
			'total'      => (int) ( $total ? $total['views'] : 0 ),
			'total_uniq' => (int) ( $total ? $total['visitors'] : 0 ),
			'series'     => array_values( $series ),
			'labels'     => $labels,
		);
	}

	/**
	 * مشخصات نوع سایت تا اپ بداند چه فیلدهایی نشان دهد.
	 *
	 * «فیلم» و «خبر» فیلدهای متفاوتی دارند؛ به‌جای حدس زدن از نام سایت،
	 * از ساختار واقعی وردپرس استفاده می‌کنیم: نوع‌های سفارشی محتوا،
	 * دسته‌های موجود و افزونه‌های فعال.
	 *
	 * @return array
	 */
	public static function site_profile() {
		$cached = get_transient( 'sb_site_profile' );

		if ( is_array( $cached ) ) {
			return $cached;
		}

		$types = self::custom_post_types();
		$has   = array();

		foreach ( $types as $type ) {
			$has[] = $type['slug'];
		}

		$is_video = (bool) array_intersect( $has, array( 'movie', 'movies', 'film', 'films', 'video', 'videos', 'series', 'tv_show', 'episode' ) )
			|| class_exists( 'WP_Movie_Manager' )
			|| defined( 'DOO_PLAY_PLUGIN' );

		$is_news = (bool) preg_grep( '/news|خبر/i', array_column( self::top_categories(), 'name' ) )
			|| class_exists( 'WP_News' );

		$is_shop = class_exists( 'WooCommerce' );

		$kind = 'blog';

		if ( $is_video ) {
			$kind = 'video';
		} elseif ( $is_news ) {
			$kind = 'news';
		} elseif ( $is_shop && ! empty( $types ) ) {
			$kind = 'shop';
		}

		$profile = array(
			'kind'          => $kind,
			'label'         => array(
				'video' => 'سایت فیلم و سریال',
				'news'  => 'سایت خبری',
				'shop'  => 'فروشگاه',
				'blog'  => 'سایت وردپرسی',
			)[ $kind ],
			'post_types'    => $types,
			'categories'    => self::top_categories(),
			'tags_enabled'  => (bool) taxonomy_exists( 'post_tag' ),
			// فیلدهای فرم بر اساس نوع سایت.
			'fields'        => self::fields_for( $kind ),
			'plugins'       => self::relevant_plugins(),
			// افزونه‌هایی که همین حالا روی سایت شناسایی شده‌اند؛ اپ با
			// همین‌ها می‌داند چه امکاناتی را کامل نشان دهد.
			'integrations'  => self::integrations(),
		);

		set_transient( 'sb_site_profile', $profile, HOUR_IN_SECONDS );

		return $profile;
	}

	/**
	 * افزونه‌هایی که اپ با آن‌ها کار می‌کند و روی این سایت پیدا شده‌اند.
	 *
	 * چرا؟
	 * کاربر باید بداند اپ فقط برای یک نوع سایت نیست؛ اگر افزونه‌اش
	 * شناسایی شده، فیلدها و بخش‌هایش هم داخل اپ می‌آید.
	 *
	 * @return array
	 */
	private static function integrations() {
		$checks = array(
			'woocommerce'  => array( 'WooCommerce', 'class_exists', 'WooCommerce' ),
			'acf'          => array( 'فیلدهای ACF', 'function_exists', 'acf_get_field_groups' ),
			'jetengine'    => array( 'JetEngine', 'function_exists', 'jet_engine' ),
			'pods'         => array( 'Pods', 'function_exists', 'pods_api' ),
			'metabox'      => array( 'Meta Box', 'function_exists', 'rwmb_get_registry' ),
			'cmb2'         => array( 'CMB2', 'class_exists', 'CMB2' ),
			'elementor'    => array( 'المنتور', 'defined', 'ELEMENTOR_VERSION' ),
			'gutenberg'    => array( 'ویرایشگر بلوک', 'function_exists', 'register_block_type' ),
			'yoast'        => array( 'سئو Yoast', 'defined', 'WPSEO_VERSION' ),
			'rankmath'     => array( 'سئو Rank Math', 'class_exists', 'RankMath' ),
			'aioseo'       => array( 'سئو AIOSEO', 'defined', 'AIOSEO_VERSION' ),
			'wpml'         => array( 'چندزبانه WPML', 'defined', 'ICL_SITEPRESS_VERSION' ),
			'polylang'     => array( 'چندزبانه Polylang', 'function_exists', 'pll_languages_list' ),
			'cf7'          => array( 'فرم تماس ۷', 'defined', 'WPCF7_VERSION' ),
			'learndash'    => array( 'LearnDash', 'class_exists', 'SFWD_LMS' ),
			'lifterlms'    => array( 'LifterLMS', 'class_exists', 'LifterLMS' ),
			'tutor'        => array( 'Tutor LMS', 'function_exists', 'tutor' ),
			'edd'          => array( 'Easy Digital Downloads', 'class_exists', 'Easy_Digital_Downloads' ),
			'wpml_media'   => array( 'رسانه چندزبانه', 'defined', 'WPML_MEDIA_VERSION' ),
		);

		$analytics = array(
			'wp-statistics' => 'WP Statistics',
			'koko'          => 'Koko Analytics',
			'slimstat'      => 'Slimstat',
			'independent'   => 'Independent Analytics',
			'burst'         => 'Burst',
			'matomo'        => 'Matomo',
			'jetpack'       => 'Jetpack Stats',
		);

		$out = array();

		foreach ( $checks as $slug => $check ) {
			$exists = false;

			try {
				if ( 'class_exists' === $check[1] ) {
					$exists = class_exists( $check[2] );
				} elseif ( 'function_exists' === $check[1] ) {
					$exists = function_exists( $check[2] );
				} elseif ( 'defined' === $check[1] ) {
					$exists = defined( $check[2] );
				}
			} catch ( Throwable $error ) {
				$exists = false;
			}

			if ( $exists ) {
				$out[] = array( 'slug' => $slug, 'label' => $check[0] );
			}
		}

		if ( class_exists( 'SB_Analytics' ) ) {
			foreach ( SB_Analytics::sources() as $source ) {
				if ( isset( $analytics[ $source['slug'] ] ) ) {
					$out[] = array( 'slug' => 'analytics-' . $source['slug'], 'label' => $analytics[ $source['slug'] ] . ' (آمار)' );
				}
			}
		}

		return $out;
	}

	/**
	 * فیلدهای فرم برای هر نوع سایت.
	 *
	 * @param string $kind نوع.
	 * @return array
	 */
	private static function fields_for( $kind ) {
		$base = array( 'excerpt', 'featured', 'categories', 'tags' );

		switch ( $kind ) {
			case 'video':
				return array_merge( $base, array( 'year', 'genre', 'rating', 'duration', 'source', 'subtitle', 'quality' ) );

			case 'news':
				return array_merge( $base, array( 'lead', 'source', 'location', 'breaking' ) );

			case 'shop':
				return array_merge( $base, array( 'price', 'brand' ) );

			default:
				return $base;
		}
	}

	/**
	 * پرکاربردترین دسته‌ها.
	 *
	 * @return array
	 */
	private static function top_categories() {
		$terms = get_terms(
			array(
				'taxonomy'   => 'category',
				'orderby'    => 'count',
				'order'      => 'DESC',
				'number'     => 40,
				'hide_empty' => false,
			)
		);

		$out = array();

		if ( ! is_wp_error( $terms ) ) {
			foreach ( $terms as $term ) {
				$out[] = array(
					'id'     => (int) $term->term_id,
					'name'   => $term->name,
					'slug'   => $term->slug,
					'count'  => (int) $term->count,
					'parent' => (int) $term->parent,
				);
			}
		}

		return $out;
	}

	/**
	 * افزونه‌های مرتبط با محتوا که در سایت فعال‌اند.
	 *
	 * @return array
	 */
	private static function relevant_plugins() {
		$detect = array(
			'woocommerce/woocommerce.php'        => 'woocommerce',
			'seo-by-rank-math/rank-math.php'     => 'rankmath',
			'wordpress-seo/wp-seo.php'           => 'yoast',
			'elementor/elementor.php'            => 'elementor',
			'js_composer/js_composer.php'        => 'wpbakery',
			'advanced-custom-fields/acf.php'     => 'acf',
			'advanced-custom-fields-pro/acf.php' => 'acf',
			'cmb2/init.php'                      => 'cmb2',
			'polylang/polylang.php'              => 'polylang',
			'sitepress-multilingual-cms/sitepress.php' => 'wpml',
		);

		$active = (array) get_option( 'active_plugins', array() );
		$out    = array();

		foreach ( $detect as $file => $slug ) {
			if ( in_array( $file, $active, true ) ) {
				$out[] = $slug;
			}
		}

		if ( is_multisite() ) {
			$network = (array) get_site_option( 'active_sitewide_plugins', array() );

			foreach ( $detect as $file => $slug ) {
				if ( isset( $network[ $file ] ) && ! in_array( $slug, $out, true ) ) {
					$out[] = $slug;
				}
			}
		}

		return array_values( array_unique( $out ) );
	}

	/**
	 * پاک‌کردن کش آمار (بعد از ساخت/حذف نوشته).
	 */
	public static function flush() {
		delete_transient( self::CACHE_KEY );
		delete_transient( 'sb_site_profile' );

		if ( class_exists( 'SB_Fields' ) ) {
			SB_Fields::flush();
		}
	}
}
