package ir.siteban.app;

import android.app.Activity;
import android.os.CancellationSignal;

import android.hardware.biometrics.BiometricPrompt;

/**
 * پنجره اثر انگشت/چهره اندروید ۹ و بالاتر.
 *
 * کلاس عمداً جداست: اگر BiometricPrompt مستقیم در MainActivity باشد،
 * روی اندروید ۵ تا ۸ هنگام بارگذاری کلاس به کلاس ناموجود برمی‌خورد.
 * این‌جا فقط وقتی سیستم‌عامل ۲۸ یا بالاتر است ساخته می‌شود.
 */
final class BioPrompt {

	/** پاسخ‌دهنده نتیجه. */
	interface Callback {
		void done(boolean ok, String message);
	}

	private BioPrompt() {
	}

	/**
	 * نمایش پنجره تأیید.
	 *
	 * @param activity فعالیت.
	 * @param callback پاسخ‌دهنده.
	 */
	static void show(Activity activity, final Callback callback) {
		final CancellationSignal signal = new CancellationSignal();

		try {
			BiometricPrompt prompt = new BiometricPrompt.Builder(activity)
				.setTitle("سایت‌بان")
				.setSubtitle("برای ورود، اثر انگشت یا چهره را تأیید کنید")
				.setNegativeButton("رمز", activity.getMainExecutor(), (dialog, which) -> callback.done(false, "لغو شد."))
				.build();

			prompt.authenticate(signal, activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
				@Override
				public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
					callback.done(true, "");
				}

				@Override
				public void onAuthenticationError(int code, CharSequence message) {
					callback.done(false, message != null ? message.toString() : "تأیید انجام نشد.");
				}
			});
		} catch (Exception error) {
			callback.done(false, "پنجره اثر انگشت باز نشد.");
		}
	}
}
