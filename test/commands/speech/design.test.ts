import { describe, it, expect, afterEach } from 'bun:test';
import designCommand from '../../../src/commands/speech/design';
import { createMockServer, jsonResponse, type MockServer } from '../../helpers/mock-server';
import type { Config } from '../../../src/config/schema';
import type { GlobalFlags } from '../../../src/types/flags';

const baseConfig: Config = {
  apiKey: 'test-key',
  region: 'global',
  baseUrl: 'https://api.minimax.io',
  output: 'json',
  timeout: 10,
  verbose: false,
  quiet: false,
  noColor: true,
  yes: false,
  dryRun: false,
  nonInteractive: true,
  async: false,
};

const baseFlags: GlobalFlags = {
  quiet: false,
  verbose: false,
  noColor: true,
  yes: false,
  dryRun: false,
  help: false,
  nonInteractive: true,
  async: false,
};

async function captureStdout(fn: () => Promise<void>): Promise<string> {
  const originalWrite = process.stdout.write;
  let output = '';
  process.stdout.write = ((chunk: string | Uint8Array) => {
    output += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf-8');
    return true;
  }) as typeof process.stdout.write;

  try {
    await fn();
    return output;
  } finally {
    process.stdout.write = originalWrite;
  }
}

describe('speech design command', () => {
  let server: MockServer;

  afterEach(() => {
    server?.close();
  });

  it('has the expected command name', () => {
    expect(designCommand.name).toBe('speech design');
  });

  it('requires a custom voice ID', async () => {
    await expect(designCommand.execute(baseConfig, {
      ...baseFlags,
      prompt: 'Warm, calm narrator',
    })).rejects.toThrow('Missing required argument: --voice-id');
  });

  it('sends the design request and parses the returned voice ID', async () => {
    let requestBody: Record<string, unknown> = {};
    server = createMockServer({
      routes: {
        '/v1/voice_design': async (req) => {
          requestBody = await req.json() as Record<string, unknown>;
          return jsonResponse({
            voice_id: 'designed_voice',
            trial_audio: 'abcdef',
            base_resp: { status_code: 0, status_msg: 'success' },
          });
        },
      },
    });

    const output = await captureStdout(() => designCommand.execute(
      { ...baseConfig, baseUrl: server.url, quiet: true },
      {
        ...baseFlags,
        prompt: 'Warm, calm narrator',
        voiceId: 'designed_voice',
        previewText: 'Welcome to the program.',
      },
    ));

    expect(requestBody).toEqual({
      prompt: 'Warm, calm narrator',
      voice_id: 'designed_voice',
      preview_text: 'Welcome to the program.',
    });
    expect(output).toBe('designed_voice\n');
  });
});
