import { useId, type ComponentProps } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'

export function MediaSlider({
  'aria-label': label,
  ...props
}: ComponentProps<typeof Slider>) {
  const id = useId()
  return (
    <>
      <span id={id} className='sr-only'>
        {label}
      </span>
      <Slider {...props} aria-labelledby={id} />
    </>
  )
}

export function MediaButton(props: ComponentProps<typeof Button>) {
  return <Button type='button' variant='ghost' {...props} />
}
export function MediaNumber(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  disabled?: boolean
  scope?: Record<string, string>
  onChange: (value: number) => void
}) {
  return (
    <label {...props.scope}>
      <span {...props.scope}>{props.label}</span>
      <Input
        {...props.scope}
        aria-label={props.label}
        type='number'
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        disabled={props.disabled}
        onChange={(event) => {
          const value = event.target.valueAsNumber
          if (Number.isFinite(value)) {
            props.onChange(Math.max(props.min, Math.min(props.max, value)))
          }
        }}
      />
    </label>
  )
}
