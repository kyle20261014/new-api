import { useId } from 'react'

import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import type { IndependentNode } from '../../data/source-independent-state'
import {
  allowedParamOptions,
  paramHint,
  paramLabel,
  paramOption,
} from '../../lib/param-display'
import { useDemoStore } from '../../store'
import { legacyFields } from './legacy-node-model'

export function LegacySelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: string
  options: readonly { value: string; label: string }[]
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className='legacy-field'>
      <span id={id}>{label}</span>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next !== null) onChange(next)
        }}
      >
        <SelectTrigger aria-labelledby={id}>
          <SelectValue>
            {options.find((option) => option.value === value)?.label ?? value}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
export function LegacyParameters({
  node,
  disabled,
  onChange,
}: {
  node: IndependentNode
  disabled: boolean
  onChange: (key: string, value: string) => void
}) {
  const language = useDemoStore((store) => store.language)
  const fields = legacyFields(node)
  const values = Object.fromEntries(
    fields.map((field) => [
      field.key,
      node.params?.[`param.${field.key}`] ?? field.defaultValue,
    ])
  )
  return (
    <div className='legacy-parameters'>
      {fields.map((field) => {
        const value = values[field.key]
        const label = paramLabel(field, language)
        const hint = paramHint(field, language)
        const options = allowedParamOptions(field, values)
        if (options.length) {
          return (
            <div key={field.key} title={hint}>
              <LegacySelect
                label={label}
                value={value}
                disabled={disabled}
                options={options.map((option) => ({
                  value: option,
                  label: paramOption(option, language),
                }))}
                onChange={(next) => onChange(`param.${field.key}`, next)}
              />
            </div>
          )
        }
        return (
          <label key={field.key} title={hint}>
            {label}
            <Input
              type={field.kind === 'number' ? 'number' : 'text'}
              min={field.min}
              max={field.max}
              step={field.step}
              value={value}
              disabled={disabled}
              onChange={(event) => {
                const next = event.target.value
                const numeric = Number(next)
                const valid =
                  Number.isFinite(numeric) &&
                  (field.min === undefined || numeric >= field.min) &&
                  (field.max === undefined || numeric <= field.max)
                if (field.kind !== 'number' || valid) {
                  onChange(`param.${field.key}`, next)
                }
              }}
            />
          </label>
        )
      })}
    </div>
  )
}
