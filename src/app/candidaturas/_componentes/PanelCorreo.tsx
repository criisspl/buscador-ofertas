"use client";

import { useState } from "react";
import { useAlmacen } from "@/lib/almacen/contexto";
import type { Almacenamiento } from "@/lib/almacen/tipos";
import { aplicar, type Propuesta, revisaCorreos } from "@/lib/correo/analisis.ts";
import { correosDemo } from "@/lib/correo/demo.ts";
import {
  ErrorPermiso,
  idClienteGoogle,
  leeCorreos,
  pideAcceso,
  revocaAcceso,
} from "@/lib/correo/gmail.ts";
import { ESTADOS } from "@/lib/candidaturas";
import { proveedorActual } from "@/lib/ia/actual";
import { useConsulta } from "@/lib/useConsulta.ts";

const modoDemo = async (almacen: Almacenamiento) =>
  (await almacen.leerAjustes())?.modoIa === "demo";

const etiqueta = (id?: string) => ESTADOS.find((e) => e.id === id)?.etiqueta ?? "Sin guardar";

/** Revisa el correo de la persona (su propia cuenta de Gmail) y propone cambios en la lista. */
export function PanelCorreo() {
  const almacen = useAlmacen();
  const demo = useConsulta(modoDemo) ?? false;
  const [token, setToken] = useState("");
  const [estado, setEstado] = useState("");
  const [aviso, setAviso] = useState("");
  const [propuestas, setPropuestas] = useState<Propuesta[] | null>(null);
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const disponible = demo || !!idClienteGoogle();

  const revisa = async () => {
    setAviso("");
    setPropuestas(null);
    try {
      let t = token;
      if (!demo && !t) {
        setEstado("Esperando el permiso de Google…");
        t = await pideAcceso();
        setToken(t);
      }
      setEstado("Leyendo el correo…");
      const correos = demo ? correosDemo() : await leeCorreos(t);
      const ia = await proveedorActual(almacen);
      const ps = await revisaCorreos(almacen, correos, ia, (n) =>
        setEstado(`Analizando correos: ${n} de ${correos.length}…`),
      );
      setPropuestas(ps);
      setElegidas(new Set(ps.map((p) => p.clave)));
      if (ps.length === 0) setAviso(`He revisado ${correos.length} correos y no hay nada nuevo.`);
    } catch (e) {
      if (e instanceof ErrorPermiso) setToken("");
      setAviso(e instanceof Error ? e.message : "No se ha podido revisar el correo.");
    } finally {
      setEstado("");
    }
  };

  const aplica = async () => {
    if (!propuestas) return;
    const lista = propuestas.filter((p) => elegidas.has(p.clave));
    try {
      await aplicar(almacen, lista);
      setPropuestas(null);
      setAviso(
        `Listo: ${lista.length} ${lista.length === 1 ? "cambio aplicado" : "cambios aplicados"}. Las ofertas nuevas están en Ofertas.`,
      );
    } catch {
      setAviso("No se han podido guardar los cambios. Inténtalo de nuevo.");
    }
  };

  const desconecta = async () => {
    await revocaAcceso(token);
    setToken("");
    setPropuestas(null);
    setAviso("Gmail desconectado.");
  };

  const alterna = (clave: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(clave)) n.delete(clave);
      else n.add(clave);
      return n;
    });

  return (
    <section className="card space-y-3" aria-labelledby="titulo-correo">
      <h2 id="titulo-correo" className="text-lg font-bold">
        Seguimiento por correo
      </h2>
      {!disponible ? (
        <p className="text-muted text-sm">
          La conexión con Gmail no está configurada en esta instalación.
        </p>
      ) : (
        <>
          <p className="text-muted text-sm">
            {demo
              ? "En el modo demo se usan correos de ejemplo."
              : "Conecta tu Gmail (solo lectura) y la IA busca alertas de ofertas, confirmaciones de candidatura y respuestas de empresas de las últimas dos semanas. Tú decides qué cambios se aplican; el permiso no se guarda."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="boton" disabled={!!estado} onClick={revisa}>
              {demo || token ? "Revisar correo" : "Conectar Gmail y revisar"}
            </button>
            {token && (
              <button className="boton-sec" onClick={desconecta}>
                Desconectar Gmail
              </button>
            )}
          </div>
        </>
      )}
      {(estado || aviso) && (
        <p role="status" className="bg-warn-soft text-warn rounded-lg p-3">
          {estado || aviso}
        </p>
      )}
      {propuestas && propuestas.length > 0 && (
        <>
          <ul className="space-y-1">
            {propuestas.map((p) => (
              <li key={p.clave}>
                <label className="flex min-h-11 items-start gap-3 py-1">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 shrink-0"
                    checked={elegidas.has(p.clave)}
                    onChange={() => alterna(p.clave)}
                  />
                  <span className="min-w-0 break-words">
                    {p.tipo === "oferta" ? (
                      <>
                        <b>Oferta nueva:</b> {p.oferta.titulo} en {p.oferta.empresa}
                        {p.oferta.ubicacion && ` (${p.oferta.ubicacion})`}
                      </>
                    ) : (
                      <>
                        <b>
                          {p.empresa} · {p.puesto}:
                        </b>{" "}
                        {etiqueta(p.antes)} → {etiqueta(p.estado)}
                        <span className="text-muted block text-sm">{p.nota}</span>
                      </>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button className="boton" disabled={elegidas.size === 0} onClick={aplica}>
            Aplicar {elegidas.size} {elegidas.size === 1 ? "cambio" : "cambios"}
          </button>
        </>
      )}
    </section>
  );
}
