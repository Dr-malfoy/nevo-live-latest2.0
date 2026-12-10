import { Sun, Moon } from 'lucide-react';
import { useThemeStore } from '../stores/themeStore';

interface ThemeToggleProps {
  compact?: boolean;
}

export const ThemeToggle = ({ compact = false }: ThemeToggleProps) => {
  const { theme, toggleTheme } = useThemeStore();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to Dew White theme' : 'Switch to Obsidian Black theme'}
      title={isDark ? 'Switch to Dew White (Light)' : 'Switch to Obsidian Black (Dark)'}
      className="inline-flex items-center rounded-lg p-0.5 border border-dark-700/80 bg-dark-700/40 cursor-pointer select-none transition-colors duration-200 hover:border-dark-600"
    >
      <span
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-all duration-200 ${
          !isDark
            ? 'bg-dark-800 text-dark-100 shadow-sm'
            : 'text-dark-400 hover:text-dark-200'
        }`}
      >
        <Sun className="w-3.5 h-3.5" strokeWidth={1.75} />
        {!compact && <span className="hidden sm:inline">Light</span>}
      </span>
      <span
        className={`flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-all duration-200 ${
          isDark
            ? 'bg-dark-800 text-dark-100 shadow-sm'
            : 'text-dark-400 hover:text-dark-200'
        }`}
      >
        <Moon className="w-3.5 h-3.5" strokeWidth={1.75} />
        {!compact && <span className="hidden sm:inline">Dark</span>}
      </span>
    </button>
  );
};
