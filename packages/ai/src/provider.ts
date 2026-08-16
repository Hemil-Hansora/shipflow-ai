import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { env, isAiConfigured } from '@shipflow/env';
import type { LanguageModel } from 'ai';

export class AiNotConfiguredError extends Error {
  constructor() {
    super(
      'AI is not configured. Set AI_PROVIDER and the matching ANTHROPIC_API_KEY or OPENAI_API_KEY.',
    );
    this.name = 'AiNotConfiguredError';
  }
}

const DEFAULT_MODELS = {
  anthropic: 'claude-sonnet-4-5',
  openai: 'gpt-4.1',
} as const;

export function modelId(): string {
  const config = env();
  return config.AI_MODEL ?? DEFAULT_MODELS[config.AI_PROVIDER];
}

export function languageModel(): LanguageModel {
  if (!isAiConfigured()) throw new AiNotConfiguredError();
  const config = env();
  if (config.AI_PROVIDER === 'anthropic') {
    return createAnthropic({ apiKey: config.ANTHROPIC_API_KEY! })(modelId());
  }
  return createOpenAI({ apiKey: config.OPENAI_API_KEY! })(modelId());
}

export type AiUsage = { model: string; inputTokens: number; outputTokens: number };

export function toUsage(usage: {
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
}): AiUsage {
  return {
    model: modelId(),
    inputTokens: usage.inputTokens ?? 0,
    outputTokens: usage.outputTokens ?? 0,
  };
}
