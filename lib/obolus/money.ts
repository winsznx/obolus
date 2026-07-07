const USDC_DECIMALS = BigInt(6);
const USDC_SCALE = BigInt(10) ** USDC_DECIMALS;
const ZERO = BigInt(0);

export function atomsToUsdc(atoms: bigint): string {
  const whole = atoms / USDC_SCALE;
  const fraction = atoms % USDC_SCALE;

  if (fraction === ZERO) return whole.toString();

  return `${whole}.${fraction.toString().padStart(Number(USDC_DECIMALS), "0").replace(/0+$/, "")}`;
}

export function usdcToAtoms(value: string): bigint {
  const trimmed = value.trim();
  const match = /^(\d+)(?:\.(\d{1,6})?)?$/.exec(trimmed);

  if (!match) {
    throw new Error(`Invalid USDC decimal amount: ${value}`);
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(Number(USDC_DECIMALS), "0"));
  return whole * USDC_SCALE + fraction;
}
