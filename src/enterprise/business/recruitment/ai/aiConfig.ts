/**
 * Shared AI cost-control config for every Recruitment AI feature.
 * RECRUITMENT_AI_MODEL: cheaper model than the global OPENAI_MODEL (unset = global model).
 * RECRUITMENT_AI_REASONING_EFFORT: minimal | low | medium | high. Set ONLY if the model supports
 * reasoning (e.g. the gpt-5 family); unset = parameter not sent.
 */
const effortRaw = process.env.RECRUITMENT_AI_REASONING_EFFORT?.trim();

export const AI_MODEL: string | undefined = process.env.RECRUITMENT_AI_MODEL?.trim() || undefined;

export const AI_REASONING_EFFORT = (["minimal", "low", "medium", "high"] as const).find(
  (effort) => effort === effortRaw,
);

export const AI_MODEL_LABEL: string = AI_MODEL ?? process.env.OPENAI_MODEL?.trim() ?? "default";