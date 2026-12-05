import { Link } from "expo-router";
import type { ComponentProps } from "react";

type Props = ComponentProps<typeof Link>;

export function ExternalLink(props: Props) {
  return <Link {...props} />;
}

export default ExternalLink;
