interface StatsCardProps {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color?: string;
  hint?: string;
}

export const StatsCard = ({
  label,
  value,
  icon,
  color = 'text-primary-500',
  hint,
}: StatsCardProps) => (
  <div className="glass-panel rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 hover:border-primary-500/35 transition-all duration-200 group">
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs font-medium text-dark-400 truncate">{label}</p>
      <div
        className={`w-8 h-8 rounded-lg bg-dark-700/55 border border-dark-700/80 flex items-center justify-center shrink-0 transition-colors group-hover:border-primary-500/30 ${color}`}
      >
        {icon}
      </div>
    </div>
    <div>
      <p className="text-2xl sm:text-[26px] font-bold tracking-tight text-dark-100 tabular-nums truncate leading-none">
        {value}
      </p>
      {hint && <p className="text-[11px] text-dark-400 mt-1.5 truncate">{hint}</p>}
    </div>
  </div>
);
