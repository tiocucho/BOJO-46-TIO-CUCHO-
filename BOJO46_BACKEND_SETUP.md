# BOJO 46 — backend inicial (rama de desarrollo)

## Contenido
- `functions/index.js`: funciones callable de servidor para crear mesa, unirse, repartir cartas en servidor, declarar Desarre, pagar Centro, registrar acciones, consultar la mano privada y liquidar pozos A/B por niveles.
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

## Estado actual de pozos y Desarre
- El Centro se registra como aporte individual en el libro del Pozo A.
- `playerAction` acepta `pool: "A"` o `pool: "B"` para registrar cada aporte en el libro correspondiente; si se omite, se registra en A.
- Cada libro se divide por niveles de aportes acumulados. Quien corre conserva su aporte dentro del pozo, pero queda excluido como ganador.
- Cada nivel se liquida por separado y los empates se resuelven desde la Mano en sentido horario.
- `declareDesarre` permite un solo Desarre por mano, de 5.000 a 50.000 Gs. en múltiplos de 5.000; sustituye el importe del Centro y restringe las aperturas al jugador que declaró Desarre.
- La comisión fija de 2.000 Gs. se descuenta una sola vez de los pagos liquidados, distribuida desde los primeros pozos con ganador.

## Pendientes antes de habilitar la economía
- Completar y probar la prioridad de Desarre cuando dos jugadores tienen exactamente el mismo fondo; también falta cubrir todos los cruces entre Desarre, pozos laterales y all-in.
- Verificar con casos reales la semántica exacta de qué acciones alimentan Pozo A y Pozo B; el cliente debe enviar explícitamente `pool` al llamar `playerAction`.
- La API actual sigue siendo una base de desarrollo: faltan validación exhaustiva de secuencia de apuestas, rondas, turnos, descarte/reposición, pausas, desconexiones, recargas y retiros.
- Implementar pagos de Centro automáticos tras los 30 segundos, turnos y faltas por desconexión, timers, recargas, retiros, cierre por duración, espectador y abandono.
- Validar que el ranking y cálculo de cartas reflejen la regla de oro y el desempate con el reglamento íntegro.
- Revisión legal y proveedor de pagos en Paraguay antes de cualquier comisión o juego con dinero real.

## Pruebas
`npm test` desde la raíz del repositorio (requiere Node.js).
