import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { Tracker } from "@/components/Tracker";

const TITLE = "Three Wise Men Tracker";
const DESCRIPTION =
  "Follow the Three Wise Men live on the map as they travel the world from Babylon on Orthodox Christmas Eve.";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  // The tracker depends on the visitor's clock, so it renders in the browser.
  return (
    <ClientOnly fallback={<div className="tracker" />}>
      <Tracker />
    </ClientOnly>
  );
}
