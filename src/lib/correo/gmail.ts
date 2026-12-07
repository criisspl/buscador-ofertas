import { aCorreo, type Correo, consultaGmail, esRuido, ListaGmailSchema } from "./mensaje.ts";

// Gmail desde el navegador: cada persona conecta su propia cuenta con el inicio de sesión de
// Google (solo lectura). El permiso vive solo en memoria de esta pestaña y los correos van
// directos de Google al navegador; el servidor de la app no los ve salvo para pasárselos a la IA.

const SCRIPT = "https://accounts.google.com/gsi/client";
const ALCANCE = "https://www.googleapis.com/auth/gmail.readonly";
const API = "https://gmail.googleapis.com/gmail/v1/users/me/messages";

/** Lo que usamos de Google Identity Services. */
interface ClienteToken {
  requestAccessToken(opciones?: { prompt?: string }): void;
}
interface RespuestaToken {
  access_token?: string;
  error?: string;
}
interface GoogleIdentity {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (r: RespuestaToken) => void;
        error_callback?: (e: { type?: string }) => void;
      }): ClienteToken;
      revoke(token: string, hecho?: () => void): void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

/** Id público del cliente OAuth de Google. Sin él, la conexión con Gmail no está disponible. */
export const idClienteGoogle = () => process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

/** El permiso de Google ya no vale (caducó o se retiró): hay que volver a pedirlo. */
export class ErrorPermiso extends Error {}

let cargando: Promise<GoogleIdentity> | null = null;

function cargaGoogle(): Promise<GoogleIdentity> {
  if (window.google) return Promise.resolve(window.google);
  cargando ??= new Promise((ok, mal) => {
    const s = Object.assign(document.createElement("script"), { src: SCRIPT, async: true });
    s.onload = () => (window.google ? ok(window.google) : mal(new Error("sin google")));
    s.onerror = () => {
      cargando = null;
      mal(new Error("No se ha podido cargar el inicio de sesión de Google."));
    };
    document.head.append(s);
  });
  return cargando;
}

/** Abre la ventana de Google para que la persona dé permiso de lectura. Devuelve el token. */
export async function pideAcceso(): Promise<string> {
  const google = await cargaGoogle();
  return new Promise((ok, mal) => {
    const cliente = google.accounts.oauth2.initTokenClient({
      client_id: idClienteGoogle(),
      scope: ALCANCE,
      callback: (r) =>
        r.access_token
          ? ok(r.access_token)
          : mal(new Error("Google no ha dado permiso para leer el correo.")),
      error_callback: () => mal(new Error("Se ha cerrado la ventana de Google sin dar permiso.")),
    });
    cliente.requestAccessToken();
  });
}

/** Retira el permiso en Google al desconectar. */
export async function revocaAcceso(token: string) {
  const google = await cargaGoogle().catch(() => null);
  google?.accounts.oauth2.revoke(token);
}

async function pide(url: string, token: string): Promise<unknown> {
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (r.status === 401)
    throw new ErrorPermiso("El permiso de Gmail ha caducado. Pulsa otra vez para conectar.");
  if (!r.ok) throw new Error("Gmail no ha respondido. Inténtalo de nuevo en un rato.");
  return r.json();
}

/** Correos de los últimos `dias` días que pueden hablar de ofertas, del más antiguo al más nuevo. */
export async function leeCorreos(token: string, dias = 14, maximo = 25): Promise<Correo[]> {
  const q = encodeURIComponent(consultaGmail(dias));
  const lista = ListaGmailSchema.safeParse(await pide(`${API}?q=${q}&maxResults=${maximo}`, token));
  const ids = lista.success ? (lista.data.messages ?? []).map((m) => m.id) : [];
  const correos = await Promise.all(
    ids.map(async (id) =>
      aCorreo(await pide(`${API}/${encodeURIComponent(id)}?format=full`, token)),
    ),
  );
  return correos.filter((c): c is Correo => !!c && !esRuido(c)).sort((a, b) => a.fecha - b.fecha);
}
