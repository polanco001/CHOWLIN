import ChowlinLogo from "@/components/ChowlinLogo";
import { useEffect, useRef, useState } from "react";
import {
    Animated,
    Easing,
    StyleSheet,
    useWindowDimensions,
    View,
} from "react-native";

const LOGO_GREEN = "#0B8F47";
const WHITE = "#FFFFFF";

export default function SplashScreen({ onDone }: { onDone: () => void }) {
  const { width: W } = useWindowDimensions();

  const off = W / 2 + 110;
  const x = useRef(new Animated.Value(-off));
  const [running, setRunning] = useState(true);

  const onDoneRef = useRef(onDone);

  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let mounted = true;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let exitAnimation: Animated.CompositeAnimation | undefined;

    x.current.setValue(-off);
    setRunning(true);

    const entrance = Animated.timing(x.current, {
      toValue: 0,
      duration: 1400,
      easing: Easing.bezier(0.15, 0.65, 0.3, 1),
      useNativeDriver: true,
    });

    entrance.start(({ finished }) => {
      if (!finished || !mounted) return;

      setRunning(false);

      holdTimer = setTimeout(() => {
        if (!mounted) return;

        setRunning(true);

        exitAnimation = Animated.timing(x.current, {
          toValue: off,
          duration: 1100,
          easing: Easing.bezier(0.5, 0, 0.9, 0.6),
          useNativeDriver: true,
        });

        exitAnimation.start(({ finished: exitFinished }) => {
          if (exitFinished && mounted) {
            onDoneRef.current();
          }
        });
      }, 900);
    });

    return () => {
      mounted = false;
      entrance.stop();
      exitAnimation?.stop();

      if (holdTimer) {
        clearTimeout(holdTimer);
      }
    };
  }, [off]);

  return (
    <View style={styles.center}>
      <Animated.View
        style={{
          transform: [{ translateX: x.current }],
        }}
      >
        <ChowlinLogo width={170} running={running} still color={LOGO_GREEN} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: WHITE,
  },
});
