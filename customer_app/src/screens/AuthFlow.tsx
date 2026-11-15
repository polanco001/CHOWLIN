import { Theme, useTheme } from "@/theme/ThemeContext";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import EmailVerificationScreen from "./EmailVerificationScreen";
import LoginScreen from "./LoginScreen";
import OnboardingScreen from "./OnboardingScreen";
import SignupScreen from "./SignupScreen";
import SplashScreen from "./SplashScreen";

const ONBOARDING_KEY = "@chowlin_onboarding_seen";

type Stage = "splash" | "onboarding" | "login" | "signup" | "otp_verify";

export default function AuthFlow() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [stage, setStage] = useState<Stage>("splash");
  const [pendingEmail, setPendingEmail] = useState("");

  // When Splash finishes, check if they've seen onboarding
  const handleSplashDone = async () => {
    try {
      const seen = await AsyncStorage.getItem(ONBOARDING_KEY);
      setStage(seen === "true" ? "login" : "onboarding");
    } catch {
      setStage("onboarding");
    }
  };

  const finishOnboarding = async () => {
    try {
      await AsyncStorage.setItem(ONBOARDING_KEY, "true");
    } catch {}
    setStage("login");
  };

  return (
    <View style={styles.container}>
      {stage === "splash" && <SplashScreen onDone={handleSplashDone} />}

      {stage === "onboarding" && <OnboardingScreen onDone={finishOnboarding} />}

      {stage === "login" && (
        <LoginScreen
          onSwitchToSignup={() => setStage("signup")}
          onForgotPassword={() => {}}
        />
      )}

      {stage === "signup" && (
        <SignupScreen
          onSwitchToLogin={() => setStage("login")}
          onContinueToVerify={(email) => {
            setPendingEmail(email);
            setStage("otp_verify");
          }}
        />
      )}

      {stage === "otp_verify" && (
        <EmailVerificationScreen
          email={pendingEmail}
          onVerified={() => setStage("login")}
          onCancel={() => setStage("signup")}
        />
      )}
    </View>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
  });
}
