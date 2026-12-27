export interface Stat {
  label: string;
  value: number;
  max: number;
}

interface StatBarsProps {
  stats: readonly Stat[];
  compact?: boolean;
}

export function StatBars({ stats, compact = false }: StatBarsProps) {
  return (
    <dl className={compact ? "stat-bars stat-bars--compact" : "stat-bars"}>
      {stats.map((stat) => (
        <div className="stat-row" key={stat.label}>
          <dt>{stat.label}</dt>
          <dd>
            <span className="stat-dashes" aria-hidden="true">
              {Array.from({ length: stat.max }, (_, index) => (
                <span
                  key={index}
                  className={index < stat.value ? "stat-dash is-on" : "stat-dash"}
                />
              ))}
            </span>
            <span className="stat-value">
              {stat.value}/{stat.max}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
