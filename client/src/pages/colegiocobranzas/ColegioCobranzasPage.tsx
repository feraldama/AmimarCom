import { CreditCard } from "lucide-react";
import { useEffect, useState, useCallback } from "react";
import {
  getColegioCobranzas,
  deleteColegioCobranza,
  searchColegioCobranzas,
  createColegioCobranza,
  updateColegioCobranza,
} from "../../services/colegiocobranza.service";
import ColegioCobranzasList from "../../components/colegiocobranzas/ColegioCobranzasList";
import Pagination from "../../components/common/Pagination";
import PageHeader from "../../components/common/PageHeader";
import FilterPanel, { FilterSelect } from "../../components/common/FilterPanel";
import { getCajas } from "../../services/cajas.service";
import { getColegios } from "../../services/colegio.service";
import Swal from "sweetalert2";
import { confirmarEliminacionConMotivo } from "../../utils/confirmarEliminacion";
import { usePermiso } from "../../hooks/usePermiso";
import { exportarExcel } from "../../utils/excelExport";
import { fechaHoyLocal } from "../../utils/utils";

// Multa por día de mora (misma que la pantalla de cobro y el reporte)
const MULTA_POR_DIA = 1000;

const num = (v: unknown) => Number(v) || 0;

// Total abonado con la cuota con la que se cobró (igual que el listado y el
// reporte): cuota x meses + mora x 1.000 + examen - descuento, nunca negativo
const totalAbonado = (c: ColegioCobranza) =>
  Math.max(
    0,
    num(c.ColegioCobranzaImporte) * num(c.ColegioCobranzaMes) +
      num(c.ColegioCobranzaDiasMora) * MULTA_POR_DIA +
      num(c.ColegioCobranzaExamen) -
      num(c.ColegioCobranzaDescuento)
  );

interface CajaOption {
  CajaId: number;
  CajaDescripcion: string;
}
interface ColegioOption {
  ColegioId: number;
  ColegioNombre: string;
}

interface Filtros {
  fechaDesde: string;
  fechaHasta: string;
  cajaId: string;
  colegioId: string;
}

const FILTROS_VACIOS: Filtros = {
  fechaDesde: "",
  fechaHasta: "",
  cajaId: "",
  colegioId: "",
};

interface ColegioCobranza {
  id: string | number;
  ColegioCobranzaId: string | number;
  CajaId: string | number;
  ColegioCobranzaFecha: string;
  NominaId: string | number;
  ColegioCobranzaMesPagado: string;
  ColegioCobranzaMes: string;
  ColegioCobranzaDiasMora: number;
  ColegioCobranzaExamen: string;
  UsuarioId: string | number;
  ColegioCobranzaDescuento: number;
  ColegioCobranzaImporte?: string | number | null;
  CajaDescripcion?: string;
  NominaNombre?: string;
  NominaApellido?: string;
  UsuarioNombre?: string;
  [key: string]: unknown;
}

interface Pagination {
  totalItems: number;
  totalPages: number;
  itemsPerPage?: number;
  [key: string]: unknown;
}

export default function ColegioCobranzasPage() {
  const [cobranzasData, setCobranzasData] = useState<{
    cobranzas: ColegioCobranza[];
    pagination: Pagination;
  }>({ cobranzas: [], pagination: { totalItems: 0, totalPages: 1 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [appliedSearchTerm, setAppliedSearchTerm] = useState("");
  const [currentCobranza, setCurrentCobranza] =
    useState<ColegioCobranza | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [sortKey, setSortKey] = useState<string>("ColegioCobranzaId");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [appliedFiltros, setAppliedFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [cajas, setCajas] = useState<CajaOption[]>([]);
  const [colegios, setColegios] = useState<ColegioOption[]>([]);
  const [exporting, setExporting] = useState(false);
  const puedeCrear = usePermiso("COLEGIOCOBRANZA", "crear");
  const puedeEditar = usePermiso("COLEGIOCOBRANZA", "editar");
  const puedeEliminar = usePermiso("COLEGIOCOBRANZA", "eliminar");
  const puedeLeer = usePermiso("COLEGIOCOBRANZA", "leer");

  const fetchCobranzas = useCallback(async () => {
    try {
      setLoading(true);
      let data;
      if (appliedSearchTerm) {
        data = await searchColegioCobranzas(
          appliedSearchTerm,
          currentPage,
          itemsPerPage,
          sortKey,
          sortOrder,
          appliedFiltros
        );
      } else {
        data = await getColegioCobranzas(
          currentPage,
          itemsPerPage,
          sortKey,
          sortOrder,
          appliedFiltros
        );
      }
      setCobranzasData({
        cobranzas: data.data,
        pagination: data.pagination,
      });
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError("Error desconocido");
      }
    } finally {
      setLoading(false);
    }
  }, [
    currentPage,
    appliedSearchTerm,
    itemsPerPage,
    sortKey,
    sortOrder,
    appliedFiltros,
  ]);

  useEffect(() => {
    fetchCobranzas();
  }, [fetchCobranzas]);

  useEffect(() => {
    const cargarOpciones = async () => {
      try {
        const [cajasResp, colegiosResp] = await Promise.all([
          getCajas(1, 1000),
          getColegios(1, 1000),
        ]);
        setCajas(cajasResp.data || []);
        setColegios(colegiosResp.data || []);
      } catch {
        // Si fallan las opciones, los filtros simplemente quedan vacíos
      }
    };
    cargarOpciones();
  }, []);

  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [error]);

  const handleSearch = (term: string) => {
    setSearchTerm(term);
  };

  const applySearch = () => {
    setAppliedSearchTerm(searchTerm);
    setCurrentPage(1);
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      applySearch();
    }
  };

  const handleApplyFilter = () => {
    setAppliedFiltros(filtros);
    setCurrentPage(1);
  };

  const handleClearFilter = () => {
    setFiltros(FILTROS_VACIOS);
    setAppliedFiltros(FILTROS_VACIOS);
    setCurrentPage(1);
  };

  const handleDelete = async (cobranza: ColegioCobranza) => {
    const motivo = await confirmarEliminacionConMotivo();
    if (motivo === null) return;
    try {
      const response = await deleteColegioCobranza(
        cobranza.ColegioCobranzaId,
        motivo
      );
      Swal.fire({
        icon: "success",
        title: response?.message || "Cobranza eliminada exitosamente",
      });
      fetchCobranzas();
    } catch (error: unknown) {
      const err = error as { message?: string };
      const msg = err?.message || "No se pudo eliminar la cobranza";
      Swal.fire({
        icon: "warning",
        title: "No permitido",
        text: msg,
      });
    }
  };

  const handleCreate = () => {
    setCurrentCobranza(null);
    setIsModalOpen(true);
  };

  const handleEdit = (cobranza: ColegioCobranza) => {
    setCurrentCobranza(cobranza);
    setIsModalOpen(true);
  };

  const handleSubmit = async (cobranzaData: ColegioCobranza) => {
    let mensaje = "";
    try {
      if (currentCobranza) {
        const response = await updateColegioCobranza(
          currentCobranza.ColegioCobranzaId,
          cobranzaData
        );
        mensaje = response?.message || "Cobranza actualizada exitosamente";
      } else {
        const response = await createColegioCobranza(cobranzaData);
        mensaje = response.message || "Cobranza creada exitosamente";
      }

      setIsModalOpen(false);
      Swal.fire({
        position: "top-end",
        icon: "success",
        title: mensaje,
        showConfirmButton: false,
        timer: 2000,
      });
      fetchCobranzas();
    } catch (error) {
      // El service rechaza con el cuerpo de la respuesta ({ message }), no con un Error
      const msg = (error as { message?: string })?.message;
      setError(msg || "Error desconocido");
    }
  };

  // Exporta a Excel todas las cobranzas que coinciden con la búsqueda y los
  // filtros aplicados (no solo la página visible), en el orden actual.
  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const limit = Math.max(cobranzasData.pagination.totalItems || 0, 100000);
      const data = appliedSearchTerm
        ? await searchColegioCobranzas(appliedSearchTerm, 1, limit, sortKey, sortOrder, appliedFiltros)
        : await getColegioCobranzas(1, limit, sortKey, sortOrder, appliedFiltros);
      const registros: ColegioCobranza[] = data.data || [];
      if (registros.length === 0) {
        Swal.fire({
          icon: "info",
          title: "Sin datos",
          text: "No hay cobranzas para exportar con los filtros actuales.",
        });
        return;
      }
      await exportarExcel<ColegioCobranza>({
        nombreArchivo: `Cobranzas_${fechaHoyLocal()}.xlsx`,
        nombreHoja: "Cobranzas",
        filas: registros,
        columnas: [
          { header: "ID", value: (c) => num(c.ColegioCobranzaId), ancho: 8 },
          { header: "Caja", value: (c) => c.CajaDescripcion || String(c.CajaId), ancho: 18 },
          {
            header: "Fecha",
            value: (c) =>
              c.ColegioCobranzaFecha
                ? new Date(c.ColegioCobranzaFecha).toLocaleString("es-PY", {
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "",
            ancho: 18,
          },
          {
            header: "Nómina",
            value: (c) =>
              c.NominaNombre && c.NominaApellido
                ? `${c.NominaNombre.trim()} ${c.NominaApellido.trim()}`
                : String(c.NominaId),
            ancho: 40,
          },
          { header: "Mes Pagado", value: (c) => (c.ColegioCobranzaMesPagado || "").trim(), ancho: 22 },
          { header: "Cuota", value: (c) => num(c.ColegioCobranzaImporte), ancho: 12, formato: "#,##0" },
          { header: "Mes", value: (c) => num(c.ColegioCobranzaMes), ancho: 6 },
          { header: "Días Mora", value: (c) => num(c.ColegioCobranzaDiasMora), ancho: 10 },
          {
            header: "Multa",
            value: (c) => num(c.ColegioCobranzaDiasMora) * MULTA_POR_DIA,
            ancho: 12,
            formato: "#,##0",
            totalizar: true,
          },
          { header: "Examen", value: (c) => num(c.ColegioCobranzaExamen), ancho: 12, formato: "#,##0", totalizar: true },
          { header: "Descuento", value: (c) => num(c.ColegioCobranzaDescuento), ancho: 12, formato: "#,##0", totalizar: true },
          { header: "Total Abonado", value: totalAbonado, ancho: 15, formato: "#,##0", totalizar: true },
          { header: "Usuario", value: (c) => String(c.UsuarioId ?? "").trim(), ancho: 14 },
        ],
      });
    } catch (err) {
      const e = err as { message?: string };
      Swal.fire({
        icon: "error",
        title: "Error al exportar",
        text: e?.message || "No se pudo generar el archivo Excel.",
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleItemsPerPageChange = (newItemsPerPage: number) => {
    setItemsPerPage(newItemsPerPage);
    setCurrentPage(1);
  };

  if (!puedeLeer) return <div>No tienes permiso para ver las cobranzas.</div>;

  return (
    <div className="w-full">
      <PageHeader
        title="Administración de Cobranzas"
        subtitle={`${cobranzasData.pagination.totalItems || 0} registros`}
        icon={CreditCard}
      />
      {error && (
        <div className="mb-4 p-3 bg-danger-50 border border-danger-100 text-danger-600 rounded-lg text-sm">
          {error}
        </div>
      )}
      <FilterPanel
        fechaDesde={filtros.fechaDesde}
        fechaHasta={filtros.fechaHasta}
        onFechaDesdeChange={(v) =>
          setFiltros((p) => ({ ...p, fechaDesde: v }))
        }
        onFechaHastaChange={(v) =>
          setFiltros((p) => ({ ...p, fechaHasta: v }))
        }
        onApply={handleApplyFilter}
        onClear={handleClearFilter}
      >
        <FilterSelect
          label="Caja"
          value={filtros.cajaId}
          onChange={(v) => setFiltros((p) => ({ ...p, cajaId: v }))}
          options={cajas
            .slice()
            .sort((a, b) => a.CajaDescripcion.localeCompare(b.CajaDescripcion))
            .map((c) => ({ value: c.CajaId, label: c.CajaDescripcion }))}
        />
        <FilterSelect
          label="Colegio"
          value={filtros.colegioId}
          onChange={(v) => setFiltros((p) => ({ ...p, colegioId: v }))}
          options={colegios
            .slice()
            .sort((a, b) => a.ColegioNombre.localeCompare(b.ColegioNombre))
            .map((c) => ({ value: c.ColegioId, label: c.ColegioNombre }))}
        />
      </FilterPanel>
      <div className={loading ? "opacity-50 pointer-events-none" : ""}>
      <ColegioCobranzasList
        cobranzas={cobranzasData.cobranzas.map((c) => ({
          ...c,
          id: c.ColegioCobranzaId,
        }))}
        onDelete={
          puedeEliminar ? (cobranza) => handleDelete(cobranza) : undefined
        }
        onEdit={puedeEditar ? handleEdit : undefined}
        onCreate={puedeCrear ? handleCreate : undefined}
        onSearch={handleSearch}
        searchTerm={searchTerm}
        onKeyPress={handleKeyPress}
        onSearchSubmit={applySearch}
        isModalOpen={isModalOpen}
        onCloseModal={() => setIsModalOpen(false)}
        currentCobranza={
          currentCobranza
            ? { ...currentCobranza, id: currentCobranza.ColegioCobranzaId }
            : null
        }
        onSubmit={handleSubmit}
        sortKey={sortKey}
        sortOrder={sortOrder}
        onSort={(key, order) => {
          setSortKey(key);
          setSortOrder(order);
          setCurrentPage(1);
        }}
        onExport={puedeLeer ? handleExportExcel : undefined}
        exporting={exporting}
      />
      <Pagination
        currentPage={currentPage}
        totalPages={cobranzasData.pagination.totalPages}
        onPageChange={handlePageChange}
        itemsPerPage={itemsPerPage}
        onItemsPerPageChange={handleItemsPerPageChange}
        totalItems={cobranzasData.pagination.totalItems}
        currentItems={cobranzasData.pagination.itemsPerPage}
      />
      </div>
    </div>
  );
}
