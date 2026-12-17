import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import type { BrandFont, BrandTypography } from "@/lib/types";
import { fontFamily, fontRoles, googleFontUrl, validFamily, validFontData } from "@/lib/typography";

export function useBrandFont(font: BrandFont) {
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "empty">("empty");
  const { family, weight, source, data } = font;
  useEffect(() => {
    if (!family || !validFamily(family)) { setStatus("empty"); return; }
    let active = true;
    let link: HTMLLinkElement | undefined;
    let face: FontFace | undefined;
    setStatus("loading");
    const load = async () => {
      if (source === "upload") {
        if (!validFontData(data)) throw new Error("Arquivo inválido");
        face = new FontFace(family, `url("${data}")`, { weight: String(weight) });
        await face.load();
        if (active) document.fonts.add(face);
      } else {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = googleFontUrl({ family, weight, source });
        await new Promise<void>((resolve, reject) => {
          link!.onload = () => resolve();
          link!.onerror = reject;
          document.head.appendChild(link!);
        });
        const faces = await document.fonts.load(`${weight} 18px ${JSON.stringify(family)}`, "Aa Áé 0123");
        if (!faces.length) throw new Error("Fonte não encontrada");
      }
      if (active) setStatus("ready");
    };
    const timeout = window.setTimeout(() => { if (active) setStatus("error"); }, 12000);
    load().catch(() => { if (active) setStatus("error"); }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); link?.remove(); if (face) document.fonts.delete(face); };
  }, [family, weight, source, data]);
  return status;
}

export function FontPreview({ font, sample = "Aa — Identidade visual" }: {font: BrandFont; sample?: string}) {
  const status = useBrandFont(font);
  return <div className="rounded-lg border border-border bg-muted/20 px-3 py-2">
    <div className="text-xl break-words" style={{ fontFamily: fontFamily(font), fontWeight: font.weight }}>{sample}</div>
    <p className="text-[11px] text-muted-foreground mt-1">
      {status === "ready" ? "Fonte carregada" : status === "loading" ? "Carregando fonte…" : status === "error" ? "Não foi possível carregar a fonte. Prévia com fonte de reserva." : "Fonte ainda não definida"}
    </p>
  </div>;
}

export function TypographyFields({ value, onChange, automatic = false, suggestions }: {
  value: BrandTypography; onChange: (v: BrandTypography) => void; automatic?: boolean; suggestions?: BrandTypography;
}) {
  const id = useId();
  const currentValue = useRef(value);
  currentValue.current = value;
  const update = (role: keyof BrandTypography, patch: Partial<BrandFont>) => {
    const latest = currentValue.current;
    onChange({ ...latest, [role]: { ...latest[role], ...patch } });
  };
  return <div className="space-y-3">
    <h3 className="text-xs font-mono uppercase tracking-widest text-primary border-b border-border/80 pb-2">Tipografia da marca</h3>
    <p className="text-xs text-muted-foreground leading-relaxed">{automatic ? "Escolha as fontes ou deixe em branco para uma seleção automática baseada no briefing." : "Informe as famílias usadas na marca. Se não souber a fonte do logotipo, deixe em branco; imagens e textos convertidos em curvas não identificam a fonte com precisão."} Fontes do Google são carregadas pela internet, sem upload.</p>
    {fontRoles.map(([role, label]) => {
      const font = value[role];
      const inputId = `${id}-${role}`;
      return <div key={role} className="rounded-xl border border-border p-3 space-y-2">
        <label htmlFor={inputId} className="text-xs font-semibold">{label}</label>
        <div className="grid grid-cols-2 gap-2">
          <select aria-label={`Origem — ${label}`} value={font.source} onChange={e => update(role, { source: e.target.value as BrandFont["source"], data: undefined, filename: undefined })} className="min-w-0 rounded-lg border border-border bg-background text-xs p-2">
            <option value="google">Google Fonts</option><option value="upload">Arquivo próprio</option>
          </select>
          <select aria-label={`Peso — ${label}`} value={font.weight} onChange={e => update(role, { weight: Number(e.target.value) })} className="rounded-lg border border-border bg-background text-xs p-2">
            {[100,200,300,400,500,600,700,800,900].map(w => <option key={w} value={w}>{w}{w === 400 ? " · Regular" : w === 700 ? " · Bold" : ""}</option>)}
          </select>
        </div>
        <input id={inputId} value={font.family} onChange={e => update(role, { family: e.target.value })} placeholder={suggestions ? `Automático: ${suggestions[role].family}` : "Ex: Montserrat"} maxLength={100} className="w-full rounded-lg border border-border bg-background text-sm px-3 py-2" />
        {font.source === "upload" && <>
          <input aria-label={`Arquivo — ${label}`} type="file" accept=".woff2,.woff,.ttf,.otf" className="w-full text-xs" onChange={async e => {
            const file = e.target.files?.[0]; if (!file) return;
            if (file.size > 512 * 1024 || !/\.(woff2?|ttf|otf)$/i.test(file.name)) { toast.error("Envie WOFF2, WOFF, TTF ou OTF de até 512 KB."); e.target.value = ""; return; }
            const ext = file.name.split(".").pop()!.toLowerCase();
            const reader = new FileReader();
            reader.onload = async () => {
              const data = String(reader.result).replace(/^data:[^;]*;/, `data:font/${ext};`);
              try {
                await new FontFace("FontValidation", `url("${data}")`).load();
                if (currentValue.current[role].source === "upload") update(role, { data, filename: file.name });
              } catch { toast.error("Arquivo de fonte inválido."); }
            };
            reader.readAsDataURL(file);
          }} />
          <p className="text-[11px] text-muted-foreground">{font.filename || "WOFF2, WOFF, TTF ou OTF · até 512 KB. Envie apenas se tiver licença de uso na web."}</p>
        </>}
        {(font.family || suggestions) && <FontPreview font={font.family ? font : suggestions![role]} />}
      </div>;
    })}
  </div>;
}
