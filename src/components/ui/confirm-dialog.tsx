"use client"

import { AlertTriangle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  isPending = false,
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  isPending?: boolean
  onConfirm: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-sm bg-white border border-[#e5e7eb] rounded-2xl p-6 text-[#181a20] shadow-xl"
      >
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-[#df473c]/10 text-[#df473c] flex items-center justify-center">
            <AlertTriangle size={20} />
          </div>
          <DialogHeader className="items-center text-center gap-1">
            <DialogTitle className="text-base font-semibold text-[#181a20]">
              {title}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6b7280] leading-relaxed">
              {description}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="flex items-center gap-2.5 mt-4">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
            className="flex-1 h-10 rounded-full bg-[#f3f4f6] hover:bg-[#e5e7eb] border-0 text-[#181a20] text-xs font-semibold cursor-pointer"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            disabled={isPending}
            onClick={onConfirm}
            className="flex-1 h-10 rounded-full bg-[#df473c] hover:bg-[#c83c32] text-white text-xs font-semibold cursor-pointer"
          >
            {isPending ? "Deleting..." : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
