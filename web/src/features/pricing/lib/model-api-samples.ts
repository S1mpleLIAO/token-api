import type { Modality } from '../types'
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
import { modelParameters } from './model-parameters'

type Api = {
  model: string
  path: string
  body: Record<string, unknown>
  params: SupportedParameter[]
  input: Modality[]
  output: Modality
  poll?: string
}

export function modelApi(model: string, resolution?: string): Api | undefined {
  const prompt = 'A paper boat floating on a quiet lake at sunrise.'
  const poll = '/modelverse/v1/tasks/'
  const path = '/modelverse/v1/video/generations'
  const base = { model, params: modelParameters(model) }
  if (model === 'deepseek-flash' || model === 'qwen3.8-flash') {
    return {
      ...base,
      path: '/v1/chat/completions',
      input: ['text'],
      output: 'text',
      body: {
        model,
        messages: [{ role: 'user', content: '你好，请用一句话介绍自己。' }],
      },
    }
  }
  if (model === 'qwen-image-3.0' || model === 'minimax-h3-image') {
    return {
      ...base,
      path: '/v1/images/generations',
      input: model === 'qwen-image-3.0' ? ['text', 'image'] : ['text'],
      output: 'image',
      body: { model, prompt, n: 1 },
    }
  }
  if (model === 'qwen-audio-3.1-asr-flash') {
    return {
      ...base,
      path: '/v1/audio/transcriptions',
      input: ['audio'],
      output: 'text',
      body: { model },
    }
  }
  const unified = model === 'minimax-h3-fast' || model === 'minimax-h3-cinema'
  if (
    unified ||
    /^video-minimaxH3-(fast|cinema)-(480p|768p|1080p|4k)$/.test(model)
  ) {
    const route = '/yingzuo/v1/video/generations'
    return {
      ...base,
      path: route,
      poll: `${route}/`,
      input: ['text', 'image', 'audio'],
      output: 'video',
      body: {
        model,
        prompt,
        duration: 5,
        ...(unified ? { resolution: resolution ?? '768P' } : {}),
      },
    }
  }
  if (model === 'MiniMax-H3') {
    return {
      ...base,
      path,
      poll,
      input: ['text', 'image', 'video', 'audio'],
      output: 'video',
      body: {
        model,
        input: { content: [{ type: 'text', text: prompt }] },
        parameters: {
          duration: 4,
          resolution: resolution ?? '768P',
          ratio: '16:9',
        },
      },
    }
  }
  if (model === 'wan3.0-video') {
    return {
      ...base,
      path,
      poll,
      input: ['text', 'image', 'video', 'audio'],
      output: 'video',
      body: {
        model,
        input: { prompt },
        parameters: { duration: 3, resolution: resolution ?? '480P' },
      },
    }
  }
  if (model === 'IndexTTS-2.5') {
    return {
      ...base,
      path: '/modelverse/v1/audio/speech',
      poll,
      input: ['text'],
      output: 'audio',
      body: {
        model,
        input: { text: '你好，今天天气很好。' },
        parameters: {
          voice: {
            source: 'preset',
            voice_id: '01a0a95d-9255-79a5-9050-4eca1064620d',
          },
        },
      },
    }
  }
}

export function catalogApi(model: string) {
  const api = modelApi(model)
  if (!api) return {}
  return {
    supported_endpoint_types: [api.path],
    input_modalities: api.input,
    output_modalities: [api.output],
  }
}

export function sample(
  api: Api,
  lang: 'curl' | 'python' | 'typescript' | 'javascript',
  baseUrl: string,
  step: 'submit' | 'query' = 'submit'
) {
  const { path, poll, model, body } = api
  const query = step === 'query' && !!poll
  const url = baseUrl + (query ? poll + 'TASK_ID' : path)
  const upload = path === '/v1/audio/transcriptions'
  // Keep nested values together so a complete request fits in the drawer.
  const json = `{\n${Object.entries(body)
    .map(([key, value]) => `  "${key}": ${JSON.stringify(value)}`)
    .join(',\n')}\n}`
  if (lang === 'curl') {
    const request = `curl "${url}" \\
  -H "Authorization: Bearer $NEW_API_KEY"`
    if (query) return request
    const data = upload
      ? `-F "model=${model}" \\
  -F "file=@audio.wav;type=audio/wav"`
      : `-H "Content-Type: application/json" \\
  -d '${json.replaceAll('\n', '\n  ')}'`
    return `${request} \\
  ${data}`
  }
  if (lang === 'python') {
    const start = `import os
import requests

url = "${url}"
headers = {"Authorization": "Bearer " + os.environ["NEW_API_KEY"]}`
    if (query) {
      return `${start}
print(requests.get(url, headers=headers).json())`
    }
    if (upload) {
      return `${start}
with open("audio.wav", "rb") as audio:
    r = requests.post(url, headers=headers, data={"model": "${model}"},
                      files={"file": ("audio.wav", audio, "audio/wav")})
    print(r.json())`
    }
    return `${start}
body = ${json}
print(requests.post(url, headers=headers, json=body).json())`
  }
  const start = `const url = "${url}"
const headers = { Authorization: "Bearer " + process.env.NEW_API_KEY }`
  if (query) {
    return `${start}
fetch(url, { headers }).then(r => r.json()).then(console.log)`
  }
  if (upload) {
    return `import { readFileSync } from "node:fs"

${start}
const body = new FormData()
body.set("model", "${model}")
body.set("file", new Blob([readFileSync("audio.wav")], {type: "audio/wav"}), "audio.wav")
fetch(url, { method: "POST", headers, body }).then(r => r.json()).then(console.log)`
  }
  return `${start}
const body = ${json}
fetch(url, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify(body)
}).then(r => r.json()).then(console.log)`
}
