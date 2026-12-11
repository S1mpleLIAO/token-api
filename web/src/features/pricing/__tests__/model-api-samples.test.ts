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
import { expect, test } from 'vitest'

import { modelApi, sample } from '../lib/model-api-samples'
import {
  videoPriceRows,
  videoPricing,
  videoResolutions,
} from '../lib/video-resolution'
import type { BillingUsageSchema } from '../types'

const groups = {
  '/v1/chat/completions': ['deepseek-flash', 'qwen3.8-flash'],
  '/v1/images/generations': ['qwen-image-3.0', 'minimax-h3-image'],
  '/v1/audio/transcriptions': ['qwen-audio-3.1-asr-flash'],
  '/v1/audio/speech': ['IndexTTS-2.5'],
  '/v1/video/generations': [
    'MiniMax-H3',
    'wan3.0-video',
    ...['fast', 'cinema'].flatMap((tier) =>
      ['480p', '768p', '1080p', '4k'].map(
        (res) => `video-minimaxH3-${tier}-${res}`
      )
    ),
  ],
}
for (const [path, models] of Object.entries(groups)) {
  for (const name of models) {
    test(name, () => {
      const api = modelApi(name)
      if (!api) throw new Error(name)
      expect(api.path).toBe(path)
      for (const lang of [
        'curl',
        'python',
        'typescript',
        'javascript',
      ] as const) {
        const code = sample(api, lang, 'http://localhost:30001')
        expect(code).toContain(path)
        expect(code).toContain(name)
        expect(code).toContain('NEW_API_KEY')
        if (!path.includes('chat')) expect(code).not.toContain('messages')
        if (path.includes('transcriptions')) expect(code).toContain('audio.wav')
        if (path.includes('video') || path.includes('speech')) {
          expect(code).not.toMatch(/jq|sleep|setTimeout|task_id|output\./)
          const query = sample(api, lang, 'http://localhost:30001', 'query')
          expect(query).toContain('/v1/tasks/TASK_ID')
          if (path.includes('video')) expect(api.body).toHaveProperty('prompt')
          expect(query).toContain('NEW_API_KEY')
          expect(query).not.toMatch(/POST|jq|sleep|setTimeout/)
        }
      }
    })
  }
}
test('preserves upstream defaults for other models', () =>
  expect(modelApi('other')).toBeUndefined())

test('documents provider-specific fields and limits without changing sample bodies', () => {
  const fields = (name: string) =>
    new Map(modelApi(name)?.params.map((p) => [p.name, p]))
  const q = fields('qwen3.8-flash')
  expect(q.size).toBeGreaterThan(25)
  expect(q.get('temperature')?.required).toBeFalsy()
  expect(q.get('top_logprobs')?.range).toBe('0–20')
  expect(q.get('cache_control')?.note).toBe('Upstream only')
  expect(fields('deepseek-flash').get('max_tokens')?.range).toBe('1–393216')
  expect(fields('deepseek-flash').has('cache_control')).toBe(false)
  expect(fields('MiniMax-H3').has('input.content[].role')).toBe(true)
  expect(fields('wan3.0-video').get('resolution')?.defaultValue).toBe('480P')
  expect(fields('video-minimaxH3-fast-480p').has('first_image')).toBe(false)
  expect(fields('video-minimaxH3-cinema-4k').has('first_image')).toBe(true)
  expect(fields('IndexTTS-2.5').has('parameters.emotion_vector')).toBe(true)
  expect(fields('qwen-audio-3.1-asr-flash').get('stream')?.defaultValue).toBe(
    false
  )
  expect(fields('minimax-h3-image').has('output_compression')).toBe(true)
  expect(fields('qwen-image-3.0').get('prompt_extend')?.note).toBe(
    'Upstream only'
  )
})

for (const name of ['minimax-h3-fast', 'minimax-h3-cinema']) {
  test(`${name} accepts a resolution on the existing route`, () => {
    const api = modelApi(name)
    expect(api?.path).toBe('/v1/video/generations')
    expect(api?.body.resolution).toBe('768P')
    expect(api?.params.find((p) => p.name === 'resolution')?.range).toContain(
      '4K'
    )
    expect(api?.params.some((p) => p.name === 'width')).toBe(false)
    expect(api?.params.some((p) => p.name === 'first_image')).toBe(
      name.endsWith('cinema')
    )
  })
}

for (const [model, values] of Object.entries({
  'minimax-h3-fast': [0.02, 0.04, 0.1, 0.3],
  'minimax-h3-cinema': [0.04, 0.08, 0.2, 0.6],
  'MiniMax-H3': [0.5, 0.8],
  'wan3.0-video': [0.3, 0.6, 1.2],
})) {
  test(`${model} shows only supported resolutions and uses live expression prices`, () => {
    const yz = model.startsWith('minimax-')
    const field = yz ? 'seconds' : 'output_seconds'
    const tiers = videoResolutions(model)
    const expr = tiers
      .map(
        (res, i) =>
          `${i < tiers.length - 1 ? `u("resolution_tier") == "${res}" ? ` : ''}tier("${res}", u("${field}") * ${values[i]} / 7.3)`
      )
      .join(' : ')
    const schema: BillingUsageSchema = {
      resolution_tier: { enum: ['480p', '720p', '768p', '1080p', '2K'] },
      [field]: { type: 'number', unit: 'second' },
    }
    const priced = videoPricing({
      id: 1,
      quota_type: 0,
      model_ratio: 0,
      completion_ratio: 0,
      enable_groups: ['default'],
      model_name: model,
      billing_plugin_variants: [
        {
          plugin_key: yz ? 'yingzuo' : 'modelverse',
          plugin_name: 'video',
          billing_expr: expr,
          billing_usage_schema: schema,
        },
      ],
    })
    const rows = videoPriceRows(priced)
    expect(rows.map((row) => row.resolution)).toEqual(
      tiers.map((t) => t.toUpperCase())
    )
    for (const [i, row] of rows.entries()) {
      expect(row.price * 7.3).toBeCloseTo(values[i])
      const api = modelApi(model, row.resolution)
      expect(api).toBeDefined()
      if (api) {
        expect(sample(api, 'curl', 'https://example.com')).toContain(
          row.resolution
        )
      }
    }
  })
}

test('H3 shows both seconds and excess image prices', () => {
  const priced = videoPricing({
    id: 1,
    model_name: 'MiniMax-H3',
    quota_type: 0,
    model_ratio: 0,
    completion_ratio: 0,
    enable_groups: ['default'],
    billing_plugin_variants: [
      {
        plugin_key: 'media',
        plugin_name: 'Media',
        billing_expr:
          'u("resolution_tier") == "2K" ? tier("2K", u("output_seconds") * 0.11506849315068493 + u("input_seconds") * 0.11506849315068493 + u("extra_images") * 0.028767123287671233) : tier("768p", u("output_seconds") * 0.0726027397260274 + u("input_seconds") * 0.0726027397260274 + u("extra_images") * 0.028767123287671233)',
        billing_usage_schema: {
          resolution_tier: { enum: ['768p', '2K'] },
          input_seconds: { type: 'number', unit: 'second' },
          output_seconds: { type: 'number', unit: 'second' },
          extra_images: { type: 'number', unit: 'count' },
        },
      },
    ],
  })
  const rows = videoPriceRows(priced)
  expect(rows).toHaveLength(2)
  expect(rows[0].price * 7.3).toBeCloseTo(0.53)
  expect(rows[1].price * 7.3).toBeCloseTo(0.84)
  expect((rows[0].extraImagePrice ?? 0) * 7.3).toBeCloseTo(0.21)
})
