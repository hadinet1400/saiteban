<?php
/**
 * منوها و ویجت‌های سایت.
 *
 * چرا؟
 * کاربری که سایت را از گوشی مدیریت می‌کند، گاهی فقط می‌خواهد یک آیتم به منوی
 * اصلی اضافه کند یا ببیند چه ویجتی در کدام ناحیه است. برای همین دو کار انجام
 * می‌شود: خواندن کامل ساختار منوها/نواحی ویجت، و چند عمل محدود و امن
 * (ساخت آیتم لینک، تغییر ترتیب، حذف آیتم).
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * منوها و ویجت‌ها.
 */
class SB_Menus {

	/**
	 * فهرست منوها و آیتم‌هایشان.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function menus( $request ) {
		$menus = wp_get_nav_menus();
		$out   = array();

		foreach ( (array) $menus as $menu ) {
			$items = wp_get_nav_menu_items( $menu->term_id );

			$out[] = array(
				'id'     => (int) $menu->term_id,
				'name'   => $menu->name,
				'slug'   => $menu->slug,
				'count'  => (int) $menu->count,
				'items'  => self::shape_items( (array) $items ),
			);
		}

		// نواحی منو در قالب.
		$locations     = array();
		$locations_map = (array) get_nav_menu_locations();

		foreach ( (array) get_registered_nav_menus() as $slug => $label ) {
			$locations[] = array(
				'slug'    => (string) $slug,
				'label'   => (string) $label,
				'menu_id' => isset( $locations_map[ $slug ] ) ? (int) $locations_map[ $slug ] : 0,
			);
		}

		return rest_ensure_response(
			array(
				'items'     => $out,
				'locations' => $locations,
				'can_edit'  => current_user_can( 'edit_theme_options' ),
			)
		);
	}

	/**
	 * ساختار درختی آیتم‌ها.
	 *
	 * @param array $items آیتم‌ها.
	 * @return array
	 */
	private static function shape_items( $items ) {
		$by_id  = array();
		$tree   = array();

		foreach ( $items as $item ) {
			$by_id[ (int) $item->ID ] = array(
				'id'     => (int) $item->ID,
				'title'  => (string) $item->title,
				'url'    => (string) $item->url,
				'type'   => (string) $item->type,
				'object' => (string) $item->object,
				'parent' => (int) $item->menu_item_parent,
				'order'  => (int) $item->menu_order,
				'target' => (string) $item->target,
				'children' => array(),
			);
		}

		foreach ( $by_id as $id => $node ) {
			$parent = (int) $node['parent'];

			if ( $parent > 0 && isset( $by_id[ $parent ] ) ) {
				$by_id[ $parent ]['children'][] = $node;
			} else {
				$tree[] = $node;
			}
		}

		return $tree;
	}

	/**
	 * افزودن آیتم لینک به منو.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function add_item( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش منوها را ندارید.', 403 );
		}

		$menu_id = (int) $request->get_param( 'menu_id' );
		$menu    = wp_get_nav_menu_object( $menu_id );

		if ( ! $menu ) {
			return SB_Auth::error( 'sb_not_found', 'منو پیدا نشد.', 404 );
		}

		$title = sanitize_text_field( (string) $request->get_param( 'title' ) );
		$url   = esc_url_raw( (string) $request->get_param( 'url' ) );

		if ( '' === $title || '' === $url ) {
			return SB_Auth::error( 'sb_bad_item', 'عنوان و نشانی را بنویسید.', 400 );
		}

		$parent = (int) $request->get_param( 'parent' );
		$item_id = wp_update_nav_menu_item(
			$menu_id,
			0,
			array(
				// بدون نوع صریح «custom»، وردپرس آیتم را لینک دلخواه نمی‌شناسد
				// و نشانی‌اش روی سایت درست ساخته نمی‌شود.
				'menu-item-type'      => 'custom',
				'menu-item-title'     => $title,
				'menu-item-url'       => $url,
				'menu-item-status'    => 'publish',
				'menu-item-parent-id' => $parent,
			)
		);

		if ( is_wp_error( $item_id ) ) {
			return $item_id;
		}

		SB_Activity::log( 'menu_item_added', 'menu', $menu_id, 'آیتم منو اضافه شد: ' . $title );

		return rest_ensure_response( array( 'ok' => true, 'id' => (int) $item_id ) );
	}

	/**
	 * حذف آیتم منو.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function delete_item( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش منوها را ندارید.', 403 );
		}

		$id   = (int) $request->get_param( 'item' );
		$post = get_post( $id );

		if ( ! $post || 'nav_menu_item' !== $post->post_type ) {
			return SB_Auth::error( 'sb_not_found', 'آیتم منو پیدا نشد.', 404 );
		}

		wp_delete_post( $id, true );

		SB_Activity::log( 'menu_item_deleted', 'menu', $id, 'آیتم منو حذف شد' );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * ساخت منوی تازه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function create_menu( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ساخت منو را ندارید.', 403 );
		}

		$name = sanitize_text_field( (string) $request->get_param( 'name' ) );

		if ( '' === $name ) {
			return SB_Auth::error( 'sb_no_name', 'نام منو را بنویسید.', 400 );
		}

		$menu_id = wp_create_nav_menu( $name );

		if ( is_wp_error( $menu_id ) ) {
			return $menu_id;
		}

		SB_Activity::log( 'menu_created', 'menu', (int) $menu_id, 'منوی تازه ساخته شد: ' . $name );

		return rest_ensure_response( array( 'ok' => true, 'id' => (int) $menu_id, 'name' => $name ) );
	}

	/**
	 * تغییر نام منو.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function rename_menu( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش منو را ندارید.', 403 );
		}

		$menu_id = (int) $request->get_param( 'menu_id' );
		$name    = sanitize_text_field( (string) $request->get_param( 'name' ) );

		if ( $menu_id <= 0 || '' === $name || ! wp_get_nav_menu_object( $menu_id ) ) {
			return SB_Auth::error( 'sb_bad_menu', 'منو یا نام معتبر نیست.', 400 );
		}

		$result = wp_update_nav_menu_object( $menu_id, array( 'menu-name' => $name ) );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'ok' => true, 'name' => $name ) );
	}

	/**
	 * حذف منو.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function delete_menu( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه حذف منو را ندارید.', 403 );
		}

		$menu_id = (int) $request->get_param( 'menu_id' );

		if ( $menu_id <= 0 || ! wp_get_nav_menu_object( $menu_id ) ) {
			return SB_Auth::error( 'sb_not_found', 'منو پیدا نشد.', 404 );
		}

		$result = wp_delete_nav_menu( $menu_id );

		if ( is_wp_error( $result ) || ! $result ) {
			return SB_Auth::error( 'sb_delete_failed', 'حذف منو ممکن نشد.', 500 );
		}

		SB_Activity::log( 'menu_deleted', 'menu', $menu_id, 'منو حذف شد' );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * اتصال منو به جایگاه قالب.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function assign_location( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر جایگاه منو را ندارید.', 403 );
		}

		$location = sanitize_key( (string) $request->get_param( 'location' ) );
		$menu_id  = (int) $request->get_param( 'menu_id' );

		$registered = array_keys( (array) get_registered_nav_menus() );

		if ( ! in_array( $location, $registered, true ) ) {
			return SB_Auth::error( 'sb_bad_location', 'این جایگاه در قالب وجود ندارد.', 400 );
		}

		$locations = (array) get_nav_menu_locations();

		if ( $menu_id > 0 ) {
			if ( ! wp_get_nav_menu_object( $menu_id ) ) {
				return SB_Auth::error( 'sb_not_found', 'منو پیدا نشد.', 404 );
			}

			$locations[ $location ] = $menu_id;
		} else {
			unset( $locations[ $location ] );
		}

		set_theme_mod( 'nav_menu_locations', $locations );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * ویرایش یک آیتم منو.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function update_item( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش منو را ندارید.', 403 );
		}

		$id   = (int) $request->get_param( 'item' );
		$post = get_post( $id );

		if ( ! $post || 'nav_menu_item' !== $post->post_type ) {
			return SB_Auth::error( 'sb_not_found', 'آیتم منو پیدا نشد.', 404 );
		}

		$menu_id = (int) get_post_meta( $id, '_menu_item_menu_id', true );
		$menu_id = $menu_id > 0 ? $menu_id : (int) $post->post_parent;

		$type = (string) get_post_meta( $id, '_menu_item_type', true );
		$args = array(
			'menu-item-title'  => sanitize_text_field( (string) $request->get_param( 'title' ) ),
			'menu-item-status' => 'publish',
		);

		// نشانی فقط برای آیتم‌های لینک دلخواه قابل تغییر است؛ آیتم برگه یا
		// دسته نشانی خودش را از خود وردپرس می‌گیرد.
		if ( '' === $type || 'custom' === $type ) {
			$args['menu-item-type'] = 'custom';
			$args['menu-item-url']  = esc_url_raw( (string) $request->get_param( 'url' ) );
		}

		if ( $request->has_param( 'parent' ) ) {
			$args['menu-item-parent-id'] = (int) $request->get_param( 'parent' );
		}

		$result = wp_update_nav_menu_item( $menu_id, $id, $args );

		if ( is_wp_error( $result ) ) {
			return $result;
		}

		return rest_ensure_response( array( 'ok' => true, 'id' => $id ) );
	}

	/**
	 * جابه‌جایی آیتم منو (بالا/پایین).
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function move_item( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه ویرایش منو را ندارید.', 403 );
		}

		$id      = (int) $request->get_param( 'item' );
		$dir     = 'down' === (string) $request->get_param( 'direction' ) ? 1 : -1;
		$post    = get_post( $id );

		if ( ! $post || 'nav_menu_item' !== $post->post_type ) {
			return SB_Auth::error( 'sb_not_found', 'آیتم منو پیدا نشد.', 404 );
		}

		$menu_id = (int) get_post_meta( $id, '_menu_item_menu_id', true );
		$items   = wp_get_nav_menu_items( $menu_id );

		if ( ! is_array( $items ) ) {
			return SB_Auth::error( 'sb_no_items', 'آیتم‌های منو خوانده نشد.', 400 );
		}

		$order = array();

		foreach ( $items as $item ) {
			$order[] = (int) $item->ID;
		}

		$index = array_search( $id, $order, true );

		if ( false === $index ) {
			return SB_Auth::error( 'sb_not_found', 'آیتم در این منو نیست.', 404 );
		}

		$target = $index + $dir;

		if ( $target < 0 || $target >= count( $order ) ) {
			return rest_ensure_response( array( 'ok' => true, 'moved' => false ) );
		}

		// جابه‌جایی در فهرست و بازنویسی ترتیب.
		$swap = $order[ $target ];
		$order[ $target ] = $id;
		$order[ $index ]  = $swap;

		foreach ( $order as $position => $item_id ) {
			wp_update_post(
				array(
					'ID'         => $item_id,
					'menu_order' => $position,
				)
			);
		}

		return rest_ensure_response( array( 'ok' => true, 'moved' => true ) );
	}

	/**
	 * افزودن ویجت تازه به یک ناحیه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function add_widget( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر ویجت‌ها را ندارید.', 403 );
		}

		$type    = sanitize_key( (string) $request->get_param( 'type' ) );
		$sidebar = sanitize_key( (string) $request->get_param( 'sidebar' ) );
		$title   = sanitize_text_field( (string) $request->get_param( 'title' ) );

		$options = self::widget_types();

		if ( ! isset( $options[ $type ] ) ) {
			return SB_Auth::error( 'sb_bad_widget', 'این نوع ویجت پشتیبانی نمی‌شود.', 400 );
		}

		$sidebars = wp_get_sidebars_widgets();

		if ( '' === $sidebar || ! isset( $sidebars[ $sidebar ] ) ) {
			return SB_Auth::error( 'sb_bad_sidebar', 'این ناحیه ویجت وجود ندارد.', 400 );
		}

		$option = get_option( 'widget_' . $type, array() );
		$option = is_array( $option ) ? $option : array();

		$next = 1;

		foreach ( array_keys( $option ) as $key ) {
			if ( is_numeric( $key ) ) {
				$next = max( $next, (int) $key + 1 );
			}
		}

		$option[ $next ] = array( 'title' => $title );
		$option['_multiwidget'] = 1;

		update_option( 'widget_' . $type, $option );

		$widget_id = $type . '-' . $next;

		$sidebars[ $sidebar ][] = $widget_id;
		wp_set_sidebars_widgets( $sidebars );

		SB_Activity::log( 'widget_added', 'widget', 0, 'ویجت اضافه شد: ' . $type );

		return rest_ensure_response( array( 'ok' => true, 'widget' => $widget_id ) );
	}

	/**
	 * حذف ویجت از همه نواحی و پاک‌کردن تنظیماتش.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function delete_widget( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر ویجت‌ها را ندارید.', 403 );
		}

		$widget_id = sanitize_text_field( (string) $request->get_param( 'widget' ) );

		if ( '' === $widget_id ) {
			return SB_Auth::error( 'sb_bad_widget', 'شناسه ویجت لازم است.', 400 );
		}

		$sidebars = wp_get_sidebars_widgets();

		foreach ( $sidebars as $key => $list ) {
			if ( ! is_array( $list ) ) {
				continue;
			}

			$sidebars[ $key ] = array_values( array_diff( $list, array( $widget_id ) ) );
		}

		wp_set_sidebars_widgets( $sidebars );

		// پاک‌کردن تنظیمات نمونه ویجت.
		if ( preg_match( '/^(.+)-(\d+)$/', $widget_id, $matches ) ) {
			$base  = $matches[1];
			$index = (int) $matches[2];
			$opt   = get_option( 'widget_' . $base, array() );

			if ( is_array( $opt ) && isset( $opt[ $index ] ) ) {
				unset( $opt[ $index ] );
				update_option( 'widget_' . $base, $opt );
			}
		}

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * تغییر عنوان یک ویجت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function update_widget( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر ویجت‌ها را ندارید.', 403 );
		}

		$widget_id = sanitize_text_field( (string) $request->get_param( 'widget' ) );
		$title     = sanitize_text_field( (string) $request->get_param( 'title' ) );

		if ( ! preg_match( '/^(.+)-(\d+)$/', $widget_id, $matches ) ) {
			return SB_Auth::error( 'sb_bad_widget', 'شناسه ویجت معتبر نیست.', 400 );
		}

		$base  = $matches[1];
		$index = (int) $matches[2];
		$opt   = get_option( 'widget_' . $base, array() );
		$opt   = is_array( $opt ) ? $opt : array();

		if ( ! isset( $opt[ $index ] ) || ! is_array( $opt[ $index ] ) ) {
			$opt[ $index ] = array();
		}

		$opt[ $index ]['title'] = $title;

		update_option( 'widget_' . $base, $opt );

		return rest_ensure_response( array( 'ok' => true ) );
	}

	/**
	 * عنوان ذخیره‌شده یک ویجت.
	 *
	 * @param string $widget_id شناسه.
	 * @return string
	 */
	private static function widget_title( $widget_id ) {
		if ( ! preg_match( '/^(.+)-(\d+)$/', $widget_id, $matches ) ) {
			return '';
		}

		$opt = get_option( 'widget_' . $matches[1], array() );
		$idx = (int) $matches[2];

		if ( is_array( $opt ) && isset( $opt[ $idx ] ) && is_array( $opt[ $idx ] ) && isset( $opt[ $idx ]['title'] ) ) {
			return (string) $opt[ $idx ]['title'];
		}

		return '';
	}

	/**
	 * انواع ویجت قابل افزودن از اپ.
	 *
	 * @return array
	 */
	private static function widget_types() {
		return array(
			'text'         => 'متن / HTML',
			'search'       => 'جست‌وجو',
			'recent-posts' => 'آخرین نوشته‌ها',
			'categories'   => 'دسته‌ها',
			'archives'     => 'آرشیو',
			'tag_cloud'    => 'ابر برچسب‌ها',
			'nav_menu'     => 'منوی سفارشی',
			'pages'        => 'برگه‌ها',
			'calendar'     => 'تقویم',
			'meta'         => 'متا',
		);
	}

	/**
	 * فهرست نواحی ویجت و ویجت‌های هر ناحیه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function widgets( $request ) {
		global $wp_registered_sidebars, $wp_registered_widgets;

		$sidebars = array();

		foreach ( (array) $wp_registered_sidebars as $id => $sidebar ) {
			$assigned = wp_get_sidebars_widgets();
			$list     = isset( $assigned[ $id ] ) ? (array) $assigned[ $id ] : array();

			$items = array();

			foreach ( $list as $widget_id ) {
				$callback = isset( $wp_registered_widgets[ $widget_id ]['callback'] ) ? $wp_registered_widgets[ $widget_id ]['callback'] : null;
				$name     = isset( $wp_registered_widgets[ $widget_id ]['name'] ) ? (string) $wp_registered_widgets[ $widget_id ]['name'] : $widget_id;

				// نام ویجت در برخی قالب‌ها آرایه است.
				if ( is_array( $name ) ) {
					$name = implode( ' ', array_filter( $name, 'is_string' ) );
				}

				$items[] = array(
					'id'    => (string) $widget_id,
					'name'  => wp_strip_all_tags( (string) $name ),
					'type'  => isset( $wp_registered_widgets[ $widget_id ]['id_base'] ) ? (string) $wp_registered_widgets[ $widget_id ]['id_base'] : '',
					'title' => self::widget_title( (string) $widget_id ),
					'empty' => ! $callback,
				);
			}

			$sidebars[] = array(
				'id'          => (string) $id,
				'name'        => isset( $sidebar['name'] ) ? (string) $sidebar['name'] : (string) $id,
				'description' => isset( $sidebar['description'] ) ? (string) $sidebar['description'] : '',
				'items'       => $items,
			);
		}

		// ویجت‌های فعال ولی خارج از نواحی.
		$inactive = array();
		$assigned = wp_get_sidebars_widgets();
		$used     = array();

		foreach ( $assigned as $key => $list ) {
			if ( 'wp_inactive_widgets' === $key || ! is_array( $list ) ) {
				continue;
			}
			$used = array_merge( $used, $list );
		}

		foreach ( (array) $wp_registered_widgets as $widget_id => $widget ) {
			if ( in_array( $widget_id, $used, true ) ) {
				continue;
			}

			$name = isset( $widget['name'] ) ? $widget['name'] : $widget_id;

			if ( is_array( $name ) ) {
				$name = implode( ' ', array_filter( $name, 'is_string' ) );
			}

			$inactive[] = array(
				'id'   => (string) $widget_id,
				'name' => wp_strip_all_tags( (string) $name ),
				'type' => isset( $widget['id_base'] ) ? (string) $widget['id_base'] : '',
			);
		}

		$types = array();

		foreach ( self::widget_types() as $slug => $label ) {
			$types[] = array( 'slug' => $slug, 'label' => $label );
		}

		return rest_ensure_response(
			array(
				'sidebars' => $sidebars,
				'inactive' => $inactive,
				'types'    => $types,
				'can_edit' => current_user_can( 'edit_theme_options' ),
			)
		);
	}

	/**
	 * جابه‌جایی ویجت بین نواحی (فعال/غیرفعال کردن).
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function move_widget( $request ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه تغییر ویجت‌ها را ندارید.', 403 );
		}

		$widget_id = sanitize_text_field( (string) $request->get_param( 'widget' ) );
		$sidebar   = sanitize_key( (string) $request->get_param( 'sidebar' ) );

		if ( '' === $widget_id ) {
			return SB_Auth::error( 'sb_bad_widget', 'شناسه ویجت لازم است.', 400 );
		}

		$assigned = wp_get_sidebars_widgets();

		// حذف از همه نواحی.
		foreach ( $assigned as $key => $list ) {
			if ( ! is_array( $list ) ) {
				continue;
			}

			$assigned[ $key ] = array_values( array_diff( $list, array( $widget_id ) ) );
		}

		$target = '' === $sidebar ? 'wp_inactive_widgets' : $sidebar;

		if ( ! isset( $assigned[ $target ] ) || ! is_array( $assigned[ $target ] ) ) {
			$assigned[ $target ] = array();
		}

		$assigned[ $target ][] = $widget_id;

		wp_set_sidebars_widgets( $assigned );

		SB_Activity::log( 'widget_moved', 'widget', 0, 'ویجت جابه‌جا شد: ' . $widget_id );

		return rest_ensure_response( array( 'ok' => true ) );
	}
}
