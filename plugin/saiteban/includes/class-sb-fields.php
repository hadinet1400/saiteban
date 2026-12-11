<?php
/**
 * کشف فیلدهای سفارشی که خود سایت روی نوشته‌ها دارد.
 *
 * چرا؟
 * هر سایت فیلدهای خودش را دارد: سایت فیلم «ژانر» و «لینک تماشا»، سایت خبری
 * «لید» و «منبع»، و اگر ACF، JetEngine، Pods، Meta Box یا CMB2 نصب باشد
 * ممکن است ده‌ها فیلد دلخواه داشته باشد. اگر اپ فقط فیلدهای ثابت را نشان دهد،
 * کاربر مجبور است برای بقیه سراغ پیشخوان برود.
 *
 * این کلاس از همه منابع واقعی سایت فیلد می‌خواند:
 *   ۱. فیلدهای ثبت‌شده با register_post_meta (راه رسمی وردپرس)
 *   ۲. ACF، CMB2، JetEngine، Pods، Meta Box و Toolset
 *   ۳. فیلدهای سئو (Yoast، Rank Math، AIOSEO)
 *   ۴. هر کلید متایی که واقعاً روی نوشته‌های همین سایت ذخیره شده است
 *
 * خروجی، فهرستی از فیلدها با نام، برچسب، نوع (متن، عدد، تاریخ، انتخاب،
 * چک‌باکس، متن بلند، تکرارشونده، گالری) و گزینه‌های ممکن است؛ اپ همان را
 * به فرم تبدیل می‌کند.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کشف و مدیریت فیلدهای سفارشی.
 */
class SB_Fields {

	const CACHE_KEY = 'sb_fields_map';
	const CACHE_TTL = 600;

	/**
	 * پیشوندهایی که فیلد فرم نیستند.
	 *
	 * نکته مهم: زیرخط تنها («_») عمداً در این فهرست نیست. بیشتر افزونه‌ها و
	 * قالب‌ها فیلدهای سفارشی خود را با زیرخط ذخیره می‌کنند (مثل _movie_year،
	 * _film_genre یا _news_source)؛ رد کردن همه آن‌ها باعث می‌شد فیلدهای
	 * واقعی سایت در اپ دیده نشوند.
	 */
	const IGNORE_PREFIXES = array(
		'sb_',
		'wp_',
		'rank_math_',
		'yoast',
		'elementor',
		'sitepress',
		'polylang',
		'_transient',
		'_site_transient',
		'_wp_session',
		'_pods_',
	);

	/** کلیدهای پرکاربرد خود وردپرس/افزونه‌ها که فرم نیستند. */
	const IGNORE_KEYS = array(
		'_edit_lock',
		'_edit_last',
		'_thumbnail_id',
		'_wp_page_template',
		'_wp_old_slug',
		'_wp_old_date',
		'_encloseme',
		'_pingme',
		'_menu_item_type',
		'_menu_item_menu_item_parent',
		'_menu_item_object_id',
		'_menu_item_object',
		'_menu_item_target',
		'_menu_item_classes',
		'_menu_item_xfn',
		'_menu_item_url',
		'_customize_changeset_uuid',
		'_wp_attached_file',
		'_wp_attachment_metadata',
		'_wp_attachment_image_alt',
		'_wp_desired_post_slug',
		'_aioseo_',
		'_jetpack_',
		'total_sales',
		'_sku',
		'_price',
		'_regular_price',
		'_sale_price',
		'_stock',
		'_stock_status',
		'_weight',
		'_length',
		'_width',
		'_height',
		'_virtual',
		'_downloadable',
		'_product_image_gallery',
		'_wc_average_rating',
		'_wc_review_count',
		'_wp_old_slug',
		'_yoast_wpseo_content_score',
		'_yoast_wpseo_estimated-reading-time-minutes',
		'_yoast_wpseo_wordproof',
		'_yoast_indexnow_last_ping',
	);

	/**
	 * فیلدهای هر نوع محتوا.
	 *
	 * @param string $post_type نوع محتوا.
	 * @param bool   $fresh     نادیده گرفتن کش.
	 * @return array
	 */
	public static function for_type( $post_type = 'post', $fresh = false ) {
		$post_type = sanitize_key( $post_type ? $post_type : 'post' );
		$cache     = get_transient( self::CACHE_KEY );
		$cache     = is_array( $cache ) ? $cache : array();

		if ( ! $fresh && isset( $cache[ $post_type ] ) ) {
			return $cache[ $post_type ];
		}

		$fields = array();

		// ۱) فیلدهای ثبت‌شده در وردپرس (بیشترین اعتبار).
		$fields = array_merge( $fields, self::registered_meta( $post_type ) );

		// ۲) فیلدهای افزونه‌های فیلدساز.
		$fields = array_merge( $fields, self::acf_fields( $post_type ) );
		$fields = array_merge( $fields, self::jetengine_fields( $post_type ) );
		$fields = array_merge( $fields, self::pods_fields( $post_type ) );
		$fields = array_merge( $fields, self::metabox_fields( $post_type ) );
		$fields = array_merge( $fields, self::toolset_fields( $post_type ) );
		$fields = array_merge( $fields, self::cmb2_fields( $post_type ) );

		// ۳) فیلدهای سئو (فقط اگر افزونه‌اش فعال باشد).
		$fields = array_merge( $fields, self::seo_fields() );

		// ۴) فیلدهایی که واقعاً در دیتابیس همین سایت هستند.
		$fields = array_merge( $fields, self::discovered_meta( $post_type ) );

		// حذف تکراری‌ها (اولویت با ثبت‌شده‌ها).
		$unique = array();
		$seen   = array();

		foreach ( $fields as $field ) {
			$key = isset( $field['key'] ) ? (string) $field['key'] : '';

			if ( '' === $key || isset( $seen[ $key ] ) ) {
				continue;
			}

			$seen[ $key ] = true;

			$field = wp_parse_args(
				$field,
				array(
					'key'      => $key,
					'label'    => self::human_label( $key ),
					'type'     => 'text',
					'options'  => array(),
					'group'    => 'فیلدهای سایت',
					'priority' => 40,
					'source'   => 'discovered',
					'multiple' => false,
					'help'     => '',
				)
			);

			$unique[] = $field;
		}

		// مرتب‌سازی: فیلدهای دارای برچسب معنادار و منابع معتبر اول.
		usort(
			$unique,
			static function ( $a, $b ) {
				return ( (int) $b['priority'] ) <=> ( (int) $a['priority'] );
			}
		);

		$cache[ $post_type ] = $unique;

		set_transient( self::CACHE_KEY, $cache, self::CACHE_TTL );

		return $unique;
	}

	/**
	 * فیلدهای ثبت‌شده با register_post_meta.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function registered_meta( $post_type ) {
		$out  = array();
		$meta = get_registered_meta_keys( 'post', $post_type );

		foreach ( (array) $meta as $key => $args ) {
			if ( ! is_array( $args ) || self::is_ignored( $key ) ) {
				continue;
			}

			$type = isset( $args['type'] ) ? (string) $args['type'] : 'string';

			$out[] = array(
				'key'      => (string) $key,
				'label'    => self::human_label( $key ),
				'type'     => self::guess_type( $key, $type ),
				'options'  => array(),
				'group'    => 'فیلدهای وردپرس',
				'priority' => 100,
				'source'   => 'registered',
				'multiple' => in_array( $type, array( 'array', 'object' ), true ),
			);
		}

		return $out;
	}

	/**
	 * فیلدهای ACF.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function acf_fields( $post_type ) {
		if ( ! function_exists( 'acf_get_field_groups' ) ) {
			return array();
		}

		$out = array();

		try {
			$groups = acf_get_field_groups( array( 'post_type' => $post_type ) );
		} catch ( Throwable $error ) {
			return array();
		}

		foreach ( (array) $groups as $group ) {
			if ( empty( $group['ID'] ) ) {
				continue;
			}

			$fields = array();

			try {
				$fields = acf_get_fields( $group['ID'] );
			} catch ( Throwable $error ) {
				continue;
			}

			foreach ( (array) $fields as $field ) {
				if ( empty( $field['name'] ) ) {
					continue;
				}

				$out[] = array(
					'key'      => (string) $field['name'],
					'label'    => isset( $field['label'] ) ? (string) $field['label'] : self::human_label( $field['name'] ),
					'type'     => self::acf_type( isset( $field['type'] ) ? $field['type'] : 'text' ),
					'options'  => self::acf_options( isset( $field['choices'] ) ? $field['choices'] : array() ),
					'group'    => isset( $group['title'] ) ? (string) $group['title'] : 'ACF',
					'priority' => 95,
					'source'   => 'acf',
					'multiple' => in_array( isset( $field['type'] ) ? $field['type'] : '', array( 'repeater', 'gallery', 'checkbox', 'select' ), true )
						&& ! empty( $field['multiple'] ),
					'subfields' => self::subfield_names( isset( $field['sub_fields'] ) ? $field['sub_fields'] : array() ),
					'help'     => isset( $field['instructions'] ) ? wp_strip_all_tags( (string) $field['instructions'] ) : '',
				);
			}
		}

		return $out;
	}

	/**
	 * فیلدهای JetEngine.
	 *
	 * JetEngine متاباکس‌ها را در هوک `jet-engine/meta-boxes/register-instances`
	 * ثبت می‌کند و در `jet_engine()->meta_boxes->get_meta_boxes()` در دسترس‌اند.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function jetengine_fields( $post_type ) {
		if ( ! function_exists( 'jet_engine' ) ) {
			return array();
		}

		$boxes = array();

		try {
			$engine = jet_engine();

			if ( ! $engine || empty( $engine->meta_boxes ) || ! method_exists( $engine->meta_boxes, 'get_meta_boxes' ) ) {
				return array();
			}

			$boxes = (array) $engine->meta_boxes->get_meta_boxes();
		} catch ( Throwable $error ) {
			return array();
		}

		$out = array();

		foreach ( $boxes as $box ) {
			if ( ! is_array( $box ) || empty( $box['meta_fields'] ) ) {
				continue;
			}

			// فقط باکس‌هایی که برای این نوع محتوا ساخته شده‌اند.
			$args = isset( $box['args'] ) && is_array( $box['args'] ) ? $box['args'] : array();
			$for  = isset( $args['allowed_post_type'] ) ? (array) $args['allowed_post_type'] : array();

			if ( ! empty( $for ) && ! in_array( $post_type, $for, true ) ) {
				continue;
			}

			$title = isset( $box['name'] ) ? (string) $box['name'] : 'JetEngine';

			foreach ( (array) $box['meta_fields'] as $field ) {
				if ( ! is_array( $field ) || empty( $field['name'] ) ) {
					continue;
				}

				$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

				$out[] = array(
					'key'      => (string) $field['name'],
					'label'    => isset( $field['title'] ) && '' !== $field['title'] ? (string) $field['title'] : self::human_label( $field['name'] ),
					'type'     => self::jet_type( $type ),
					'options'  => self::jet_options( isset( $field['options'] ) ? $field['options'] : array() ),
					'group'    => $title,
					'priority' => 92,
					'source'   => 'jetengine',
					'multiple' => in_array( $type, array( 'repeater', 'gallery', 'checkbox', 'media' ), true ),
					'subfields' => self::subfield_names( isset( $field['repeater-fields'] ) ? $field['repeater-fields'] : array() ),
					'help'     => isset( $field['desc'] ) ? wp_strip_all_tags( (string) $field['desc'] ) : '',
				);
			}
		}

		return $out;
	}

	/**
	 * فیلدهای Pods.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function pods_fields( $post_type ) {
		if ( ! function_exists( 'pods_api' ) ) {
			return array();
		}

		try {
			$api  = pods_api();
			$pod  = $api->load_pod( array( 'name' => $post_type ), false );
		} catch ( Throwable $error ) {
			return array();
		}

		if ( empty( $pod ) || empty( $pod['fields'] ) ) {
			return array();
		}

		$out = array();

		foreach ( (array) $pod['fields'] as $name => $field ) {
			if ( ! is_array( $field ) || '' === (string) $name || 0 === strpos( (string) $name, 'pods_' ) ) {
				continue;
			}

			$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

			$out[] = array(
				'key'      => (string) $name,
				'label'    => isset( $field['label'] ) && '' !== $field['label'] ? (string) $field['label'] : self::human_label( $name ),
				'type'     => self::pods_type( $type ),
				'options'  => self::jet_options( isset( $field['options'] ) ? $field['options'] : array() ),
				'group'    => isset( $pod['label'] ) ? (string) $pod['label'] : 'Pods',
				'priority' => 90,
				'source'   => 'pods',
				'multiple' => in_array( $type, array( 'file', 'avatar', 'pick', 'checkbox' ), true ) && ! empty( $field['options']['multiple'] ),
				'help'     => isset( $field['description'] ) ? wp_strip_all_tags( (string) $field['description'] ) : '',
			);
		}

		return $out;
	}

	/**
	 * فیلدهای Meta Box.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function metabox_fields( $post_type ) {
		if ( ! function_exists( 'rwmb_get_registry' ) ) {
			return array();
		}

		try {
			$registry = rwmb_get_registry( 'field' );
			$all      = method_exists( $registry, 'all' ) ? $registry->all() : array();
		} catch ( Throwable $error ) {
			return array();
		}

		$out = array();

		foreach ( (array) $all as $key => $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}

			$types = isset( $field['post_types'] ) ? (array) $field['post_types'] : array();

			if ( ! empty( $types ) && ! in_array( $post_type, $types, true ) ) {
				continue;
			}

			if ( self::is_ignored( $key ) ) {
				continue;
			}

			$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

			$out[] = array(
				'key'      => (string) $key,
				'label'    => isset( $field['name'] ) ? (string) $field['name'] : self::human_label( $key ),
				'type'     => self::metabox_type( $type ),
				'options'  => self::jet_options( isset( $field['options'] ) ? $field['options'] : array() ),
				'group'    => isset( $field['group_title'] ) ? (string) $field['group_title'] : 'Meta Box',
				'priority' => 88,
				'source'   => 'metabox',
				'multiple' => in_array( $type, array( 'image_advanced', 'file_advanced', 'checkbox_list', 'select_advanced' ), true ),
			);
		}

		return $out;
	}

	/**
	 * فیلدهای Toolset Types.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function toolset_fields( $post_type ) {
		if ( ! defined( 'WPCF_VERSION' ) ) {
			return array();
		}

		$groups = get_option( 'wpcf-custom-fields', array() );

		if ( ! is_array( $groups ) || empty( $groups ) ) {
			return array();
		}

		$out = array();

		foreach ( $groups as $slug => $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}

			$types = isset( $field['data']['controlled'] ) ? (array) $field['data']['controlled'] : array();

			if ( ! empty( $types ) && ! in_array( $post_type, $types, true ) ) {
				continue;
			}

			$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

			$out[] = array(
				'key'      => (string) $slug,
				'label'    => isset( $field['name'] ) ? (string) $field['name'] : self::human_label( $slug ),
				'type'     => self::toolset_type( $type ),
				'options'  => array(),
				'group'    => 'Toolset',
				'priority' => 86,
				'source'   => 'toolset',
				'multiple' => in_array( $type, array( 'checkboxes', 'multiple' ), true ),
			);
		}

		return $out;
	}

	/**
	 * فیلدهای CMB2.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function cmb2_fields( $post_type ) {
		if ( ! class_exists( 'CMB2' ) ) {
			return array();
		}

		$out = array();

		try {
			$groups = (array) CMB2_Boxes::get_all();
		} catch ( Throwable $error ) {
			return array();
		}

		foreach ( $groups as $box ) {
			if ( ! is_object( $box ) || ! method_exists( $box, 'get_field' ) ) {
				continue;
			}

			try {
				$fields = (array) $box->prop( 'fields' );
			} catch ( Throwable $error ) {
				continue;
			}

			foreach ( $fields as $field ) {
				if ( ! is_array( $field ) || empty( $field['id'] ) ) {
					continue;
				}

				$type = isset( $field['type'] ) ? (string) $field['type'] : 'text';

				$out[] = array(
					'key'      => (string) $field['id'],
					'label'    => isset( $field['name'] ) ? (string) $field['name'] : self::human_label( $field['id'] ),
					'type'     => self::guess_type( $field['id'], $type ),
					'options'  => self::acf_options( isset( $field['options'] ) ? $field['options'] : array() ),
					'group'    => $box->prop( 'title' ) ? (string) $box->prop( 'title' ) : 'CMB2',
					'priority' => 85,
					'source'   => 'cmb2',
					'multiple' => in_array( $type, array( 'file_list', 'group', 'multicheck' ), true ),
					'help'     => isset( $field['desc'] ) ? wp_strip_all_tags( (string) $field['desc'] ) : '',
				);
			}
		}

		return $out;
	}

	/**
	 * فیلدهای سئو.
	 *
	 * @return array
	 */
	private static function seo_fields() {
		$out = array();

		$known = array(
			'_yoast_wpseo_title'     => array( 'عنوان سئو', 'yoast' ),
			'_yoast_wpseo_metadesc'  => array( 'توضیح متا', 'yoast' ),
			'_yoast_wpseo_focuskw'   => array( 'کلمه کلیدی اصلی', 'yoast' ),
			'_yoast_wpseo_canonical' => array( 'نشانی کانونیکال', 'yoast' ),
			'rank_math_title'        => array( 'عنوان سئو', 'rankmath' ),
			'rank_math_description'  => array( 'توضیح متا', 'rankmath' ),
			'rank_math_focus_keyword' => array( 'کلمه کلیدی اصلی', 'rankmath' ),
			'rank_math_canonical_url' => array( 'نشانی کانونیکال', 'rankmath' ),
		);

		$active = array();

		if ( defined( 'WPSEO_VERSION' ) ) {
			$active[] = 'yoast';
		}

		if ( class_exists( 'RankMath' ) || defined( 'RANK_MATH_VERSION' ) ) {
			$active[] = 'rankmath';
		}

		if ( empty( $active ) ) {
			return array();
		}

		foreach ( $known as $key => $info ) {
			if ( ! in_array( $info[1], $active, true ) ) {
				continue;
			}

			$out[] = array(
				'key'      => $key,
				'label'    => $info[0],
				'type'     => in_array( $key, array( '_yoast_wpseo_metadesc', 'rank_math_description' ), true ) ? 'textarea' : 'text',
				'options'  => array(),
				'group'    => 'سئو',
				'priority' => 80,
				'source'   => 'seo',
				'multiple' => false,
			);
		}

		return $out;
	}

	/**
	 * فیلدهایی که واقعاً روی نوشته‌های همین سایت ذخیره شده‌اند.
	 *
	 * @param string $post_type نوع.
	 * @return array
	 */
	private static function discovered_meta( $post_type ) {
		global $wpdb;

		// نوشته‌های اخیر در همه وضعیت‌ها: پیش‌نویس و در انتظار هم فیلد دارند.
		$post_ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT ID FROM {$wpdb->posts}
				WHERE post_type = %s
				AND post_status IN ( 'publish', 'draft', 'pending', 'private', 'future' )
				ORDER BY post_date DESC LIMIT 120",
				$post_type
			)
		);

		if ( empty( $post_ids ) ) {
			return array();
		}

		$ids  = array_map( 'intval', $post_ids );
		$list = implode( ',', $ids );

		// کلیدهایی که روی چند نوشته تکرار شده‌اند فیلد واقعی‌اند؛ متای یک‌بارمصرف
		// فیلد نیست. روی سایت‌های کوچک تکرار یک‌بار هم کافی است.
		$min_used = count( $ids ) >= 8 ? 2 : 1;

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT meta_key, COUNT(DISTINCT post_id) AS used
				FROM {$wpdb->postmeta}
				WHERE post_id IN ({$list})
				GROUP BY meta_key
				HAVING used >= %d
				ORDER BY used DESC
				LIMIT 150", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				$min_used
			),
			ARRAY_A
		);

		$out = array();

		foreach ( (array) $rows as $row ) {
			$key = (string) $row['meta_key'];

			if ( self::is_ignored( $key ) ) {
				continue;
			}

			// یک نمونه مقدار برای تشخیص نوع.
			$sample = $wpdb->get_var(
				$wpdb->prepare(
					"SELECT meta_value FROM {$wpdb->postmeta} WHERE meta_key = %s AND post_id IN ({$list}) AND meta_value <> '' LIMIT 1", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
					$key
				)
			);

			$type = self::detect_from_value( $key, $sample );

			$out[] = array(
				'key'      => $key,
				'label'    => self::human_label( $key ),
				'type'     => $type,
				'options'  => self::options_from_value( $sample ),
				'group'    => 'فیلدهای سایت',
				'priority' => 50,
				'source'   => 'discovered',
				'multiple' => 'list' === $type || 'repeater' === $type,
				'used'     => (int) $row['used'],
			);
		}

		return $out;
	}

	/**
	 * ساخت گزینه‌های انتخابی از یک مقدار تکرارشونده.
	 *
	 * @param mixed $sample نمونه.
	 * @return array
	 */
	private static function options_from_value( $sample ) {
		$sample = (string) $sample;

		// آرایه سریالی‌شده: کلیدها گزینه‌اند.
		if ( preg_match( '/^a:\d+:\{/', $sample ) ) {
			$value = maybe_unserialize( $sample );

			if ( is_array( $value ) && count( $value ) <= 40 ) {
				$out = array();

				foreach ( $value as $key => $item ) {
					if ( is_scalar( $item ) && ! is_int( $key ) ) {
						$out[] = array(
							'value' => (string) $key,
							'label' => (string) $item,
						);
					}
				}

				return $out;
			}
		}

		return array();
	}

	/**
	 * آیا این کلید فیلد فرم نیست.
	 *
	 * @param string $key کلید.
	 * @return bool
	 */
	private static function is_ignored( $key ) {
		$key = (string) $key;

		if ( '' === $key || in_array( $key, self::IGNORE_KEYS, true ) ) {
			return true;
		}

		// کلیدهای داخلی خود وردپرس و ابزارهای سئو.
		foreach ( array( '_yoast_wpseo_content_score', '_rank_math_internal', '_aioseo_', '_elementor_', '_wp_', '_edit_', '_thumbnail_', '_menu_item_', '_oembed_', '_wpcom_' ) as $internal ) {
			if ( 0 === strpos( $key, $internal ) ) {
				return true;
			}
		}

		foreach ( self::IGNORE_PREFIXES as $prefix ) {
			if ( 0 === strpos( $key, $prefix ) ) {
				return true;
			}
		}

		// کلیدهای خیلی طولانی یا هش‌مانند.
		if ( strlen( $key ) > 64 || preg_match( '/^[a-f0-9]{16,}$/i', $key ) ) {
			return true;
		}

		return false;
	}

	/**
	 * برچسب خوانا از کلید انگلیسی.
	 *
	 * @param string $key کلید.
	 * @return string
	 */
	public static function human_label( $key ) {
		$key = (string) $key;

		$known = array(
			'genre'        => 'ژانر',
			'genres'       => 'ژانرها',
			'rating'       => 'امتیاز',
			'year'         => 'سال',
			'release_year' => 'سال انتشار',
			'duration'     => 'مدت زمان',
			'runtime'      => 'مدت زمان',
			'quality'      => 'کیفیت',
			'director'     => 'کارگردان',
			'cast'         => 'بازیگران',
			'actors'       => 'بازیگران',
			'country'      => 'کشور',
			'language'     => 'زبان',
			'subtitle'     => 'زیرنویس',
			'imdb'         => 'شناسه IMDb',
			'imdb_id'      => 'شناسه IMDb',
			'trailer'      => 'تریلر',
			'watch_url'    => 'لینک تماشا',
			'video_url'    => 'لینک ویدیو',
			'download'     => 'لینک دانلود',
			'downloads'    => 'لینک‌های دانلود',
			'episode'      => 'شماره قسمت',
			'season'       => 'فصل',
			'source'       => 'منبع',
			'author_name'  => 'نام نویسنده',
			'location'     => 'مکان',
			'breaking'     => 'خبر فوری',
			'lead'         => 'لید خبر',
			'price'        => 'قیمت',
			'brand'        => 'برند',
			'sku'          => 'کد محصول',
			'stock'        => 'موجودی',
			'color'        => 'رنگ',
			'size'         => 'اندازه',
			'weight'       => 'وزن',
			'address'      => 'آدرس',
			'phone'        => 'تلفن',
			'email'        => 'ایمیل',
			'website'      => 'وب‌سایت',
			'gallery'      => 'گالری تصاویر',
			'attachment'   => 'فایل پیوست',
			'embed'        => 'کد جای‌گذاری',
			'iframe'       => 'کد iframe',
			'shortcode'    => 'کد کوتاه',
			'map'          => 'نقشه',
			'latitude'     => 'عرض جغرافیایی',
			'longitude'    => 'طول جغرافیایی',
			'producer'     => 'تهیه‌کننده',
			'writer'       => 'نویسنده فیلمنامه',
			'composer'     => 'آهنگساز',
			'network'      => 'شبکه پخش',
			'status'       => 'وضعیت',
			'label'        => 'برچسب',
			'badge'        => 'نشان',
			'summary'      => 'خلاصه',
			'description'  => 'توضیحات',
			'notes'        => 'یادداشت',
			'custom'       => 'دلخواه',
		);

		$lower = strtolower( $key );

		if ( isset( $known[ $lower ] ) ) {
			return $known[ $lower ];
		}

		// کلیدهای پیشونددار: _movie_year → movie year → «سال فیلم» نمی‌شود،
		// ولی حداقل خواناست.
		$clean = preg_replace( '/^(pre|post|meta|field|cf)[_-]/i', '', $key );
		$clean = ltrim( (string) $clean, '_' );

		// اگر بخش دوم کلید خودش شناخته‌شده بود (مثل _movie_year → year)، همان را بده.
		$parts = preg_split( '/[_-]+/', $clean );

		if ( is_array( $parts ) ) {
			foreach ( array_reverse( $parts ) as $part ) {
				$part = strtolower( $part );

				if ( isset( $known[ $part ] ) ) {
					return $known[ $part ];
				}
			}
		}

		$clean = str_replace( array( '-', '_' ), ' ', $clean );
		$clean = trim( $clean );

		return '' !== $clean ? $clean : $key;
	}

	/**
	 * حدس نوع فیلد از کلید و نوع ثبت‌شده.
	 *
	 * @param string $key  کلید.
	 * @param string $type نوع.
	 * @return string
	 */
	private static function guess_type( $key, $type = 'string' ) {
		$key  = strtolower( (string) $key );
		$type = strtolower( (string) $type );

		if ( in_array( $type, array( 'boolean', 'bool' ), true ) ) {
			return 'toggle';
		}

		if ( in_array( $type, array( 'integer', 'number' ), true ) ) {
			return 'number';
		}

		if ( in_array( $type, array( 'array', 'object' ), true ) ) {
			return 'list';
		}

		if ( in_array( $type, array( 'image', 'gallery', 'file' ), true ) ) {
			return 'image';
		}

		if ( preg_match( '/color|colour/', $key ) ) {
			return 'color';
		}

		if ( preg_match( '/rating|score|_price|amount|count|stock|episode|season|weight|size/i', $key ) ) {
			return preg_match( '/rating|score/', $key ) ? 'number' : 'text';
		}

		if ( preg_match( '/url|link|watch|trailer|video|download/', $key ) ) {
			return 'url';
		}

		if ( preg_match( '/email/', $key ) ) {
			return 'email';
		}

		if ( preg_match( '/date|published|release_date/', $key ) ) {
			return 'date';
		}

		if ( preg_match( '/description|content|summary|excerpt|lead|cast|plot|story|synopsis|notes/', $key ) ) {
			return 'textarea';
		}

		if ( preg_match( '/is_|has_|breaking|featured|enabled|active|show_/', $key ) ) {
			return 'toggle';
		}

		return 'text';
	}

	/**
	 * تشخیص نوع از نمونه مقدار واقعی.
	 *
	 * @param string $key    کلید.
	 * @param mixed  $sample نمونه.
	 * @return string
	 */
	private static function detect_from_value( $key, $sample ) {
		$sample = (string) $sample;

		if ( '' !== $sample ) {
			// مقدار سریالی‌شده.
			if ( preg_match( '/^a:\d+:\{/', $sample ) ) {
				$decoded = maybe_unserialize( $sample );

				if ( is_array( $decoded ) ) {
					// فهرست شناسه تصویر = گالری.
					$images = array_filter(
						$decoded,
						static function ( $item ) {
							return is_numeric( $item ) && wp_attachment_is_image( (int) $item );
						}
					);

					if ( count( $images ) === count( $decoded ) && count( $decoded ) > 0 ) {
						return 'gallery';
					}

					// آرایه با کلیدهای رشته‌ای = گروه فیلد.
					$keys = array_keys( $decoded );

					if ( $keys && ! is_int( $keys[0] ) ) {
						return 'list';
					}

					return 'list';
				}
			}

			if ( preg_match( '/^\d+$/', $sample ) && strlen( $sample ) <= 6 ) {
				// شناسه تصویر یا عدد کوچک.
				if ( wp_attachment_is_image( (int) $sample ) ) {
					return 'image';
				}

				return preg_match( '/year|سال/i', $key ) ? 'text' : 'number';
			}

			if ( preg_match( '#^https?://#i', $sample ) ) {
				if ( preg_match( '/\.(jpe?g|png|gif|webp|avif)(\?|$)/i', $sample ) ) {
					return 'image';
				}

				return 'url';
			}

			if ( preg_match( '/^\d{4}-\d{2}-\d{2}/', $sample ) ) {
				return 'date';
			}

			if ( preg_match( '/^#[0-9a-f]{3,8}$/i', $sample ) ) {
				return 'color';
			}

			if ( strlen( $sample ) > 180 || false !== strpos( $sample, "\n" ) ) {
				return 'textarea';
			}
		}

		return self::guess_type( $key, 'string' );
	}

	/**
	 * نگاشت نوع ACF به نوع فرم اپ.
	 *
	 * @param string $type نوع ACF.
	 * @return string
	 */
	private static function acf_type( $type ) {
		$map = array(
			'text'             => 'text',
			'textarea'         => 'textarea',
			'wysiwyg'          => 'textarea',
			'number'           => 'number',
			'range'            => 'number',
			'email'            => 'email',
			'url'              => 'url',
			'date_picker'      => 'date',
			'date_time_picker' => 'date',
			'time_picker'      => 'text',
			'true_false'       => 'toggle',
			'checkbox'         => 'list',
			'select'           => 'select',
			'radio'            => 'select',
			'button_group'     => 'select',
			'image'            => 'image',
			'file'             => 'url',
			'gallery'          => 'gallery',
			'repeater'         => 'repeater',
			'group'            => 'list',
			'flexible_content' => 'repeater',
			'color_picker'     => 'color',
			'oembed'           => 'url',
			'link'             => 'url',
			'taxonomy'         => 'select',
			'user'             => 'select',
			'post_object'      => 'select',
			'relationship'     => 'select',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
	}

	/**
	 * نگاشت نوع JetEngine.
	 *
	 * @param string $type نوع.
	 * @return string
	 */
	private static function jet_type( $type ) {
		$map = array(
			'text'       => 'text',
			'textarea'   => 'textarea',
			'wysiwyg'    => 'textarea',
			'number'     => 'number',
			'range'      => 'number',
			'email'      => 'email',
			'url'        => 'url',
			'date'       => 'date',
			'time'       => 'text',
			'datetime-local' => 'date',
			'switcher'   => 'toggle',
			'checkbox'   => 'list',
			'select'     => 'select',
			'radio'      => 'select',
			'media'      => 'image',
			'gallery'    => 'gallery',
			'repeater'   => 'repeater',
			'colorpicker' => 'color',
			'iconpicker' => 'text',
			'posts'      => 'select',
			'terms'      => 'select',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
	}

	/**
	 * نگاشت نوع Pods.
	 *
	 * @param string $type نوع.
	 * @return string
	 */
	private static function pods_type( $type ) {
		$map = array(
			'text'        => 'text',
			'paragraph'   => 'textarea',
			'wysiwyg'     => 'textarea',
			'code'        => 'textarea',
			'number'      => 'number',
			'currency'    => 'number',
			'email'       => 'email',
			'website'     => 'url',
			'url'         => 'url',
			'date'        => 'date',
			'datetime'    => 'date',
			'boolean'     => 'toggle',
			'pick'        => 'select',
			'file'        => 'image',
			'avatar'      => 'image',
			'color'       => 'color',
			'phone'       => 'text',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
	}

	/**
	 * نگاشت نوع Meta Box.
	 *
	 * @param string $type نوع.
	 * @return string
	 */
	private static function metabox_type( $type ) {
		$map = array(
			'text'           => 'text',
			'textarea'       => 'textarea',
			'wysiwyg'        => 'textarea',
			'number'         => 'number',
			'email'          => 'email',
			'url'            => 'url',
			'date'           => 'date',
			'datetime'       => 'date',
			'time'           => 'text',
			'checkbox'       => 'toggle',
			'checkbox_list'  => 'list',
			'select'         => 'select',
			'select_advanced' => 'select',
			'radio'          => 'select',
			'image'          => 'image',
			'image_advanced' => 'gallery',
			'file'           => 'url',
			'file_advanced'  => 'list',
			'color'          => 'color',
			'oembed'         => 'url',
			'group'          => 'list',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
	}

	/**
	 * نگاشت نوع Toolset.
	 *
	 * @param string $type نوع.
	 * @return string
	 */
	private static function toolset_type( $type ) {
		$map = array(
			'textfield'   => 'text',
			'textarea'    => 'textarea',
			'wysiwyg'     => 'textarea',
			'numeric'     => 'number',
			'email'       => 'email',
			'url'         => 'url',
			'date'        => 'date',
			'checkbox'    => 'toggle',
			'checkboxes'  => 'list',
			'select'      => 'select',
			'radio'       => 'select',
			'image'       => 'image',
			'file'        => 'url',
			'colorpicker' => 'color',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
	}

	/**
	 * نام زیرفیلدهای یک فیلد تکرارشونده.
	 *
	 * @param mixed $subs زیرفیلدها.
	 * @return array
	 */
	private static function subfield_names( $subs ) {
		$out = array();

		foreach ( (array) $subs as $sub ) {
			if ( ! is_array( $sub ) ) {
				continue;
			}

			$name = '';

			if ( isset( $sub['name'] ) ) {
				$name = (string) $sub['name'];
			} elseif ( isset( $sub['id'] ) ) {
				$name = (string) $sub['id'];
			}

			if ( '' !== $name ) {
				$out[] = $name;
			}
		}

		return $out;
	}

	/**
	 * گزینه‌های انتخاب از آرایه ACF/CMB2.
	 *
	 * @param mixed $choices آرایه.
	 * @return array
	 */
	private static function acf_options( $choices ) {
		$out = array();

		foreach ( (array) $choices as $value => $label ) {
			$out[] = array(
				'value' => (string) $value,
				'label' => is_array( $label ) && isset( $label['label'] ) ? (string) $label['label'] : (string) $label,
			);
		}

		return $out;
	}

	/**
	 * گزینه‌های JetEngine/Pods/Meta Box.
	 *
	 * @param mixed $options آرایه.
	 * @return array
	 */
	private static function jet_options( $options ) {
		$out = array();

		if ( ! is_array( $options ) ) {
			return $out;
		}

		// حالت [{value,label}, …].
		foreach ( $options as $key => $item ) {
			if ( is_array( $item ) && isset( $item['value'] ) ) {
				$out[] = array(
					'value' => (string) $item['value'],
					'label' => isset( $item['label'] ) ? (string) $item['label'] : (string) $item['value'],
				);
				continue;
			}

			if ( is_scalar( $item ) && ! is_int( $key ) ) {
				$out[] = array(
					'value' => (string) $key,
					'label' => (string) $item,
				);
				continue;
			}

			if ( is_scalar( $item ) ) {
				$out[] = array(
					'value' => (string) $item,
					'label' => (string) $item,
				);
			}
		}

		return $out;
	}

	/**
	 * خواندن مقدار همه فیلدهای این نوع برای یک نوشته.
	 *
	 * @param int    $post_id   شناسه.
	 * @param string $post_type نوع.
	 * @return array
	 */
	public static function values( $post_id, $post_type = 'post' ) {
		$out = array();

		foreach ( self::for_type( $post_type ) as $field ) {
			$key = (string) $field['key'];

			$value = self::read_value( $post_id, $field );

			// فیلد تکرارشونده: هر ردیف یک خط، مقدارها با «|».
			if ( 'repeater' === $field['type'] && ! empty( $field['subfields'] ) && is_array( $value ) ) {
				$names = array_values( (array) $field['subfields'] );
				$lines = array();

				foreach ( $value as $row ) {
					if ( ! is_array( $row ) ) {
						$lines[] = (string) $row;
						continue;
					}

					$parts = array();

					foreach ( $names as $name ) {
						$parts[] = isset( $row[ $name ] ) && is_scalar( $row[ $name ] ) ? (string) $row[ $name ] : '';
					}

					$lines[] = implode( ' | ', $parts );
				}

				$out[ $key ] = implode( "\n", $lines );
				continue;
			}

			if ( is_array( $value ) ) {
				$value = self::flatten( $value );
			}

			$out[ $key ] = (string) $value;
		}

		return $out;
	}

	/**
	 * خواندن خام مقدار یک فیلد.
	 *
	 * @param int   $post_id شناسه.
	 * @param array $field   تعریف فیلد.
	 * @return mixed
	 */
	private static function read_value( $post_id, $field ) {
		$key = (string) $field['key'];

		if ( 'acf' === $field['source'] && function_exists( 'get_field' ) ) {
			return get_field( $key, $post_id );
		}

		return get_post_meta( $post_id, $key, true );
	}

	/**
	 * ذخیره مقدار فیلدها.
	 *
	 * @param int    $post_id   شناسه.
	 * @param array  $values    مقادیر key => value.
	 * @param string $post_type نوع.
	 * @return array کلیدهای ذخیره‌شده.
	 */
	public static function save( $post_id, $values, $post_type = 'post' ) {
		if ( ! is_array( $values ) || empty( $values ) ) {
			return array();
		}

		$allowed = array();

		foreach ( self::for_type( $post_type ) as $field ) {
			$allowed[ (string) $field['key'] ] = $field;
		}

		if ( empty( $allowed ) ) {
			return array();
		}

		$saved = array();

		foreach ( $values as $key => $value ) {
			$key = (string) $key;

			// فقط فیلدهایی که واقعاً روی این سایت وجود دارند نوشته می‌شوند.
			if ( ! isset( $allowed[ $key ] ) ) {
				continue;
			}

			$field = $allowed[ $key ];
			$type  = (string) $field['type'];

			$clean = self::clean_value( $type, $value );

			// فیلد تکرارشونده ACF: هر خط یک ردیف؛ مقدارها با «|» از هم جدا می‌شوند
			// و به نام زیرفیلدها نگاشت می‌شوند تا ساختار ذخیره‌شده سایت نشکند.
			if ( 'acf' === $field['source'] && 'repeater' === $type && ! empty( $field['subfields'] ) && function_exists( 'update_field' ) ) {
				$rows   = array();
				$names  = array_values( (array) $field['subfields'] );
				$lines  = is_array( $clean ) ? $clean : array();

				foreach ( $lines as $line ) {
					$parts = array_map( 'trim', explode( '|', (string) $line ) );
					$row   = array();

					foreach ( $names as $index => $name ) {
						$row[ $name ] = isset( $parts[ $index ] ) ? $parts[ $index ] : '';
					}

					$rows[] = $row;
				}

				update_field( $key, $rows, $post_id );
				$saved[] = $key;
				continue;
			}

			if ( 'acf' === $field['source'] && function_exists( 'update_field' ) ) {
				update_field( $key, $clean, $post_id );
			} else {
				update_post_meta( $post_id, $key, $clean );
			}

			$saved[] = $key;
		}

		return $saved;
	}

	/**
	 * پاک‌سازی مقدار بر اساس نوع فیلد.
	 *
	 * @param string $type  نوع.
	 * @param mixed  $value مقدار.
	 * @return mixed
	 */
	private static function clean_value( $type, $value ) {
		if ( is_array( $value ) ) {
			$items = array();

			foreach ( $value as $item ) {
				if ( is_scalar( $item ) ) {
					$items[] = sanitize_text_field( (string) $item );
				}
			}

			return $items;
		}

		$value = (string) $value;

		switch ( $type ) {
			case 'number':
				return '' === trim( $value ) ? '' : (string) ( 0 + $value );

			case 'url':
				return esc_url_raw( trim( $value ) );

			case 'email':
				return sanitize_email( trim( $value ) );

			case 'color':
				return preg_match( '/^#[0-9a-f]{3,8}$/i', trim( $value ) ) ? trim( $value ) : '';

			case 'toggle':
				return ( '1' === $value || 'true' === $value || 'on' === $value ) ? '1' : '';

			case 'gallery':
			case 'list':
				$parts = array_filter( array_map( 'trim', preg_split( '/[\r\n,]+/', $value ) ) );

				return array_values( array_map( 'sanitize_text_field', $parts ) );

			case 'repeater':
				// هر خط یک آیتم.
				$lines = array_filter( array_map( 'trim', preg_split( '/\r\n|\r|\n/', $value ) ) );

				return array_values( array_map( 'sanitize_text_field', $lines ) );

			case 'textarea':
				return wp_kses_post( $value );

			default:
				return wp_kses_post( $value );
		}
	}

	/**
	 * تخت‌کردن مقدار تودرتو برای نمایش در فرم.
	 *
	 * @param mixed $value مقدار.
	 * @return string
	 */
	private static function flatten( $value ) {
		if ( is_array( $value ) ) {
			$parts = array();

			foreach ( $value as $item ) {
				$parts[] = is_scalar( $item ) ? (string) $item : self::flatten( $item );
			}

			return implode( "\n", array_filter( $parts ) );
		}

		if ( is_object( $value ) ) {
			return '';
		}

		return (string) $value;
	}

	/**
	 * پاک‌کردن کش فیلدها.
	 */
	public static function flush() {
		delete_transient( self::CACHE_KEY );
	}
}
