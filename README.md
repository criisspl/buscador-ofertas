# Buscador de ofertas

Sube tu CV, cuéntale qué buscas y la IA puntúa las ofertas de trabajo según lo bien que encajan contigo. Hecho con Next.js, TypeScript y una idea fija: **tus datos se quedan en tu navegador**.

## Qué hace

1. **Ajustes**: la primera vez, un asistente propone la configuración sugerida (datos en este navegador con IndexedDB e IA de la app) o te deja personalizarla. Puedes usar la IA de la app (Groq, con Mistral de reserva) o tu propia IA: Groq, Mistral, OpenAI, Ollama en tu equipo u otra API compatible con OpenAI, con la dirección y el modelo editables. Un botón «Probar conexión» comprueba que funciona y explica el fallo (clave, cupo, modelo, CORS).
   En Ajustes, «Cambiar de almacenamiento / copiar a otro» copia tus datos (perfil, ofertas, encajes y candidaturas) a otro almacenamiento: valida lo leído, pide confirmación y te da una copia previa si el destino ya tenía datos, verifica lo escrito y deja siempre intacto el origen. La clave de IA y los ajustes no viajan. Hoy solo existe el almacenamiento en el navegador, así que no hay destino al que copiar; mientras tanto se puede descargar una copia en JSON. Un adaptador nuevo implementa `Almacenamiento` y se añade a `DESTINOS_MIGRACION` (`src/lib/almacen/opciones.ts`).
2. **Perfil**: subes tu CV en PDF. El texto se extrae en el navegador, y solo se envía a la IA después de que aceptes. Revisas y corriges el perfil resultante y fijas tus preferencias (puestos, ubicación, remoto, sectores a evitar).
3. **Ofertas**: busca en Remotive, Adzuna y Jooble (o importa una oferta por enlace, o añádela a mano), quita duplicados y puntúa cada oferta de 0 a 100 diciendo qué cumples y qué te falta.
4. **Candidaturas**: guarda ofertas, sigue su estado, anota y genera una carta de presentación que luego editas. Con **Seguimiento por correo** conectas tu propio Gmail (solo lectura) y la IA revisa las dos últimas semanas: añade las ofertas de las alertas (LinkedIn y otros portales), marca como enviadas las candidaturas confirmadas y avanza el estado cuando una empresa responde (contacto, entrevista, no seleccionada). Propone los cambios y tú eliges cuáles aplicar; nunca deshace un estado que hayas puesto tú.
5. **Copia**: copia cifrada en la nube con alias y contraseña, para recuperar tus datos si borras el navegador. Si hay datos y pasan 14 días sin copia, un aviso lo recuerda (se puede posponer 7 días). Cuando hay datos, la app también pide al navegador almacenamiento persistente para que no los borre por falta de espacio.

## Privacidad: cómo está resuelta

```mermaid
flowchart LR
  N[Navegador<br/>IndexedDB] -- texto del CV, solo con permiso --> S[Servidor de la app<br/>no guarda nada]
  S --> G[Groq / Mistral]
  N -. clave propia, directo .-> P[Tu proveedor de IA]
  N -- copia cifrada con AES-GCM --> U[(Upstash<br/>solo ve datos ilegibles)]
```

- No hay cuentas ni base de datos con datos personales. Perfil, ofertas, notas y cartas viven en IndexedDB.
- El servidor de la IA solo reenvía la petición. No registra ni guarda el contenido.
- Con clave propia, la clave se guarda solo en tu navegador, **cifrada con una contraseña tuya** (mínimo 8 caracteres, la misma cripto que la copia en la nube), y las llamadas van directas a tu proveedor sin pasar por el servidor. La contraseña no se guarda: tras recargar hay que desbloquear la clave en Ajustes, y descifrada solo vive en memoria. La dirección de tu proveedor tiene que ser https (http solo en localhost, para Ollama).
- Quien tenía una clave guardada en claro de una versión anterior la conserva (la migración a la versión 2 de la base no puede cifrarla sin tu contraseña); Ajustes avisa y la cifra al guardar con una contraseña.
- Ollama necesita permitir el origen de la web (`OLLAMA_ORIGINS`) para aceptar llamadas desde el navegador.
- La copia en la nube se cifra **en el navegador**: PBKDF2 (600 000 iteraciones) de tu contraseña, HKDF para sacar dos claves independientes (una para AES-GCM y otra para demostrar que eres el dueño de la copia), y el servidor solo guarda el blob cifrado y el hash del token. Tu clave de IA no entra en la copia.
- **Sin la contraseña no hay recuperación.** Nadie puede restablecerla, y es lo que hace que el servidor no pueda leer nada.
- Importar por enlace obliga al servidor a descargar páginas ajenas, así que se defiende de SSRF: solo http/https en los puertos 80 y 443, sin credenciales en la URL, la IP **real** a la que conecta (no solo el nombre) tiene que ser pública, cada redirección (máx. 3) se revalida, y hay límite de 8 s y 1 MB y solo se acepta HTML. No se guarda nada: la página se descarga, se extrae la oferta y se devuelve al navegador.
- Gmail se conecta desde el navegador con el inicio de sesión de Google y solo pide lectura. Cada persona usa su cuenta; el permiso vive en memoria de la pestaña (no se guarda) y se puede retirar con «Desconectar Gmail». Los correos van de Google al navegador; el servidor solo ve el texto de cada uno cuando se lo pasa a la IA, como el CV, y no lo guarda.
- CSP sin recursos de terceros (ni fuentes ni analítica). La única excepción es el script de inicio de sesión de Google (`accounts.google.com`), que se carga solo al pulsar «Conectar Gmail».

## Decisiones

| Decisión                                     | Motivo                                                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Datos en el navegador (Dexie / IndexedDB)    | Privacidad sin coste de servidor ni cuentas.                                                                                                                                   |
| IA obligatoria, con dos vías                 | Leer un CV y puntuar encajes sin IA daría un resultado pobre. La clave propia permite no depender de la cuota gratuita.                                                        |
| Texto de CV y ofertas como datos, no órdenes | Tanto el CV como las ofertas vienen de terceros. Van como mensaje de usuario, el prompt de sistema avisa de que son datos y la respuesta se valida con Zod (con un reintento). |
| Sin scraping de LinkedIn                     | Va contra sus condiciones. Se usan APIs que lo permiten.                                                                                                                       |
| Puntuar de una en una                        | La IA gratuita tiene límite por minuto; así un fallo no pierde lo ya puntuado.                                                                                                 |
| `unsafe-inline` en `script-src`              | Next lo necesita para arrancar páginas estáticas. Una CSP con nonce obligaría a renderizar todo en el servidor; se prefirió mantener las páginas estáticas.                    |
| `connect-src` abierto a `https:` y localhost | La persona puede usar su propia IA (OpenAI, Ollama en local...) y no se sabe a qué host.                                                                                       |

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Dexie, Zod, pdf.js, Web Crypto, Upstash Redis (límites de uso y copias cifradas). Vitest y fake-indexeddb para los tests.

## Puesta en marcha

```bash
npm ci
cp .env.example .env.local   # rellena lo que vayas a usar
npm run dev
```

Variables (todas están en `.env.example`):

- `GROQ_API_KEY` y/o `MISTRAL_API_KEY`: IA de la app. Con al menos una basta; si Groq falla o se llena, pasa a Mistral.
- `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`: límite por persona y copia en la nube. Obligatorias en producción; sin ellas la IA de la app y la copia responden 503.
- `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`, `ADZUNA_PAIS`, `JOOBLE_API_KEY`: fuentes de ofertas opcionales. Remotive no necesita clave y solo busca ofertas remotas.
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: opcional, activa el seguimiento por correo. Es el id público de un cliente OAuth de Google de tipo «Aplicación web», con el dominio de la app en «Orígenes de JavaScript autorizados» y la API de Gmail activada. Mientras la app no pase la verificación de Google, solo pueden conectar las cuentas añadidas como usuarios de prueba.

**Modo demo**: el botón «Probar con datos de ejemplo» de la portada carga un perfil y unas ofertas inventadas y pone la IA en modo demo, que responde con textos de ejemplo sin red. Sirve para enseñar la app sin CV ni claves.

Sin ninguna clave de servidor puedes usar la app igualmente con tu propia clave de IA y Remotive.

## Calidad

```bash
npm test            # Vitest
npm run lint
npm run format:check
npm run typecheck
npm run build
npm run e2e          # Playwright contra la app compilada (hace falta `npm run build` antes)
```

En local, si ya tienes un Chromium, `PW_CHROMIUM=/ruta/al/chrome npm run e2e` evita descargar el de Playwright. La CI ejecuta todo esto en cada PR. Los commits siguen Conventional Commits.

## Qué no está verificado

Se prueba con respuestas simuladas, no contra los servicios reales:

- Groq, Mistral y las APIs de Adzuna, Jooble y Remotive.
- La calidad de las notas y de las cartas con un modelo real.
- Upstash (límites y copias).
- PDFs de CV reales y variados: se probó con uno sencillo.
- Gmail real: la lectura de mensajes se prueba con mensajes de ejemplo y el flujo completo con los correos de ejemplo del modo demo.
- La migración entre almacenamientos se prueba con un adaptador en memoria (solo en tests): aún no hay un segundo adaptador real, así que el flujo de copiar con progreso, cancelación y confirmación de la pantalla de Ajustes no se ha visto en un navegador.

## Pendiente

- Probar con claves reales y desplegar en Vercel.

## Licencia

MIT. Ver [LICENSE](LICENSE).
