"use client";
import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import PlayClient from "@/components/PlayClient";
import { VARIANT_MAP, configFor, randomDescription } from "@/lib/variants";

function Inner() {
  const sp = useSearchParams();
  const v = sp.get("v") || "standard";
  const base = v.split(":")[0];
  const meta = VARIANT_MAP[base];
  const info = useMemo(() => {
    try {
      const cfg = configFor(v);
      return { cfg, tags: base === "random" ? randomDescription(parseInt(v.split(":")[1], 10) || 1).tags : [] as string[], ok: true as const };
    } catch {
      return { ok: false as const };
    }
  }, [v, base]);
  if (!info.ok) return <div className="panel p-6">Variante inválida. <Link href="/variants" className="underline">Voltar</Link></div>;
  const rules = base === "custom" ? ["Variante criada pelo usuário no Criador de Xadrez."] : meta?.rules ?? [];
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/variants" className="btn">← Variantes</Link>
        <h1 className="h1">{meta ? `${meta.icon} ${meta.name}` : info.cfg.name}</h1>
        {meta && <span className={`chip ${meta.status === "completa" ? "badge-ok" : "badge-exp"}`}>{meta.status === "completa" ? "Regras completas" : "Experimental"}</span>}
        <span className="chip">{info.cfg.w}×{info.cfg.h}</span>
        {info.tags.map((t) => <span key={t} className="chip chip-on">{t}</span>)}
      </div>
      <details className="panel mb-4 p-3 text-sm" open>
        <summary className="cursor-pointer font-semibold">Regras desta variante</summary>
        <ul className="muted mt-2 list-disc pl-5">{rules.map((r) => <li key={r}>{r}</li>)}</ul>
      </details>
      <PlayClient key={v} initial={{ variant: v }} lockVariant />
    </div>
  );
}

export default function VariantPlayPage() {
  return (
    <Suspense fallback={<p className="p-6">Carregando…</p>}>
      <Inner />
    </Suspense>
  );
}
