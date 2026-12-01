const db = require("../config/db");

// Multa por día de mora (misma que CobranzaColegiosTab)
const MULTA_POR_DIA = 1000;

const ColegioCobranza = {
  MULTA_POR_DIA,

  // Total cobrado, con la misma fórmula que la pantalla de cobranza:
  // importe del curso x meses + días de mora x 1.000 + examen - descuento
  calcularTotal: (cobranza, importe) =>
    Math.max(
      0,
      importe * (Number(cobranza.ColegioCobranzaMes) || 0) +
        (Number(cobranza.ColegioCobranzaDiasMora) || 0) * MULTA_POR_DIA +
        (Number(cobranza.ColegioCobranzaExamen) || 0) -
        (Number(cobranza.ColegioCobranzaDescuento) || 0)
    ),

  // Alumno con su colegio (grupo de gasto) e importe de la cuota de su curso
  getNominaConCurso: async (nominaId, q = db) => {
    const result = await q.query(
      `SELECT n."NominaId", n."NominaNombre", n."NominaApellido", n."ColegioId",
              col."ColegioNombre", col."TipoGastoId", col."TipoGastoGrupoId",
              cur."ColegioCursoImporte"
       FROM "nomina" n
       LEFT JOIN "colegio" col ON col."ColegioId" = n."ColegioId"
       LEFT JOIN "colegiocurso" cur
         ON cur."ColegioId" = n."ColegioId" AND cur."ColegioCursoId" = n."ColegioCursoId"
       WHERE n."NominaId" = $1`,
      [nominaId]
    );
    return result.rows[0];
  },

  // Detalle del registro de caja de una cobranza, con el formato de
  // CobranzaColegiosTab (el "NominaId:<id> ColegioCobranzaId:<id>" la vincula:
  // ver getRegistrosDeCobranza en el controller)
  detalleRegistro: (nomina, colegioCobranzaId) =>
    `Cobranza Colegio: ${(nomina.ColegioNombre || "").trim().slice(0, 80)} - Nómina: ${(
      nomina.NominaApellido || ""
    ).trim().slice(0, 50)}, ${(nomina.NominaNombre || "").trim().slice(0, 50)} | NominaId:${
      nomina.NominaId
    } ColegioCobranzaId:${colegioCobranzaId}`,

  getAll: async () => {
    const result = await db.query(
      `SELECT cc.*,
        c."CajaDescripcion",
        n."NominaNombre",
        n."NominaApellido",
        u."UsuarioNombre"
      FROM "colegiocobranza" cc
      LEFT JOIN "caja" c ON cc."CajaId" = c."CajaId"
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"`
    );
    return result.rows;
  },

  // `q` permite correr la consulta dentro de una transacción (client de pg)
  getById: async (id, q = db) => {
    const result = await q.query(
      `SELECT cc.*,
        c."CajaDescripcion",
        n."NominaNombre",
        n."NominaApellido",
        u."UsuarioNombre"
      FROM "colegiocobranza" cc
      LEFT JOIN "caja" c ON cc."CajaId" = c."CajaId"
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"
      WHERE cc."ColegioCobranzaId" = $1`,
      [id]
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  },

  getAllPaginated: async (
    limit,
    offset,
    sortBy = "ColegioCobranzaId",
    sortOrder = "DESC",
    filters = {}
  ) => {
    const allowedSortFields = [
      "ColegioCobranzaId",
      "CajaId",
      "ColegioCobranzaFecha",
      "NominaId",
      "ColegioCobranzaMesPagado",
      "ColegioCobranzaMes",
      "ColegioCobranzaDiasMora",
      "ColegioCobranzaExamen",
      "UsuarioId",
      "ColegioCobranzaDescuento",
    ];
    const allowedSortOrders = ["ASC", "DESC"];

    const sortField = allowedSortFields.includes(sortBy)
      ? sortBy
      : "ColegioCobranzaId";
    const order = allowedSortOrders.includes(sortOrder.toUpperCase())
      ? sortOrder.toUpperCase()
      : "DESC";

    // Construye los filtros dinámicamente (rango de fechas + categóricos)
    const { fechaDesde, fechaHasta, cajaId, colegioId } = filters;
    const conditions = [];
    const params = [];
    if (fechaDesde) {
      params.push(fechaDesde);
      conditions.push(`cc."ColegioCobranzaFecha"::date >= $${params.length}::date`);
    }
    if (fechaHasta) {
      params.push(fechaHasta);
      conditions.push(`cc."ColegioCobranzaFecha"::date <= $${params.length}::date`);
    }
    if (cajaId) {
      params.push(cajaId);
      conditions.push(`cc."CajaId" = $${params.length}`);
    }
    if (colegioId) {
      params.push(colegioId);
      conditions.push(`n."ColegioId" = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const query = `
      SELECT cc.*,
        c."CajaDescripcion",
        n."NominaNombre",
        n."NominaApellido",
        u."UsuarioNombre"
      FROM "colegiocobranza" cc
      LEFT JOIN "caja" c ON cc."CajaId" = c."CajaId"
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"
      ${where}
      ORDER BY cc."${sortField}" ${order}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const result = await db.query(query, [...params, limit, offset]);

    const countResult = await db.query(
      `SELECT COUNT(*) as total
      FROM "colegiocobranza" cc
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      ${where}`,
      params
    );

    return {
      data: result.rows,
      pagination: {
        totalItems: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit),
        currentPage: Math.floor(offset / limit) + 1,
        itemsPerPage: limit,
      },
    };
  },

  search: async (
    term,
    limit,
    offset,
    sortBy = "ColegioCobranzaId",
    sortOrder = "DESC",
    filters = {}
  ) => {
    const allowedSortFields = [
      "ColegioCobranzaId",
      "CajaId",
      "ColegioCobranzaFecha",
      "NominaId",
      "ColegioCobranzaMesPagado",
      "ColegioCobranzaMes",
      "ColegioCobranzaDiasMora",
      "ColegioCobranzaExamen",
      "UsuarioId",
      "ColegioCobranzaDescuento",
    ];
    const allowedSortOrders = ["ASC", "DESC"];

    const sortField = allowedSortFields.includes(sortBy)
      ? sortBy
      : "ColegioCobranzaId";
    const order = allowedSortOrders.includes(sortOrder.toUpperCase())
      ? sortOrder.toUpperCase()
      : "DESC";

    // Grupo de búsqueda por texto (un mismo valor en todos los campos)
    const searchValue = `%${term}%`;
    const params = [searchValue];
    const searchGroup = `(
        CAST(cc."ColegioCobranzaId" AS TEXT) ILIKE $1
        OR CAST(cc."CajaId" AS TEXT) ILIKE $1
        OR cc."ColegioCobranzaFecha"::TEXT ILIKE $1
        OR CAST(cc."NominaId" AS TEXT) ILIKE $1
        OR cc."ColegioCobranzaMesPagado" ILIKE $1
        OR cc."ColegioCobranzaMes" ILIKE $1
        OR CAST(cc."ColegioCobranzaDiasMora" AS TEXT) ILIKE $1
        OR cc."ColegioCobranzaExamen" ILIKE $1
        OR CAST(cc."UsuarioId" AS TEXT) ILIKE $1
        OR CAST(cc."ColegioCobranzaDescuento" AS TEXT) ILIKE $1
        OR c."CajaDescripcion" ILIKE $1
        OR n."NominaNombre" ILIKE $1
        OR n."NominaApellido" ILIKE $1
        OR u."UsuarioNombre" ILIKE $1
      )`;

    // Filtros adicionales (rango de fechas + categóricos)
    const { fechaDesde, fechaHasta, cajaId, colegioId } = filters;
    const conditions = [searchGroup];
    if (fechaDesde) {
      params.push(fechaDesde);
      conditions.push(`cc."ColegioCobranzaFecha"::date >= $${params.length}::date`);
    }
    if (fechaHasta) {
      params.push(fechaHasta);
      conditions.push(`cc."ColegioCobranzaFecha"::date <= $${params.length}::date`);
    }
    if (cajaId) {
      params.push(cajaId);
      conditions.push(`cc."CajaId" = $${params.length}`);
    }
    if (colegioId) {
      params.push(colegioId);
      conditions.push(`n."ColegioId" = $${params.length}`);
    }
    const where = `WHERE ${conditions.join(" AND ")}`;

    const searchQuery = `
      SELECT cc.*,
        c."CajaDescripcion",
        n."NominaNombre",
        n."NominaApellido",
        u."UsuarioNombre"
      FROM "colegiocobranza" cc
      LEFT JOIN "caja" c ON cc."CajaId" = c."CajaId"
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"
      ${where}
      ORDER BY cc."${sortField}" ${order}
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `;

    const result = await db.query(searchQuery, [...params, limit, offset]);

    const countResult = await db.query(
      `SELECT COUNT(*) as total
      FROM "colegiocobranza" cc
      LEFT JOIN "caja" c ON cc."CajaId" = c."CajaId"
      LEFT JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"
      ${where}`,
      params
    );

    return {
      data: result.rows,
      pagination: {
        totalItems: countResult.rows[0].total,
        totalPages: Math.ceil(countResult.rows[0].total / limit),
        currentPage: Math.floor(offset / limit) + 1,
        itemsPerPage: limit,
      },
    };
  },

  // `q` permite crearla dentro de una transacción (client de pg)
  // ColegioCobranzaImporte: importe de la cuota con el que se cobró (el que
  // usó la pantalla para el monto en caja). Si no viene, se toma el importe
  // actual del curso del alumno.
  create: async (cobranzaData, q = db) => {
    const importe = Number(cobranzaData.ColegioCobranzaImporte);
    const query = `
      INSERT INTO "colegiocobranza" (
        "CajaId",
        "ColegioCobranzaFecha",
        "NominaId",
        "ColegioCobranzaMesPagado",
        "ColegioCobranzaMes",
        "ColegioCobranzaDiasMora",
        "ColegioCobranzaExamen",
        "UsuarioId",
        "ColegioCobranzaDescuento",
        "ColegioCobranzaImporte"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9,
        COALESCE($10::numeric, (
          SELECT cur."ColegioCursoImporte"
          FROM "nomina" n
          JOIN "colegiocurso" cur
            ON cur."ColegioId" = n."ColegioId" AND cur."ColegioCursoId" = n."ColegioCursoId"
          WHERE n."NominaId" = $3
        ), 0)
      ) RETURNING "ColegioCobranzaId"
    `;

    const result = await q.query(
      query,
      [
        cobranzaData.CajaId,
        cobranzaData.ColegioCobranzaFecha,
        cobranzaData.NominaId,
        cobranzaData.ColegioCobranzaMesPagado,
        cobranzaData.ColegioCobranzaMes,
        cobranzaData.ColegioCobranzaDiasMora,
        cobranzaData.ColegioCobranzaExamen,
        cobranzaData.UsuarioId,
        cobranzaData.ColegioCobranzaDescuento,
        Number.isFinite(importe) && importe >= 0 ? importe : null,
      ]
    );

    const cobranza = await ColegioCobranza.getById(result.rows[0].ColegioCobranzaId, q);
    return cobranza;
  },

  update: async (id, cobranzaData, q = db) => {
    let updateFields = [];
    let values = [];
    let paramIndex = 1;

    const camposActualizables = [
      "CajaId",
      "ColegioCobranzaFecha",
      "NominaId",
      "ColegioCobranzaMesPagado",
      "ColegioCobranzaMes",
      "ColegioCobranzaDiasMora",
      "ColegioCobranzaExamen",
      "UsuarioId",
      "ColegioCobranzaDescuento",
      "ColegioCobranzaImporte",
    ];

    camposActualizables.forEach((campo) => {
      if (
        cobranzaData[campo] !== undefined &&
        cobranzaData[campo] !== null &&
        cobranzaData[campo] !== ""
      ) {
        updateFields.push(`"${campo}" = $${paramIndex}`);
        paramIndex++;
        // Convertir a número si es necesario
        if (
          campo === "CajaId" ||
          campo === "NominaId" ||
          campo === "UsuarioId" ||
          campo === "ColegioCobranzaDiasMora"
        ) {
          values.push(Number(cobranzaData[campo]));
        } else if (
          campo === "ColegioCobranzaDescuento" ||
          campo === "ColegioCobranzaImporte"
        ) {
          values.push(Number(cobranzaData[campo]) || 0);
        } else {
          values.push(cobranzaData[campo]);
        }
      }
    });

    if (updateFields.length === 0) {
      // Si no hay campos para actualizar, devolver la cobranza actual sin cambios
      const cobranza = await ColegioCobranza.getById(id, q);
      return cobranza;
    }

    values.push(id);

    const query = `
      UPDATE "colegiocobranza"
      SET ${updateFields.join(", ")}
      WHERE "ColegioCobranzaId" = $${paramIndex}
    `;

    const result = await q.query(query, values);

    if (result.rowCount === 0) {
      return null;
    }

    // Obtener el registro actualizado
    const cobranza = await ColegioCobranza.getById(id, q);
    return cobranza;
  },

  delete: async (id, q = db) => {
    const result = await q.query(
      'DELETE FROM "colegiocobranza" WHERE "ColegioCobranzaId" = $1',
      [id]
    );
    return result.rowCount > 0;
  },

  // Cobranzas de un colegio en un rango de fechas, con alumno, curso e
  // importe de la cuota. Ordenado por curso y alumno para el reporte.
  // cajaIds: lista opcional de CajaId a incluir (vacía = todas)
  getReporteCobranzas: async (fechaDesde, fechaHasta, colegioId, cajaIds) => {
    const params = [fechaDesde, fechaHasta, colegioId];
    let filtroCajas = "";
    if (Array.isArray(cajaIds) && cajaIds.length > 0) {
      params.push(cajaIds.map(Number));
      filtroCajas = `AND cc."CajaId" = ANY($${params.length}::int[])`;
    }
    const result = await db.query(
      `SELECT cc.*,
        n."NominaNombre",
        n."NominaApellido",
        n."ColegioId",
        n."ColegioCursoId",
        col."ColegioNombre",
        col."ColegioComision",
        cur."ColegioCursoNombre",
        cur."ColegioCursoImporte",
        -- Importe con el que se cobró; el del curso sólo si falta (cobranza
        -- cargada antes de existir la columna y no completada)
        COALESCE(cc."ColegioCobranzaImporte", cur."ColegioCursoImporte") AS "ImporteCobrado",
        u."UsuarioNombre"
      FROM "colegiocobranza" cc
      JOIN "nomina" n ON cc."NominaId" = n."NominaId"
      LEFT JOIN "colegio" col ON n."ColegioId" = col."ColegioId"
      LEFT JOIN "colegiocurso" cur ON n."ColegioId" = cur."ColegioId" AND n."ColegioCursoId" = cur."ColegioCursoId"
      LEFT JOIN "usuario" u ON cc."UsuarioId" = u."UsuarioId"
      WHERE n."ColegioId" = $3
        AND cc."ColegioCobranzaFecha"::date >= $1::date
        AND cc."ColegioCobranzaFecha"::date <= $2::date
        ${filtroCajas}
      ORDER BY cur."ColegioCursoNombre", n."NominaApellido", n."NominaNombre", cc."ColegioCobranzaFecha"`,
      params
    );
    return result.rows;
  },
};

module.exports = ColegioCobranza;
