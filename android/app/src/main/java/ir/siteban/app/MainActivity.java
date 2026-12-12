package ir.siteban.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.KeyguardManager;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import android.widget.Toast;
import android.content.pm.PackageManager;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * پوسته بومی سایت‌بان.
 *
 * فایل‌های اپ داخل APK هستند ولی از یک مبدأ https سرو می‌شوند
 * (appassets.androidplatform.net) تا WebCrypto، localStorage و
 * درخواست‌های امن به سایت کاربر کار کنند.
 */
public class MainActivity extends Activity {

	/** مبدأ داخلی که همه فایل‌های اپ از آن سرو می‌شوند. */
	private static final String APP_ORIGIN = "https://appassets.androidplatform.net";

	private static final int FILE_CHOOSER_REQUEST = 4021;
	private static final int DEVICE_CREDENTIAL_REQUEST = 4022;

	private WebView webView;
	private ProgressBar progress;
	private ValueCallback<Uri[]> filePathCallback;
	private String pendingBioId;

	/** مبدأ بیرونی که داخل همین WebView باز است (مثلاً پیشخوان وردپرس). */
	private String inAppOrigin;

	/**
	 * تنها مبدأ سایتی که کاربر به آن وصل شده است.
	 *
	 * پل بومی و آدرس‌های siteban://open فقط برای همین مبدأ پذیرفته می‌شوند؛
	 * این‌طور یک لینک ناشناس نمی‌تواند WebView را به سایت دیگری ببرد و
	 * پل بومی در دسترس صفحه‌ای بیرونی قرار بگیرد.
	 */
	private String allowedOrigin;

	private static final String PREFS = "siteban";
	private static final String PREF_ORIGIN = "site_origin";

	@SuppressLint("SetJavaScriptEnabled")
	@Override
	protected void onCreate(Bundle savedInstanceState) {
		super.onCreate(savedInstanceState);

		setContentView(R.layout.activity_main);

		webView = findViewById(R.id.web);
		progress = findViewById(R.id.progress);

		WebSettings settings = webView.getSettings();
		settings.setJavaScriptEnabled(true);
		settings.setDomStorageEnabled(true);
		settings.setDatabaseEnabled(true);
		settings.setAllowFileAccess(false);
		settings.setAllowContentAccess(true);
		settings.setMediaPlaybackRequiresUserGesture(false);
		settings.setSupportZoom(false);
		settings.setBuiltInZoomControls(false);
		settings.setDisplayZoomControls(false);
		// این دو تنظیم باعث می‌شدند WebView صفحه را با عرض پهن (~۹۸۰ پیکسل)
		// رندر کند؛ در نتیجه طرح ریسپانسیو از گوشی بیرون می‌زد و صفحه
		// بریده/جابه‌جا دیده می‌شد. با غیرفعال کردنشان، عرض صفحه دقیقاً
		// اندازه گوشی می‌شود.
		settings.setLoadWithOverviewMode(false);
		settings.setUseWideViewPort(false);

		// بزرگ‌نمایی متن سیستم نباید طرح را بشکند.
		try {
			settings.setTextZoom(100);
		} catch (Throwable ignored) {
			// روی نسخه‌های قدیمی بی‌اثر است.
		}
		settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

		// نشانه‌گذاری تا خود اپ بداند داخل APK اجرا می‌شود.
		settings.setUserAgentString(settings.getUserAgentString() + " SitebanApp/2.9.0");

		// پل بومی برای اثر انگشت/چهره (WebView خودش WebAuthn ندارد).
		webView.addJavascriptInterface(new NativeBridge(), "SitebanNative");

		// دانلود فایل (مثل APK نسخه تازه) به مدیر دانلود سیستم سپرده می‌شود.
		// قبلاً WebView خودش دانلود را رها می‌کرد و فایل نیمه‌کاره ذخیره
		// می‌شد؛ همان چیزی که نصب را در «در حال نصب» گیر می‌انداخت.
		webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
			try {
				String fileName = android.webkit.URLUtil.guessFileName(url, contentDisposition, mimeType);
				DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
				request.setMimeType(mimeType != null && !mimeType.isEmpty()
					? mimeType
					: "application/vnd.android.package-archive");
				request.addRequestHeader("User-Agent", userAgent);
				request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
				request.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, fileName);

				DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);

				if (manager != null) {
					manager.enqueue(request);
					Toast.makeText(MainActivity.this, "دانلود آغاز شد؛ پس از پایان، فایل را نصب کنید.", Toast.LENGTH_LONG).show();
					return;
				}
			} catch (Exception error) {
				// ادامه با مرورگر
			}

			openExternal(Uri.parse(url));
		});

		webView.setBackgroundColor(0xFF0F172A);
		webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

		webView.setWebViewClient(new WebViewClient() {
			@Override
			public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
				Uri uri = request.getUrl();

				if (uri != null && APP_ORIGIN.equals(uri.getScheme() + "://" + uri.getHost())) {
					return serveAsset(uri);
				}

				return null;
			}

			/**
			 * اندروید ۵ و ۶ و ۷ این نسخه را صدا می‌زنند، نه نسخه WebResourceRequest.
			 * بدون این، لینک پیشخوان روی گوشی‌های قدیمی داخل مرورگر باز می‌شد.
			 */
			@Override
			public boolean shouldOverrideUrlLoading(WebView view, String url) {
				if (url == null) {
					return false;
				}

				return handleNavigation(view, Uri.parse(url));
			}

			@Override
			public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
				Uri uri = request.getUrl();

				if (uri == null) {
					return false;
				}

				return handleNavigation(view, uri);
			}

			/**
			 * تصمیم درباره باز کردن آدرس.
			 *
			 * @param view نمای وب.
			 * @param uri  آدرس.
			 * @return درست اگر خودمان مدیریت کردیم.
			 */
			private boolean handleNavigation(WebView view, Uri uri) {

				// درخواست اپ برای باز کردن پیشخوان در همین پنجره.
				if ("siteban".equals(uri.getScheme()) && "open".equals(uri.getHost())) {
					String target = uri.getQueryParameter("url");

					if (target != null && (target.startsWith("https://") || target.startsWith("http://"))) {
						Uri parsed = Uri.parse(target);
						String origin = parsed.getScheme() + "://" + parsed.getHost();

						// فقط سایت متصل و فقط روی https داخل اپ باز می‌شود؛
						// بقیه لینک‌ها در مرورگر باز می‌شوند.
						if ("https".equals(parsed.getScheme()) && isAllowedOrigin(origin)) {
							inAppOrigin = origin;
							view.loadUrl(target);
							return true;
						}

						openExternal(parsed);
						return true;
					}

					return true;
				}

				String origin = uri.getScheme() + "://" + uri.getHost();

				if (APP_ORIGIN.equals(origin)) {
					return false;
				}

				// وقتی داخل پیشخوان سایت هستیم، لینک‌های همان سایت هم در اپ بمانند.
				if (inAppOrigin != null && inAppOrigin.equals(origin)) {
					return false;
				}

				// لینک‌های بیرونی در مرورگر باز شوند.
				openExternal(uri);

				return true;
			}
		});

		webView.setWebChromeClient(new WebChromeClient() {
			@Override
			public void onProgressChanged(WebView view, int newProgress) {
				progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
				progress.setProgress(newProgress);
			}

			@Override
			public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
				if (filePathCallback != null) {
					filePathCallback.onReceiveValue(null);
				}

				filePathCallback = callback;

				Intent picker = new Intent(Intent.ACTION_GET_CONTENT);
				picker.addCategory(Intent.CATEGORY_OPENABLE);
				picker.setType("image/*");
				picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false);

				try {
					startActivityForResult(Intent.createChooser(picker, "انتخاب تصویر"), FILE_CHOOSER_REQUEST);
					return true;
				} catch (ActivityNotFoundException error) {
					filePathCallback = null;
					return false;
				}
			}
		});

		allowedOrigin = getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_ORIGIN, null);

		if (savedInstanceState == null) {
			webView.loadUrl(APP_ORIGIN + "/index.html");
		} else {
			webView.restoreState(savedInstanceState);
		}
	}

	/**
	 * آیا این مبدأ همان سایت متصل است.
	 *
	 * @param origin مبدأ به شکل https://example.com
	 * @return درست اگر مجاز باشد.
	 */
	private boolean isAllowedOrigin(String origin) {
		if (origin == null || APP_ORIGIN.equals(origin)) {
			return true;
		}

		if (allowedOrigin == null || allowedOrigin.isEmpty()) {
			return false;
		}

		return allowedOrigin.equalsIgnoreCase(origin) || inAppOrigin != null && inAppOrigin.equalsIgnoreCase(origin);
	}

	/**
	 * باز کردن لینک در مرورگر پیش‌فرض.
	 *
	 * @param uri آدرس.
	 */
	private void openExternal(Uri uri) {
		try {
			startActivity(new Intent(Intent.ACTION_VIEW, uri));
		} catch (ActivityNotFoundException error) {
			Toast.makeText(MainActivity.this, "برنامه‌ای برای باز کردن این لینک پیدا نشد.", Toast.LENGTH_SHORT).show();
		}
	}

	/**
	 * آیا دستگاه امکان تأیید با اثر انگشت/چهره دارد.
	 *
	 * @return درست یا نادرست.
	 */
	private boolean deviceSupportsBiometric() {
		PackageManager pm = getPackageManager();

		boolean hardware = pm.hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)
			|| (Build.VERSION.SDK_INT >= 29 && pm.hasSystemFeature(PackageManager.FEATURE_FACE))
			|| (Build.VERSION.SDK_INT >= 29 && pm.hasSystemFeature(PackageManager.FEATURE_IRIS));

		KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);

		if (keyguard == null) {
			return false;
		}

		boolean secure = Build.VERSION.SDK_INT >= 23 ? keyguard.isDeviceSecure() : keyguard.isKeyguardSecure();

		// حتی اگر حسگر نباشد، تأیید با قفل صفحه گوشی هم پذیرفته است.
		if (!hardware) {
			return secure;
		}

		if (!secure) {
			return false;
		}

		if (Build.VERSION.SDK_INT >= 28) {
			// روی برخی ROMها حسگر هست ولی ثبت نشده؛ همین بررسی جلوی
			// باز شدن پنجره‌ای که همیشه خطا می‌دهد را می‌گیرد.
			return BioPrompt.isAvailable(this);
		}

		return true;
	}

	/**
	 * نمایش پنجره تأیید اثر انگشت/چهره.
	 *
	 * @param id شناسه درخواست برای برگرداندن پاسخ به جاوااسکریپت.
	 */
	private void startBiometric(final String id) {
		if (!deviceSupportsBiometric()) {
			sendBioResult(id, false, "این دستگاه اثر انگشت یا قفل صفحه فعال ندارد.");
			return;
		}

		if (Build.VERSION.SDK_INT >= 28) {
			BioPrompt.show(this, new BioPrompt.Callback() {
				@Override
				public void done(boolean ok, String message) {
					// پنجره باز نشد: با قفل صفحه سیستم ادامه بده تا کاربر گیر نکند.
					if (!ok && "FALLBACK".equals(message)) {
						confirmWithDeviceLock(id);
						return;
					}

					sendBioResult(id, ok, message);
				}
			});
			return;
		}

		// اندروید قدیمی‌تر: تأیید با رمز/الگوی خود دستگاه.
		confirmWithDeviceLock(id);
	}

	/**
	 * تأیید با قفل صفحه گوشی (رمز/الگو/اثر انگشت سیستم).
	 * این مسیر روی همه گوشی‌ها کار می‌کند و پشتیبان اثر انگشت است.
	 *
	 * @param id شناسه درخواست.
	 */
	private void confirmWithDeviceLock(String id) {
		try {
			KeyguardManager keyguard = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);

			if (keyguard == null) {
				sendBioResult(id, false, "قفل صفحه گوشی در دسترس نیست.");
				return;
			}

			Intent intent = keyguard.createConfirmDeviceCredentialIntent("سایت‌بان", "برای ورود تأیید کنید");

			if (intent == null) {
				sendBioResult(id, false, "برای استفاده از اثر انگشت، اول قفل صفحه گوشی را روشن کنید.");
				return;
			}

			pendingBioId = id;
			startActivityForResult(intent, DEVICE_CREDENTIAL_REQUEST);
		} catch (Exception error) {
			sendBioResult(id, false, "تأیید انجام نشد.");
		}
	}

	/**
	 * برگرداندن نتیجه تأیید به جاوااسکریپت.
	 *
	 * @param id شناسه.
	 * @param ok نتیجه.
	 * @param message پیام.
	 */
	private void sendBioResult(String id, boolean ok, String message) {
		if (webView == null || id == null) {
			return;
		}

		String safeMessage = message == null ? "" : message.replace("\\", " ").replace("'", " ").replace("\n", " ");
		String script = "window.__sbBioResult && window.__sbBioResult('"
			+ id.replace("'", "")
			+ "', "
			+ (ok ? "true" : "false")
			+ ", '"
			+ safeMessage
			+ "')";

		webView.post(() -> {
			try {
				webView.evaluateJavascript(script, null);
			} catch (Exception error) {
				// نادیده
			}
		});
	}

	/**
	 * پل جاوااسکریپت برای اپ.
	 */
	public class NativeBridge {

		/**
		 * ثبت مبدأ سایت متصل.
		 *
		 * اپ در شروع کار آدرس سایت را می‌فرستد؛ از آن به بعد فقط همین دامنه
		 * داخل برنامه باز می‌شود و بقیه لینک‌ها به مرورگر می‌روند.
		 *
		 * @param url آدرس کامل سایت.
		 */
		@JavascriptInterface
		public void setOrigin(String url) {
			if (url == null) {
				return;
			}

			try {
				Uri parsed = Uri.parse(url);
				String origin = parsed.getScheme() + "://" + parsed.getHost();

				if (!"https".equals(parsed.getScheme()) || parsed.getHost() == null) {
					return;
				}

				allowedOrigin = origin;
				getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(PREF_ORIGIN, origin).apply();
			} catch (Exception error) {
				// نادیده؛ فقط محدودیت اضافه نمی‌شود.
			}
		}

		/**
		 * آیا اثر انگشت/چهره در دسترس است.
		 *
		 * @return "1" یا "0".
		 */
		@JavascriptInterface
		public String hasBiometric() {
			return deviceSupportsBiometric() ? "1" : "0";
		}

		/**
		 * درخواست تأیید.
		 *
		 * @param id شناسه درخواست.
		 */
		@JavascriptInterface
		public void prompt(String id) {
			final String requestId = id;

			runOnUiThread(() -> startBiometric(requestId));
		}

		/**
		 * باز کردن تنظیمات اثر انگشت سیستم.
		 */
		@JavascriptInterface
		public void openSettings() {
			runOnUiThread(() -> {
				try {
					Intent intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
					startActivity(intent);
				} catch (Exception error) {
					// نادیده
				}
			});
		}

		/**
		 * نسخه اپ.
		 *
		 * @return نسخه.
		 */
		@JavascriptInterface
		public String version() {
			return "2.9.0";
		}
	}

	/**
	 * سرو کردن فایل‌های assets/www با نوع محتوای درست.
	 *
	 * @param uri آدرس درخواستی.
	 * @return پاسخ یا null.
	 */
	private WebResourceResponse serveAsset(Uri uri) {
		String path = uri.getPath();

		if (path == null || path.isEmpty() || "/".equals(path)) {
			path = "/index.html";
		}

		// مسیرهای بدون پسوند به index.html هدایت می‌شوند (رفتار SPA).
		if (!path.matches(".*\\.[A-Za-z0-9]{2,5}$")) {
			path = "/index.html";
		}

		if (path.contains("..")) {
			return emptyResponse(403, "Forbidden");
		}

		String assetPath = "www" + path;

		try {
			InputStream stream = getAssets().open(assetPath);
			Map<String, String> headers = new HashMap<>();
			headers.put("Cache-Control", "no-cache");

			return new WebResourceResponse(mimeFor(path), "UTF-8", 200, "OK", headers, stream);
		} catch (IOException error) {
			return emptyResponse(404, "Not found");
		}
	}

	/**
	 * نوع محتوا بر اساس پسوند.
	 *
	 * @param path مسیر.
	 * @return MIME.
	 */
	private String mimeFor(String path) {
		String lower = path.toLowerCase(Locale.US);

		if (lower.endsWith(".html")) {
			return "text/html";
		}
		if (lower.endsWith(".js")) {
			return "application/javascript";
		}
		if (lower.endsWith(".css")) {
			return "text/css";
		}
		if (lower.endsWith(".json") || lower.endsWith(".webmanifest")) {
			return "application/manifest+json";
		}
		if (lower.endsWith(".png")) {
			return "image/png";
		}
		if (lower.endsWith(".svg")) {
			return "image/svg+xml";
		}
		if (lower.endsWith(".ico")) {
			return "image/x-icon";
		}
		if (lower.endsWith(".woff2")) {
			return "font/woff2";
		}

		return "application/octet-stream";
	}

	/**
	 * پاسخ خالی با کد وضعیت.
	 *
	 * @param status کد.
	 * @param message متن.
	 * @return پاسخ.
	 */
	private WebResourceResponse emptyResponse(int status, String message) {
		return new WebResourceResponse(
			"text/plain",
			"UTF-8",
			status,
			message,
			new HashMap<String, String>(),
			new ByteArrayInputStream(new byte[0])
		);
	}

	@Override
	protected void onActivityResult(int requestCode, int resultCode, Intent data) {
		if (requestCode == DEVICE_CREDENTIAL_REQUEST) {
			String id = pendingBioId;
			pendingBioId = null;

			if (id != null) {
				if (resultCode == RESULT_OK) {
					sendBioResult(id, true, "");
				} else {
					sendBioResult(id, false, "لغو شد.");
				}
			}

			return;
		}

		if (requestCode == FILE_CHOOSER_REQUEST) {
			if (filePathCallback != null) {
				Uri[] results = null;

				if (resultCode == RESULT_OK && data != null && data.getData() != null) {
					results = new Uri[] { data.getData() };
				}

				filePathCallback.onReceiveValue(results);
				filePathCallback = null;
			}

			return;
		}

		super.onActivityResult(requestCode, resultCode, data);
	}

	@Override
	public boolean onKeyDown(int keyCode, KeyEvent event) {
		if (keyCode != KeyEvent.KEYCODE_BACK || webView == null) {
			return super.onKeyDown(keyCode, event);
		}

		// اول از صفحه می‌پرسیم آیا پنجره‌ای (انتخاب تصویر، بلوک، تنظیمات)
		// باز است. اگر بود، همان بسته می‌شود و کاربر از نوشته بیرون نمی‌افتد.
		webView.evaluateJavascript(
			"(function(){try{return window.__sbHardwareBack?window.__sbHardwareBack():'0';}catch(e){return '0';}})()",
			value -> {
				if (value == null || !value.contains("1")) {
					if (webView.canGoBack()) {
						webView.goBack();
					} else {
						finish();
					}
				}
			}
		);

		return true;
	}

	@Override
	protected void onSaveInstanceState(Bundle outState) {
		super.onSaveInstanceState(outState);

		if (webView != null) {
			webView.saveState(outState);
		}
	}

	@Override
	protected void onDestroy() {
		if (webView != null) {
			webView.destroy();
		}

		super.onDestroy();
	}
}
