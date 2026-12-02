import { createFileRoute } from "@tanstack/react-router";
import { HostScreen } from "@/components/screens/HostScreen";

export const Route = createFileRoute("/host")({
  head: () => ({
    meta: [
      { title: "Host — Knockout Arena" },
      { name: "description", content: "The big-screen game view for Knockout Arena." },
      { property: "og:title", content: "Host a game — Knockout Arena" },
      { property: "og:description", content: "Put this on the big screen and let everyone join with their phone." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HostScreen,
});
