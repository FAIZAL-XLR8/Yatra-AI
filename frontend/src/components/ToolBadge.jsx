const TOOL_META = {
  search_flights:        { emoji: "✈️",  label: "Flights" },
  search_trains:         { emoji: "🚂",  label: "Trains" },
  search_hotels:         { emoji: "🏨",  label: "Hotels" },
  optimize_itinerary:    { emoji: "🗺️",  label: "Itinerary" },
  get_current_weather:   { emoji: "🌤️",  label: "Weather" },
  get_weather_forecast:  { emoji: "📅",  label: "Forecast" },
  get_place_photos:      { emoji: "📸",  label: "Photos" },
  get_place_details:     { emoji: "🏛️",  label: "Details" },
  get_trip_status:       { emoji: "📋",  label: "Trip Status" }
};

export default function ToolBadge({ toolName }) {
  const meta = TOOL_META[toolName] || { emoji: "🔧", label: toolName };
  return (
    <span className="badge badge-outline badge-sm text-white/60 border-white/20 gap-1">
      <span>{meta.emoji}</span>
      <span>{meta.label}</span>
    </span>
  );
}
