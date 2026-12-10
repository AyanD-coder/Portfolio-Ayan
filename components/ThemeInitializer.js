const themeScript = `
  (function () {
    try {
      var storedTheme = window.localStorage.getItem("theme");
      var theme = storedTheme === "light" || storedTheme === "dark"
        ? storedTheme
        : "dark";
      var root = document.documentElement;
      root.dataset.theme = theme;
      root.classList.toggle("dark", theme === "dark");
      root.style.colorScheme = theme;
      var themeColor = document.getElementById("theme-color");
      if (themeColor) {
        themeColor.setAttribute("content", theme === "dark" ? "#181315" : "#f8f3ed");
      }
    } catch (error) {
      document.documentElement.dataset.theme = "dark";
      document.documentElement.classList.add("dark");
      document.documentElement.style.colorScheme = "dark";
    }
  })();
`;

export function ThemeInitializer() {
  return (
    <script
      id="theme-initializer"
      dangerouslySetInnerHTML={{ __html: themeScript }}
    />
  );
}
