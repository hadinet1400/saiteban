<?php
/**
 * کتابخانه رسانه.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر رسانه.
 */
class SB_Media {

	/**
	 * لیست فایل‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		$paging = SB_REST::pagination( $request, 30, 60 );

		$args = array(
			'post_type'      => 'attachment',
			'post_status'    => 'inherit',
			'posts_per_page' => $paging['per_page'],
			'offset'         => $paging['offset'],
			'orderby'        => 'date',
			'order'          => 'DESC',
		);

		$search = (string) $request->get_param( 'search' );
		if ( '' !== $search ) {
			$args['s'] = sanitize_text_field( $search );
		}

		$mime = (string) $request->get_param( 'mime' );
		if ( 'image' === $mime ) {
			$args['post_mime_type'] = 'image';
		}

		$query = new WP_Query( $args );

		$items = array();
		foreach ( $query->posts as $attachment ) {
			$items[] = self::shape( $attachment );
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
	 * آپلود فایل.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function store( $request ) {
		if ( ! current_user_can( 'upload_files' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه بارگذاری فایل را ندارید.', 403 );
		}

		$files = $request->get_file_params();

		if ( empty( $files['file'] ) ) {
			return SB_Auth::error( 'sb_no_file', 'فایلی ارسال نشده است.', 400 );
		}

		$file = $files['file'];

		if ( ! empty( $file['error'] ) ) {
			return SB_Auth::error( 'sb_upload_error', 'بارگذاری فایل ناموفق بود (کد ' . (int) $file['error'] . ').', 400 );
		}

		$max_mb = max( 1, (int) SB_Settings::get( 'max_upload_mb', 16 ) );
		if ( $file['size'] > $max_mb * MB_IN_BYTES ) {
			return SB_Auth::error( 'sb_too_large', sprintf( 'حجم فایل بیشتر از %d مگابایت است.', $max_mb ), 400 );
		}

		$check = wp_check_filetype_and_ext( $file['tmp_name'], $file['name'] );
		if ( empty( $check['type'] ) ) {
			return SB_Auth::error( 'sb_bad_type', 'این نوع فایل مجاز نیست.', 400 );
		}

		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';

		$attachment_id = media_handle_upload(
			'file',
			0,
			array(
				'post_title' => sanitize_text_field( (string) $request->get_param( 'title' ) ),
			),
			array( 'test_form' => false )
		);

		if ( is_wp_error( $attachment_id ) ) {
			return $attachment_id;
		}

		$alt = (string) $request->get_param( 'alt' );
		if ( '' !== $alt ) {
			update_post_meta( $attachment_id, '_wp_attachment_image_alt', sanitize_text_field( $alt ) );
		}

		SB_Activity::log( 'media_uploaded', 'attachment', $attachment_id, 'فایل بارگذاری شد: ' . basename( get_attached_file( $attachment_id ) ) );

		return rest_ensure_response( self::shape( get_post( $attachment_id ) ) );
	}

	/**
	 * حذف فایل.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function destroy( $request ) {
		$id   = (int) $request->get_param( 'id' );
		$post = get_post( $id );

		if ( ! $post || 'attachment' !== $post->post_type ) {
			return SB_Auth::error( 'sb_not_found', 'فایل یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'delete_post', $id ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه حذف این فایل را ندارید.', 403 );
		}

		$name = basename( (string) get_attached_file( $id ) );
		wp_delete_attachment( $id, true );

		SB_Activity::log( 'media_deleted', 'attachment', $id, 'فایل حذف شد: ' . $name );

		return rest_ensure_response( array( 'ok' => true, 'id' => $id ) );
	}

	/**
	 * شکل خروجی فایل.
	 *
	 * @param WP_Post $attachment فایل.
	 * @return array
	 */
	private static function shape( $attachment ) {
		$meta   = wp_get_attachment_metadata( $attachment->ID );
		$sizes  = array();

		if ( ! empty( $meta['sizes'] ) && is_array( $meta['sizes'] ) ) {
			foreach ( $meta['sizes'] as $key => $size ) {
				$url = wp_get_attachment_image_url( $attachment->ID, $key );
				if ( $url ) {
					$sizes[ $key ] = $url;
				}
			}
		}

		return array(
			'id'        => (int) $attachment->ID,
			'title'     => $attachment->post_title ? $attachment->post_title : basename( (string) get_attached_file( $attachment->ID ) ),
			'mime'      => $attachment->post_mime_type,
			'is_image'  => 0 === strpos( (string) $attachment->post_mime_type, 'image/' ),
			'url'       => wp_get_attachment_url( $attachment->ID ),
			'thumb'     => wp_get_attachment_image_url( $attachment->ID, 'medium' ) ? wp_get_attachment_image_url( $attachment->ID, 'medium' ) : wp_get_attachment_url( $attachment->ID ),
			'sizes'     => $sizes,
			'width'     => isset( $meta['width'] ) ? (int) $meta['width'] : 0,
			'height'    => isset( $meta['height'] ) ? (int) $meta['height'] : 0,
			'filesize'  => isset( $meta['filesize'] ) ? (int) $meta['filesize'] : 0,
			'alt'       => (string) get_post_meta( $attachment->ID, '_wp_attachment_image_alt', true ),
			'date'      => $attachment->post_date_gmt,
		);
	}
}
