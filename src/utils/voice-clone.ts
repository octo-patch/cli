import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { fileUploadEndpoint } from '../client/endpoints';
import { requestJson } from '../client/http';
import type { Config } from '../config/schema';
import type { FileUploadResponse, VoiceCloneModel } from '../types/api';

export const VOICE_CLONE_MODELS = [
  'speech-2.8-hd',
  'speech-2.6-hd',
  'speech-02-hd',
  'speech-01-hd',
] as const satisfies readonly VoiceCloneModel[];

export const DEFAULT_VOICE_CLONE_MODEL = VOICE_CLONE_MODELS[0];
export const VOICE_CLONE_AUDIO_FORMATS = ['mp3', 'm4a', 'wav'] as const;

export type VoiceUploadPurpose = 'voice_clone' | 'prompt_audio';

export function isVoiceCloneModel(model: string): model is VoiceCloneModel {
  return VOICE_CLONE_MODELS.includes(model as VoiceCloneModel);
}

export function resolveVoiceAudioPath(filePath: string, flagName: string): string {
  const fullPath = resolve(filePath);
  if (!existsSync(fullPath)) {
    throw new Error(`${flagName} file not found: ${fullPath}`);
  }

  const format = extname(fullPath).slice(1).toLowerCase();
  if (!VOICE_CLONE_AUDIO_FORMATS.includes(format as typeof VOICE_CLONE_AUDIO_FORMATS[number])) {
    throw new Error(`${flagName} must be an mp3, m4a, or wav file.`);
  }

  return fullPath;
}

export async function uploadVoiceAudio(
  config: Config,
  filePath: string,
  purpose: VoiceUploadPurpose,
): Promise<string | number> {
  const formData = new FormData();
  const fileData = await readFile(filePath);
  formData.append('file', new Blob([fileData]), basename(filePath));
  formData.append('purpose', purpose);

  const response = await requestJson<FileUploadResponse>(config, {
    url: fileUploadEndpoint(config.baseUrl),
    method: 'POST',
    body: formData,
  });
  const fileId = response.file?.file_id;

  if (fileId === undefined || fileId === null || fileId === '') {
    throw new Error(`The ${purpose} upload did not return a file_id.`);
  }

  return fileId;
}
