/**
 * Scales automation/SLA delays in `DEMO_MODE` using `DEMO_TIME_SCALE`
 * (for example, `60` compresses a 60-minute delay into 1 minute).
 */
export function computeScaledDelayMs(
  rawDelayMs: number,
  options: { demoMode: boolean; timeScale: number; minMs?: number },
): number {
  if (rawDelayMs <= 0) return 0;
  if (!options.demoMode || !Number.isFinite(options.timeScale) || options.timeScale <= 1) {
    return rawDelayMs;
  }
  const minFloor = options.minMs ?? 1_000;
  return Math.max(minFloor, Math.floor(rawDelayMs / options.timeScale));
}
