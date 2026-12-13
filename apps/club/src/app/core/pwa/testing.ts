/** User-Agent fixtures shared by the iPhone guide variant specs. */

/** iPhone User-Agent up to the browser token (iOS version frozen at 18_6). */
export const IPHONE_PREFIX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

export const UA_SAFARI_27 = `${IPHONE_PREFIX} Version/27.0 Mobile/15E148 Safari/604.1`;
export const UA_SAFARI_26 = `${IPHONE_PREFIX} Version/26.1 Mobile/15E148 Safari/604.1`;
export const UA_SAFARI_17 =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

/** Chrome on iPhone: no `Version/` token. */
export const UA_CHROME_IOS = `${IPHONE_PREFIX} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`;
/** Firefox on iPhone: no `Version/` token. */
export const UA_FIREFOX_IOS = `${IPHONE_PREFIX} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`;

/** Safari 26 desktop User-Agent: sent by a Mac and by an iPad in desktop mode. */
export const UA_SAFARI_26_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

/** Android WebView: carries a misleading `Version/4.0` token. */
export const UA_ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.0.0 Mobile Safari/537.36';
