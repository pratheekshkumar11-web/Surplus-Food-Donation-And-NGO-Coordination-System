import { useTheme } from "../../context/ThemeContext.jsx";
import Button from "../ui/Button.jsx";
import { MoonIcon, SunIcon } from "../ui/Icons.jsx";

export default function ThemeToggle({ showLabel = false }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggleTheme}
      aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
      aria-pressed={isDark}
      title={`Theme: ${isDark ? "Dark" : "Light"}`}
    >
      {isDark ? <SunIcon size={16} /> : <MoonIcon size={16} />}
      {showLabel && <span>{isDark ? "Light Mode" : "Dark Mode"}</span>}
    </Button>
  );
}
