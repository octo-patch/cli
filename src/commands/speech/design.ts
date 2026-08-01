import { defineCommand } from '../../command';
import { voiceDesignEndpoint } from '../../client/endpoints';
import { requestJson } from '../../client/http';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { formatOutput, detectOutputFormat } from '../../output/formatter';
import { promptOrFail } from '../../utils/prompt';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';
import type { VoiceDesignRequest, VoiceDesignResponse } from '../../types/api';

export default defineCommand({
  name: 'speech design',
  description: 'Design a custom voice from a text description',
  apiDocs: '/docs/api-reference/voice-design-design',
  usage: 'mmx speech design --prompt <text> --voice-id <id> [flags]',
  options: [
    { flag: '--prompt <text>', description: 'Description of the voice to create', required: true },
    { flag: '--voice-id <id>', description: 'Custom voice ID', required: true },
    { flag: '--preview-text <text>', description: 'Optional text for a designed-voice preview' },
  ],
  examples: [
    'mmx speech design --prompt "Warm, calm audiobook narrator" --voice-id warm_narrator',
    'mmx speech design --prompt "Bright, energetic presenter" --voice-id bright_presenter --preview-text "Welcome to the show."',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const prompt = await promptOrFail({
      value: flags.prompt as string | undefined,
      message: 'Describe the voice to create:',
      cancelMessage: 'Voice design cancelled.',
      flagName: 'prompt',
      usageHint: 'mmx speech design --prompt <text> --voice-id <id>',
      nonInteractive: config.nonInteractive,
    });
    const voiceId = await promptOrFail({
      value: flags.voiceId as string | undefined,
      message: 'Enter a custom voice ID:',
      cancelMessage: 'Voice design cancelled.',
      flagName: 'voice-id',
      usageHint: 'mmx speech design --prompt <text> --voice-id <id>',
      nonInteractive: config.nonInteractive,
    });

    const body: VoiceDesignRequest = {
      prompt,
      voice_id: voiceId,
    };
    const previewText = flags.previewText as string | undefined;
    if (previewText) body.preview_text = previewText;

    const format = detectOutputFormat(config.output);
    if (config.dryRun) {
      process.stdout.write(formatOutput({ request: body }, format) + '\n');
      return;
    }

    const response = await requestJson<VoiceDesignResponse>(config, {
      url: voiceDesignEndpoint(config.baseUrl),
      method: 'POST',
      body,
    });
    if (!response.voice_id) {
      throw new CLIError('Voice design succeeded but no voice_id was returned.', ExitCode.GENERAL);
    }

    if (config.quiet) {
      process.stdout.write(response.voice_id + '\n');
      return;
    }
    process.stdout.write(formatOutput(response, format) + '\n');
  },
});
