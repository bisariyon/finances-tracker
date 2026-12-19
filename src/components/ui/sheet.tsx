"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { XIcon } from "lucide-react"
import { cn } from "@/lib/utils"

function Sheet({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="sheet" {...props} />
}

function SheetClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/25 backdrop-blur-[2px] duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPrimitive.Portal>
      <SheetOverlay />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          "fixed z-50 flex flex-col bg-white border-[#e5e7eb] text-[#181a20] shadow-2xl outline-none duration-200",
          "sm:inset-y-0 sm:right-0 sm:h-full sm:w-full sm:max-w-md sm:border-l",
          "max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[90vh] max-sm:rounded-t-3xl max-sm:border-t",
          "data-open:animate-in data-open:fade-in-0 sm:data-open:slide-in-from-right-8 max-sm:data-open:slide-in-from-bottom-8",
          "data-closed:animate-out data-closed:fade-out-0 sm:data-closed:slide-out-to-right-8 max-sm:data-closed:slide-out-to-bottom-8",
          className
        )}
        {...props}
      >
        <div className="w-10 h-1 bg-[#d1d5db] rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
        {showCloseButton && (
          <DialogPrimitive.Close
            aria-label="Close panel"
            className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#6b7280] hover:text-[#181a20] flex items-center justify-center transition-colors cursor-pointer"
          >
            <XIcon size={15} />
          </DialogPrimitive.Close>
        )}
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("px-6 pt-5 pb-4 border-b border-[#e5e7eb] shrink-0 pr-14", className)}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-base font-semibold tracking-tight text-[#181a20]", className)}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-xs text-[#6b7280] mt-0.5", className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
}
