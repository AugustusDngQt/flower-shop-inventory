'use client'

import { useState } from 'react'
import { format } from 'date-fns'
import { vi as dateFnsVi } from 'date-fns/locale'
import { Calendar as CalendarIcon } from 'lucide-react'
import { vi as rdpVi } from 'react-day-picker/locale'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type DatePickerProps = {
  selected: Date | undefined
  onSelect: (date: Date | undefined) => void
  placeholder?: string
  dateFormat?: string
  className?: string
  ariaLabel?: string
  /** Override day disable rules. Default: past dates only (<= today, >= 1900). */
  disabled?: (date: Date) => boolean
}

export function DatePicker({
  selected,
  onSelect,
  placeholder = 'Chọn ngày',
  dateFormat = 'dd/MM/yyyy',
  className,
  ariaLabel,
  disabled,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const isDisabled =
    disabled
    ?? ((date: Date) => {
      const endOfToday = new Date()
      endOfToday.setHours(23, 59, 59, 999)
      return date > endOfToday || date < new Date('1900-01-01')
    })

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          aria-label={ariaLabel}
          className={cn(
            'w-[240px] justify-start text-start font-normal data-[empty=true]:text-muted-foreground',
            className,
          )}
          data-empty={!selected}
          type="button"
          variant="outline"
        >
          {selected ? (
            format(selected, dateFormat, { locale: dateFnsVi })
          ) : (
            <span>{placeholder}</span>
          )}
          <CalendarIcon aria-hidden="true" className="ms-auto h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <Calendar
          captionLayout="dropdown"
          disabled={isDisabled}
          locale={rdpVi}
          mode="single"
          onSelect={(nextDate) => {
            onSelect(nextDate)
            if (nextDate) setOpen(false)
          }}
          selected={selected}
        />
      </PopoverContent>
    </Popover>
  )
}
