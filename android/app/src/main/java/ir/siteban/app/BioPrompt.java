package ir.siteban.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;

/**
 * پنجره اثر انگشت/چهره اندروید ۹ و بالاتر.
 *
 * چرا این کلاس جداست؟
 * اگر BiometricPrompt مستقیم در MainActivity باشد، روی اندروید ۵ تا ۸
 * هنگام بارگذاری کلاس به کلاس ناموجود برمی‌خورد. این‌جا فقط وقتی
 * سیستم‌عامل ۲۸ یا بالاتر است ساخته می‌شود.
 *
 * چرا چند روش؟
 * روی خیلی از گوشی‌ها (خصوصاً شیائومی و گوشی‌هایی که فقط چهره دارند)
 * پنجره پیش‌فرض با خطا برمی‌گردد و صفحه قفل باز نمی‌شود. اینجا به ترتیب:
 *   ۱. اثر انگشت/چهره با امکان تأیید قفل صفحه (اندروید ۱۱+)
 *   ۲. اثر انگشت/چهره + تأیید قفل صفحه (اندروید ۹ و ۱۰)
 *   ۳. اگر هر دو شکست خوردند، خود قفل صفحه سیستم
 * تا کاربر در هر حالتی بتواند وارد شود.
 */
final class BioPrompt {

	/** پاسخ‌دهنده نتیجه. */
	interface Callback {
		void done(boolean ok, String message);
	}

	/** مقادیر ثابت تا به کلاس Authenticators (اندروید ۱۱) وابسته نباشیم. */
	private static final int AUTH_BIOMETRIC_WEAK = 0x00FF;
	private static final int AUTH_DEVICE_CREDENTIAL = 0x8000;

	private BioPrompt() {
	}

	/**
	 * آیا سیستم تأیید زیست‌سنجی در دسترس دارد.
	 *
	 * @param activity فعالیت.
	 * @return درست یا نادرست.
	 */
	static boolean isAvailable(Activity activity) {
		if (Build.VERSION.SDK_INT >= 29) {
			try {
				BiometricManager manager = activity.getSystemService(BiometricManager.class);

				if (manager != null) {
					int result = Build.VERSION.SDK_INT >= 30
						? manager.canAuthenticate(AUTH_BIOMETRIC_WEAK | AUTH_DEVICE_CREDENTIAL)
						: manager.canAuthenticate();

					return result == BiometricManager.BIOMETRIC_SUCCESS;
				}
			} catch (Throwable ignored) {
				// روی برخی ROMها این API خطا می‌دهد؛ پایین‌تر بررسی می‌کنیم.
			}
		}

		KeyguardManager keyguard = (KeyguardManager) activity.getSystemService(Activity.KEYGUARD_SERVICE);

		return keyguard != null && (Build.VERSION.SDK_INT >= 23 ? keyguard.isDeviceSecure() : keyguard.isKeyguardSecure());
	}

	/**
	 * نمایش پنجره تأیید.
	 *
	 * @param activity فعالیت.
	 * @param callback پاسخ‌دهنده.
	 * @return درست اگر پنجره باز شد.
	 */
	static boolean show(final Activity activity, final Callback callback) {
		KeyguardManager keyguard = (KeyguardManager) activity.getSystemService(Activity.KEYGUARD_SERVICE);

		boolean canUsePrompt = keyguard != null
			&& (Build.VERSION.SDK_INT >= 23 ? keyguard.isDeviceSecure() : keyguard.isKeyguardSecure());

		if (!canUsePrompt) {
			callback.done(false, "برای اثر انگشت، اول قفل صفحه گوشی را روشن کنید.");
			return false;
		}

		CancellationSignal signal = new CancellationSignal();

		try {
			BiometricPrompt.Builder builder = new BiometricPrompt.Builder(activity)
				.setTitle("سایت‌بان")
				.setSubtitle("برای ورود، اثر انگشت یا چهره را تأیید کنید");

			if (Build.VERSION.SDK_INT >= 30) {
				// از اندروید ۱۱ می‌توان هر دو را با هم خواست؛ دکمه منفی
				// در این حالت مجاز نیست و خطا می‌دهد.
				builder.setAllowedAuthenticators(AUTH_BIOMETRIC_WEAK | AUTH_DEVICE_CREDENTIAL);
			} else {
				builder.setDeviceCredentialAllowed(true);
			}

			BiometricPrompt prompt = builder.build();

			prompt.authenticate(signal, activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
				@Override
				public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
					callback.done(true, "");
				}

				@Override
				public void onAuthenticationError(int code, CharSequence message) {
					callback.done(false, describe(code, message));
				}
			});

			return true;
		} catch (Throwable error) {
			// پنجره باز نشد؛ در MainActivity با قفل صفحه سیستم ادامه می‌دهیم.
			callback.done(false, "FALLBACK");
			return false;
		}
	}

	/**
	 * پیام فارسی برای کد خطای سیستم.
	 *
	 * @param code    کد.
	 * @param message پیام سیستم.
	 * @return متن.
	 */
	private static String describe(int code, CharSequence message) {
		switch (code) {
			case BiometricPrompt.BIOMETRIC_ERROR_HW_UNAVAILABLE:
				return "حسگر اثر انگشت فعلاً در دسترس نیست.";
			case BiometricPrompt.BIOMETRIC_ERROR_NONE_ENROLLED:
				return "اثر انگشت یا چهره روی گوشی ثبت نشده است.";
			case BiometricPrompt.BIOMETRIC_ERROR_NO_HARDWARE:
				return "این گوشی حسگر اثر انگشت ندارد.";
			case BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED:
				return "لغو شد.";
			case BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT:
				return "به‌خاطر تلاش‌های زیاد، اثر انگشت موقتاً قفل شده است.";
			default:
				if (Build.VERSION.SDK_INT >= 29 && code == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT) {
					return "اثر انگشت قفل شده است؛ با رمز گوشی وارد شوید.";
				}

				return message != null && message.length() > 0 ? message.toString() : "تأیید انجام نشد.";
		}
	}
}
