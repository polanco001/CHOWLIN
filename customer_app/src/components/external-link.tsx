import { useEffect, useRef, useState } from "react";
import { Animated, Easing } from "react-native";
import Svg, { Circle, Path, Polyline, Rect } from "react-native-svg";

type Props = {
  width?: number;
  color?: string;
  running?: boolean;
  still?: boolean;
};

export default function ChowlinLogo({
  width = 170,
  color = "#0B8F47",
  running = false,
  still = false,
}: Props) {
  const [frame, setFrame] = useState(0);
  const bob = useRef(new Animated.Value(0)).current;
  const height = (width * 620) / 790;

  useEffect(() => {
    if (!running) {
      setFrame(0);
      bob.setValue(0);
      return;
    }

    const timer = setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), 170);

    let loop: Animated.CompositeAnimation | undefined;
    if (!still) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(bob, {
            toValue: 1,
            duration: 170,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(bob, {
            toValue: 0,
            duration: 170,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
    }

    return () => {
      clearInterval(timer);
      loop?.stop();
    };
  }, [running, still, bob]);

  const legA = "598,596 550,708 445,716 407,771";
  const legB = "686,596 785,762 866,724";
  const legA2 = "686,596 734,708 839,716 877,771";
  const legB2 = "598,596 499,762 418,724";

  const leg1 = frame === 0 ? legA : legA2;
  const leg2 = frame === 0 ? legB : legB2;

  return (
    <Animated.View
      style={{
        width,
        height,
        transform: [
          {
            translateY: bob.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -width * 0.025],
            }),
          },
        ],
      }}
    >
      <Svg width={width} height={height} viewBox="120 200 790 620">
        <Circle cx={650} cy={249} r={28} fill={color} />
        <Path d="M477 473 A174.5 167 0 0 1 826 473 Z" fill={color} />
        <Rect x={451} y={512} width={407} height={46} rx={23} fill={color} />
        <Rect x={294} y={432} width={126} height={43} rx={21.5} fill={color} />
        <Rect x={141} y={512} width={82} height={43} rx={21.5} fill={color} />
        <Rect x={255} y={512} width={151} height={43} rx={21.5} fill={color} />
        <Rect x={267} y={587} width={105} height={43} rx={21.5} fill={color} />
        <Polyline
          points={leg1}
          stroke={color}
          strokeWidth={44}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        <Polyline
          points={leg2}
          stroke={color}
          strokeWidth={44}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </Animated.View>
  );
}
