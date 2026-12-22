(function () {
  try {
    var params = new URLSearchParams(location.search);
    if (params.get("safe") === "1") sessionStorage.setItem("makeitplz.safe", "1");
    var safe = sessionStorage.getItem("makeitplz.safe") === "1";
    var theme = "light";
    if (!safe) {
      var raw = localStorage.getItem("makeitplz.lab");
      if (raw) {
        var parsed = JSON.parse(raw);
        theme = parsed.theme === "dark" ? "dark" : "light";
      } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
        theme = "dark";
      }
    }
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
  } catch (error) {
    document.documentElement.setAttribute("data-theme", "light");
  }
})();
