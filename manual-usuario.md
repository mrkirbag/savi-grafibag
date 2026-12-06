# Manual de Usuario · Sistema Administrativo
**Comercializadora e Importadora AG**

Bienvenido al manual de usuario del sistema administrativo de ventas, inventario y gestión fiscal. Esta guía explica paso a paso cómo operar cada módulo del sistema de forma clara y práctica.

---

## 1. Acceso al Sistema y Perfiles de Usuario

Al abrir la aplicación, ingresarás directamente a la pantalla de **Inicio de Sesión**.

- Escribe tu **Usuario** y **Contraseña** y haz clic en **Entrar al sistema**.
- Para salir de forma segura al terminar tu jornada, usa el botón **Cerrar sesión** en la parte inferior del menú lateral izquierdo.

El sistema maneja dos niveles de acceso:
- **Administrador:** Acceso total a todos los módulos (panel principal, tasas, clientes, inventario, compras, ventas, devoluciones, créditos, cotizaciones, reportes, usuarios y bitácora).
- **Empleado:** Acceso operativo a panel principal, tasas y retenciones, clientes, cotizaciones, ventas, devoluciones y créditos. No visualiza módulos administrativos sensibles como costos de compras, ajustes internos de inventario, reportes financieros globales, usuarios ni bitácora.

---

## 2. Panel Principal (Inicio)

Es tu centro de control diario. Al entrar verás:
- **Resumen operativo:** Acceso rápido a las tareas más frecuentes (nueva venta, clientes, productos, créditos).
- **Alertas de inventario:** Listado automático de productos **agotados** o con **stock bajo** para que puedas reponer mercancía a tiempo.

---

## 3. Tasas de Cambio

Antes de iniciar las operaciones del día, es recomendable verificar este módulo en el menú lateral:

- **Tasa Divisas (USD → Bs):** Tasa de cambio en bolívares utilizada para todas las conversiones entre USD y Bs en **Notas de Entrega**, **métodos de pago en bolívares**, **abonos** y **Cierre por Categorías** (`monto_usd × tasa_divisas` y `monto_bs ÷ tasa_divisas`).
- **Tasa BCV (USD → Bs):** Tasa oficial del Banco Central de Venezuela utilizada únicamente como referencia para calcular el **Precio BCV** a partir de bolívares (`precio_bs ÷ tasa_bcv`).

> **Importante:** Cada venta o compra guarda las tasas vigentes del momento en que se emitió, por lo que actualizar la tasa hoy no altera tus documentos históricos.

---

## 4. Gestión de Clientes

En el módulo **Clientes** puedes:
- **Registrar clientes nuevos:** Nombre o razón social, cédula o RIF y teléfono.
- **Buscar y editar:** Localiza rápidamente a cualquier cliente por nombre o documento y actualiza sus datos.
- **Saldo a Favor (Notas de Crédito):** En el listado de clientes verás una columna con el saldo disponible que tiene cada cliente por devoluciones a su favor, listo para usarse en próximas compras.
- **Consumidor final:** El sistema incluye un cliente genérico para ventas rápidas de mostrador que no requieran datos personalizados.

---

## 5. Inventario (Productos y Categorías)

*(Disponible para Administrador)*

Desde **Inventario** controlas todo tu catálogo de mercancía y su clasificación:
- **Gestión de Categorías:** Usa el botón **Categorías** (ubicado a la izquierda de **Agregar producto**) para crear, editar y eliminar categorías, viendo cuántos productos tiene asignados cada una.
- **Filtro por Categoría:** En la barra de búsqueda superior puedes filtrar los productos por categoría (o ver los que están *Sin categoría*) combinado con la búsqueda por nombre o código.
- **Registro completo:** Al agregar o editar un producto puedes definir su código, nombre, **descripción**, unidad de medida, **categoría**, costo y precios.
- **Precios diferenciados:** Al definir el **Precio en Divisas (USD)**, el sistema lo multiplica por la **Tasa Divisas** para obtener el precio en Bs y lo divide entre la **Tasa BCV** para calcular automáticamente el **Precio BCV (USD)** (editable manualmente si lo necesitas).
- **Control de Seriales:** Para equipos o artículos que lo requieran, puedes llevar el registro individual de sus números de serial al comprar y seleccionarlos al vender.
- **Movimientos manuales e historial:** Registra entradas o salidas especiales de mercancía (por ejemplo, ajustes o mermas) y consulta el historial completo de movimientos de cada artículo.

---

## 6. Compras (Notas de Entrega)

*(Disponible para Administrador)*

Al registrar una compra en **Compras → Registrar compra**, el documento queda bloqueado en modalidad **Nota de Entrega (Sin IVA)** para llevar el control directo de mercancía y costos:
- Permite indicar un **N° Nota / Referencia (opcional)** y el **RIF / C.I. del proveedor**.
- Si agregas un **producto nuevo** directamente desde la compra, puedes asignarle su **Categoría** de inmediato.
- Aumenta el stock de tus productos de inmediato y queda marcada como **NOTA ENTREGA**.

### Condición de Pago: Contado o A Crédito, Flete y Edición de Compras
Al registrar una compra puedes elegir cómo se paga:
- **Contado (Pagada):** La compra queda saldada de inmediato.
- **A Crédito (Cuenta por Pagar):** La deuda queda registrada a nombre del proveedor (puedes indicar un **Abono Inicial** opcional en USD si entregaste un adelanto) y pasa automáticamente al módulo de **Cuentas por Pagar**.
- **Gasto de Flete:** Si la compra incluye flete, marca **Registrar gasto de flete** e ingresa el monto en USD. Este monto **no se suma** al total de la factura de compra; queda guardado como constancia visual en el detalle de la compra y en el reporte de **Fletes**.
- **Precisión de 4 decimales:** Todos los costos, precios, impuestos y totales admiten y muestran hasta **4 decimales** para garantizar exactitud en montos unitarios y cálculos por volumen.
- **Editar datos de compra:** Si cometiste un error al cargar la cabecera (por ejemplo, la marcaste de contado y era a crédito, o necesitas corregir la fecha, el proveedor, el N° de factura o control), entra al detalle de la compra y usa **Editar datos de compra**.

### Proveedores
En el módulo **Proveedores** ves el directorio completo de tus proveedores junto con su cantidad de compras, total comprado y deuda pendiente. Cada vez que registras una compra con un proveedor nuevo, el sistema lo guarda automáticamente para que en próximas compras puedas seleccionarlo con un clic.

### Cuentas por Pagar (Deudas con Proveedores)
Desde el módulo **Cuentas por Pagar** en el menú lateral llevas el control consolidado de lo que debes a cada proveedor:
- **Vista agrupada por proveedor:** Ves una sola fila por proveedor con el total de compras a crédito, deuda total, total abonado y **saldo pendiente**.
- **Detalle y abonos:** Al entrar en **Ver / Abonar**, visualizas todas las compras a crédito de ese proveedor, su historial de pagos y puedes **registrar abonos** en **USD o Bolívares** (convertidos según la **Tasa Divisas**), aplicándolos a una nota específica o automáticamente a las deudas más antiguas.

### Importación y Exportación con Excel
En la barra superior de **Compras** cuentas con dos herramientas clave:
- **Importar desde Excel:** Carga inventario masivamente desde un archivo `.xlsx` (puedes descargar la **Plantilla (.xlsx)** directamente desde esa ventana) como **Nota de Entrega / Inventario Inicial (Sin IVA)**.
- **Exportar a Excel:** Descarga el listado completo de tus compras registradas en formato hoja de cálculo.

---

## 7. Ventas (Notas de Entrega)

El módulo de **Ventas** es el corazón de la operación diaria.

### Apertura y Cierre de Caja
- Para poder vender, debes tener abierto el **turno de caja del día** desde el módulo de Ventas. Si intentas facturar con la caja cerrada, el sistema te mostrará un aviso para ir a abrirla.
- Al finalizar la jornada, realizas el **cierre de caja** con el resumen de lo cobrado por método de pago.

### Cierre Diario (Ganancias por Venta y Producto)
- Desde el botón **Cierre Diario (Ganancias)** en la barra superior de **Ventas**, obtienes el reporte de rentabilidad de la fecha seleccionada:
  - **Total General del día:** Cantidad de ventas, unidades vendidas, **Costo Total**, **Valor de Venta Total**, **Ganancia Real Total** y porcentaje de margen (en USD y su equivalente en Bs a tasa BCV).
  - **Lista de ventas y desglose por producto:** Muestra cada venta (de contado o a crédito, calculada sobre el valor total de la venta) con su costo, valor de venta y ganancia, junto con la tabla detallada de cada producto vendido (`código`, `producto`, `cantidad`, `costo unitario`, `costo total`, `precio de venta`, `valor de venta` y `ganancia`).
  - **Exportación:** Puedes generar el documento mediante **Imprimir / Guardar PDF** o descargarlo con **Exportar Excel** (con hojas de `Resumen por Venta` y `Detalle por Producto`).

### Modalidad de Documento: Nota de Entrega en Divisas
Al emitir una venta (**Ventas → Agregar venta (Nota de Entrega)**), el documento opera únicamente como **Nota de Entrega en Divisas (Sin IVA)**:
- Trabaja directamente con el **precio en Divisas (USD)** y muestra su equivalente en **Bolívares (Bs)** calculado con la **Tasa Divisas**.
- No calcula IVA ni retenciones.

### Métodos de Pago y Condición de Venta
- **Venta de Contado:** Puedes cobrar en una sola moneda o combinar **pagos mixtos en USD y Bolívares** (convertidos según la **Tasa Divisas**):
  - **En USD:** Efectivo, Zelle, Binance, Nota de crédito.
  - **En Bolívares (Bs):** Transferencia, **Pago móvil**, Punto de venta.
- **Venta a Crédito:** Puedes dejar la venta como crédito (total o con un pago inicial) asociada a un cliente para hacerle seguimiento desde el módulo de Cuentas por Cobrar.
- **Gasto de Flete (opcional):** Si una venta incluye flete, marca la casilla **Registrar monto de flete** e ingresa el monto en USD. El cliente paga exactamente el mismo total de la nota y el comprobante impreso no se altera; el flete queda registrado como constancia visual y se descuenta estadísticamente de la caja y de las utilidades reales en **Reportes**.
- **Ganancia Aproximada (vista interna):** En el listado de **Ventas** y en la vista de detalle de cada venta se muestra la casilla **Ganancia Aproximada** (`≈`) en USD y Bs, calculada netamente como `precio de venta − costo de compra` de los productos (sin incluir fletes ni depender de abonos o créditos, pudiendo mostrar valores negativos). Nunca se imprime en las notas de entrega.
- **Impresión:** Al completar la venta puedes imprimir o reimprimir el comprobante en cualquier momento desde el detalle de la venta; los pagos recibidos se imprimen en la moneda y método seleccionados.

---

## 8. Cotizaciones

Desde **Cotizaciones** puedes preparar presupuestos formales para tus clientes antes de concretar la venta:
- Selecciona el cliente, agrega los productos y cantidades.
- Visualiza montos en USD y Bs según la tasa vigente.
- Imprime la cotización con los datos y logo de la empresa para entregarla al cliente (las cotizaciones no descuentan inventario hasta que se realice la venta).

---

## 9. Devoluciones

Cuando un cliente devuelve mercancía, ve al módulo **Devoluciones**:
- Busca la venta original y selecciona los productos y cantidades a devolver.
- El sistema reingresa automáticamente los productos devueltos al inventario (incluyendo seriales si aplica).
- Puedes registrar si la devolución se resuelve mediante **reintegro** o **nota de crédito**, dejando trazabilidad completa del motivo y monto.

---

## 10. Cuentas por Cobrar (Créditos y Abonos)

El módulo **Cuentas por Cobrar** te permite llevar el control consolidado de todo lo que tus clientes te deben:
- **Vista agrupada por cliente:** En lugar de ver cada venta por separado, ves una fila por **cliente** con la cantidad de ventas a crédito, su deuda total, lo abonado y su **saldo pendiente total**.
- **Plazo de 15 días y semáforo de vencimiento:** Cada venta a crédito cuenta con un plazo de **15 días** desde su fecha de emisión. El listado se ordena automáticamente mostrando primero las deudas más urgentes:
  - **Rojo (`VENCIDA`):** El plazo de 15 días ya se cumplió.
  - **Naranja (`PRÓXIMA` / `VENCE HOY`):** Faltan 3 días o menos para el vencimiento.
  - **Amarillo (`EN PLAZO`):** Cuentas vigentes con más de 3 días restantes.
  - **Verde (`SALDADA`):** Cuentas pagadas por completo.
- **Recordatorio por WhatsApp:** Cada cliente con saldo pendiente incluye el botón **WhatsApp** (tanto en la tabla principal como dentro del detalle) para enviarle un mensaje prellenado recordando su saldo pendiente y fecha de vencimiento.
- **Detalle y Abonos:** Al hacer clic en **Ver / Abonar** sobre un cliente puedes:
  - Ver todas sus ventas a crédito con su fecha de vencimiento y estado individual (con enlace al detalle de cada una).
  - Consultar el historial completo de abonos realizados por ese cliente.
  - **Registrar un nuevo abono** en **USD o Bolívares** (convertidos según la **Tasa Divisas**), eligiendo si deseas aplicarlo a una venta puntual o que el sistema lo distribuya automáticamente desde las más antiguas hasta las más recientes. Al saldarse por completo, la cuenta queda marcada como **Saldada**.

---

## 11. Cierre por Categorías

*(Disponible para Administrador)*

En el módulo **Cierre por Categorías** (en la sección **Detalle** del menú lateral) puedes controlar las ventas, costos y ganancias agrupadas por cada categoría de producto:
- **Consulta por Día o Período:** Selecciona las fechas **Desde** y **Hasta** (por defecto ambas en la fecha actual de Venezuela). Si ambas son iguales muestra el cierre de ese día; si son distintas suma todo el período seleccionado.
- **Resumen del Período:** Tarjetas con el total de **Productos Vendidos**, **Monto Total Vendido**, **Costo de Productos** y **Ganancia del Día**, expresados en **USD** y su equivalente en **Bs** según la **Tasa Divisas**.
- **Desglose por Categoría y Detalle de Productos:** Tabla con cada categoría y el botón **Ver productos** para abrir la ventana modal con el listado detallado de los artículos vendidos dentro de esa categoría.
- **Exportación e Impresión:** Descarga el reporte con **Exportar Excel** o imprímelo en formato **hoja Carta** con el botón **Imprimir**.

---

## 12. Reportes y Estadísticas

*(Disponible para Administrador)*

En **Reportes y Estadísticas** obtienes una visión clara del rendimiento del negocio:
- Filtros por rango de fechas para analizar períodos específicos.
- Gráficos interactivos de ventas, ingresos, productos más vendidos y comportamiento comercial.
- Resúmenes de operaciones fiscales y no fiscales (con precisión de hasta 4 decimales y descuento estadístico de fletes en caja y utilidades).
- **Reporte de Fletes:** Botón **Fletes** para consultar la constancia detallada de todos los fletes registrados en **Ventas** y **Compras** dentro de un rango de fechas (tipo de operación, ID de transacción, documento, fecha, cliente/proveedor, monto de flete y total), con exportación a Excel.
- **Mejores Clientes:** Botón **Mejores Clientes** para consultar el desempeño por cliente en el rango de fechas: clientes activos, volumen total comprado, **ticket promedio general**, gasto promedio por cliente y los rankings **Top 5 que más gastaron** (con `%` del total) y **Top 5 que más veces compraron**, incluyendo su **ticket promedio por compra** y fecha de última compra, con impresión y exportación a Excel.
- Opción para exportar o capturar los reportes para tus presentaciones o controles contables.

---

## 13. Usuarios y Bitácora de Auditoría

*(Disponible para Administrador)*

- **Usuarios:** Crea cuentas nuevas para tu equipo asignando el rol **Administrador** o **Empleado**, cambia contraseñas o administra accesos.
- **Bitácoras:** Registro automático e inalterable de todas las acciones importantes realizadas en el sistema (inicios de sesión, cambios de tasa, compras, ventas, devoluciones, abonos y movimientos de inventario), indicando qué usuario la hizo y en qué fecha y hora.
