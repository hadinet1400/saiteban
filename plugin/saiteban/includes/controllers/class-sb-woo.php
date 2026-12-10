<?php
/**
 * ماژول ووکامرس.
 *
 * @package Siteban
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * کنترلر فروشگاه.
 */
class SB_Woo {

	/**
	 * خلاصه فروش.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function summary( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		return rest_ensure_response( self::summary_data() );
	}

	/**
	 * داده خلاصه.
	 *
	 * @return array
	 */
	public static function summary_data() {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return null;
		}

		$tz    = wp_timezone();
		$now   = new DateTimeImmutable( 'now', $tz );
		$today = $now->setTime( 0, 0, 0 );

		$periods = array(
			'today'     => $today,
			'yesterday' => $today->modify( '-1 day' ),
			'week'      => $today->modify( '-6 days' ),
			'month'     => $today->modify( '-29 days' ),
		);

		$revenue = array();
		$counts  = array();

		foreach ( $periods as $key => $start ) {
			$end = 'yesterday' === $key ? $today : $now->modify( '+1 minute' );

			$result = self::revenue_between( $start->getTimestamp(), $end->getTimestamp() );

			$revenue[ $key ] = $result['total'];
			$counts[ $key ]  = $result['count'];
		}

		$pending = self::count_orders( array( 'processing', 'on-hold' ) );

		return array(
			'currency'   => get_woocommerce_currency(),
			'symbol'     => html_entity_decode( get_woocommerce_currency_symbol(), ENT_QUOTES, 'UTF-8' ),
			'revenue'    => $revenue,
			'orders'     => $counts,
			'pending'    => $pending,
			'low_stock'  => self::low_stock(),
			'top'        => self::top_products( 5 ),
			'chart'      => self::daily_chart( 7 ),
		);
	}

	/**
	 * جمع فروش در بازه.
	 *
	 * @param int $from شروع.
	 * @param int $to   پایان.
	 * @return array{total:float,count:int,truncated:bool}
	 */
	private static function revenue_between( $from, $to ) {
		$orders = wc_get_orders(
			array(
				'limit'        => 500,
				'status'       => array( 'processing', 'completed' ),
				'date_created' => $from . '...' . $to,
				'orderby'      => 'date',
				'order'        => 'DESC',
				'return'       => 'objects',
			)
		);

		$total = 0.0;
		foreach ( $orders as $order ) {
			$total += (float) $order->get_total();
		}

		return array(
			'total'  => round( $total, 2 ),
			'count'  => count( $orders ),
			'truncated' => count( $orders ) >= 500,
		);
	}

	/**
	 * شمارش سفارش‌ها با وضعیت.
	 *
	 * @param array $statuses وضعیت‌ها.
	 * @return int
	 */
	private static function count_orders( array $statuses ) {
		$result = wc_get_orders(
			array(
				'limit'    => 1,
				'status'   => $statuses,
				'paginate' => true,
				'return'   => 'objects',
			)
		);

		return isset( $result->total ) ? (int) $result->total : 0;
	}

	/**
	 * نمودار روزانه.
	 *
	 * @param int $days تعداد روز.
	 * @return array
	 */
	private static function daily_chart( $days = 7 ) {
		$tz    = wp_timezone();
		$now   = new DateTimeImmutable( 'now', $tz );
		$out   = array();

		for ( $i = $days - 1; $i >= 0; $i-- ) {
			$start = $now->modify( "-{$i} days" )->setTime( 0, 0, 0 );
			$end   = $start->modify( '+1 day' );

			$result = self::revenue_between( $start->getTimestamp(), $end->getTimestamp() );

			$out[] = array(
				'date'    => $start->format( 'Y-m-d' ),
				'label'   => wp_date( 'j M', $start->getTimestamp() ),
				'total'   => $result['total'],
				'orders'  => $result['count'],
			);
		}

		return $out;
	}

	/**
	 * محصولات کم‌موجود.
	 *
	 * @return array
	 */
	private static function low_stock() {
		$products = wc_get_products(
			array(
				'limit'        => 5,
				'status'       => 'publish',
				'stock_status' => 'lowstock',
				'orderby'      => 'title',
				'order'        => 'ASC',
			)
		);

		$out = array();
		foreach ( $products as $product ) {
			$out[] = array(
				'id'    => $product->get_id(),
				'name'  => $product->get_name(),
				'stock' => (int) $product->get_stock_quantity(),
			);
		}

		return $out;
	}

	/**
	 * پرفروش‌ها.
	 *
	 * @param int $limit تعداد.
	 * @return array
	 */
	private static function top_products( $limit = 5 ) {
		$orders = wc_get_orders(
			array(
				'limit'        => 100,
				'status'       => array( 'processing', 'completed' ),
				'date_created' => '>=' . ( time() - 30 * DAY_IN_SECONDS ),
				'return'       => 'objects',
			)
		);

		$tally = array();

		foreach ( $orders as $order ) {
			foreach ( $order->get_items() as $item ) {
				$id = (int) $item->get_product_id();
				if ( ! $id ) {
					continue;
				}
				if ( ! isset( $tally[ $id ] ) ) {
					$tally[ $id ] = array(
						'id'    => $id,
						'name'  => $item->get_name(),
						'qty'   => 0,
						'total' => 0.0,
					);
				}
				$tally[ $id ]['qty']   += (int) $item->get_quantity();
				$tally[ $id ]['total'] += (float) $item->get_total();
			}
		}

		uasort(
			$tally,
			static function ( $a, $b ) {
				return $b['qty'] <=> $a['qty'];
			}
		);

		return array_slice( array_values( $tally ), 0, $limit );
	}

	/**
	 * لیست سفارش‌ها.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function orders( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$paging = SB_REST::pagination( $request, 20, 50 );
		$status = (string) $request->get_param( 'status' );

		$args = array(
			'limit'   => $paging['per_page'],
			'page'    => $paging['page'],
			'paginate'=> true,
			'orderby' => 'date',
			'order'   => 'DESC',
			'return'  => 'objects',
		);

		if ( '' !== $status && 'all' !== $status ) {
			$args['status'] = array( str_replace( 'wc-', '', $status ) );
		} else {
			$args['status'] = array_keys( wc_get_order_statuses() );
			$args['status'] = array_map(
				static function ( $key ) {
					return str_replace( 'wc-', '', $key );
				},
				$args['status']
			);
		}

		$search = (string) $request->get_param( 'search' );
		if ( '' !== $search ) {
			$args['s'] = sanitize_text_field( $search );
		}

		$result = wc_get_orders( $args );
		$items  = array();

		foreach ( $result->orders as $order ) {
			$items[] = self::shape_order( $order );
		}

		return rest_ensure_response(
			array(
				'items'    => $items,
				'total'    => (int) $result->total,
				'pages'    => (int) $result->max_num_pages,
				'page'     => $paging['page'],
				'per_page' => $paging['per_page'],
				'statuses' => self::status_list(),
			)
		);
	}

	/**
	 * لیست وضعیت‌ها.
	 *
	 * @return array
	 */
	private static function status_list() {
		$out = array();

		foreach ( wc_get_order_statuses() as $key => $label ) {
			$out[] = array(
				'slug'  => str_replace( 'wc-', '', $key ),
				'label' => $label,
			);
		}

		return $out;
	}

	/**
	 * یک سفارش.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function order( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$order = wc_get_order( (int) $request->get_param( 'id' ) );

		if ( ! $order ) {
			return SB_Auth::error( 'sb_not_found', 'سفارش یافت نشد.', 404 );
		}

		$data          = self::shape_order( $order, true );
		$data['statuses'] = self::status_list();

		return rest_ensure_response( $data );
	}

	/**
	 * تغییر وضعیت سفارش.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function order_status( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$order = wc_get_order( (int) $request->get_param( 'id' ) );

		if ( ! $order ) {
			return SB_Auth::error( 'sb_not_found', 'سفارش یافت نشد.', 404 );
		}

		$status = str_replace( 'wc-', '', sanitize_key( (string) $request->get_param( 'status' ) ) );
		$valid  = array_map(
			static function ( $key ) {
				return str_replace( 'wc-', '', $key );
			},
			array_keys( wc_get_order_statuses() )
		);

		if ( ! in_array( $status, $valid, true ) ) {
			return SB_Auth::error( 'sb_bad_status', 'وضعیت نامعتبر است.', 400 );
		}

		$note   = sanitize_text_field( (string) $request->get_param( 'note' ) );
		$notify = filter_var( $request->get_param( 'notify' ), FILTER_VALIDATE_BOOLEAN );

		$order->update_status( $status, $note, $notify );

		SB_Activity::log( 'order_status', 'order', $order->get_id(), sprintf( 'سفارش #%s → %s', $order->get_order_number(), $status ) );

		return rest_ensure_response(
			array(
				'ok'    => true,
				'order' => self::shape_order( wc_get_order( $order->get_id() ), true ),
			)
		);
	}

	/**
	 * ثبت کد رهگیری.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function order_tracking( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$order = wc_get_order( (int) $request->get_param( 'id' ) );

		if ( ! $order ) {
			return SB_Auth::error( 'sb_not_found', 'سفارش یافت نشد.', 404 );
		}

		$code     = sanitize_text_field( (string) $request->get_param( 'tracking_code' ) );
		$provider = sanitize_text_field( (string) $request->get_param( 'provider' ) );

		if ( '' === $code ) {
			return SB_Auth::error( 'sb_missing', 'کد رهگیری را وارد کنید.', 400 );
		}

		$order->update_meta_data( '_saiteban_tracking_code', $code );
		if ( '' !== $provider ) {
			$order->update_meta_data( '_saiteban_tracking_provider', $provider );
		}
		$order->save();

		$order->add_order_note( sprintf( 'کد رهگیری %s%s از اپ ثبت شد.', $code, $provider ? ' (' . $provider . ')' : '' ) );

		SB_Activity::log( 'order_tracking', 'order', $order->get_id(), 'کد رهگیری ثبت شد: ' . $code );

		return rest_ensure_response(
			array(
				'ok'       => true,
				'tracking' => array(
					'code'     => $code,
					'provider' => $provider,
				),
			)
		);
	}

	/**
	 * لیست محصولات.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function products( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$paging = SB_REST::pagination( $request, 20, 50 );

		$args = array(
			'limit'    => $paging['per_page'],
			'page'     => $paging['page'],
			'paginate' => true,
			'status'   => 'publish',
			'orderby'  => 'date',
			'order'    => 'DESC',
			'return'   => 'objects',
		);

		$search = (string) $request->get_param( 'search' );
		if ( '' !== $search ) {
			$args['search'] = '*' . sanitize_text_field( $search ) . '*';
		}

		$stock = (string) $request->get_param( 'stock_status' );
		if ( in_array( $stock, array( 'instock', 'outofstock', 'onbackorder' ), true ) ) {
			$args['stock_status'] = $stock;
		}

		$result = wc_get_products( $args );
		$items  = array();

		foreach ( $result->products as $product ) {
			$items[] = self::shape_product( $product );
		}

		return rest_ensure_response(
			array(
				'items'    => $items,
				'total'    => (int) $result->total,
				'pages'    => (int) $result->max_num_pages,
				'page'     => $paging['page'],
				'per_page' => $paging['per_page'],
			)
		);
	}

	/**
	 * یک محصول.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function product( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$product = wc_get_product( (int) $request->get_param( 'id' ) );

		if ( ! $product ) {
			return SB_Auth::error( 'sb_not_found', 'محصول یافت نشد.', 404 );
		}

		if ( $product->is_type( 'variation' ) ) {
			$product = wc_get_product( $product->get_parent_id() );
		}

		return rest_ensure_response( self::shape_product( $product, true ) );
	}

	/**
	 * ساخت محصول ساده.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function product_create( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$name = sanitize_text_field( (string) $request->get_param( 'name' ) );

		if ( '' === $name ) {
			return SB_Auth::error( 'sb_missing', 'نام محصول لازم است.', 400 );
		}

		$product = new WC_Product_Simple();
		$product->set_name( $name );
		$product->set_status( 'publish' === $request->get_param( 'status' ) ? 'publish' : 'draft' );

		$price = wc_format_decimal( (string) $request->get_param( 'regular_price' ) );
		if ( '' !== $price ) {
			$product->set_regular_price( $price );
		}

		$sale = wc_format_decimal( (string) $request->get_param( 'sale_price' ) );
		if ( '' !== $sale ) {
			$product->set_sale_price( $sale );
		}

		$sku = sanitize_text_field( (string) $request->get_param( 'sku' ) );
		if ( '' !== $sku ) {
			$product->set_sku( $sku );
		}

		$product->set_description( wp_kses_post( (string) $request->get_param( 'description' ) ) );

		if ( $request->has_param( 'stock_quantity' ) ) {
			$product->set_manage_stock( true );
			$product->set_stock_quantity( (int) $request->get_param( 'stock_quantity' ) );
		}

		$image_id = (int) $request->get_param( 'image_id' );
		if ( $image_id > 0 ) {
			$product->set_image_id( $image_id );
		}

		$product_id = $product->save();

		SB_Activity::log( 'product_created', 'product', $product_id, 'محصول ساخته شد: ' . $name );

		return rest_ensure_response( self::shape_product( wc_get_product( $product_id ), true ) );
	}

	/**
	 * تغییر موجودی.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function product_stock( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$product = wc_get_product( (int) $request->get_param( 'id' ) );

		if ( ! $product ) {
			return SB_Auth::error( 'sb_not_found', 'محصول یافت نشد.', 404 );
		}

		if ( $product->is_type( 'variable' ) ) {
			return SB_Auth::error( 'sb_variable', 'برای محصول متغیر، موجودی هر تنوع باید جداگانه تنظیم شود.', 400 );
		}

		$product->set_manage_stock( true );
		$product->set_stock_quantity( (int) $request->get_param( 'stock' ) );
		$product->save();

		SB_Activity::log( 'product_stock', 'product', $product->get_id(), sprintf( 'موجودی «%s» → %d', $product->get_name(), (int) $request->get_param( 'stock' ) ) );

		return rest_ensure_response( array( 'ok' => true, 'product' => self::shape_product( $product ) ) );
	}

	/**
	 * تغییر قیمت.
	 *
	 * @param WP_REST_Request $request درخواست.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function product_price( $request ) {
		if ( ! class_exists( 'WooCommerce' ) ) {
			return SB_Auth::error( 'sb_no_woo', 'ووکامرس نصب نیست.', 400 );
		}

		$product = wc_get_product( (int) $request->get_param( 'id' ) );

		if ( ! $product ) {
			return SB_Auth::error( 'sb_not_found', 'محصول یافت نشد.', 404 );
		}

		if ( $product->is_type( 'variable' ) ) {
			return SB_Auth::error( 'sb_variable', 'برای محصول متغیر، قیمت هر تنوع باید جداگانه تنظیم شود.', 400 );
		}

		if ( $request->has_param( 'regular_price' ) ) {
			$product->set_regular_price( wc_format_decimal( (string) $request->get_param( 'regular_price' ) ) );
		}

		if ( $request->has_param( 'sale_price' ) ) {
			$sale = (string) $request->get_param( 'sale_price' );
			$product->set_sale_price( '' === $sale ? '' : wc_format_decimal( $sale ) );
		}

		$product->save();

		SB_Activity::log( 'product_price', 'product', $product->get_id(), 'قیمت «' . $product->get_name() . '» تغییر کرد' );

		return rest_ensure_response( array( 'ok' => true, 'product' => self::shape_product( $product ) ) );
	}

	/**
	 * شکل سفارش.
	 *
	 * @param WC_Order $order سفارش.
	 * @param bool     $full  کامل.
	 * @return array
	 */
	private static function shape_order( $order, $full = false ) {
		$items = array();

		if ( $full ) {
			foreach ( $order->get_items() as $item ) {
				$items[] = array(
					'name'     => $item->get_name(),
					'qty'      => (int) $item->get_quantity(),
					'total'    => (float) $item->get_total(),
					'product_id' => (int) $item->get_product_id(),
				);
			}
		}

		$name = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );

		$data = array(
			'id'         => (int) $order->get_id(),
			'number'     => $order->get_order_number(),
			'status'     => 'wc-' === substr( (string) $order->get_status(), 0, 3 ) ? substr( $order->get_status(), 3 ) : $order->get_status(),
			'status_label' => wc_get_order_status_name( $order->get_status() ),
			'customer'   => '' !== $name ? $name : $order->get_billing_email(),
			'email'      => $order->get_billing_email(),
			'phone'      => $order->get_billing_phone(),
			'total'      => (float) $order->get_total(),
			'currency'   => $order->get_currency(),
			'date'       => $order->get_date_created() ? $order->get_date_created()->format( 'c' ) : '',
			'payment'    => $order->get_payment_method_title(),
			'items_count'=> $order->get_item_count(),
			'tracking'   => (string) $order->get_meta( '_saiteban_tracking_code' ),
			'needs_action' => in_array( $order->get_status(), array( 'processing', 'on-hold', 'pending' ), true ),
		);

		if ( $full ) {
			$data['items']    = $items;
			$data['subtotal'] = (float) $order->get_subtotal();
			$data['shipping'] = (float) $order->get_shipping_total();
			$data['discount'] = (float) $order->get_discount_total();
			$data['tax']      = (float) $order->get_total_tax();
			$data['address']  = trim(
				implode(
					'، ',
					array_filter(
						array(
							$order->get_billing_state(),
							$order->get_billing_city(),
							$order->get_billing_address_1(),
							$order->get_billing_address_2(),
						)
					)
				)
			);
			$data['postcode'] = $order->get_billing_postcode();
			$data['note']     = $order->get_customer_note();
			$data['notes']    = array();

			$notes = wc_get_order_notes( array( 'order_id' => $order->get_id(), 'limit' => 8 ) );
			foreach ( $notes as $note ) {
				$data['notes'][] = array(
					'text' => wp_strip_all_tags( $note->content ),
					'date' => $note->date_created ? $note->date_created->format( 'c' ) : '',
					'by'   => $note->added_by,
					'system' => empty( $note->customer_note ),
				);
			}
		}

		return $data;
	}

	/**
	 * شکل محصول.
	 *
	 * @param WC_Product $product محصول.
	 * @param bool       $full    کامل.
	 * @return array
	 */
	private static function shape_product( $product, $full = false ) {
		if ( ! $product instanceof WC_Product ) {
			return array();
		}

		$image_id  = (int) $product->get_image_id();
		$image     = $image_id ? wp_get_attachment_image_url( $image_id, 'medium' ) : '';
		$cats      = array();

		foreach ( (array) wp_get_post_terms( $product->get_id(), 'product_cat', array( 'fields' => 'names' ) ) as $name ) {
			if ( is_string( $name ) ) {
				$cats[] = $name;
			}
		}

		$data = array(
			'id'             => $product->get_id(),
			'name'           => $product->get_name(),
			'sku'            => $product->get_sku(),
			'type'           => $product->get_type(),
			'price'          => (float) $product->get_price(),
			'regular_price'  => (float) $product->get_regular_price(),
			'sale_price'     => '' === $product->get_sale_price() ? null : (float) $product->get_sale_price(),
			'stock'          => null === $product->get_stock_quantity() ? null : (int) $product->get_stock_quantity(),
			'stock_status'   => $product->get_stock_status(),
			'manage_stock'   => (bool) $product->get_manage_stock(),
			'image'          => $image,
			'permalink'      => get_permalink( $product->get_id() ),
			'categories'     => $cats,
			'total_sales'    => (int) $product->get_total_sales(),
			'can_edit'       => $product->is_type( 'simple' ),
		);

		if ( $full ) {
			$data['description'] = $product->get_description();
			$data['short_description'] = $product->get_short_description();
			$data['weight']      = $product->get_weight();
			$data['dimensions']  = array(
				'length' => $product->get_length(),
				'width'  => $product->get_width(),
				'height' => $product->get_height(),
			);
			$data['attributes']  = array();
			foreach ( $product->get_attributes() as $attribute ) {
				$data['attributes'][] = array(
					'name'   => wc_attribute_label( $attribute->get_name() ),
					'values' => $attribute->is_taxonomy() ? wc_get_product_terms( $product->get_id(), $attribute->get_name(), array( 'fields' => 'names' ) ) : $attribute->get_options(),
				);
			}
		}

		return $data;
	}
}
