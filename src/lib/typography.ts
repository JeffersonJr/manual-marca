import type { Brand, BrandFont, BrandTypography, BriefingData } from "./types";

export const fontRoles = [
  ["logo", "Logotipo"],
  ["display", "Títulos / Destaques"],
  ["body", "Texto / Corpo / UI"],
] as const;

export const googleFont = (family: string, weight = 400): BrandFont => ({ family, weight, source: "google" });
export const emptyTypography = (): BrandTypography => ({
  logo: googleFont("", 700), display: googleFont("", 600), body: googleFont(""),
});
export function suggestTypography(briefing: Partial<BriefingData>): BrandTypography {
  const context = [briefing.nicho, briefing.estiloVisual, briefing.personalidade, briefing.tomDeVoz].join(" ").toLowerCase();
  const family = /luxo|luxury|moda|fashion|joia|clássic|refinado/.test(context) ? "Playfair Display"
    : /tech|software|saas|tecnolog|futurist|engenharia/.test(context) ? "Inter"
    : /bold|ousad|direto/.test(context) ? "Montserrat" : "Outfit";
  return { logo: googleFont(family, 700), display: googleFont(family, 600), body: googleFont("Inter") };
}
export function resolveTypography(value: BrandTypography, briefing: Partial<BriefingData>): BrandTypography {
  const defaults = suggestTypography(briefing);
  // When a logo family is supplied, reuse it in headings unless another is chosen.
  if (value.logo.family.trim()) {
    defaults.display = value.logo.source === "upload"
      ? { ...value.logo, family: value.logo.family.trim() }
      : googleFont(value.logo.family.trim(), value.display.weight);
  }
  return Object.fromEntries(fontRoles.map(([role]) => [role, value[role].family.trim() ? { ...value[role], family: value[role].family.trim() } : defaults[role]])) as unknown as BrandTypography;
}
export const googleFontUrl = (font: BrandFont, sample?: string) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family).replace(/%20/g, "+")}:wght@${font.weight}&display=swap${sample ? "&text=" + encodeURIComponent(sample) : ""}`;
export const validFamily = (family: string) => /^[\p{L}\p{N} ._+-]{1,100}$/u.test(family.trim());
export const validFontData = (data?: string) => !!data && /^data:(?:font\/(?:woff2?|ttf|otf)|application\/(?:octet-stream|font-woff|x-font-ttf|x-font-opentype));base64,[A-Za-z0-9+/=]+$/.test(data);
export const fontFamily = (font: BrandFont) => font.family ? `${JSON.stringify(font.family)}, sans-serif` : "inherit";
export function typographyError(value: BrandTypography) {
  for (const [role, label] of fontRoles) {
    const font = value[role];
    if (font.family.trim() && !validFamily(font.family)) return `${label}: informe um nome de fonte válido.`;
    if (font.source === "upload" && (!font.family.trim() || !validFontData(font.data))) return `${label}: informe o nome e envie o arquivo da fonte.`;
  }
  return "";
}
export function extractSvgFont(svg: string): BrandFont | undefined {
  if (!/<text[\s>]/i.test(svg)) return undefined;
  const match = svg.match(/font-family\s*[:=]\s*["']?([^"';,}\n<>]+)["']?/i);
  const family = match?.[1]?.trim();
  if (!family || !validFamily(family) || /^(sans-serif|serif|monospace|system-ui|inherit)$/i.test(family)) return undefined;
  const weight = Number(svg.match(/font-weight\s*[:=]\s*["']?(\d{3})/i)?.[1]) || 700;
  return googleFont(family, weight);
}
export function getBrandTypography(brand: Pick<Brand, "typography" | "logoUrl" | "briefing" | "flow">): BrandTypography {
  if (brand.typography) return brand.typography;
  let logo: BrandFont | undefined;
  try {
    const url = brand.logoUrl || "";
    const svg = url.startsWith("data:image/svg+xml") ? (url.includes(";base64,") ? atob(url.split(",")[1]) : decodeURIComponent(url.slice(url.indexOf(",") + 1))) : url;
    logo = extractSvgFont(svg);
  } catch { /* arquivo sem metadados */ }
  return { logo: logo || googleFont("", 700), display: googleFont("Space Grotesk", 600), body: googleFont("Inter") };
}

// External stylesheets are not loaded by SVGs rendered as images.
// Embed the selected font in generated SVGs so previews and downloaded logos agree.
export async function embedLogoFont(svg: string, font: BrandFont): Promise<string> {
  if (!validFamily(font.family)) throw new Error("Nome de fonte inválido.");
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.querySelector("parsererror")) throw new Error("SVG inválido.");
  doc.querySelectorAll("script, foreignObject").forEach(node => node.remove());
  doc.querySelectorAll("*").forEach(node => {
    for (const attribute of Array.from(node.attributes)) {
      if (/^on/i.test(attribute.name)) node.removeAttribute(attribute.name);
    }
  });
  const texts = [...doc.querySelectorAll("text, tspan")];
  if (!texts.length) throw new Error("A logo gerada não possui texto editável para aplicar a tipografia. Regenere a logo.");
  const text = texts.map(t => t.textContent || "").join(" ");
  const sample = [...new Set(text + text.toUpperCase() + text.toLowerCase())].join("");
  let css: string;
  if (font.source === "upload") {
    if (!validFontData(font.data)) throw new Error("Arquivo de fonte inválido.");
    css = `@font-face{font-family:${JSON.stringify(font.family)};font-weight:${font.weight};src:url("${font.data}")}`;
  } else {
    const response = await fetch(googleFontUrl(font, sample), { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`A fonte ${font.family} não está disponível no Google Fonts.`);
    css = await response.text();
    const urls = [...new Set([...css.matchAll(/url\(["']?(https:\/\/fonts\.gstatic\.com\/[^)"']+)["']?\)/g)].map(m => m[1]))];
    if (!urls.length) throw new Error(`Não foi possível obter ${font.family}.`);
    for (const url of urls) {
      const result = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!result.ok) throw new Error("Falha ao baixar a fonte.");
      const blob = await result.blob();
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      css = css.replaceAll(url, data);
    }
  }
  doc.querySelectorAll("style").forEach(style => {
    style.textContent = (style.textContent || "").replace(/@import\s+(?:url\([^)]*\)|["'][^"']*["'])[^;]*;/gi, "").replace(/@font-face\s*\{[^}]*\}/g, "");
  });
  const style = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = css;
  doc.documentElement.prepend(style);
  texts.forEach(text => {
    (text as SVGElement).style.setProperty("font-family", JSON.stringify(font.family), "important");
    (text as SVGElement).style.setProperty("font-weight", String(font.weight), "important");
  });
  return new XMLSerializer().serializeToString(doc);
}
