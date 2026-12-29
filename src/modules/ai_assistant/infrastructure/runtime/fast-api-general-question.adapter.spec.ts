import type { HttpService } from '@nestjs/axios';
import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { of } from 'rxjs';

import { FastApiAiRuntimeAdapter } from './fast-api-ai-runtime.adapter';

jest.mock('@nestjs/axios', () => ({
  HttpService: jest.fn(),
}));

function adapterReturning(data: unknown) {
  const post = jest.fn().mockReturnValue(of({ data }));
  const adapter = new FastApiAiRuntimeAdapter(
    { post } as unknown as HttpService,
    new ConfigService({
      AI_SERVICE_BASE_URL: 'http://ai.test',
      AI_INTERNAL_TOKEN: 'test-token',
    }),
  );
  return { adapter, post };
}

const generalIntent = {
  intent: 'GENERAL_QUESTION',
  writingAction: null,
  language: null,
  needsClarification: false,
};

const answer = {
  answer: 'React là thư viện JavaScript để xây giao diện.',
  usedModel: true,
  provider: 'ollama',
  model: 'qwen3:4b-instruct',
};

const request = { question: 'React là gì?', now: '2026-12-10T11:12:00.000Z' };

describe('FastApiAiRuntimeAdapter general questions (AI-GQ)', () => {
  it('accepts the GENERAL_QUESTION intent', async () => {
    const { adapter } = adapterReturning({
      result: generalIntent,
      provider: 'deterministic',
      model: 'intent-rules-v1',
    });
    await expect(
      adapter.classify({ instruction: 'React là gì?' }),
    ).resolves.toEqual(expect.objectContaining({ result: generalIntent }));
  });

  it('refuses question keys on a GENERAL_QUESTION intent', async () => {
    const { adapter } = adapterReturning({
      result: { ...generalIntent, questionKind: 'FREE' },
      provider: 'deterministic',
      model: 'intent-rules-v1',
    });
    await expect(
      adapter.classify({ instruction: 'React là gì?' }),
    ).rejects.toThrow(BadGatewayException);
  });

  it('posts only the question and the time, and returns the answer', async () => {
    const { adapter, post } = adapterReturning(answer);
    await expect(adapter.answerGeneralQuestion(request)).resolves.toEqual(
      answer,
    );
    expect(post).toHaveBeenCalledWith(
      'http://ai.test/internal/v1/general-question',
      request,
      expect.anything(),
    );
  });

  it('posts the earlier turns only when there are some', async () => {
    const history = [{ question: 'React là gì?', answer: 'Một thư viện.' }];
    const { adapter, post } = adapterReturning(answer);
    await adapter.answerGeneralQuestion({ ...request, history });
    await adapter.answerGeneralQuestion({ ...request, history: [] });
    expect(post).toHaveBeenNthCalledWith(
      1,
      'http://ai.test/internal/v1/general-question',
      { ...request, history },
      expect.anything(),
    );
    expect(post).toHaveBeenNthCalledWith(
      2,
      'http://ai.test/internal/v1/general-question',
      request,
      expect.anything(),
    );
  });

  it.each([
    ['an empty answer', { answer: '  ' }],
    ['a too long answer', { answer: 'a'.repeat(8001) }],
    ['a missing usedModel', { usedModel: undefined }],
    ['an extra key', { facts: {} }],
    ['an empty provider', { provider: '' }],
  ])('refuses %s', async (_label, change) => {
    const { adapter } = adapterReturning(
      JSON.parse(JSON.stringify({ ...answer, ...change })) as unknown,
    );
    await expect(adapter.answerGeneralQuestion(request)).rejects.toThrow(
      BadGatewayException,
    );
  });
});
