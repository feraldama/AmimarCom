// Fecha de hoy (YYYY-MM-DD) en la zona horaria local. No usar
// toISOString(): está en UTC y en Paraguay (UTC-3) desde las 21:00 da mañana.
export const fechaHoyLocal = (): string => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
};

// Fecha y hora (YYYY-MM-DDTHH:mm) en la zona horaria local, para inputs
// datetime-local. Mismo motivo que arriba: toISOString() da la hora UTC (+3h).
export const fechaHoraLocal = (d: Date = new Date()): string => {
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}T${hh}:${min}`;
};

export const formatMiles = (value: number | string): string => {
  const parseToNumber = (value: number | string): number => {
    if (typeof value === "string") {
      // Si el string tiene un punto decimal (formato: "123.45" o "-123.45" o "123456.78")
      // Verificar si tiene exactamente un punto y después del punto hay dígitos
      // Manejar números negativos también
      const hasDecimalPoint = /^-?\d+\.\d+$/.test(value);
      if (hasDecimalPoint) {
        // Es un número decimal, parsearlo directamente
        return parseFloat(value);
      }
      // Si no tiene punto decimal, tratar puntos como separadores de miles
      return parseFloat(value.replace(/\./g, "").replace(",", "."));
    }
    return value;
  };
  const commission = parseToNumber(value);
  const roundedCommission = Math.round(commission);
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    useGrouping: true,
  }).format(roundedCommission);
};

/**
 * Formato con separadores de miles, mostrando hasta 2 decimales SOLO si el
 * valor tiene parte decimal distinta de cero. Ejemplos:
 *   100      -> "100"
 *   100.00   -> "100"
 *   100.5    -> "100,5"
 *   0.08     -> "0,08"
 *   1234.56  -> "1.234,56"
 */
export const formatMilesSmart = (value: number | string): string => {
  const num =
    typeof value === "string"
      ? parseFloat(value.replace(/\./g, "").replace(",", "."))
      : value;
  if (isNaN(num)) return "0";
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(num);
};

export const formatMilesWithDecimals = (value: number | string): string => {
  const parseToNumber = (value: number | string): number => {
    if (typeof value === "string") {
      // Si el string ya es un número válido, úsalo directamente
      if (/^\d+\.?\d*$/.test(value) && value.includes(".")) {
        return parseFloat(value);
      }
      // Si tiene formato español con comas como decimales
      return parseFloat(value.replace(/\./g, "").replace(",", "."));
    }
    return value;
  };
  const commission = parseToNumber(value);
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(commission);
};

// Formatea lo que el usuario tipea permitiendo hasta 2 decimales.
// La coma es el separador decimal; los puntos se tratan como separadores de
// miles. Preserva la coma/decimales mientras se está escribiendo.
export const formatMontoInput = (raw: string): string => {
  const cleaned = raw.replace(/[^\d,]/g, "");
  const firstComma = cleaned.indexOf(",");
  if (firstComma === -1) {
    return cleaned ? Number(cleaned).toLocaleString("es-ES") : "";
  }
  const intDigits = cleaned.slice(0, firstComma);
  const decDigits = cleaned
    .slice(firstComma + 1)
    .replace(/,/g, "")
    .slice(0, 2);
  const intFormatted = intDigits
    ? Number(intDigits).toLocaleString("es-ES")
    : "0";
  return `${intFormatted},${decDigits}`;
};

// Convierte el texto del input (formato es-ES) a número.
export const parseMonto = (raw: string): number => {
  const n = Number(String(raw).replace(/\./g, "").replace(",", "."));
  return isNaN(n) ? 0 : n;
};

// Convierte un número a texto para el input, mostrando decimales si los tiene.
export const montoToInput = (n: number): string =>
  n ? n.toLocaleString("es-ES", { maximumFractionDigits: 2 }) : "";

export const formatCurrency = (value: number) => {
  return new Intl.NumberFormat("es-PY", {
    style: "currency",
    currency: "PYG",
  }).format(value);
};

// Interfaz para los items del carrito
export interface CarritoItem {
  nombre: string;
  cantidad: number;
  precio: number;
}

// Interfaz para el cliente
export interface ClientePresupuesto {
  ClienteNombre: string;
  ClienteApellido: string;
}

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import Swal from "sweetalert2";

// Función para generar PDF de presupuesto
export const generatePresupuestoPDF = async (
  carrito: CarritoItem[],
  cliente?: ClientePresupuesto
) => {
  // Mostrar modal para ingresar observación
  const { value: observacion } = await Swal.fire({
    title: "Agregar Observación",
    input: "textarea",
    inputLabel: "Observación (opcional):",
    inputPlaceholder: "Escriba aquí la observación...",
    showCancelButton: true,
    confirmButtonText: "Generar PDF",
    cancelButtonText: "Cancelar",
    inputValidator: () => {
      // La observación es opcional, no hay validación
      return null;
    },
  });

  // Si el usuario canceló, no generar el PDF
  if (observacion === undefined) {
    return;
  }

  const doc = new jsPDF();
  const clienteNombre = cliente
    ? `${cliente.ClienteNombre} ${cliente.ClienteApellido}`.trim()
    : "SIN NOMBRE";

  // Agregar logo en la esquina superior derecha
  const logo = new Image();
  logo.src = "/src/assets/img/logo.jpg";
  doc.addImage(logo, "JPEG", 165, 10, 20, 20);

  // Agregar fecha y hora actual
  const fechaActual = new Date();
  const dia = String(fechaActual.getDate()).padStart(2, "0");
  const mes = String(fechaActual.getMonth() + 1).padStart(2, "0");
  const año = fechaActual.getFullYear();
  const horas = String(fechaActual.getHours()).padStart(2, "0");
  const minutos = String(fechaActual.getMinutes()).padStart(2, "0");
  const segundos = String(fechaActual.getSeconds()).padStart(2, "0");

  const fechaFormateada = `${dia}/${mes}/${año}`;
  const horaFormateada = `${horas}:${minutos}:${segundos}`;

  doc.setFontSize(22);
  doc.text("Presupuesto", 14, 20);
  doc.setFontSize(14);
  doc.text(`Fecha:    ${fechaFormateada} - Hora: ${horaFormateada}`, 14, 30);
  doc.setFontSize(14);
  doc.text(`Cliente:    ${clienteNombre}`, 14, 40);

  // Tabla de productos
  const headers = [["Producto", "Cantidad", "Precio Unitario", "Total"]];
  const body = carrito.map((item) => [
    item.nombre,
    String(item.cantidad),
    `Gs. ${item.precio.toLocaleString()}`,
    `Gs. ${(item.precio * item.cantidad).toLocaleString()}`,
  ]);

  autoTable(doc, {
    head: headers,
    body: body,
    startY: 45,
    headStyles: {
      fillColor: [13, 148, 136],
      textColor: 255,
      fontStyle: "bold",
    },
    bodyStyles: { fontSize: 12 },
    styles: { cellPadding: 2 },
    theme: "grid",
    margin: { left: 14, right: 14 },
  });

  // Calcular total
  const subtotal = carrito.reduce(
    (acc, item) => acc + item.precio * item.cantidad,
    0
  );
  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
      ?.finalY || 60;

  // Agregar observación si existe
  if (observacion && observacion.trim()) {
    doc.setFontSize(12);
    doc.text("Observación:", 14, finalY + 8);
    doc.setFontSize(12);
    // Dividir la observación en líneas si es muy larga
    const maxWidth = 180; // Ancho máximo del texto
    const lines = doc.splitTextToSize(observacion.trim(), maxWidth);
    doc.text(lines, 14, finalY + 14);

    // Ajustar la posición del total según si hay observación
    const observacionHeight = lines.length * 5; // Altura aproximada de las líneas
    doc.setFontSize(16);
    doc.text(
      `Total: Gs. ${subtotal.toLocaleString()}`,
      14,
      finalY + 12 + observacionHeight + 8
    );
  } else {
    // Si no hay observación, mostrar el total directamente
    doc.setFontSize(16);
    doc.text(`Total: Gs. ${subtotal.toLocaleString()}`, 14, finalY + 16);
  }

  doc.save("presupuesto.pdf");
};
