<?php
/**
 * حذف کامل داده‌های افزونه.
 *
 * @package Siteban
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

global $wpdb;

$tables = array(
	$wpdb->prefix . 'saiteban_devices',
	$wpdb->prefix . 'saiteban_activity',
	$wpdb->prefix . 'saiteban_notifications',
	$wpdb->prefix . 'saiteban_logins',
);

foreach ( $tables as $table ) {
	$wpdb->query( "DROP TABLE IF EXISTS {$table}" );
}

$options = array(
	'saiteban_settings',
	'saiteban_db_version',
	'saiteban_last_update_count',
	'saiteban_ssl_info',
);

foreach ( $options as $option ) {
	delete_option( $option );
}

$timestamp = wp_next_scheduled( 'saiteban_daily' );
if ( $timestamp ) {
	wp_unschedule_event( $timestamp, 'saiteban_daily' );
}

// پاک‌سازی ترنزینت‌های کد اتصال و محدودیت نرخ.
$wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE '_transient_sb\\_%' OR option_name LIKE '_transient_timeout_sb\\_%'" );
$wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE '_transient_saiteban\\_%' OR option_name LIKE '_transient_timeout_saiteban\\_%'" );
