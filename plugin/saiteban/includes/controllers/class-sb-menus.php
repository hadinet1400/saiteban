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

		return rest_ensure_response(
			array(
				'sidebars' => $sidebars,
				'inactive' => $inactive,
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
