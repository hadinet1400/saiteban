<?php
/**
 * نصب، ساخت جدول‌ها و مهاجرت نسخه.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * نصب و ارتقای پایگاه داده.
 */
class SB_Install {

	const DB_VERSION = '1';
	const CRON_HOOK  = 'saiteban_daily';

	/**
	 * فعال‌سازی افزونه.
	 */
	public static function activate() {
		self::create_tables();
		SB_Settings::install_defaults();

		if ( ! wp_next_scheduled( self::CRON_HOOK ) ) {
			wp_schedule_event( time() + 300, 'daily', self::CRON_HOOK );
		}

		update_option( 'saiteban_db_version', self::DB_VERSION, false );
		update_option( 'saiteban_version', SAITEBAN_VERSION, false );

		// flush_rewrite_rules در فعال‌سازی می‌تواند چند ثانیه طول بکشد و
		// صفحه «افزونه فعال شد» را معطل کند. فقط علامت می‌زنیم و در اولین
		// بازدید پیشخوان (که کاربر منتظر آن نیست) انجام می‌شود.
		update_option( 'saiteban_routes_pending', 1, false );

		// بازدید اول پیشخوان خیلی سبک‌تر از فعال‌سازی است.
		delete_transient( 'sb_stats_cache' );
	}

	/**
	 * غیرفعال‌سازی افزونه.
	 */
	public static function deactivate() {
		$timestamp = wp_next_scheduled( self::CRON_HOOK );
		if ( $timestamp ) {
			wp_unschedule_event( $timestamp, self::CRON_HOOK );
		}

		delete_transient( 'sb_apk_info' );

		if ( isset( $GLOBALS['wp_rewrite'] ) && is_object( $GLOBALS['wp_rewrite'] ) ) {
			flush_rewrite_rules();
		}
	}

	/**
	 * ساخت/به‌روزرسانی جدول‌ها.
	 */
	public static function create_tables() {
		global $wpdb;

		require_once ABSPATH . 'wp-admin/includes/upgrade.php';

		$charset = $wpdb->get_charset_collate();
		$prefix  = $wpdb->prefix;

		$sql = array();

		$sql[] = "CREATE TABLE {$prefix}saiteban_devices (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			device_id varchar(32) NOT NULL,
			secret_hash char(64) NOT NULL,
			name varchar(120) NOT NULL DEFAULT '',
			platform varchar(40) NOT NULL DEFAULT '',
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			scope varchar(10) NOT NULL DEFAULT 'read',
			created_at datetime NOT NULL DEFAULT '0000-00-00 00:00:00',
			last_seen_at datetime NULL,
			last_ip varchar(45) NOT NULL DEFAULT '',
			revoked tinyint(1) NOT NULL DEFAULT 0,
			PRIMARY KEY  (id),
			UNIQUE KEY device_id (device_id),
			KEY user_id (user_id),
			KEY revoked (revoked)
		) {$charset};";

		$sql[] = "CREATE TABLE {$prefix}saiteban_activity (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			user_id bigint(20) unsigned NOT NULL DEFAULT 0,
			device_id varchar(32) NOT NULL DEFAULT '',
			action varchar(60) NOT NULL DEFAULT '',
			object_type varchar(30) NOT NULL DEFAULT '',
			object_id bigint(20) unsigned NOT NULL DEFAULT 0,
			summary text NULL,
			ip varchar(45) NOT NULL DEFAULT '',
			created_at datetime NOT NULL DEFAULT '0000-00-00 00:00:00',
			PRIMARY KEY  (id),
			KEY created_at (created_at),
			KEY action (action)
		) {$charset};";

		$sql[] = "CREATE TABLE {$prefix}saiteban_notifications (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			type varchar(40) NOT NULL DEFAULT '',
			title varchar(200) NOT NULL DEFAULT '',
			body text NULL,
			object_type varchar(30) NOT NULL DEFAULT '',
			object_id bigint(20) unsigned NOT NULL DEFAULT 0,
			is_read tinyint(1) NOT NULL DEFAULT 0,
			created_at datetime NOT NULL DEFAULT '0000-00-00 00:00:00',
			PRIMARY KEY  (id),
			KEY is_read (is_read),
			KEY created_at (created_at)
		) {$charset};";

		$sql[] = "CREATE TABLE {$prefix}saiteban_logins (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			ip varchar(45) NOT NULL DEFAULT '',
			username varchar(120) NOT NULL DEFAULT '',
			success tinyint(1) NOT NULL DEFAULT 0,
			user_agent varchar(200) NOT NULL DEFAULT '',
			created_at datetime NOT NULL DEFAULT '0000-00-00 00:00:00',
			PRIMARY KEY  (id),
			KEY ip (ip),
			KEY created_at (created_at)
		) {$charset};";

		foreach ( $sql as $statement ) {
			dbDelta( $statement );
		}
	}

	/**
	 * ارتقای خودکار پس از آپدیت افزونه.
	 */
	public static function maybe_upgrade() {
		$installed = get_option( 'saiteban_db_version', '' );
		$changed   = false;

		if ( self::DB_VERSION !== $installed ) {
			self::create_tables();
			SB_Settings::install_defaults();
			update_option( 'saiteban_db_version', self::DB_VERSION, false );
			$changed = true;
		}

		// نسخه را همین‌جا ثبت می‌کنیم تا اگر کار سنگین‌تری شکست خورد،
		// این مرحله در هر صفحه تکرار نشود.
		if ( SAITEBAN_VERSION !== get_option( 'saiteban_version', '' ) ) {
			update_option( 'saiteban_version', SAITEBAN_VERSION, false );
			$changed = true;
		}

		if ( $changed ) {
			self::queue_rewrite_refresh();
		}

		if ( ! wp_next_scheduled( self::CRON_HOOK ) ) {
			wp_schedule_event( time() + 300, 'daily', self::CRON_HOOK );
		}
	}

	/**
	 * اگر فعال‌سازی بازسازی مسیرها را نیمه‌کاره گذاشت، در پیشخوان انجامش بده.
	 */
	public static function maybe_finish_activation() {
		if ( ! get_option( 'saiteban_routes_pending' ) ) {
			return;
		}

		delete_option( 'saiteban_routes_pending' );

		self::refresh_rewrite_rules();
	}

	/**
	 * بازسازی مسیرها را به هوک init موکول می‌کند.
	 *
	 * این تابع از plugins_loaded صدا زده می‌شود و در آن لحظه وردپرس هنوز
	 * $wp_rewrite را نساخته است. صدا زدن add_rewrite_rule یا
	 * flush_rewrite_rules آنجا خطای کشنده می‌دهد و کل سایت را می‌خواباند.
	 *
	 * @param bool $force اجبار به اجرا حتی اگر قبلاً اجرا شده باشد.
	 */
	public static function queue_rewrite_refresh( $force = false ) {
		if ( ! $force && did_action( 'init' ) ) {
			self::refresh_rewrite_rules();
			return;
		}

		add_action( 'init', array( __CLASS__, 'refresh_rewrite_rules' ), 99 );
	}

	/**
	 * ثبت دوباره مسیرهای افزونه و ذخیره آن‌ها.
	 *
	 * فقط بعد از init امن است.
	 */
	public static function refresh_rewrite_rules() {
		if ( ! isset( $GLOBALS['wp_rewrite'] ) || ! is_object( $GLOBALS['wp_rewrite'] ) ) {
			return;
		}

		SB_App::add_rewrite_rules();
		SB_Connect::rewrite_rules();
		flush_rewrite_rules( false );

		update_option( 'saiteban_routes_at', time(), false );
	}

	/**
	 * نام جدول کامل.
	 *
	 * @param string $name نام کوتاه.
	 * @return string
	 */
	public static function table( $name ) {
		global $wpdb;
		return $wpdb->prefix . 'saiteban_' . $name;
	}
}
