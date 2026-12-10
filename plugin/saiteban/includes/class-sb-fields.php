<?php
/**
 * کشف فیلدهای سفارشی که خود سایت روی نوشته‌ها دارد.
 *
 * چرا؟
 * هر سایت فیلدهای خودش را دارد: سایت فیلم «ژانر» و «لینک تماشا»، سایت خبری
 * «لید» و «منبع»، و اگر ACF یا CMB2 نصب باشد ممکن است ده‌ها فیلد دلخواه
 * داشته باشد. اگر اپ فقط فیلدهای ثابت را نشان دهد، کاربر مجبور است برای
 * بقیه سراغ پیشخوان برود.
 *
 * این کلاس از سه منبع واقعی سایت فیلد می‌خواند:
 *   ۱. فیلدهای ثبت‌شده با register_post_meta و show_in_rest (راه رسمی وردپرس)
 *   ۲. فیلدهای ACF و CMB2 اگر نصب باشند
 *   ۳. کلیدهای متایی که واقعاً روی نوشته‌های همین سایت ذخیره شده‌اند
 *
 * خروجی، فهرستی از فیلدها با نام، برچسب، نوع (متن، عدد، تاریخ، انتخاب،
 * چک‌باکس، متن بلند) و گزینه‌های ممکن است؛ اپ همان را به فرم تبدیل می‌کند.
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

	/**
	 * پیشوندهایی که فیلد فرم نیستند.
	 *
	 * نکته مهم: زیرخط تنها («_») عمداً در این فهرست نیست. بیشتر افزونه‌ها و
	 * قالب‌ها فیلدهای سفارشی خود را با زیرخط ذخیره می‌کنند (مثل _movie_year،
	 * _film_genre یا _news_source)؛ رد کردن همه آن‌ها باعث می‌شد فیلدهای
	 * واقعی سایت در اپ دیده نشوند.
	 */
	const IGNORE_PREFIXES = array( 'sb_', 'wp_', 'rank_math', 'yoast', 'elementor', 'sitepress', 'polylang', '_transient', '_site_transient' );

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
		'_jetpack_',
		'_yoast_wpseo_',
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

		// ۲) فیلدهای ACF و CMB2.
		$fields = array_merge( $fields, self::acf_fields( $post_type ) );
		$fields = array_merge( $fields, self::cmb2_fields( $post_type ) );

		// ۳) فیلدهایی که واقعاً در دیتابیس همین سایت هستند.
		$fields = array_merge( $fields, self::discovered_meta( $post_type ) );

		// حذف تکراری‌ها (اولویت با ثبت‌شده‌ها).
		$unique = array();
		$seen   = array();

		foreach ( $fields as $field ) {
			$key = (string) $field['key'];

			if ( '' === $key || isset( $seen[ $key ] ) ) {
				continue;
			}

			$seen[ $key ] = true;
			$unique[]     = $field;
		}

		// مرتب‌سازی: فیلدهای دارای برچسب فارسی/معنادار اول.
		usort(
			$unique,
			static function ( $a, $b ) {
				return ( (int) $b['priority'] ) <=> ( (int) $a['priority'] );
			}
		);

		$cache[ $post_type ] = $unique;

		set_transient( self::CACHE_KEY, $cache, HOUR_IN_SECONDS );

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
				'group'    => 'وردپرس',
				'priority' => 100,
				'source'   => 'registered',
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

			$fields = acf_get_fields( $group['ID'] );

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
					'priority' => 90,
					'source'   => 'acf',
				);
			}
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

				$out[] = array(
					'key'      => (string) $field['id'],
					'label'    => isset( $field['name'] ) ? (string) $field['name'] : self::human_label( $field['id'] ),
					'type'     => self::guess_type( $field['id'], isset( $field['type'] ) ? $field['type'] : 'text' ),
					'options'  => self::acf_options( isset( $field['options'] ) ? $field['options'] : array() ),
					'group'    => $box->prop( 'title' ) ? (string) $box->prop( 'title' ) : 'CMB2',
					'priority' => 85,
					'source'   => 'cmb2',
				);
			}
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

		// فقط نوشته‌های منتشرشده اخیر؛ نه کل جدول.
		$post_ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT ID FROM {$wpdb->posts}
				WHERE post_type = %s AND post_status = 'publish'
				ORDER BY post_date DESC LIMIT 60",
				$post_type
			)
		);

		if ( empty( $post_ids ) ) {
			return array();
		}

		$ids  = array_map( 'intval', $post_ids );
		$list = implode( ',', $ids );

		// کلیدهایی که روی چند نوشته تکرار شده‌اند فیلد واقعی‌اند؛ متای یک‌بارمصرف
		// فیلد نیست. روی سایت‌های کوچک که نوشته کم دارند، تکرار یک‌بار هم کافی است
		// تا فیلدهای قالب/افزونه از دست نروند.
		$min_used = count( $ids ) >= 5 ? 2 : 1;

		$rows = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT meta_key, COUNT(DISTINCT post_id) AS used
				FROM {$wpdb->postmeta}
				WHERE post_id IN ({$list})
				GROUP BY meta_key
				HAVING used >= %d
				ORDER BY used DESC
				LIMIT 80", // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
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

			$out[] = array(
				'key'      => $key,
				'label'    => self::human_label( $key ),
				'type'     => self::detect_from_value( $key, $sample ),
				'options'  => array(),
				'group'    => 'فیلدهای سایت',
				'priority' => 50,
				'source'   => 'discovered',
				'used'     => (int) $row['used'],
			);
		}

		// فیلدهای فرم سازها (مثلاً Contact Form) و ساختمان تکراری‌های برچسب‌دار.
		return $out;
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
		foreach ( array( '_yoast_wpseo', '_rank_math', '_aioseo', '_jetpack', '_elementor', '_wp_', '_edit_', '_thumbnail_', '_menu_item_' ) as $internal ) {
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
			'genre'      => 'ژانر',
			'genres'     => 'ژانرها',
			'rating'     => 'امتیاز',
			'year'       => 'سال',
			'release_year' => 'سال انتشار',
			'duration'   => 'مدت زمان',
			'runtime'    => 'مدت زمان',
			'quality'    => 'کیفیت',
			'director'   => 'کارگردان',
			'cast'       => 'بازیگران',
			'actors'     => 'بازیگران',
			'country'    => 'کشور',
			'language'   => 'زبان',
			'subtitle'   => 'زیرنویس',
			'imdb'       => 'شناسه IMDb',
			'imdb_id'    => 'شناسه IMDb',
			'trailer'    => 'تریلر',
			'watch_url'  => 'لینک تماشا',
			'video_url'  => 'لینک ویدیو',
			'download'   => 'لینک دانلود',
			'downloads'  => 'لینک‌های دانلود',
			'episode'    => 'شماره قسمت',
			'season'     => 'فصل',
			'source'     => 'منبع',
			'author_name' => 'نام نویسنده',
			'location'   => 'مکان',
			'breaking'   => 'خبر فوری',
			'lead'       => 'لید خبر',
			'price'      => 'قیمت',
			'brand'      => 'برند',
			'sku'        => 'کد محصول',
			'stock'      => 'موجودی',
			'color'      => 'رنگ',
			'size'       => 'اندازه',
			'weight'     => 'وزن',
			'address'    => 'آدرس',
			'phone'      => 'تلفن',
			'email'      => 'ایمیل',
			'website'    => 'وب‌سایت',
		);

		$lower = strtolower( $key );

		if ( isset( $known[ $lower ] ) ) {
			return $known[ $lower ];
		}

		// pre_/post_ و کاراکترهای جداکننده.
		$clean = preg_replace( '/^(pre|post|meta|field)[_-]/i', '', $key );
		$clean = str_replace( array( '-', '_' ), ' ', (string) $clean );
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
		$key   = strtolower( (string) $key );
		$type  = strtolower( (string) $type );

		if ( in_array( $type, array( 'boolean', 'bool' ), true ) ) {
			return 'toggle';
		}

		if ( in_array( $type, array( 'integer', 'number' ), true ) ) {
			return 'number';
		}

		if ( in_array( $type, array( 'array', 'object' ), true ) ) {
			return 'list';
		}

		if ( preg_match( '/rating|score|_price|amount|count|stock|year|episode|season|weight|size/i', $key ) ) {
			return preg_match( '/rating|score/', $key ) ? 'number' : 'text';
		}

		if ( preg_match( '/url|link|watch|trailer|video|download/', $key ) ) {
			return 'url';
		}

		if ( preg_match( '/date|published|release_date/', $key ) ) {
			return 'date';
		}

		if ( preg_match( '/description|content|summary|excerpt|lead|cast|plot|story|synopsis/', $key ) ) {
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
			if ( preg_match( '/^\d+$/', $sample ) && strlen( $sample ) <= 6 ) {
				// عدد کوچک: احتمالاً سال، امتیاز یا تعداد.
				return preg_match( '/year|سال/i', $key ) ? 'text' : 'number';
			}

			if ( preg_match( '#^https?://#i', $sample ) ) {
				return 'url';
			}

			if ( preg_match( '/^\d{4}-\d{2}-\d{2}/', $sample ) ) {
				return 'date';
			}

			if ( strlen( $sample ) > 180 ) {
				return 'textarea';
			}

			// مقدار سریالی‌شده یعنی فهرست.
			if ( preg_match( '/^a:\d+:\{/', $sample ) ) {
				return 'list';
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
			'text'     => 'text',
			'textarea' => 'textarea',
			'wysiwyg'  => 'textarea',
			'number'   => 'number',
			'range'    => 'number',
			'email'    => 'text',
			'url'      => 'url',
			'date_picker' => 'date',
			'time_picker' => 'text',
			'date_time_picker' => 'date',
			'true_false' => 'toggle',
			'checkbox' => 'list',
			'select'   => 'select',
			'radio'    => 'select',
			'image'    => 'image',
			'file'     => 'url',
			'gallery'  => 'list',
			'repeater' => 'list',
			'color_picker' => 'text',
			'oembed'   => 'url',
			'link'     => 'url',
		);

		return isset( $map[ $type ] ) ? $map[ $type ] : 'text';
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
	 * خواندن مقدار همه فیلدهای این نوع برای یک نوشته.
	 *
	 * @param int    $post_id شناسه.
	 * @param string $post_type نوع.
	 * @return array
	 */
	public static function values( $post_id, $post_type = 'post' ) {
		$out = array();

		foreach ( self::for_type( $post_type ) as $field ) {
			$key = (string) $field['key'];

			if ( 'acf' === $field['source'] && function_exists( 'get_field' ) ) {
				$value = get_field( $key, $post_id );
			} else {
				$value = get_post_meta( $post_id, $key, true );
			}

			if ( is_array( $value ) || is_object( $value ) ) {
				$value = self::flatten( $value );
			}

			$out[ $key ] = (string) $value;
		}

		return $out;
	}

	/**
	 * ذخیره مقدار فیلدها.
	 *
	 * @param int   $post_id شناسه.
	 * @param array $values  مقادیر key => value.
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

			if ( is_array( $value ) ) {
				$value = implode( ', ', array_map( 'sanitize_text_field', $value ) );
			}

			$value = wp_kses_post( (string) $value );

			if ( 'acf' === $allowed[ $key ]['source'] && function_exists( 'update_field' ) ) {
				update_field( $key, $value, $post_id );
			} else {
				update_post_meta( $post_id, $key, $value );
			}

			$saved[] = $key;
		}

		return $saved;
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

			return implode( ', ', array_filter( $parts ) );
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
