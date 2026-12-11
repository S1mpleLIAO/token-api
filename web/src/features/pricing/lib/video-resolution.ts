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
import type { PricingModel } from '../types'
import { getTaskPricingDisplayTiers } from './task-matrix-display'

const yingzuo = ['480p', '768p', '1080p', '4k']
export function videoResolutions(name: string): string[] {
  switch (name) {
    case 'minimax-h3-fast':
    case 'minimax-h3-cinema':
      return yingzuo
    case 'MiniMax-H3':
      return ['768p', '2K']
    case 'wan3.0-video':
      return ['480p', '720p', '1080p']
    default:
      return []
  }
}

// ModelVerse shares one enum across several models. Restrict the matrix before
// expanding its fallback tier, or Wan would also advertise MiniMax's 2K tier.
export function videoPricing(model: PricingModel): PricingModel {
  // Map the per-image expression to the catalog's unit-price display.
  if (
    model.model_name === 'qwen-image-3.0' &&
    model.billing_mode === 'tiered_expr'
  ) {
    const match = model.billing_expr?.match(
      /^tier\("image", \(image_count \* ([0-9.]+) \+ param\("reference_count"\) \* ([0-9.]+)\) \/ ([0-9.]+)\)$/
    )
    if (match && Number(match[3]) > 0) {
      const divisor = Number(match[3]) * 1_000_000
      const unitLabel = { en: 'image', zh: '张' }
      return {
        ...model,
        ordinary_pricing: false,
        billing_plugin_variants: undefined,
        billing_expr: `tier("image", u("reference_count") * ${Number(match[2]) / divisor} + u("image_count") * ${Number(match[1]) / divisor})`,
        billing_usage_schema: {
          reference_count: {
            type: 'number',
            unit: 'count',
            unitLabel,
            description: {
              en: 'Reference image unit price',
              zh: '参考图输入单价',
            },
          },
          image_count: {
            type: 'number',
            unit: 'count',
            unitLabel,
            description: {
              en: 'Generated image unit price',
              zh: '生成图输出单价',
            },
          },
        },
      }
    }
  }
  const resolutions = videoResolutions(model.model_name)
  if (!resolutions.length) return model
  const key = resolutions === yingzuo ? 'seconds' : 'output_seconds'
  const variant = model.billing_plugin_variants?.find(
    (v) => v.billing_usage_schema?.[key] && v.billing_expr
  )
  if (!variant?.billing_usage_schema?.resolution_tier) return model
  const schema = {
    ...variant.billing_usage_schema,
    resolution_tier: {
      ...variant.billing_usage_schema.resolution_tier,
      enum: resolutions,
    },
  }
  return {
    ...model,
    billing_usage_schema: schema,
    billing_plugin_variants: model.billing_plugin_variants
      ?.filter((v) => v === variant || v.billing_expr)
      .map((v) => (v === variant ? { ...v, billing_usage_schema: schema } : v)),
  }
}

export function videoPriceRows(model: PricingModel) {
  const resolutions = videoResolutions(model.model_name)
  if (!resolutions.length || model.billing_plugin_variants?.length !== 1) {
    return []
  }
  const variant = model.billing_plugin_variants[0]
  const tiers = getTaskPricingDisplayTiers(
    variant.billing_expr,
    variant.billing_usage_schema
  )
  const rows = []
  for (const resolution of resolutions) {
    const tier =
      tiers.find((item) =>
        item.conditions.some(
          (c) => c.field === 'resolution_tier' && c.value === resolution
        )
      ) ?? tiers.find((item) => item.label === resolution)
    const price =
      tier?.unitPrices[resolutions === yingzuo ? 'seconds' : 'output_seconds']
    if (
      price === undefined ||
      tier?.constant ||
      (Object.keys(tier?.unitPrices ?? {}).length !== 1 &&
        !(
          model.model_name === 'MiniMax-H3' &&
          tier?.unitPrices.input_seconds === price &&
          tier?.unitPrices.extra_images !== undefined
        ))
    ) {
      return []
    }
    rows.push({
      resolution: resolution.toUpperCase(),
      price,
      extraImagePrice: tier?.unitPrices.extra_images,
    })
  }
  return rows
}
