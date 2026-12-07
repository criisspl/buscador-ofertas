import assert from "node:assert/strict";
import { describe, it, vi } from "vitest";
import {
  type Analisis,
  AnalisisSchema,
  analiza,
  aplicar,
  proponer,
  puedeCambiar,
  revisaCorreos,
} from "../src/lib/correo/analisis.ts";
import { correosDemo } from "../src/lib/correo/demo.ts";
import { ErrorPermiso, leeCorreos } from "../src/lib/correo/gmail.ts";
import { aCorreo, consultaGmail, type Correo, esRuido } from "../src/lib/correo/mensaje.ts";
import { ProveedorDemo } from "../src/lib/ia/proveedores.ts";
import type { ProveedorIa } from "../src/lib/ia/tipos.ts";
import type { Candidatura, Oferta } from "../src/lib/tipos.ts";
import { AlmacenMemoria } from "./almacen-memoria.ts";

const b64url = (t: string) =>
  Buffer.from(t, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const correo = (id: string, asunto: string, fecha = 1_000): Correo => ({
  id,
  de: "x@example.com",
  asunto,
  fecha,
  texto: "",
});

const analisis = (a: Partial<Analisis>): Analisis => ({ ...AnalisisSchema.parse({}), ...a });

const acme: Oferta = {
  id: "demo:1",
  fuente: "demo",
  idExterno: "1",
  titulo: "Frontend React",
  empresa: "Acme Digital S.L.",
  ubicacion: "Madrid",
  url: "",
  descripcion: "",
};
const cand = (ofertaId: string, estado: Candidatura["estado"], notas = ""): Candidatura => ({
  ofertaId,
  estado,
  carta: "carta",
  notas,
  creada: 1,
  actualizada: 1,
});

describe("aCorreo", () => {
  it("saca cabeceras y el texto plano de un mensaje multiparte", () => {
    const c = aCorreo({
      id: "m1",
      internalDate: "1700000000000",
      payload: {
        mimeType: "multipart/alternative",
        headers: [
          { name: "From", value: "RRHH <rrhh@acme.test>" },
          { name: "Subject", value: "Entrevista" },
        ],
        parts: [
          { mimeType: "text/html", body: { data: b64url("<p>html</p>") } },
          { mimeType: "text/plain", body: { data: b64url("Hola,\n\n  ¿quedamos el jueves?") } },
        ],
      },
    });
    assert.deepEqual(c, {
      id: "m1",
      de: "RRHH <rrhh@acme.test>",
      asunto: "Entrevista",
      fecha: 1700000000000,
      texto: "Hola,\n¿quedamos el jueves?",
    });
  });

  it("convierte el HTML a texto y conserva los enlaces", () => {
    const html =
      '<style>p{}</style><p>Frontend en <a href="https://linkedin.test/j/1">Acme</a>&nbsp;&amp; co</p>';
    const c = aCorreo({
      id: "m2",
      payload: { mimeType: "text/html", body: { data: b64url(html) } },
    });
    assert.equal(c?.texto, "Frontend en https://linkedin.test/j/1 Acme & co");
  });

  it("rechaza lo que no tiene forma de mensaje", () => {
    assert.equal(aCorreo({ nada: 1 }), undefined);
  });
});

describe("filtros", () => {
  it("descarta avisos que no son de ofertas", () => {
    assert.equal(esRuido(correo("1", "47 personas han visitado tu perfil")), true);
    assert.equal(esRuido(correo("2", "Has aparecido en 12 búsquedas esta semana")), true);
    assert.equal(esRuido(correo("3", "Tu solicitud para el puesto de X")), false);
  });
  it("la búsqueda de Gmail limita los días", () => {
    assert.match(consultaGmail(14), /^newer_than:14d /);
  });
});

describe("puedeCambiar", () => {
  it("solo avanza y no toca los estados finales", () => {
    assert.equal(puedeCambiar(undefined, "enviada"), true);
    assert.equal(puedeCambiar("guardada", "enviada"), true);
    assert.equal(puedeCambiar("entrevista", "contacto"), false);
    assert.equal(puedeCambiar("entrevista", "rechazada"), true);
    assert.equal(puedeCambiar("descartada", "entrevista"), false);
    assert.equal(puedeCambiar("oferta", "rechazada"), false);
  });
});

describe("proponer", () => {
  it("empareja la respuesta con la candidatura de la misma empresa", () => {
    const ps = proponer(
      [
        {
          correo: correo("c1", "Entrevista", Date.UTC(2026, 11, 7)),
          analisis: analisis({
            tipo: "respuesta",
            empresa: "acme digital",
            puesto: "Otro título",
            estado: "entrevista",
            resumen: "Entrevista el jueves.",
          }),
        },
      ],
      { ofertas: [acme], candidaturas: [cand("demo:1", "enviada")] },
    );
    assert.equal(ps.length, 1);
    assert.deepEqual(ps[0], {
      tipo: "estado",
      clave: "c1:demo:1",
      ofertaId: "demo:1",
      oferta: undefined,
      empresa: "Acme Digital S.L.",
      puesto: "Frontend React",
      antes: "enviada",
      estado: "entrevista",
      nota: "2026-12-07 (correo): Entrevista el jueves.",
      motivo: "Entrevista",
    });
  });

  it("crea la oferta si la confirmación es de una que no estaba", () => {
    const [p] = proponer(
      [
        {
          correo: correo("c1", "Tu solicitud"),
          analisis: analisis({ tipo: "confirmacion", empresa: "Bemycar", puesto: "Full Stack" }),
        },
      ],
      { ofertas: [acme], candidaturas: [] },
    );
    assert.equal(p.tipo, "estado");
    assert.equal(p.tipo === "estado" && p.oferta?.id, "correo:bemycar-full-stack");
    assert.equal(p.tipo === "estado" && p.estado, "enviada");
  });

  it("no retrocede ni toca descartadas, y se queda con el correo más reciente", () => {
    const resp = (id: string, estado: Analisis["estado"]) => ({
      correo: correo(id, id),
      analisis: analisis({ tipo: "respuesta", empresa: "Acme Digital", estado }),
    });
    assert.deepEqual(
      proponer([resp("a", "contacto")], {
        ofertas: [acme],
        candidaturas: [cand("demo:1", "descartada")],
      }),
      [],
    );
    const ps = proponer([resp("a", "contacto"), resp("b", "entrevista"), resp("c", "contacto")], {
      ofertas: [acme],
      candidaturas: [cand("demo:1", "enviada")],
    });
    assert.deepEqual(
      ps.map((p) => p.tipo === "estado" && [p.clave, p.estado]),
      [["b:demo:1", "entrevista"]],
    );
  });

  it("de una alerta propone solo las ofertas que no están ya", () => {
    const ps = proponer(
      [
        {
          correo: correo("al", "Alerta"),
          analisis: analisis({
            tipo: "alerta",
            ofertas: [
              { titulo: "Frontend React", empresa: "Acme Digital S.L.", ubicacion: "", url: "" },
              { titulo: "Web Dev", empresa: "Brisa", ubicacion: "Valencia", url: "javascript:x" },
              { titulo: "Web Dev", empresa: "Brisa", ubicacion: "Valencia", url: "" },
            ],
          }),
        },
      ],
      { ofertas: [acme], candidaturas: [] },
    );
    assert.equal(ps.length, 1);
    assert.equal(ps[0].tipo === "oferta" && ps[0].oferta.url, "");
    assert.equal(ps[0].tipo === "oferta" && ps[0].oferta.id, "correo:brisa-web-dev");
  });
});

describe("analiza", () => {
  it("una respuesta sin JSON válido cuenta como «otro»", async () => {
    const ia: ProveedorIa = { modo: "app", preguntar: async () => "no sé" };
    assert.equal((await analiza(correo("1", "x"), ia)).tipo, "otro");
  });
  it("normaliza campos raros en vez de fallar", async () => {
    const ia: ProveedorIa = {
      modo: "app",
      preguntar: async () => '{"tipo":"respuesta","empresa":"Acme","estado":"jefa","ofertas":7}',
    };
    const a = await analiza(correo("1", "x"), ia);
    assert.deepEqual([a.tipo, a.empresa, a.estado, a.ofertas], ["respuesta", "Acme", null, []]);
  });
});

describe("revisar y aplicar", () => {
  it("con los correos de ejemplo añade ofertas y avanza la candidatura sin perder notas", async () => {
    const almacen = new AlmacenMemoria();
    await almacen.guardarOferta({
      ...acme,
      empresa: "Acme Digital",
      titulo: "Desarrollador/a frontend React",
    });
    await almacen.guardarCandidatura(cand("demo:1", "guardada", "Nota previa"));

    const ps = await revisaCorreos(
      almacen,
      correosDemo(Date.UTC(2026, 11, 7)),
      new ProveedorDemo(),
    );
    assert.deepEqual(
      ps.map((p) => (p.tipo === "oferta" ? p.oferta.empresa : `${p.empresa}:${p.estado}`)),
      ["Brisa Labs", "Faro Studio", "Acme Digital:entrevista"],
    );

    await aplicar(almacen, ps, 99);
    assert.equal(almacen.ofertas.size, 3);
    const c = await almacen.obtenerCandidatura("demo:1");
    assert.equal(c?.estado, "entrevista");
    assert.equal(c?.carta, "carta");
    assert.equal(c?.actualizada, 99);
    assert.match(c?.notas ?? "", /^Nota previa\n2026-12-06 \(correo\): Te proponen una entrevista/);
  });
});

describe("leeCorreos", () => {
  it("un 401 de Gmail pide volver a conectar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 401 })),
    );
    try {
      await assert.rejects(leeCorreos("token"), ErrorPermiso);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("lee los mensajes, quita el ruido y los ordena del más antiguo al más nuevo", async () => {
    const msg = (id: string, asunto: string, fecha: string) => ({
      id,
      internalDate: fecha,
      payload: {
        headers: [{ name: "Subject", value: asunto }],
        mimeType: "text/plain",
        body: { data: b64url("x") },
      },
    });
    const respuestas: Record<string, unknown> = {
      a: msg("a", "Entrevista", "20"),
      b: msg("b", "47 personas han visitado tu perfil", "5"),
      c: msg("c", "Tu solicitud", "10"),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const id = /messages\/(\w+)\?/.exec(url)?.[1];
        const cuerpo = id ? respuestas[id] : { messages: [{ id: "a" }, { id: "b" }, { id: "c" }] };
        return Response.json(cuerpo);
      }),
    );
    try {
      assert.deepEqual(
        (await leeCorreos("token")).map((c) => c.id),
        ["c", "a"],
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
