<?php
/**
 * صفحه اتصال اپ.
 *
 * @package Siteban
 * @var array  $last_code
 * @var array  $devices
 * @var string $app_url
 * @var string $pair_url
 * @var string $connect_url
 * @var array  $apk
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

$has_code  = is_array( $last_code ) && ! empty( $last_code['code'] ) && (int) $last_code['expires'] > time();
$connect_url       = $has_code ? SB_App::connect_url( $last_code['code'] ) : '';
$standalone_pair_url = $has_code ? SB_App::standalone_connect_url( $last_code['code'] ) : '';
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
			<h2>۱. اپ اندروید را نصب کنید</h2>

			<?php if ( ! empty( $apk['available'] ) ) : ?>
				<p>فایل APK داخل همین افزونه است و از دامنه خود سایت شما دانلود می‌شود؛ لینک گیت‌هاب لازم نیست.</p>

				<div class="sb-url-row">
					<input type="text" readonly value="<?php echo esc_attr( $apk['url'] ); ?>" class="sb-input sb-url" id="sb-apk-url" dir="ltr" />
					<button type="button" class="button" data-copy="#sb-apk-url">کپی</button>
					<a class="button button-primary" href="<?php echo esc_url( $apk['url'] ); ?>">دانلود APK</a>
				</div>

				<p class="sb-muted">
					نسخه <?php echo esc_html( $apk['version'] ); ?> —
					<?php echo esc_html( size_format( (int) $apk['size'], 1 ) ); ?>
					<?php if ( ! empty( $apk['sha256'] ) ) : ?>
						<br /><span class="sb-hint" dir="ltr">SHA-256: <?php echo esc_html( $apk['sha256'] ); ?></span>
					<?php endif; ?>
				</p>

				<p class="sb-hint">
					<a href="<?php echo esc_url( SB_App::apk_versioned_url() ); ?>">دانلود با نام نسخه‌دار</a>
					(اگر نصب گیر کرد، این لینک را بزنید؛ نامش با هر نسخه عوض می‌شود و مرورگر فایل قدیمی را از کش نمی‌دهد.)
				</p>

				<p class="sb-hint">
					اگر لینک بالا باز نشد (بعضی هاست‌ها دانلود فایل .apk را می‌بندند)، از این مسیرها بگیرید:
					<a href="<?php echo esc_url( wp_nonce_url( admin_url( 'admin-post.php?action=saiteban_apk' ), 'saiteban_apk' ) ); ?>">دانلود از پیشخوان</a>
					<?php if ( SB_App::apk_pretty_url() ) : ?>
						• <a href="<?php echo esc_url( SB_App::apk_pretty_url() ); ?>">لینک کوتاه</a>
					<?php endif; ?>
				</p>

				<details class="sb-details">
					<summary>نصب نشد یا روی «در حال نصب» ماند؟</summary>
					<ol class="sb-list sb-list--num">
						<li>اول اندازه فایل را در فایل‌منیجر ببینید؛ باید <?php echo esc_html( size_format( (int) $apk['size'], 1 ) ); ?> باشد. کمتر بود، دوباره دانلود کنید.</li>
						<li>اجازه «نصب برنامه‌های ناشناس» را به همان برنامه‌ای بدهید که APK را باز می‌کند (فایل‌منیجر یا مرورگر).</li>
						<li>اگر گوشی شیائومی است: تنظیمات → تنظیمات اضافه → Developer options → «بهینه‌سازی MIUI» را خاموش و گوشی را ری‌استارت کنید.</li>
						<li>اگر صفحه نصب روی اسکن Play Protect ماند، یک بار حالت هواپیما را روشن کنید و نصب را بزنید.</li>
						<li>نسخه قبلی سایت‌بان را حذف کنید و دوباره نصب کنید.</li>
					</ol>
				</details>
			<?php else : ?>
				<p>در این بسته فایل APK نیست. نسخه کامل افزونه را از صفحه انتشار دانلود کنید تا اپ همراه آن بیاید.</p>
			<?php endif; ?>
		</div>

		<div class="sb-card">
			<h2>یا اپ را در مرورگر باز کنید</h2>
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
			<h2>۲. اتصال برنامه به پیشخوان</h2>

			<?php if ( $has_code ) : ?>
				<p class="sb-label">آدرس اتصال</p>
				<div class="sb-url-row">
					<input type="text" readonly value="<?php echo esc_attr( $connect_url ); ?>" class="sb-input sb-url" id="sb-connect-url" dir="ltr" />
					<button type="button" class="button button-primary" data-copy="#sb-connect-url">کپی آدرس اتصال</button>
				</div>
				<p class="sb-hint">این آدرس را در برنامه، داخل کادر «آدرس سایت» بچسبانید. آدرس سایت و کد اتصال هر دو با هم منتقل می‌شوند؛ لازم نیست چیزی تایپ کنید. اگر با دوربین گوشی باز شود، اپ مستقیم وصل می‌شود.</p>

				<?php if ( $standalone_pair_url ) : ?>
					<p class="sb-label" style="margin-top:14px">آدرس اتصال برای اپ نصب‌شده روی گوشی</p>
					<div class="sb-url-row">
						<input type="text" readonly value="<?php echo esc_attr( $standalone_pair_url ); ?>" class="sb-input sb-url" id="sb-connect-standalone" dir="ltr" />
						<button type="button" class="button" data-copy="#sb-connect-standalone">کپی</button>
					</div>
				<?php endif; ?>

				<p class="sb-label" style="margin-top:16px">کد اتصال</p>
				<div class="sb-code" id="sb-code"><?php echo esc_html( $last_code['code'] ); ?></div>
				<p class="sb-muted">دسترسی: <?php echo esc_html( $scope_labels[ $last_code['scope'] ] ?? $last_code['scope'] ); ?></p>
				<p class="sb-muted">اعتبار: <span id="sb-countdown" data-until="<?php echo esc_attr( $remaining ); ?>"><?php echo esc_html( $remaining_label ); ?></span></p>
				<p class="sb-muted" style="margin-bottom:12px">کد فقط یک‌بار مصرف می‌شود. یکی از راه‌های زیر را انتخاب کنید.</p>

				<div class="sb-qr-pair">
					<div class="sb-qr-box">
						<div class="sb-qr" data-qr="<?php echo esc_attr( $pair_url ); ?>"></div>
						<strong>اپ روی همین سایت</strong>
						<span class="sb-muted">بدون نصب؛ از مرورگر باز می‌شود</span>
					</div>

					<?php if ( $standalone_url ) : ?>
						<div class="sb-qr-box">
							<div class="sb-qr" data-qr="<?php echo esc_attr( $standalone_url ); ?>"></div>
							<strong>اپ نصب‌شده روی گوشی</strong>
							<span class="sb-muted">از آدرس مستقل اپ</span>
						</div>
					<?php else : ?>
						<div class="sb-qr-box sb-qr-box--empty">
							<div class="sb-qr-placeholder">📱</div>
							<strong>اپ نصب‌شده روی گوشی</strong>
							<span class="sb-muted">آدرس اپ مستقل را در تنظیمات وارد کنید تا QR آن هم ساخته شود.</span>
						</div>
					<?php endif; ?>
				</div>
			<?php else : ?>
				<p>روی «ساخت آدرس اتصال» بزنید. یک آدرس ساخته می‌شود که هم آدرس سایت و هم کد اتصال را دارد؛ همان را در برنامه بچسبانید. آدرس فقط یک‌بار قابل استفاده است و تا ۱ ساعت معتبر می‌ماند.</p>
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

				<button type="submit" class="button button-primary button-hero"><?php echo $has_code ? 'ساخت آدرس اتصال جدید' : 'ساخت آدرس اتصال'; ?></button>
			</form>
		</div>
	</div>

	<div class="sb-card">
		<h2>دستگاه‌های متصل</h2>

		<?php if ( ! empty( $devices ) ) : ?>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-bottom:10px" onsubmit="return confirm('نشست‌هایی که هیچ‌وقت استفاده نشده‌اند بسته شوند؟');">
				<?php wp_nonce_field( 'saiteban_action' ); ?>
				<input type="hidden" name="action" value="saiteban_action" />
				<input type="hidden" name="task" value="cleanup_devices" />
				<button type="submit" class="button">بستن نشست‌های تکراری استفاده‌نشده</button>
			</form>
		<?php endif; ?>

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

	<div class="sb-card">
		<h2>اپ مستقل روی گوشی</h2>
		<p class="sb-muted">اگر اپ را جدا از سایت میزبانی می‌کنید (مثلاً GitHub Pages)، آدرسش را اینجا بگذارید تا QR «اپ نصب‌شده» هم ساخته شود. اگر خالی باشد، فقط اپ روی همین سایت ارائه می‌شود.</p>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<?php wp_nonce_field( 'saiteban_action' ); ?>
			<input type="hidden" name="action" value="saiteban_action" />
			<input type="hidden" name="task" value="save_settings" />

			<label class="sb-field">
				<span>آدرس اپ مستقل</span>
				<input type="url" class="sb-input sb-url" name="standalone_app_url" dir="ltr" placeholder="https://username.github.io/saiteban/" value="<?php echo esc_attr( SB_Settings::get( 'standalone_app_url', '' ) ); ?>" />
			</label>

			<label class="sb-field">
				<span>دامنه‌های مجاز اتصال (CORS)</span>
				<textarea class="sb-input sb-url" name="cors_origins" rows="3" dir="ltr" placeholder="https://username.github.io"><?php echo esc_textarea( implode( "\n", (array) SB_Settings::get( 'cors_origins', array() ) ) ); ?></textarea>
				<em class="sb-hint">هر خط یک آدرس کامل مبدأ، بدون مسیر. خالی = همه دامنه‌ها مجاز (احراز هویت با کلید دستگاه انجام می‌شود).</em>
			</label>

			<button type="submit" class="button">ذخیره</button>
		</form>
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
