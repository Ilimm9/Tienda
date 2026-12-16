package infrastructure

import (
	"time"

	"tienda/backend/internal/domain"

	"github.com/xuri/excelize/v2"
)

// HojaExcel es una tabla con encabezados; cada celda es texto, número, fecha local, `domain.Centavos` o `domain.Cantidad`.
type HojaExcel struct {
	Nombre      string
	Encabezados []string
	Anchos      []float64
	Filas       [][]any
}

// LibroExcel genera un .xlsx con una hoja por tabla, encabezado fijo, filtros y formato de dinero y fecha.
func LibroExcel(hojas ...HojaExcel) ([]byte, error) {
	f := excelize.NewFile()
	defer f.Close()
	formatoDinero, formatoFecha := `"$"#,##0.00;[Red]-"$"#,##0.00`, "dd/mm/yyyy hh:mm"
	dinero, err := f.NewStyle(&excelize.Style{CustomNumFmt: &formatoDinero})
	if err != nil {
		return nil, err
	}
	fecha, err := f.NewStyle(&excelize.Style{CustomNumFmt: &formatoFecha})
	if err != nil {
		return nil, err
	}
	negrita, err := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}})
	if err != nil {
		return nil, err
	}
	for i, hoja := range hojas {
		if i == 0 {
			err = f.SetSheetName("Sheet1", hoja.Nombre)
		} else {
			_, err = f.NewSheet(hoja.Nombre)
		}
		if err != nil {
			return nil, err
		}
		// La escritura por flujo mantiene baja la memoria con miles de tickets.
		w, err := f.NewStreamWriter(hoja.Nombre)
		if err != nil {
			return nil, err
		}
		for columna, ancho := range hoja.Anchos {
			if err := w.SetColWidth(columna+1, columna+1, ancho); err != nil {
				return nil, err
			}
		}
		if err := w.SetPanes(&excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"}); err != nil {
			return nil, err
		}
		encabezado := make([]any, len(hoja.Encabezados))
		for c, texto := range hoja.Encabezados {
			encabezado[c] = excelize.Cell{StyleID: negrita, Value: texto}
		}
		if err := w.SetRow("A1", encabezado); err != nil {
			return nil, err
		}
		for n, fila := range hoja.Filas {
			celdas := make([]any, len(fila))
			for c, valor := range fila {
				celdas[c] = valor
				switch v := valor.(type) {
				case domain.Centavos:
					celdas[c] = excelize.Cell{StyleID: dinero, Value: float64(v) / 100}
				case *domain.Centavos:
					celdas[c] = nil
					if v != nil {
						celdas[c] = excelize.Cell{StyleID: dinero, Value: float64(*v) / 100}
					}
				case domain.Cantidad:
					celdas[c] = v.Stock()
				case time.Time:
					celdas[c] = nil
					if !v.IsZero() {
						celdas[c] = excelize.Cell{StyleID: fecha, Value: v}
					}
				}
			}
			posicion, err := excelize.CoordinatesToCellName(1, n+2)
			if err != nil {
				return nil, err
			}
			if err := w.SetRow(posicion, celdas); err != nil {
				return nil, err
			}
		}
		if err := w.Flush(); err != nil {
			return nil, err
		}
		final, err := excelize.CoordinatesToCellName(len(hoja.Encabezados), len(hoja.Filas)+1)
		if err != nil {
			return nil, err
		}
		if err := f.AutoFilter(hoja.Nombre, "A1:"+final, nil); err != nil {
			return nil, err
		}
	}
	buffer, err := f.WriteToBuffer()
	if err != nil {
		return nil, err
	}
	return buffer.Bytes(), nil
}
