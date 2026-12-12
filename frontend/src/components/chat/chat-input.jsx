import { ArrowUp, Paperclip, Square } from 'lucide-react'
import { cn } from '@/lib/utils'

export function ChatInput({ value, onChange, onSubmit, onStop, busy }) {
  const canSend = value.trim().length > 0 && !busy

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (canSend) onSubmit()
      }}
      className="rounded-3xl border bg-card p-2 shadow-lift transition-shadow focus-within:border-primary/40 focus-within:ring-4 focus-within:ring-primary/10"
    >
      <label htmlFor="chat-input" className="sr-only">
        Describe your trip
      </label>
      <textarea
        id="chat-input"
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            e.preventDefault()
            if (canSend) onSubmit()
          }
        }}
        placeholder="Where do you want to travel in India? e.g. 3 days in Jaipur with forts, or Goa for two…"
        className="field-sizing-content max-h-40 min-h-11 w-full resize-none bg-transparent px-3 pt-2.5 text-[15px] outline-none placeholder:text-muted-foreground"
      />
      <div className="flex items-center justify-between px-1">
        <button
          type="button"
          className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          aria-label="Attach file"
        >
          <Paperclip className="size-4" />
        </button>
        {busy ? (
          <button
            type="button"
            onClick={onStop}
            className="flex size-9 items-center justify-center rounded-full bg-foreground text-background transition-transform hover:scale-105"
            aria-label="Stop generating"
          >
            <Square className="size-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            className={cn(
              'flex size-9 items-center justify-center rounded-full transition-all',
              canSend ? 'bg-primary text-primary-foreground hover:scale-105' : 'bg-secondary text-muted-foreground',
            )}
            aria-label="Send message"
          >
            <ArrowUp className="size-4" />
          </button>
        )}
      </div>
    </form>
  )
}
