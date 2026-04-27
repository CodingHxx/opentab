import { Press_Start_2P, Silkscreen, Space_Mono, VT323 } from "next/font/google";
import { NewTabScreen } from "@/components/new-tab-screen";

const pressStart = Press_Start_2P({
  subsets: ["latin"],
  weight: "400",
});

const silkscreen = Silkscreen({
  subsets: ["latin"],
  weight: ["400", "700"],
});

const vt323 = VT323({
  subsets: ["latin"],
  weight: "400",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
});

export default function NewTabPage() {
  return (
    <NewTabScreen
      monoFontClassName={spaceMono.className}
      fontClasses={{
        pressStart: pressStart.className,
        silkscreen: silkscreen.className,
        vt323: vt323.className,
      }}
    />
  );
}
