<?php
/**
 * صفحه تنظیمات.
 *
 * @package Siteban
 * @var array $settings
 * @var array $license
 * @var array $roles
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$modules  = $settings['modules'];
$telegram = $settings['telegram'];
$quiet    = $settings['quiet_hours'];
$guard    = $settings['login_guard'];

$module_labels = array(
	'content'  => array( 'محتوا', 'نوشته‌ها و برگه‌ها، ویرایش و انتشار از گوشی' ),
	'media'    => array( 'رسانه', 'آپلود عکس از دوربین، مرور و مدیریت فایل‌ها' ),
	'comments' => array( 'دیدگاه‌ها', 'تأیید، پاسخ و مدیریت دیدگاه‌ها' ),
	'health'   => array( 'سلامت و امنیت', 'بروزرسانی، کش، گزارش فعالیت و مدیریت IP' ),
	'users'    => array( 'کاربران', 'ساخت کاربر، نقش‌ها و بازنشانی رمز' ),
	'woo'      => array( 'ووکامرس', 'سفارش‌ها، محصولات و گزارش فروش' ),
	'plugins'  => array( 'افزونه‌ها', 'نصب، فعال/غیرفعال و حذف افزونه‌های سایت' ),
	'site'     => array( 'سایت و قالب', 'نمای کلی، تغییر قالب، تنظیمات عمومی و لاگ خطا' ),
);
?>
<div class="wrap sb-wrap">
	<h1 class="sb-title"><span class="sb-logo" aria-hidden="true">🛡</span> تنظیمات سایت‌بان</h1>

	<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
		<?php wp_nonce_field( 'saiteban_action' ); ?>
		<input type="hidden" name="action" value="saiteban_action" />
		<input type="hidden" name="task" value="save_settings" />

		<div class="sb-card">
			<h2>بخش‌های اپ</h2>
			<p class="sb-muted">هر بخشی را که لازم ندارید خاموش کنید؛ در اپ پنهان می‌شود و API آن هم بسته می‌شود.</p>

			<div class="sb-modules">
				<?php foreach ( $module_labels as $key => $meta ) : ?>
					<label class="sb-check">
						<input type="checkbox" name="modules[<?php echo esc_attr( $key ); ?>]" value="1" <?php checked( ! empty( $modules[ $key ] ) ); ?> />
						<span>
							<strong><?php echo esc_html( $meta[0] ); ?></strong>
							<em><?php echo esc_html( $meta[1] ); ?></em>
						</span>
					</label>
				<?php endforeach; ?>
			</div>

			<?php if ( ! class_exists( 'WooCommerce' ) ) : ?>
				<p class="sb-warn">ووکامرس نصب نیست؛ بخش فروشگاه تا نصب آن غیرفعال می‌ماند.</p>
			<?php endif; ?>
		</div>

		<div class="sb-card">
			<h2>اعلان تلگرام</h2>
			<p class="sb-muted">برای دریافت اطلاع سفارش جدید و رویدادهای مهم، بدون نیاز به اعلان پوش.</p>

			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="telegram_enabled" value="1" <?php checked( ! empty( $telegram['enabled'] ) ); ?> />
				<span><strong>ارسال اعلان به تلگرام</strong></span>
			</label>

			<div class="sb-two">
				<label class="sb-field">
					<span>توکن ربات</span>
					<input type="password" class="sb-input" name="telegram_token" autocomplete="off" placeholder="<?php echo ! empty( $telegram['token'] ) ? 'ذخیره شده — برای تغییر مقدار جدید وارد کنید' : '123456789:AA...'; ?>" />
					<em class="sb-hint">ربات را از @BotFather بسازید و توکن را اینجا بگذارید.</em>
				</label>

				<label class="sb-field">
					<span>شناسه چت</span>
					<input type="text" class="sb-input" name="telegram_chat" value="<?php echo esc_attr( $telegram['chat_id'] ); ?>" placeholder="مثلاً 123456789" />
					<em class="sb-hint">برای گرفتن شناسه، به ربات @userinfobot پیام بدهید.</em>
				</label>
			</div>

			<p class="sb-label">رویدادهایی که ارسال شود</p>
			<div class="sb-events">
				<?php
				$events = array(
					'order_new'        => 'سفارش جدید',
					'order_status'     => 'تغییر وضعیت سفارش',
					'comment_new'      => 'دیدگاه جدید',
					'user_new'         => 'کاربر جدید',
					'update_available' => 'بروزرسانی موجود',
					'login_fail'       => 'ورود ناموفق',
					'ssl_expiring'     => 'انقضای SSL',
					'disk_low'         => 'کمبود فضای هاست',
				);
				foreach ( $events as $key => $label ) :
					?>
					<label class="sb-check sb-check--inline">
						<input type="checkbox" name="telegram_events[]" value="<?php echo esc_attr( $key ); ?>" <?php checked( in_array( $key, (array) $telegram['events'], true ) ); ?> />
						<span><?php echo esc_html( $label ); ?></span>
					</label>
				<?php endforeach; ?>
			</div>
		</div>

		<div class="sb-card">
			<h2>ساعت سکوت</h2>
			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="quiet_enabled" value="1" <?php checked( ! empty( $quiet['enabled'] ) ); ?> />
				<span><strong>در این بازه اعلان تلگرام ارسال نشود</strong></span>
			</label>

			<div class="sb-two sb-three">
				<label class="sb-field">
					<span>از ساعت</span>
					<input type="time" class="sb-input" name="quiet_from" value="<?php echo esc_attr( $quiet['from'] ); ?>" />
				</label>
				<label class="sb-field">
					<span>تا ساعت</span>
					<input type="time" class="sb-input" name="quiet_to" value="<?php echo esc_attr( $quiet['to'] ); ?>" />
				</label>
			</div>
			<p class="sb-hint">اعلان‌های درون‌برنامه‌ای همیشه ثبت می‌شوند؛ فقط ارسال تلگرام در این بازه متوقف می‌شود.</p>
		</div>

		<div class="sb-card">
			<h2>امنیت ورود</h2>
			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="guard_enabled" value="1" <?php checked( ! empty( $guard['enabled'] ) ); ?> />
				<span><strong>پایش تلاش‌های ناموفق ورود</strong></span>
			</label>

			<div class="sb-two sb-three">
				<label class="sb-field">
					<span>حد آستانه (تعداد)</span>
					<input type="number" class="sb-input" name="guard_max" min="1" max="50" value="<?php echo esc_attr( $guard['max_attempts'] ); ?>" />
				</label>
				<label class="sb-field">
					<span>بازه (دقیقه)</span>
					<input type="number" class="sb-input" name="guard_window" min="1" max="1440" value="<?php echo esc_attr( $guard['window'] ); ?>" />
				</label>
			</div>

			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="guard_block" value="1" <?php checked( ! empty( $guard['auto_block'] ) ); ?> />
				<span>مسدودسازی خودکار IP بعد از رسیدن به آستانه</span>
			</label>

			<label class="sb-field">
				<span>نقش‌هایی که اجازه اتصال به اپ دارند</span>
				<select name="allowed_roles[]" class="sb-select sb-multi" multiple size="5">
					<?php foreach ( $roles as $slug => $label ) : ?>
						<option value="<?php echo esc_attr( $slug ); ?>" <?php echo in_array( $slug, (array) $settings['allowed_roles'], true ) ? 'selected' : ''; ?>>
							<?php echo esc_html( translate_user_role( $label ) ); ?>
						</option>
					<?php endforeach; ?>
				</select>
				<em class="sb-hint">فقط کاربران با این نقش‌ها می‌توانند گوشی خود را به سایت وصل کنند.</em>
			</label>
		</div>

		<div class="sb-card">
			<h2>رفتار اپ</h2>
			<div class="sb-two sb-three">
				<label class="sb-field">
					<span>حداکثر حجم آپلود (مگابایت)</span>
					<input type="number" class="sb-input" name="max_upload_mb" min="1" max="128" value="<?php echo esc_attr( $settings['max_upload_mb'] ); ?>" />
				</label>
				<label class="sb-field">
					<span>نگهداری گزارش فعالیت (روز)</span>
					<input type="number" class="sb-input" name="activity_days" min="7" max="365" value="<?php echo esc_attr( $settings['activity_days'] ); ?>" />
				</label>
			</div>

			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="backup_before_update" value="1" <?php checked( ! empty( $settings['backup_before_update'] ) ); ?> />
				<span>ساخت پشتیبان خودکار از افزونه یا قالب قبل از بروزرسانی</span>
			</label>
		</div>

		<p><button type="submit" class="button button-primary button-hero">ذخیره تنظیمات</button></p>
	</form>

	<div class="sb-card">
		<h2>لایسنس ژاکت</h2>

		<?php if ( ! $license['product_configured'] ) : ?>
			<p class="sb-muted">این نسخه به محصول ژاکت متصل نیست و لایسنس لازم ندارد (حالت توسعه).</p>
		<?php else : ?>
			<p>
				وضعیت:
				<strong class="<?php echo $license['valid'] ? 'sb-ok' : 'sb-bad'; ?>">
					<?php echo $license['valid'] ? 'فعال' : 'غیرفعال'; ?>
				</strong>
				<?php if ( $license['plan'] ) : ?>
					— <?php echo esc_html( $license['plan'] ); ?>
				<?php endif; ?>
			</p>

			<?php if ( $license['message'] ) : ?>
				<p class="sb-muted"><?php echo esc_html( $license['message'] ); ?></p>
			<?php endif; ?>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="sb-inline-form">
				<?php wp_nonce_field( 'saiteban_action' ); ?>
				<input type="hidden" name="action" value="saiteban_action" />
				<input type="hidden" name="task" value="activate_license" />
				<input type="text" class="sb-input" name="license_key" placeholder="کد لایسنس دریافتی از ژاکت" value="" />
				<button type="submit" class="button">فعال‌سازی</button>
			</form>
		<?php endif; ?>
	</div>

	<div class="sb-card">
		<h2>تلگرام را آزمایش کنید</h2>
		<p class="sb-muted">ابتدا تنظیمات را ذخیره کنید، سپس پیام آزمایشی بفرستید.</p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="test_telegram" />
			<button type="submit" class="button">ارسال پیام آزمایشی</button>
		</form>
	</div>

	<div class="sb-card">
		<h2>حالت لایسنس و تست</h2>
		<p class="sb-muted">
			تا زمانی که «سخت‌گیری» روشن نباشد، افزونه بدون هیچ محدودیتی کار می‌کند؛ برای تست و تحویل
			به کارشناس ژاکت، فقط «حالت نمایشی» را روشن بگذارید.
		</p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="license_mode" />

			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="license_demo" value="1" <?php checked( ! empty( $license['demo'] ) ); ?> />
				<span><strong>حالت نمایشی / آزمایشی</strong><em>لایسنس بررسی نمی‌شود؛ همه امکانات باز است.</em></span>
			</label>

			<label class="sb-check sb-check--inline">
				<input type="checkbox" name="license_enforced" value="1" <?php checked( ! empty( $license['enforced'] ) ); ?> />
				<span><strong>سخت‌گیری لایسنس در فروش</strong><em>اگر لایسنس معتبر نباشد، فقط مشاهده ممکن است.</em></span>
			</label>

			<button type="submit" class="button button-primary">ذخیره حالت</button>
		</form>
	</div>
</div>
