import LessonPageClient from "@/components/LessonPageClient";
import { LESSONS } from "@/lib/lessons";

export const dynamicParams = false;

export function generateStaticParams() {
  return LESSONS.map((lesson) => ({ id: lesson.id }));
}

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LessonPageClient id={id} />;
}
