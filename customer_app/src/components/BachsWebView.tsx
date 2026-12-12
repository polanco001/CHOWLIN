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

const CHECKOUT_TIMEOUT_MS = 30000;
const CHOWLIN_RETURN_HOST = "chowlin.shop";

export default function BachsWebView({
  visible,
  checkoutUrl,
  onClose,
  onSuccess,
}: Props) {
  const webViewRef = useRef<WebView<{}> | null>(null);
  const returnHandled = useRef(false);
  const checkoutLoaded = useRef(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const clearCheckoutTimeout = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const startCheckoutTimeout = useCallback(() => {
    clearCheckoutTimeout();

    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      setLoading(false);
      setLoadError(true);
    }, CHECKOUT_TIMEOUT_MS);
  }, [clearCheckoutTimeout]);

  useEffect(() => {
    returnHandled.current = false;
    checkoutLoaded.current = false;

    setLoading(true);
    setLoadError(false);

    clearCheckoutTimeout();

    if (!visible || !checkoutUrl) {
      return;
    }

    startCheckoutTimeout();

    return () => {
      clearCheckoutTimeout();
    };
  }, [visible, checkoutUrl, clearCheckoutTimeout, startCheckoutTimeout]);

  const finishAndReturn = useCallback(() => {
    if (returnHandled.current) return;

    returnHandled.current = true;
    clearCheckoutTimeout();

    // Returning from Bachs only triggers a backend status check.
    // It never confirms payment or credits the wallet directly.
    onSuccess();
    onClose();
  }, [onSuccess, onClose, clearCheckoutTimeout]);

  const getChowlinReturnType = useCallback(
    (url: string): "success" | "cancel" | null => {
      try {
        const parsed = new URL(url);

        if (
          parsed.protocol !== "https:" ||
          parsed.hostname.toLowerCase() !== CHOWLIN_RETURN_HOST
        ) {
          return null;
        }

        const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();

        if (path === "/payment-callback") {
          return "success";
        }

        if (path === "/payment-cancelled") {
          return "cancel";
        }

        return null;
      } catch {
        return null;
      }
    },
    [],
  );

  const isExitUrl = useCallback((url: string): boolean => {
    try {
      const parsed = new URL(url);
      const path = parsed.pathname.toLowerCase();

      return /(?:^|\/)(close|closed|dismiss|exit|cancel|cancelled|canceled|abandon)(?:\/|$)/.test(
        path,
      );
    } catch {
      return false;
    }
  }, []);

  const handleNavigationRequest = useCallback(
    (url: string): boolean => {
      const returnType = getChowlinReturnType(url);

      if (returnType) {
        finishAndReturn();
        return false;
      }

      if (checkoutLoaded.current && isExitUrl(url)) {
        finishAndReturn();
        return false;
      }

      // Only HTTPS payment pages and redirects are allowed.
      return /^https:\/\//i.test(url);
    },
    [finishAndReturn, getChowlinReturnType, isExitUrl],
  );

  const handleNavigationChange = useCallback(
    (url: string) => {
      const returnType = getChowlinReturnType(url);

      if (returnType) {
        finishAndReturn();
        return;
      }

      if (checkoutLoaded.current && isExitUrl(url)) {
        finishAndReturn();
        return;
      }

      if (/^https:\/\//i.test(url)) {
        checkoutLoaded.current = true;
      }
    },
    [finishAndReturn, getChowlinReturnType, isExitUrl],
  );

  const handleClose = useCallback(() => {
    finishAndReturn();
  }, [finishAndReturn]);

  const handleLoadStart = useCallback(() => {
    setLoading(true);
    setLoadError(false);
    startCheckoutTimeout();
  }, [startCheckoutTimeout]);

  const handleLoadEnd = useCallback(() => {
    clearCheckoutTimeout();
    setLoading(false);
  }, [clearCheckoutTimeout]);

  const handleLoadError = useCallback(() => {
    clearCheckoutTimeout();
    setLoading(false);
    setLoadError(true);
  }, [clearCheckoutTimeout]);

  const retryLoading = useCallback(() => {
    setLoadError(false);
    setLoading(true);
    startCheckoutTimeout();
    webViewRef.current?.reload();
  }, [startCheckoutTimeout]);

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
              <Text style={styles.title}>Bachs secure payment</Text>
              <Text style={styles.subtitle}>
                Complete your payment securely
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
                originWhitelist={["https://*"]}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                setSupportMultipleWindows={false}
                startInLoadingState={false}
                onLoadStart={handleLoadStart}
                onLoadEnd={handleLoadEnd}
                onError={handleLoadError}
                onHttpError={(event) => {
                  if (event.nativeEvent.statusCode >= 400) {
                    handleLoadError();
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
                    Loading Bachs secure payment...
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
                    The Bachs secure payment page did not load successfully.
                    Check your internet connection and try again. If you already
                    attempted payment, return to Chowlin so we can check its
                    status.
                  </Text>

                  <Pressable
                    onPress={retryLoading}
                    style={styles.retryButton}
                    accessibilityRole="button"
                    accessibilityLabel="Retry loading payment page"
                  >
                    <Ionicons name="refresh" size={18} color="#FFF" />
                    <Text style={styles.retryButtonText}>Try again</Text>
                  </Pressable>

                  <Pressable
                    onPress={handleClose}
                    style={styles.returnButton}
                    accessibilityRole="button"
                    accessibilityLabel="Return to Chowlin"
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
                Preparing Bachs secure payment...
              </Text>
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Ionicons name="lock-closed" size={13} color="#64748B" />
          <Text style={styles.footerText}>
            Your payment is processed securely by Bachs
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
