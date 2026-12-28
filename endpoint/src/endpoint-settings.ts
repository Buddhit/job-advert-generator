export type EndpointSettings = {
  openAiApiKey: string;
  model: string;
  hashSecret: string;
};

export type SettingsResult =
  | { ok: true; settings: EndpointSettings }
  | { ok: false; problems: string[] };

/**
 * @description Reads the endpoint's settings from environment variables and names every one
 * that is missing, so a bad deploy fails with a clear log line and spends nothing.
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

  const settings: EndpointSettings = {
    openAiApiKey: required('OPENAI_API_KEY'),
    model: required('OPENAI_MODEL'),
    hashSecret: required('LIMIT_HASH_SECRET'),
  };

  return problems.length ? { ok: false, problems } : { ok: true, settings };
}
