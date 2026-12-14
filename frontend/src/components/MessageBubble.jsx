import { motion } from "framer-motion";
import ToolBadge from "./ToolBadge";

export default function MessageBubble({ role, content, toolsUsed = [] }) {
  const isUser = role === "user";

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"} items-start max-w-2xl ${isUser ? "ml-auto" : ""}`}
    >
      {/* Avatar */}
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm flex-shrink-0 ${
        isUser
          ? "bg-primary text-white"
          : "bg-primary/20 border border-primary/30"
      }`}>
        {isUser ? "👤" : "🧳"}
      </div>

      {/* Bubble */}
      <div className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}>
        <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap max-w-prose ${
          isUser
            ? "bg-primary text-white rounded-tr-sm"
            : "glass-card text-white/90 rounded-tl-sm"
        }`}>
          {content}
        </div>

        {/* Tool badges — shown under agent messages */}
        {!isUser && toolsUsed.length > 0 && (
          <div className="flex flex-wrap gap-1 px-1">
            {toolsUsed.map((t) => (
              <ToolBadge key={t} toolName={t} />
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
