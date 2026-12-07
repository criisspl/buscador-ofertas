import { z } from "zod";

// Lectura de los mensajes que devuelve la API de Gmail (formato `full`). Es dato externo:
// se valida con zod y se queda solo con remitente, asunto, fecha y texto.

/** Un correo ya leído, listo para la IA. */
export interface Correo {
  id: string;
  de: string;
  asunto: string;
  /** Milisegundos desde 1970 (`internalDate` de Gmail). */
  fecha: number;
  texto: string;
}

/** Texto como mucho de cada correo que se manda a la IA. */
export const MAX_TEXTO_CORREO = 4000;

interface Parte {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: Parte[];
}

const ParteSchema: z.ZodType<Parte> = z.lazy(() =>
  z.object({
    mimeType: z.string().optional(),
    headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
    body: z.object({ data: z.string().optional() }).optional(),
    parts: z.array(ParteSchema).optional(),
  }),
);

export const MensajeGmailSchema = z.object({
  id: z.string().max(100),
  internalDate: z.string().regex(/^\d+$/).optional(),
  snippet: z.string().optional(),
  payload: ParteSchema.optional(),
});

export const ListaGmailSchema = z.object({
  messages: z.array(z.object({ id: z.string().max(100) })).optional(),
});

/** Base64url (lo que usa Gmail en los cuerpos) a texto UTF-8. */
export function decodifica(datos: string): string {
  const b64 = datos.replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binario, (c) => c.charCodeAt(0)));
}

/** Quita etiquetas, estilos y entidades básicas de un HTML para quedarse con el texto. */
export function htmlATexto(html: string): string {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<a\s[^>]*href="(https?:[^"]+)"[^>]*>/gi, " $1 ")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Junta espacios y líneas vacías repetidas. */
const limpia = (t: string) =>
  t
    .replace(/[ \t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();

function buscaParte(p: Parte, tipo: string): string | undefined {
  if (p.mimeType === tipo && p.body?.data) return p.body.data;
  for (const hija of p.parts ?? []) {
    const d = buscaParte(hija, tipo);
    if (d) return d;
  }
  return undefined;
}

/** Texto del correo: la parte de texto plano o, si no hay, el HTML convertido. */
export function textoDe(p: Parte): string {
  const plano = buscaParte(p, "text/plain");
  if (plano) return limpia(decodifica(plano));
  const html = buscaParte(p, "text/html");
  return html ? limpia(htmlATexto(decodifica(html))) : "";
}

const cabecera = (p: Parte | undefined, nombre: string) =>
  p?.headers?.find((h) => h.name.toLowerCase() === nombre)?.value ?? "";

/** Convierte un mensaje de la API de Gmail en un `Correo`, o `undefined` si no es válido. */
export function aCorreo(datos: unknown): Correo | undefined {
  const r = MensajeGmailSchema.safeParse(datos);
  if (!r.success) return undefined;
  const m = r.data;
  const texto = (m.payload && textoDe(m.payload)) || m.snippet || "";
  return {
    id: m.id,
    de: cabecera(m.payload, "from").slice(0, 300),
    asunto: cabecera(m.payload, "subject").slice(0, 300),
    fecha: Number(m.internalDate ?? 0),
    texto: texto.slice(0, MAX_TEXTO_CORREO),
  };
}

/** Avisos de LinkedIn y similares que no tienen nada que ver con una candidatura. */
const RUIDO =
  /visitado tu perfil|viewed your profile|apareci(do|ste) en \d+ búsquedas|appeared in \d+ searches|invitaci[oó]n para conectar|newsletter/i;

/** Descarta antes de gastar IA los correos que seguro que no son de ofertas. */
export const esRuido = (c: Correo) => RUIDO.test(c.asunto);

/** Búsqueda de Gmail: alertas de LinkedIn y correos que hablan de candidaturas o procesos. */
export function consultaGmail(dias: number): string {
  const temas = [
    "from:linkedin.com",
    "candidatura",
    "solicitud",
    "entrevista",
    '"proceso de selección"',
    "application",
    "applying",
    "interview",
  ].join(" OR ");
  return `newer_than:${dias}d -category:promotions (${temas})`;
}
