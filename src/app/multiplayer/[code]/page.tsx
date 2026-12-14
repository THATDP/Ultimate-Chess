import MultiplayerRoom from "@/components/MultiplayerRoom";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ code: "room" }];
}

export default async function MultiplayerRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <MultiplayerRoom initialCode={code} />;
}
