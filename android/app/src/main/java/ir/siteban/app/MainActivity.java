package ir.siteban.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;
import android.widget.Toast;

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

	private WebView webView;
	private ProgressBar progress;
	private ValueCallback<Uri[]> filePathCallback;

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
		settings.setLoadWithOverviewMode(true);
		settings.setUseWideViewPort(true);
		settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

		// نشانه‌گذاری تا خود اپ بداند داخل APK اجرا می‌شود.
		settings.setUserAgentString(settings.getUserAgentString() + " SitebanApp/1.3.2");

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

			@Override
			public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
				Uri uri = request.getUrl();

				if (uri == null) {
					return false;
				}

				String origin = uri.getScheme() + "://" + uri.getHost();

				if (APP_ORIGIN.equals(origin)) {
					return false;
				}

				// لینک‌های بیرونی در مرورگر باز شوند.
				try {
					startActivity(new Intent(Intent.ACTION_VIEW, uri));
				} catch (ActivityNotFoundException error) {
					Toast.makeText(MainActivity.this, "برنامه‌ای برای باز کردن این لینک پیدا نشد.", Toast.LENGTH_SHORT).show();
				}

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

		if (savedInstanceState == null) {
			webView.loadUrl(APP_ORIGIN + "/index.html");
		} else {
			webView.restoreState(savedInstanceState);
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
		if (keyCode == KeyEvent.KEYCODE_BACK && webView != null && webView.canGoBack()) {
			webView.goBack();
			return true;
		}

		return super.onKeyDown(keyCode, event);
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
