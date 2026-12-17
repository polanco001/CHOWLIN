import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { useGoogleAuthRequest } from "@/services/googleAuth";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const TEAL = "#0C513F";

interface Props {
  onSwitchToSignup: () => void;
}

export default function LoginScreen({ onSwitchToSignup }: Props) {
  const { theme } = useTheme();
  const { login, googleLogin, user } = useAuth();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { promptAsync, response, isReady } = useGoogleAuthRequest();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [error, setError] = useState("");

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetSending, setResetSending] = useState(false);
  const [resetError, setResetError] = useState("");
  const [resetSent, setResetSent] = useState(false);

  const openForgotPassword = () => {
    setResetEmail(email.trim());
    setResetError("");
    setResetSent(false);
    setResetOpen(true);
  };

  const handleSendReset = async () => {
    const clean = resetEmail.trim().toLowerCase();

    if (!/^\S+@\S+\.\S+$/.test(clean)) {
      setResetError("Enter a valid email address.");
      return;
    }

    if (resetSending) return;

    setResetSending(true);
    setResetError("");

    try {
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        clean,
      );

      if (resetErr) throw resetErr;

      setResetSent(true);
    } catch (err) {
      setResetError(
        err instanceof Error
          ? err.message
          : "Could not send the reset link. Please try again.",
      );
    } finally {
      setResetSending(false);
    }
  };

  // Redirect to Tabs if logged in
  useEffect(() => {
    if (user) {
      router.replace("/(tabs)/home");
    }
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    async function completeGoogleLogin() {
      if (response?.type === "success" && response.params?.id_token) {
        setLoadingGoogle(true);
        setError("");
        try {
          const result = await googleLogin(response.params.id_token);
          if (!cancelled && !result.ok)
            setError(result.message ?? "Google login failed");
        } catch {
          if (!cancelled) setError("Google sign-in failed. Please try again.");
        } finally {
          if (!cancelled) setLoadingGoogle(false);
        }
      } else if (response?.type === "error") {
        setError("Google sign-in failed. Please try again.");
        setLoadingGoogle(false);
      }
    }
    void completeGoogleLogin();
    return () => {
      cancelled = true;
    };
  }, [response, googleLogin]);

  const canSubmit =
    email.trim().length > 0 &&
    password.length >= 1 &&
    !loading &&
    !loadingGoogle;

  const handleLogin = async () => {
    if (!canSubmit) return;
    setLoading(true);
    setError("");
    try {
      const result = await login(email.trim(), password);
      if (!result.ok) setError(result.message ?? "Login failed");
    } catch {
      setError("Unable to log in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!isReady || loadingGoogle || loading) return;
    setError("");
    try {
      await promptAsync();
    } catch {
      setError("Could not open Google sign-in. Please try again.");
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.brandIcon}>
              <Image
                source={require("@/assets/images/chowlin-icon.png")}
                style={styles.brandLogo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>
              Log in to continue ordering from your favorite spots.
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.textLight}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="••••••••"
                placeholderTextColor={theme.textLight}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => void handleLogin()}
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eyeBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={showPassword ? "eye-outline" : "eye-off-outline"}
                  size={20}
                  color={theme.textLight}
                />
              </Pressable>
            </View>
          </View>

          <Pressable
            style={styles.forgotRow}
            hitSlop={6}
            onPress={openForgotPassword}
          >
            <Text style={styles.forgotLink}>Forgot password?</Text>
          </Pressable>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color="#DC2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.button, !canSubmit && styles.buttonDisabled]}
            onPress={() => void handleLogin()}
            disabled={!canSubmit}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.buttonText}>Log in</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </>
            )}
          </Pressable>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or continue with</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable
            style={[
              styles.googleButton,
              (!isReady || loadingGoogle || loading) && styles.buttonDisabled,
            ]}
            onPress={() => void handleGoogleLogin()}
            disabled={!isReady || loadingGoogle || loading}
          >
            {loadingGoogle ? (
              <ActivityIndicator color={TEAL} />
            ) : (
              <>
                <Ionicons name="logo-google" size={18} color="#4285E6" />
                <Text style={styles.googleButtonText}>
                  Continue with Google
                </Text>
              </>
            )}
          </Pressable>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>Don't have an account?</Text>
            <Pressable hitSlop={6} onPress={onSwitchToSignup}>
              <Text style={styles.switchLink}>Sign up</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={resetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setResetOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Reset password</Text>

            {resetSent ? (
              <>
                <Text style={styles.modalBody}>
                  If an account exists for {resetEmail.trim().toLowerCase()}, a
                  password reset link has been sent. Check your inbox and spam
                  folder.
                </Text>
                <Pressable
                  style={styles.modalButton}
                  onPress={() => setResetOpen(false)}
                >
                  <Text style={styles.modalButtonText}>Done</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.modalBody}>
                  Enter your email and we'll send you a link to reset your
                  password.
                </Text>

                <TextInput
                  style={styles.input}
                  value={resetEmail}
                  onChangeText={(value) => {
                    setResetEmail(value);
                    setResetError("");
                  }}
                  placeholder="you@example.com"
                  placeholderTextColor={theme.textLight}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />

                {resetError ? (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={16} color="#DC2626" />
                    <Text style={styles.errorText}>{resetError}</Text>
                  </View>
                ) : null}

                <Pressable
                  style={[
                    styles.modalButton,
                    resetSending && styles.buttonDisabled,
                  ]}
                  onPress={() => void handleSendReset()}
                  disabled={resetSending}
                >
                  {resetSending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalButtonText}>Send reset link</Text>
                  )}
                </Pressable>

                <Pressable
                  style={styles.modalCancel}
                  onPress={() => setResetOpen(false)}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    kav: { flex: 1 },
    body: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingVertical: 24,
      justifyContent: "center",
      gap: 20,
    },
    header: { alignItems: "center", gap: 14, marginBottom: 12 },
    brandIcon: {
      width: 76,
      height: 76,
      borderRadius: 22,
      backgroundColor: "#FFFFFF",
      justifyContent: "center",
      alignItems: "center",
      overflow: "hidden",
      borderWidth: 1,
      borderColor: t.border,
    },
    brandLogo: { width: "100%", height: "100%" },
    title: {
      fontSize: 26,
      fontWeight: "800",
      color: t.textDark,
      letterSpacing: -0.4,
    },
    subtitle: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 21,
      paddingHorizontal: 12,
    },
    field: { gap: 8 },
    label: { fontSize: 13, fontWeight: "600", color: t.textGray },
    input: {
      backgroundColor: t.card,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: t.textDark,
      borderWidth: 1,
      borderColor: t.border,
    },
    passwordRow: { position: "relative" },
    passwordInput: { paddingRight: 48 },
    eyeBtn: {
      position: "absolute",
      right: 14,
      top: "42%",
      transform: [{ translateY: -10 }],
    },
    forgotRow: { alignSelf: "flex-end", paddingVertical: 4 },
    forgotLink: { fontSize: 13, color: TEAL, fontWeight: "600" },
    errorBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: "#FEF2F2",
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    errorText: { flex: 1, fontSize: 13, color: "#DC2626" },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: TEAL,
      borderRadius: 14,
      paddingVertical: 16,
      marginTop: 4,
    },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
    divider: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginVertical: 4,
    },
    dividerLine: { flex: 1, height: 1, backgroundColor: t.border },
    dividerText: { fontSize: 12, color: t.textLight },
    googleButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: t.card,
      borderRadius: 14,
      paddingVertical: 14,
      borderWidth: 1,
      borderColor: t.border,
    },
    googleButtonText: { color: t.textDark, fontSize: 15, fontWeight: "600" },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: 8,
    },
    switchText: { fontSize: 13, color: t.textGray },
    switchLink: { fontSize: 13, color: TEAL, fontWeight: "700" },

    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.4)",
      justifyContent: "center",
      padding: 24,
    },
    modalCard: {
      backgroundColor: t.background,
      borderRadius: 18,
      padding: 22,
      gap: 12,
    },
    modalTitle: { fontSize: 20, fontWeight: "800", color: t.textDark },
    modalBody: { fontSize: 14, color: t.textGray, lineHeight: 21 },
    modalButton: {
      backgroundColor: TEAL,
      borderRadius: 12,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 4,
      minHeight: 48,
    },
    modalButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
    modalCancel: { alignItems: "center", paddingVertical: 8 },
    modalCancelText: { color: t.textGray, fontSize: 14, fontWeight: "600" },
  });
}
