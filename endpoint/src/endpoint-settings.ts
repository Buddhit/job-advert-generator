import type { DailyLimits } from './daily-limit.js';

const DEFAULT_LIMITS: DailyLimits = { perVisitor: 20, perAddress: 100, total: 500 };

export type EndpointSettings = {
  openAiApiKey: string;
  model: string;
  hashSecret: string;
  limits: DailyLimits;
};

export type SettingsResult =
  | { ok: true; settings: EndpointSettings }
  | { ok: false; problems: string[] };

/**
 * @description Reads the endpoint's settings from environment variables and names every one
 * that is missing or wrong, so a bad deploy fails with a clear log line and spends nothing.
 * @param environment The process environment.
 * @returns The settings, or the list of problems. Values are never included in a problem.
 * @example readEndpointSettings(process.env);
 */
export function readEndpointSettings(
  environment: Record<string, string | undefined>,
): SettingsResult {
  const problems: string[] = [];
  const required = (name: string): string => {
    const value = environment[name]?.trim();
    if (!value) problems.push(`${name} is not set`);

    return value ?? '';
  };
  const limit = (name: string, fallback: number): number => {
    const value = environment[name]?.trim();
    if (!value) return fallback;

    const amount = Number(value);
    if (!Number.isInteger(amount) || amount < 1) problems.push(`${name} must be a whole number above 0`);

    return amount;
  };

  const settings: EndpointSettings = {
    openAiApiKey: required('OPENAI_API_KEY'),
    model: required('OPENAI_MODEL'),
    hashSecret: required('LIMIT_HASH_SECRET'),
    limits: {
      perVisitor: limit('DAILY_VISITOR_LIMIT', DEFAULT_LIMITS.perVisitor),
      perAddress: limit('DAILY_ADDRESS_LIMIT', DEFAULT_LIMITS.perAddress),
      total: limit('DAILY_TOTAL_LIMIT', DEFAULT_LIMITS.total),
    },
  };

  return problems.length ? { ok: false, problems } : { ok: true, settings };
}
