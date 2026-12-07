import { createFileRoute } from "@tanstack/react-router";
import { DeskView } from "@/components/desk-view";
import { getDesk } from "@/lib/mmk-desk";

export const Route = createFileRoute("/")({
  loader: () => getDesk(),
  component: Home,
});

function Home() {
  const initial = Route.useLoaderData();
  return <DeskView initial={initial} />;
}
