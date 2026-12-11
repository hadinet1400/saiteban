<?php
/**
 * مدیریت نوشته‌ها و برگه‌ها.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر محتوا.
 */
class SB_Content {

	/**
	 * لیست نوشته‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		$paging = SB_REST::pagination( $request, 20, 50 );
		$type   = self::safe_type( (string) $request->get_param( 'type' ) );

		$status = (string) $request->get_param( 'status' );
		$statuses = self::statuses_for( $status );

		$args = array(
			'post_type'        => $type,
			'post_status'      => $statuses,
			'posts_per_page'   => $paging['per_page'],
			'offset'           => $paging['offset'],
			'orderby'          => 'date',
			'order'            => 'DESC',
			'suppress_filters' => false,
			'no_found_rows'    => false,
		);

		$search = (string) $request->get_param( 'search' );
		if ( '' !== $search ) {
			$args['s'] = sanitize_text_field( $search );
		}

		$category = (int) $request->get_param( 'category' );
		if ( $category > 0 ) {
			$args['cat'] = $category;
		}

		$query = new WP_Query( $args );

		$items = array();
		foreach ( $query->posts as $post ) {
			$items[] = self::shape( $post, false );
		}

		return rest_ensure_response(
			array(
				'items'    => $items,
				'total'    => (int) $query->found_posts,
				'pages'    => (int) $query->max_num_pages,
				'page'     => $paging['page'],
				'per_page' => $paging['per_page'],
			)
		);
	}

	/**
	 * طبقه‌بندی مجاز برای یک نوع محتوا.
	 *
	 * فقط category و post_tag کافی نیست: خیلی از سایت‌های فیلم «ژانر»،
	 * «کیفیت» یا «سال» را به‌صورت طبقه‌بندی سفارشی می‌سازند و در اپ
	 * دیده نمی‌شدند.
	 *
	 * @param string $taxonomy نام درخواستی.
	 * @param string $type     نوع محتوا.
	 * @return string
	 */
	private static function safe_taxonomy( $taxonomy, $type = '' ) {
		$type     = self::safe_type( $type );
		$allowed  = get_object_taxonomies( $type, 'names' );
		$allowed  = array_values( array_diff( (array) $allowed, array( 'post_format' ) ) );

		if ( '' !== $taxonomy && in_array( $taxonomy, $allowed, true ) ) {
			return $taxonomy;
		}

		return in_array( 'category', $allowed, true ) ? 'category' : (string) ( $allowed[0] ?? 'category' );
	}

	/**
	 * همه طبقه‌بندی‌های یک نوع محتوا با نام نمایشی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function taxonomies( $request ) {
		$type = self::safe_type( (string) $request->get_param( 'type' ) );
		$out  = array();

		foreach ( (array) get_object_taxonomies( $type, 'objects' ) as $slug => $tax ) {
			if ( 'post_format' === $slug ) {
				continue;
			}

			$terms = get_terms(
				array(
					'taxonomy'   => $slug,
					'hide_empty' => false,
					'number'     => 300,
				)
			);

			$items = array();

			if ( ! is_wp_error( $terms ) ) {
				foreach ( $terms as $term ) {
					$items[] = array(
						'id'     => (int) $term->term_id,
						'name'   => $term->name,
						'slug'   => $term->slug,
						'count'  => (int) $term->count,
						'parent' => (int) $term->parent,
					);
				}
			}

			$out[] = array(
				'slug'        => (string) $slug,
				'label'       => (string) $tax->labels->name,
				'singular'    => (string) $tax->labels->singular_name,
				'hierarchical'=> (bool) $tax->hierarchical,
				'terms'       => $items,
			);
		}

		return rest_ensure_response( array( 'type' => $type, 'items' => $out ) );
	}

	/**
	 * نوع محتوای مجاز: نوشته، برگه و انواع عمومی ثبت‌شده (فیلم، خبر، …).
	 *
	 * @param string $type ورودی.
	 * @return string
	 */
	private static function safe_type( $type ) {
		$type = sanitize_key( $type );

		if ( '' === $type ) {
			return 'post';
		}

		$allowed = get_post_types( array( 'public' => true ), 'names' );
		$allowed = array_values( array_diff( (array) $allowed, array( 'attachment', 'revision', 'nav_menu_item' ) ) );

		return in_array( $type, $allowed, true ) ? $type : 'post';
	}

	/**
	 * فیلدهای سفارشی همین سایت برای یک نوع محتوا.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function fields( $request ) {
		$type  = self::safe_type( (string) $request->get_param( 'type' ) );
		$fresh = filter_var( $request->get_param( 'fresh' ), FILTER_VALIDATE_BOOLEAN );

		return rest_ensure_response(
			array(
				'type'   => $type,
				'fields' => SB_Fields::for_type( $type, $fresh ),
			)
		);
	}

	/**
	 * انواع محتوای قابل مدیریت در اپ.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function types( $request ) {
		$types = get_post_types(
			array(
				'public'  => true,
				'show_ui' => true,
			),
			'objects'
		);

		$out = array();

		foreach ( (array) $types as $slug => $type ) {
			if ( in_array( $slug, array( 'attachment', 'revision', 'nav_menu_item', 'product' ), true ) ) {
				continue;
			}

			$count = wp_count_posts( $slug );

			$out[] = array(
				'slug'  => $slug,
				'name'  => (string) $type->labels->name,
				'icon'  => (string) $type->menu_icon,
				'count' => (int) ( isset( $count->publish ) ? $count->publish : 0 ),
				'base'  => $slug === 'post' ? 'post' : ( $slug === 'page' ? 'page' : $slug ),
			);
		}

		return rest_ensure_response( array( 'items' => $out ) );
	}

	/**
	 * وضعیت‌های مجاز.
	 *
	 * @param string $status ورودی.
	 * @return array
	 */
	private static function statuses_for( $status ) {
		$all = array( 'publish', 'draft', 'pending', 'private', 'future' );

		if ( '' === $status || 'any' === $status ) {
			return $all;
		}

		$status = strtolower( $status );

		// زباله‌دان جدا از بقیه است و نباید در «همه» بیاید.
		if ( 'trash' === $status ) {
			return array( 'trash' );
		}

		return in_array( $status, $all, true ) ? array( $status ) : $all;
	}

	/**
	 * یک نوشته.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function show( $request ) {
		$post = get_post( (int) $request->get_param( 'id' ) );

		if ( ! $post ) {
			return SB_Auth::error( 'sb_not_found', 'نوشته یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'edit_post', $post->ID ) && 'publish' !== $post->post_status ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه مشاهده این نوشته را ندارید.', 403 );
		}

		$payload = self::shape( $post, true );
		$payload['fields'] = SB_Fields::values( $post->ID, $post->post_type );
		$payload['field_schema'] = SB_Fields::for_type( $post->post_type );
		$payload['custom_fields'] = self::custom_fields( $post->ID );

		return rest_ensure_response( $payload );
	}

	/**
	 * ساخت نوشته.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function store( $request ) {
		$data = self::payload( $request );
		$type = self::safe_type( (string) $request->get_param( 'type' ) );

		if ( '' === $data['post_title'] && '' === $data['post_content'] ) {
			return SB_Auth::error( 'sb_empty', 'عنوان یا متن نوشته لازم است.', 400 );
		}

		$data['post_type']   = $type;
		$data['post_author'] = get_current_user_id();

		$extras = self::take_extras( $data );
		$post_id = wp_insert_post( $data, true );

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		self::apply_extras( $post_id, $extras, $type );

		self::apply_terms( $post_id, $request );
		SB_Fields::save( $post_id, $request->get_param( 'fields' ), $type );
		self::save_custom_fields( $post_id, $request->get_param( 'custom_fields' ) );
		SB_Fields::flush();

		SB_Activity::log( 'post_created', $type, $post_id, sprintf( 'نوشته «%s» ایجاد شد', get_the_title( $post_id ) ) );

		return rest_ensure_response( self::shape( get_post( $post_id ), true ) );
	}

	/**
	 * ویرایش نوشته.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function update( $request ) {
		$post_id = (int) $request->get_param( 'id' );
		$post    = get_post( $post_id );

		if ( ! $post ) {
			return SB_Auth::error( 'sb_not_found', 'نوشته یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش این نوشته را ندارید.', 403 );
		}

		$data             = self::payload( $request, $post );
		$data['ID']       = $post_id;

		$extras = self::take_extras( $data );
		$result = wp_update_post( $data, true );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		self::apply_extras( $post_id, $extras, $post->post_type );

		self::apply_terms( $post_id, $request );
		SB_Fields::save( $post_id, $request->get_param( 'fields' ), $post->post_type );
		self::save_custom_fields( $post_id, $request->get_param( 'custom_fields' ) );
		SB_Fields::flush();

		SB_Activity::log( 'post_updated', $post->post_type, $post_id, sprintf( 'نوشته «%s» ویرایش شد', get_the_title( $post_id ) ) );

		return rest_ensure_response( self::shape( get_post( $post_id ), true ) );
	}

	/**
	 * انتقال به سطل زباله.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function destroy( $request ) {
		$post_id = (int) $request->get_param( 'id' );
		$post    = get_post( $post_id );

		if ( ! $post ) {
			return SB_Auth::error( 'sb_not_found', 'نوشته یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'delete_post', $post_id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه حذف این نوشته را ندارید.', 403 );
		}

		$force = filter_var( $request->get_param( 'force' ), FILTER_VALIDATE_BOOLEAN );
		$title = get_the_title( $post_id );

		if ( $force ) {
			wp_delete_post( $post_id, true );
			$action = 'post_deleted';
		} else {
			wp_trash_post( $post_id );
			$action = 'post_trashed';
		}

		SB_Activity::log( $action, $post->post_type, $post_id, sprintf( 'نوشته «%s» حذف شد', $title ) );

		return rest_ensure_response( array( 'ok' => true, 'id' => $post_id ) );
	}

	/**
	 * بازگردانی نوشته از زباله‌دان.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function restore( $request ) {
		$post_id = (int) $request->get_param( 'id' );
		$post    = get_post( $post_id );

		if ( ! $post ) {
			return SB_Auth::error( 'sb_not_found', 'نوشته یافت نشد.', 404 );
		}

		if ( 'trash' !== $post->post_status ) {
			return SB_Auth::error( 'sb_not_trashed', 'این نوشته در زباله‌دان نیست.', 400 );
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه بازگردانی این نوشته را ندارید.', 403 );
		}

		$result = wp_untrash_post( $post_id );

		if ( ! $result ) {
			return SB_Auth::error( 'sb_restore_failed', 'بازگردانی ممکن نشد.', 500 );
		}

		SB_Activity::log( 'post_restored', $post->post_type, $post_id, 'نوشته از زباله‌دان بازگردانده شد' );

		return rest_ensure_response( self::shape( get_post( $post_id ), true ) );
	}

	/**
	 * فهرست نسخه‌های قبلی یک نوشته.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function revisions( $request ) {
		$post_id = (int) $request->get_param( 'id' );
		$post    = get_post( $post_id );

		if ( ! $post ) {
			return SB_Auth::error( 'sb_not_found', 'نوشته یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه دیدن نسخه‌ها را ندارید.', 403 );
		}

		$items = array();

		foreach ( (array) wp_get_post_revisions( $post_id, array( 'posts_per_page' => 30 ) ) as $revision ) {
			$author = get_userdata( (int) $revision->post_author );

			$items[] = array(
				'id'     => (int) $revision->ID,
				'title'  => (string) $revision->post_title,
				'date'   => $revision->post_modified_gmt,
				'author' => $author ? $author->display_name : '',
			);
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * بازگردانی یک نسخه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function restore_revision( $request ) {
		$post_id = (int) $request->get_param( 'id' );
		$rev_id  = (int) $request->get_param( 'revision' );

		$post = get_post( $post_id );
		$rev  = get_post( $rev_id );

		if ( ! $post || ! $rev || 'revision' !== $rev->post_type || (int) $rev->post_parent !== $post_id ) {
			return SB_Auth::error( 'sb_not_found', 'این نسخه پیدا نشد.', 404 );
		}

		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه بازگردانی نسخه را ندارید.', 403 );
		}

		$result = wp_restore_post_revision( $rev_id );

		if ( ! $result ) {
			return SB_Auth::error( 'sb_restore_failed', 'بازگردانی نسخه ممکن نشد.', 500 );
		}

		SB_Activity::log( 'revision_restored', $post->post_type, $post_id, 'نسخه قبلی نوشته بازگردانده شد' );

		return rest_ensure_response( self::shape( get_post( $post_id ), true ) );
	}

	/**
	 * دسته‌ها و برچسب‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function terms( $request ) {
		$taxonomy = sanitize_key( (string) $request->get_param( 'taxonomy' ) );
		$taxonomy = self::safe_taxonomy( $taxonomy, (string) $request->get_param( 'type' ) );

		$terms = get_terms(
			array(
				'taxonomy'   => $taxonomy,
				'hide_empty' => false,
				'number'     => 200,
			)
		);

		$items = array();
		if ( ! is_wp_error( $terms ) ) {
			foreach ( $terms as $term ) {
				$items[] = array(
					'id'     => (int) $term->term_id,
					'name'   => $term->name,
					'slug'   => $term->slug,
					'count'  => (int) $term->count,
					'parent' => (int) $term->parent,
				);
			}
		}

		return rest_ensure_response( array( 'items' => $items ) );
	}

	/**
	 * گزینه‌های برگه: برگه‌های والد و قالب‌های قالب فعال.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function page_options( $request ) {
		$exclude = (int) $request->get_param( 'exclude' );

		$pages = get_posts(
			array(
				'post_type'        => 'page',
				'post_status'      => array( 'publish', 'draft', 'pending', 'private' ),
				'numberposts'      => 200,
				'orderby'          => 'title',
				'order'            => 'ASC',
				'exclude'          => $exclude > 0 ? array( $exclude ) : array(),
				'suppress_filters' => false,
			)
		);

		$items = array();

		foreach ( (array) $pages as $page ) {
			$items[] = array(
				'id'     => (int) $page->ID,
				'title'  => get_the_title( $page ) ? get_the_title( $page ) : '(بدون عنوان)',
				'parent' => (int) $page->post_parent,
			);
		}

		$templates = array();

		foreach ( (array) wp_get_theme()->get_page_templates( null, 'page' ) as $file => $name ) {
			$templates[] = array(
				'value' => (string) $file,
				'label' => (string) $name,
			);
		}

		return rest_ensure_response(
			array(
				'pages'     => $items,
				'templates' => $templates,
			)
		);
	}

	/**
	 * ساخت ترم تازه در یک طبقه‌بندی (مثلاً «ژانر» جدید).
	 *
	 * چرا؟
	 * در ویرایشگر همه طبقه‌بندی‌ها به‌صورت چیپ نمایش داده می‌شوند؛ اگر کاربر
	 * ژانر تازه‌ای بخواهد، نباید برای ساختنش سراغ پیشخوان برود.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function create_term( $request ) {
		$type     = self::safe_type( (string) $request->get_param( 'type' ) );
		$taxonomy = sanitize_key( (string) $request->get_param( 'taxonomy' ) );
		$allowed  = get_object_taxonomies( $type, 'names' );

		if ( ! in_array( $taxonomy, (array) $allowed, true ) || 'post_format' === $taxonomy ) {
			return SB_Auth::error( 'sb_bad_taxonomy', 'این طبقه‌بندی برای این نوع محتوا تعریف نشده است.', 400 );
		}

		$name = sanitize_text_field( (string) $request->get_param( 'name' ) );

		if ( '' === $name ) {
			return SB_Auth::error( 'sb_no_name', 'نام ترم را بنویسید.', 400 );
		}

		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object && ! current_user_can( $taxonomy_object->cap->manage_terms ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ساخت ترم در این طبقه‌بندی را ندارید.', 403 );
		}

		$args = array();

		$parent = (int) $request->get_param( 'parent' );

		if ( $parent > 0 ) {
			$args['parent'] = $parent;
		}

		$result = wp_insert_term( $name, $taxonomy, $args );

		if ( is_wp_error( $result ) ) {
			// اگر ترم از قبل هست، همان را برگردان تا کاربر گیر نکند.
			if ( 'term_exists' === $result->get_error_code() ) {
				$existing = (int) $result->get_error_data();

				if ( $existing > 0 ) {
					$term = get_term( $existing, $taxonomy );

					if ( $term && ! is_wp_error( $term ) ) {
						return rest_ensure_response(
							array(
								'id'      => (int) $term->term_id,
								'name'    => $term->name,
								'slug'    => $term->slug,
								'existed' => true,
							)
						);
					}
				}
			}

			return $result;
		}

		$term = get_term( (int) $result['term_id'], $taxonomy );

		SB_Activity::log( 'term_created', 'term', (int) $result['term_id'], 'ترم تازه ساخته شد: ' . $name );

		return rest_ensure_response(
			array(
				'id'      => (int) $result['term_id'],
				'name'    => $term && ! is_wp_error( $term ) ? $term->name : $name,
				'slug'    => $term && ! is_wp_error( $term ) ? $term->slug : '',
				'existed' => false,
			)
		);
	}

	/**
	 * حذف یک ترم از طبقه‌بندی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function delete_term( $request ) {
		$type     = self::safe_type( (string) $request->get_param( 'type' ) );
		$taxonomy = sanitize_key( (string) $request->get_param( 'taxonomy' ) );
		$allowed  = get_object_taxonomies( $type, 'names' );

		if ( ! in_array( $taxonomy, (array) $allowed, true ) || 'post_format' === $taxonomy ) {
			return SB_Auth::error( 'sb_bad_taxonomy', 'این طبقه‌بندی برای این نوع محتوا تعریف نشده است.', 400 );
		}

		$term_id = (int) $request->get_param( 'term' );

		if ( $term_id <= 0 ) {
			return SB_Auth::error( 'sb_bad_term', 'شناسه ترم معتبر نیست.', 400 );
		}

		$taxonomy_object = get_taxonomy( $taxonomy );

		if ( $taxonomy_object && ! current_user_can( $taxonomy_object->cap->delete_terms ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه حذف ترم را ندارید.', 403 );
		}

		$term = get_term( $term_id, $taxonomy );

		if ( ! $term || is_wp_error( $term ) ) {
			return SB_Auth::error( 'sb_not_found', 'ترم پیدا نشد.', 404 );
		}

		$result = wp_delete_term( $term_id, $taxonomy );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		SB_Activity::log( 'term_deleted', 'term', $term_id, 'ترم حذف شد: ' . $term->name );

		return rest_ensure_response( array( 'ok' => true, 'id' => $term_id ) );
	}

	/**
	 * فیلدهای دلخواه یک نوشته (متاهای دستی).
	 *
	 * فیلدهایی که در طرح فیلدهای سایت آمده‌اند جدا نمایش داده می‌شوند؛
	 * این‌جا فقط کلیدهایی می‌آیند که کاربر خودش ساخته است.
	 *
	 * @param int $post_id شناسه.
	 * @return array
	 */
	private static function custom_fields( $post_id ) {
		$meta = get_post_meta( $post_id );
		$out  = array();

		if ( ! is_array( $meta ) ) {
			return $out;
		}

		foreach ( $meta as $key => $values ) {
			$key = (string) $key;

			if ( ! self::is_user_meta_key( $key ) ) {
				continue;
			}

			$value = is_array( $values ) && isset( $values[0] ) ? $values[0] : '';

			if ( ! is_scalar( $value ) ) {
				continue;
			}

			$out[] = array(
				'key'   => $key,
				'value' => (string) $value,
			);
		}

		return $out;
	}

	/**
	 * آیا این کلید می‌تواند فیلد دلخواه کاربر باشد.
	 *
	 * کلیدهای زیرخط‌دار متعلق به وردپرس و افزونه‌هاست و از اپ تغییر
	 * نمی‌کند تا چیزی در سایت خراب نشود.
	 *
	 * @param string $key کلید.
	 * @return bool
	 */
	private static function is_user_meta_key( $key ) {
		$key = (string) $key;

		if ( '' === $key || 0 === strpos( $key, '_' ) ) {
			return false;
		}

		if ( strlen( $key ) > 64 ) {
			return false;
		}

		return (bool) preg_match( '/^[A-Za-z0-9][A-Za-z0-9_-]*$/', $key );
	}

	/**
	 * ذخیره فیلدهای دلخواه نوشته.
	 *
	 * مقدار خالی یعنی حذف فیلد؛ همان رفتاری که وردپرس در کادر
	 * «فیلدهای سفارشی» دارد.
	 *
	 * @param int   $post_id شناسه.
	 * @param mixed $fields  فهرست {key,value}.
	 * @return array کلیدهای تغییرکرده.
	 */
	private static function save_custom_fields( $post_id, $fields ) {
		if ( ! is_array( $fields ) ) {
			return array();
		}

		$changed = array();

		foreach ( $fields as $field ) {
			if ( ! is_array( $field ) ) {
				continue;
			}

			$key = isset( $field['key'] ) ? (string) $field['key'] : '';

			if ( ! self::is_user_meta_key( $key ) ) {
				continue;
			}

			$value = isset( $field['value'] ) && is_scalar( $field['value'] ) ? (string) $field['value'] : '';

			if ( '' === trim( $value ) ) {
				delete_post_meta( $post_id, $key );
				$changed[] = $key;
				continue;
			}

			update_post_meta( $post_id, $key, wp_kses_post( $value ) );
			$changed[] = $key;
		}

		if ( $changed ) {
			SB_Fields::flush();
		}

		return $changed;
	}

	/**
	 * جدا کردن گزینه‌های ویژه از داده نوشته.
	 *
	 * این کلیدها فیلد ستون جدول نوشته نیستند و اگر مستقیم به
	 * wp_insert_post بروند نادیده گرفته می‌شوند؛ جدا نگه می‌داریم تا
	 * بعد از ذخیره اعمال شوند.
	 *
	 * @param array $data داده نوشته (با مرجع).
	 * @return array گزینه‌های ویژه.
	 */
	private static function take_extras( array &$data ) {
		$extras = array();

		foreach ( array( '__sticky', '__template' ) as $key ) {
			if ( array_key_exists( $key, $data ) ) {
				$extras[ $key ] = $data[ $key ];
				unset( $data[ $key ] );
			}
		}

		return $extras;
	}

	/**
	 * اعمال گزینه‌های ویژه پس از ذخیره.
	 *
	 * @param int    $post_id شناسه.
	 * @param array  $extras  گزینه‌ها.
	 * @param string $type    نوع محتوا.
	 */
	private static function apply_extras( $post_id, $extras, $type ) {
		if ( isset( $extras['__sticky'] ) ) {
			if ( 'post' === $type ) {
				if ( $extras['__sticky'] ) {
					stick_post( $post_id );
				} else {
					unstick_post( $post_id );
				}
			}
		}

		if ( array_key_exists( '__template', $extras ) && 'page' === $type ) {
			$template = (string) $extras['__template'];
			$valid    = array_keys( (array) wp_get_theme()->get_page_templates( null, 'page' ) );

			if ( '' === $template ) {
				delete_post_meta( $post_id, '_wp_page_template' );
			} elseif ( in_array( $template, $valid, true ) || 'default' === $template ) {
				update_post_meta( $post_id, '_wp_page_template', $template );
			}
		}
	}

	/**
	 * ساخت آرایه ورودی برای wp_insert_post.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @param WP_Post|null    $post    نوشته فعلی.
	 * @return array
	 */
	private static function payload( $request, $post = null ) {
		$data = array();

		// چسبان (فقط برای نوشته‌ها).
		if ( $request->has_param( 'sticky' ) ) {
			$data['__sticky'] = filter_var( $request->get_param( 'sticky' ), FILTER_VALIDATE_BOOLEAN );
		}

		// برگه مادر.
		if ( $request->has_param( 'parent' ) ) {
			$data['post_parent'] = max( 0, (int) $request->get_param( 'parent' ) );
		}

		// قالب برگه.
		if ( $request->has_param( 'template' ) ) {
			$data['__template'] = sanitize_text_field( (string) $request->get_param( 'template' ) );
		}

		// ترتیب (برای برگه‌های منو).
		if ( $request->has_param( 'menu_order' ) ) {
			$data['menu_order'] = (int) $request->get_param( 'menu_order' );
		}

		if ( $request->has_param( 'title' ) || null === $post ) {
			$data['post_title'] = sanitize_text_field( (string) $request->get_param( 'title' ) );
		}

		if ( $request->has_param( 'content' ) || null === $post ) {
			$data['post_content'] = wp_kses_post( (string) $request->get_param( 'content' ) );
		}

		if ( $request->has_param( 'excerpt' ) ) {
			$data['post_excerpt'] = wp_kses_post( (string) $request->get_param( 'excerpt' ) );
		}

		if ( $request->has_param( 'status' ) ) {
			$status = (string) $request->get_param( 'status' );
			$allow  = array( 'publish', 'draft', 'pending', 'private', 'future' );
			$data['post_status'] = in_array( $status, $allow, true ) ? $status : 'draft';
		}

		if ( $request->has_param( 'slug' ) ) {
			$data['post_name'] = sanitize_title( (string) $request->get_param( 'slug' ) );
		}

		if ( $request->has_param( 'featured_media' ) ) {
			$data['meta_input'] = array( '_thumbnail_id' => (int) $request->get_param( 'featured_media' ) );
		}

		$extra = self::extra_meta( $request );

		if ( $extra ) {
			$data['meta_input'] = array_merge( isset( $data['meta_input'] ) ? $data['meta_input'] : array(), $extra );
		}

		if ( $request->has_param( 'date' ) ) {
			$raw = (string) $request->get_param( 'date' );
			$ts  = strtotime( $raw );
			if ( $ts ) {
				$data['post_date']     = wp_date( 'Y-m-d H:i:s', $ts );
				$data['post_date_gmt'] = get_gmt_from_date( $data['post_date'] );
				if ( $ts > time() && ( ! isset( $data['post_status'] ) || 'publish' === $data['post_status'] ) ) {
					$data['post_status'] = 'future';
				}
			}
		}

		return $data;
	}

	/**
	 * فهرست متاهای قابل ذخیره.
	 *
	 * @return array
	 */
	private static function meta_keys() {
		return array(
			'sb_year'     => 1,
			'sb_rating'   => 1,
			'sb_genre'    => 1,
			'sb_source'   => 1,
			'sb_subtitle' => 1,
			'sb_duration' => 1,
			'sb_quality'  => 1,
			'sb_lead'     => 1,
			'sb_location' => 1,
			'sb_breaking' => 1,
			'sb_brand'    => 1,
		);
	}

	/**
	 * فیلدهای تخصصی نوشته (سال، امتیاز، ژانر، منبع، زیرنویس).
	 *
	 * فقط کلیدهایی ذخیره می‌شوند که در درخواست آمده‌اند؛ مقدار خالی
	 * کلید را حذف می‌کند تا متای بی‌مصرف ساخته نشود.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return array
	 */
	private static function extra_meta( $request ) {
		$allowed = array(
			'sb_year'     => 'sanitize_text_field',
			'sb_rating'   => 'sanitize_text_field',
			'sb_genre'    => 'sanitize_text_field',
			'sb_source'   => 'esc_url_raw',
			'sb_subtitle' => 'sanitize_text_field',
			'sb_duration' => 'sanitize_text_field',
			'sb_quality'  => 'sanitize_text_field',
			'sb_lead'     => 'sanitize_textarea_field',
			'sb_location' => 'sanitize_text_field',
			'sb_breaking' => 'sanitize_text_field',
			'sb_brand'    => 'sanitize_text_field',
		);

		$source = $request->get_param( 'meta' );

		if ( ! is_array( $source ) ) {
			$source = array();

			foreach ( array_keys( $allowed ) as $key ) {
				if ( $request->has_param( $key ) ) {
					$source[ $key ] = $request->get_param( $key );
				}
			}
		}

		$out = array();

		foreach ( $allowed as $key => $sanitizer ) {
			if ( ! array_key_exists( $key, $source ) ) {
				continue;
			}

			$value = call_user_func( $sanitizer, (string) $source[ $key ] );

			if ( '' === $value ) {
				$out[ $key ] = '';
				continue;
			}

			$out[ $key ] = $value;
		}

		return $out;
	}

	/**
	 * اعمال دسته/برچسب/تصویر شاخص.
	 *
	 * @param int             $post_id شناسه.
	 * @param WP_REST_Request $request درخواست.
	 */
	private static function apply_terms( $post_id, $request ) {
		if ( $request->has_param( 'categories' ) ) {
			$cats = array_map( 'intval', (array) $request->get_param( 'categories' ) );
			wp_set_post_terms( $post_id, $cats, 'category', false );
		}

		if ( $request->has_param( 'tags' ) ) {
			$tags = array_map( 'sanitize_text_field', (array) $request->get_param( 'tags' ) );
			wp_set_post_terms( $post_id, $tags, 'post_tag', false );
		}

		// طبقه‌بندی‌های سفارشی سایت (ژانر، کیفیت، سال و…) با شناسه ترم.
		$extra = $request->get_param( 'taxonomies' );

		if ( is_array( $extra ) ) {
			$allowed = get_object_taxonomies( get_post_type( $post_id ), 'names' );

			foreach ( $extra as $taxonomy => $term_ids ) {
				$taxonomy = sanitize_key( (string) $taxonomy );

				// دسته و برچسب هم از همین مسیر پذیرفته می‌شوند؛ خود فرم پس از
				// این بخش اجرا می‌شود، پس مقدار نهایی همان انتخاب کاربر است.
				if ( ! in_array( $taxonomy, (array) $allowed, true ) || 'post_format' === $taxonomy ) {
					continue;
				}

				$ids = array_values( array_filter( array_map( 'intval', (array) $term_ids ) ) );

				wp_set_post_terms( $post_id, $ids, $taxonomy, false );
			}
		}

		if ( $request->has_param( 'featured_media' ) ) {
			$media = (int) $request->get_param( 'featured_media' );
			if ( $media > 0 ) {
				set_post_thumbnail( $post_id, $media );
			} else {
				delete_post_thumbnail( $post_id );
			}
		}
	}

	/**
	 * شکل خروجی.
	 *
	 * @param WP_Post $post  نوشته.
	 * @param bool    $full  کامل یا خلاصه.
	 * @return array
	 */
	private static function shape( $post, $full ) {
		$thumb_id  = (int) get_post_thumbnail_id( $post->ID );
		$thumb_url = $thumb_id ? wp_get_attachment_image_url( $thumb_id, 'medium' ) : '';
		$thumb_big = $thumb_id ? wp_get_attachment_image_url( $thumb_id, 'large' ) : '';

		$author = get_userdata( (int) $post->post_author );
		$cats   = wp_get_post_terms( $post->ID, 'category', array( 'fields' => 'all' ) );
		$tags   = wp_get_post_terms( $post->ID, 'post_tag', array( 'fields' => 'names' ) );

		$categories = array();
		if ( ! is_wp_error( $cats ) ) {
			foreach ( $cats as $cat ) {
				$categories[] = array( 'id' => (int) $cat->term_id, 'name' => $cat->name );
			}
		}

		$item = array(
			'id'            => (int) $post->ID,
			'title'         => get_the_title( $post ) ? get_the_title( $post ) : '(بدون عنوان)',
			'status'        => $post->post_status,
			'type'          => $post->post_type,
			'slug'          => $post->post_name,
			'link'          => get_permalink( $post ),
			'date'          => $post->post_date_gmt,
			'modified'      => $post->post_modified_gmt,
			'author'        => $author ? $author->display_name : '',
			'author_id'     => (int) $post->post_author,
			'featured_id'   => $thumb_id,
			'featured'      => $thumb_url,
			'featured_large' => $thumb_big,
			'categories'    => $categories,
			'tags'          => is_wp_error( $tags ) ? array() : $tags,
			'comment_count' => (int) $post->comment_count,
			'excerpt'       => wp_strip_all_tags( get_the_excerpt( $post ) ),
			'word_count'    => str_word_count( wp_strip_all_tags( $post->post_content ) ),
			'reading_time'  => max( 1, (int) ceil( str_word_count( wp_strip_all_tags( $post->post_content ) ) / 200 ) ),
			'rating'        => (string) get_post_meta( $post->ID, 'sb_rating', true ),
			'sticky'        => is_sticky( $post->ID ),
			'parent'        => (int) $post->post_parent,
			'menu_order'    => (int) $post->menu_order,
			'can_edit'      => current_user_can( 'edit_post', $post->ID ),
		);

		if ( $full ) {
			$item['content']     = $post->post_content;
			$item['template']    = (string) get_post_meta( $post->ID, '_wp_page_template', true );
			$item['revisions']   = (int) count( wp_get_post_revisions( $post->ID, array( 'posts_per_page' => 1 ) ) );
			$item['excerpt_raw'] = $post->post_excerpt;
			$item['password']    = ! empty( $post->post_password );
			$item['meta']        = array();
			$item['taxonomies']  = array();

			foreach ( (array) get_object_taxonomies( $post->post_type, 'names' ) as $tax_slug ) {
				if ( in_array( $tax_slug, array( 'post_format' ), true ) ) {
					continue;
				}

				$post_terms = wp_get_post_terms( $post->ID, $tax_slug, array( 'fields' => 'ids' ) );

				if ( ! is_wp_error( $post_terms ) && $post_terms ) {
					$item['taxonomies'][ $tax_slug ] = array_map( 'intval', $post_terms );
				}
			}

			foreach ( array_keys( self::meta_keys() ) as $key ) {
				$value = get_post_meta( $post->ID, $key, true );

				if ( '' !== $value && null !== $value ) {
					$item['meta'][ $key ] = (string) $value;
				}
			}
		}

		return $item;
	}
}
