<?php
/**
 * صفحه اتصال اپ.
 *
 * @package Siteban
 * @var array  $last_code
 * @var array  $devices
 * @var string $app_url
 * @var string $pair_url
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$has_code  = is_array( $last_code ) && ! empty( $last_code['code'] ) && (int) $last_code['expires'] > time();
$remaining = $has_code ? (int) $last_code['expires'] - time() : 0;
$mins      = (int) floor( $remaining / 60 );
$secs      = $remaining % 60;
$remaining_label = sprintf( '%d دقیقه و %02d ثانیه', $mins, $secs );

$scope_labels = array(
	'admin' => 'مدیر کامل (همه امکانات)',
	'write' => 'ویرایشگر (محتوا، سفارش، رسانه)',
	'read'  => 'فقط مشاهده',
);
?>
<div class="wrap sb-wrap">
	<h1 class="sb-title">
		<span class="sb-logo" aria-hidden="true">🛡</span>
		سایت‌بان
		<span class="sb-badge">نسخه <?php echo esc_html( SAITEBAN_VERSION ); ?></span>
	</h1>
	<p class="sb-lead">سایت وردپرس‌تان را از گوشی مدیریت کنید. اپ روی همین سایت اجرا می‌شود؛ هیچ سرور واسطی وجود ندارد و اطلاعات از سایت شما بیرون نمی‌رود.</p>

	<div class="sb-grid">
		<div class="sb-card sb-card--accent">
			<h2>۱. اپ را باز کنید</h2>
			<p>این آدرس را در مرورگر گوشی باز کنید و از منوی مرورگر «افزودن به صفحه اصلی» را بزنید تا اپ روی گوشی نصب شود.</p>

			<div class="sb-url-row">
				<input type="text" readonly value="<?php echo esc_attr( $app_url ); ?>" class="sb-input sb-url" id="sb-app-url" />
				<button type="button" class="button" data-copy="#sb-app-url">کپی</button>
				<a class="button button-primary" href="<?php echo esc_url( $app_url ); ?>" target="_blank" rel="noopener">باز کردن</a>
			</div>

			<?php if ( ! SB_App::pretty_permalinks() ) : ?>
				<p class="sb-warn">پیوندهای یکتا غیرفعال است. برای نصب کامل اپ، ساختار پیوند را در تنظیمات وردپرس فعال کنید.</p>
			<?php endif; ?>
		</div>

		<div class="sb-card">
			<h2>۲. اتصال با کد یک‌بارمصرف</h2>

			<?php if ( $has_code ) : ?>
				<div class="sb-pair">
					<div class="sb-qr" data-qr="<?php echo esc_attr( $pair_url ); ?>" id="sb-qr"></div>
					<div class="sb-pair-info">
						<p class="sb-label">کد اتصال</p>
						<div class="sb-code" id="sb-code"><?php echo esc_html( $last_code['code'] ); ?></div>
						<p class="sb-muted">دسترسی: <?php echo esc_html( $scope_labels[ $last_code['scope'] ] ?? $last_code['scope'] ); ?></p>
						<p class="sb-muted">اعتبار: <span id="sb-countdown" data-until="<?php echo esc_attr( $remaining ); ?>"><?php echo esc_html( $remaining_label ); ?></span></p>
						<p class="sb-muted">در اپ، دوربین را روی این کد بگیرید یا کد را دستی وارد کنید.</p>
					</div>
				</div>
			<?php else : ?>
				<p>یک کد بسازید، در اپ «اتصال به سایت» را بزنید و کد را وارد کنید (یا QR را اسکن کنید). کد فقط یک‌بار قابل استفاده است.</p>
			<?php endif; ?>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="sb-form">
				<?php wp_nonce_field( 'saiteban_action' ); ?>
				<input type="hidden" name="action" value="saiteban_action" />
				<input type="hidden" name="task" value="create_code" />

				<label class="sb-field">
					<span>سطح دسترسی این دستگاه</span>
					<select name="scope" class="sb-select">
						<option value="admin">مدیر کامل (همه امکانات)</option>
						<option value="write">ویرایشگر (محتوا، سفارش، رسانه)</option>
						<option value="read">فقط مشاهده</option>
					</select>
				</label>

				<button type="submit" class="button button-primary button-hero"><?php echo $has_code ? 'ساخت کد جدید' : 'ساخت کد اتصال'; ?></button>
			</form>
		</div>
	</div>

	<div class="sb-card">
		<h2>دستگاه‌های متصل</h2>

		<?php if ( empty( $devices ) ) : ?>
			<p class="sb-muted">هنوز هیچ دستگاهی متصل نشده است.</p>
		<?php else : ?>
			<table class="widefat striped sb-table">
				<thead>
					<tr>
						<th>دستگاه</th>
						<th>کاربر</th>
						<th>دسترسی</th>
						<th>آخرین فعالیت</th>
						<th>IP</th>
						<th></th>
					</tr>
				</thead>
				<tbody>
					<?php foreach ( $devices as $device ) : ?>
						<tr class="<?php echo $device['revoked'] ? 'sb-revoked' : ''; ?>">
							<td>
								<strong><?php echo esc_html( $device['name'] ); ?></strong>
								<?php if ( $device['platform'] ) : ?>
									<br /><span class="sb-muted"><?php echo esc_html( $device['platform'] ); ?></span>
								<?php endif; ?>
							</td>
							<td><?php echo esc_html( $device['user'] ); ?></td>
							<td><?php echo esc_html( $scope_labels[ $device['scope'] ] ?? $device['scope'] ); ?></td>
							<td><?php echo $device['last_seen'] ? esc_html( mysql2date( 'Y/m/d H:i', $device['last_seen'] ) ) : '—'; ?></td>
							<td><code><?php echo esc_html( $device['ip'] ); ?></code></td>
							<td>
								<?php if ( ! $device['revoked'] ) : ?>
									<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" onsubmit="return confirm('دسترسی این دستگاه قطع شود؟');">
										<?php wp_nonce_field( 'saiteban_action' ); ?>
										<input type="hidden" name="action" value="saiteban_action" />
										<input type="hidden" name="task" value="revoke_device" />
										<input type="hidden" name="device_id" value="<?php echo esc_attr( $device['id'] ); ?>" />
										<button type="submit" class="button button-link-delete">قطع دسترسی</button>
									</form>
								<?php else : ?>
									<span class="sb-muted">لغو شده</span>
								<?php endif; ?>
							</td>
						</tr>
					<?php endforeach; ?>
				</tbody>
			</table>
		<?php endif; ?>
	</div>

	<div class="sb-card sb-card--muted">
		<h2>چطور امن است؟</h2>
		<ul class="sb-list">
			<li>اپ هرگز رمز عبور وردپرس را نمی‌گیرد؛ فقط یک کلید مخصوص دستگاه دریافت می‌کند.</li>
			<li>همه درخواست‌ها با امضای HMAC و زمان‌بندی امضا می‌شوند تا قابل شنود یا تکرار نباشند.</li>
			<li>هر دستگاه سطح دسترسی جدا دارد و هر لحظه از همین صفحه قابل قطع است.</li>
			<li>اطلاعات فقط بین گوشی شما و سایت خودتان جابه‌جا می‌شود.</li>
		</ul>
	</div>
</div>
