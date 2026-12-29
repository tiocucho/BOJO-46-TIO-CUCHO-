# BOJO 46 — backend inicial (rama de desarrollo)

## Contenido
- `functions/index.js`: funciones callable de servidor para crear mesa, unirse, repartir cartas en servidor, pagar Centro, registrar acciones, consultar la mano privada y resolver una mano.
- `functions/package.json`: dependencias de Firebase Functions v2 y Admin SDK.
- `bojo46-engine.mjs`: motor puro de puntuación y utilidades.
- `bojo46-engine.test.mjs`: pruebas del motor puro.

## Seguridad y estado
Este backend es una base de desarrollo, NO una plataforma lista para dinero real. La comisión fija acordada es de `2.000 Gs.` por mano completada y se guarda como `simulation-only`; no hay procesamiento de pagos, transferencias ni retiros.
Las cartas privadas se guardan bajo `privateHands/{uid}` en la sala y solo deben entregarse mediante `getMyHand`. Las reglas de Realtime Database deben bloquear la lectura/escritura directa del cliente sobre `privateHands`, `hand`, `players/*/tableWallet`, `commissions` y el estado de juego. No sobrescribas las reglas actuales de Firebase sin integrar y revisar el archivo completo de reglas.

## Despliegue (cuando se integre la configuración existente)
1. Instalar Firebase CLI y autenticarte.
2. Instalar dependencias en `functions/`.
3. Integrar estas funciones con la configuración del proyecto Firebase `torneo-tio-cucho`.
4. Integrar reglas de Realtime Database con las reglas ya existentes (no reemplazarlas a ciegas).
5. Actualizar el cliente web para llamar funciones callable; el `index.html` actual todavía es un prototipo y no está conectado a estas funciones.
6. Ejecutar pruebas, pruebas de concurrencia y pruebas de seguridad en Emulator Suite antes de publicar.

## Pendientes de reglamento antes de habilitar la economía
- Validar los detalles de Pozo A/Pozo B y reparto de apuestas en todos los casos de Desarre y all-in.
- La resolución de esta primera versión solo acredita el pozo agregado al ganador; aún debe modelarse la distribución diferenciada de A/B y casos de apuestas aparte.
- Implementar pagos de Centro automáticos tras los 30 segundos, turnos y faltas por desconexión, timers, recargas, retiros, cierre por duración, espectador y abandono.
- Validar que el ranking y cálculo de cartas reflejen la regla de oro y el desempate con el reglamento íntegro.
- Revisión legal y proveedor de pagos en Paraguay antes de cualquier comisión o juego con dinero real.

## Pruebas
`npm test` desde la raíz del repositorio (requiere Node.js).
