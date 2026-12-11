<?php
/**
 * استایل بلوک‌های محتوایی که اپ داخل نوشته‌ها می‌گذارد.
 *
 * چرا؟
 * ویرایشگر اپ می‌تواند چند تصویر را کنار هم، به‌صورت جدول یا گالری بچیند.
 * این ساختار با کلاس‌های `sb-*` در محتوا ذخیره می‌شود. بدون استایل، همان
 * تصویرها روی سایت زیر هم و بی‌نظم دیده می‌شوند. این کلاس یک استایل سبک
 * و مستقل از قالب را فقط وقتی صفحه چنین بلوکی دارد اضافه می‌کند.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * استایل جلوی سایت.
 */
class SB_Frontend {

	/**
	 * هوک‌ها.
	 */
	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
	}

	/**
	 * اضافه‌کردن استایل اگر صفحه بلوک محتوایی دارد.
	 */
	public static function enqueue() {
		if ( ! is_singular() ) {
			return;
		}

		$post = get_post();

		if ( ! $post || false === strpos( (string) $post->post_content, 'sb-' ) ) {
			return;
		}

		$handle = 'saiteban-blocks';

		wp_register_style( $handle, false, array(), SAITEBAN_VERSION );
		wp_enqueue_style( $handle );
		wp_add_inline_style( $handle, self::css() );
	}

	/**
	 * استایل بلوک‌ها.
	 *
	 * @return string
	 */
	private static function css() {
		return '
.sb-grid{display:grid;gap:8px;margin:1.2em 0}
.sb-grid-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.sb-grid-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.sb-grid-4{grid-template-columns:repeat(4,minmax(0,1fr))}
.sb-grid figure{margin:0}
.sb-grid img{width:100%;height:100%;object-fit:cover;border-radius:10px;display:block}
.sb-gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;margin:1.2em 0}
.sb-gallery img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;display:block}
.sb-figure{margin:1.4em 0;text-align:center}
.sb-figure img{max-width:100%;height:auto;border-radius:12px;display:inline-block}
.sb-figure figcaption{font-size:.85em;opacity:.75;margin-top:.5em}
.sb-table{width:100%;border-collapse:collapse;margin:1.4em 0;font-size:.95em}
.sb-table th,.sb-table td{border:1px solid rgba(127,127,127,.35);padding:.55em .7em;text-align:start;vertical-align:top}
.sb-table th{background:rgba(127,127,127,.1);font-weight:700}
.sb-cols{display:grid;gap:14px;margin:1.4em 0}
.sb-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.sb-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}
.sb-embed{position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;margin:1.4em 0}
.sb-embed iframe,.sb-embed video{position:absolute;inset:0;width:100%;height:100%;border:0}
.sb-note{border-inline-start:4px solid #0f766e;background:rgba(15,118,110,.08);padding:.8em 1em;border-radius:8px;margin:1.2em 0}
.sb-btn{display:inline-block;padding:.6em 1.2em;border-radius:10px;background:#0f766e;color:#fff;text-decoration:none;font-weight:700}
.sb-btn:hover{opacity:.9}
@media (max-width:600px){
.sb-grid-3,.sb-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}
.sb-cols-2,.sb-cols-3{grid-template-columns:1fr}
}
';
	}
}
