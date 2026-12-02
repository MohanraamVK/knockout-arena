import { createFileRoute } from "@tanstack/react-router";
import { LandingScreen } from "@/components/screens/LandingScreen";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Knockout Arena — phone-controlled party game" },
      { name: "description", content: "A neon bumper-car party game for the big screen. Your phone is the controller." },
      { property: "og:title", content: "Knockout Arena" },
      { property: "og:description", content: "A neon bumper-car party game. Your phone is the controller." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingScreen,
});
