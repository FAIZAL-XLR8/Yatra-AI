export default function TypingIndicator() {
  return (
    <div className="flex items-start gap-3 max-w-2xl">
      {/* Avatar */}
      <div className="w-8 h-8 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-sm flex-shrink-0">
        🧳
      </div>

      {/* Bouncing dots */}
      <div className="glass-card px-4 py-3 rounded-2xl rounded-tl-sm">
        <div className="flex gap-1 items-center h-5">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="w-2 h-2 rounded-full bg-white/40 animate-bounce"
              style={{ animationDelay: `${i * 0.15}s` }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
