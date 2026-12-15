import { Suspense } from "react";
import MultiplayerRoom from "@/components/MultiplayerRoom";

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ code: "room" }];
}

export default async function MultiplayerRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <Suspense fallback={<p className="p-6">Carregando…</p>}>
      <MultiplayerRoom initialCode={code} />
    </Suspense>
  );
}
