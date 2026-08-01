import { defineCommand } from '../../command';
import { voiceCloneEndpoint } from '../../client/endpoints';
import { requestJson } from '../../client/http';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { formatOutput, detectOutputFormat } from '../../output/formatter';
import { promptOrFail } from '../../utils/prompt';
import {
  DEFAULT_VOICE_CLONE_MODEL,
  isVoiceCloneModel,
  resolveVoiceAudioPath,
  uploadVoiceAudio,
  VOICE_CLONE_MODELS,
} from '../../utils/voice-clone';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';
import type { VoiceCloneRequest, VoiceCloneResponse } from '../../types/api';

export default defineCommand({
  name: 'speech clone',
  description: 'Clone a voice from an audio sample',
  apiDocs: '/docs/api-reference/voice-cloning-clone',
  usage: 'mmx speech clone --audio <path> --voice-id <id> [flags]',
  options: [
    { flag: '--audio <path>', description: 'Source audio file (mp3, m4a, or wav)', required: true },
    { flag: '--voice-id <id>', description: 'Custom voice ID', required: true },
    { flag: '--model <model>', description: `Clone preview model (default: ${DEFAULT_VOICE_CLONE_MODEL})` },
    { flag: '--prompt-audio <path>', description: 'Optional prompt audio file (mp3, m4a, or wav)' },
    { flag: '--prompt-text <text>', description: 'Transcript matching --prompt-audio' },
    { flag: '--preview-text <text>', description: 'Optional text for a cloned-voice preview' },
  ],
  examples: [
    'mmx speech clone --audio sample.mp3 --voice-id narrator_voice',
    'mmx speech clone --audio sample.wav --voice-id narrator_voice --prompt-audio prompt.m4a --prompt-text "This is the prompt audio."',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const audio = await promptOrFail({
      value: flags.audio as string | undefined,
      message: 'Enter source audio file path:',
      cancelMessage: 'Voice cloning cancelled.',
      flagName: 'audio',
      usageHint: 'mmx speech clone --audio <path> --voice-id <id>',
      nonInteractive: config.nonInteractive,
    });
    const voiceId = await promptOrFail({
      value: flags.voiceId as string | undefined,
      message: 'Enter a custom voice ID:',
      cancelMessage: 'Voice cloning cancelled.',
      flagName: 'voice-id',
      usageHint: 'mmx speech clone --audio <path> --voice-id <id>',
      nonInteractive: config.nonInteractive,
    });

    const model = (flags.model as string | undefined) ?? DEFAULT_VOICE_CLONE_MODEL;
    if (!isVoiceCloneModel(model)) {
      throw new CLIError(
        `--model must be one of: ${VOICE_CLONE_MODELS.join(', ')}.`,
        ExitCode.USAGE,
      );
    }

    const promptAudio = flags.promptAudio as string | undefined;
    const promptText = flags.promptText as string | undefined;
    if (Boolean(promptAudio) !== Boolean(promptText)) {
      throw new CLIError(
        '--prompt-audio and --prompt-text must be provided together.',
        ExitCode.USAGE,
      );
    }

    let audioPath: string;
    let promptAudioPath: string | undefined;
    try {
      audioPath = resolveVoiceAudioPath(audio, '--audio');
      promptAudioPath = promptAudio
        ? resolveVoiceAudioPath(promptAudio, '--prompt-audio')
        : undefined;
    } catch (error) {
      throw new CLIError(error instanceof Error ? error.message : String(error), ExitCode.USAGE);
    }

    const previewText = flags.previewText as string | undefined;
    const format = detectOutputFormat(config.output);

    if (config.dryRun) {
      process.stdout.write(formatOutput({
        uploads: [
          { file: audioPath, purpose: 'voice_clone' },
          ...(promptAudioPath ? [{ file: promptAudioPath, purpose: 'prompt_audio' }] : []),
        ],
        request: {
          voice_id: voiceId,
          model,
          ...(promptAudioPath && promptText
            ? { clone_prompt: { prompt_audio: '<prompt_file_id>', prompt_text: promptText } }
            : {}),
          ...(previewText ? { text: previewText } : {}),
        },
      }, format) + '\n');
      return;
    }

    const body: VoiceCloneRequest = {
      file_id: await uploadVoiceAudio(config, audioPath, 'voice_clone'),
      voice_id: voiceId,
      model,
    };
    if (promptAudioPath && promptText) {
      body.clone_prompt = {
        prompt_audio: await uploadVoiceAudio(config, promptAudioPath, 'prompt_audio'),
        prompt_text: promptText,
      };
    }
    if (previewText) body.text = previewText;

    const response = await requestJson<VoiceCloneResponse>(config, {
      url: voiceCloneEndpoint(config.baseUrl),
      method: 'POST',
      body,
    });
    const result = { ...response, voice_id: response.voice_id || voiceId };

    if (config.quiet) {
      process.stdout.write(result.voice_id + '\n');
      return;
    }
    process.stdout.write(formatOutput(result, format) + '\n');
  },
});
