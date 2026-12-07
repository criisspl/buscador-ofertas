import { abreFichas } from "./ayuda";
import { expect, test } from "@playwright/test";

test("filtra las candidaturas por estado y por búsqueda", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).nth(0).click();
  await page.getByRole("button", { name: "Guardar" }).nth(1).click();
  await page.getByRole("link", { name: "Candidaturas" }).click();
  await abreFichas(page);

  await expect(page.getByRole("button", { name: /^En marcha 2$/ })).toBeVisible();
  await page.getByLabel("Estado").first().selectOption("descartada");
  await expect(page.getByRole("button", { name: /^En marcha 1$/ })).toBeVisible();
  await expect(page.getByLabel("Estado")).toHaveCount(1);

  await page.getByRole("button", { name: /^Descartada 1$/ }).click();
  await abreFichas(page);
  await expect(page.getByLabel("Estado")).toHaveValue("descartada");

  await page.getByRole("button", { name: /^Todas 2$/ }).click();
  await abreFichas(page);
  await expect(page.getByLabel("Estado")).toHaveCount(2);
  await page.getByLabel("Buscar empresa o puesto").fill("zzz-no-existe");
  await expect(page.getByText("No hay candidaturas con este filtro")).toBeVisible();
});

test("las notas se autoguardan y la carta se copia y se descarga", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await page.getByRole("link", { name: "Candidaturas" }).click();
  await abreFichas(page);

  await page.getByLabel("Notas").fill("Hablé con RRHH");
  await expect(page.getByText("Guardado", { exact: true })).toBeVisible();
  await page.reload();
  await abreFichas(page);
  await expect(page.getByLabel("Notas")).toHaveValue("Hablé con RRHH");

  await expect(page.getByRole("button", { name: "Copiar carta" })).toHaveCount(0);
  await page.getByRole("button", { name: /Escribir carta/ }).click();
  await page.getByRole("button", { name: "Copiar carta" }).click();
  await expect(page.getByRole("button", { name: "Copiada" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/modo demo/);

  const descarga = page.waitForEvent("download");
  await page.getByRole("button", { name: /Descargar carta/ }).click();
  expect((await descarga).suggestedFilename()).toMatch(/^Carta-.+\.txt$/);
});

test("quitar una candidatura pide confirmación", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await page.getByRole("link", { name: "Candidaturas" }).click();
  await abreFichas(page);

  await page.getByRole("button", { name: "Quitar de la lista" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByLabel("Estado")).toHaveCount(1);

  await page.getByRole("button", { name: "Quitar de la lista" }).click();
  await page.getByRole("button", { name: "Quitar", exact: true }).click();
  await expect(page.getByText("Aún no has guardado ninguna oferta")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Aún no has guardado ninguna oferta")).toBeVisible();
});

test("los estados de seguimiento nuevos tienen su filtro", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await page.getByRole("link", { name: "Candidaturas" }).click();
  await abreFichas(page);

  await page.getByLabel("Estado").selectOption({ label: "No seleccionada" });
  await expect(page.getByRole("button", { name: /^No seleccionada 1$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^En marcha 0$/ })).toBeVisible();
  await page.getByRole("button", { name: /^No seleccionada 1$/ }).click();
  await abreFichas(page);
  await page.getByLabel("Estado").selectOption({ label: "Ya no disponible" });
  await expect(page.getByRole("button", { name: /^Ya no disponible 1$/ })).toBeVisible();
});

test("la ficha cerrada resume la oferta y al abrirla muestra por qué encaja", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: /Puntuar 6/ }).click();
  await expect(page.getByText(/Encaje:/)).toHaveCount(6);
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await page.getByRole("link", { name: "Candidaturas" }).click();

  const ficha = page.locator("details").first();
  await expect(ficha.locator("summary")).toContainText(/Encaje \d+\/100/);
  await expect(ficha.locator("summary")).toContainText("Guardada el");
  await expect(ficha.getByText("Por qué encaja:")).toBeHidden();
  await ficha.locator("summary").click();
  await expect(ficha.getByText("Por qué encaja:")).toBeVisible();
  await expect(ficha.getByRole("link", { name: "Abrir la oferta" })).toBeVisible();
});

test("el seguimiento por correo propone cambios y se aplican los elegidos", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Probar con datos de ejemplo" }).click();
  await expect(page.getByText("Modo demo: los datos")).toBeVisible();
  await page.getByRole("button", { name: "Guardar" }).first().click();
  await page.getByRole("link", { name: "Candidaturas" }).click();

  await page.getByRole("button", { name: "Revisar correo" }).click();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await page.getByRole("checkbox", { name: /Faro Studio/ }).uncheck();
  await page.getByRole("button", { name: "Aplicar 2 cambios" }).click();
  await expect(page.getByText("Listo: 2 cambios aplicados")).toBeVisible();

  await abreFichas(page);
  await expect(page.getByLabel("Estado")).toHaveValue("entrevista");
  await expect(page.getByLabel("Notas")).toHaveValue(/\(correo\): Te proponen una entrevista/);
});
