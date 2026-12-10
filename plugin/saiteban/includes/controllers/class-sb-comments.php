<?php
/**
 * مدیریت دیدگاه‌ها.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر دیدگاه‌ها.
 */
class SB_Comments {

	/**
	 * لیست دیدگاه‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function index( $request ) {
		$paging = SB_REST::pagination( $request, 25, 50 );
		$status = (string) $request->get_param( 'status' );

		$map = array(
			'all'     => 'all',
			'hold'    => 'hold',
			'approve' => 'approve',
			'spam'    => 'spam',
			'trash'   => 'trash',
		);

		$status = isset( $map[ $status ] ) ? $map[ $status ] : 'all';

		if ( 'all' === $status ) {
			$query_status = array( 'approve', 'hold' );
		} else {
			$query_status = $status;
		}

		$args = array(
			'status'  => $query_status,
			'number'  => $paging['per_page'],
			'offset'  => $paging['offset'],
			'orderby' => 'comment_date_gmt',
			'order'   => 'DESC',
		);

		$search = (string) $request->get_param( 'search' );
		if ( '' !== $search ) {
			$args['search'] = sanitize_text_field( $search );
		}

		$comments = get_comments( $args );

		$items = array();
		foreach ( $comments as $comment ) {
			$items[] = self::shape( $comment );
		}

		return rest_ensure_response(
			array(
				'items'    => $items,
				'page'     => $paging['page'],
				'per_page' => $paging['per_page'],
				'pending'  => (int) wp_count_comments()->moderated,
				'counts'   => self::counts_data(),
			)
		);
	}

	/**
	 * شمارنده‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response
	 */
	public static function counts( $request ) {
		return rest_ensure_response( self::counts_data() );
	}

	/**
	 * داده شمارنده‌ها.
	 *
	 * @return array
	 */
	public static function counts_data() {
		$counts = wp_count_comments();

		return array(
			'pending'  => (int) $counts->moderated,
			'approved' => (int) $counts->approved,
			'spam'     => (int) $counts->spam,
			'trash'    => (int) $counts->trashed,
			'total'    => (int) $counts->total_comments,
		);
	}

	/**
	 * تأیید/اسپم/حذف.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function moderate( $request ) {
		$id      = (int) $request->get_param( 'id' );
		$comment = get_comment( $id );
		$action  = (string) $request->get_param( 'action' );

		if ( ! $comment ) {
			return SB_Auth::error( 'sb_not_found', 'دیدگاه یافت نشد.', 404 );
		}

		if ( ! current_user_can( 'moderate_comments' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه مدیریت دیدگاه‌ها را ندارید.', 403 );
		}

		$map = array(
			'approve'   => 'approve',
			'unapprove' => 'hold',
			'spam'      => 'spam',
			'trash'     => 'trash',
			'restore'   => 'approve',
		);

		if ( ! isset( $map[ $action ] ) ) {
			return SB_Auth::error( 'sb_bad_action', 'عملیات نامعتبر است.', 400 );
		}

		$result = wp_set_comment_status( $id, $map[ $action ] );

		if ( ! $result ) {
			return SB_Auth::error( 'sb_failed', 'تغییر وضعیت دیدگاه ممکن نشد.', 400 );
		}

		SB_Activity::log( 'comment_' . $action, 'comment', $id, sprintf( 'دیدگاه از «%s» : %s', $comment->comment_author, $action ) );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'comment' => self::shape( get_comment( $id ) ),
				'counts'  => self::counts_data(),
			)
		);
	}

	/**
	 * پاسخ به دیدگاه.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function reply( $request ) {
		$id      = (int) $request->get_param( 'id' );
		$parent  = get_comment( $id );
		$content = trim( (string) $request->get_param( 'content' ) );

		if ( ! $parent ) {
			return SB_Auth::error( 'sb_not_found', 'دیدگاه یافت نشد.', 404 );
		}

		if ( '' === $content ) {
			return SB_Auth::error( 'sb_empty', 'متن پاسخ خالی است.', 400 );
		}

		if ( ! current_user_can( 'moderate_comments' ) ) {
			return SB_Auth::error( 'sb_forbidden', 'اجازه پاسخ‌دهی را ندارید.', 403 );
		}

		$user = wp_get_current_user();

		$comment_id = wp_insert_comment(
			array(
				'comment_post_ID'      => (int) $parent->comment_post_ID,
				'comment_parent'       => $id,
				'user_id'              => $user->ID,
				'comment_author'       => $user->display_name,
				'comment_author_email' => $user->user_email,
				'comment_author_url'   => $user->user_url,
				'comment_content'      => wp_kses_post( $content ),
				'comment_approved'     => 1,
				'comment_type'         => 'comment',
			)
		);

		if ( ! $comment_id ) {
			return SB_Auth::error( 'sb_failed', 'ثبت پاسخ ممکن نشد.', 400 );
		}

		SB_Activity::log( 'comment_replied', 'comment', $comment_id, 'پاسخ به دیدگاه ارسال شد' );

		return rest_ensure_response(
			array(
				'ok'      => true,
				'comment' => self::shape( get_comment( $comment_id ) ),
			)
		);
	}

	/**
	 * شکل خروجی دیدگاه.
	 *
	 * @param WP_Comment $comment دیدگاه.
	 * @return array
	 */
	private static function shape( $comment ) {
		$post = get_post( (int) $comment->comment_post_ID );

		$status = 'pending';
		if ( '1' === (string) $comment->comment_approved ) {
			$status = 'approved';
		} elseif ( 'spam' === (string) $comment->comment_approved ) {
			$status = 'spam';
		} elseif ( 'trash' === (string) $comment->comment_approved ) {
			$status = 'trash';
		}

		return array(
			'id'           => (int) $comment->comment_ID,
			'author'       => $comment->comment_author,
			'email'        => $comment->comment_author_email,
			'content'      => $comment->comment_content,
			'status'       => $status,
			'date'         => $comment->comment_date_gmt,
			'parent'       => (int) $comment->comment_parent,
			'post_id'      => (int) $comment->comment_post_ID,
			'post_title'   => $post ? get_the_title( $post ) : '',
			'post_link'    => $post ? get_permalink( $post ) : '',
			'author_ip'    => $comment->comment_author_IP,
			'avatar'       => get_avatar_url( $comment->comment_author_email, array( 'size' => 64 ) ),
			'is_reply'     => (int) $comment->comment_parent > 0,
			'can_moderate' => current_user_can( 'moderate_comments' ),
		);
	}
}
