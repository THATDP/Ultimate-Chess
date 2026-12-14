import TournamentDetailClient from "@/components/TournamentDetailClient";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ id: "0" }];
}

export default async function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TournamentDetailClient initialId={id} />;
}
