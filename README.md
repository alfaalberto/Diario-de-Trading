# Diario de Trading (MES y otros futuros)

Diario de trading **simple, rápido y completo** para futuros (MES por defecto, también ES, MNQ, NQ, MYM, YM, M2K, MGC, GC, MCL, CL y un instrumento personalizado).

Sin dependencias, sin instalación, sin servidor. Solo abre el HTML en tu navegador.

## Cómo usarlo

1. Abre `index.html` con doble clic (Chrome/Edge/Firefox).
2. Pulsa **+ Nueva operación** y registra tus trades.
3. Los datos se guardan automáticamente en `localStorage` de tu navegador.

> La primera vez verás 5 operaciones de demo. Bórralas y empieza a registrar las tuyas.

## Qué incluye

- **Dashboard** con métricas clave: P&L total, Win rate, Profit factor, Expectancy, mejor/peor trade.
- **Curva de equity** acumulada y **distribución de P&L por instrumento**.
- **Filtros**: por rango de fechas, instrumento, resultado (ganadora / perdedora / break-even) y búsqueda libre (setup, notas, emoción, errores).
- **Cálculo automático** de:
  - P&L neto (descontando comisiones)
  - Puntos y ticks
  - **R múltiple** (si registras Stop Loss)
- **Campos por operación**: fecha/hora, instrumento, lado (long/short), contratos, entrada, salida, SL, TP, comisión, setup, emoción, errores (multi-selección), notas.
- **Exportar** a CSV + JSON con un clic. **Importar** JSON para restaurar.

## Valores de tick / punto incluidos

| Símbolo | Mercado                | $/punto | Tick   |
|---------|------------------------|--------:|-------:|
| MES     | Micro E-mini S&P 500   | 5       | 0.25   |
| ES      | E-mini S&P 500         | 50      | 0.25   |
| MNQ     | Micro E-mini Nasdaq    | 2       | 0.25   |
| NQ      | E-mini Nasdaq 100      | 20      | 0.25   |
| MYM     | Micro E-mini Dow       | 0.50    | 1      |
| YM      | E-mini Dow             | 5       | 1      |
| M2K     | Micro E-mini Russell   | 5       | 0.10   |
| MGC     | Micro Gold             | 10      | 0.10   |
| GC      | Gold                   | 100     | 0.10   |
| MCL     | Micro Crude Oil        | 100     | 0.01   |
| CL      | Crude Oil              | 1000    | 0.01   |

## Buenas prácticas

- Registra cada operación **al cerrarla**, mientras la tienes fresca.
- Sé honesto con la **emoción** y los **errores**: ahí está el oro del diario.
- Exporta a CSV/JSON al final de cada semana como respaldo.
- Revisa la curva de equity y filtra por setup para detectar qué funciona y qué no.

## Archivos

- `index.html` — UI (Tailwind + Chart.js por CDN)
- `app.js` — lógica, estadísticas y persistencia
- `README.md` — esta guía
