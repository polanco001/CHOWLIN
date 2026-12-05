import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";

interface Props {
  visible: boolean;
  checkoutUrl: string;
  onClose: () => void;
  onSuccess: () => void;
}

const FLUTTERWAVE_CLOSE_MESSAGE = "CHOWLIN_FLUTTERWAVE_CLOSE";
const CHECKOUT_TIMEOUT_MS = 30000;

const CLOSE_DETECTION_SCRIPT = `
(function () {
  if (window.__chowlinCloseDetectionInstalled) {
    return true;
  }

  window.__chowlinCloseDetectionInstalled = true;

  var messageSent = false;

  function notifyChowlin() {
    if (messageSent) return;
    messageSent = true;

    try {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(
          "${FLUTTERWAVE_CLOSE_MESSAGE}"
        );
      }
    } catch (error) {}
  }

  function getElementDescription(element) {
    if (!element) return "";

    var values = [
      element.getAttribute("aria-label"),
      element.getAttribute("title"),
      element.getAttribute("data-testid"),
      element.getAttribute("data-test"),
      element.getAttribute("id"),
      element.getAttribute("class"),
      element.innerText,
      element.textContent
    ];

    return values
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .trim();
  }

  function isCloseControl(element) {
    var description = getElementDescription(element);

    if (!description) return false;

    return (
      /\\bclose\\b/.test(description) ||
      /\\bdismiss\\b/.test(description) ||
      /\\bexit\\b/.test(description) ||
      /close[-_ ]?(button|modal|checkout)/.test(description)
    );
  }

  function handlePossibleClose(event) {
    var element = event.target;

    if (element && element.nodeType === 3) {
      element = element.parentElement;
    }

    var current = element;

    for (var i = 0; current && i < 8; i++) {
      if (
        current.matches &&
        current.matches("button, a, [role='button'], [data-testid]")
      ) {
        if (isCloseControl(current)) {
          event.preventDefault();
          event.stopPropagation();

          if (event.stopImmediatePropagation) {
            event.stopImmediatePropagation();
          }

          notifyChowlin();
          return;
        }
      }

      current = current.parentElement;
    }
  }

  document.addEventListener("click", handlePossibleClose, true);

  try {
    var originalClose = window.close;

    window.close = function () {
      notifyChowlin();

      try {
        if (originalClose) {
          originalClose.call(window);
        }
      } catch (error) {}
    };
  } catch (error) {}

  return true;
})();
true;
`;

export default function FlutterwaveWebView({
  visible,
  checkoutUrl,
  onClose,
  onSuccess,
}: Props) {
  const webViewRef = useRef<WebView<{}> | null>(null);
  const returnHandled = useRef(false);
  const checkoutLoaded = useRef(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    returnHandled.current = false;
    checkoutLoaded.current = false;
    setLoading(true);
    setLoadError(false);

    if (!visible || !checkoutUrl) {
      return;
    }

    // Prevent the loading spinner from remaining indefinitely.
    const timeout = setTimeout(() => {
      setLoading(false);
      setLoadError(true);
    }, CHECKOUT_TIMEOUT_MS);

    return () => {
      clearTimeout(timeout);
    };
  }, [visible, checkoutUrl]);

  // Returning to Chowlin triggers backend payment verification.
  // Closing checkout does not mean that payment succeeded.
  const finishAndReturn = useCallback(() => {
    if (returnHandled.current) return;

    returnHandled.current = true;

    onSuccess();
    onClose();
  }, [onSuccess, onClose]);

  const handleCallback = useCallback(
    (url: string): boolean => {
      const normalizedUrl = url.toLowerCase();

      if (normalizedUrl.includes("payment-callback")) {
        finishAndReturn();
        return true;
      }

      return false;
    },
    [finishAndReturn],
  );

  const isBlankPage = useCallback((url: string): boolean => {
    const normalizedUrl = url.trim().toLowerCase();

    return (
      normalizedUrl === "about:blank" ||
      normalizedUrl === "about:srcdoc" ||
      normalizedUrl === "about:"
    );
  }, []);

  const isExitUrl = useCallback((url: string): boolean => {
    const normalizedUrl = url.toLowerCase();

    return /(?:\/|[?&#=_-])(close|closed|dismiss|exit|cancel|cancelled|canceled|abandon)(?:[/?&#=_-]|$)/.test(
      normalizedUrl,
    );
  }, []);

  const handleNavigationRequest = useCallback(
    (url: string): boolean => {
      if (handleCallback(url)) return false;

      if (checkoutLoaded.current && isExitUrl(url)) {
        finishAndReturn();
        return false;
      }

      if (checkoutLoaded.current && isBlankPage(url)) {
        finishAndReturn();
        return false;
      }

      return /^https?:\/\//i.test(url);
    },
    [finishAndReturn, handleCallback, isBlankPage, isExitUrl],
  );

  const handleNavigationChange = useCallback(
    (url: string) => {
      if (handleCallback(url)) return;

      if (checkoutLoaded.current && isExitUrl(url)) {
        finishAndReturn();
        return;
      }

      if (checkoutLoaded.current && isBlankPage(url)) {
        finishAndReturn();
        return;
      }

      if (/^https?:\/\//i.test(url)) {
        checkoutLoaded.current = true;
      }
    },
    [finishAndReturn, handleCallback, isBlankPage, isExitUrl],
  );

  const handleWebViewMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      if (event.nativeEvent.data === FLUTTERWAVE_CLOSE_MESSAGE) {
        finishAndReturn();
      }
    },
    [finishAndReturn],
  );

  const handleClose = useCallback(() => {
    finishAndReturn();
  }, [finishAndReturn]);

  const retryLoading = useCallback(() => {
    setLoadError(false);
    setLoading(true);
    webViewRef.current?.reload();
  }, []);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
      statusBarTranslucent={false}
    >
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.securityIcon}>
              <Ionicons name="shield-checkmark" size={20} color="#0C513F" />
            </View>

            <View style={styles.headerText}>
              <Text style={styles.title}>Secure payment</Text>
              <Text style={styles.subtitle}>
                Complete your payment with Flutterwave
              </Text>
            </View>
          </View>

          <Pressable
            onPress={handleClose}
            style={styles.closeButton}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close payment"
          >
            <Ionicons name="close" size={23} color="#222" />
          </Pressable>
        </View>

        <View style={styles.webViewContainer}>
          {visible && checkoutUrl ? (
            <>
              <WebView<{}>
                key={checkoutUrl}
                ref={webViewRef}
                source={{ uri: checkoutUrl }}
                originWhitelist={["http://*", "https://*"]}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                setSupportMultipleWindows={false}
                startInLoadingState={false}
                injectedJavaScriptBeforeContentLoaded={CLOSE_DETECTION_SCRIPT}
                injectedJavaScript={CLOSE_DETECTION_SCRIPT}
                onMessage={handleWebViewMessage}
                onLoadStart={() => {
                  setLoading(true);
                  setLoadError(false);
                }}
                onLoadProgress={({ nativeEvent }) => {
                  if (nativeEvent.progress >= 0.5) {
                    setLoading(false);
                    setLoadError(false);
                  }
                }}
                onLoadEnd={() => {
                  setLoading(false);
                }}
                onError={() => {
                  setLoading(false);
                  setLoadError(true);
                }}
                onHttpError={(event) => {
                  if (event.nativeEvent.statusCode >= 400) {
                    setLoading(false);
                    setLoadError(true);
                  }
                }}
                onShouldStartLoadWithRequest={(request) =>
                  handleNavigationRequest(request.url)
                }
                onNavigationStateChange={(state) => {
                  handleNavigationChange(state.url);
                }}
                style={styles.webView}
              />

              {loading && !loadError && (
                <View style={styles.loadingOverlay}>
                  <ActivityIndicator size="large" color="#0C513F" />
                  <Text style={styles.loadingText}>
                    Loading secure payment...
                  </Text>
                </View>
              )}

              {loadError && (
                <View style={styles.errorContainer}>
                  <View style={styles.errorIcon}>
                    <Ionicons
                      name="cloud-offline-outline"
                      size={32}
                      color="#B45309"
                    />
                  </View>

                  <Text style={styles.errorTitle}>
                    Payment page could not load
                  </Text>

                  <Text style={styles.errorMessage}>
                    The secure payment page did not load successfully. Check
                    your internet connection and try again. If you already
                    attempted payment, return to Chowlin so we can check its
                    status.
                  </Text>

                  <Pressable
                    onPress={retryLoading}
                    style={styles.retryButton}
                    accessibilityRole="button"
                  >
                    <Ionicons name="refresh" size={18} color="#FFF" />
                    <Text style={styles.retryButtonText}>Try again</Text>
                  </Pressable>

                  <Pressable
                    onPress={handleClose}
                    style={styles.returnButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.returnButtonText}>
                      Return to Chowlin
                    </Text>
                  </Pressable>
                </View>
              )}
            </>
          ) : (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator size="large" color="#0C513F" />
              <Text style={styles.loadingText}>
                Preparing secure payment...
              </Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Ionicons name="lock-closed" size={13} color="#64748B" />
          <Text style={styles.footerText}>
            Your payment is processed securely by Flutterwave
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    minHeight: 68,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#E9EEEB",
    backgroundColor: "#FFFFFF",
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  securityIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#E8F4EF",
    alignItems: "center",
    justifyContent: "center",
  },
  headerText: {
    marginLeft: 11,
    flex: 1,
  },
  title: {
    color: "#172B24",
    fontSize: 16,
    fontWeight: "700",
  },
  subtitle: {
    color: "#718078",
    fontSize: 12,
    marginTop: 3,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F2F5F3",
    marginLeft: 10,
  },
  webViewContainer: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  webView: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    zIndex: 2,
  },
  loadingText: {
    marginTop: 12,
    color: "#64748B",
    fontSize: 13,
  },
  errorContainer: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 30,
    backgroundColor: "#FFFFFF",
    zIndex: 3,
  },
  errorIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: "#FFF7ED",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  errorTitle: {
    color: "#172B24",
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  errorMessage: {
    color: "#64748B",
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 10,
  },
  retryButton: {
    height: 48,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: "#0C513F",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 24,
    minWidth: 150,
  },
  retryButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    marginLeft: 8,
  },
  returnButton: {
    padding: 14,
    marginTop: 8,
  },
  returnButtonText: {
    color: "#0C513F",
    fontSize: 14,
    fontWeight: "600",
  },
  footer: {
    minHeight: 42,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: "#E9EEEB",
    backgroundColor: "#FFFFFF",
  },
  footerText: {
    color: "#64748B",
    fontSize: 11,
    marginLeft: 6,
  },
});
