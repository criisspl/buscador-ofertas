import type { Correo } from "./mensaje.ts";

// Correos inventados para enseñar el seguimiento por correo en el modo demo, sin Google.
// Las empresas coinciden con las ofertas de ejemplo (`demo-datos.ts`).

const dia = 24 * 60 * 60 * 1000;

export function correosDemo(ahora = Date.now()): Correo[] {
  return [
    {
      id: "demo-1",
      de: "Alertas de empleo <alertas@example.com>",
      asunto: "Nuevas ofertas para «frontend»",
      fecha: ahora - 3 * dia,
      texto:
        "Ofertas que te pueden interesar:\nOferta: Frontend Developer en Brisa Labs (Valencia · Híbrido)\nOferta: Ingeniera de interfaces en Faro Studio (Remoto)",
    },
    {
      id: "demo-2",
      de: "Empleo <noreply@example.com>",
      asunto: "Tu solicitud se ha enviado",
      fecha: ahora - 2 * dia,
      texto:
        "Tu solicitud para el puesto de Desarrollador/a frontend React en Acme Digital se ha enviado.",
    },
    {
      id: "demo-3",
      de: "Lucía de Acme Digital <rrhh@example.com>",
      asunto: "Entrevista para el puesto",
      fecha: ahora - dia,
      texto:
        "Hola: nos ha gustado tu perfil para el puesto de Desarrollador/a frontend React en Acme Digital. ¿Te viene bien una entrevista el jueves a las 10:00?",
    },
  ];
}
