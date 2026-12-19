"use client"

import * as React from "react"
import { format } from "date-fns"
import { Calendar as CalendarIcon, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

function parseLocalDate(dateStr: string): Date | undefined {
  if (!dateStr) return undefined
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) return undefined
  return new Date(y, m - 1, d)
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  pill = false,
  allowClear = false,
  ariaLabel = "Select date",
  className,
}: {
  value: string
  onChange: (dateStr: string) => void
  placeholder?: string
  pill?: boolean
  allowClear?: boolean
  ariaLabel?: string
  className?: string
}) {
  const [open, setOpen] = React.useState(false)
  const selectedDate = parseLocalDate(value)

  function handleSelect(date: Date | undefined) {
    if (!date) return
    onChange(format(date, "yyyy-MM-dd"))
    setOpen(false)
  }

  function handleToday() {
    onChange(format(new Date(), "yyyy-MM-dd"))
    setOpen(false)
  }

  function handleClear() {
    onChange("")
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={ariaLabel}
        className={cn(
          "inline-flex items-center justify-between gap-2 border bg-white text-left transition-colors outline-none cursor-pointer focus-visible:border-[#00b386]",
          pill
            ? "h-9 px-3.5 rounded-full border-[#e5e7eb] hover:border-[#d1d5db] text-xs font-medium text-[#374151]"
            : "h-10 w-full px-3 rounded-xl border-[#d1d5db] hover:border-[#9ca3af] text-sm text-[#181a20]",
          className
        )}
      >
        <span className="inline-flex items-center gap-2 truncate">
          <CalendarIcon
            size={pill ? 13 : 15}
            className="text-[#00b386] shrink-0"
          />
          <span
            className={cn(
              "tabular-nums truncate",
              !selectedDate && "text-[#8b92a0] font-normal"
            )}
          >
            {selectedDate ? format(selectedDate, "dd MMM yyyy") : placeholder}
          </span>
        </span>
        {allowClear && selectedDate && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation()
              onChange("")
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                e.stopPropagation()
                onChange("")
              }
            }}
            className="ml-0.5 rounded-full p-0.5 text-[#8b92a0] hover:bg-[#f3f4f6] hover:text-[#181a20]"
          >
            <X size={12} />
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={6}>
        <Calendar
          mode="single"
          selected={selectedDate}
          defaultMonth={selectedDate ?? new Date()}
          onSelect={handleSelect}
          captionLayout="dropdown"
          startMonth={new Date(2020, 0)}
          endMonth={new Date(2035, 11)}
        />
        <div className="flex items-center justify-between pt-2 border-t border-[#f0f2f5] px-1">
          {allowClear ? (
            <button
              type="button"
              onClick={handleClear}
              className="text-xs font-medium text-[#6b7280] hover:text-[#181a20] px-2 py-1 rounded-lg hover:bg-[#f3f4f6] transition-colors cursor-pointer"
            >
              Clear
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={handleToday}
            className="text-xs font-semibold text-[#009e76] hover:text-[#008f6b] px-2.5 py-1 rounded-lg hover:bg-[#00b386]/10 transition-colors cursor-pointer"
          >
            Today
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
