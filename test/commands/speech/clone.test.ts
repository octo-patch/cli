import { describe, it, expect, afterEach } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import cloneCommand from '../../../src/commands/speech/clone';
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

describe('speech clone command', () => {
  let server: MockServer;

  afterEach(() => {
    server?.close();
  });

  it('has the expected command name', () => {
    expect(cloneCommand.name).toBe('speech clone');
  });

  it('requires source audio in non-interactive mode', async () => {
    await expect(cloneCommand.execute(baseConfig, baseFlags)).rejects.toThrow(
      'Missing required argument: --audio',
    );
  });

  it('rejects unsupported source audio formats', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'mmx-clone-format-'));
    const audioPath = join(tempDir, 'sample.ogg');
    writeFileSync(audioPath, 'audio');

    try {
      await expect(cloneCommand.execute(baseConfig, {
        ...baseFlags,
        audio: audioPath,
        voiceId: 'clone_voice',
      })).rejects.toThrow('must be an mp3, m4a, or wav file');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('requires prompt audio and transcript together', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'mmx-clone-prompt-'));
    const audioPath = join(tempDir, 'sample.mp3');
    const promptAudioPath = join(tempDir, 'prompt.wav');
    writeFileSync(audioPath, 'audio');
    writeFileSync(promptAudioPath, 'prompt');

    try {
      await expect(cloneCommand.execute(baseConfig, {
        ...baseFlags,
        audio: audioPath,
        voiceId: 'clone_voice',
        promptAudio: promptAudioPath,
      })).rejects.toThrow('--prompt-audio and --prompt-text must be provided together');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('uploads clone and prompt audio before creating the voice', async () => {
    const purposes: string[] = [];
    let cloneBody: Record<string, unknown> = {};
    server = createMockServer({
      routes: {
        '/v1/files/upload': async (req) => {
          const form = await req.formData();
          const purpose = String(form.get('purpose'));
          purposes.push(purpose);
          return jsonResponse({
            file: { file_id: purpose === 'voice_clone' ? 101 : 202 },
            base_resp: { status_code: 0, status_msg: 'success' },
          });
        },
        '/v1/voice_clone': async (req) => {
          cloneBody = await req.json() as Record<string, unknown>;
          return jsonResponse({
            demo_audio: 'https://example.com/preview.mp3',
            base_resp: { status_code: 0, status_msg: 'success' },
          });
        },
      },
    });

    const tempDir = mkdtempSync(join(tmpdir(), 'mmx-clone-flow-'));
    const audioPath = join(tempDir, 'sample.mp3');
    const promptAudioPath = join(tempDir, 'prompt.m4a');
    writeFileSync(audioPath, 'audio');
    writeFileSync(promptAudioPath, 'prompt');

    try {
      const output = await captureStdout(() => cloneCommand.execute(
        { ...baseConfig, baseUrl: server.url },
        {
          ...baseFlags,
          audio: audioPath,
          voiceId: 'clone_voice',
          model: 'speech-2.6-hd',
          promptAudio: promptAudioPath,
          promptText: 'This is the prompt audio.',
          previewText: 'Preview this cloned voice.',
        },
      ));

      expect(purposes).toEqual(['voice_clone', 'prompt_audio']);
      expect(cloneBody).toEqual({
        file_id: 101,
        voice_id: 'clone_voice',
        model: 'speech-2.6-hd',
        clone_prompt: {
          prompt_audio: 202,
          prompt_text: 'This is the prompt audio.',
        },
        text: 'Preview this cloned voice.',
      });
      expect(JSON.parse(output).voice_id).toBe('clone_voice');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
