import type { SupportedParameter } from './mock-stats'
/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { videoResolutions } from './video-resolution'

function field(
  name: string,
  type: SupportedParameter['type'],
  descriptionKey: string,
  options: Partial<
    Pick<SupportedParameter, 'range' | 'required' | 'defaultValue' | 'note'>
  > = {}
): SupportedParameter {
  return { name, type, descriptionKey, ...options }
}

const chat = [
  field('messages', 'array', 'Conversation history in chronological order.', {
    range: '≥ 1',
    required: true,
  }),
  field(
    'messages[].content',
    'string / array',
    'Message text or content parts. Tool calls may omit text.',
    { note: 'Conditional' }
  ),
  field(
    'messages[].tool_call_id',
    'string',
    "Match a tool result to the assistant's tool call.",
    { note: 'Conditional' }
  ),
  field('stream', 'boolean', 'Return incremental responses over SSE.', {
    defaultValue: false,
  }),
  field(
    'stream_options.include_usage',
    'boolean',
    'Include token usage in the final stream chunk.',
    { note: 'Conditional' }
  ),
  field('stop', 'string / array', 'Stop generating at a matching sequence.'),
  field('tools', 'array', 'List the tools available to the model.'),
  field(
    'tools[].function.name',
    'string',
    'Function name used for tool calls.',
    { note: 'Conditional' }
  ),
  field(
    'tools[].function.description',
    'string',
    'Describe when to call the function.'
  ),
  field(
    'tools[].function.parameters',
    'object',
    'Define function argument names and types.',
    { range: 'JSON Schema' }
  ),
  field(
    'messages[].tool_calls',
    'array',
    'Tool calls returned by the assistant.',
    { note: 'Conditional' }
  ),
]

const qwenRole = field(
  'messages[].role',
  'string',
  'Set the author of each message. The function role is deprecated.',
  {
    range: 'developer / system / user / assistant / tool / function',
    note: 'Conditional',
  }
)
const qwen = [
  field(
    'temperature',
    'number',
    'Higher values increase randomness. Tune this or top_p.'
  ),
  field(
    'top_p',
    'number',
    'Sample from the most likely tokens up to this probability mass.',
    { range: '0–1' }
  ),
  field(
    'max_completion_tokens',
    'integer',
    'Limit output including reasoning tokens.',
    { range: '≥ 1' }
  ),
  field(
    'max_tokens',
    'integer',
    'Legacy output cap. Prefer max_completion_tokens.',
    { range: '≥ 1', note: 'Deprecated' }
  ),
  field(
    'frequency_penalty',
    'number',
    'Reduce repetition in proportion to token frequency.',
    { range: '−2–2' }
  ),
  field(
    'presence_penalty',
    'number',
    'Discourage tokens that already appeared.',
    { range: '−2–2' }
  ),
  field('n', 'integer', 'Number of choices. More choices may increase cost.', {
    range: '1–128',
    defaultValue: 1,
    note: 'Model dependent',
  }),
  field(
    'seed',
    'integer',
    'Improve repeatability without guaranteeing identical output.',
    { note: 'Model dependent' }
  ),
  field(
    'response_format',
    'object',
    'Set type to select a supported output format.',
    { range: 'text / json_object / json_schema', note: 'Model dependent' }
  ),
  field(
    'thinking',
    'object',
    'Control reasoning where supported by the model.',
    { note: 'Model dependent' }
  ),
  field(
    'reasoning_effort',
    'string',
    'Protocol values vary by model. Check the supported effort levels.',
    {
      range: 'none / minimal / low / medium / high / xhigh / max',
      note: 'Model dependent',
    }
  ),
  field(
    'parallel_tool_calls',
    'boolean',
    'Allow multiple function calls in a single turn.',
    { note: 'Model dependent' }
  ),
  field('logit_bias', 'object', 'Map token IDs to sampling biases.', {
    range: '−100–100',
    note: 'Model dependent',
  }),
  field('logprobs', 'boolean', 'Return output token log probabilities.', {
    note: 'Model dependent',
  }),
  field(
    'top_logprobs',
    'integer',
    'Request the most likely tokens with logprobs enabled.',
    { range: '0–20', note: 'Conditional' }
  ),
  field('prompt_cache_key', 'string', 'Use a stable key for similar prompts.', {
    note: 'Model dependent',
  }),
  field(
    'store',
    'boolean',
    'Allow request storage subject to provider and channel settings.',
    { note: 'Model dependent' }
  ),
  field(
    'modalities',
    'array',
    'Audio output requires an audio-capable model.',
    { range: 'text / audio', note: 'Model dependent' }
  ),
  field(
    'prediction',
    'object',
    'Provide expected output content when supported.',
    { note: 'Model dependent' }
  ),
  field('cache_control', 'object', 'Claude only. Omit this field for Qwen.', {
    note: 'Upstream only',
  }),
  field(
    'function_call',
    'string / object',
    'Use tool_choice instead of this legacy selector.',
    { range: 'none / auto', note: 'Deprecated' }
  ),
  field(
    'functions',
    'array',
    'Use tools instead of legacy function definitions.',
    { note: 'Deprecated' }
  ),
  field('messages[].name', 'string', 'Optional name of the message author.'),
  field(
    'tool_choice',
    'string / object',
    'Disable tools, let the model decide, require a call or select a function.',
    { range: 'none / auto / required' }
  ),
]

const deepRole = field(
  'messages[].role',
  'string',
  'Message author. The available roles depend on the model.',
  { range: 'system / user / assistant / tool', note: 'Conditional' }
)
const deep = [
  field(
    'thinking.type',
    'string',
    'Required inside thinking. Overrides reasoning_effort.',
    { range: 'enabled / disabled', note: 'Conditional' }
  ),
  field(
    'reasoning_effort',
    'string',
    'Select reasoning effort. Use none to disable it.',
    { range: 'none / low / high / max', defaultValue: 'high' }
  ),
  field(
    'max_tokens',
    'integer',
    'Output limit. Defaults to 8K without reasoning, 64K with reasoning and 128K at max.',
    { range: '1–393216' }
  ),
  field('temperature', 'number', 'Ignored in thinking mode.', {
    range: '0–2',
    defaultValue: 1,
  }),
  field(
    'top_p',
    'number',
    'In thinking mode the minimum effective value is 0.95. Otherwise fixed at 1.',
    { range: '(0, 1]', defaultValue: 1 }
  ),
  field(
    'response_format.type',
    'string',
    'For JSON output also ask for JSON in the prompt.',
    { range: 'text / json_object', defaultValue: 'text', note: 'Conditional' }
  ),
  field(
    'messages[].reasoning_content',
    'string',
    'Preserve reasoning when continuing a tool call in thinking mode.',
    { note: 'Conditional' }
  ),
  field(
    'tools[].function.strict',
    'boolean',
    'Strict argument validation requires compatible schemas.',
    { note: 'Model dependent' }
  ),
  field('logprobs', 'boolean', 'Return output token log probabilities.', {
    defaultValue: false,
  }),
  field('top_logprobs', 'integer', 'Requires logprobs=true.', {
    range: '0–20',
    note: 'Conditional',
  }),
  field(
    'safety_check.level',
    'string',
    'Provider-specific content review setting.',
    { range: 'low / high', defaultValue: 'low', note: 'Upstream only' }
  ),
  field(
    'title.enabled',
    'boolean',
    'Ask the provider for a short conversation title.',
    { note: 'Upstream only' }
  ),
  field(
    'user_id',
    'string',
    'Provider-side user identifier. Do not include personal data.',
    { range: '≤ 512 B', note: 'Upstream only' }
  ),
  field('frequency_penalty', 'number', 'Ignored by DeepSeek.', {
    note: 'Deprecated',
  }),
  field('presence_penalty', 'number', 'Ignored by DeepSeek.', {
    note: 'Deprecated',
  }),
  field(
    'tools[].type',
    'string',
    'Select the tool type supported by the provider.',
    {
      range: 'function / deepseek_web_search / deepseek_read_url',
      note: 'Model dependent',
    }
  ),
  field(
    'tool_choice',
    'string / object',
    'Disable thinking before requiring a specific function.',
    { range: 'none / auto / required', note: 'Conditional' }
  ),
]

const imageQ = [
  field(
    'prompt',
    'string',
    'Supply a prompt or at least one image. The length is a recommendation.',
    { range: '≤ 4500 tokens', note: 'Conditional' }
  ),
  field('image', 'string', 'Single reference image for editing.', {
    range: 'URL / Data URL',
  }),
  field('images', 'array', 'Ordered reference images for editing.', {
    range: '1–3',
  }),
  field(
    'size',
    'string',
    'Use width*height. Aspect ratio must be between 1:8 and 8:1.',
    { range: '512²–2048² px' }
  ),
  field('n', 'integer', 'Number of images to generate', {
    range: '1–6',
    defaultValue: 1,
  }),
  field('watermark', 'boolean', 'Add a visible watermark.', {
    defaultValue: false,
  }),
  field('seed', 'integer', 'Random seed for more reproducible images.', {
    range: '0–2147483647',
    note: 'Upstream only',
  }),
  field('negative_prompt', 'string', 'Describe unwanted image elements.', {
    note: 'Upstream only',
  }),
  field('prompt_extend', 'boolean', 'Enable automatic prompt rewriting.', {
    defaultValue: true,
    note: 'Upstream only',
  }),
  field(
    'prompt_extend_mode',
    'string',
    'Agent rewriting is available for text-to-image only.',
    { range: 'direct / agent', defaultValue: 'direct', note: 'Upstream only' }
  ),
  field(
    'enable_thinking',
    'boolean',
    'Enable reasoning during prompt rewriting.',
    { defaultValue: true, note: 'Upstream only' }
  ),
]

const imageM = [
  field(
    'prompt',
    'string',
    'Describe the desired image in up to 32000 characters.',
    { range: '1–32000', required: true }
  ),
  field('n', 'integer', 'Number of images to generate', {
    range: '1–10',
    defaultValue: 1,
  }),
  field('size', 'string', 'Use auto or a width and height separated by x.', {
    range: 'auto / 2720x1536',
    defaultValue: 'auto',
  }),
  field('output_format', 'string', 'Image file format.', {
    range: 'png / jpeg / jpg / webp',
    defaultValue: 'jpeg',
  }),
  field(
    'output_compression',
    'integer',
    'Zero disables compression. 100 gives the highest quality.',
    { range: '0–100', defaultValue: 95 }
  ),
  field('response_format', 'string', 'Streaming requires url.', {
    range: 'url / b64_json',
    defaultValue: 'url',
  }),
  field('stream', 'boolean', 'Request SSE output. Use URL responses only.', {
    defaultValue: false,
    note: 'Model dependent',
  }),
  field('aspect_ratio', 'string', 'Desired aspect ratio, for example 16:9.', {
    range: 'auto / X:Y',
    defaultValue: 'auto',
    note: 'Upstream only',
  }),
  field('area', 'string', 'Target image resolution tier.', {
    range: '1K / 2K / 4K',
    defaultValue: '4K',
    note: 'Upstream only',
  }),
  field('aigc_watermark', 'boolean', 'Add an AIGC mark.', {
    defaultValue: false,
    note: 'Upstream only',
  }),
  field(
    'disable_prompt_enhanced',
    'boolean',
    'Turn off automatic prompt enhancement.',
    { defaultValue: false, note: 'Upstream only' }
  ),
]

const asr = [
  field('file', 'file', 'Upload one audio file with the correct MIME type.', {
    range: 'audio/*',
    required: true,
  }),
  field(
    'language',
    'string',
    'Optional language hint. Omit for automatic detection.',
    { range: 'zh / en / ja …' }
  ),
  field(
    'prompt',
    'string',
    'Provide terminology or previous context. Longer hints may be truncated.',
    { range: '≤ 400' }
  ),
  field('response_format', 'string', 'The gateway returns JSON only.', {
    range: 'json',
    defaultValue: 'json',
  }),
  field(
    'stream',
    'boolean',
    'This transcription endpoint only accepts non-streaming requests.',
    { range: 'false', defaultValue: false }
  ),
  field('url', 'string', 'Use file instead of a remote URL on this platform.', {
    range: 'HTTP / HTTPS',
    note: 'Upstream only',
  }),
  field('audio_url', 'string', 'Alias of the upstream url field.', {
    range: 'HTTP / HTTPS',
    note: 'Upstream only',
  }),
  field('audio_data', 'string', 'The gateway encodes file automatically.', {
    range: 'Data URL',
    note: 'Upstream only',
  }),
  field('metadata.format', 'string', 'Derived from the file MIME type.', {
    range: 'wav / mp3 / opus / pcm / aac / amr',
    note: 'Upstream only',
  }),
  field('metadata.sample_rate', 'string', 'Sample rate as a string.', {
    range: 'Hz',
    note: 'Upstream only',
  }),
  field(
    'metadata.vocabulary',
    'object',
    'Map domain terms to recognition weights.',
    { note: 'Upstream only' }
  ),
  field(
    'metadata.speaker_diarization_enabled',
    'boolean',
    'Separate speakers in the transcript.',
    { defaultValue: false, note: 'Upstream only' }
  ),
  field('metadata.keep_dialect', 'boolean', 'Preserve dialect expressions.', {
    defaultValue: false,
    note: 'Upstream only',
  }),
]

const tts = [
  field(
    'input.text',
    'string',
    'Text to synthesize. Include a letter, Chinese character or digit.',
    { range: '1–2000', required: true }
  ),
  field(
    'parameters.voice',
    'object',
    'Choose a preset, saved voice or temporary reference.',
    { required: true }
  ),
  field(
    'parameters.voice.source',
    'string',
    'Select the source before choosing an ID.',
    { range: 'preset / custom / asset', required: true }
  ),
  field(
    'parameters.voice.voice_id',
    'string',
    'Required for preset or saved voices.',
    { range: 'preset / custom', note: 'Conditional' }
  ),
  field(
    'parameters.voice.asset_id',
    'string',
    'Required for a temporary asset of the same model.',
    { range: 'asset', note: 'Conditional' }
  ),
  field('parameters.language', 'string', 'Language for synthesized speech.', {
    range: 'ZH / EN / JA / ES / AR',
    defaultValue: 'ZH',
  }),
  field(
    'parameters.speed',
    'number',
    'Speech rate. Zero also selects normal speed.',
    { range: '0.5–2', defaultValue: 1 }
  ),
  field('parameters.auto_emotion', 'boolean', 'Infer emotion from the text.', {
    defaultValue: true,
  }),
  field(
    'parameters.emotion_description',
    'string',
    'Describe the desired emotion in words.',
    { range: '≤ 200' }
  ),
  field(
    'parameters.emotion_strength',
    'number',
    'Intensity of the selected emotion.',
    { range: '0–1', defaultValue: 0.8 }
  ),
  field(
    'parameters.emotion_vector',
    'array',
    'Disable auto emotion and omit the description. Sum must be positive and at most 0.8.',
    { range: '8 × [0, 0.8]', note: 'Conditional' }
  ),
  field(
    'parameters.emotion_vector_mode',
    'string',
    'Single allows one nonzero value. Omit to infer the mode.',
    { range: 'single / mixed' }
  ),
  field(
    'parameters.pronunciations',
    'array',
    'Provide a list of pronunciation overrides.',
    { range: '≤ 100' }
  ),
  field('parameters.pronunciations[].word', 'string', 'Word to match.', {
    range: '1–64',
    note: 'Conditional',
  }),
  field(
    'parameters.pronunciations[].kind',
    'string',
    'Choose the pronunciation notation.',
    { range: 'pinyin / alias / cmu / kana', note: 'Conditional' }
  ),
  field(
    'parameters.pronunciations[].value',
    'string',
    'Pronunciation in the chosen notation.',
    { range: '1–512', note: 'Conditional' }
  ),
]

const h3 = [
  field('prompt', 'string', 'Provide a prompt or at least one media input.', {
    note: 'Conditional',
  }),
  field(
    'input.content',
    'array',
    'Include exactly one text item. Do not mix frame images with reference media.',
    { range: '≤ 64 MB', note: 'Conditional' }
  ),
  field('input.content[].type', 'string', 'Identify each content item.', {
    range: 'text / image_url / video_url / audio_url',
    note: 'Conditional',
  }),
  field('input.content[].text', 'string', 'Required for the text item.', {
    range: 'text',
    note: 'Conditional',
  }),
  field(
    'input.content[].role',
    'string',
    'Images default to the first frame. Specify the matching role for video or audio.',
    {
      range:
        'first_frame / last_frame / reference_image / reference_video / reference_audio',
      note: 'Conditional',
    }
  ),
  field(
    'input.content[].image_url.url',
    'string',
    'Provide the frame or reference image URL.',
    { range: 'HTTP / HTTPS', note: 'Conditional' }
  ),
  field(
    'input.content[].video_url.url',
    'string',
    'Provide a reference video URL.',
    { range: 'HTTP / HTTPS', note: 'Conditional' }
  ),
  field(
    'input.content[].audio_url.url',
    'string',
    'Audio also needs a reference image or video.',
    { range: 'HTTP / HTTPS', note: 'Conditional' }
  ),
  field(
    'duration',
    'integer',
    'Output seconds. The gateway supplies the default.',
    { range: '4–15', defaultValue: 5 }
  ),
  field(
    'resolution',
    'string',
    'Resolution supplied by the gateway if omitted.',
    { range: '768P / 2K', defaultValue: '768P' }
  ),
  field(
    'ratio',
    'string',
    'Text defaults to 16:9 and cannot use adaptive. Media defaults to adaptive.',
    { range: 'adaptive / 21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16' }
  ),
  field('parameters.aigc_watermark', 'boolean', 'Add an AIGC mark.', {
    defaultValue: false,
  }),
]

const wan = [
  field(
    'prompt',
    'string',
    'Describe the scene in Chinese or English. Longer prompts are truncated.',
    { range: '1–20000', required: true }
  ),
  field(
    'input.media',
    'array',
    'Omit for text-to-video. Each item needs a type and URL.'
  ),
  field(
    'input.media[].type',
    'string',
    'Specify the purpose of each media item.',
    {
      range:
        'first_frame / last_frame / reference_image / reference_video / reference_audio / file / link',
      note: 'Conditional',
    }
  ),
  field(
    'input.media[].url',
    'string',
    'URL or encoded media for the selected type.',
    { range: 'URL / Base64', note: 'Conditional' }
  ),
  field(
    'duration',
    'integer',
    'Input and output video combined must not exceed 30 seconds.',
    { range: '2–30', defaultValue: 5 }
  ),
  field(
    'resolution',
    'string',
    'The gateway defaults to 480P. The upstream default is 1080P.',
    { range: '480P / 720P / 1080P', defaultValue: '480P' }
  ),
  field('ratio', 'string', 'Choose an aspect ratio or let the model decide.', {
    range: 'adaptive / 16:9 / 9:16 / 1:1 / 4:3 / 3:4',
    defaultValue: 'adaptive',
  }),
  field('parameters.audio', 'boolean', 'Generate an audio track.', {
    defaultValue: false,
  }),
  field(
    'parameters.seed',
    'integer',
    'Set a seed for more repeatable output.',
    { range: '0–2147483647' }
  ),
  field(
    'parameters.prompt_extend',
    'boolean',
    'Enable automatic prompt rewriting.',
    { defaultValue: false, note: 'Upstream only' }
  ),
  field('parameters.watermark', 'boolean', 'Add a visible watermark.', {
    defaultValue: false,
    note: 'Upstream only',
  }),
]

const yz = [
  field('prompt', 'string', 'Provide a prompt or at least one media input.', {
    range: '≤ 5000',
    note: 'Conditional',
  }),
  field(
    'duration',
    'number',
    'Seconds may be fractional. Billing rounds up to whole seconds.',
    { range: '1–15', defaultValue: 5 }
  ),
  field('image', 'string', 'Single image URL, Base64 or data URL.', {
    range: '≤ 12 MiB',
  }),
  field(
    'reference_images',
    'array',
    'Up to 12 MiB each and 48 MiB in total. Do not combine with a single image or frames.',
    { range: '1–9' }
  ),
  field(
    'reference_audio',
    'string / array',
    'PCM WAV only. Each clip up to 15 seconds and 8 MiB.',
    { range: '1–3' }
  ),
  field(
    'fps',
    'integer',
    'Output frames per second. Other rates are resampled from 24 fps.',
    { range: '1–60', defaultValue: 24 }
  ),
  field('seed', 'integer', 'Set a seed for more repeatable output.', {
    range: '0–2147483647',
  }),
  field('n', 'integer', 'The gateway accepts one video per task.', {
    range: '1',
    defaultValue: 1,
    note: 'Fixed by the gateway',
  }),
  field(
    'response_format',
    'string',
    'The gateway always returns a video URL.',
    { range: 'url', defaultValue: 'url', note: 'Fixed by the gateway' }
  ),
  field('user', 'string', 'Caller identifier for tracing.', { range: '≤ 200' }),
  field('metadata', 'object', 'Extra options and tracking data.'),
  field(
    'metadata.negative_prompt',
    'string',
    'Describe unwanted video elements.'
  ),
  field('metadata.style', 'string', 'Set the desired visual style.'),
  field(
    'metadata.quality_level',
    'string',
    'Select the internal generation quality.',
    { range: 'auto / standard / high' }
  ),
  field(
    'width',
    'integer',
    'The model suffix determines the frame dimensions.',
    { note: 'Fixed by the gateway' }
  ),
  field(
    'height',
    'integer',
    'The model suffix determines the frame dimensions.',
    { note: 'Fixed by the gateway' }
  ),
]

const cinema = [
  field('first_image', 'string', 'Cinema only. Specify the opening frame.', {
    range: 'URL / Base64',
  }),
  field('last_image', 'string', 'Cinema only. Specify the final frame.', {
    range: 'URL / Base64',
  }),
]

const dimensions: Record<string, number[]> = {
  '480p': [832, 480],
  '768p': [1344, 768],
  '1080p': [1920, 1080],
  '4k': [3840, 2160],
}
export function modelParameters(model: string): SupportedParameter[] {
  const id = field('model', 'string', 'Model name', {
    required: true,
    range: model,
  })
  switch (model) {
    case 'qwen3.8-flash':
      return [id, chat[0], qwenRole, ...chat.slice(1), ...qwen]
    case 'deepseek-flash':
      return [id, chat[0], deepRole, ...chat.slice(1), ...deep]
    case 'qwen-image-3.0':
      return [id, ...imageQ]
    case 'minimax-h3-image':
      return [id, ...imageM]
    case 'IndexTTS-2.5':
      return [id, ...tts]
    case 'qwen-audio-3.1-asr-flash':
      return [id, ...asr]
    case 'minimax-h3-fast':
    case 'minimax-h3-cinema':
      return [
        id,
        field('resolution', 'string', 'Target image resolution tier.', {
          range: videoResolutions(model).join(' / ').toUpperCase(),
          defaultValue: '768P',
        }),
        ...yz.filter((p) => p.name !== 'width' && p.name !== 'height'),
        ...(model.endsWith('-cinema') ? cinema : []),
      ]
    case 'MiniMax-H3':
      return [id, ...h3]
    case 'wan3.0-video':
      return [id, ...wan]
    default: {
      const size = dimensions[model.split('-').at(-1) ?? '']
      if (!size || !model.startsWith('video-minimaxH3-')) return []
      const fields = yz.map((p) => {
        if (p.name === 'width') return { ...p, defaultValue: size[0] }
        if (p.name === 'height') return { ...p, defaultValue: size[1] }
        return p
      })
      return [id, ...fields, ...(model.includes('-cinema-') ? cinema : [])]
    }
  }
}
