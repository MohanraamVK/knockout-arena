import { createFileRoute } from "@tanstack/react-router";
import { PlayScreen } from "@/components/screens/PlayScreen";
import { normalizeCode } from "@/realtime/room";

export const Route = createFileRoute("/play/$code")({
  head: () => ({
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" },
      { title: "Controller — Knockout Arena" },
      { name: "description", content: "Your phone controller for Knockout Arena." },
      { property: "og:title", content: "Join Knockout Arena" },
      { property: "og:description", content: "Tilt your phone to steer and knock everyone off the arena." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PlayPage,
});

function PlayPage() {
  const { code } = Route.useParams();
  const c = normalizeCode(code);
  return <PlayScreen key={c} code={c} />;
}
