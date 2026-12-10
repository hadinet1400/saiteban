<?php
/**
 * صفحه بررسی و سلامت افزونه.
 *
 * @package Siteban
 * @var array      $checks
 * @var array|null $error
 * @var bool       $safe
 * @var array|null $selftest
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$failed = 0;
foreach ( (array) $checks as $check ) {
	if ( empty( $check['ok'] ) ) {
		$failed++;
	}
}
?>
<div class="wrap sb-wrap">
	<h1 class="sb-title">
		<span class="sb-logo" aria-hidden="true">🩺</span>
		بررسی و سلامت
		<span class="sb-badge">نسخه <?php echo esc_html( SAITEBAN_VERSION ); ?></span>
	</h1>

	<?php if ( $failed ) : ?>
		<div class="notice notice-warning"><p><?php echo esc_html( $failed ); ?> مورد نیاز به توجه دارد. هر ردیف پایین توضیح داده شده است.</p></div>
	<?php else : ?>
		<div class="notice notice-success"><p>همه بررسی‌ها سالم است.</p></div>
	<?php endif; ?>

	<?php if ( $error ) : ?>
		<div class="sb-card sb-card--danger">
			<h2>آخرین خطای ثبت‌شده</h2>
			<p><strong><?php echo esc_html( $error['message'] ); ?></strong></p>
			<p class="sb-muted" dir="ltr"><?php echo esc_html( $error['file'] ); ?>:<?php echo (int) $error['line']; ?></p>
			<p class="sb-muted">
				بخش: <?php echo esc_html( $error['label'] ); ?> •
				زمان: <?php echo esc_html( wp_date( 'Y/m/d H:i', (int) $error['time'] ) ); ?> •
				نسخه در زمان خطا: <?php echo esc_html( $error['version'] ); ?>
			</p>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline-block">
				<?php wp_nonce_field( 'saiteban_action' ); ?>
				<input type="hidden" name="action" value="saiteban_action" />
				<input type="hidden" name="task" value="clear_error" />
				<button type="submit" class="button">پاک کردن این پیام</button>
			</form>
		</div>
	<?php endif; ?>

	<div class="sb-card">
		<h2>وضعیت</h2>
		<table class="widefat striped sb-table">
			<tbody>
				<?php foreach ( (array) $checks as $check ) : ?>
					<tr>
						<td style="width:34px"><?php echo ! empty( $check['ok'] ) ? '✅' : '⚠️'; ?></td>
						<td style="width:210px"><strong><?php echo esc_html( $check['label'] ); ?></strong></td>
						<td dir="auto"><?php echo esc_html( (string) $check['value'] ); ?></td>
						<td class="sb-muted" style="max-width:420px"><?php echo esc_html( (string) $check['hint'] ); ?></td>
					</tr>
				<?php endforeach; ?>
			</tbody>
		</table>
	</div>

	<div class="sb-card">
		<h2>آزمون اتصال</h2>
		<p class="sb-muted">یک دستگاه موقت می‌سازد و از بیرون با هر چهار مسیر یک درخواست امضاشده می‌فرستد. معلوم می‌شود کدام مسیر روی سایت شما باز است. دستگاه موقت بعد از آزمون پاک می‌شود.</p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-bottom:12px">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="run_selftest" />
			<button type="submit" class="button button-primary">اجرای آزمون اتصال</button>
		</form>

		<?php if ( is_array( $selftest ) ) : ?>
			<table class="widefat striped sb-table">
				<tbody>
					<?php foreach ( $selftest as $row ) : ?>
						<tr>
							<td style="width:34px"><?php echo ! empty( $row['ok'] ) ? '✅' : '❌'; ?></td>
							<td style="width:210px"><strong><?php echo esc_html( $row['step'] ); ?></strong></td>
							<td dir="auto" class="sb-muted"><?php echo esc_html( (string) $row['detail'] ); ?></td>
						</tr>
					<?php endforeach; ?>
				</tbody>
			</table>
		<?php endif; ?>
	</div>

	<div class="sb-card">
		<h2>ترمیم</h2>
		<p class="sb-muted">اگر صفحه اپ ۴۰۴ داد یا مسیرها ثبت نشده بودند، مسیرها را بازسازی کنید. این کار امن است و روی محتوای سایت اثری ندارد.</p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline-block;margin-inline-end:8px">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="rebuild_routes" />
			<button type="submit" class="button button-primary">بازسازی مسیرها</button>
		</form>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline-block">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="toggle_safe" />
			<input type="hidden" name="enable" value="<?php echo $safe ? 0 : 1; ?>" />
			<button type="submit" class="button"><?php echo $safe ? 'خاموش کردن حالت ایمن' : 'روشن کردن حالت ایمن'; ?></button>
		</form>

		<p class="sb-hint" style="margin-top:12px">
			<strong>حالت ایمن:</strong> فقط بخش عمومی اپ (صفحه /saiteban/ و درگاه اتصال) را خاموش می‌کند تا سایت بالا بماند.
			پیشخوان افزونه و تنظیمات همیشه کار می‌کند.
			<?php echo $safe ? '<br /><strong style="color:#b91c1c">اکنون روشن است.</strong>' : ''; ?>
		</p>
	</div>

	<div class="sb-card sb-card--muted">
		<h2>اگر سایت بالا نمی‌آید</h2>
		<ol class="sb-list sb-list--num">
			<li>در فایل‌منیجر هاست به <code>wp-content/plugins/</code> بروید.</li>
			<li>نام پوشه <code>saiteban</code> را موقتاً به <code>saiteban-off</code> تغییر دهید؛ سایت فوراً بالا می‌آید.</li>
			<li>نسخه تازه افزونه را بارگذاری کنید و پوشه را به نام قبلی برگردانید.</li>
			<li>اگر ایمیل مدیر سایت را دارید، پیام «بازیابی حالت» وردپرس هم یک لینک امن برای غیرفعال‌کردن افزونه می‌فرستد.</li>
		</ol>
	</div>
</div>
