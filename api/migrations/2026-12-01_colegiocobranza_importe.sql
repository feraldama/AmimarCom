-- Importe de la cuota al momento del cobro, en cada cobranza de colegio.
--
-- Antes la cobranza no guardaba el importe: la pantalla de cobro usaba el del
-- curso en ese momento para el monto en caja, pero el reporte de cobranzas y
-- la edición lo recalculaban con el importe ACTUAL del curso. Si después se
-- cambiaba la cuota del curso, el reporte dejaba de coincidir con la caja
-- (ej. Noemi Adorno, noviembre 2026: caja 10.233.000, reporte 10.683.000).
--
-- Las cobranzas existentes se completan con el importe que realmente entró en
-- caja, despejado de su registro (detalle "ColegioCobranzaId:<id>"):
--   importe = (monto en caja - mora x 1.000 - examen + descuento) / meses
-- Sin registro en caja, sin cuota (0 meses), con monto 0 (total recortado a
-- 0) o con un resultado negativo, se usa el importe actual del curso.
--
-- La columna queda nullable: la API usa el importe del curso si viene NULL
-- (por ejemplo, cobranzas cargadas por la API vieja entre la migración y el
-- deploy). Es idempotente: sólo completa las filas en NULL. Correr con el
-- usuario de la app ANTES DE DEPLOYAR la API.

BEGIN;

ALTER TABLE colegiocobranza
  ADD COLUMN IF NOT EXISTS "ColegioCobranzaImporte" numeric(14,2);

WITH caja AS (
  SELECT (substring("RegistroDiarioCajaDetalle" FROM 'ColegioCobranzaId:(\d+)'))::int AS cid,
         SUM("RegistroDiarioCajaMonto") AS monto
  FROM registrodiariocaja
  WHERE "RegistroDiarioCajaDetalle" LIKE '%ColegioCobranzaId:%'
  GROUP BY 1
),
calculo AS (
  SELECT cc."ColegioCobranzaId" AS id,
         cur."ColegioCursoImporte" AS importe_curso,
         CASE WHEN cc."ColegioCobranzaMes" > 0 AND caja.monto > 0
           THEN round((caja.monto
                       - cc."ColegioCobranzaDiasMora" * 1000
                       - cc."ColegioCobranzaExamen"
                       + cc."ColegioCobranzaDescuento") / cc."ColegioCobranzaMes", 2)
         END AS importe_caja
  FROM colegiocobranza cc
  JOIN nomina n ON n."NominaId" = cc."NominaId"
  LEFT JOIN colegiocurso cur
    ON cur."ColegioId" = n."ColegioId" AND cur."ColegioCursoId" = n."ColegioCursoId"
  LEFT JOIN caja ON caja.cid = cc."ColegioCobranzaId"
  WHERE cc."ColegioCobranzaImporte" IS NULL
)
UPDATE colegiocobranza cc
SET "ColegioCobranzaImporte" = CASE
      WHEN calculo.importe_caja >= 0 THEN calculo.importe_caja
      ELSE COALESCE(calculo.importe_curso, 0)
    END
FROM calculo
WHERE cc."ColegioCobranzaId" = calculo.id;

COMMIT;
