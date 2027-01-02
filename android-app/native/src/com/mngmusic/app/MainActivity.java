package com.mngmusic.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {

    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;
    private static final int CURRENT_VERSION_CODE = 3;
    private static final String PREFS_NAME = "mng_app_prefs";
    private static final String PREF_LAST_VERSION_CODE = "last_version_code";

    private String baseUrl;
    private String baseHost;
    private WebView webView;
    private ProgressBar progressBar;
    private View splashOverlay;
    private View errorOverlay;
    private TextView errorMessageView;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean splashDismissed = false;
    private boolean updatePromptShown = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable updateCheckRunnable;
    private Runnable splashTimeoutRunnable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(Color.parseColor("#07080b"));
        getWindow().setNavigationBarColor(Color.parseColor("#07080b"));

        baseUrl = getString(R.string.app_base_url).replaceAll("/+$", "");
        Uri parsedBase = Uri.parse(baseUrl);
        baseHost = parsedBase.getHost() != null ? parsedBase.getHost().toLowerCase() : "";

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#07080b"));

        // WebView
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07080b"));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Slim Champagne Gold Progress Bar at top
        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        GradientDrawable bgTrack = new GradientDrawable();
        bgTrack.setColor(Color.TRANSPARENT);
        GradientDrawable goldFill = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor("#d8b268"), Color.parseColor("#f0d395")});
        LayerDrawable layerDrawable = new LayerDrawable(new android.graphics.drawable.Drawable[]{
                bgTrack,
                new ClipDrawable(goldFill, Gravity.LEFT, ClipDrawable.HORIZONTAL)
        });
        layerDrawable.setId(0, android.R.id.background);
        layerDrawable.setId(1, android.R.id.progress);
        progressBar.setProgressDrawable(layerDrawable);
        progressBar.setVisibility(View.GONE);
        FrameLayout.LayoutParams pbParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3), Gravity.TOP);
        root.addView(progressBar, pbParams);

        // Branded Splash Overlay
        splashOverlay = buildSplashOverlay();
        root.addView(splashOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Offline / Error Overlay
        errorOverlay = buildErrorOverlay();
        errorOverlay.setVisibility(View.GONE);
        root.addView(errorOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        configureWebView();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
            dismissSplashSoon();
        } else if (isNetworkAvailable()) {
            webView.loadUrl(baseUrl);
        } else {
            showOfflineError("No internet connection detected. Connect to mobile data or Wi-Fi and tap Retry.");
        }

        // Defer background update check so startup bandwidth goes 100% to loading the homepage
        updateCheckRunnable = new Runnable() {
            @Override
            public void run() {
                checkForAppUpdate();
            }
        };
        mainHandler.postDelayed(updateCheckRunnable, 3500);

        // Fallback safety timer to dismiss splash if network is very slow
        splashTimeoutRunnable = new Runnable() {
            @Override
            public void run() {
                dismissSplashSoon();
            }
        };
        mainHandler.postDelayed(splashTimeoutRunnable, 3000);
    }

    private View buildSplashOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#07080b"));
        layout.setPadding(dp(32), dp(32), dp(32), dp(32));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(96), dp(96));
        iconLp.bottomMargin = dp(20);
        layout.addView(icon, iconLp);

        TextView title = new TextView(this);
        title.setText("MNG Music");
        title.setTextColor(Color.parseColor("#f0d395"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setLetterSpacing(0.12f);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        TextView subtitle = new TextView(this);
        subtitle.setText("ETB VIP · Concerts · Daily Rewards");
        subtitle.setTextColor(Color.parseColor("#9ba3b4"));
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        subLp.topMargin = dp(8);
        layout.addView(subtitle, subLp);

        return layout;
    }

    private View buildErrorOverlay() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(Color.parseColor("#07080b"));
        layout.setPadding(dp(28), dp(28), dp(28), dp(28));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        LinearLayout.LayoutParams iconLp = new LinearLayout.LayoutParams(dp(72), dp(72));
        iconLp.bottomMargin = dp(16);
        layout.addView(icon, iconLp);

        TextView title = new TextView(this);
        title.setText("Connection Unavailable");
        title.setTextColor(Color.parseColor("#f7f3ea"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        errorMessageView = new TextView(this);
        errorMessageView.setText("Please check your internet connection and try again.");
        errorMessageView.setTextColor(Color.parseColor("#9ba3b4"));
        errorMessageView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errorMessageView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams msgLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        msgLp.topMargin = dp(10);
        msgLp.bottomMargin = dp(24);
        layout.addView(errorMessageView, msgLp);

        Button retryBtn = new Button(this);
        retryBtn.setText("RETRY CONNECTION");
        retryBtn.setTextColor(Color.parseColor("#090a0e"));
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#d8b268"));
        btnBg.setCornerRadius(dp(14));
        retryBtn.setBackground(btnBg);
        retryBtn.setPadding(dp(28), dp(12), dp(28), dp(12));
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                errorOverlay.setVisibility(View.GONE);
                webView.loadUrl(baseUrl);
            }
        });
        layout.addView(retryBtn);

        return layout;
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setGeolocationEnabled(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setOffscreenPreRaster(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        // Always fetch the latest live login page & API client while online; keep localStorage/cookies intact
        settings.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " MNGMusicAndroid/1.0.2");

        // Clear stale HTTP asset cache on app upgrade without clearing saved cookies or localStorage logins
        try {
            android.content.SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            int lastCode = prefs.getInt(PREF_LAST_VERSION_CODE, 0);
            if (lastCode != CURRENT_VERSION_CODE) {
                webView.clearCache(true);
                prefs.edit().putInt(PREF_LAST_VERSION_CODE, CURRENT_VERSION_CODE).apply();
            }
        } catch (Exception ignored) {
        }

        // GPU hardware rendering & clean scroll behavior
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setScrollBarStyle(View.SCROLLBARS_OUTSIDE_OVERLAY);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                openExternalUrl(url);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 75) {
                    dismissSplashSoon();
                }
                if (newProgress < 100) {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                } else {
                    progressBar.setVisibility(View.GONE);
                    dismissSplashSoon();
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (MainActivity.this.filePathCallback != null) {
                    MainActivity.this.filePathCallback.onReceiveValue(null);
                }
                MainActivity.this.filePathCallback = filePathCallback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE);
                } catch (ActivityNotFoundException e) {
                    MainActivity.this.filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

                if (!scheme.equals("https") && !scheme.equals("http")) {
                    openExternalUrl(uri.toString());
                    return true;
                }

                // Keep MNG Music inside the WebView on one canonical origin so localStorage/sessions always match the website
                if (host.equals("www.mngmusic.uk") && !baseHost.equals("www.mngmusic.uk")) {
                    Uri canonical = uri.buildUpon().scheme("https").authority(baseHost.isEmpty() ? "mngmusic.uk" : baseHost).build();
                    view.loadUrl(canonical.toString());
                    return true;
                }
                boolean isMngHost = host.equals(baseHost)
                        || host.equals("mngmusic.uk")
                        || host.equals("www.mngmusic.uk");
                if (isMngHost) {
                    if (uri.getPath() != null && uri.getPath().toLowerCase().contains("/api/app/download")) {
                        openExternalUrl(uri.toString());
                        return true;
                    }
                    return false;
                }

                // Never allow AI Studio preview hosts inside the production WebView
                if (host.contains("aistudio.google.com") || host.contains("run.app")) {
                    view.loadUrl(baseUrl);
                    return true;
                }

                // Open Telegram, external support, or bank links outside the app
                openExternalUrl(uri.toString());
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                errorOverlay.setVisibility(View.GONE);
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                dismissSplashSoon();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                CookieManager.getInstance().flush();
                dismissSplashSoon();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    // Ignore canceled navigations during login or origin canonicalization redirects
                    if (error != null && error.getErrorCode() == WebViewClient.ERROR_UNKNOWN) {
                        return;
                    }
                    String desc = error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : "Unable to load MNG MUSIC right now.";
                    showOfflineError(desc);
                }
            }
        });
    }

    private void checkForAppUpdate() {
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(baseUrl + "/api/app/check-update?versionCode=" + CURRENT_VERSION_CODE);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(5000);
                    conn.setReadTimeout(5000);
                    if (conn.getResponseCode() != 200) return;

                    BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                    reader.close();

                    JSONObject json = new JSONObject(sb.toString());
                    boolean updateAvailable = json.optBoolean("updateAvailable", false);
                    JSONObject latest = json.optJSONObject("latestRelease");
                    if (!updateAvailable || latest == null) return;

                    final String latestVersion = latest.optString("versionName", "latest");
                    final String downloadUrl = baseUrl + "/api/app/download";

                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            if (updatePromptShown || isFinishing()) return;
                            updatePromptShown = true;
                            new AlertDialog.Builder(MainActivity.this)
                                    .setTitle("MNG MUSIC Update Available")
                                    .setMessage("Version " + latestVersion + " is ready. Update now without losing your account data.")
                                    .setPositiveButton("Update App", (dialog, which) -> openExternalUrl(downloadUrl))
                                    .setNegativeButton("Later", null)
                                    .show();
                        }
                    });
                } catch (Exception ignored) {
                    // Non-fatal update check failure
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    private void openExternalUrl(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private void dismissSplashSoon() {
        if (splashDismissed) return;
        splashDismissed = true;
        if (splashTimeoutRunnable != null) {
            mainHandler.removeCallbacks(splashTimeoutRunnable);
        }
        splashOverlay.animate().alpha(0f).setDuration(180).withEndAction(new Runnable() {
            @Override
            public void run() {
                splashOverlay.setVisibility(View.GONE);
            }
        }).start();
    }

    private void showOfflineError(String message) {
        dismissSplashSoon();
        if (errorMessageView != null) {
            errorMessageView.setText(message);
        }
        errorOverlay.setVisibility(View.VISIBLE);
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network network = cm.getActiveNetwork();
            if (network == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(network);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
            webView.getSettings().setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_NO_CACHE : WebSettings.LOAD_DEFAULT);
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.onPause();
        }
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.clearHistory();
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }
}
