/* Sets the theme before the first paint, so a dark page does not start white. App.jsx keeps the copy it reads. */
{
  const theme = localStorage.getItem('organized_theme') ?? 'system'
  const isDark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light')
}
